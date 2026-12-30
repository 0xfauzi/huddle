//! Projects: which teammates may see and message which sessions.
//!
//! A project names repositories and people. A session is shown to, and takes messages from, another person's machine
//! only when a project lists the session's repository and both machines are in it. Being in the team alone shows
//! nothing.
//!
//! Each project is a chain of signed entries, every one a whole snapshot naming the entry it replaces (`prev`). The
//! team state keeps every entry it has seen, and what a project is now is worked out from all of them (`projects`),
//! so two machines holding the same entries agree whatever order those arrived in.
//!
//! - People are pinned to machine keys. A name in the roster frees up when its holder leaves, so a name alone could
//!   be taken over; a key cannot. A machine the person adds themself (its admission is signed by a machine of theirs
//!   that is in the project) is in without being pinned.
//! - Only a machine of one of the project's admins, as the entry being replaced names them, may sign the next entry.
//! - The person who created the project is its owner, for good: their machines may always sign. Where two entries
//!   replace the same one, the branch with more owner-signed entries wins, then the longer one. So an admin the
//!   owner demoted cannot get back in by signing a competing entry at an earlier point. Between two admins who are
//!   not the owner, neither can lock the other out for certain.

use crate::{
    passkey::{records, team::Fold},
    team::{Signed, TeamState, next_ts, plausible},
    util,
};
use anyhow::{Result, anyhow, bail};
use data_encoding::HEXLOWER;
use iroh::{EndpointId, SecretKey};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, HashMap};

const KIND: &str = "project";
/// Bounds on one entry and on how many a team keeps, so a state stays small enough to send whole.
const MAX_REPOS: usize = 64;
const MAX_PEOPLE: usize = 256;
const MAX_MACHINES: usize = 16;
pub const MAX_ENTRIES: usize = 4000;

/// One step in a project's history: all of what the project is from then on.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ProjectEntry {
    /// Derived from the creating machine's key and `nonce`, so nobody else can sign a first entry for it.
    pub project: String,
    pub nonce: String,
    /// 0 for the first entry, then one more than the entry replaced.
    pub seq: u64,
    /// The signature of the entry this one replaces.
    pub prev: Option<String>,
    pub name: String,
    /// Repositories as sessions report them (`owner/name`, or a checkout's directory name), lower case.
    pub repos: Vec<String>,
    /// Each person with the machines of theirs that are pinned.
    pub members: BTreeMap<String, Vec<EndpointId>>,
    pub admins: Vec<String>,
    pub archived: bool,
    pub ts: i64,
}

/// A project as it stands.
#[derive(Debug, Clone, PartialEq)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub repos: Vec<String>,
    /// Each person with their machines that are in the project and active in the team.
    pub people: BTreeMap<String, BTreeSet<EndpointId>>,
    pub admins: Vec<String>,
    pub owner: String,
    pub archived: bool,
    head: Signed<ProjectEntry>,
    first: Signed<ProjectEntry>,
}

impl Project {
    /// The entry the project derives from now.
    pub fn head(&self) -> &Signed<ProjectEntry> {
        &self.head
    }

    pub fn has(&self, machine: &EndpointId) -> bool {
        self.people.values().any(|m| m.contains(machine))
    }

    /// Whether it covers a session in `repo`: one it lists, or any (and a session outside every repository) if it
    /// lists `*`.
    pub fn lists(&self, repo: Option<&str>) -> bool {
        let repo = repo.map(repo_key);
        self.repos.iter().any(|r| r == EVERY || Some(r) == repo.as_ref())
    }
}

/// In a project's repositories: every session of its members, whatever it works in.
pub const EVERY: &str = "*";

/// A repository as projects list it and sessions report it: `acme/api`, whatever its case or a trailing `.git`.
pub fn repo_key(repo: &str) -> String {
    let r = repo.trim().trim_end_matches('/');
    r.strip_suffix(".git").unwrap_or(r).to_lowercase()
}

fn project_id(by: &EndpointId, nonce: &str) -> String {
    blake3::hash(format!("project/{by}/{nonce}").as_bytes()).to_hex()[..32].to_string()
}

