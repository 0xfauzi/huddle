//! Snapshots of a work tree before and after a turn, for the lines each turn changed (the page's file rows).
//!
//! Each work tree gets a bare git store of Huddle's own, `<state>/history/snap/<id>/`, with its own index file in it.
//! git runs with `--git-dir` set to that store and `--work-tree` to the person's folder, so it never opens the
//! person's `.git`: their repository, index, stash, refs and config are not written, and their index lock is never
//! taken (a `git commit` of theirs that holds it runs on undisturbed). What git reads of the work tree is what any
//! `git status` reads: the files, and the `.gitignore` files in it. Every hidden file and folder (a name starting
//! with `.`, so `.env` and `.github/` too) is left out of the snapshot, as files sent with messages leave them out.
//!
//! A hidden file's name is still seen: each snapshot lists the hidden files outside hidden folders that git does not
//! ignore, with their size and time (`Snap::dots`, never their text), so that a turn that makes or changes `.gitignore`
//! says so, with no lines counted. Names that hold secrets by their name (`.env`, `.netrc`, keys) are not listed.
//!
//! Limits, stated: files git ignores are not seen; files listed only in the person's `.git/info/exclude` are seen
//! (that file is in their `.git`, which is not read); a clean filter set up in the person's global git config (such
//! as Git LFS) runs on the files it covers; a change the person makes by hand during a turn counts as the turn's.

use crate::locks::Mutex;
use anyhow::{Context, Result, anyhow, bail};
use std::{
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
    sync::Arc,
    time::{Duration, Instant},
};

/// The most a snapshot store may hold before it is deleted whole at the next prune (a choice): its turns keep the
/// lines already counted, and the next turn starts a new store.
pub const MAX_STORE_BYTES: u64 = 1 << 30;

/// One file a turn changed: lines added and removed, or `None` for a binary file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Changed {
    pub path: String,
    pub added: Option<u64>,
    pub removed: Option<u64>,
}

/// A snapshot taken: the store it is in, its tree, and how long it took.
#[derive(Debug, Clone)]
pub struct Snap {
    pub store: String,
    pub tree: String,
    pub took: Duration,
    /// The hidden files (a name starting with `.`, outside hidden folders) git does not ignore: path, size and time
    /// changed, in nanoseconds. Their text is never read.
    pub dots: Dots,
}

/// Hidden files by path: (size, time changed in nanoseconds).
pub type Dots = std::collections::BTreeMap<String, (u64, i128)>;

/// The most hidden files a snapshot lists (a choice).
pub const MAX_DOTS: usize = 200;

/// Whether a hidden file's name may be listed: not one that by its name holds secrets (`.env`, `.netrc`, a key or a
/// token), whose name alone says more than a teammate needs.
pub fn dot_name_shown(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path).to_ascii_lowercase();
    let held = [".env", ".envrc", ".netrc", ".npmrc", ".pypirc", ".pgpass", ".git-credentials", ".htpasswd"];
    !(held.contains(&name.as_str())
        || name.starts_with(".env.")
        || ["secret", "token", "credential", "passw", "key"].iter().any(|w| name.contains(w)))
}

/// The hidden files whose size or time differ between two lists, or that are only in one: made, changed or gone.
pub fn dots_changed(a: &Dots, b: &Dots) -> Vec<String> {
    let mut out: Vec<String> = b.iter().filter(|(p, v)| a.get(*p) != Some(v)).map(|(p, _)| p.clone()).collect();
    out.extend(a.keys().filter(|p| !b.contains_key(*p)).cloned());
    out.sort();
    out
}

/// The snapshot stores under one folder, and the git program they run.
pub struct Snaps {
    root: PathBuf,
    git: PathBuf,
    /// One lock per store: its index takes one snapshot at a time.
    locks: Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>,
}

impl Snaps {
    pub fn new(root: PathBuf, git: PathBuf) -> Snaps {
        Snaps { root, git, locks: Mutex::new(HashMap::new()) }
    }

    /// The store of the work tree at `work`: named by a hash of its path, so no path is in a file name.
    pub fn store_id(work: &Path) -> String {
        blake3::hash(work.to_string_lossy().as_bytes()).to_hex()[..20].to_string()
    }

