//! Places: where work is, said with the code's own folders (the giant-projects design). A folder's path is the same on
//! every computer and at every version, so there are no names of parts to agree on: this file only works out, from
//! the paths the activity log holds, which files a session changed and in which turns, what is near whom, and what a
//! word finds. It is the daemon's half of `web/where.js` (the page's half: how much of a path to say, folder rows) and
//! follows the same rule, with the same numbers. Pure: no store, no clock, no network.
//!
//! Near, one meaning everywhere (the day, a folder's page, Session, Turn, Find), strongest first: (a) a same file, both
//! changed today; (b) both working now in one folder, said by its whole path, never one too wide to mean anything;
//! (c) a file you changed in the days held. A turn of over [`WIDE`] files makes nothing near, on either side, and
//! common ground (manifests, CI, translations, generated files, files three or more people changed) never does.

use std::collections::{BTreeMap, HashMap, HashSet};

/// A turn that changed more files than this is a sweep: it makes nothing near.
pub const WIDE: usize = 40;
/// The days "your files" can mean (activity.keep_days by default).
pub const KEEP_DAYS: i64 = 14;
pub const DAY_MS: i64 = 86_400_000;
/// People who changed one file in the days held, from which it is common ground.
pub const COMMON_PEOPLE: usize = 3;

const SHARED_DIRS: [&str; 13] = [
    ".github",
    ".gitlab",
    ".circleci",
    ".buildkite",
    "locale",
    "locales",
    "i18n",
    "translations",
    "generated",
    "__generated__",
    "vendor",
    "node_modules",
    "__snapshots__",
];

fn manifest(name: &str) -> bool {
    matches!(
        name,
        "package.json"
            | "package-lock.json"
            | "pnpm-lock.yaml"
            | "yarn.lock"
            | "pyproject.toml"
            | "setup.cfg"
            | "uv.lock"
            | "poetry.lock"
            | "Cargo.toml"
            | "Cargo.lock"
            | "go.mod"
            | "go.sum"
            | "CODEOWNERS"
            | "OWNERS"
    ) || name.starts_with("CHANGELOG")
}

/// Why a path is common ground by its place alone ('' when it is not): a file at the top, under CI, translations or
/// generated folders, a manifest or lock file, a snapshot. (Files many people change are added by the [`Index`].)
pub fn shared(path: &str) -> &'static str {
    let seg: Vec<&str> = path.split('/').collect();
    let name = seg[seg.len() - 1];
    if seg.len() == 1 {
        return if manifest(name) { "manifest" } else { "top" };
    }
    for s in &seg[..seg.len() - 1] {
        let l = s.to_lowercase();
        if matches!(l.as_str(), ".github" | ".gitlab" | ".circleci" | ".buildkite") {
            return "ci";
        }
        if matches!(l.as_str(), "locale" | "locales" | "i18n" | "translations") {
            return "translations";
        }
        if SHARED_DIRS.contains(&l.as_str()) {
            return "generated";
        }
    }
    if manifest(name) || name.ends_with(".snap") {
        return "manifest";
    }
    ""
}

/// The folder a file is in ('' for the top of the repository).
pub fn folder(path: &str) -> &str {
    path.rfind('/').map_or("", |i| &path[..i])
}

/// The folder two files share, by its whole path ('' when none).
pub fn common(a: &str, b: &str) -> String {
    let x: Vec<&str> = folder(a).split('/').filter(|s| !s.is_empty()).collect();
    let y: Vec<&str> = folder(b).split('/').filter(|s| !s.is_empty()).collect();
    let n = x.iter().zip(&y).take_while(|(p, q)| p == q).count();
    x[..n].join("/")
}

/// Whether `path` lies in `dir` ('' holds everything).
pub fn under(path: &str, dir: &str) -> bool {
    dir.is_empty() || (path.len() > dir.len() && path.starts_with(dir) && path.as_bytes()[dir.len()] == b'/')
}

