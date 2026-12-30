//! Grants: a signed object by which the person who owns a session gives one named teammate one right over it, for a
//! while. A grant is signed by a machine key of the grantor and goes only to the grantor's own machines (each enforces
//! it for its own sessions) and to the grantee's machines it names. Nobody else learns it exists. An expired or revoked
//! grant gives nothing, and `may_use` is the one check every use of a right goes through. DESIGN.md ("Grants") says
//! where grants live and why.

use crate::{
    project,
    team::{Signed, TeamState},
    verify,
};
use anyhow::{Result, bail};
use iroh::EndpointId;
use serde::{Deserialize, Serialize};

/// What a machine announces in its presence when it takes `Wire::Grant` and `Wire::GrantRevoke` frames.
pub const FEATURE: &str = "grants-v1";
/// The kind a grant's signature covers.
pub const KIND: &str = "grant-v1";
/// The kind a revoke's signature covers: a revoke's signature is never a grant's.
pub const REVOKE_KIND: &str = "grant-revoke-v1";
/// How far ahead of the receiving machine's clock a grant may say it was issued (5 minutes, a policy choice).
pub const SKEW_MS: i64 = 300_000;
/// The longest a grant lasts, whatever the config says: 7 days.
pub const MAX_GRANT_MS: i64 = 7 * 86_400_000;
/// The shortest: 1 minute.
pub const MIN_GRANT_MS: i64 = 60_000;
/// The most grantee machines one grant names.
pub const MAX_TO: usize = 16;
/// The most live grants one person gives from one machine.
pub const MAX_LIVE_PER_GRANTOR: usize = 64;
/// How long a revoke is kept after it arrived. A grant lasts at most `MAX_GRANT_MS` from its issue time, which is
/// before any revoke of it, so a copy of it replayed after this is gone has already expired.
pub const TOMBSTONE_KEEP_MS: i64 = MAX_GRANT_MS + SKEW_MS + 86_400_000;
/// How long an ended grant (expired, revoked or void) is still listed by `huddle grants --all`.
pub const ENDED_KEEP_MS: i64 = 86_400_000;

/// One right over one session, or over every session of the grantor's in one project, for one teammate. The order of
/// the fields fixes the signed bytes: do not reorder them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Grant {
    /// 1.
    pub v: u32,
    /// A ULID.
    pub id: String,
    /// The person who gives the right: the session's owner.
    pub grantor: String,
    /// The person who gets it.
    pub grantee: String,
    /// The grantee's machines that get it: sorted by key bytes, no repeats, 1 to `MAX_TO` of them.
    pub to: Vec<Pinned>,
    pub right: Right,
    /// The project's id, 32 hex digits.
    pub project: String,
    /// `None`: every session of the grantor's that the project covers.
    pub session: Option<SessionScope>,
    pub issued_at: i64,
    pub expires_at: i64,
}

/// A grantee machine, with the `ts` of the member entry the issuing machine verified it with. A machine that left the
/// team and came back has another entry, and gets nothing from the grant.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Pinned {
    pub endpoint: EndpointId,
    pub entry: i64,
}

/// One session: the machine it runs on, and its activity id (a ULID, the `session` of `huddle watch --json`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SessionScope {
    pub origin: EndpointId,
    pub session: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Right {
    /// See the content the metadata-only activity log leaves out.
    WatchFull,
    /// Answer approval requests from the session.
    Approve,
    /// Send prompts into the session.
    Drive,
}

impl Right {
    pub fn as_str(&self) -> &'static str {
        match self {
            Right::WatchFull => "watch-full",
            Right::Approve => "approve",
            Right::Drive => "drive",
        }
    }

    pub fn parse(s: &str) -> Result<Right> {
        Ok(match s {
            "watch-full" => Right::WatchFull,
            "approve" => Right::Approve,
            "drive" => Right::Drive,
            _ => bail!("unknown right '{s}': watch-full, approve or drive"),
        })
    }
}

/// Takes back a grant: signed by a machine of its grantor or of its grantee.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GrantRevoke {
    pub v: u32,
    /// The grant's id.
    pub grant: String,
    /// Who takes it back.
    pub person: String,
    pub at: i64,
}

/// A grant as this machine holds it.
#[derive(Debug, Clone, PartialEq)]
pub struct Held {
    pub signed: Signed<Grant>,
    /// When it arrived here (this machine's clock).
    pub received_at: i64,
    /// Revoked, or void here.
    pub revoked: bool,
}

/// A session on the enforcing machine.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SessionRef {
    /// Its activity id.
    pub session: String,
    pub repo: Option<String>,
}

/// What `check` needs to know of the enforcing machine.
pub struct Ctx<'a> {
    pub team: &'a TeamState,
    /// `domain(team)`.
    pub domain: &'a str,
    pub me: EndpointId,
    pub my_person: &'a str,
}

/// Why a grant gives nothing. Each names the rule of `check` that failed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Denied {
    NoGrant,
    Revoked,
    Expired,
    Future,
    Signature,
    Signer,
    NotOwner,
    Session,
    Machine,
    NotPinned,
    Project,
    Scope,
}

/// What signatures of grants and revokes cover besides the kind: the team, by id and founder, since a copy of a team
/// can take its id but not its founder.
pub fn domain(team: &TeamState) -> String {
    verify::team_key(&team.id, &team.founder)
}