    fn dir(&self, store: &str) -> Result<PathBuf> {
        if store.len() != 20 || !store.bytes().all(|b| b.is_ascii_hexdigit()) {
            bail!("not a snapshot store: {store}");
        }
        Ok(self.root.join(store))
    }

    fn lock(&self, store: &str) -> Arc<tokio::sync::Mutex<()>> {
        self.locks.lock().unwrap().entry(store.to_string()).or_default().clone()
    }

    /// git, run on the store `dir` and, with `work`, on the work tree `work`. Nothing of the environment's git
    /// variables reaches it: only the store and its own index.
    fn git(&self, dir: &Path, work: Option<&Path>) -> tokio::process::Command {
        let mut c = tokio::process::Command::new(&self.git);
        for (k, _) in std::env::vars_os() {
            if k.to_string_lossy().starts_with("GIT_") {
                c.env_remove(k);
            }
        }
        c.env("GIT_INDEX_FILE", dir.join("index"))
            .env("GIT_TERMINAL_PROMPT", "0")
            .env("GIT_OPTIONAL_LOCKS", "0")
            .arg(format!("--git-dir={}", dir.display()));
        if let Some(w) = work {
            c.arg(format!("--work-tree={}", w.display()));
        }
        for setting in [
            "core.fsmonitor=false",
            "core.untrackedCache=false",
            "core.autocrlf=false",
            "core.safecrlf=false",
            "core.quotePath=false",
            "gc.auto=0",
            "maintenance.auto=false",
            "advice.addEmbeddedRepo=false",
        ] {
            c.args(["-c", setting]);
        }
        c.stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .kill_on_drop(true);
        crate::util::no_window(c)
    }

