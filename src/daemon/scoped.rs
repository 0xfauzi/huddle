//! Projects, as the daemon holds its sessions to them: what each teammate's machine is told, which messages are
//! taken, and whom an agent's session can reach.

use super::{Daemon, directory::Target, test_daemon};
use crate::{
    config::Config,
    git::GitInfo,
    net::{Presence, Remote},
    project::Change,
    proto::*,
    team::TeamState,
    util,
};
use iroh::{EndpointId, SecretKey};
use std::{collections::HashMap, sync::Arc};
use ulid::Ulid;

fn reg(agent: &str, key: &str, cwd: &str) -> SessionReg {
    SessionReg {
        key: key.into(),
        agent: agent.into(),
        cwd: cwd.into(),
        agent_session_id: None,
        pid: None,
        tier: Tier::Pull,
        name: None,
        claude_dir: None,
    }
}

fn repo(name: &str) -> GitInfo {
    GitInfo { root: None, repo: Some(name.into()), branch: Some("main".into()) }
}

struct World {
    d: Arc<Daemon>,
    bob: SecretKey,
    carol: SecretKey,
    desk: SecretKey,
    /// Alex's sessions here: one in `acme/api`, one in `acme/web`, one outside any repository, and the terminal.
    api: String,
    web: String,
    notes: String,
    terminal: String,
}

/// Alex's machine, in a team with bob, carol and alex's own desktop. The project `api` lists `acme/api` and has alex
/// and bob in it; nothing lists `acme/web`; carol is in no project.
fn world() -> World {
    let d = Arc::new(test_daemon(Config {
        person: Some("alex".into()),
        inbound: crate::config::Inbound { default: crate::config::Policy::Accept, ..Default::default() },
        ..Default::default()
    }));
    let (bob, carol, desk) = (SecretKey::generate(), SecretKey::generate(), SecretKey::generate());
    let mut team = TeamState::found("acme", &d.person, &d.machine, &d.key);
    team.put_member(&d.key, bob.public(), "bob", "xps", true);
    team.put_member(&d.key, carol.public(), "carol", "air", true);
    team.put_member(&d.key, desk.public(), "alex", "desk", true);
    team.project_create(&d.key, "api", &["acme/api".into()]).unwrap();
    team.project_change(&d.key, "api", &Change { add: vec!["bob".into()], ..Default::default() }).unwrap();
    d.inner.lock().unwrap().team = Some(team);
    // The directory looks each folder's repository up again; these folders exist only here.
    for (cwd, git) in
        [("/work/api", repo("acme/api")), ("/work/web", repo("acme/web")), ("/home/alex/notes", GitInfo::default())]
    {
        d.git_cache.lock().unwrap().insert(cwd.into(), (std::time::Instant::now(), git));
    }
    let api = d.register(Some(1), reg("codex", "codex:api", "/work/api"), repo("acme/api")).unwrap().address;
    let web = d.register(Some(2), reg("codex", "codex:web", "/work/web"), repo("acme/web")).unwrap().address;
    let notes =
        d.register(Some(3), reg("codex", "codex:notes", "/home/alex/notes"), GitInfo::default()).unwrap().address;
    let mut term = reg("cli", "cli:terminal", "/work/web");
    term.name = Some("terminal".into());
    let terminal = d.register(None, term, repo("acme/web")).unwrap().address;
    World { d, bob, carol, desk, api, web, notes, terminal }
}

fn names(p: &Presence) -> Vec<&str> {
    let mut n: Vec<&str> = p.sessions.iter().map(|s| s.name.as_str()).collect();
    n.sort();
    n
}

fn name(address: &str) -> &str {
    address.split_once('/').unwrap().1
}

fn msg(from: &str, to: &str) -> Message {
    Message {
        id: Ulid::generate().to_string(),
        from: from.into(),
        from_agent: None,
        from_repo: None,
        to: to.into(),
        via: None,
        reply_to: None,
        body: "hello".into(),
        wake: false,
        notify: false,
        sent_at: 0,
        approval: None,
        files: Vec::new(),
        place: None,
    }
}

fn change(w: &World, c: Change) {
    let mut g = w.d.inner.lock().unwrap();
    g.team.as_mut().unwrap().project_change(&w.d.key, "api", &c).unwrap();
}