fn plain(s: &str) -> bool {
    !s.is_empty() && s.len() <= 64 && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn hex(s: &str, len: usize) -> bool {
    s.len() == len && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn sorted<T: Ord>(v: &[T]) -> bool {
    v.windows(2).all(|w| w[0] < w[1])
}

/// Whether an entry is one this build writes. It depends on nothing but the entry, so every machine keeps or drops
/// it alike.
fn well_formed(e: &Signed<ProjectEntry>) -> bool {
    let b = &e.body;
    let repo_ok =
        |r: &String| r == EVERY || !r.is_empty() && r.len() <= 100 && *r == repo_key(r) && util::one_line(r, 100) == *r;
    let mut machines = BTreeSet::new();
    hex(&b.project, 32)
        && plain(&b.nonce)
        && plain(&b.name)
        && (b.seq == 0) == b.prev.is_none()
        && b.prev.as_deref().is_none_or(|p| hex(p, 128))
        && (b.seq > 0 || b.project == project_id(&e.by, &b.nonce))
        && b.repos.len() <= MAX_REPOS
        && sorted(&b.repos)
        && b.repos.iter().all(repo_ok)
        && !b.members.is_empty()
        && b.members.len() <= MAX_PEOPLE
        && b.members.iter().all(|(p, m)| plain(p) && !m.is_empty() && m.len() <= MAX_MACHINES && sorted(m))
        // A machine is one person's.
        && b.members.values().flatten().all(|m| machines.insert(*m))
        && !b.admins.is_empty()
        && sorted(&b.admins)
        && b.admins.iter().all(|a| b.members.contains_key(a))
}

/// What one machine may show and take, worked out once from the team state.
pub struct Scope {
    me: EndpointId,
    projects: Vec<Project>,
}

impl Scope {
    /// The projects this machine and `peer` are both in.
    fn shared<'a>(&'a self, peer: &'a EndpointId) -> impl Iterator<Item = &'a Project> {
        self.projects.iter().filter(move |p| p.has(&self.me) && p.has(peer))
    }

    /// Whether `peer` is in any project with this machine: what a person's own mailbox (`terminal`) goes by.
    pub fn shares_any(&self, peer: &EndpointId) -> bool {
        self.shared(peer).next().is_some()
    }

    /// Whether a session here in `repo` is `peer`'s to see and message.
    pub fn covers(&self, repo: Option<&str>, peer: &EndpointId) -> bool {
        self.shared(peer).any(|p| p.lists(repo))
    }

    /// Whether a project this machine and `peer` are both in covers both repositories: what an agent's session may
    /// reach from its own, and may be answered from.
    pub fn together(&self, a: Option<&str>, b: Option<&str>, peer: &EndpointId) -> bool {
        self.shared(peer).any(|p| p.lists(a) && p.lists(b))
    }

    /// The names of the projects this machine and `peer` are both in that cover `repo`, in name order.
    pub fn shared_names(&self, repo: Option<&str>, peer: &EndpointId) -> Vec<String> {
        let mut v: Vec<String> = self.shared(peer).filter(|p| p.lists(repo)).map(|p| p.name.clone()).collect();
        v.sort();
        v
    }

    /// The names of this machine's projects that cover `repo`.
    pub fn names(&self, repo: Option<&str>) -> Vec<String> {
        self.projects.iter().filter(|p| p.has(&self.me) && p.lists(repo)).map(|p| p.name.clone()).collect()
    }

    /// The names of the projects this machine is in.
    pub fn mine(&self) -> Vec<String> {
        self.projects.iter().filter(|p| p.has(&self.me)).map(|p| p.name.clone()).collect()
    }
}

/// Whether `peer` may be told of, and reach, a session on the machine whose scope is `scope` and whose person is
/// `owner`. This is the one rule that presence, mail and the activity log go by: an active member's machine sees all
/// of its own person's sessions, and another person's only where a project both machines are in covers the session's
/// repository (a person's own mailbox, `cli`: any project in common).
pub fn may_see(team: &TeamState, scope: &Scope, owner: &str, peer: &EndpointId, repo: Option<&str>, cli: bool) -> bool {
    let Some(m) = team.member(peer).filter(|_| team.is_active(peer)) else { return false };
    m.person == owner || if cli { scope.shares_any(peer) } else { scope.covers(repo, peer) }
}

/// A change to a project, as asked for at the command line.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Change {
    #[serde(default)]
    pub add: Vec<String>,
    #[serde(default)]
    pub remove: Vec<String>,
    #[serde(default)]
    pub add_repos: Vec<String>,
    #[serde(default)]
    pub remove_repos: Vec<String>,
    #[serde(default)]
    pub add_admins: Vec<String>,
    #[serde(default)]
    pub remove_admins: Vec<String>,
    #[serde(default)]
    pub archive: bool,
}

impl TeamState {
    /// The machines `person` has in a project that pins `pins` for them: those, and every machine one of them let
    /// into the team under the same name (another computer of the person's, added by the person).
    fn person_machines(&self, fold: &Fold, person: &str, pins: &[EndpointId]) -> BTreeSet<EndpointId> {
        let mut set: BTreeSet<EndpointId> = pins.iter().copied().collect();
        loop {
            let before = set.len();
            for a in self.admissions.values() {
                // Once the team checks passkeys, only a screen-trusted computer brings the computers it lets in into
                // the person's projects: an agent in a workspace cannot put a computer of its own there (DESIGN.md
                // 4.7). Such a computer is in once a project entry pins it.
                let vouches = !fold.on || fold.trusted.contains(&a.by);
                if a.by != a.body.endpoint && a.body.person == person && set.contains(&a.by) && vouches {
                    set.insert(a.body.endpoint);
                }
            }
            if set.len() == before {
                return set;
            }
        }
    }

    /// The person `machine` is in `entry`, if any.
    fn person_in(&self, fold: &Fold, entry: &ProjectEntry, machine: &EndpointId) -> Option<String> {
        entry
            .members
            .iter()
            .find(|(p, pins)| self.person_machines(fold, p, pins).contains(machine))
            .map(|(p, _)| p.clone())
    }

    /// The owner of the project `first` starts: the person its signer pinned itself as, who must be an admin of it.
    fn owner_of(first: &Signed<ProjectEntry>) -> Option<&String> {
        let b = &first.body;
        b.members.iter().find(|(p, pins)| pins.contains(&first.by) && b.admins.contains(p)).map(|(p, _)| p)
    }

    /// Whether `machine` is the owner's: one pinned in the first entry, or one of the owner's as `entry` has them.
    fn is_owners(&self, fold: &Fold, first: &Signed<ProjectEntry>, entry: &ProjectEntry, machine: &EndpointId) -> bool {
        let Some(owner) = Self::owner_of(first) else { return false };
        let pinned = |e: &ProjectEntry| {
            e.members.get(owner).is_some_and(|p| self.person_machines(fold, owner, p).contains(machine))
        };
        pinned(&first.body) || pinned(entry)
    }

    /// Whether `machine` may sign the entry that replaces `entry`.
    fn may_change(
        &self,
        fold: &Fold,
        first: &Signed<ProjectEntry>,
        entry: &ProjectEntry,
        machine: &EndpointId,
    ) -> bool {
        self.is_owners(fold, first, entry, machine)
            || self.person_in(fold, entry, machine).is_some_and(|p| entry.admins.contains(&p))
    }

    /// Every project as it stands, archived ones too, by name.
    pub fn projects(&self) -> Vec<Project> {
        let fold = &Fold::of(self);
        let admitted = self.admitted();
        let active: BTreeSet<EndpointId> = self.active().map(|m| m.endpoint).collect();
        let mut by_project: BTreeMap<&str, Vec<&Signed<ProjectEntry>>> = BTreeMap::new();
        for e in self.projects.values().filter(|e| admitted.contains(&e.by) && well_formed(e)) {
            by_project.entry(&e.body.project).or_default().push(e);
        }
        let mut out = Vec::new();
        for entries in by_project.values() {
            let firsts = entries
                .iter()
                .filter(|e| e.body.seq == 0 && Self::owner_of(e).is_some() && self.entry_counts(fold, e, None));
            // Only the creating machine can sign a first entry for an id; if it signed two, the branch that wins below.
            let best =
                firsts.filter_map(|first| self.head(fold, first, entries).map(|(score, head)| (score, first, head)));
            let Some((_, first, head)) = best.max_by(|a, b| a.0.cmp(&b.0)) else { continue };
            let b = &head.body;
            let people = b
                .members
                .iter()
                .map(|(p, pins)| {
                    (p.clone(), self.person_machines(fold, p, pins).intersection(&active).copied().collect())
                })
                .collect();
            out.push(Project {
                id: b.project.clone(),
                name: b.name.clone(),
                repos: b.repos.clone(),
                people,
                admins: b.admins.clone(),
                owner: Self::owner_of(first).cloned().unwrap_or_default(),
                archived: b.archived,
                head: (*head).clone(),
                first: (**first).clone(),
            });
        }
        out.sort_by(|a, b| (&a.name, &a.id).cmp(&(&b.name, &b.id)));
        out
    }

    /// The entry a project stands at, starting from `first`, with the score its branch won by: at each entry, the
    /// allowed replacement whose own branch has the most owner-signed entries, then is longest, then is oldest.
    fn head<'a>(
        &self,
        fold: &Fold,
        first: &'a Signed<ProjectEntry>,
        entries: &[&'a Signed<ProjectEntry>],
    ) -> Option<(Score<'a>, &'a Signed<ProjectEntry>)> {
        let mut children: HashMap<&str, Vec<&'a Signed<ProjectEntry>>> = HashMap::new();
        for e in entries {
            if let Some(prev) = &e.body.prev {
                children.entry(prev.as_str()).or_default().push(e);
            }
        }
        // Later entries first, so each entry's replacements are scored before it is.
        let mut order: Vec<&'a Signed<ProjectEntry>> = entries.to_vec();
        order.sort_by_key(|e| std::cmp::Reverse(e.body.seq));
        // For each entry: its branch's score from it on, and the entry that branch ends at.
        let mut best: HashMap<&str, (Score<'a>, &'a Signed<ProjectEntry>)> = HashMap::new();
        for e in order {
            let next = children
                .get(e.sig.as_str())
                .into_iter()
                .flatten()
                .filter(|c| c.body.seq == e.body.seq + 1 && c.body.project == e.body.project)
                .filter(|c| self.may_change(fold, first, &e.body, &c.by))
                .filter(|c| self.entry_counts(fold, c, Some(&e.body)))
                .filter_map(|c| best.get(c.sig.as_str()).map(|(score, end)| (score.clone(), *end)))
                .max_by(|a, b| a.0.cmp(&b.0));
            let owners = usize::from(e.body.seq > 0 && self.is_owners(fold, first, &e.body, &e.by));
            let (score, end) = match next {
                Some((s, end)) => (Score { owners: s.owners + owners, len: s.len + 1, ..s }, end),
                None => (Score { owners, len: 1, ts: std::cmp::Reverse(e.body.ts), sig: std::cmp::Reverse(&e.sig) }, e),
            };
            // An entry's own time and signature break ties between it and its siblings.
            let score = Score { ts: std::cmp::Reverse(e.body.ts), sig: std::cmp::Reverse(&e.sig), ..score };
            best.insert(e.sig.as_str(), (score, end));
        }
        best.remove(first.sig.as_str())
    }

    /// Whether the entry `e`, replacing `prev`, counts: once the team checks passkeys, an entry that lets more in,
    /// signed by a computer that is not screen-trusted, counts only with its person's passkey confirmation of exactly
    /// it (DESIGN.md 4.7). One that does not count is as if absent, and the entries after it fall with it.
    fn entry_counts(&self, fold: &Fold, e: &Signed<ProjectEntry>, prev: Option<&ProjectEntry>) -> bool {
        if !fold.on || fold.trusted.contains(&e.by) || !records::project_raises(prev, &e.body) {
            return true;
        }
        fold.counts(self, &e.by, &e.sig, |stamp, rp| records::project(self, e, prev, stamp, rp))
    }

    /// Why the newest entries of project `which` that let more in do not count here yet, if any: for `huddle doctor`
    /// and the page, on the computer that signed them.
    pub fn project_unconfirmed(&self, by: &EndpointId) -> Vec<(String, String)> {
        let fold = Fold::of(self);
        if !fold.on || fold.trusted.contains(by) {
            return Vec::new();
        }
        let mut out = Vec::new();
        for e in self.projects.values().filter(|e| e.by == *by) {
            let prev = e.body.prev.as_ref().and_then(|p| self.projects.get(p)).map(|p| &p.body);
            if records::project_raises(prev, &e.body)
                && let Err(why) =
                    fold.confirmed(self, &e.by, &e.sig, |stamp, rp| records::project(self, e, prev, stamp, rp))
            {
                out.push((e.body.name.clone(), why));
            }
        }
        out
    }

    /// What this machine may show and take.
    pub fn scope(&self, me: &EndpointId) -> Scope {
        Scope { me: *me, projects: self.projects().into_iter().filter(|p| !p.archived).collect() }
    }

    /// The one project called `which` (or whose id starts with it) that is not archived.
    pub fn project(&self, which: &str) -> Result<Project> {
        let all = self.projects();
        let live = || all.iter().filter(|p| !p.archived);
        let hits: Vec<&Project> = match live().filter(|p| p.name == which).collect::<Vec<_>>() {
            named if !named.is_empty() => named,
            _ => live().filter(|p| which.len() >= 6 && p.id.starts_with(which)).collect(),
        };
        match hits.as_slice() {
            [] => bail!("no project called '{which}'"),
            [one] => Ok((*one).clone()),
            many => {
                let ids: Vec<String> = many.iter().map(|p| p.id[..8].to_string()).collect();
                bail!("several projects are called '{which}'; name one by its id: {}", ids.join(", "))
            }
        }
    }

    /// The machines to pin for `person`: all of theirs that are active now.
    fn pins(&self, person: &str) -> Result<Vec<EndpointId>> {
        let mut pins: Vec<EndpointId> = self.active().filter(|m| m.person == person).map(|m| m.endpoint).collect();
        if pins.is_empty() {
            bail!("nobody called '{person}' in the team (people: {})", self.people().join(", "));
        }
        if pins.len() > MAX_MACHINES {
            bail!("{person} has more than {MAX_MACHINES} machines");
        }
        pins.sort();
        Ok(pins)
    }

    fn put_project(&mut self, entry: ProjectEntry, key: &SecretKey) -> Result<()> {
        let signed = Signed::new(entry, key, &self.id, KIND);
        if !well_formed(&signed) {
            bail!(
                "that makes a project this build can't keep (too many repositories or people, or a name that isn't plain)"
            );
        }
        if self.projects.len() >= MAX_ENTRIES {
            bail!("this team's projects have been changed too many times to keep");
        }
        self.projects.insert(signed.sig.clone(), signed);
        Ok(())
    }

    /// Starts a project with the signing machine's person as its owner and only member. Returns its id.
    pub fn project_create(&mut self, key: &SecretKey, name: &str, repos: &[String]) -> Result<String> {
        let me = key.public();
        let person =
            self.member(&me).filter(|m| m.active).map(|m| m.person.clone()).ok_or_else(|| anyhow!("not in a team"))?;
        let name = util::slug(name);
        if name.is_empty() {
            bail!("a project's name needs letters or digits");
        }
        if self.projects().iter().any(|p| !p.archived && p.name == name) {
            bail!("there is already a project called '{name}'");
        }
        let mut nonce = [0u8; 16];
        getrandom::fill(&mut nonce).expect("system randomness");
        let nonce = HEXLOWER.encode(&nonce);
        let repos: BTreeSet<String> = repos.iter().map(|r| repo_key(r)).filter(|r| !r.is_empty()).collect();
        let entry = ProjectEntry {
            project: project_id(&me, &nonce),
            nonce,
            seq: 0,
            prev: None,
            name,
            repos: repos.into_iter().collect(),
            members: BTreeMap::from([(person.clone(), self.pins(&person)?)]),
            admins: vec![person],
            archived: false,
            ts: util::now_ms(),
        };
        let id = entry.project.clone();
        self.put_project(entry, key)?;
        Ok(id)
    }

    /// Changes a project, as one new entry signed by `key`, which must be an admin's (or the owner's).
    pub fn project_change(&mut self, key: &SecretKey, which: &str, change: &Change) -> Result<Project> {
        let fold = &Fold::of(self);
        let me = key.public();
        if !self.is_active(&me) {
            bail!("not in a team");
        }
        let p = self.project(which)?;
        if !self.may_change(fold, &p.first, &p.head.body, &me) {
            bail!("only an admin of {} changes it (admins: {})", p.name, p.admins.join(", "));
        }
        let mut e = p.head.body.clone();
        e.seq += 1;
        e.prev = Some(p.head.sig.clone());
        e.ts = next_ts(e.ts);
        e.archived |= change.archive;
        let mut repos: BTreeSet<String> = e.repos.iter().cloned().collect();
        repos.extend(change.add_repos.iter().map(|r| repo_key(r)).filter(|r| !r.is_empty()));
        for r in &change.remove_repos {
            if !repos.remove(&repo_key(r)) {
                bail!("{} doesn't list {r}", p.name);
            }
        }
        e.repos = repos.into_iter().collect();
        // Adding someone who is in already pins the machines they have now.
        for person in change.add.iter().chain(&change.add_admins) {
            let mut pins: BTreeSet<EndpointId> = self.pins(person)?.into_iter().collect();
            pins.extend(e.members.get(person).into_iter().flatten().filter(|m| self.is_active(m)));
            e.members.insert(person.clone(), pins.into_iter().take(MAX_MACHINES).collect());
        }
        for person in &change.remove {
            if e.members.remove(person).is_none() {
                bail!("{person} isn't in {}", p.name);
            }
        }
        let mut admins: BTreeSet<String> = e.admins.iter().cloned().collect();
        admins.extend(change.add_admins.iter().cloned());
        for person in &change.remove_admins {
            if !admins.remove(person) {
                bail!("{person} isn't an admin of {}", p.name);
            }
        }
        admins.retain(|a| e.members.contains_key(a));
        // The owner, signing, is an admin of what they sign whenever they are in it: back in after an admin took
        // them out, they are not left with a project nobody may change.
        if self.is_owners(fold, &p.first, &p.head.body, &me) && e.members.contains_key(&p.owner) {
            admins.insert(p.owner.clone());
        }
        if admins.is_empty() {
            bail!("a project keeps at least one admin: make someone else one first");
        }
        e.admins = admins.into_iter().collect();
        if e == (ProjectEntry { seq: e.seq, prev: e.prev.clone(), ts: e.ts, ..p.head.body.clone() }) {
            return Ok(p);
        }
        self.put_project(e, key)?;
        self.projects().into_iter().find(|q| q.id == p.id).ok_or_else(|| anyhow!("the project is gone"))
    }

    /// For tests of everything but projects: one project of everyone in the team, covering every session.
    #[cfg(test)]
    pub fn everyone_in_one_project(&mut self, key: &SecretKey) {
        self.project_create(key, "all", &[EVERY.to_string()]).unwrap();
        let add = self.people();
        self.project_change(key, "all", &Change { add, ..Default::default() }).unwrap();
    }

    /// Takes in another copy's project entries: every well-formed one an admitted machine signed. True if any was new.
    pub(crate) fn merge_projects(&mut self, other: &TeamState) -> bool {
        let admitted = self.admitted();
        let mut changed = false;
        for (sig, e) in &other.projects {
            if self.projects.len() >= MAX_ENTRIES {
                break;
            }
            if !self.projects.contains_key(sig)
                && *sig == e.sig
                && plausible(e.body.ts)
                && admitted.contains(&e.by)
                && well_formed(e)
                && e.verify(&self.id, KIND)
            {
                self.projects.insert(sig.clone(), e.clone());
                changed = true;
            }
        }
        changed
    }
}

/// How one branch of a project's history ranks against another that replaces the same entry.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
struct Score<'a> {
    owners: usize,
    len: usize,
    ts: std::cmp::Reverse<i64>,
    sig: std::cmp::Reverse<&'a String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn key() -> SecretKey {
        SecretKey::generate()
    }

    /// A team of alex (founder), bob and carol, one machine each.
    fn team() -> (TeamState, SecretKey, SecretKey, SecretKey) {
        let (alex, bob, carol) = (key(), key(), key());
        let mut t = TeamState::found("acme", "alex", "mbp", &alex);
        t.put_member(&alex, bob.public(), "bob", "xps", true);
        t.put_member(&alex, carol.public(), "carol", "air", true);
        (t, alex, bob, carol)
    }

    fn add(people: &[&str]) -> Change {
        Change { add: people.iter().map(|p| p.to_string()).collect(), ..Default::default() }
    }

    fn api(t: &TeamState) -> Project {
        t.project("api").unwrap()
    }

    /// An entry replacing `prev` that `key` signs whether or not it may, as a changed engine could.
    fn forged(
        t: &TeamState,
        key: &SecretKey,
        prev: &Signed<ProjectEntry>,
        f: impl FnOnce(&mut ProjectEntry),
    ) -> Signed<ProjectEntry> {
        let mut e = prev.body.clone();
        e.seq += 1;
        e.prev = Some(prev.sig.clone());
        e.ts += 1;
        f(&mut e);
        Signed::new(e, key, &t.id, KIND)
    }

    fn take(t: &mut TeamState, e: &Signed<ProjectEntry>) {
        let mut other = t.clone();
        other.projects.insert(e.sig.clone(), e.clone());
        t.merge(&other).unwrap();
    }

    #[test]
    fn a_project_shows_a_session_only_to_the_machines_in_it() {
        let (mut t, alex, bob, carol) = team();
        t.project_create(&alex, "api", &["Acme/API.git".into()]).unwrap();
        t.project_change(&alex, "api", &add(&["bob"])).unwrap();
        let p = api(&t);
        assert_eq!((p.owner.as_str(), p.repos.as_slice()), ("alex", &["acme/api".to_string()][..]));
        assert!(p.has(&alex.public()) && p.has(&bob.public()) && !p.has(&carol.public()));

        let mine = t.scope(&alex.public());
        assert!(mine.covers(Some("acme/api"), &bob.public()));
        // Not another repository, not a session outside every repository, and nobody outside the project.
        assert!(!mine.covers(Some("acme/web"), &bob.public()));
        assert!(!mine.covers(None, &bob.public()));
        assert!(!mine.covers(Some("acme/api"), &carol.public()));
        assert!(mine.shares_any(&bob.public()) && !mine.shares_any(&carol.public()));
        // Being in the team shows nothing: carol's machine works out the same.
        assert!(!t.scope(&carol.public()).shares_any(&alex.public()));
    }

    #[test]
    fn an_agent_reaches_only_sessions_its_own_project_covers() {
        let (mut t, alex, bob, _) = team();
        t.project_create(&alex, "shop", &["acme/api".into(), "acme/web".into()]).unwrap();
        t.project_create(&alex, "infra", &["acme/infra".into()]).unwrap();
        t.project_change(&alex, "shop", &add(&["bob"])).unwrap();
        t.project_change(&alex, "infra", &add(&["bob"])).unwrap();
        let s = t.scope(&alex.public());
        assert!(s.together(Some("acme/api"), Some("acme/web"), &bob.public()));
        // Both are bob's to see, but no one project covers the two.
        assert!(!s.together(Some("acme/api"), Some("acme/infra"), &bob.public()));
        assert_eq!(s.names(Some("acme/web")), ["shop"]);
    }

    #[test]
    fn a_project_of_every_repository_covers_sessions_outside_one_too() {
        let (mut t, alex, bob, carol) = team();
        t.project_create(&alex, "all", &[EVERY.into()]).unwrap();
        t.project_change(&alex, "all", &add(&["bob"])).unwrap();
        let s = t.scope(&alex.public());
        assert!(s.covers(Some("acme/api"), &bob.public()) && s.covers(None, &bob.public()));
        assert!(!s.covers(None, &carol.public()));
    }

    #[test]
    fn only_an_admin_changes_a_project_whatever_its_engine_signs() {
        let (mut t, alex, bob, carol) = team();
        t.project_create(&alex, "api", &["acme/api".into()]).unwrap();
        t.project_change(&alex, "api", &add(&["bob"])).unwrap();
        // The command refuses: bob is in it, not an admin of it; carol isn't in it.
        assert!(t.project_change(&bob, "api", &add(&["carol"])).is_err());
        assert!(t.project_change(&carol, "api", &add(&["carol"])).is_err());
        // An engine that signs anyway: every machine keeps the entry (it is well formed) and none acts on it.
        let head = api(&t).head;
        for k in [&bob, &carol] {
            let e = forged(&t, k, &head, |e| {
                e.members.insert("carol".into(), vec![carol.public()]);
                e.admins = vec!["alex".into(), "bob".into(), "carol".into()]
                    .into_iter()
                    .filter(|a| e.members.contains_key(a))
                    .collect();
            });
            take(&mut t, &e);
            assert!(t.projects.contains_key(&e.sig));
        }
        assert!(!api(&t).has(&carol.public()));
        assert_eq!(api(&t).admins, ["alex"]);
        // Made an admin, bob's change counts.
        t.project_change(&alex, "api", &Change { add_admins: vec!["bob".into()], ..Default::default() }).unwrap();
        t.project_change(&bob, "api", &add(&["carol"])).unwrap();
        assert!(api(&t).has(&carol.public()));
    }

    #[test]
    fn nobody_signs_a_first_entry_for_someone_elses_project_or_one_they_arent_in() {
        let (mut t, alex, bob, _) = team();
        t.project_create(&alex, "api", &["acme/api".into()]).unwrap();
        let first = api(&t).first;
        // Bob re-signs alex's first entry with himself as the only member: the id is alex's key's, so it isn't well formed.
        let mut body = first.body.clone();
        body.members = BTreeMap::from([("bob".to_string(), vec![bob.public()])]);
        body.admins = vec!["bob".into()];
        let theft = Signed::new(body, &bob, &t.id, KIND);
        take(&mut t, &theft);
        assert!(!t.projects.contains_key(&theft.sig));
        // A first entry of bob's own that pins only alex: nobody owns it, so it is no project.
        let nonce = "0".repeat(32);
        let orphan = ProjectEntry {
            project: project_id(&bob.public(), &nonce),
            nonce,
            name: "ghost".into(),
            members: BTreeMap::from([("alex".to_string(), vec![alex.public()])]),
            admins: vec!["alex".into()],
            ..first.body.clone()
        };
        let orphan = Signed::new(orphan, &bob, &t.id, KIND);
        take(&mut t, &orphan);
        assert_eq!(t.projects().len(), 1);
        assert_eq!(api(&t).owner, "alex");
    }

    #[test]
    fn an_entry_signed_for_another_team_or_altered_on_the_way_is_dropped() {
        let (mut t, alex, ..) = team();
        t.project_create(&alex, "api", &["acme/api".into()]).unwrap();
        let head = api(&t).head;
        let mut altered = forged(&t, &alex, &head, |e| e.repos = vec!["acme/web".into()]);
        altered.body.repos = vec!["acme/secret".into()];
        take(&mut t, &altered);
        let elsewhere = Signed::new(forged(&t, &alex, &head, |_| ()).body, &alex, "another-team", KIND);
        take(&mut t, &elsewhere);
        assert_eq!(t.projects.len(), 1);
    }

    #[test]
    fn an_admin_the_owner_demoted_cant_sign_their_way_back() {
        let (mut t, alex, bob, carol) = team();
        t.project_create(&alex, "api", &["acme/api".into()]).unwrap();
        t.project_change(&alex, "api", &Change { add_admins: vec!["bob".into()], ..Default::default() }).unwrap();
        let while_admin = api(&t).head;
        // Bob, an admin, changes it; then the owner takes bob out.
        t.project_change(&bob, "api", &Change { add_repos: vec!["acme/web".into()], ..Default::default() }).unwrap();
        let before_removal = api(&t).head;
        t.project_change(&alex, "api", &Change { remove: vec!["bob".into()], ..Default::default() }).unwrap();
        assert!(!api(&t).has(&bob.public()));

        // Bob's engine signs a rival at the entry the owner replaced, dated before the owner's.
        let rival = forged(&t, &bob, &before_removal, |e| {
            e.ts -= 10_000;
            e.members.insert("carol".into(), vec![carol.public()]);
        });
        take(&mut t, &rival);
        assert!(!api(&t).has(&bob.public()) && !api(&t).has(&carol.public()));

        // And a longer branch from further back, where bob was an admin too: each entry is one bob could sign then.
        let mut tip = forged(&t, &bob, &while_admin, |e| {
            e.ts -= 100_000;
            e.members.remove("alex");
            e.admins = vec!["bob".into()];
        });
        take(&mut t, &tip);
        for _ in 0..20 {
            tip = forged(&t, &bob, &tip, |e| e.ts -= 1);
            take(&mut t, &tip);
        }
        let p = api(&t);
        assert!(p.has(&alex.public()) && !p.has(&bob.public()), "{p:?}");
        assert_eq!(p.repos, ["acme/api", "acme/web"]);
        // The owner can still change it.
        t.project_change(&alex, "api", &add(&["carol"])).unwrap();
        assert!(api(&t).has(&carol.public()));
    }

    #[test]
    fn an_admin_cant_lock_the_owner_out() {
        let (mut t, alex, bob, _) = team();
        t.project_create(&alex, "api", &["acme/api".into()]).unwrap();
        t.project_change(&alex, "api", &Change { add_admins: vec!["bob".into()], ..Default::default() }).unwrap();
        t.project_change(&bob, "api", &Change { remove: vec!["alex".into()], ..Default::default() }).unwrap();
        assert!(!api(&t).has(&alex.public()));
        t.project_change(
            &alex,
            "api",
            &Change { add: vec!["alex".into()], remove: vec!["bob".into()], ..Default::default() },
        )
        .unwrap();
        let p = api(&t);
        assert!(p.has(&alex.public()) && !p.has(&bob.public()));
    }

    #[test]
    fn a_name_someone_left_behind_brings_no_project_with_it() {
        let (mut t, alex, bob, carol) = team();
        t.project_create(&alex, "api", &["acme/api".into()]).unwrap();
        t.project_change(&alex, "api", &add(&["bob"])).unwrap();
        // Bob leaves; carol, a teammate outside the project, lets a machine in under his name.
        t.put_member(&bob, bob.public(), "bob", "xps", false);
        let impostor = key();
        t.put_member(&carol, impostor.public(), "bob", "xps", true);
        assert_eq!(t.member(&impostor.public()).unwrap().person, "bob");
        assert!(t.is_active(&impostor.public()));
        let p = api(&t);
        assert!(!p.has(&impostor.public()));
        assert!(p.people["bob"].is_empty());
        assert!(!t.scope(&alex.public()).covers(Some("acme/api"), &impostor.public()));
        // An admin adds bob again once that is who it is: the machines he has now.
        t.project_change(&alex, "api", &add(&["bob"])).unwrap();
        assert!(api(&t).has(&impostor.public()));
    }

    #[test]
    fn a_persons_next_machine_is_in_when_their_own_machine_let_it_in() {
        let (mut t, alex, bob, carol) = team();
        t.project_create(&alex, "api", &["acme/api".into()]).unwrap();
        t.project_change(&alex, "api", &add(&["bob"])).unwrap();
        let (desk, tablet, other) = (key(), key(), key());
        // Bob's laptop lets his desktop in, and the desktop a tablet: both his, both in.
        t.put_member(&bob, desk.public(), "bob", "desk", true);
        t.put_member(&desk, tablet.public(), "bob", "tablet", true);
        let p = api(&t);
        assert!(p.has(&desk.public()) && p.has(&tablet.public()));
        // A machine bob's lets in for carol is carol's, who isn't in the project.
        t.put_member(&bob, other.public(), "carol", "phone", true);
        assert!(!api(&t).has(&other.public()) && !api(&t).has(&carol.public()));
        // One that leaves the team is out.
        t.put_member(&alex, desk.public(), "bob", "desk", false);
        assert!(!api(&t).has(&desk.public()));
    }

    #[test]
    fn a_removed_machine_is_shown_no_projects_and_an_older_state_reads_as_before() {
        let (mut t, alex, ..) = team();
        let plain = serde_json::to_value(&t).unwrap();
        assert!(plain.get("projects").is_none());
        t.project_create(&alex, "api", &["acme/api".into()]).unwrap();
        assert!(t.without_secrets().projects.is_empty());
        let back: TeamState = serde_json::from_value(plain).unwrap();
        assert!(back.projects.is_empty());
        // What a joiner is sent verifies with its projects.
        assert_eq!(TeamState::verified(&t).unwrap().projects().len(), 1);
    }

    /// How long working out the projects takes at the size the mesh is built for (about 50 machines); run with
    /// `--nocapture` to see it. It is worked out again for every presence sent and every message taken.
    #[test]
    fn working_out_the_projects_of_a_full_team_is_quick() {
        let alex = key();
        let mut t = TeamState::found("acme", "alex", "mbp", &alex);
        let people: Vec<String> = (0..25).map(|i| format!("p{i}")).collect();
        for p in &people {
            t.put_member(&alex, key().public(), p, "one", true);
            t.put_member(&alex, key().public(), p, "two", true);
        }
        for i in 0..10 {
            let name = format!("proj{i}");
            t.project_create(&alex, &name, &[format!("acme/r{i}")]).unwrap();
            for chunk in people.chunks(5) {
                t.project_change(&alex, &name, &Change { add: chunk.to_vec(), ..Default::default() }).unwrap();
            }
        }
        assert_eq!(t.projects.len(), 10 * 6);
        let start = std::time::Instant::now();
        let n = 20;
        for _ in 0..n {
            assert_eq!(t.projects().len(), 10);
        }
        let each = start.elapsed() / n;
        println!("projects() over 51 machines, 10 projects, 60 entries: {each:?} each");
        assert!(each < std::time::Duration::from_millis(250), "{each:?}");
    }

    /// Splitmix64, so the run below is the same every time.
    struct Rng(u64);
    impl Rng {
        fn next(&mut self, n: usize) -> usize {
            self.0 = self.0.wrapping_add(0x9E3779B97F4A7C15);
            let mut z = self.0;
            z = (z ^ (z >> 30)).wrapping_mul(0xBF58476D1CE4E5B9);
            z = (z ^ (z >> 27)).wrapping_mul(0x94D049BB133111EB);
            ((z ^ (z >> 31)) % n as u64) as usize
        }
    }

    #[test]
    fn machines_that_changed_projects_apart_agree_once_they_have_each_others_entries() {
        let (base, alex, bob, carol) = team();
        let keys = [&alex, &bob, &carol];
        let people = ["alex", "bob", "carol"];
        let repos = ["acme/api", "acme/web", "acme/infra"];
        let mut rng = Rng(7);
        for round in 0..40 {
            // Three copies of the state, each changed by its own machine, merged now and then.
            let mut copies = [base.clone(), base.clone(), base.clone()];
            copies[0].project_create(&alex, "api", &["acme/api".into()]).unwrap();
            let admins = Change { add_admins: vec!["bob".into(), "carol".into()], ..Default::default() };
            copies[0].project_change(&alex, "api", &admins).unwrap();
            let start = copies[0].clone();
            copies.iter_mut().for_each(|c| drop(c.merge(&start)));
            for _ in 0..12 {
                let who = rng.next(3);
                let one = |v: &[&str], rng: &mut Rng| vec![v[rng.next(v.len())].to_string()];
                let change = match rng.next(6) {
                    0 => Change { add: one(&people, &mut rng), ..Default::default() },
                    1 => Change { remove: one(&people, &mut rng), ..Default::default() },
                    2 => Change { add_repos: one(&repos, &mut rng), ..Default::default() },
                    3 => Change { remove_repos: one(&repos, &mut rng), ..Default::default() },
                    4 => Change { add_admins: one(&people, &mut rng), ..Default::default() },
                    _ => Change { remove_admins: one(&people, &mut rng), ..Default::default() },
                };
                // Refused ones (not an admin any more, nothing to remove) change nothing, as at the command line.
                let _ = copies[who].project_change(keys[who], "api", &change);
                if rng.next(3) == 0 {
                    let (a, b) = (rng.next(3), rng.next(3));
                    let from = copies[a].clone();
                    copies[b].merge(&from).unwrap();
                }
            }
            // Everyone hears everything, in every order of the three copies.
            let orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
            let mut results = Vec::new();
            for order in orders {
                let mut t = base.clone();
                for i in order {
                    t.merge(&copies[i]).unwrap();
                }
                results.push(t.projects());
            }
            assert!(results.windows(2).all(|w| w[0] == w[1]), "round {round}: merge order changed the outcome");
            // And entry by entry, in a shuffled order, one at a time.
            let mut all: Vec<Signed<ProjectEntry>> = copies.iter().flat_map(|c| c.projects.values().cloned()).collect();
            for i in (1..all.len()).rev() {
                all.swap(i, rng.next(i + 1));
            }
            let mut t = base.clone();
            all.iter().for_each(|e| take(&mut t, e));
            assert_eq!(t.projects(), results[0], "round {round}: entry order changed the outcome");
            assert_eq!(results[0].len(), 1);
        }
    }

    #[test]
    fn may_see_is_the_one_rule() {
        let (mut t, alex, bob, carol) = team();
        let desk = key();
        t.put_member(&alex, desk.public(), "alex", "desk", true);
        let mine = t.scope(&alex.public());
        // The person's own machines see everything, with no project at all.
        assert!(may_see(&t, &mine, "alex", &desk.public(), Some("acme/web"), false));
        assert!(may_see(&t, &mine, "alex", &desk.public(), None, true));
        // Nobody else does without a project.
        assert!(!may_see(&t, &mine, "alex", &bob.public(), Some("acme/api"), false));
        assert!(!may_see(&t, &mine, "alex", &bob.public(), None, true));
        t.project_create(&alex, "api", &["acme/api".into()]).unwrap();
        t.project_change(&alex, "api", &add(&["bob"])).unwrap();
        let mine = t.scope(&alex.public());
        // A member: the repositories the project lists, and the person's mailbox (any project in common).
        assert!(may_see(&t, &mine, "alex", &bob.public(), Some("Acme/API.git"), false));
        assert!(!may_see(&t, &mine, "alex", &bob.public(), Some("acme/web"), false));
        assert!(!may_see(&t, &mine, "alex", &bob.public(), None, false));
        assert!(may_see(&t, &mine, "alex", &bob.public(), None, true));
        // An outsider: nothing.
        assert!(!may_see(&t, &mine, "alex", &carol.public(), Some("acme/api"), false));
        assert!(!may_see(&t, &mine, "alex", &carol.public(), None, true));
        // A machine that is not in the team, whatever person it claims.
        assert!(!may_see(&t, &mine, "alex", &key().public(), Some("acme/api"), false));
        // `*`: every repository, and sessions outside any.
        t.project_change(&alex, "api", &Change { add_repos: vec![EVERY.into()], ..Default::default() }).unwrap();
        let mine = t.scope(&alex.public());
        assert!(may_see(&t, &mine, "alex", &bob.public(), Some("acme/web"), false));
        assert!(may_see(&t, &mine, "alex", &bob.public(), None, false));
        // An inactive member: nothing, not even of their own person's sessions.
        t.put_member(&alex, bob.public(), "bob", "xps", false);
        t.put_member(&alex, desk.public(), "alex", "desk", false);
        let mine = t.scope(&alex.public());
        assert!(!may_see(&t, &mine, "alex", &bob.public(), Some("acme/api"), false));
        assert!(!may_see(&t, &mine, "alex", &desk.public(), Some("acme/api"), false));
    }
}