fn plain_name(s: &str) -> bool {
    (1..=64).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn is_ulid(s: &str) -> bool {
    ulid::Ulid::from_string(s).is_ok_and(|u| u.to_string() == s)
}

/// Whether a grant is one a real client makes. Anything else is dropped unread.
pub fn well_formed(g: &Signed<Grant>) -> bool {
    let b = &g.body;
    let lasts = b.expires_at.checked_sub(b.issued_at);
    b.v == 1
        && is_ulid(&b.id)
        && plain_name(&b.grantor)
        && plain_name(&b.grantee)
        && b.grantor != b.grantee
        && !b.to.is_empty()
        && b.to.len() <= MAX_TO
        && b.to.windows(2).all(|w| w[0].endpoint.as_bytes() < w[1].endpoint.as_bytes())
        && b.project.len() == 32
        && b.project.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
        && b.session.as_ref().is_none_or(|s| is_ulid(&s.session))
        && lasts.is_some_and(|l| (MIN_GRANT_MS..=MAX_GRANT_MS).contains(&l))
}

/// When a grant ends on a machine that got it at `received_at`: never later than it says, and never longer after it
/// arrived than it was issued for. So an issuer clock that runs ahead cannot lengthen it.
pub fn effective_expiry(g: &Grant, received_at: i64) -> i64 {
    g.expires_at.min(received_at.saturating_add(g.expires_at - g.issued_at))
}

/// Whether this machine (`me`) keeps a grant that came from `from` (`me` when it was issued here).
pub fn accept(
    team: &TeamState,
    domain: &str,
    g: &Signed<Grant>,
    from: &EndpointId,
    me: &EndpointId,
    now: i64,
) -> Result<(), String> {
    let b = &g.body;
    if !well_formed(g) {
        return Err("not a grant this build makes".into());
    }
    if !g.verify(domain, KIND) {
        return Err("its signature does not match".into());
    }
    if !(team.is_active(&g.by) && team.member(&g.by).is_some_and(|m| m.person == b.grantor)) {
        return Err("it is not signed by an active machine of the grantor".into());
    }
    if from != me && !(team.is_active(from) && team.member(from).is_some_and(|m| m.person == b.grantor)) {
        return Err("it came from a machine that is not the grantor's".into());
    }
    if b.issued_at > now.saturating_add(SKEW_MS) {
        return Err("it says it was issued later than this machine's clock allows".into());
    }
    if b.expires_at <= now {
        return Err("it has expired".into());
    }
    let mine = team.member(me).is_some_and(|m| m.person == b.grantor);
    let origin = b.session.as_ref().is_some_and(|s| s.origin == *me);
    if !(origin || mine || b.to.iter().any(|p| p.endpoint == *me)) {
        return Err("it is not for this machine".into());
    }
    Ok(())
}

/// Whether this machine keeps a revoke. `grant`: the grant it takes back, if this machine has it. A revoke for a grant
/// not seen yet is kept too, so the grant gives nothing when it comes.
pub fn accept_revoke(team: &TeamState, domain: &str, r: &Signed<GrantRevoke>, grant: Option<&Grant>) -> bool {
    r.body.v == 1
        && r.verify(domain, REVOKE_KIND)
        // Active or not: a revoke only lowers rights.
        && team.member(&r.by).is_some_and(|m| m.person == r.body.person)
        && grant.is_none_or(|g| g.id == r.body.grant && (r.body.person == g.grantor || r.body.person == g.grantee))
}

/// The machines a grant or its revoke goes to: the grantor's active machines, and the active ones of those it names.
/// Never anyone else.
pub fn targets(team: &TeamState, g: &Grant) -> Vec<EndpointId> {
    let mut out: Vec<EndpointId> = team.active().filter(|m| m.person == g.grantor).map(|m| m.endpoint).collect();
    for p in &g.to {
        if team.is_active(&p.endpoint) && !out.contains(&p.endpoint) {
            out.push(p.endpoint);
        }
    }
    out
}

/// One use of a right, as `check` sees it.
struct Case<'a, 'b> {
    ctx: &'a Ctx<'b>,
    h: &'a Held,
    person: &'a str,
    machine: &'a EndpointId,
    right: Right,
    s: &'a SessionRef,
    now: i64,
}

type Rule = fn(&Case) -> Result<(), Denied>;

fn ok_or(ok: bool, d: Denied) -> Result<(), Denied> {
    if ok { Ok(()) } else { Err(d) }
}

/// The rules of `check`, in order. Each names its denial.
const RULES: [Rule; 12] = [
    // 1. The right and the person it is for.
    |c| ok_or(c.h.signed.body.right == c.right && c.h.signed.body.grantee == c.person, Denied::NoGrant),
    // 2. Not taken back, nor void here.
    |c| ok_or(!c.h.revoked, Denied::Revoked),
    // 3. Not ended, on this machine's clock, with no leeway.
    |c| ok_or(c.now < effective_expiry(&c.h.signed.body, c.h.received_at), Denied::Expired),
    // 4. Not issued too far ahead of when it arrived.
    |c| ok_or(c.h.signed.body.issued_at <= c.h.received_at.saturating_add(SKEW_MS), Denied::Future),
    // 5. Signed for this team, as a grant.
    |c| ok_or(c.h.signed.verify(c.ctx.domain, KIND), Denied::Signature),
    // 6. By a machine of the grantor's that is still in the team.
    |c| {
        let (team, by) = (c.ctx.team, &c.h.signed.by);
        ok_or(
            team.is_active(by) && team.member(by).is_some_and(|m| m.person == c.h.signed.body.grantor),
            Denied::Signer,
        )
    },
    // 7. Enforced by the grantor's own active machine only.
    |c| ok_or(c.ctx.my_person == c.h.signed.body.grantor && c.ctx.team.is_active(&c.ctx.me), Denied::NotOwner),
    // 8. A session grant covers that session, on the machine it runs on.
    |c| {
        let ok = c.h.signed.body.session.as_ref().is_none_or(|sc| sc.origin == c.ctx.me && sc.session == c.s.session);
        ok_or(ok, Denied::Session)
    },
    // 9. The machine asking is an active one of the grantee's.
    |c| {
        let team = c.ctx.team;
        ok_or(
            team.is_active(c.machine) && team.member(c.machine).is_some_and(|m| m.person == c.person),
            Denied::Machine,
        )
    },
    // 10. ... and one the grant names, with the member entry it has now.
    |c| {
        let entry = c.ctx.team.members.get(&c.machine.to_string()).map(|m| m.body.ts);
        let pinned = c.h.signed.body.to.iter().any(|p| p.endpoint == *c.machine && Some(p.entry) == entry);
        ok_or(pinned, Denied::NotPinned)
    },
    // 11. The project it names stands, both machines are in it, and it lists the session's repository.
    |c| {
        let repo = c.s.repo.as_deref();
        let ok = c.ctx.team.projects().iter().any(|p| {
            p.id == c.h.signed.body.project && !p.archived && p.has(&c.ctx.me) && p.has(c.machine) && p.lists(repo)
        });
        ok_or(ok, Denied::Project)
    },
    // 12. The one scope rule holds: the machine may see the session at all.
    |c| {
        let (team, me) = (c.ctx.team, &c.ctx.me);
        let seen = project::may_see(team, &team.scope(me), c.ctx.my_person, c.machine, c.s.repo.as_deref(), false);
        ok_or(seen, Denied::Scope)
    },
];

/// How far a grant gets through `RULES`: `Ok` if through all of them, else the index of the first that fails, and its
/// denial.
fn run(c: &Case) -> Result<(), (usize, Denied)> {
    RULES.iter().enumerate().try_for_each(|(i, rule)| rule(c).map_err(|d| (i, d)))
}

/// Whether `h` gives `person`, asking from `machine`, `right` over the session `s` here, now.
#[cfg_attr(not(test), allow(dead_code))]
pub fn check(
    ctx: &Ctx,
    h: &Held,
    person: &str,
    machine: &EndpointId,
    right: Right,
    s: &SessionRef,
    now: i64,
) -> Result<(), Denied> {
    run(&Case { ctx, h, person, machine, right, s, now }).map_err(|(_, d)| d)
}

/// The one check every use of a right goes through: the first of `grants` that gives `person`, asking from `machine`,
/// `right` over `s`. Otherwise the denial of the grant that got furthest through the rules, or `NoGrant`.
pub fn may_use<'a>(
    ctx: &Ctx,
    grants: &'a [Held],
    person: &str,
    machine: &EndpointId,
    right: Right,
    s: &SessionRef,
    now: i64,
) -> Result<&'a Held, Denied> {
    let mut best: Option<(usize, Denied)> = None;
    for h in grants {
        match run(&Case { ctx, h, person, machine, right, s, now }) {
            Ok(()) => return Ok(h),
            Err((i, d)) => {
                if best.is_none_or(|(b, _)| i > b) {
                    best = Some((i, d));
                }
            }
        }
    }
    Err(best.map_or(Denied::NoGrant, |(_, d)| d))
}