#[tokio::test]
async fn each_teammates_machine_is_told_only_of_the_sessions_its_projects_cover() {
    let w = world();
    let shared = w.d.sharing().await;
    let (api, web, notes) = (name(&w.api), name(&w.web), name(&w.notes));
    // Bob is in `api`: that session, and alex's terminal (they share a project). Not the session in a repository no
    // project lists, nor the one outside any.
    // (A terminal is told as a name mail can wait for, not as a session at work.)
    let bobs = shared.for_peer(&w.bob.public());
    assert_eq!(names(&bobs), [api]);
    assert_eq!(bobs.known, ["terminal"]);
    // Carol is in the team and in no project with alex: nothing, not even that alex is at a terminal.
    let carols = shared.for_peer(&w.carol.public());
    assert!(carols.sessions.is_empty() && carols.known.is_empty() && carols.kept.is_empty());
    // Alex's own desktop hears everything.
    let mut all = vec![api, web, notes];
    all.sort();
    assert_eq!(names(&shared.for_peer(&w.desk.public())), all);
    // A machine that isn't in the team, or was removed from it: nothing.
    assert!(shared.for_peer(&SecretKey::generate().public()).sessions.is_empty());
    {
        let mut g = w.d.inner.lock().unwrap();
        g.team.as_mut().unwrap().put_member(&w.d.key, w.desk.public(), "alex", "desk", false);
    }
    assert!(w.d.sharing().await.for_peer(&w.desk.public()).sessions.is_empty());
}

#[tokio::test]
async fn what_a_teammate_is_told_follows_the_project_as_it_changes() {
    let w = world();
    let told = async |peer: EndpointId| w.d.sharing().await.for_peer(&peer).sessions.len();
    assert_eq!((told(w.bob.public()).await, told(w.carol.public()).await), (1, 0));
    // The repository joins the project: its session is bob's to see. Carol joins: she sees what bob does.
    change(&w, Change { add_repos: vec!["acme/web".into()], add: vec!["carol".into()], ..Default::default() });
    assert_eq!((told(w.bob.public()).await, told(w.carol.public()).await), (2, 2));
    // Bob is taken out: nothing, at once.
    change(&w, Change { remove: vec!["bob".into()], ..Default::default() });
    assert_eq!((told(w.bob.public()).await, told(w.carol.public()).await), (0, 2));
    // Archived: nobody outside alex's own machines.
    change(&w, Change { archive: true, ..Default::default() });
    assert_eq!((told(w.carol.public()).await, told(w.desk.public()).await), (0, 3));
}

#[tokio::test]
async fn the_names_of_offline_sessions_are_told_like_the_sessions_were() {
    let w = world();
    for key in ["codex:api", "codex:web"] {
        let mut g = w.d.inner.lock().unwrap();
        let name = g.live.remove(key).unwrap().name;
        g.store.touch_session(&name, util::now_ms()).unwrap();
    }
    let shared = w.d.sharing().await;
    let bobs = shared.for_peer(&w.bob.public());
    assert!(bobs.known.iter().any(|n| n == name(&w.api)) && !bobs.known.iter().any(|n| n == name(&w.web)));
    assert_eq!(bobs.places.get(name(&w.api)).map(String::as_str), Some("acme/api"));
    // Which names are kept is for the person's own machines.
    assert!(bobs.kept.is_empty());
    assert!(shared.for_peer(&w.carol.public()).known.is_empty());
    let desks = shared.for_peer(&w.desk.public());
    assert!(desks.known.iter().any(|n| n == name(&w.web)) && desks.known.iter().any(|n| n == name(&w.api)));
}

#[test]
fn a_teammates_message_is_taken_only_for_a_session_of_a_project_they_are_in() {
    let w = world();
    let gone = format!("no session called alex/nobody on {}", w.d.machine);
    assert_eq!(w.d.receive(w.bob.public(), msg("bob/web", "alex/nobody")).unwrap(), ("refused".into(), gone));
    let take = |from: &SecretKey, sender: &str, to: &str| w.d.receive(from.public(), msg(sender, to)).unwrap();
    let refused = |to: &str| ("refused".to_string(), format!("no session called {to} on {}", w.d.machine));

    // Bob, in `api`: its session and alex's terminal.
    assert_ne!(take(&w.bob, "bob/web", &w.api).0, "refused");
    assert_ne!(take(&w.bob, "bob/web", &w.terminal).0, "refused");
    // The others he is told exactly what he is told of a name nobody has, so he can't tell they exist.
    assert_eq!(take(&w.bob, "bob/web", &w.web), refused(&w.web));
    assert_eq!(take(&w.bob, "bob/web", &w.notes), refused(&w.notes));
    // Carol, in no project: none of the sessions. Alex themselves, yes: everyone in the team may write to the person
    // (their own mailbox, on their Huddle page), project or not.
    for to in [&w.api, &w.web, &w.notes] {
        assert_eq!(take(&w.carol, "carol/x", to), refused(to));
    }
    assert_ne!(take(&w.carol, "carol/x", &w.terminal).0, "refused");
    // Alex's own desktop: all of them.
    for to in [&w.api, &w.web, &w.notes] {
        assert_ne!(take(&w.desk, "alex/other", to).0, "refused", "{to}");
    }
    // Nothing of the refused ones was kept.
    let g = w.d.inner.lock().unwrap();
    assert_eq!(g.store.unread_count(&w.web).unwrap(), 1);
    assert_eq!(g.store.unread_count(&w.api).unwrap(), 2);
}