    async fn run(&self, mut c: tokio::process::Command) -> Result<String> {
        let out = c.output().await.context("git could not be run")?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr);
            bail!("git failed: {}", crate::util::one_line(err.trim(), 200));
        }
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    }

    /// Makes the store if it is not there: a bare repository with no hooks or other template files, 0700.
    async fn ensure(&self, dir: &Path) -> Result<()> {
        if dir.join("HEAD").is_file() {
            return Ok(());
        }
        std::fs::create_dir_all(&self.root)?;
        #[cfg(unix)]
        crate::util::chmod(&self.root, 0o700)?;
        let mut c = self.git(dir, None);
        // `init` takes the folder as its argument; `--git-dir` names the same one.
        c.args(["init", "--bare", "--quiet", "--template="]).arg(dir);
        self.run(c).await?;
        #[cfg(unix)]
        crate::util::chmod(dir, 0o700)?;
        Ok(())
    }

    /// Takes a snapshot of the work tree `work`, giving up (and stopping git) after `limit`.
    pub async fn take(&self, work: &Path, limit: Duration) -> Result<Snap> {
        let started = Instant::now();
        let store = Snaps::store_id(work);
        let dir = self.dir(&store)?;
        let lock = self.lock(&store);
        let inner = async {
            let _one = lock.lock().await;
            self.ensure(&dir).await?;
            // Only a git of ours that was stopped leaves it: the lock serialises this store's snapshots.
            let _ = std::fs::remove_file(dir.join("index.lock"));
            let mut add = self.git(&dir, Some(work));
            add.current_dir(work).args(["add", "-A", "--", ".", ":(exclude,glob)**/.*", ":(exclude,glob)**/.*/**"]);
            self.run(add).await?;
            let mut tree = self.git(&dir, None);
            tree.arg("write-tree");
            let tree = self.run(tree).await?.trim().to_string();
            if tree.len() < 40 || !tree.bytes().all(|b| b.is_ascii_hexdigit()) {
                bail!("git wrote no tree");
            }
            // The hidden files git does not ignore, by name only: none is in the store's index, so all are "others".
            let mut ls = self.git(&dir, Some(work));
            ls.current_dir(work).args([
                "ls-files",
                "-z",
                "--others",
                "--exclude-standard",
                "--",
                ":(glob)**/.*",
                ":(exclude,glob)**/.*/**",
            ]);
            let mut dots = Dots::new();
            for p in self.run(ls).await?.split('\0').filter(|p| !p.is_empty() && dot_name_shown(p)).take(MAX_DOTS) {
                if let Ok(m) = std::fs::symlink_metadata(work.join(p)) {
                    let t = m
                        .modified()
                        .ok()
                        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                        .map_or(0, |d| d.as_nanos() as i128);
                    dots.insert(p.to_string(), (m.len(), t));
                }
            }
            Ok((tree, dots))
        };
        let (tree, dots) = tokio::time::timeout(limit, inner)
            .await
            .map_err(|_| anyhow!("the snapshot took longer than {} ms", limit.as_millis()))??;
        Ok(Snap { store, tree, took: started.elapsed(), dots })
    }

    /// The files that differ between two trees of `store`, with their lines added and removed.
    pub async fn diff(&self, store: &str, a: &str, b: &str, limit: Duration) -> Result<Vec<Changed>> {
        let dir = self.dir(store)?;
        for t in [a, b] {
            if t.len() < 40 || !t.bytes().all(|c| c.is_ascii_hexdigit()) {
                bail!("not a tree: {t}");
            }
        }
        let mut c = self.git(&dir, None);
        c.args(["diff-tree", "-r", "-z", "--numstat", "--no-renames", a, b]);
        let out =
            tokio::time::timeout(limit, self.run(c)).await.map_err(|_| anyhow!("the comparison took too long"))??;
        Ok(parse_numstat(&out))
    }

    /// One file's changes between two trees of `store`, as a unified diff with `context` lines around each change.
    pub async fn file_diff(
        &self,
        store: &str,
        a: &str,
        b: &str,
        path: &str,
        context: u32,
        limit: Duration,
    ) -> Result<String> {
        let dir = self.dir(store)?;
        for t in [a, b] {
            if t.len() < 40 || !t.bytes().all(|c| c.is_ascii_hexdigit()) {
                bail!("not a tree: {t}");
            }
        }
        let mut c = self.git(&dir, None);
        c.args(["diff-tree", "-p", "--no-renames", "--no-color", "--no-ext-diff", "--no-textconv"])
            .arg(format!("-U{context}"))
            .args([a, b, "--"])
            .arg(format!(":(literal){path}"));
        tokio::time::timeout(limit, self.run(c)).await.map_err(|_| anyhow!("the comparison took too long"))?
    }

    /// One file as it is in a tree of `store`; None when the tree has no such file.
    pub async fn show(&self, store: &str, tree: &str, path: &str, limit: Duration) -> Result<Option<Vec<u8>>> {
        let dir = self.dir(store)?;
        if tree.len() < 40 || !tree.bytes().all(|c| c.is_ascii_hexdigit()) {
            bail!("not a tree: {tree}");
        }
        if path.starts_with('/') || path.split('/').any(|p| p.is_empty() || p == "." || p == "..") {
            bail!("not a path in the tree: {path}");
        }
        let mut c = self.git(&dir, None);
        c.args(["cat-file", "blob"]).arg(format!("{tree}:{path}"));
        let out =
            tokio::time::timeout(limit, c.output()).await.map_err(|_| anyhow!("reading the file took too long"))??;
        Ok(out.status.success().then_some(out.stdout))
    }

    /// Keeps only the trees in `keep` of the store (and what they hold), and lets git delete the rest now.
    pub async fn keep_only(&self, store: &str, keep: &HashSet<String>, limit: Duration) -> Result<()> {
        let dir = self.dir(store)?;
        if !dir.join("HEAD").is_file() {
            return Ok(());
        }
        let lock = self.lock(store);
        let _one = lock.lock().await;
        if keep.is_empty() {
            std::fs::remove_dir_all(&dir)?;
            return Ok(());
        }
        let work = async {
            let refs = dir.join("refs").join("h");
            let _ = std::fs::remove_dir_all(&refs);
            let _ = std::fs::remove_file(dir.join("packed-refs"));
            for t in keep.iter().filter(|t| t.len() >= 40 && t.bytes().all(|c| c.is_ascii_hexdigit())) {
                let mut c = self.git(&dir, None);
                c.args(["update-ref", &format!("refs/h/{t}"), t]);
                // A tree a failed snapshot never finished writing is not there: nothing to keep of it.
                let _ = self.run(c).await;
            }
            let mut gc = self.git(&dir, None);
            gc.args(["gc", "--prune=now", "--quiet"]);
            self.run(gc).await
        };
        tokio::time::timeout(limit, work).await.map_err(|_| anyhow!("cleaning a snapshot store took too long"))??;
        Ok(())
    }

    /// The stores there are, by id.
    pub fn stores(&self) -> Vec<String> {
        let Ok(entries) = std::fs::read_dir(&self.root) else { return Vec::new() };
        entries
            .flatten()
            .filter_map(|e| e.file_name().to_str().map(str::to_string))
            .filter(|n| self.dir(n).is_ok())
            .collect()
    }

    /// Bytes on disk under the stores.
    pub fn size(&self) -> u64 {
        dir_size(&self.root)
    }

    pub fn store_size(&self, store: &str) -> u64 {
        self.dir(store).map(|d| dir_size(&d)).unwrap_or(0)
    }

    /// Deletes every store.
    /// Deletes one store whole.
    pub fn remove(&self, store: &str) -> Result<()> {
        if store.len() != 20 || !store.bytes().all(|b| b.is_ascii_hexdigit()) {
            bail!("not a store: {store}");
        }
        let dir = self.root.join(store);
        if dir.exists() {
            std::fs::remove_dir_all(&dir)?;
        }
        Ok(())
    }

    pub fn remove_all(&self) -> Result<()> {
        match std::fs::remove_dir_all(&self.root) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.into()),
            _ => Ok(()),
        }
    }
}