/// The words of a name: camelCase, snake_case, kebab-case and dots split, lower case.
pub fn words(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut prev: Option<char> = None;
    for c in s.chars() {
        if c.is_ascii_alphanumeric() {
            if c.is_ascii_uppercase()
                && prev.is_some_and(|p| p.is_ascii_lowercase() || p.is_ascii_digit())
                && !cur.is_empty()
            {
                out.push(std::mem::take(&mut cur));
            }
            cur.push(c.to_ascii_lowercase());
        } else if !cur.is_empty() {
            out.push(std::mem::take(&mut cur));
        }
        prev = Some(c);
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out
}

/// Whether the words `q` stand in `ws` as a run, each a word's beginning ("issue det" finds issueDetails).
pub fn run(q: &[String], ws: &[String]) -> bool {
    !q.is_empty()
        && (0..ws.len())
            .any(|i| i + q.len() <= ws.len() && q.iter().enumerate().all(|(j, w)| ws[i + j].starts_with(w.as_str())))
}

/// One event of the log, as places reads it.
#[derive(Debug, Clone)]
pub struct Ev {
    pub origin: String,
    pub session: String,
    pub at: i64,
    pub person: String,
    pub label: String,
    pub agent: String,
    pub repo: String,
    /// `prompt`, `end`, or `file` with its path.
    pub kind: String,
    pub path: Option<String>,
}

/// A turn: when it began, and each file it changed with when it last changed it here.
#[derive(Debug, Clone, Default)]
pub struct Turn {
    pub at: i64,
    pub files: Vec<(u32, i64)>,
}

/// A session as places knows it.
#[derive(Debug, Clone, Default)]
pub struct Sess {
    pub origin: String,
    pub id: String,
    pub person: String,
    pub label: String,
    pub agent: String,
    pub repo: String,
    pub start: i64,
    pub last: i64,
    pub ended: bool,
    pub turns: Vec<Turn>,
}

impl Sess {
    /// Every file it changed, each once, in the order the work first reached it.
    pub fn files(&self) -> Vec<u32> {
        let mut seen = HashSet::new();
        self.turns.iter().flat_map(|t| t.files.iter().map(|f| f.0)).filter(|f| seen.insert(*f)).collect()
    }
}

/// What this computer holds, indexed: the files (repository, path) and the sessions with their turns.
#[derive(Debug, Default)]
pub struct Index {
    pub files: Vec<(String, String)>,
    pub sessions: Vec<Sess>,
    pub by_id: HashMap<String, usize>,
    /// Files three or more people changed in the days held.
    pub common: HashSet<u32>,
    /// Per file, whether it is common ground; per session, its counted files (both worked out once).
    shared_v: Vec<bool>,
    counted_v: Vec<Vec<u32>>,
    /// Per repository and folder, how many counted files lie under it (for [`Index::wide`]), and the repository's all.
    under_n: HashMap<(String, String), usize>,
    all_n: HashMap<String, usize>,
    /// The oldest event held.
    pub from: Option<i64>,
    /// Some computer's log is at its limit here, so what it did before `from` may be gone (set by who reads the store).
    pub full: bool,
}

impl Index {
    /// Builds the index from events sorted by origin, session and number (`Store::activity_places`).
    pub fn build(events: &[Ev]) -> Index {
        let mut ix = Index::default();
        let mut file_ids: HashMap<(String, String), u32> = HashMap::new();
        let mut cur: Option<Sess> = None;
        for e in events {
            ix.from = Some(ix.from.map_or(e.at, |f| f.min(e.at)));
            if cur.as_ref().is_none_or(|s| s.origin != e.origin || s.id != e.session) {
                if let Some(s) = cur.take() {
                    ix.push(s);
                }
                cur = Some(Sess {
                    origin: e.origin.clone(),
                    id: e.session.clone(),
                    person: e.person.clone(),
                    label: e.label.clone(),
                    agent: e.agent.clone(),
                    repo: e.repo.clone(),
                    start: e.at,
                    last: e.at,
                    ..Default::default()
                });
            }
            let s = cur.as_mut().expect("set above");
            s.last = s.last.max(e.at);
            s.start = s.start.min(e.at);
            if !e.label.is_empty() {
                s.label = e.label.clone();
            }
            if s.repo.is_empty() && !e.repo.is_empty() {
                s.repo = e.repo.clone();
            }
            match (e.kind.as_str(), &e.path) {
                ("prompt", _) => s.turns.push(Turn { at: e.at, files: Vec::new() }),
                ("end", _) => s.ended = true,
                (_, Some(p)) if !e.repo.is_empty() => {
                    let n = file_ids.len() as u32;
                    let id = *file_ids.entry((e.repo.clone(), p.clone())).or_insert_with(|| {
                        ix.files.push((e.repo.clone(), p.clone()));
                        n
                    });
                    if s.turns.is_empty() {
                        s.turns.push(Turn { at: e.at, files: Vec::new() });
                    }
                    let t = s.turns.last_mut().expect("pushed");
                    match t.files.iter_mut().find(|f| f.0 == id) {
                        Some(f) => f.1 = f.1.max(e.at),
                        None => t.files.push((id, e.at)),
                    }
                }
                _ => {}
            }
        }
        if let Some(s) = cur.take() {
            ix.push(s);
        }
        // Common ground: files three or more people changed.
        let mut who: HashMap<u32, HashSet<&str>> = HashMap::new();
        for s in &ix.sessions {
            for f in s.files() {
                who.entry(f).or_default().insert(&s.person);
            }
        }
        ix.common = who.into_iter().filter(|(_, p)| p.len() >= COMMON_PEOPLE).map(|(f, _)| f).collect();
        ix.shared_v = (0..ix.files.len())
            .map(|f| ix.common.contains(&(f as u32)) || !shared(&ix.files[f].1).is_empty())
            .collect();
        ix.counted_v = ix
            .sessions
            .iter()
            .map(|s| {
                let mut seen = HashSet::new();
                s.turns
                    .iter()
                    .filter(|t| t.files.len() <= WIDE)
                    .flat_map(|t| t.files.iter().map(|f| f.0))
                    .filter(|f| !ix.shared_v[*f as usize] && seen.insert(*f))
                    .collect()
            })
            .collect();
        // How many counted files lie under each folder, for "too wide".
        let mut held: HashSet<u32> = HashSet::new();
        for s in &ix.sessions {
            held.extend(ix.counted(s));
        }
        for f in held {
            let (repo, path) = &ix.files[f as usize];
            *ix.all_n.entry(repo.clone()).or_default() += 1;
            let mut d = folder(path);
            while !d.is_empty() {
                *ix.under_n.entry((repo.clone(), d.to_string())).or_default() += 1;
                d = folder(d);
            }
        }
        ix
    }

    fn push(&mut self, s: Sess) {
        // Sessions with nothing of a place (only prompts) still count for who worked when, not for where.
        self.by_id.insert(s.id.clone(), self.sessions.len());
        self.sessions.push(s);
    }

    pub fn path(&self, f: u32) -> &str {
        &self.files[f as usize].1
    }
    pub fn repo(&self, f: u32) -> &str {
        &self.files[f as usize].0
    }
    pub fn get(&self, id: &str) -> Option<&Sess> {
        self.by_id.get(id).map(|i| &self.sessions[*i])
    }

    /// Common ground, by place or by how many people changed it.
    pub fn is_shared(&self, f: u32) -> bool {
        self.shared_v
            .get(f as usize)
            .copied()
            .unwrap_or_else(|| self.common.contains(&f) || !shared(self.path(f)).is_empty())
    }

    /// The files of a session that can make it near: in turns of [`WIDE`] files or fewer, not common ground.
    pub fn counted(&self, s: &Sess) -> Vec<u32> {
        if let Some(c) = self.by_id.get(&s.id).and_then(|i| self.counted_v.get(*i)) {
            return c.clone();
        }
        let mut seen = HashSet::new();
        s.turns
            .iter()
            .filter(|t| t.files.len() <= WIDE)
            .flat_map(|t| t.files.iter().map(|f| f.0))
            .filter(|f| !self.is_shared(*f) && seen.insert(*f))
            .collect()
    }

    /// Whether a folder is too wide to say that two people in it are near: the top, a folder one deep, or one that holds
    /// more than a quarter of the counted files held in its repository.
    pub fn wide(&self, repo: &str, dir: &str) -> bool {
        if dir.is_empty() || !dir.contains('/') {
            return true;
        }
        let n = self.under_n.get(&(repo.to_string(), dir.to_string())).copied().unwrap_or(0);
        n * 4 > self.all_n.get(repo).copied().unwrap_or(0)
    }

    /// Your files: what your sessions changed in the days held before `now`, in turns of [`WIDE`] files or fewer, not
    /// common ground, each with when you last changed it.
    pub fn memory(&self, me: &str, now: i64) -> HashMap<u32, i64> {
        let mut out: HashMap<u32, i64> = HashMap::new();
        for s in self.sessions.iter().filter(|s| s.person == me) {
            for t in s.turns.iter().filter(|t| t.files.len() <= WIDE && t.at >= now - KEEP_DAYS * DAY_MS && t.at <= now)
            {
                for &(f, at) in &t.files {
                    if !self.is_shared(f) {
                        let e = out.entry(f).or_insert(at);
                        *e = (*e).max(at);
                    }
                }
            }
        }
        out
    }

    /// Distinct folder paths held (for the page's way of saying a folder so that two never read alike).
    pub fn dirs(&self) -> Vec<String> {
        let mut d: Vec<String> =
            self.files.iter().map(|(_, p)| folder(p).to_string()).filter(|d| !d.is_empty()).collect();
        d.sort();
        d.dedup();
        d
    }
}

/// How near a teammate's session is to you, the strongest reason.
#[derive(Debug, Clone, PartialEq)]
pub enum Near {
    /// Files both changed today: (file, your session, your label, yours is live, when you changed it).
    Same(Vec<(u32, String, String, bool, i64)>),
    /// Both working now under one folder: (folder, your session, your label, one of their files there, how many).
    Here(String, String, String, u32, usize),
    /// Files you changed in the days held: (file, when you last changed it), the latest first.
    Lately(Vec<(u32, i64)>),
}

/// Whether a session runs now, as the caller knows it.
pub trait Live {
    fn live(&self, s: &Sess) -> bool;
}

impl Index {
    /// How near `x` is to `me`, from `mine` (your files, [`Index::memory`]); `midnight` is the start of today.
    pub fn near(
        &self,
        me: &str,
        x: &Sess,
        mine: &HashMap<u32, i64>,
        midnight: i64,
        now: i64,
        live: &dyn Live,
    ) -> Option<Near> {
        let theirs = self.counted(x);
        if theirs.is_empty() || x.person == me {
            return None;
        }
        let own: Vec<&Sess> = self.sessions.iter().filter(|s| s.person == me).collect();
        // (a) a file both changed today, in turns of WIDE files or fewer
        let mut today: HashMap<u32, (String, String, bool, i64)> = HashMap::new();
        for s in &own {
            for t in s.turns.iter().filter(|t| t.files.len() <= WIDE) {
                for &(f, at) in &t.files {
                    if at >= midnight && at <= now && !self.is_shared(f) {
                        today.insert(f, (s.id.clone(), s.label.clone(), live.live(s), at));
                    }
                }
            }
        }
        let theirs_today: HashSet<u32> = x
            .turns
            .iter()
            .filter(|t| t.files.len() <= WIDE)
            .flat_map(|t| t.files.iter().filter(|f| f.1 >= midnight).map(|f| f.0))
            .collect();
        let same: Vec<_> = theirs
            .iter()
            .filter(|f| theirs_today.contains(f))
            .filter_map(|f| today.get(f).map(|(s, l, lv, at)| (*f, s.clone(), l.clone(), *lv, *at)))
            .collect();
        if !same.is_empty() {
            return Some(Near::Same(same));
        }
        // (b) both working now in one folder: the deepest folder they share; of folders as deep, the one both changed most in
        if live.live(x) {
            let mut best: Option<(String, usize, usize, &Sess, u32)> = None;
            for s in own.iter().filter(|s| live.live(s) && s.repo == x.repo) {
                let mine_c = self.counted(s);
                let mut dirs: HashSet<String> = HashSet::new();
                for &g in &mine_c {
                    for &f in &theirs {
                        dirs.insert(common(self.path(f), self.path(g)));
                    }
                }
                for d in dirs {
                    if self.wide(&x.repo, &d) {
                        continue;
                    }
                    let dp = d.split('/').count();
                    let k = theirs
                        .iter()
                        .filter(|f| under(self.path(**f), &d))
                        .count()
                        .min(mine_c.iter().filter(|f| under(self.path(**f), &d)).count());
                    let file = *theirs.iter().find(|f| under(self.path(**f), &d)).unwrap_or(&theirs[0]);
                    if best.as_ref().is_none_or(|b| dp > b.1 || (dp == b.1 && k > b.2)) {
                        best = Some((d, dp, k, s, file));
                    }
                }
            }
            if let Some((d, _, _, s, file)) = best {
                let n = theirs.iter().filter(|f| under(self.path(**f), &d)).count();
                return Some(Near::Here(d, s.id.clone(), s.label.clone(), file, n));
            }
        }
        // (c) a file you changed lately
        let mut lately: Vec<(u32, i64)> = theirs.iter().filter_map(|f| mine.get(f).map(|at| (*f, *at))).collect();
        if !lately.is_empty() {
            lately.sort_by_key(|x| -x.1);
            return Some(Near::Lately(lately));
        }
        None
    }

    /// Finds folders, files and sessions whose words hold the query's words as a run. Folders by any of their names;
    /// a folder inside another answer is said by the outer one. Returns (folders, files): file ids and (repo, dir).
    pub fn find<'a>(&'a self, q: &str) -> (Vec<(String, String)>, Vec<u32>, Vec<bool>) {
        let q = words(q);
        let mut hits = vec![false; self.files.len()];
        if q.is_empty() {
            return (Vec::new(), Vec::new(), hits);
        }
        let mut cache: HashMap<&str, bool> = HashMap::new();
        let mut hit = |seg: &'a str| -> bool { *cache.entry(seg).or_insert_with(|| run(&q, &words(seg))) };
        let mut folders: BTreeMap<(String, String), ()> = BTreeMap::new();
        let mut files = Vec::new();
        for (i, (repo, path)) in self.files.iter().enumerate() {
            let seg: Vec<&str> = path.split('/').collect();
            let mut end = 0;
            for (k, s) in seg.iter().enumerate() {
                end += s.len() + usize::from(k > 0);
                if k + 1 < seg.len() && hit(s) {
                    hits[i] = true;
                    folders.insert((repo.clone(), path[..end].to_string()), ());
                }
            }
            if hit(seg[seg.len() - 1]) {
                hits[i] = true;
                files.push(i as u32);
            }
        }
        let all: Vec<(String, String)> = folders.into_keys().collect();
        let outer: Vec<(String, String)> =
            all.iter().filter(|f| !all.iter().any(|g| g != *f && g.0 == f.0 && under(&f.1, &g.1))).cloned().collect();
        files.sort_by(|a, b| self.files[*a as usize].cmp(&self.files[*b as usize]));
        (outer, files, hits)
    }

    /// Whether a path holds the query's words as a run in one of its names (the rule Find and a session's count share).
    pub fn path_hits(q: &[String], path: &str) -> bool {
        path.split('/').any(|s| run(q, &words(s)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ev(person: &str, session: &str, at: i64, kind: &str, path: Option<&str>) -> Ev {
        Ev {
            origin: format!("o-{person}"),
            session: session.into(),
            at,
            person: person.into(),
            label: session.into(),
            agent: "claude-code".into(),
            repo: "acme/web".into(),
            kind: kind.into(),
            path: path.map(str::to_string),
        }
    }

    struct All;
    impl Live for All {
        fn live(&self, _: &Sess) -> bool {
            true
        }
    }

    #[test]
    fn words_split_as_the_page_does() {
        assert_eq!(words("issueDetails_v2-x.tsx"), ["issue", "details", "v2", "x", "tsx"]);
        assert!(run(&words("issue det"), &words("issueDetails")));
        assert!(!run(&words("details issue"), &words("issueDetails")));
        assert_eq!(common("a/b/c/x.rs", "a/b/d/y.rs"), "a/b");
        assert!(under("a/b/c.rs", "a/b") && !under("a/bc/d.rs", "a/b") && under("x", ""));
        assert_eq!(shared("package.json"), "manifest");
        assert_eq!(shared("web/.github/x.yml"), "ci");
        assert_eq!(shared("src/a/b.rs"), "");
    }

    #[test]
    fn near_is_the_strongest_reason_and_a_sweep_makes_nothing_near() {
        let mut e = vec![
            ev("alice", "a1", 10, "prompt", None),
            ev("alice", "a1", 11, "file", Some("src/pay/limits.rs")),
            ev("alice", "a1", 12, "file", Some("src/pay/rules/one.rs")),
            ev("bob", "b1", 20, "prompt", None),
            ev("bob", "b1", 21, "file", Some("src/pay/limits.rs")),
            ev("carol", "c1", 20, "prompt", None),
            ev("carol", "c1", 21, "file", Some("src/pay/rules/two.rs")),
            ev("dana", "d1", 20, "prompt", None),
        ];
        // dana's one turn of 50 files touches alice's file too: a sweep, near nobody
        for i in 0..50 {
            e.push(ev("dana", "d1", 21, "file", Some(&format!("src/x{i}/f.rs"))));
        }
        e.push(ev("dana", "d1", 21, "file", Some("src/pay/rules/one.rs")));
        // eve's work elsewhere makes src/pay/rules a narrow folder of what is held
        for i in 0..10 {
            e.push(ev("eve", "e1", 30, "file", Some(&format!("lib/e{i}/g.rs"))));
        }
        e.sort_by(|a, b| (&a.origin, &a.session, a.at).cmp(&(&b.origin, &b.session, b.at)));
        let ix = Index::build(&e);
        let mine = ix.memory("alice", 100);
        let n = |id: &str| ix.near("alice", ix.get(id).unwrap(), &mine, 0, 100, &All);
        assert!(matches!(n("b1"), Some(Near::Same(_))));
        match n("c1") {
            Some(Near::Here(d, ..)) => assert_eq!(d, "src/pay/rules"),
            o => panic!("{o:?}"),
        }
        assert_eq!(n("d1"), None);
        let (folders, files, _) = ix.find("rules");
        assert_eq!(folders, [("acme/web".to_string(), "src/pay/rules".to_string())]);
        assert!(files.is_empty());
    }

    /// Not a check: how long the index takes on a large team's held days (20 people, 14 days, 8,000 files, about
    /// 110,000 changes). `cargo test --bin huddle places_scale -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn places_scale() {
        struct Never;
        impl Live for Never {
            fn live(&self, _: &Sess) -> bool {
                false
            }
        }
        let mut seed: u64 = 7;
        let mut rnd = move |n: u64| {
            seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            (seed >> 33) % n
        };
        let path = |a: u64, b: u64, c: u64| format!("area{a}/part{b}/mod{}/file{c}.rs", c % 7);
        let day = 86_400_000i64;
        let t0 = 1_800_000_000_000i64;
        let mut evs = Vec::new();
        for p in 0..20u64 {
            let who = format!("p{p}");
            let home = p % 10;
            for d in 0..14i64 {
                for k in 0..10i64 {
                    let sid = format!("{who}-{d}-{k}");
                    let mut at = t0 + d * day + k * 2_400_000;
                    for _ in 0..3 {
                        evs.push(ev(&who, &sid, at, "prompt", None));
                        for _ in 0..8 {
                            at += 1000;
                            let f = path(if rnd(5) == 0 { rnd(10) } else { home }, rnd(16), rnd(50));
                            evs.push(ev(&who, &sid, at, "file", Some(&f)));
                        }
                    }
                    evs.push(ev(&who, &sid, at + 1000, "end", None));
                }
                if d % 2 == p as i64 % 2 {
                    let sid = format!("{who}-{d}-sweep");
                    let mut at = t0 + d * day + 30_000_000;
                    evs.push(ev(&who, &sid, at, "prompt", None));
                    for _ in 0..300 {
                        at += 100;
                        let f = path(rnd(10), rnd(16), rnd(50));
                        evs.push(ev(&who, &sid, at, "file", Some(&f)));
                    }
                }
            }
        }
        evs.sort_by(|a, b| (&a.origin, &a.session, a.at).cmp(&(&b.origin, &b.session, b.at)));
        let now = t0 + 13 * day + 20 * 3_600_000;
        let midnight = t0 + 13 * day;
        let t = std::time::Instant::now();
        let ix = Index::build(&evs);
        let build = t.elapsed();
        let t = std::time::Instant::now();
        let mine = ix.memory("p0", now);
        let memory = t.elapsed();
        let t = std::time::Instant::now();
        let today: Vec<&Sess> = ix.sessions.iter().filter(|s| s.start >= midnight).collect();
        let near = today.iter().filter(|s| ix.near("p0", s, &mine, midnight, now, &Never).is_some()).count();
        let near_t = t.elapsed();
        let t = std::time::Instant::now();
        let (fo, fi, _) = ix.find("file1");
        let find = t.elapsed();
        let t = std::time::Instant::now();
        let dirs = ix.dirs();
        let dirs_t = t.elapsed();
        println!(
            "{} events, {} files, {} sessions: build {build:?}; memory {memory:?} ({} files); near for {} of today's \
             sessions {near_t:?} ({near} near); find {find:?} ({} folders, {} files); dirs {dirs_t:?} ({})",
            evs.len(),
            ix.files.len(),
            ix.sessions.len(),
            mine.len(),
            today.len(),
            fo.len(),
            fi.len(),
            dirs.len()
        );
    }
}
