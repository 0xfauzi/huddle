use std::process::{Command, Stdio};

#[derive(Debug, Clone, Default)]
pub struct GitInfo {
    pub root: Option<String>,
    /// `owner/name` from the origin remote, or the checkout's directory name.
    pub repo: Option<String>,
    pub branch: Option<String>,
}

pub fn lookup(cwd: &str) -> GitInfo {
    let run = |args: &[&str]| {
        let mut cmd = Command::new("git");
        cmd.arg("-C").arg(cwd).args(args).stderr(Stdio::null());
        // CREATE_NO_WINDOW: `huddle mcp` started by an agent without a console would flash one per lookup.
        #[cfg(windows)]
        std::os::windows::process::CommandExt::creation_flags(&mut cmd, 0x0800_0000);
        let out = cmd.output().ok()?;
        let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
        (out.status.success() && !s.is_empty()).then_some(s)
    };
    let Some(root) = run(&["rev-parse", "--show-toplevel"]) else {
        return GitInfo::default();
    };
    let branch = run(&["rev-parse", "--abbrev-ref", "HEAD"]);
    let repo = run(&["config", "--get", "remote.origin.url"])
        .as_deref()
        .and_then(repo_slug)
        .or_else(|| root.rsplit('/').next().map(str::to_string));
    GitInfo { root: Some(root), repo, branch }
}

/// `git@github.com:acme/api.git`, `https://github.com/acme/api`, `ssh://git@host:22/acme/api.git` -> `acme/api`.
pub fn repo_slug(url: &str) -> Option<String> {
    let url = url.trim().trim_end_matches('/');
    let url = url.strip_suffix(".git").unwrap_or(url);
    let mut parts = url.rsplit(['/', ':']).filter(|p| !p.is_empty());
    let name = parts.next()?;
    match parts.next() {
        Some(owner) if !owner.contains('@') && !owner.contains('.') => Some(format!("{owner}/{name}")),
        _ => Some(name.to_string()),
    }
}

/// Runs git in `cwd`: what it printed, trimmed, or None when it failed or said nothing.
fn said(cwd: &str, args: &[&str]) -> Option<String> {
    let out = crate::util::no_window(Command::new("git"))
        .arg("-C")
        .arg(cwd)
        .args(args)
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (out.status.success() && !s.is_empty()).then_some(s)
}

/// What is known of a folder that has no origin remote.
#[derive(Debug, Clone, PartialEq)]
pub enum NoOrigin {
    /// In no git repository.
    NoRepo,
    /// In the repository at `root`, whose only other remote, if it has exactly one and its address is one
    /// `remote_address` takes, is `other` (its name and address).
    NoRemote { root: String, other: Option<(String, String)> },
}

/// Why `cwd` has no repository others know it by; None when it has an origin remote.
pub fn no_origin(cwd: &str) -> Option<NoOrigin> {
    let Some(root) = said(cwd, &["rev-parse", "--show-toplevel"]) else { return Some(NoOrigin::NoRepo) };
    if said(cwd, &["config", "--get", "remote.origin.url"]).is_some() {
        return None;
    }
    let names = said(cwd, &["remote"]).unwrap_or_default();
    let mut names = names.lines();
    let other = match (names.next(), names.next()) {
        (Some(n), None) => said(cwd, &["config", "--get", &format!("remote.{n}.url")])
            .and_then(|u| remote_address(&u).ok())
            .map(|(u, _)| (n.to_string(), u)),
        _ => None,
    };
    Some(NoOrigin::NoRemote { root, other })
}

/// A repository's address as a person typed or pasted it, as it is written down for git, and the repository it names
/// (`repo_slug`). Only addresses on another computer by https, http or ssh: git runs a program for some others
/// (`ext::`), and a path on this computer names nothing for anyone else. One that holds a password or a token is
/// refused, as it would be shown in a window and kept in the repository's settings.
pub fn remote_address(typed: &str) -> Result<(String, String), String> {
    let t = typed.trim();
    let example = "Paste the address the repository is cloned with, such as https://github.com/acme/api.";
    if t.is_empty() {
        return Err(example.into());
    }
    let odd = |c: char| c.is_whitespace() || c.is_control() || !c.is_ascii() || "?#\\'\"`$;&|<>(){}*".contains(c);
    if t.len() > 300 || t.starts_with('-') || t.contains(odd) || t.contains("::") {
        return Err(format!("That is not the address of a repository. {example}"));
    }
    let bad = || format!("That is not the address of a repository on another computer. {example}");
    let host_ok = |h: &str| {
        !h.is_empty() && !h.starts_with(['-', '.']) && h.chars().all(|c| c.is_ascii_alphanumeric() || "-._".contains(c))
    };
    let user_ok = |u: &str| {
        !u.is_empty() && !u.starts_with('-') && u.chars().all(|c| c.is_ascii_alphanumeric() || "-._".contains(c))
    };
    let (url, host, path) = if let Some((scheme, rest)) = t.split_once("://") {
        let scheme = scheme.to_ascii_lowercase();
        let (who, path) = rest.split_once('/').ok_or_else(bad)?;
        let (user, at) = match who.rsplit_once('@') {
            Some((u, h)) => (Some(u), h),
            None => (None, who),
        };
        let host = match at.split_once(':') {
            Some((h, port)) if port.parse::<u16>().is_ok() => h,
            Some(_) => return Err(bad()),
            None => at,
        };
        match (scheme.as_str(), user) {
            ("https" | "http", Some(_)) => {
                return Err("Leave out what stands before the @: it may be a password, and this address is shown and \
                            kept as it is."
                    .into());
            }
            ("https" | "http" | "ssh", u) if u.is_none_or(user_ok) => {}
            _ => return Err(bad()),
        }
        (format!("{scheme}://{rest}"), host, path)
    } else if let Some((who, path)) = t.split_once(':') {
        // `git@github.com:acme/api.git`, as ssh has it.
        let (user, host) = who.rsplit_once('@').ok_or_else(bad)?;
        if !user_ok(user) {
            return Err(bad());
        }
        (t.to_string(), host, path)
    } else {
        // `github.com/acme/api`, as people write it.
        let (host, path) = t.split_once('/').ok_or_else(bad)?;
        if !host.contains('.') {
            return Err(bad());
        }
        (format!("https://{t}"), host, path)
    };
    let parts: Vec<&str> = path.trim_matches('/').split('/').collect();
    if !host_ok(host) || parts.iter().any(|p| p.is_empty() || *p == "." || *p == ".." || *p == ".git") {
        return Err(bad());
    }
    let host = host.to_ascii_lowercase();
    if matches!(host.as_str(), "github.com" | "bitbucket.org" | "codeberg.org") && parts.len() != 2 {
        return Err(format!("On {host} a repository's address ends with its owner and its name. {example}"));
    }
    let url = url.trim_end_matches('/').to_string();
    let repo = repo_slug(&url).ok_or_else(bad)?;
    Ok((url, repo))
}