// Watch in full: what a watch-full grant lets its grantee see, as it happens. DESIGN.md ("Watch in full").

/// What a machine announces in its presence when it takes `Wire::ContentWanted` and `Wire::Content` frames.
pub const WATCH_FEATURE: &str = "watch-full-v1";
/// The most characters of each field of `Content` that leave the hook.
pub const MAX_PROMPT: usize = 4000;
pub const MAX_COMMAND: usize = 2000;
pub const MAX_INPUT: usize = 4000;
pub const MAX_OUTPUT: usize = 4000;
/// A `ContentEvent` that serializes to more than this is dropped, not sent.
pub const MAX_CONTENT_BYTES: usize = 20 * 1024;

/// What the metadata-only activity log leaves out of one prompt or tool event. Never stored anywhere: it goes from
/// the hook to the session's daemon and from there only to grantees' machines that asked for it under a live grant.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Content {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub prompt: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
    /// The tool input as compact JSON, without the command.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub input: Option<String>,
    /// The tool output, as text or compact JSON.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub output: Option<String>,
    /// Claude's last message of a turn, from a stop event: sent only to the guests of a hosted session.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reply: Option<String>,
}

/// The content of one activity event, for one grant: from the session's machine to a grantee's.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ContentEvent {
    /// The grant it is sent under.
    pub grant: String,
    /// The session's activity id, and the event's number in it.
    pub session: String,
    pub seq: u64,
    pub at: i64,
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool: Option<String>,
    pub content: Content,
}

/// One field of content as it may be shown: printable, with no direction override or invisible character, no team
/// link, and at most `max` characters (marked where it is cut). Empty is none.
fn tidy_field(s: Option<String>, max: usize) -> Option<String> {
    let t = crate::team::without_tickets(&crate::util::plain(&crate::util::printable(&s?)));
    let t = if t.chars().count() > max { format!("{}…", t.chars().take(max).collect::<String>()) } else { t };
    (!t.trim().is_empty()).then_some(t)
}