#[test]
fn a_message_stops_being_taken_when_its_sender_leaves_the_project() {
    let w = world();
    assert_ne!(w.d.receive(w.bob.public(), msg("bob/web", &w.api)).unwrap().0, "refused");
    change(&w, Change { remove: vec!["bob".into()], ..Default::default() });
    assert_eq!(w.d.receive(w.bob.public(), msg("bob/web", &w.api)).unwrap().0, "refused");
    // Still in the team: what he writes to alex themselves still reaches alex.
    assert_ne!(w.d.receive(w.bob.public(), msg("bob/web", &w.terminal)).unwrap().0, "refused");
}

#[test]
fn an_offline_sessions_mail_is_held_to_its_project_too() {
    let w = world();
    for key in ["codex:api", "codex:web"] {
        let mut g = w.d.inner.lock().unwrap();
        let name = g.live.remove(key).unwrap().name;
        g.store.touch_session(&name, util::now_ms()).unwrap();
    }
    assert_eq!(w.d.receive(w.bob.public(), msg("bob/web", &w.api)).unwrap().0, "queued");
    assert_eq!(w.d.receive(w.bob.public(), msg("bob/web", &w.web)).unwrap().0, "refused");
}

#[test]
fn an_agent_reaches_a_teammates_session_only_within_its_own_project() {
    let w = world();
    // What bob's machine told this one: a session in the project's repository, one bob's engine should not have told
    // (a changed engine could), and his terminal.
    let row = |name: &str, agent: &str, repo: Option<&str>| SessionInfo {
        repo: repo.map(str::to_string),
        tier: Tier::Pull,
        ..w.d.row(name, agent, "/x", None)
    };
    let sessions = vec![
        row("api-cursor", "cursor", Some("acme/api")),
        row("web-cursor", "cursor", Some("acme/web")),
        row("terminal", "cli", None),
    ];
    let presence = Presence {
        sessions,
        known: vec!["api-old".into(), "web-old".into()],
        places: [("api-old".to_string(), "acme/api".to_string()), ("web-old".to_string(), "acme/web".to_string())]
            .into(),
        ..Default::default()
    };
    let remotes = HashMap::from([(w.bob.public(), Remote { presence, last_seen: util::now_ms(), online: true })]);
    let g = w.d.inner.lock().unwrap();
    let reach = |to: &str, from: Option<&str>| match w.d.resolve(&g, &remotes, to, from) {
        Ok(t) => t.iter().all(|t| matches!(t, Target::Remote { .. })),
        Err(_) => false,
    };
    // Alex's agent in `acme/api`: bob's session there (live or offline), and bob's terminal.
    assert!(reach("bob/api-cursor", Some("codex:api")));
    assert!(reach("bob/api-old", Some("codex:api")));
    assert!(reach("bob/terminal", Some("codex:api")));
    assert!(!reach("bob/web-cursor", Some("codex:api")));
    assert!(!reach("bob/web-old", Some("codex:api")));
    // Alex's agents outside the project reach none of bob's sessions: bob's machine would refuse the answer.
    for from in ["codex:web", "codex:notes"] {
        assert!(!reach("bob/api-cursor", Some(from)), "{from}");
        assert!(!reach("bob/api-old", Some(from)), "{from}");
    }
    // Alex at the terminal reaches what the machine was told.
    assert!(reach("bob/api-cursor", Some("cli:terminal")));
    assert!(reach("bob/api-cursor", None));
    // An agent's own person's sessions are its to reach wherever they work.
    assert!(w.d.resolve(&g, &remotes, name(&w.api), Some("codex:web")).is_ok());
}

#[tokio::test]
async fn the_directory_says_where_a_session_stands_and_lists_only_its_projects_sessions() {
    let w = world();
    let said = async |me: Option<&str>| w.d.who(me.map(str::to_string), None, false).await.unwrap().scope.unwrap();
    assert_eq!(said(None).await, "projects: api");
    assert!(said(Some("codex:api")).await.starts_with("project api:"));
    assert!(said(Some("codex:web")).await.starts_with("acme/web is in no project of yours"));
    assert!(said(Some("codex:notes")).await.starts_with("This session is in no repository"));
    let listed = w.d.projects().unwrap();
    assert_eq!(listed.len(), 1);
    assert!(listed[0].mine && listed[0].owner == "alex" && listed[0].left_out.is_empty());
    assert_eq!(listed[0].people.keys().collect::<Vec<_>>(), ["alex", "bob"]);
}