/// Adds the remote origin to the repository that holds `cwd`. It changes only that repository's own settings: nothing
/// is fetched, pushed or asked of the address.
pub fn add_origin(cwd: &str, url: &str) -> Result<(), String> {
    let out = crate::util::no_window(Command::new("git"))
        .arg("-C")
        .arg(cwd)
        .args(["remote", "add", "--", "origin", url])
        .stdin(Stdio::null())
        .output()
        .map_err(|e| format!("git did not start: {e}"))?;
    if out.status.success() { Ok(()) } else { Err(String::from_utf8_lossy(&out.stderr).trim().to_string()) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn addresses_people_paste() {
        let ok = |t: &str, url: &str, repo: &str| {
            assert_eq!(remote_address(t), Ok((url.to_string(), repo.to_string())), "{t}");
        };
        ok("https://github.com/acme/api", "https://github.com/acme/api", "acme/api");
        ok(" https://github.com/acme/api.git/ ", "https://github.com/acme/api.git", "acme/api");
        ok("github.com/acme/api", "https://github.com/acme/api", "acme/api");
        ok("git@github.com:acme/api.git", "git@github.com:acme/api.git", "acme/api");
        ok("ssh://git@host.example:22/acme/api.git", "ssh://git@host.example:22/acme/api.git", "acme/api");
        ok("https://gitlab.com/acme/tools/api", "https://gitlab.com/acme/tools/api", "tools/api");
        for no in [
            "",
            "api",
            "acme/api",
            "https://github.com",
            "https://github.com/acme",
            "https://github.com/acme/api/tree/main",
            "https://github.com/acme/api?tab=readme",
            "https://me:secret@github.com/acme/api",
            "https://secret@github.com/acme/api",
            "ext::sh -c id",
            "ext::sh",
            "--upload-pack=id",
            "-oProxyCommand=id:acme/api",
            "-o@host:acme/api",
            "git@-oProxyCommand:acme/api",
            "ssh://-oProxyCommand=id/acme/api",
            "file:///srv/git/api.git",
            "/srv/git/api.git",
            "../api",
            "https://host.example/../api",
            "https://host.example/a b",
            "https://host.example/a\nb",
        ] {
            assert!(remote_address(no).is_err(), "{no}");
        }
    }

    #[test]
    fn a_folder_says_what_it_lacks_and_an_origin_is_added_to_it() {
        let d = std::env::temp_dir().join(format!("huddle-origin-{}", ulid::Ulid::generate()));
        let sub = d.join("repo").join("src");
        std::fs::create_dir_all(&sub).unwrap();
        let at = |p: &std::path::Path| p.display().to_string();
        assert_eq!(no_origin(&at(&d)), Some(NoOrigin::NoRepo));
        let git =
            |args: &[&str]| assert!(Command::new("git").arg("-C").arg(&sub).args(args).status().unwrap().success());
        assert!(Command::new("git").args(["init", "-q"]).arg(d.join("repo")).status().unwrap().success());
        let Some(NoOrigin::NoRemote { root, other: None }) = no_origin(&at(&sub)) else { panic!() };
        assert!(root.ends_with("repo"), "{root}");
        git(&["remote", "add", "upstream", "https://github.com/acme/api"]);
        let Some(NoOrigin::NoRemote { other, .. }) = no_origin(&at(&sub)) else { panic!() };
        assert_eq!(other, Some(("upstream".into(), "https://github.com/acme/api".into())));
        add_origin(&at(&sub), "git@github.com:acme/api.git").unwrap();
        assert_eq!(no_origin(&at(&sub)), None);
        assert_eq!(lookup(&at(&sub)).repo.as_deref(), Some("acme/api"));
        assert!(add_origin(&at(&sub), "git@github.com:acme/web.git").is_err(), "one that is there is not replaced");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn slugs() {
        assert_eq!(repo_slug("git@github.com:acme/api.git").as_deref(), Some("acme/api"));
        assert_eq!(repo_slug("https://github.com/acme/api").as_deref(), Some("acme/api"));
        assert_eq!(repo_slug("https://github.com/acme/api.git/").as_deref(), Some("acme/api"));
        assert_eq!(repo_slug("ssh://git@host:22/acme/api.git").as_deref(), Some("acme/api"));
        assert_eq!(repo_slug("/srv/git/api.git").as_deref(), Some("git/api"));
        assert_eq!(repo_slug("git@host.com:api.git").as_deref(), Some("api"));
    }
}