/// Content as it may leave the hook, be sent, and be shown. Run in the hook, on the session's machine and on the
/// grantee's: each side holds to the caps whatever the other did.
pub fn tidy_content(c: Content) -> Content {
    Content {
        prompt: tidy_field(c.prompt, MAX_PROMPT),
        command: tidy_field(c.command, MAX_COMMAND),
        input: tidy_field(c.input, MAX_INPUT),
        output: tidy_field(c.output, MAX_OUTPUT),
        reply: tidy_field(c.reply, crate::joined::MAX_REPLY),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{project::Change, team::TeamState};
    use iroh::SecretKey;

    const NOW: i64 = 1_800_000_000_000;
    const HOUR: i64 = 3_600_000;

    /// alex (laptop, desk), bob (xps), carol (air); project api lists acme/api with alex, bob and carol. A grant from
    /// alex on the laptop to bob's xps, watch-full, over every session of alex's in api.
    struct Fx {
        team: TeamState,
        domain: String,
        laptop: SecretKey,
        desk: SecretKey,
        xps: SecretKey,
        air: SecretKey,
        project: String,
        session: String,
    }

    fn fx() -> Fx {
        let (laptop, desk, xps, air) =
            (SecretKey::generate(), SecretKey::generate(), SecretKey::generate(), SecretKey::generate());
        let mut team = TeamState::found("acme", "alex", "laptop", &laptop);
        team.put_member(&laptop, desk.public(), "alex", "desk", true);
        team.put_member(&laptop, xps.public(), "bob", "xps", true);
        team.put_member(&laptop, air.public(), "carol", "air", true);
        let project = team.project_create(&laptop, "api", &["acme/api".into()]).unwrap();
        let add = Change { add: vec!["bob".into(), "carol".into()], ..Default::default() };
        team.project_change(&laptop, "api", &add).unwrap();
        let domain = domain(&team);
        Fx { team, domain, laptop, desk, xps, air, project, session: ulid::Ulid::generate().to_string() }
    }

    impl Fx {
        fn entry(&self, k: &SecretKey) -> i64 {
            self.team.member(&k.public()).unwrap().ts
        }

        fn body(&self) -> Grant {
            Grant {
                v: 1,
                id: ulid::Ulid::generate().to_string(),
                grantor: "alex".into(),
                grantee: "bob".into(),
                to: vec![Pinned { endpoint: self.xps.public(), entry: self.entry(&self.xps) }],
                right: Right::WatchFull,
                project: self.project.clone(),
                session: None,
                issued_at: NOW,
                expires_at: NOW + HOUR,
            }
        }

        fn signed(&self, g: Grant, by: &SecretKey) -> Signed<Grant> {
            Signed::new(g, by, &self.domain, KIND)
        }

        fn held(&self, g: Grant) -> Held {
            Held { signed: self.signed(g, &self.laptop), received_at: NOW, revoked: false }
        }

        fn ctx(&self) -> Ctx<'_> {
            Ctx { team: &self.team, domain: &self.domain, me: self.laptop.public(), my_person: "alex" }
        }

        fn sref(&self) -> SessionRef {
            SessionRef { session: self.session.clone(), repo: Some("acme/api".into()) }
        }

        /// bob on the xps, asking for watch-full over the session, an hour's half in.
        fn check(&self, h: &Held) -> Result<(), Denied> {
            check(&self.ctx(), h, "bob", &self.xps.public(), Right::WatchFull, &self.sref(), NOW + HOUR / 2)
        }

        fn change(&mut self, c: Change) {
            self.team.project_change(&self.laptop, "api", &c).unwrap();
        }
    }

    #[test]
    fn a_live_grant_gives_its_right() {
        let f = fx();
        let h = f.held(f.body());
        assert_eq!(f.check(&h), Ok(()));
        let all = [h.clone()];
        let got = may_use(&f.ctx(), &all, "bob", &f.xps.public(), Right::WatchFull, &f.sref(), NOW + 1).unwrap();
        assert_eq!(got, &h);
        assert!(accept(&f.team, &f.domain, &h.signed, &f.laptop.public(), &f.laptop.public(), NOW).is_ok());
    }

    #[test]
    fn another_right_gives_nothing() {
        let f = fx();
        let h = f.held(f.body());
        for right in [Right::Approve, Right::Drive] {
            assert_eq!(check(&f.ctx(), &h, "bob", &f.xps.public(), right, &f.sref(), NOW + 1), Err(Denied::NoGrant));
        }
        // Nor to another person.
        assert_eq!(
            check(&f.ctx(), &h, "carol", &f.air.public(), Right::WatchFull, &f.sref(), NOW + 1),
            Err(Denied::NoGrant)
        );
        // And with no grant at all, may_use says so.
        assert_eq!(
            may_use(&f.ctx(), &[], "bob", &f.xps.public(), Right::WatchFull, &f.sref(), NOW),
            Err(Denied::NoGrant)
        );
        for right in [Right::Approve, Right::Drive] {
            let held = f.held(Grant { right, ..f.body() });
            assert_eq!(f.check(&held), Err(Denied::NoGrant));
            assert_eq!(check(&f.ctx(), &held, "bob", &f.xps.public(), right, &f.sref(), NOW + 1), Ok(()));
        }
    }

    #[test]
    fn a_changed_field_breaks_the_signature() {
        let f = fx();
        let h = f.held(f.body());
        let other = SecretKey::generate().public();
        type Mutate = Box<dyn Fn(&mut Grant)>;
        let changes: Vec<Mutate> = vec![
            Box::new(|g| g.v = 2),
            Box::new(|g| g.id = ulid::Ulid::generate().to_string()),
            Box::new(|g| g.grantor = "alex2".into()),
            Box::new(|g| g.grantee = "bob2".into()),
            Box::new(|g| g.to[0].entry += 1),
            Box::new(move |g| g.to[0].endpoint = other),
            Box::new(|g| g.right = Right::Drive),
            Box::new(|g| g.project = "0".repeat(32)),
            Box::new(move |g| {
                g.session = Some(SessionScope { origin: other, session: ulid::Ulid::generate().to_string() })
            }),
            Box::new(|g| g.issued_at -= 1),
            Box::new(|g| g.expires_at += 1),
        ];
        for (i, change) in changes.iter().enumerate() {
            let mut changed = h.clone();
            change(&mut changed.signed.body);
            let b = &changed.signed.body;
            // Asked for by the person and right it now names, so only the signature can stop it.
            let got = check(&f.ctx(), &changed, &b.grantee.clone(), &f.xps.public(), b.right, &f.sref(), NOW + 1);
            assert_eq!(got, Err(Denied::Signature), "change {i}");
        }
        assert_eq!(f.check(&h), Ok(()));
    }

    #[test]
    fn the_signed_bytes_start_with_the_team_and_kind() {
        let f = fx();
        let g = f.body();
        let signed = f.signed(g.clone(), &f.laptop);
        let mut bytes = format!("tincan/1/{}/{}/grant-v1/", f.team.id, f.team.founder).into_bytes();
        bytes.extend(serde_json::to_vec(&g).unwrap());
        let sig = data_encoding::HEXLOWER.decode(signed.sig.as_bytes()).unwrap();
        let sig = iroh::Signature::from_bytes(&sig.try_into().unwrap());
        assert!(f.laptop.public().verify(&bytes, &sig).is_ok());
        // The JSON's fields, in their order: the order of the struct.
        let json = String::from_utf8(serde_json::to_vec(&g).unwrap()).unwrap();
        let keys = [
            "\"v\":",
            "\"id\":",
            "\"grantor\":",
            "\"grantee\":",
            "\"to\":",
            "\"right\":\"watch-full\"",
            "\"project\":",
            "\"session\":null",
            "\"issued_at\":",
            "\"expires_at\":",
        ];
        let at: Vec<usize> = keys.iter().map(|k| json.find(k).unwrap_or_else(|| panic!("{k} in {json}"))).collect();
        assert!(at.windows(2).all(|w| w[0] < w[1]), "{json}");
        assert!(json.starts_with("{\"v\":1,"), "{json}");
        assert!(json.contains("\"to\":[{\"endpoint\":"), "{json}");
        // A body with a field this build doesn't know does not verify: it reads back without it.
        let mut v = serde_json::to_value(&signed).unwrap();
        v["body"]["extra"] = serde_json::json!(1);
        let back: Signed<Grant> = serde_json::from_value(v).unwrap();
        assert_eq!(back, signed);
        let mut with_extra = format!("tincan/1/{}/{}/grant-v1/", f.team.id, f.team.founder).into_bytes();
        let mut body = serde_json::to_value(&g).unwrap();
        body["extra"] = serde_json::json!(1);
        with_extra.extend(serde_json::to_vec(&body).unwrap());
        let other = Signed { sig: data_encoding::HEXLOWER.encode(&f.laptop.sign(&with_extra).to_bytes()), ..signed };
        assert!(!other.verify(&f.domain, KIND));
    }

    #[test]
    fn another_team_with_the_same_id_gives_nothing() {
        let f = fx();
        // Another founder, the same team id: another domain.
        let other = verify::team_key(&f.team.id, &SecretKey::generate().public());
        let h = Held { signed: Signed::new(f.body(), &f.laptop, &other, KIND), received_at: NOW, revoked: false };
        assert_eq!(f.check(&h), Err(Denied::Signature));
        assert!(accept(&f.team, &f.domain, &h.signed, &f.laptop.public(), &f.laptop.public(), NOW).is_err());
    }

    #[test]
    fn a_revoke_signature_is_not_a_grant_signature() {
        let f = fx();
        let h =
            Held { signed: Signed::new(f.body(), &f.laptop, &f.domain, REVOKE_KIND), received_at: NOW, revoked: false };
        assert_eq!(f.check(&h), Err(Denied::Signature));
        // And the other way around.
        let r = GrantRevoke { v: 1, grant: f.body().id, person: "alex".into(), at: NOW };
        let as_grant = Signed::new(r, &f.laptop, &f.domain, KIND);
        assert!(!accept_revoke(&f.team, &f.domain, &as_grant, None));
    }

    #[test]
    fn signed_by_a_machine_not_the_grantors_gives_nothing() {
        let f = fx();
        // bob's machine signs a grant that says it is from alex.
        let h = Held { signed: f.signed(f.body(), &f.xps), received_at: NOW, revoked: false };
        assert_eq!(f.check(&h), Err(Denied::Signer));
        // And a key outside the team.
        let h = Held { signed: f.signed(f.body(), &SecretKey::generate()), received_at: NOW, revoked: false };
        assert_eq!(f.check(&h), Err(Denied::Signer));
        assert!(accept(&f.team, &f.domain, &h.signed, &f.laptop.public(), &f.laptop.public(), NOW).is_err());
    }

    #[test]
    fn a_removed_grantor_machine_voids_its_grants() {
        let mut f = fx();
        // Signed on alex's desk, enforced on the laptop; then the desk is removed.
        let h = Held { signed: f.signed(f.body(), &f.desk), received_at: NOW, revoked: false };
        assert_eq!(f.check(&h), Ok(()));
        let (laptop, desk) = (f.laptop.clone(), f.desk.public());
        f.team.put_member(&laptop, desk, "alex", "desk", false);
        assert_eq!(f.check(&h), Err(Denied::Signer));
    }

    #[test]
    fn only_the_grantors_own_machine_enforces() {
        let f = fx();
        let h = f.held(f.body());
        // carol's machine holds alex's grant (it should not, but say it did): it enforces nothing.
        let ctx = Ctx { team: &f.team, domain: &f.domain, me: f.air.public(), my_person: "carol" };
        assert_eq!(
            check(&ctx, &h, "bob", &f.xps.public(), Right::WatchFull, &f.sref(), NOW + 1),
            Err(Denied::NotOwner)
        );
        // Nor a machine of alex's that is no longer in the team.
        let mut f = f;
        let (laptop, desk) = (f.laptop.clone(), f.desk.public());
        f.team.put_member(&laptop, desk, "alex", "desk", false);
        let ctx = Ctx { team: &f.team, domain: &f.domain, me: desk, my_person: "alex" };
        assert_eq!(
            check(&ctx, &h, "bob", &f.xps.public(), Right::WatchFull, &f.sref(), NOW + 1),
            Err(Denied::NotOwner)
        );
    }

    #[test]
    fn a_session_grant_covers_its_session_on_its_machine_only() {
        let f = fx();
        let scope = SessionScope { origin: f.laptop.public(), session: f.session.clone() };
        let h = f.held(Grant { session: Some(scope.clone()), ..f.body() });
        assert_eq!(f.check(&h), Ok(()));
        // Another session on the laptop.
        let other = SessionRef { session: ulid::Ulid::generate().to_string(), ..f.sref() };
        assert_eq!(
            check(&f.ctx(), &h, "bob", &f.xps.public(), Right::WatchFull, &other, NOW + 1),
            Err(Denied::Session)
        );
        // The same session id, enforced on alex's desk.
        let desk = Ctx { me: f.desk.public(), ..f.ctx() };
        assert_eq!(
            check(&desk, &h, "bob", &f.xps.public(), Right::WatchFull, &f.sref(), NOW + 1),
            Err(Denied::Session)
        );
        // A project grant covers both.
        let h = f.held(f.body());
        assert_eq!(check(&f.ctx(), &h, "bob", &f.xps.public(), Right::WatchFull, &other, NOW + 1), Ok(()));
    }

    #[test]
    fn the_grantee_must_be_who_the_machine_is() {
        let mut f = fx();
        let h = f.held(Grant { grantee: "carol".into(), ..f.body() });
        // bob's xps claims to be carol.
        assert_eq!(
            check(&f.ctx(), &h, "carol", &f.xps.public(), Right::WatchFull, &f.sref(), NOW + 1),
            Err(Denied::Machine)
        );
        // bob's xps, removed from the team.
        let h = f.held(f.body());
        let (laptop, xps) = (f.laptop.clone(), f.xps.public());
        f.team.put_member(&laptop, xps, "bob", "xps", false);
        assert_eq!(f.check(&h), Err(Denied::Machine));
    }

    #[test]
    fn an_unpinned_machine_of_the_grantee_gets_nothing() {
        let mut f = fx();
        let tablet = SecretKey::generate();
        let laptop = f.laptop.clone();
        f.team.put_member(&laptop, tablet.public(), "bob", "tablet", true);
        f.change(Change { add: vec!["bob".into()], ..Default::default() });
        let h = f.held(f.body());
        assert_eq!(
            check(&f.ctx(), &h, "bob", &tablet.public(), Right::WatchFull, &f.sref(), NOW + 1),
            Err(Denied::NotPinned)
        );
        assert_eq!(f.check(&h), Ok(()));
    }

    #[test]
    fn a_pinned_machine_that_left_and_came_back_gets_nothing() {
        let mut f = fx();
        let h = f.held(f.body());
        let (laptop, xps) = (f.laptop.clone(), f.xps.public());
        f.team.put_member(&laptop, xps, "bob", "xps", false);
        f.team.put_member(&laptop, xps, "bob", "xps", true);
        assert_eq!(f.check(&h), Err(Denied::NotPinned));
    }

    #[test]
    fn a_repository_the_project_does_not_list_gives_nothing() {
        let f = fx();
        let h = f.held(f.body());
        let web = SessionRef { repo: Some("acme/web".into()), ..f.sref() };
        assert_eq!(check(&f.ctx(), &h, "bob", &f.xps.public(), Right::WatchFull, &web, NOW + 1), Err(Denied::Project));
        let none = SessionRef { repo: None, ..f.sref() };
        assert_eq!(check(&f.ctx(), &h, "bob", &f.xps.public(), Right::WatchFull, &none, NOW + 1), Err(Denied::Project));
        // A project id that names no project.
        let h = f.held(Grant { project: "0".repeat(32), ..f.body() });
        assert_eq!(f.check(&h), Err(Denied::Project));
    }

    #[test]
    fn an_archived_project_or_one_the_grantee_left_gives_nothing() {
        let mut f = fx();
        let h = f.held(f.body());
        f.change(Change { remove: vec!["bob".into()], ..Default::default() });
        assert_eq!(f.check(&h), Err(Denied::Project));
        f.change(Change { add: vec!["bob".into()], ..Default::default() });
        assert_eq!(f.check(&h), Ok(()));
        f.change(Change { archive: true, ..Default::default() });
        assert_eq!(f.check(&h), Err(Denied::Project));
    }

    #[test]
    fn may_see_must_hold() {
        // Rule 11 (Project) asks for a live project that both machines are in and that lists the repository, which is
        // what `may_see` asks of another person's machine: no team makes 11 pass and 12 fail. So the rule is kept, and
        // checked here on its own, where `may_see` is false, and as one of `check`'s rules.
        let mut f = fx();
        let h = f.held(f.body());
        f.change(Change { remove: vec!["bob".into()], ..Default::default() });
        assert!(!project::may_see(
            &f.team,
            &f.team.scope(&f.laptop.public()),
            "alex",
            &f.xps.public(),
            Some("acme/api"),
            false
        ));
        let ctx = f.ctx();
        let s = f.sref();
        let xps = f.xps.public();
        let c = Case { ctx: &ctx, h: &h, person: "bob", machine: &xps, right: Right::WatchFull, s: &s, now: NOW + 1 };
        let denials: Vec<Denied> = RULES.iter().filter_map(|r| r(&c).err()).collect();
        assert_eq!(denials, [Denied::Project, Denied::Scope]);
        assert_eq!(RULES[11](&c), Err(Denied::Scope));
        // Where it holds, the rule passes.
        f.change(Change { add: vec!["bob".into()], ..Default::default() });
        let ctx = f.ctx();
        let c = Case { ctx: &ctx, h: &h, person: "bob", machine: &xps, right: Right::WatchFull, s: &s, now: NOW + 1 };
        assert_eq!(RULES[11](&c), Ok(()));
    }

    #[test]
    fn expiry_is_exact() {
        let f = fx();
        let h = f.held(f.body());
        let at = |now| check(&f.ctx(), &h, "bob", &f.xps.public(), Right::WatchFull, &f.sref(), now);
        assert_eq!(at(NOW + HOUR - 1), Ok(()));
        assert_eq!(at(NOW + HOUR), Err(Denied::Expired));
    }

    #[test]
    fn an_issuer_clock_ahead_cannot_lengthen_it() {
        let f = fx();
        // Issued for an hour by a clock 4 minutes ahead; arrives at NOW by this machine's clock.
        let g = Grant { issued_at: NOW + 4 * 60_000, expires_at: NOW + 4 * 60_000 + HOUR, ..f.body() };
        let h = f.held(g.clone());
        assert_eq!(effective_expiry(&g, NOW), NOW + HOUR);
        let at = |now| check(&f.ctx(), &h, "bob", &f.xps.public(), Right::WatchFull, &f.sref(), now);
        assert_eq!(at(NOW + HOUR - 1), Ok(()));
        assert_eq!(at(NOW + HOUR), Err(Denied::Expired));
        // Arriving late does not lengthen it either.
        assert_eq!(effective_expiry(&f.body(), NOW + 2 * HOUR), NOW + HOUR);
    }

    #[test]
    fn issued_too_far_ahead_is_refused_on_receipt() {
        let f = fx();
        let g = Grant { issued_at: NOW + SKEW_MS + 1, expires_at: NOW + SKEW_MS + 1 + HOUR, ..f.body() };
        let signed = f.signed(g.clone(), &f.laptop);
        let e = accept(&f.team, &f.domain, &signed, &f.laptop.public(), &f.xps.public(), NOW).unwrap_err();
        assert!(e.contains("later than"), "{e}");
        // Just within: kept.
        let g2 = Grant { issued_at: NOW + SKEW_MS, expires_at: NOW + SKEW_MS + HOUR, ..f.body() };
        assert!(accept(&f.team, &f.domain, &f.signed(g2, &f.laptop), &f.laptop.public(), &f.xps.public(), NOW).is_ok());
        // Held anyway (written into the store by hand, say): Future.
        let h = Held { signed, received_at: NOW, revoked: false };
        let at = check(&f.ctx(), &h, "bob", &f.xps.public(), Right::WatchFull, &f.sref(), NOW + 1);
        assert_eq!(at, Err(Denied::Future));
        // An expired one is refused on receipt too.
        let g = Grant { issued_at: NOW - 2 * HOUR, expires_at: NOW, ..f.body() };
        let e = accept(&f.team, &f.domain, &f.signed(g, &f.laptop), &f.laptop.public(), &f.xps.public(), NOW);
        assert!(e.unwrap_err().contains("expired"));
    }

    #[test]
    fn longer_than_seven_days_is_refused() {
        let f = fx();
        let ok = Grant { expires_at: NOW + MAX_GRANT_MS, ..f.body() };
        assert!(well_formed(&f.signed(ok, &f.laptop)));
        let long = Grant { expires_at: NOW + MAX_GRANT_MS + 1, ..f.body() };
        assert!(!well_formed(&f.signed(long.clone(), &f.laptop)));
        assert!(
            accept(&f.team, &f.domain, &f.signed(long, &f.laptop), &f.laptop.public(), &f.laptop.public(), NOW)
                .is_err()
        );
        let short = Grant { expires_at: NOW + MIN_GRANT_MS - 1, ..f.body() };
        assert!(!well_formed(&f.signed(short, &f.laptop)));
        let backwards = Grant { expires_at: NOW - 1, ..f.body() };
        assert!(!well_formed(&f.signed(backwards, &f.laptop)));
    }

    #[test]
    fn a_revoked_grant_gives_nothing() {
        let f = fx();
        let h = Held { revoked: true, ..f.held(f.body()) };
        assert_eq!(f.check(&h), Err(Denied::Revoked));
        // A revoked grant and a live one: the live one is used.
        let live = f.held(f.body());
        let both = [h.clone(), live.clone()];
        let got = may_use(&f.ctx(), &both, "bob", &f.xps.public(), Right::WatchFull, &f.sref(), NOW + 1).unwrap();
        assert_eq!(got, &live);
        // Only the revoked one: Revoked, the furthest it got.
        let one = [h];
        assert_eq!(
            may_use(&f.ctx(), &one, "bob", &f.xps.public(), Right::WatchFull, &f.sref(), NOW + 1),
            Err(Denied::Revoked)
        );
    }

    #[test]
    fn may_use_says_the_furthest_denial() {
        let mut f = fx();
        let revoked = Held { revoked: true, ..f.held(f.body()) };
        let live = f.held(f.body());
        f.change(Change { remove: vec!["bob".into()], ..Default::default() });
        let both = [revoked, live];
        assert_eq!(
            may_use(&f.ctx(), &both, "bob", &f.xps.public(), Right::WatchFull, &f.sref(), NOW + 1),
            Err(Denied::Project)
        );
    }

    #[test]
    fn a_revoke_by_the_grantee_counts_and_one_by_a_third_person_does_not() {
        let f = fx();
        let g = f.body();
        let revoke = |person: &str, key: &SecretKey| {
            Signed::new(
                GrantRevoke { v: 1, grant: g.id.clone(), person: person.into(), at: NOW },
                key,
                &f.domain,
                REVOKE_KIND,
            )
        };
        assert!(accept_revoke(&f.team, &f.domain, &revoke("alex", &f.laptop), Some(&g)));
        assert!(accept_revoke(&f.team, &f.domain, &revoke("alex", &f.desk), Some(&g)));
        assert!(accept_revoke(&f.team, &f.domain, &revoke("bob", &f.xps), Some(&g)));
        assert!(!accept_revoke(&f.team, &f.domain, &revoke("carol", &f.air), Some(&g)));
        // Saying it is alex, from carol's machine.
        assert!(!accept_revoke(&f.team, &f.domain, &revoke("alex", &f.air), Some(&g)));
        // Unknown grant: kept as a tombstone, from anyone in the team who signs as themself.
        assert!(accept_revoke(&f.team, &f.domain, &revoke("carol", &f.air), None));
        assert!(!accept_revoke(&f.team, &f.domain, &revoke("carol", &SecretKey::generate()), None));
        // A revoke from bob's machine after it was removed still counts: it only lowers rights.
        let mut team = f.team.clone();
        team.put_member(&f.laptop, f.xps.public(), "bob", "xps", false);
        assert!(accept_revoke(&team, &f.domain, &revoke("bob", &f.xps), Some(&g)));
        // Version 2: dropped.
        let v2 = Signed::new(
            GrantRevoke { v: 2, grant: g.id.clone(), person: "alex".into(), at: NOW },
            &f.laptop,
            &f.domain,
            REVOKE_KIND,
        );
        assert!(!accept_revoke(&f.team, &f.domain, &v2, Some(&g)));
    }

    #[test]
    fn a_revoke_that_comes_before_its_grant_still_holds() {
        let f = fx();
        let store = crate::store::Store::open(std::path::Path::new(":memory:"), std::env::temp_dir()).unwrap();
        let g = f.signed(f.body(), &f.laptop);
        let r = Signed::new(
            GrantRevoke { v: 1, grant: g.body.id.clone(), person: "alex".into(), at: NOW },
            &f.laptop,
            &f.domain,
            REVOKE_KIND,
        );
        assert!(accept_revoke(&f.team, &f.domain, &r, None));
        assert!(store.put_revoke(&f.domain, &g.body.id, Some(&r), "revoked", NOW).unwrap());
        assert!(!store.put_revoke(&f.domain, &g.body.id, Some(&r), "revoked", NOW).unwrap());
        assert!(!store.put_grant(&f.domain, &g, NOW).unwrap());
        assert!(store.grants(&f.domain).unwrap().is_empty());
        // Another grant is kept.
        let other = f.signed(f.body(), &f.laptop);
        assert!(store.put_grant(&f.domain, &other, NOW).unwrap());
        assert!(!store.put_grant(&f.domain, &other, NOW).unwrap());
    }

    #[test]
    fn a_grant_from_a_peer_that_is_not_the_grantors_is_refused() {
        let f = fx();
        let g = f.signed(f.body(), &f.laptop);
        // Sent on by carol's machine to bob's: refused, though alex signed it.
        let e = accept(&f.team, &f.domain, &g, &f.air.public(), &f.xps.public(), NOW).unwrap_err();
        assert!(e.contains("not the grantor's"), "{e}");
        // From bob's own machine to alex's desk: refused.
        assert!(accept(&f.team, &f.domain, &g, &f.xps.public(), &f.desk.public(), NOW).is_err());
        // From alex's desk: kept.
        assert!(accept(&f.team, &f.domain, &g, &f.desk.public(), &f.xps.public(), NOW).is_ok());
        // carol's machine is neither the grantor's nor named: it keeps nothing.
        let e = accept(&f.team, &f.domain, &g, &f.laptop.public(), &f.air.public(), NOW).unwrap_err();
        assert!(e.contains("not for this machine"), "{e}");
    }

    #[test]
    fn well_formed_refuses_unsorted_repeated_or_too_many_machines_and_self_grants() {
        let f = fx();
        let ok = |g: Grant| well_formed(&f.signed(g, &f.laptop));
        assert!(ok(f.body()));
        let mut keys: Vec<EndpointId> = (0..MAX_TO + 1).map(|_| SecretKey::generate().public()).collect();
        keys.sort_by_key(|k| *k.as_bytes());
        let pins = |ks: &[EndpointId]| ks.iter().map(|k| Pinned { endpoint: *k, entry: 1 }).collect::<Vec<_>>();
        assert!(ok(Grant { to: pins(&keys[..MAX_TO]), ..f.body() }));
        assert!(!ok(Grant { to: pins(&keys), ..f.body() }));
        assert!(!ok(Grant { to: pins(&[keys[1], keys[0]]), ..f.body() }));
        assert!(!ok(Grant { to: pins(&[keys[0], keys[0]]), ..f.body() }));
        assert!(!ok(Grant { to: Vec::new(), ..f.body() }));
        assert!(!ok(Grant { grantee: "alex".into(), ..f.body() }));
        assert!(!ok(Grant { grantee: "Bob".into(), ..f.body() }));
        assert!(!ok(Grant { grantor: String::new(), ..f.body() }));
        assert!(!ok(Grant { v: 2, ..f.body() }));
        assert!(!ok(Grant { id: "not-a-ulid".into(), ..f.body() }));
        assert!(!ok(Grant { id: ulid::Ulid::generate().to_string().to_lowercase(), ..f.body() }));
        assert!(!ok(Grant { project: "A".repeat(32), ..f.body() }));
        assert!(!ok(Grant { project: "a".repeat(31), ..f.body() }));
        let bad_session = SessionScope { origin: f.laptop.public(), session: "x".into() };
        assert!(!ok(Grant { session: Some(bad_session), ..f.body() }));
        let session = SessionScope { origin: f.laptop.public(), session: f.session.clone() };
        assert!(ok(Grant { session: Some(session), ..f.body() }));
    }

    #[test]
    fn targets_are_the_grantors_machines_and_the_pinned_ones_only() {
        let mut f = fx();
        let g = f.body();
        let mut t = targets(&f.team, &g);
        t.sort();
        let mut want = vec![f.laptop.public(), f.desk.public(), f.xps.public()];
        want.sort();
        assert_eq!(t, want);
        // carol is never told. Nor a pinned machine that is no longer active.
        let (laptop, xps) = (f.laptop.clone(), f.xps.public());
        f.team.put_member(&laptop, xps, "bob", "xps", false);
        let t = targets(&f.team, &g);
        assert!(!t.contains(&f.xps.public()) && !t.contains(&f.air.public()), "{t:?}");
        assert_eq!(t.len(), 2);
    }

    #[test]
    fn rights_read_and_print_as_their_names() {
        for r in [Right::WatchFull, Right::Approve, Right::Drive] {
            assert_eq!(Right::parse(r.as_str()).unwrap(), r);
            assert_eq!(serde_json::to_string(&r).unwrap(), format!("\"{}\"", r.as_str()));
        }
        assert_eq!(
            Right::parse("admin").unwrap_err().to_string(),
            "unknown right 'admin': watch-full, approve or drive"
        );
    }
}