fn dir_size(p: &Path) -> u64 {
    let Ok(meta) = std::fs::symlink_metadata(p) else { return 0 };
    if meta.is_file() {
        return meta.len();
    }
    if !meta.is_dir() {
        return 0;
    }
    std::fs::read_dir(p).map(|es| es.flatten().map(|e| dir_size(&e.path())).sum()).unwrap_or(0)
}

/// `git diff-tree -z --numstat`: `added TAB removed TAB path NUL` per file, `-` for a binary file's counts.
fn parse_numstat(out: &str) -> Vec<Changed> {
    out.split('\0')
        .filter(|r| !r.is_empty())
        .filter_map(|r| {
            let mut parts = r.trim_start_matches('\n').splitn(3, '\t');
            let added = parts.next()?;
            let removed = parts.next()?;
            let path = parts.next()?.to_string();
            Some(Changed { path, added: added.parse().ok(), removed: removed.parse().ok() })
        })
        .collect()
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::process::Command;

    fn git(dir: &Path, args: &[&str]) -> String {
        let out = Command::new("git")
            .current_dir(dir)
            .args(args)
            .env("GIT_AUTHOR_NAME", "t")
            .env("GIT_AUTHOR_EMAIL", "t@example.invalid")
            .env("GIT_COMMITTER_NAME", "t")
            .env("GIT_COMMITTER_EMAIL", "t@example.invalid")
            // So that `git status` here never writes the index itself.
            .env("GIT_OPTIONAL_LOCKS", "0")
            .output()
            .unwrap();
        assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
        String::from_utf8_lossy(&out.stdout).into_owned()
    }

    fn write(p: &Path, text: &str) {
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, text).unwrap();
    }

    /// Every byte of a repository's `.git` (files and links, by path), and what git says of it: status, stash, refs,
    /// the index's own bytes. Equal before and after means a snapshot changed nothing of it.
    fn fingerprint(work: &Path) -> String {
        let mut out = Vec::new();
        let gitdir = git(work, &["rev-parse", "--absolute-git-dir"]).trim().to_string();
        let common = git(work, &["rev-parse", "--git-common-dir"]).trim().to_string();
        let common = if Path::new(&common).is_absolute() { PathBuf::from(common) } else { work.join(common) };
        for d in [PathBuf::from(&gitdir), common] {
            let mut files = Vec::new();
            walk(&d, &mut files);
            files.sort();
            for f in files {
                let bytes = std::fs::read(&f).unwrap_or_default();
                out.push(format!("{} {}", f.display(), blake3::hash(&bytes).to_hex()));
            }
        }
        if Path::new(&gitdir).join("index").exists() || work.join(".git").is_file() {
            out.push(git(work, &["status", "--porcelain=v1", "--untracked-files=all"]));
        }
        out.push(git(work, &["stash", "list"]));
        out.push(git(work, &["for-each-ref"]));
        out.join("\n")
    }

    fn walk(d: &Path, out: &mut Vec<PathBuf>) {
        for e in std::fs::read_dir(d).into_iter().flatten().flatten() {
            let p = e.path();
            if p.is_dir() && !p.is_symlink() {
                walk(&p, out);
            } else {
                out.push(p);
            }
        }
    }

    fn repo(root: &Path, name: &str) -> PathBuf {
        let w = root.join(name);
        std::fs::create_dir_all(&w).unwrap();
        git(&w, &["init", "-q"]);
        git(&w, &["config", "user.name", "t"]);
        git(&w, &["config", "user.email", "t@example.invalid"]);
        w
    }

    fn snaps(root: &Path) -> Snaps {
        Snaps::new(root.join("snap"), PathBuf::from("git"))
    }

    fn tmp() -> PathBuf {
        let d = std::env::temp_dir().join(format!("huddle-snap-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    const LIMIT: Duration = Duration::from_secs(30);

    fn files(c: &[Changed]) -> Vec<(String, Option<u64>, Option<u64>)> {
        let mut v: Vec<_> = c.iter().map(|c| (c.path.clone(), c.added, c.removed)).collect();
        v.sort();
        v
    }

    #[tokio::test]
    async fn a_dirty_tree_is_counted_and_the_repository_does_not_change() {
        let root = tmp();
        let w = repo(&root, "w");
        write(&w.join("a.txt"), "one\ntwo\n");
        write(&w.join("src/lib.rs"), "fn a() {}\n");
        write(&w.join(".gitignore"), "*.log\n");
        git(&w, &["add", "-A"]);
        git(&w, &["commit", "-qm", "first"]);
        git(&w, &["stash", "list"]);
        // Dirty: a change staged, a change not staged, a new file, an ignored file, hidden files, and a stash.
        write(&w.join("a.txt"), "one\ntwo\nthree\n");
        git(&w, &["add", "a.txt"]);
        write(&w.join("src/lib.rs"), "fn a() {}\nfn b() {}\n");
        git(&w, &["stash"]);
        write(&w.join("src/lib.rs"), "fn a() {}\nfn c() {}\n");
        write(&w.join("new.txt"), "x\n");
        write(&w.join("build.log"), "ignored\n");
        write(&w.join(".env"), "TOKEN=hdlsecretenv\n");
        write(&w.join(".github/ci.yml"), "on: push\n");
        let before = fingerprint(&w);
        let s = snaps(&root);
        let a = s.take(&w, LIMIT).await.unwrap();
        assert_eq!(fingerprint(&w), before, "the first snapshot changed the repository");
        write(&w.join("a.txt"), "ONE\ntwo\nthree\nfour\n");
        std::fs::remove_file(w.join("new.txt")).unwrap();
        write(&w.join("docs/b.md"), "b\nb\n");
        write(&w.join(".env"), "TOKEN=hdlsecretenv2\n");
        let before = fingerprint(&w);
        let b = s.take(&w, LIMIT).await.unwrap();
        assert_eq!(fingerprint(&w), before, "the second snapshot changed the repository");
        assert_eq!(a.store, b.store);
        let changed = s.diff(&a.store, &a.tree, &b.tree, LIMIT).await.unwrap();
        assert_eq!(
            files(&changed),
            vec![
                // The stash put a.txt back as committed: "one\ntwo\n".
                ("a.txt".into(), Some(3), Some(1)),
                ("docs/b.md".into(), Some(2), Some(0)),
                ("new.txt".into(), Some(0), Some(1))
            ]
        );
        // Hidden files never get into the store, nor ignored ones.
        let mut stored = Vec::new();
        walk(&s.root, &mut stored);
        let all: Vec<u8> = stored.iter().flat_map(|p| std::fs::read(p).unwrap_or_default()).collect();
        let text = String::from_utf8_lossy(&all);
        assert!(!text.contains("hdlsecretenv"), "a hidden file's text is in the store");
        // An unchanged tree gives the same tree, and no files.
        let c = s.take(&w, LIMIT).await.unwrap();
        assert_eq!(c.tree, b.tree);
        assert!(s.diff(&b.store, &b.tree, &c.tree, LIMIT).await.unwrap().is_empty());
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn a_repository_with_no_commit_and_a_held_index_lock() {
        let root = tmp();
        let w = repo(&root, "w");
        write(&w.join("a.txt"), "a\n");
        // A git command of the person's holds their index lock: the snapshot neither waits for it nor takes it.
        write(&w.join(".git/index.lock"), "");
        let before = fingerprint(&w);
        let s = snaps(&root);
        let a = s.take(&w, LIMIT).await.unwrap();
        write(&w.join("a.txt"), "a\nb\n");
        let b = s.take(&w, LIMIT).await.unwrap();
        assert!(w.join(".git/index.lock").exists());
        std::fs::remove_file(w.join("a.txt")).unwrap();
        write(&w.join("a.txt"), "a\n");
        assert_eq!(fingerprint(&w), before);
        assert_eq!(
            files(&s.diff(&a.store, &a.tree, &b.tree, LIMIT).await.unwrap()),
            vec![("a.txt".into(), Some(1), Some(0))]
        );
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn a_running_git_commit_is_not_disturbed() {
        let root = tmp();
        let w = repo(&root, "w");
        write(&w.join("a.txt"), "a\n");
        git(&w, &["add", "-A"]);
        git(&w, &["commit", "-qm", "first"]);
        write(&w.join("a.txt"), "a\nb\n");
        // `git commit -a` waits in its editor for 2 s while it holds the index lock.
        let mut commit = Command::new("git")
            .current_dir(&w)
            .args(["commit", "-qa"])
            .env("GIT_EDITOR", "sleep 2; echo second >")
            .spawn()
            .unwrap();
        std::thread::sleep(Duration::from_millis(300));
        assert!(w.join(".git/index.lock").exists(), "the commit holds the lock");
        let s = snaps(&root);
        let a = s.take(&w, LIMIT).await.unwrap();
        assert!(commit.wait().unwrap().success(), "the person's commit failed");
        assert_eq!(git(&w, &["log", "--format=%s"]).trim(), "second\nfirst");
        assert!(git(&w, &["status", "--porcelain"]).trim().is_empty());
        assert!(!a.tree.is_empty());
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn a_worktree_and_a_submodule() {
        let root = tmp();
        let w = repo(&root, "main");
        write(&w.join("a.txt"), "a\n");
        git(&w, &["add", "-A"]);
        git(&w, &["commit", "-qm", "first"]);
        let lib = repo(&root, "lib");
        write(&lib.join("l.txt"), "l\n");
        git(&lib, &["add", "-A"]);
        git(&lib, &["commit", "-qm", "lib"]);
        git(&w, &["-c", "protocol.file.allow=always", "submodule", "add", "-q", lib.to_str().unwrap(), "lib"]);
        git(&w, &["commit", "-qm", "with lib"]);
        git(&w, &["worktree", "add", "-q", root.join("wt").to_str().unwrap()]);
        let wt = root.join("wt");
        let (main_before, wt_before) = (fingerprint(&w), fingerprint(&wt));
        let sub = w.join("lib");
        let sub_before = fingerprint(&sub);
        let s = snaps(&root);
        // The worktree: a store of its own (its own folder), the main repository untouched.
        let a = s.take(&wt, LIMIT).await.unwrap();
        write(&wt.join("a.txt"), "a\nwt\n");
        let b = s.take(&wt, LIMIT).await.unwrap();
        assert_eq!(
            files(&s.diff(&a.store, &a.tree, &b.tree, LIMIT).await.unwrap()),
            vec![("a.txt".into(), Some(1), Some(0))]
        );
        // The main work tree, with its submodule: the submodule counts as one entry, its own files are not read.
        let c = s.take(&w, LIMIT).await.unwrap();
        write(&sub.join("l.txt"), "l\nchanged\n");
        let d = s.take(&w, LIMIT).await.unwrap();
        assert_ne!(c.store, a.store);
        assert!(s.diff(&c.store, &c.tree, &d.tree, LIMIT).await.unwrap().is_empty(), "a change inside a submodule");
        // A session in the submodule itself: its own store.
        let e = s.take(&sub, LIMIT).await.unwrap();
        assert_ne!(e.store, c.store);
        std::fs::write(sub.join("l.txt"), "l\n").unwrap();
        std::fs::write(wt.join("a.txt"), "a\n").unwrap();
        assert_eq!(fingerprint(&w), main_before);
        assert_eq!(fingerprint(&wt), wt_before);
        assert_eq!(fingerprint(&sub), sub_before);
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn a_slow_or_failing_snapshot_gives_up_and_the_next_one_works() {
        let root = tmp();
        let w = repo(&root, "w");
        write(&w.join("a.txt"), "a\n");
        // A git that hangs: stopped at the limit, and nothing of it is left to block the next snapshot.
        let slow = root.join("slow-git");
        std::fs::write(&slow, "#!/bin/sh\ncase \"$*\" in *' add '*) sleep 30;; esac\nexec git \"$@\"\n").unwrap();
        crate::util::chmod(&slow, 0o755).unwrap();
        let s = Snaps::new(root.join("snap"), slow);
        let started = Instant::now();
        let e = s.take(&w, Duration::from_millis(500)).await.unwrap_err();
        assert!(started.elapsed() < Duration::from_secs(5), "{:?}", started.elapsed());
        assert!(e.to_string().contains("longer than 500 ms"), "{e}");
        // A git that fails, and one that is not there.
        let failing = Snaps::new(root.join("snap"), PathBuf::from("false"));
        assert!(failing.take(&w, LIMIT).await.is_err());
        let missing = Snaps::new(root.join("snap"), root.join("no-such-git"));
        assert!(missing.take(&w, LIMIT).await.unwrap_err().to_string().contains("could not be run"));
        // The real git, on the same store, works after them.
        let good = snaps(&root);
        let a = good.take(&w, LIMIT).await.unwrap();
        assert_eq!(a.store, Snaps::store_id(&w));
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn keeping_only_some_trees_drops_the_rest() {
        let root = tmp();
        let w = repo(&root, "w");
        let s = snaps(&root);
        write(&w.join("a.txt"), "first-hdlkeep\n");
        let a = s.take(&w, LIMIT).await.unwrap();
        write(&w.join("a.txt"), "second-hdldrop\n");
        let b = s.take(&w, LIMIT).await.unwrap();
        write(&w.join("a.txt"), "third-hdlkeep\n");
        let c = s.take(&w, LIMIT).await.unwrap();
        s.keep_only(&a.store, &[a.tree.clone(), c.tree.clone()].into(), LIMIT).await.unwrap();
        assert!(s.diff(&a.store, &a.tree, &c.tree, LIMIT).await.is_ok());
        assert!(s.diff(&a.store, &a.tree, &b.tree, LIMIT).await.is_err(), "the dropped tree is still there");
        s.keep_only(&a.store, &HashSet::new(), LIMIT).await.unwrap();
        assert!(s.stores().is_empty());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn hidden_files_are_listed_by_name_unless_the_name_holds_secrets() {
        for p in [".gitignore", "web/.eslintrc.json", ".editorconfig"] {
            assert!(dot_name_shown(p), "{p}");
        }
        for p in [".env", ".env.local", "api/.npmrc", ".secrets.toml", ".deploy_key", ".netrc"] {
            assert!(!dot_name_shown(p), "{p}");
        }
        let a: Dots = [(".gitignore".into(), (4, 1)), (".old".into(), (1, 1))].into();
        let b: Dots = [(".gitignore".into(), (9, 2)), (".new".into(), (1, 1))].into();
        assert_eq!(dots_changed(&a, &b), [".gitignore", ".new", ".old"]);
        assert!(dots_changed(&a, &a).is_empty());
    }

    #[test]
    fn numstat_is_read_with_binary_files_and_odd_names() {
        let out = "3\t1\tsrc/a b.rs\0-\t-\timg.png\0\n0\t2\tweird\ttab.txt\0";
        assert_eq!(
            parse_numstat(out),
            vec![
                Changed { path: "src/a b.rs".into(), added: Some(3), removed: Some(1) },
                Changed { path: "img.png".into(), added: None, removed: None },
                Changed { path: "weird\ttab.txt".into(), added: Some(0), removed: Some(2) },
            ]
        );
    }
}
