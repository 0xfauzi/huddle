//! `huddle grant`, `huddle grants` and `huddle revoke`: rights the person at this machine gives teammates over their
//! sessions, the grants this machine holds, and the one check every use of a right goes through (`may_use`). What a
//! grant is, and the rules it is checked by, are in `crate::grant`; DESIGN.md ("Grants") says why it is built so.

use super::{Daemon, Inner, confirm::ConfirmText, log, verify::shown};
use crate::passkey::Proof;
use crate::{
    CLI,
    approval::Evidence,
    config::MAX_GRANT_HOURS,
    grant::{self, Ctx, Grant, GrantRevoke, Held, Pinned, Right, SessionRef, SessionScope},
    net::Wire,
    project::Project,
    proto::{ConfirmStarted, GrantInfo, GrantState, KeyCheck},
    render::hhmm,
    team::{Signed, TeamState},
    util,
};
use anyhow::{Result, anyhow, bail};
use iroh::EndpointId;
use std::{collections::HashMap, sync::Arc, time::Duration};

/// How often ended grants and old revokes are dropped.
const PRUNE_EVERY: Duration = Duration::from_secs(60);

/// A grant as `validate_issue` worked it out, before the person confirmed it.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Plan {
    pub(super) grantee: String,
    pub(super) to: Vec<Pinned>,
    pub(super) project: Project,
    /// The session, its label and its repository.
    pub(super) session: Option<(SessionScope, String, Option<String>)>,
    pub(super) minutes: u64,
}

/// A grant taken back, and the machines that enforce it that have not heard yet.
pub(super) struct Taken {
    pub(super) grant: Grant,
    pub(super) late: Vec<String>,
}

/// `90m`, `2h` or `3d`: a length of time as `--for` takes it.
fn age(minutes: u64) -> String {
    if minutes > 0 && minutes.is_multiple_of(24 * 60) {
        format!("{}d", minutes / (24 * 60))
    } else if minutes > 0 && minutes.is_multiple_of(60) {
        format!("{}h", minutes / 60)
    } else {
        format!("{minutes}m")
    }
}

/// `1 hour`, `90 minutes`.
pub(super) fn duration(minutes: u64) -> String {
    let (n, unit) = if minutes.is_multiple_of(60) { (minutes / 60, "hour") } else { (minutes, "minute") };
    format!("{n} {unit}{}", if n == 1 { "" } else { "s" })
}

/// How a plan is worked out again once its window was answered (`Daemon::issue_again`).
pub(super) type Again = Box<dyn Fn(&Daemon, &Plan, Right) -> Result<Plan> + Send>;

/// What follows once every one is given, and what the asker is told.
pub(super) type Given = Box<dyn FnOnce(&Arc<Daemon>, &[Grant]) -> Result<String> + Send>;

/// The rights in plain words, as the page says them.
fn right_words(right: Right) -> &'static str {
    match right {
        Right::WatchFull => "watch in full",
        Right::Approve => "approve commands",
        Right::Drive => "drive",
    }
}

/// See `Daemon::session_words`.
pub(super) fn page_name(
    label: &str,
    agent: &str,
    repo: Option<&str>,
    line: Option<&crate::history::Line>,
    files: &[String],
) -> String {
    let short: String = match agent {
        "claude-code" | "claude-desktop" => "claude".into(),
        a => a.chars().filter(|c| c.is_ascii_lowercase() || c.is_ascii_digit()).collect(),
    };
    let mut l = label.trim().to_string();
    if !short.is_empty()
        && let Some(i) = l.rfind(&format!("-{short}"))
        && i > 0
    {
        let rest = &l[i + 1 + short.len()..];
        if rest.is_empty() || (rest.starts_with('-') && rest.len() > 1 && rest[1..].chars().all(|c| c.is_ascii_digit()))
        {
            l.truncate(i);
        }
    }
    if !l.is_empty() {
        return l;
    }
    let asked = line
        .filter(|x| x.kind == "prompt" || x.kind == "status")
        .map(|x| x.text.split_whitespace().collect::<Vec<_>>().join(" "))
        .unwrap_or_default();
    if !asked.is_empty() {
        let q = if asked.chars().count() > 40 {
            format!("{}\u{2026}", asked.chars().take(38).collect::<String>().trim_end())
        } else {
            asked
        };
        return format!("\u{201c}{q}\u{201d}");
    }
    let repo = repo.and_then(|r| r.rsplit('/').next()).filter(|r| !r.is_empty());
    let mut names: Vec<&str> = Vec::new();
    for f in files {
        let n = f.rsplit('/').next().unwrap_or(f);
        if !names.contains(&n) {
            names.push(n);
        }
    }
    let on = match names.len() {
        0 => String::new(),
        1 => names[0].to_string(),
        2 => format!("{} and {}", names[0], names[1]),
        n => format!("{}, {} and {} more", names[0], names[1], n - 2),
    };
    let agent = crate::agent::display_name(agent);
    match (on.is_empty(), repo) {
        (false, Some(r)) => format!("the session on {on} in {r}"),
        (false, None) => format!("the session on {on}"),
        (true, Some(r)) if !agent.is_empty() => format!("{agent} in {r}"),
        (true, Some(r)) => format!("the session in {r}"),
        (true, None) if !agent.is_empty() => agent.to_string(),
        (true, None) => "a session".to_string(),
    }
}

pub(super) fn explain(right: Right, grantee: &str, one: bool) -> String {
    // one session, or every session of the project: the words say which
    let those = if one { "that session" } else { "those sessions" };
    match right {
        Right::WatchFull => format!(
            "Watch in full: {grantee} sees the prompts, commands, file edits and tool output of {those} as they \
             happen, including any secrets in them. While you host {}, {grantee} can join it and also sees \
             the agent's replies in it; {grantee}'s Huddle keeps what they saw there for as long as their computer keeps \
             the turns of sessions they were in (30 days unless they changed it).",
            if one { "it" } else { "one of them" }
        ),
        Right::Approve if one => format!(
            "Approve commands: {grantee} may allow the deletes, commits and pushes the agent asks to run in that \
             session, until it ends. You can still deny any request yourself, and take this back at once."
        ),
        Right::Approve => format!("Approve commands: {grantee} may answer approval requests from {those}."),
        Right::Drive => format!("Drive: {grantee} may send prompts into {those}."),
    }
}

impl Daemon {
    /// Puts up a window asking the person at this computer to give `to` the right `right` over a session of theirs
    /// here, or over every session of theirs in a project, for `minutes`. Only their answer there, with the code the
    /// terminal shows, gives it.
    pub(super) fn grant_issue(
        self: &Arc<Self>,
        to: &str,
        right: Right,
        session: Option<String>,
        project: Option<String>,
        minutes: u64,
    ) -> Result<ConfirmStarted> {
        self.grant_issue_at(to, right, session, project, minutes, false)
    }

    /// `grant_issue` asked for on Huddle's page: the window says so ("If you did not just ask for this on Huddle's
    /// page yourself"), never the command with the right's short name that the page never showed.
    pub(super) fn grant_issue_from_page(
        self: &Arc<Self>,
        to: &str,
        right: Right,
        session: Option<String>,
        project: Option<String>,
        minutes: u64,
    ) -> Result<ConfirmStarted> {
        self.grant_issue_at(to, right, session, project, minutes, true)
    }

    fn grant_issue_at(
        self: &Arc<Self>,
        to: &str,
        right: Right,
        session: Option<String>,
        project: Option<String>,
        minutes: u64,
        page: bool,
    ) -> Result<ConfirmStarted> {
        let plan = self.validate_issue(to, right, session.as_deref(), project.as_deref(), minutes)?;
        // The same right again, ending no later than the one there is: nothing would change, so no window is asked.
        let had = self.team_state().and_then(|t| {
            self.live_same(&grant::domain(&t), to, right, &plan.project.id, plan.session.as_ref().map(|s| &s.0))
        });
        if let Some(had) = had
            && util::now_ms().saturating_add(minutes_ms(plan.minutes)) <= had.expires_at
        {
            bail!(
                "{to} may {} in {} until {} already, longer than this would give. Nothing changed.",
                right_words(right),
                self.scope_text(&plan),
                hhmm(had.expires_at)
            );
        }
        let mut text = self.issue_text(&plan, right);
        if page {
            // Asked on the page: the window sends nobody to a terminal.
            text.command = super::confirm::ON_THE_PAGE.into();
            text.body = text.body.replace(&format!(" or with `{CLI} revoke`"), "");
        }
        let to = to.to_string();
        if page && self.passkey_instead().is_some() {
            let said = format!(
                "{to} may {} in {} from now on. Taking it back works at once.",
                right_words(right),
                self.scope_text(&plan)
            );
            return self.begin_confirm_giving(text, plan, right, Box::new(move |_| Ok(said)));
        }
        // Checked again once the person answers: the team may have changed while the window was up.
        self.begin_confirm(
            text,
            Box::new(move |d| {
                let again = d
                    .validate_issue(&to, right, session.as_deref(), project.as_deref(), minutes)
                    .map_err(|e| anyhow!("Nothing was given: {e:#}"))?;
                if again.to != plan.to
                    || again.project.id != plan.project.id
                    || again.session.as_ref().map(|s| &s.0) != plan.session.as_ref().map(|s| &s.0)
                {
                    bail!(
                        "Nothing was given: the team changed while the window was up ({}'s machines or project {}). Run \
                         the command again.",
                        plan.grantee,
                        plan.project.name
                    );
                }
                d.give(&again, right, page)
            }),
        )
    }

    /// `grant_issue_from_page` for several rights over the same sessions: one window, which names each of them and says
    /// what it lets, and until when. Each is an ordinary grant of its own, as other computers take and check it. Rights
    /// they hold already for that long are left out.
    pub(super) fn grant_issue_several(
        self: &Arc<Self>,
        to: &str,
        rights: &[Right],
        session: Option<String>,
        project: Option<String>,
        minutes: u64,
    ) -> Result<ConfirmStarted> {
        let until = util::now_ms().saturating_add(minutes_ms(minutes));
        let mut plans = Vec::new();
        for right in rights {
            let plan = self.validate_issue(to, *right, session.as_deref(), project.as_deref(), minutes)?;
            if self.had(&plan, *right).is_none_or(|h| h.expires_at < until) {
                plans.push((plan, *right));
            }
        }
        if let [(_, right)] = plans.as_slice() {
            return self.grant_issue_from_page(to, *right, session, project, minutes);
        }
        if self.passkey_instead().is_some() {
            bail!("With a passkey, each right is confirmed on its own: give them one at a time.");
        }
        let Some((first, _)) = plans.first() else {
            bail!("{to} may do that already, for longer than this would give. Nothing changed.");
        };
        let scope = self.scope_text(first);
        let words: Vec<String> = plans.iter().map(|(_, r)| right_words(*r).to_string()).collect();
        let text = ConfirmText {
            action: format!("Let {to} {} in {scope}", crate::boxes::and_list(&words)),
            command: super::confirm::ON_THE_PAGE.into(),
            body: format!(
                "Someone at this computer asked to let {to} do {} things in {scope} for {}, until {}.\n\n{}",
                plans.len(),
                duration(minutes),
                hhmm(until),
                self.several_text(&plans, until)
            ),
        };
        let to = to.to_string();
        self.begin_confirm_several(
            text,
            plans,
            Box::new(Daemon::issue_again),
            Box::new(move |_, given| {
                let words: Vec<String> = given.iter().map(|g| right_words(g.right).to_string()).collect();
                let until = given.iter().map(|g| g.expires_at).min().unwrap_or(until);
                Ok(format!(
                    "{to} may {} in {scope} until {}. Taking it back works at once.",
                    crate::boxes::and_list(&words),
                    hhmm(until)
                ))
            }),
        )
    }

    /// The live grant `plan` would lengthen, if there is one.
    fn had(&self, plan: &Plan, right: Right) -> Option<Grant> {
        let team = self.team_state()?;
        self.live_same(
            &grant::domain(&team),
            &plan.grantee,
            right,
            &plan.project.id,
            plan.session.as_ref().map(|s| &s.0),
        )
    }

    /// What a window that gives several rights says of each: what it lets, and until when where that differs.
    pub(super) fn several_text(&self, plans: &[(Plan, Right)], until: i64) -> String {
        let mut out = Vec::new();
        for (plan, right) in plans {
            let mut t = explain(*right, &plan.grantee, plan.session.is_some());
            if let Some(h) = self.had(plan, *right) {
                t.push_str(&format!(" {} may already, until {}.", plan.grantee, hhmm(h.expires_at)));
                if h.expires_at > until {
                    t.push_str(" That stays.");
                }
            }
            out.push(t);
        }
        if let Some((plan, _)) = plans.first() {
            let ends: Vec<EndpointId> = plan.to.iter().map(|p| p.endpoint).collect();
            let machines = self.team_state().map(|t| shown(&t, &ends)).unwrap_or_default();
            out.push(format!("{}'s machines that get it: {}", plan.grantee, machines.join(", ")));
        }
        out.push("You can take each back at any time, on Huddle's page.".into());
        out.join("\n\n")
    }

    /// `plan` worked out again from the team as it is now.
    pub(super) fn issue_again(&self, plan: &Plan, right: Right) -> Result<Plan> {
        self.validate_issue(
            &plan.grantee,
            right,
            plan.session.as_ref().map(|s| s.0.session.as_str()),
            Some(&plan.project.id),
            plan.minutes,
        )
    }

    /// The one window for `plans`, which `text` names in full. Once the person answers, every one of them is checked
    /// again before the first is given, as each is when it is given alone: if one no longer holds, none is.
    pub(super) fn begin_confirm_several(
        self: &Arc<Self>,
        text: ConfirmText,
        plans: Vec<(Plan, Right)>,
        again: Again,
        then: Given,
    ) -> Result<ConfirmStarted> {
        self.begin_confirm(
            text,
            Box::new(move |d| {
                let given = d.give_several(&plans, &again)?;
                then(d, &given)
            }),
        )
    }

    /// Gives `plans`, which the person confirmed in one window: all of them, or none.
    fn give_several(&self, plans: &[(Plan, Right)], again: &Again) -> Result<Vec<Grant>> {
        let team = self.team_state().ok_or_else(|| anyhow!("Nothing was given: not in a team"))?;
        let domain = grant::domain(&team);
        let me = self.key.public();
        let mut signed = Vec::new();
        for (plan, right) in plans {
            let again = again(self, plan, *right).map_err(|e| anyhow!("Nothing was given: {e:#}"))?;
            if again.to != plan.to
                || again.project.id != plan.project.id
                || again.session.as_ref().map(|s| &s.0) != plan.session.as_ref().map(|s| &s.0)
            {
                bail!(
                    "Nothing was given: the team changed while the window was up ({}'s machines or project {}). Ask \
                     again.",
                    plan.grantee,
                    plan.project.name
                );
            }
            let s = self.sign_grant(&again, *right)?;
            grant::accept(&team, &domain, &s, &me, &me, util::now_ms())
                .map_err(|e| anyhow!("Nothing was given: {e}"))?;
            signed.push((s, self.had(&again, *right).is_none()));
        }
        // Each was checked against the most one person may give, on its own: together they must fit too.
        let new = signed.iter().filter(|(_, new)| *new).count();
        if new > 0 && self.live_given(&team) + new > grant::MAX_LIVE_PER_GRANTOR {
            bail!("Nothing was given: you have {} live grants. Take some back first.", self.live_given(&team));
        }
        signed.iter().map(|(s, _)| self.give_signed(s, None)).collect()
    }

    /// What the window says for a grant.
    pub(super) fn issue_text(&self, plan: &Plan, right: Right) -> ConfirmText {
        let team = self.team_state();
        let scope = self.scope_text(plan);
        let until = util::now_ms().saturating_add(minutes_ms(plan.minutes));
        let endpoints: Vec<EndpointId> = plan.to.iter().map(|p| p.endpoint).collect();
        let machines = team.as_ref().map(|t| shown(t, &endpoints)).unwrap_or_default();
        let (grantee, r, plain) = (&plan.grantee, right.as_str(), right_words(right));
        let had = team.as_ref().and_then(|t| {
            self.live_same(&grant::domain(t), grantee, right, &plan.project.id, plan.session.as_ref().map(|s| &s.0))
        });
        if let Some(had) = had {
            let until = until.max(had.expires_at);
            return ConfirmText {
                action: format!("Let {grantee} {plain} in {scope} for longer"),
                command: format!("{CLI} grant {grantee} {r} ..."),
                body: format!(
                    "Someone at this computer asked to let {grantee} {plain} in {scope} again. {grantee} may \
                     already, until {}: it would last until {} instead, as one right.\n\n{}\n\n{grantee}'s \
                     machines that get it: {}\n\nYou can take it back at any time, on Huddle's page or \
                     with `{CLI} revoke`.",
                    hhmm(had.expires_at),
                    hhmm(until),
                    explain(right, grantee, plan.session.is_some()),
                    machines.join(", ")
                ),
            };
        }
        ConfirmText {
            action: format!("Let {grantee} {plain} in {scope}"),
            command: format!("{CLI} grant {grantee} {r} ..."),
            body: format!(
                "Someone at this computer asked to let {grantee} {plain} in {scope} for {}, until {}.\n\n{}\n\n\
                 {grantee}'s machines that get it: {}\n\nYou can take it back at any time, on Huddle's page or \
                 with `{CLI} revoke`.",
                duration(plan.minutes),
                hhmm(until),
                explain(right, grantee, plan.session.is_some()),
                machines.join(", ")
            ),
        }
    }

    fn scope_text(&self, plan: &Plan) -> String {
        match &plan.session {
            Some((scope, label, _)) => format!(
                "your session {} on {} (project {})",
                self.session_words(&scope.session, label),
                self.machine,
                plan.project.name
            ),
            None => format!("every session of yours in project {}", plan.project.name),
        }
    }

    /// A session of this computer's named as the page names it (rights.js `sname`): its label less its agent's suffix,
    /// else what was asked in it, in quotes, else the files it changed, else its agent and repository. Never the end
    /// of its id: a person reading the window knows the session by what the page showed them.
    pub(super) fn session_words(&self, id: &str, label: &str) -> String {
        self.page_session(id).unwrap_or_else(|| page_name(label, "", None, None, &[]))
    }

    /// `session_words` for a session of the last two weeks here, if the page could show it.
    fn page_session(&self, id: &str) -> Option<String> {
        let now = util::now_ms();
        let v = self.view(Some(now - 14 * 86_400_000), None, None).ok()?;
        let s = v.sessions.into_iter().find(|s| s.id == id)?;
        // A labelled session is named in full, as the project day, the session and the header name it: "api" for
        // both api-claude and api-claude-2 would leave the person to guess which one the window is about.
        if !s.label.trim().is_empty() {
            return Some(s.label.trim().to_string());
        }
        Some(page_name(&s.label, &s.agent, s.repo.as_deref(), s.line.as_ref(), &s.files))
    }

    /// The project a right over that one session goes under when its repository is in several projects with `to`: the
    /// one they may use it in already, else the first. For what is asked about a session and never about a project
    /// (the wheel handed over, someone let in); None where there is nothing to choose.
    pub(super) fn session_project(&self, to: &str, session: &str) -> Option<String> {
        let team = self.team_state()?;
        let (_, id, _, repo) = self.resolve_session(session).ok()?;
        let me = self.key.public();
        let theirs = |p: &Project| team.active().any(|m| m.person == to && p.has(&m.endpoint));
        let found: Vec<Project> = team
            .projects()
            .into_iter()
            .filter(|p| !p.archived && p.has(&me) && theirs(p) && p.lists(repo.as_deref()))
            .collect();
        if found.len() < 2 {
            return None;
        }
        let now = util::now_ms();
        let rows = self.inner.lock().unwrap().store.grants(&grant::domain(&team)).unwrap_or_default();
        let had = |p: &Project| {
            rows.iter().any(|(s, at, reason)| {
                let g = &s.body;
                reason.is_none()
                    && g.grantor == self.person
                    && g.grantee == to
                    && g.project == p.id
                    && g.session.as_ref().is_none_or(|s| s.session == id)
                    && now < grant::effective_expiry(g, *at)
            })
        };
        found.iter().find(|p| had(p)).or(found.first()).map(|p| p.id.clone())
    }

    /// Works out the grant `huddle grant` asks for, or says why it can't be given.
    pub(super) fn validate_issue(
        &self,
        to: &str,
        right: Right,
        session: Option<&str>,
        project: Option<&str>,
        minutes: u64,
    ) -> Result<Plan> {
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        if to == self.person {
            bail!("a grant is for a teammate, not for yourself");
        }
        if !team.active().any(|m| m.person == to) {
            bail!("nobody called {to} in this team (`{CLI} team` lists who is)");
        }
        let ms = minutes_ms(minutes);
        if ms < grant::MIN_GRANT_MS {
            bail!("a grant lasts at least 1 minute");
        }
        let max_hours = self.cfg().grants.max_hours.min(MAX_GRANT_HOURS);
        if ms > i64::from(max_hours) * 3_600_000 || ms > grant::MAX_GRANT_MS {
            bail!(
                "--for {} is longer than this machine allows ({max_hours}h, `[grants] max_hours` in config.toml)",
                age(minutes)
            );
        }
        if self.key_check(to) != KeyCheck::Verified {
            if self.legacy(&team, to) {
                bail!(
                    "{to} was verified on this machine before Huddle asked in a window, which no longer counts: run \
                     `{CLI} verify {to}` together again"
                );
            }
            bail!("{to}'s machine keys are not verified on this machine: run `{CLI} verify {to}` together first");
        }
        let me = self.key.public();
        let grantee_in = |p: &Project| team.active().any(|m| m.person == to && p.has(&m.endpoint));
        let named = match project {
            Some(name) => {
                let p = team.project(name)?;
                if !p.has(&me) {
                    bail!("this machine is not in project {}", p.name);
                }
                if !grantee_in(&p) {
                    bail!("{to} has no machine in project {}", p.name);
                }
                Some(p)
            }
            None => None,
        };
        let (project, session) = match session {
            Some(s) => {
                let (_, id, label, repo) = self.resolve_session(s)?;
                let p = match named {
                    Some(p) if p.lists(repo.as_deref()) => p,
                    Some(p) => bail!(
                        "{label} works in {}, which project {} does not list",
                        repo.as_deref().unwrap_or("no repository"),
                        p.name
                    ),
                    None => {
                        let mut found: Vec<Project> = team
                            .projects()
                            .into_iter()
                            .filter(|p| !p.archived && p.has(&me) && grantee_in(p) && p.lists(repo.as_deref()))
                            .collect();
                        match found.len() {
                            0 => bail!("{to} is in no project with you that covers {label}"),
                            1 => found.remove(0),
                            _ => {
                                let names: Vec<&str> = found.iter().map(|p| p.name.as_str()).collect();
                                bail!(
                                    "{label} is in several projects with {to} ({}): add --project to say which",
                                    names.join(", ")
                                )
                            }
                        }
                    }
                };
                (p, Some((SessionScope { origin: me, session: id }, label, repo)))
            }
            None => (named.ok_or_else(|| anyhow!("say which sessions: --session or --project"))?, None),
        };
        let mut pins: Vec<Pinned> = team
            .active()
            .filter(|m| m.person == to && project.has(&m.endpoint))
            .map(|m| Pinned { endpoint: m.endpoint, entry: m.ts })
            .collect();
        pins.sort_by_key(|p| *p.endpoint.as_bytes());
        if pins.len() > grant::MAX_TO {
            bail!("{to} has more than {} machines in project {}", grant::MAX_TO, project.name);
        }
        let again =
            self.live_same(&grant::domain(&team), to, right, &project.id, session.as_ref().map(|s| &s.0)).is_some();
        if !again && self.live_given(&team) >= grant::MAX_LIVE_PER_GRANTOR {
            bail!("you have {} live grants: revoke some first", grant::MAX_LIVE_PER_GRANTOR);
        }
        Ok(Plan { grantee: to.to_string(), to: pins, project, session, minutes })
    }

    /// How many live grants this machine holds that its person gave.
    fn live_given(&self, team: &TeamState) -> usize {
        let now = util::now_ms();
        let rows = self.inner.lock().unwrap().store.grants(&grant::domain(team)).unwrap_or_default();
        rows.iter()
            .filter(|(s, at, reason)| {
                reason.is_none() && s.body.grantor == self.person && now < grant::effective_expiry(&s.body, *at)
            })
            .count()
    }

    /// Gives what `plan` says, now: only the person's answer in a confirmation window leads here
    /// (`confirm::begin_confirm`), and tests.
    fn give(&self, plan: &Plan, right: Right, page: bool) -> Result<String> {
        let g = self.give_grant(plan, right)?;
        if page {
            // On the page, in the words the page and the window used: what they may now, where, until when.
            return Ok(format!(
                "{} may {} in {} until {}. Taking it back works at once.",
                g.grantee,
                right_words(right),
                self.scope_text(plan),
                hhmm(g.expires_at)
            ));
        }
        Ok(format!(
            "Gave {} {} over {} until {} (grant {}). `{CLI} revoke {}` takes it back.",
            g.grantee,
            g.right.as_str(),
            self.scope_text(plan),
            hhmm(g.expires_at),
            g.id,
            g.id
        ))
    }

    /// `give`: the grant given.
    pub(super) fn give_grant(&self, plan: &Plan, right: Right) -> Result<Grant> {
        let signed = self.sign_grant(plan, right)?;
        self.give_signed(&signed, None)
    }

    /// The grant `plan` gives, signed by this machine, not kept or sent yet.
    pub(super) fn sign_grant(&self, plan: &Plan, right: Right) -> Result<Signed<Grant>> {
        let team = self.team_state().ok_or_else(|| anyhow!("Nothing was given: not in a team"))?;
        let domain = grant::domain(&team);
        let now = util::now_ms();
        let session = plan.session.as_ref().map(|s| s.0.clone());
        let until = now.saturating_add(minutes_ms(plan.minutes));
        // The same right given again: the one there is lasts until the later end, under its own id (so whoever uses
        // it now goes on), and never two of it.
        let had = self.live_same(&domain, &plan.grantee, right, &plan.project.id, session.as_ref());
        let body = Grant {
            v: 1,
            id: had.as_ref().map_or_else(|| ulid::Ulid::generate().to_string(), |h| h.id.clone()),
            grantor: self.person.clone(),
            grantee: plan.grantee.clone(),
            to: plan.to.clone(),
            right,
            project: plan.project.id.clone(),
            session,
            issued_at: now,
            expires_at: had.as_ref().map_or(until, |h| h.expires_at.max(until)),
        };
        Ok(Signed::new(body, &self.key, &domain, grant::KIND))
    }

    /// Keeps and sends a grant this machine signed, with its passkey confirmation when a computer without a screen
    /// gave it (`passkeys`).
    pub(super) fn give_signed(&self, signed: &Signed<Grant>, proof: Option<Proof>) -> Result<Grant> {
        let team = self.team_state().ok_or_else(|| anyhow!("Nothing was given: not in a team"))?;
        let domain = grant::domain(&team);
        let (me, now) = (self.key.public(), util::now_ms());
        grant::accept(&team, &domain, signed, &me, &me, now).map_err(|e| anyhow!("Nothing was given: {e}"))?;
        {
            let g = self.inner.lock().unwrap();
            // A proof goes with the signed grant it confirms: kept only when that grant is (given again for longer,
            // the later one and its proof replace the earlier).
            if g.store.put_grant(&domain, signed, now)?
                && let Some(p) = &proof
            {
                g.store.put_grant_proof(&signed.body.id, p)?;
            }
        }
        let w = Wire::Grant { grant: Box::new(signed.clone()), proof: proof.map(Box::new) };
        self.send_grant(&team, &signed.body, &w, None);
        if signed.body.right == Right::Approve && signed.body.session.is_some() {
            // A live session's guests read who answers: told now, not at the next look.
            self.joined_changed.notify_waiters();
        }
        Ok(signed.body.clone())
    }

    /// The live grant this person gave `grantee` of `right` over exactly that project and session, if there is one,
    /// with when it ends here.
    pub(super) fn live_same(
        &self,
        domain: &str,
        grantee: &str,
        right: Right,
        project: &str,
        session: Option<&SessionScope>,
    ) -> Option<Grant> {
        let now = util::now_ms();
        let rows = self.inner.lock().unwrap().store.grants(domain).unwrap_or_default();
        rows.into_iter()
            .filter(|(s, at, reason)| reason.is_none() && now < grant::effective_expiry(&s.body, *at))
            .map(|(s, at, _)| Grant { expires_at: grant::effective_expiry(&s.body, at), ..s.body })
            .filter(|g| g.grantor == self.person && g.grantee == grantee && g.right == right && g.project == project)
            .find(|g| g.session.as_ref() == session)
    }

    /// Sends a grant frame to the machines `g` goes to, but this one and `except`. Returns those that got it now and
    /// those that did not (offline, or on an engine without grants).
    fn send_grant(
        &self,
        team: &TeamState,
        g: &Grant,
        w: &Wire,
        except: Option<EndpointId>,
    ) -> (Vec<EndpointId>, Vec<EndpointId>) {
        let me = self.key.public();
        let to: Vec<EndpointId> =
            grant::targets(team, g).into_iter().filter(|t| *t != me && Some(*t) != except).collect();
        let sent = self.net().map(|n| n.send_grant_frames(&to, w)).unwrap_or_default();
        let missed = to.into_iter().filter(|t| !sent.contains(t)).collect();
        (sent, missed)
    }

    /// A session of this machine's person here, by its activity id, its address (`person/name`) or its name: its key,
    /// activity id, label and repository.
    pub(super) fn resolve_session(&self, s: &str) -> Result<(String, String, String, Option<String>)> {
        let not_here = || {
            anyhow!(
                "{s} is not a session of yours on this machine: grant it on the machine it runs on, or give every \
                 session in a project with --project"
            )
        };
        let g = self.inner.lock().unwrap();
        if let Some((key, label)) = g.store.activity_session_key(s)? {
            // A session with no name is called as the page calls it (`page_name`): what was asked in it, the files it
            // changed, or its agent and repository; its agent and the end of its id only if the page has never seen it.
            let named = if label.is_empty() { name_of(&g, &key) } else { Some(label) };
            let repo = self.repo_of_session(&g, &key, s);
            drop(g);
            let label = named.or_else(|| self.page_session(s)).unwrap_or_else(|| {
                let agent = key.split_once(':').map_or("", |(a, _)| a);
                let tail: String = s.chars().rev().take(4).collect::<Vec<_>>().into_iter().rev().collect();
                format!("{} {}", crate::agent::display_name(agent), tail.to_lowercase())
            });
            return Ok((key, s.to_string(), label, repo));
        }
        let name = match s.split_once('/') {
            Some((person, name)) if person == self.person => name,
            Some(_) => return Err(not_here()),
            None => s,
        };
        let key = g
            .live
            .iter()
            .find(|(_, l)| l.name == name)
            .map(|(k, _)| k.clone())
            .or_else(|| g.store.session_by_name(name).ok().flatten().map(|r| r.key))
            .ok_or_else(not_here)?;
        g.store.activity_pin_label(&key, &super::activity::label_slug(name), util::now_ms())?;
        let id = g.store.activity_session_of(&key)?.ok_or_else(not_here)?;
        let repo = self.repo_of_session(&g, &key, &id);
        // The label teammates' activity logs know it by: the name it had before a title renamed it, if it had logged
        // anything then. A name taken from its title (what `huddle who` shows once Claude Code titles a session) never
        // reaches them, so a guest could not join by it.
        let label = g
            .store
            .activity_session_key(&id)?
            .map(|(_, l)| l)
            .filter(|l| !l.is_empty())
            .unwrap_or_else(|| name.to_string());
        Ok((key, id, label, repo))
    }

    /// The grants this machine holds, newest last: live ones, and with `all` those that ended in the last day.
    pub(super) fn grants_list(&self, all: bool) -> Result<Vec<GrantInfo>> {
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        let (me, now) = (self.key.public(), util::now_ms());
        let projects = team.projects();
        let g = self.inner.lock().unwrap();
        let mut out = Vec::new();
        for (signed, received_at, reason) in g.store.grants(&grant::domain(&team))? {
            let b = &signed.body;
            let expires_at = grant::effective_expiry(b, received_at);
            let state = match reason.as_deref() {
                Some("void") => GrantState::Void,
                Some(_) => GrantState::Revoked,
                None if now >= expires_at => GrantState::Expired,
                None => GrantState::Live,
            };
            if !all && state != GrantState::Live {
                continue;
            }
            let project = projects
                .iter()
                .find(|p| p.id == b.project)
                .map_or_else(|| b.project.chars().take(8).collect(), |p| p.name.clone());
            let label = b
                .session
                .as_ref()
                .filter(|s| s.origin == me)
                .and_then(|s| g.store.activity_session_key(&s.session).ok().flatten())
                .map(|(key, label)| if label.is_empty() { name_of(&g, &key).unwrap_or_default() } else { label })
                .filter(|l| !l.is_empty());
            let endpoints: Vec<EndpointId> = b.to.iter().map(|p| p.endpoint).collect();
            out.push(GrantInfo {
                id: b.id.clone(),
                grantor: b.grantor.clone(),
                grantee: b.grantee.clone(),
                right: b.right.as_str().into(),
                project,
                session: b.session.as_ref().map(|s| s.session.clone()),
                label,
                machine: b.session.as_ref().and_then(|s| team.member(&s.origin)).map(|m| m.machine.clone()),
                to: shown(&team, &endpoints),
                issued_at: b.issued_at,
                expires_at,
                state,
                mine: b.grantor == self.person,
                watching: Vec::new(),
            });
        }
        drop(g);
        for info in &mut out {
            if info.mine && info.state == GrantState::Live {
                info.watching = self.watching_of(&info.id);
            }
        }
        Ok(out)
    }

    /// Takes back the live grants given by or to this machine's person that match: by id (or the start of one), by
    /// grantee, by right, or all of them.
    pub(super) fn grant_revoke(
        &self,
        id: Option<String>,
        to: Option<String>,
        right: Option<Right>,
        all: bool,
    ) -> Result<String> {
        let taken = self.grant_take(id, to, right, all)?;
        if taken.is_empty() {
            return Ok("No live grant matches.".into());
        }
        let lines: Vec<String> = taken
            .iter()
            .map(|t| {
                let g = &t.grant;
                let mut line =
                    format!("Revoked grant {} ({}, {}). It stops here at once", g.id, g.grantee, g.right.as_str());
                if !t.late.is_empty() {
                    line.push_str(&format!(
                        "; {} stop{} when they next hear from this machine or from {}, at the latest when it would end \
                         at {}",
                        t.late.join(", "),
                        if t.late.len() == 1 { "s" } else { "" },
                        g.grantee,
                        hhmm(g.expires_at)
                    ));
                }
                line.push('.');
                line
            })
            .collect();
        Ok(lines.join("\n"))
    }

    /// `grant_revoke`'s work: each grant taken back, with the machines that enforce it and have not heard yet (they
    /// stop when they next hear from this machine or the grantee's, at the latest when it would have ended).
    pub(super) fn grant_take(
        &self,
        id: Option<String>,
        to: Option<String>,
        right: Option<Right>,
        all: bool,
    ) -> Result<Vec<Taken>> {
        if id.is_none() && to.is_none() && !all {
            bail!("say which grant: an id, --to <person>, or --all");
        }
        let team = self.team_state().ok_or_else(|| anyhow!("not in a team"))?;
        let domain = grant::domain(&team);
        let now = util::now_ms();
        let id = id.map(|i| i.to_uppercase());
        let rows = self.inner.lock().unwrap().store.grants(&domain)?;
        let matching: Vec<Grant> = rows
            .into_iter()
            .filter(|(s, at, reason)| reason.is_none() && now < grant::effective_expiry(&s.body, *at))
            .map(|(s, ..)| s.body)
            .filter(|g| g.grantor == self.person || g.grantee == self.person)
            .filter(|g| id.as_ref().is_none_or(|i| g.id == *i || (i.len() >= 6 && g.id.starts_with(i.as_str()))))
            .filter(|g| to.as_ref().is_none_or(|t| g.grantee == *t))
            .filter(|g| right.is_none_or(|r| g.right == r))
            .collect();
        let mut said = Vec::new();
        for g in matching {
            let body = GrantRevoke { v: 1, grant: g.id.clone(), person: self.person.clone(), at: now };
            let signed = Signed::new(body, &self.key, &domain, grant::REVOKE_KIND);
            self.inner.lock().unwrap().store.put_revoke(&domain, &g.id, Some(&signed), "revoked", now)?;
            let (_, missed) = self.send_grant(&team, &g, &Wire::GrantRevoke { revoke: Box::new(signed) }, None);
            self.content_stop(&g.id);
            self.joined_grant_ended(&g.id);
            // A request that waits for the teammate under this right comes back to the host at once, however the
            // right was taken back (the page's own take-back does the same).
            if g.right == Right::Approve
                && let Some(s) = g.session.as_ref().filter(|s| s.origin == self.key.public())
            {
                self.handed_back(&s.session, &g.grantee, &format!("{} took it back from {}", self.person, g.grantee));
            }
            // The machines that enforce it and have not heard yet.
            let enforcers: Vec<String> = missed
                .iter()
                .filter(|e| match &g.session {
                    Some(s) => s.origin == **e,
                    None => team.member(e).is_some_and(|m| m.person == g.grantor),
                })
                .filter_map(|e| team.member(e).map(|m| m.machine.clone()))
                .collect();
            said.push(Taken { grant: g, late: enforcers });
        }
        Ok(said)
    }

    /// A grant from a teammate's machine: kept if `grant::accept` says so, and passed on to the grant's other machines
    /// when this is a machine of the grantor's.
    pub fn take_grant(&self, peer: EndpointId, g: Signed<Grant>, proof: Option<Proof>) {
        let Some(team) = self.team_state() else { return };
        let domain = grant::domain(&team);
        let (me, now) = (self.key.public(), util::now_ms());
        if let Err(why) = grant::accept(&team, &domain, &g, &peer, &me, now) {
            log(&format!("grant from {} refused: {why}", peer.fmt_short()));
            return;
        }
        // From a computer without a screen, a grant counts only with its person's passkey confirmation, checked here.
        // The refusal is not kept: the copy with the proof, sent by the grantor's computer itself, is taken when it
        // comes (an older computer of the grantor's passes it on without one).
        if let Some(why) = self.passkey_grant_fault(&team, &g, proof.as_ref()) {
            log(&format!("grant {} from {} refused: {why}", g.body.id, peer.fmt_short()));
            return;
        }
        let new = {
            let s = &self.inner.lock().unwrap().store;
            let new = match s.put_grant(&domain, &g, now) {
                Ok(new) => new,
                Err(e) => return log(&format!("grant not kept: {e:#}")),
            };
            if new && let Some(p) = &proof {
                let _ = s.put_grant_proof(&g.body.id, p);
            }
            new
        };
        // Only a grantor's machine passes it on: the others' copies would be refused (`grant::accept`).
        if new && team.member(&me).is_some_and(|m| m.person == g.body.grantor) {
            let w = Wire::Grant { grant: Box::new(g.clone()), proof: proof.map(Box::new) };
            self.send_grant(&team, &g.body, &w, Some(peer));
        }
        if new {
            self.rights_moved();
        }
        // A grant to this person: if a watch here asks for content, the grantor's machines hear it wants this one too.
        if new && g.body.grantee == self.person {
            self.content_wanted_update();
            // It may be for the person now: a session of the grantor's that runs waits for them to join (`foryou`).
            self.foryou_poke();
        }
    }

    /// A revoke from a teammate's machine: kept if `grant::accept_revoke` says so (for a grant not seen yet too), and
    /// passed on to the grant's other machines.
    pub fn take_revoke(&self, peer: EndpointId, r: Signed<GrantRevoke>) {
        let Some(team) = self.team_state() else { return };
        let domain = grant::domain(&team);
        let now = util::now_ms();
        let known = {
            let g = self.inner.lock().unwrap();
            g.store.grant(&domain, &r.body.grant).ok().flatten().map(|(s, ..)| s.body)
        };
        if !grant::accept_revoke(&team, &domain, &r, known.as_ref()) {
            log(&format!("revoke from {} refused", peer.fmt_short()));
            return;
        }
        let new = match self.inner.lock().unwrap().store.put_revoke(&domain, &r.body.grant, Some(&r), "revoked", now) {
            Ok(new) => new,
            Err(e) => return log(&format!("revoke not kept: {e:#}")),
        };
        if new {
            if let Some(g) = &known {
                self.send_grant(&team, g, &Wire::GrantRevoke { revoke: Box::new(r.clone()) }, Some(peer));
            }
            self.content_stop(&r.body.grant);
            self.joined_grant_ended(&r.body.grant);
            self.foryou_poke();
            self.rights_moved();
        }
    }

    /// A right came or went: pages open here read the rights again now, not at their next look.
    fn rights_moved(&self) {
        self.rights_moved.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        self.live_changed.notify_waiters();
    }

    /// What `peer` should hold of this machine's grants, when it first says on a link that it takes them: the live
    /// grants it is a target of (from a machine of the grantor's only), and the revokes of those it is a target of.
    pub fn grant_sync_for(&self, peer: &EndpointId) -> Vec<Wire> {
        let Some(team) = self.team_state() else { return Vec::new() };
        let domain = grant::domain(&team);
        let (me, now) = (self.key.public(), util::now_ms());
        let (rows, revokes) = {
            let g = self.inner.lock().unwrap();
            (g.store.grants(&domain).unwrap_or_default(), g.store.revokes(&domain).unwrap_or_default())
        };
        let grantor_here = |g: &Grant| team.member(&me).is_some_and(|m| m.person == g.grantor);
        let mut out = Vec::new();
        let mut by_id: HashMap<String, (Grant, i64)> = HashMap::new();
        for (signed, received_at, reason) in rows {
            let live = now < grant::effective_expiry(&signed.body, received_at);
            let theirs = grant::targets(&team, &signed.body).contains(peer);
            if live && theirs && reason.is_none() && grantor_here(&signed.body) {
                let proof = self.inner.lock().unwrap().store.grant_proof(&signed.body.id).map(Box::new);
                out.push(Wire::Grant { grant: Box::new(signed.clone()), proof });
            }
            by_id.insert(signed.body.id.clone(), (signed.body, received_at));
        }
        for (id, revoke) in revokes {
            let Some(revoke) = revoke else { continue };
            if let Some((g, received_at)) = by_id.get(&id)
                && now < grant::effective_expiry(g, *received_at)
                && grant::targets(&team, g).contains(peer)
            {
                out.push(Wire::GrantRevoke { revoke: Box::new(revoke) });
            }
        }
        out
    }

    /// The one check every use of a right goes through: the id of a grant that gives `person`, asking from `machine`,
    /// `right` over `session` here, now. Phases that consume `approve` and `drive` call this and nothing else.
    pub(super) fn may_use(
        &self,
        person: &str,
        machine: &EndpointId,
        right: Right,
        session: &SessionRef,
        now: i64,
    ) -> Option<String> {
        self.may_use_in(person, machine, right, session, now, None)
    }

    /// `may_use` with only the grant `grant` considered: whether that grant gives the right now. The same rules
    /// (`grant::may_use`); there is no second rule set.
    pub(super) fn may_use_under(
        &self,
        person: &str,
        machine: &EndpointId,
        right: Right,
        session: &SessionRef,
        now: i64,
        grant: &str,
    ) -> bool {
        self.may_use_in(person, machine, right, session, now, Some(grant)).is_some()
    }

    /// Whether the grant `id` held here was revoked (given back or taken back), not only ended by its time.
    /// Who ended the grant `id` before its time: its grantor, or its grantee who dropped it.
    pub(super) fn grant_ended_by(&self, id: &str) -> Option<String> {
        let g = self.inner.lock().unwrap();
        let domain = grant::domain(g.team.as_ref()?);
        g.store
            .revokes(&domain)
            .ok()?
            .into_iter()
            .find(|(gid, _)| gid == id)
            .and_then(|(_, s)| s.map(|s| s.body.person))
    }

    pub(super) fn grant_revoked(&self, id: &str) -> bool {
        let g = self.inner.lock().unwrap();
        let Some(team) = g.team.as_ref() else { return false };
        let domain = grant::domain(team);
        g.store.grants(&domain).is_ok_and(|v| v.iter().any(|(s, _, r)| s.body.id == id && r.is_some()))
    }

    fn may_use_in(
        &self,
        person: &str,
        machine: &EndpointId,
        right: Right,
        session: &SessionRef,
        now: i64,
        only: Option<&str>,
    ) -> Option<String> {
        let g = self.inner.lock().unwrap();
        let team = g.team.as_ref()?;
        let domain = grant::domain(team);
        let held: Vec<Held> = g
            .store
            .grants(&domain)
            .ok()?
            .into_iter()
            .filter(|(s, ..)| s.body.grantee == person && s.body.right == right)
            .filter(|(s, ..)| only.is_none_or(|id| s.body.id == id))
            .map(|(signed, received_at, reason)| Held { signed, received_at, revoked: reason.is_some() })
            .collect();
        let ctx = Ctx { team, domain: &domain, me: self.key.public(), my_person: &self.person };
        grant::may_use(&ctx, &held, person, machine, right, session, now).ok().map(|h| h.signed.body.id.clone())
    }

    /// What an answer row keeps so it can be checked offline: the grant `grant` as held here, the member entries of
    /// the approver's machine, of the machine that signed the grant and of this one, the admissions from the founder to
    /// each, and the entry the grant's project derives from now.
    pub(super) fn evidence(&self, g: &Inner, grant: &str, approver: &EndpointId) -> Result<Evidence> {
        let team = g.team.as_ref().ok_or_else(|| anyhow!("not in a team"))?;
        let domain = grant::domain(team);
        let (signed, received_at, _) =
            g.store.grant_held(&domain, grant)?.ok_or_else(|| anyhow!("grant {grant} is not held here"))?;
        let entry = |e: &EndpointId| {
            team.members.get(&e.to_string()).cloned().ok_or_else(|| anyhow!("{} has no member entry", e.fmt_short()))
        };
        let me = self.key.public();
        let (approver_entry, grantor_entry, gate_entry) = (entry(approver)?, entry(&signed.by)?, entry(&me)?);
        let mut admissions: Vec<Signed<crate::team::Member>> = Vec::new();
        // The paths of the three machines, and of the machines that signed their entries.
        let signers = [approver_entry.by, grantor_entry.by, gate_entry.by];
        for e in [approver, &signed.by, &me].into_iter().chain(&signers) {
            let mut cur = *e;
            for _ in 0..=team.admissions.len() {
                let Some(a) = team.admissions.get(&cur.to_string()) else { break };
                if !admissions.contains(a) {
                    admissions.push(a.clone());
                }
                if a.by == cur {
                    break;
                }
                cur = a.by;
            }
        }
        let project = team.projects().into_iter().find(|p| p.id == signed.body.project).map(|p| p.head().clone());
        Ok(Evidence {
            team_id: team.id.clone(),
            founder: team.founder,
            grant: signed,
            grant_received_at: received_at,
            approver_entry,
            grantor_entry,
            gate_entry,
            admissions,
            project,
        })
    }

    /// The session `key` here, as a grant names it: its activity id and repository.
    #[cfg_attr(not(test), allow(dead_code))]
    pub(super) fn session_ref(&self, key: &str) -> Option<SessionRef> {
        let g = self.inner.lock().unwrap();
        let session = g.store.activity_session_of(key).ok()??;
        let repo = self.repo_of_session(&g, key, &session);
        Some(SessionRef { session, repo })
    }

    /// The repository the session `key` (activity id `id`) works in: as `repo_of` finds it, else the one its last
    /// logged event names (a Claude Code session, which only its hooks know, is neither live nor remembered here).
    pub(super) fn repo_of_session(&self, g: &Inner, key: &str, id: &str) -> Option<String> {
        repo_of(g, key).or_else(|| g.store.activity_last_repo(&self.key.public().to_string(), id).ok().flatten())
    }

    /// Voids, for good, the grants the team no longer allows: signed by a machine no longer the grantor's, with no
    /// pinned grantee machine left as it was pinned, or whose project is gone, archived, or no longer holds the
    /// grantor or any pinned grantee machine. `may_use` already gives nothing for them; this keeps a person who is
    /// added back from getting them again.
    pub(super) fn grants_rescope(&self) {
        let now = util::now_ms();
        let voided: Vec<String> = {
            let g = self.inner.lock().unwrap();
            let Some(team) = g.team.as_ref() else { return };
            let domain = grant::domain(team);
            let projects = team.projects();
            let rows = match g.store.grants(&domain) {
                Ok(rows) => rows,
                Err(e) => return log(&format!("grants not rescoped: {e:#}")),
            };
            let mut voided = Vec::new();
            for (signed, _, reason) in rows {
                if reason.is_some() {
                    continue;
                }
                let b = &signed.body;
                let person_is =
                    |e: &EndpointId, p: &str| team.is_active(e) && team.member(e).is_some_and(|m| m.person == p);
                let signer = person_is(&signed.by, &b.grantor);
                let pinned: Vec<&Pinned> =
                    b.to.iter()
                        .filter(|p| {
                            person_is(&p.endpoint, &b.grantee)
                                && team.members.get(&p.endpoint.to_string()).map(|m| m.body.ts) == Some(p.entry)
                        })
                        .collect();
                let project = projects.iter().any(|p| {
                    p.id == b.project
                        && !p.archived
                        && team.active().any(|m| m.person == b.grantor && p.has(&m.endpoint))
                        && pinned.iter().any(|q| p.has(&q.endpoint))
                });
                if !(signer && !pinned.is_empty() && project) {
                    match g.store.put_revoke(&domain, &b.id, None, "void", now) {
                        Ok(_) => voided.push(b.id.clone()),
                        Err(e) => log(&format!("grant not voided: {e:#}")),
                    }
                }
            }
            voided
        };
        if !voided.is_empty() {
            log(&format!("grants: {} no longer allowed by the team, void here", voided.len()));
        }
        for id in voided {
            self.content_stop(&id);
            self.joined_grant_ended(&id);
        }
    }

    /// Drops every grant and revoke: this machine left the team, or was removed from it.
    pub(super) fn grants_forget_team(&self, g: &Inner) {
        if let Err(e) = g.store.forget_grants(None) {
            log(&format!("grants not dropped: {e:#}"));
        }
    }

    /// Drops ended grants and old revokes.
    pub(super) fn grants_prune(&self) {
        if let Err(e) = self.inner.lock().unwrap().store.prune_grants(util::now_ms()) {
            log(&format!("grants not pruned: {e:#}"));
        }
    }

    pub(super) async fn grants_loop(self: Arc<Self>) {
        loop {
            tokio::time::sleep(PRUNE_EVERY).await;
            self.grants_prune();
            // Invitations into sessions that are not live here any more end, with the rights they gave.
            self.invited_sweep();
            // Grants that ended drop out of what grantees ask for and what this machine sends.
            self.content_tidy();
            self.content_wanted_update();
        }
    }
}

#[cfg(test)]
impl Daemon {
    /// A grant given as if the person confirmed it in the window, for tests whose subject is not the window: its id.
    pub(super) fn give_confirmed(
        &self,
        to: &str,
        right: Right,
        session: Option<&str>,
        project: Option<&str>,
    ) -> String {
        let plan = self.validate_issue(to, right, session, project, 60).unwrap();
        let said = self.give(&plan, right, false).unwrap();
        said.split("(grant ").nth(1).and_then(|r| r.split(')').next()).unwrap().to_string()
    }
}

pub(super) fn minutes_ms(minutes: u64) -> i64 {
    i64::try_from(minutes).ok().and_then(|m| m.checked_mul(60_000)).unwrap_or(i64::MAX)
}

/// The repository the session `key` works in: its live one, else the one it was last seen in.
fn repo_of(g: &Inner, key: &str) -> Option<String> {
    g.live
        .get(key)
        .and_then(|l| l.git.repo.clone())
        .or_else(|| g.store.session_by_key(key).ok().flatten().and_then(|r| r.repo))
}

/// The name the session `key` goes by.
fn name_of(g: &Inner, key: &str) -> Option<String> {
    g.live.get(key).map(|l| l.name.clone()).or_else(|| g.store.session_by_key(key).ok().flatten().map(|r| r.name))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_session_is_named_as_the_page_names_it() {
        use crate::history::Line;
        let line = |kind: &str, text: &str| Line { kind: kind.into(), text: text.into() };
        assert_eq!(page_name("retry-timeouts-claude", "claude-code", None, None, &[]), "retry-timeouts");
        assert_eq!(page_name("retry-timeouts-codex-2", "codex", None, None, &[]), "retry-timeouts");
        assert_eq!(page_name("api-claude-x", "claude-code", None, None, &[]), "api-claude-x");
        let asked = line("prompt", "Make 409 final,   and add a test that fails without the change.");
        assert_eq!(
            page_name("", "claude-code", Some("acme/api"), Some(&asked), &[]),
            "\u{201c}Make 409 final, and add a test that fa\u{2026}\u{201d}"
        );
        let files = ["src/a.rs".to_string(), "src/b.rs".into(), "lib/a.rs".into(), "c.rs".into()];
        assert_eq!(
            page_name("", "codex", Some("acme/api"), None, &files),
            "the session on a.rs, b.rs and 1 more in api"
        );
        assert_eq!(page_name("", "claude-code", Some("acme/api"), None, &[]), "Claude Code in api");
        assert_eq!(right_words(Right::WatchFull), "watch in full");
    }
    use crate::locks::Mutex;
    use crate::{
        config::Config,
        git::GitInfo,
        project::Change,
        proto::{ConfirmState, ConfirmStatus, SessionReg, Tier},
    };
    use iroh::SecretKey;

    /// alex's laptop (this daemon) and desk, bob's xps, carol's air; project api lists acme/api with alex and bob.
    struct World {
        d: Arc<Daemon>,
        desk: SecretKey,
        xps: SecretKey,
        air: SecretKey,
    }

    fn world() -> World {
        world_with(Config::default())
    }

    fn world_with(cfg: Config) -> World {
        let d = Arc::new(super::super::test_daemon(Config { person: Some("alex".into()), ..cfg }));
        let (desk, xps, air) = (SecretKey::generate(), SecretKey::generate(), SecretKey::generate());
        let mut team = TeamState::found("acme", &d.person, &d.machine, &d.key);
        team.put_member(&d.key, desk.public(), "alex", "desk", true);
        team.put_member(&d.key, xps.public(), "bob", "xps", true);
        team.put_member(&d.key, air.public(), "carol", "air", true);
        team.project_create(&d.key, "api", &["acme/api".into()]).unwrap();
        team.project_change(&d.key, "api", &Change { add: vec!["bob".into()], ..Default::default() }).unwrap();
        d.inner.lock().unwrap().team = Some(team);
        World { d, desk, xps, air }
    }

    /// Taking someone out asks in the window first, says who and which computers go, and does it only as asked.
    #[tokio::test]
    async fn nobody_is_taken_out_without_the_window() {
        let w = world();
        let typed = Arc::new(crate::locks::Mutex::new(String::new()));
        let seen = Arc::new(crate::locks::Mutex::new(Vec::new()));
        let (t, s) = (typed.clone(), seen.clone());
        *w.d.fake_dialog.lock().unwrap() = Some(Arc::new(move |c: &ConfirmText| {
            s.lock().unwrap().push(format!("{}\n{}", c.action, c.body));
            super::super::confirm::DialogOutput::Answered { confirm: true, typed: t.lock().unwrap().clone() }
        }));
        let people = || w.d.team_state().unwrap().people();
        let names = |v: &[&str]| v.iter().map(|p| p.to_string()).collect::<Vec<_>>();
        // A wrong code: nobody goes.
        let c = w.d.remove_start("bob", true).unwrap();
        assert_eq!(w.d.confirm_wait(&c.ticket, 10).await.unwrap().state, ConfirmState::Refused);
        assert_eq!(people(), names(&["alex", "bob", "carol"]));
        // bob gets another computer, and carol one called bob, while the window is up: it did not name them.
        let c = w.d.remove_start("bob", true).unwrap();
        *typed.lock().unwrap() = c.code.clone();
        let (more, other) = (SecretKey::generate(), SecretKey::generate());
        {
            let mut g = w.d.inner.lock().unwrap();
            let team = g.team.as_mut().unwrap();
            team.put_member(&w.d.key, more.public(), "bob", "studio", true);
            team.put_member(&w.d.key, other.public(), "carol", "bob", true);
        }
        let r = w.d.confirm_wait(&c.ticket, 10).await.unwrap();
        assert!(r.state == ConfirmState::Refused && r.message.contains("the team changed"), "{r:?}");
        assert_eq!(people(), names(&["alex", "bob", "carol"]));
        // The code: bob goes with both computers, and carol keeps the one called bob.
        let c = w.d.remove_start("bob", true).unwrap();
        *typed.lock().unwrap() = c.code.clone();
        assert_eq!(w.d.confirm_wait(&c.ticket, 10).await.unwrap().state, ConfirmState::Confirmed);
        assert_eq!(people(), names(&["alex", "carol"]));
        assert_eq!(w.d.team_state().unwrap().active().filter(|m| m.person == "carol").count(), 2);
        let last = seen.lock().unwrap().last().unwrap().clone();
        assert!(
            last.starts_with("Take bob out of acme\n") && last.contains("xps") && last.contains("studio"),
            "{last}"
        );
        // This computer is left, not taken out.
        assert!(w.d.remove_start("alex", true).unwrap_err().to_string().contains("leave"));
    }

    fn verify(d: &Daemon, person: &str) {
        d.verified_in_person(person, &d.verify_code(person).unwrap().digest).unwrap();
    }

    /// A Claude Code session here, working in `repo`: its key and name.
    fn session(d: &Daemon, id: &str, repo: &str) -> (String, String) {
        let reg = SessionReg {
            key: format!("claude-code:{id}"),
            agent: crate::agent::CLAUDE_CODE.into(),
            cwd: format!("/work/{id}"),
            agent_session_id: Some(id.into()),
            pid: None,
            tier: Tier::Push,
            name: None,
            claude_dir: None,
        };
        let git = GitInfo { root: Some(format!("/work/{id}")), repo: Some(repo.into()), branch: None };
        let r = d.register_quiet(None, reg.clone(), git).unwrap().0;
        // Its activity id, as its first logged event would make it.
        d.inner.lock().unwrap().store.activity_pin_label(&reg.key, &r.name, util::now_ms()).unwrap();
        (reg.key, r.name)
    }

    /// Several rights in one window: it names each, one answer gives each as a grant of its own, and if one of them can
    /// no longer be given, none is.
    #[tokio::test]
    async fn several_rights_are_one_window_and_all_or_none() {
        let w = world();
        verify(&w.d, "bob");
        let seen = Arc::new(Mutex::new(Vec::new()));
        let typed = Arc::new(Mutex::new(String::new()));
        let (s, t) = (seen.clone(), typed.clone());
        *w.d.fake_dialog.lock().unwrap() = Some(Arc::new(move |c: &ConfirmText| {
            s.lock().unwrap().push(format!("{}\n{}", c.action, c.body));
            super::super::confirm::DialogOutput::Answered { confirm: true, typed: t.lock().unwrap().clone() }
        }));
        let all = [Right::WatchFull, Right::Drive, Right::Approve];
        let live = || {
            let g = w.d.inner.lock().unwrap();
            let domain = grant::domain(g.team.as_ref().unwrap());
            g.store.grants(&domain).unwrap().into_iter().filter(|r| r.2.is_none()).count()
        };
        let ask = || w.d.grant_issue_several("bob", &all, None, Some("api".into()), 60).unwrap();
        // Another computer of bob's joins while the window is up, which did not name it: nothing is given.
        let c = ask();
        *typed.lock().unwrap() = c.code.clone();
        let more = SecretKey::generate();
        w.d.inner.lock().unwrap().team.as_mut().unwrap().put_member(&w.d.key, more.public(), "bob", "studio", true);
        let r = w.d.confirm_wait(&c.ticket, 10).await.unwrap();
        assert!(r.state == ConfirmState::Refused && r.message.contains("Nothing was given"), "{r:?}");
        assert_eq!(live(), 0);
        // One that fails its own check fails them all, whichever it is.
        let plan = |r| w.d.validate_issue("bob", r, None, Some("api"), 60).unwrap();
        w.d.verified_in_person("bob", &w.d.verify_code("bob").unwrap().digest).unwrap();
        let plans: Vec<_> = all.iter().map(|r| (plan(*r), *r)).collect();
        let last: Again = Box::new(|d, p, r| {
            if r == Right::Approve {
                bail!("no more");
            }
            d.issue_again(p, r)
        });
        assert!(w.d.give_several(&plans, &last).unwrap_err().to_string().starts_with("Nothing was given"));
        assert_eq!(live(), 0);
        // Answered: three grants, from one window that says what each lets.
        let n = seen.lock().unwrap().len();
        let c = ask();
        *typed.lock().unwrap() = c.code.clone();
        assert_eq!(w.d.confirm_wait(&c.ticket, 10).await.unwrap().state, ConfirmState::Confirmed);
        assert_eq!((live(), seen.lock().unwrap().len()), (3, n + 1));
        let text = seen.lock().unwrap().last().unwrap().clone();
        for r in all {
            assert!(text.contains(&explain(r, "bob", false)), "{text}");
        }
        // Someone whose words were not compared is given none of them this way either.
        assert!(w.d.grant_issue_several("carol", &all, None, Some("api".into()), 60).is_err());
        let _ = (&w.desk, &w.xps, &w.air);
    }

    /// The person at the screen: types what the returned string holds, or presses Cancel while it holds `cancel`.
    fn at_the_screen(d: &Daemon) -> Arc<Mutex<String>> {
        let typed = Arc::new(Mutex::new(String::new()));
        let t = typed.clone();
        *d.fake_dialog.lock().unwrap() = Some(Arc::new(move |_: &ConfirmText| {
            let typed = t.lock().unwrap().clone();
            super::super::confirm::DialogOutput::Answered { confirm: typed != "cancel", typed }
        }));
        typed
    }

    /// `huddle grant`, with the person typing the code the terminal shows into the window.
    async fn issue(
        d: &Arc<Daemon>,
        to: &str,
        right: Right,
        session: Option<&str>,
        project: Option<&str>,
        minutes: u64,
    ) -> Result<ConfirmStatus> {
        let typed = at_the_screen(d);
        let started = d.grant_issue(to, right, session.map(String::from), project.map(String::from), minutes)?;
        *typed.lock().unwrap() = started.code.clone();
        Ok(d.confirm_wait(&started.ticket, 10).await.unwrap())
    }

    /// A grant given as if the person confirmed it: for tests whose subject is not the window.
    fn give(d: &Daemon, to: &str, right: Right, session: Option<&str>, project: Option<&str>) -> String {
        let plan = d.validate_issue(to, right, session, project, 60).unwrap();
        d.give(&plan, right, false).unwrap();
        rows(d).last().unwrap().0.body.id.clone()
    }

    fn rows(d: &Daemon) -> Vec<crate::store::GrantRow> {
        let team = d.team_state().unwrap();
        d.inner.lock().unwrap().store.grants(&grant::domain(&team)).unwrap()
    }

    fn may(d: &Daemon, machine: &SecretKey, person: &str, right: Right, key: &str) -> Option<String> {
        d.may_use(person, &machine.public(), right, &d.session_ref(key).unwrap(), util::now_ms())
    }

    #[tokio::test]
    async fn issue_needs_in_person_verification() {
        let w = world();
        let e = w.d.grant_issue("bob", Right::WatchFull, None, Some("api".into()), 60).unwrap_err().to_string();
        assert_eq!(e, "bob's machine keys are not verified on this machine: run `huddle verify bob` together first");
        // Marks from before marks needed a window do not count.
        verify(&w.d, "bob");
        let team = w.d.team_state().unwrap();
        let key = crate::verify::team_key(&team.id, &team.founder);
        w.d.inner.lock().unwrap().store.unconfirm_key_checks(&key, "bob").unwrap();
        let e = w.d.grant_issue("bob", Right::WatchFull, None, Some("api".into()), 60).unwrap_err().to_string();
        assert_eq!(
            e,
            "bob was verified on this machine before Huddle asked in a window, which no longer counts: run `huddle \
             verify bob` together again"
        );
        // A machine of bob's added since he was verified: not verified any more.
        verify(&w.d, "bob");
        assert!(w.d.validate_issue("bob", Right::WatchFull, None, Some("api"), 60).is_ok());
        let phone = SecretKey::generate();
        w.d.inner.lock().unwrap().team.as_mut().unwrap().put_member(&w.d.key, phone.public(), "bob", "phone", true);
        assert!(w.d.validate_issue("bob", Right::WatchFull, None, Some("api"), 60).is_err());
        assert!(rows(&w.d).is_empty());
    }

    #[tokio::test]
    async fn issue_needs_the_window() {
        let w = world();
        verify(&w.d, "bob");
        let typed = at_the_screen(&w.d);
        // Cancel.
        let started = w.d.grant_issue("bob", Right::WatchFull, None, Some("api".into()), 60).unwrap();
        *typed.lock().unwrap() = "cancel".into();
        assert_eq!(w.d.confirm_wait(&started.ticket, 10).await.unwrap().state, ConfirmState::Refused);
        assert!(rows(&w.d).is_empty());
        // The wrong code.
        let started = w.d.grant_issue("bob", Right::WatchFull, None, Some("api".into()), 60).unwrap();
        *typed.lock().unwrap() = if started.code == "AAAA" { "BBBB".into() } else { "AAAA".into() };
        assert_eq!(w.d.confirm_wait(&started.ticket, 10).await.unwrap().state, ConfirmState::Refused);
        assert!(rows(&w.d).is_empty());
        // The right one: a grant signed by this machine.
        let started = w.d.grant_issue("bob", Right::WatchFull, None, Some("api".into()), 60).unwrap();
        *typed.lock().unwrap() = started.code.clone();
        let status = w.d.confirm_wait(&started.ticket, 10).await.unwrap();
        assert_eq!(status.state, ConfirmState::Confirmed, "{status:?}");
        assert!(status.message.starts_with("Gave bob watch-full over every session of yours in project api until "));
        let rows = rows(&w.d);
        assert_eq!(rows.len(), 1);
        let (signed, _, reason) = &rows[0];
        assert!(reason.is_none());
        assert_eq!(signed.by, w.d.key.public());
        assert!(signed.verify(&grant::domain(&w.d.team_state().unwrap()), grant::KIND));
        assert_eq!(signed.body.to, [Pinned { endpoint: w.xps.public(), entry: entry(&w.d, &w.xps) }]);
        assert_eq!(signed.body.expires_at - signed.body.issued_at, 3_600_000);
        assert!(
            status
                .message
                .contains(&format!("(grant {}). `huddle revoke {}` takes it back.", signed.body.id, signed.body.id))
        );
        // No request answers the window: a grant over the socket gives a ticket and a code, and nothing else.
        let req = crate::proto::Request::GrantIssue {
            to: "bob".into(),
            right: Right::Drive,
            session: None,
            project: Some("api".into()),
            minutes: 60,
        };
        // The cancelled window left the count, so there is room for this one.
        let started: ConfirmStarted = serde_json::from_value(w.d.handle(0, req).await.unwrap()).unwrap();
        assert_eq!(started.code.len(), 4);
        *typed.lock().unwrap() = if started.code == "AAAA" { "BBBB".into() } else { "AAAA".into() };
        assert_eq!(w.d.confirm_wait(&started.ticket, 10).await.unwrap().state, ConfirmState::Refused);
        assert_eq!(self::rows(&w.d).len(), 1);
    }

    fn entry(d: &Daemon, k: &SecretKey) -> i64 {
        d.team_state().unwrap().member(&k.public()).unwrap().ts
    }

    #[tokio::test]
    async fn issue_refuses_people_outside_the_project_and_unknown_names() {
        let w = world();
        let (_, label) = session(&w.d, "s1", "acme/api");
        verify(&w.d, "bob");
        verify(&w.d, "carol");
        let err = |to: &str, session: Option<&str>, project: Option<&str>, minutes: u64| {
            w.d.validate_issue(to, Right::WatchFull, session, project, minutes).unwrap_err().to_string()
        };
        assert_eq!(err("zoe", None, Some("api"), 60), "nobody called zoe in this team (`huddle team` lists who is)");
        assert_eq!(err("alex", None, Some("api"), 60), "a grant is for a teammate, not for yourself");
        assert_eq!(err("bob", None, Some("api"), 0), "a grant lasts at least 1 minute");
        assert_eq!(err("carol", None, Some("api"), 60), "carol has no machine in project api");
        assert_eq!(
            err("carol", Some(&label), None, 60),
            format!("carol is in no project with you that covers {label}")
        );
        assert_eq!(err("bob", None, Some("nope"), 60), "no project called 'nope'");
        // A project this machine is not in.
        let team = w.d.team_state().unwrap();
        let mut team = team;
        team.project_create(&w.air, "web", &["acme/web".into()]).unwrap_or_default();
        let add = Change { add: vec!["bob".into()], ..Default::default() };
        let _ = team.project_change(&w.air, "web", &add);
        w.d.inner.lock().unwrap().team = Some(team);
        assert_eq!(err("bob", None, Some("web"), 60), "this machine is not in project web");
        // A teammate who is no longer in the team.
        w.d.remove("carol").unwrap();
        assert_eq!(
            err("carol", None, Some("api"), 60),
            "nobody called carol in this team (`huddle team` lists who is)"
        );
        // Neither a session nor a project.
        assert!(err("bob", None, None, 60).contains("--session or --project"));
        assert!(rows(&w.d).is_empty());
    }

    #[tokio::test]
    async fn a_session_grant_must_be_issued_on_the_sessions_machine() {
        let w = world();
        verify(&w.d, "bob");
        let (key, label) = session(&w.d, "s1", "acme/api");
        let not_here = |s: &str| {
            format!(
                "{s} is not a session of yours on this machine: grant it on the machine it runs on, or give every \
                 session in a project with --project"
            )
        };
        let err = |s: &str| w.d.validate_issue("bob", Right::WatchFull, Some(s), None, 60).unwrap_err().to_string();
        assert_eq!(err("api-on-desk"), not_here("api-on-desk"));
        assert_eq!(err("bob/whatever"), not_here("bob/whatever"));
        let other = ulid::Ulid::generate().to_string();
        assert_eq!(err(&other), not_here(&other));
        // By name, by address and by its activity id: the same session, on this machine.
        let id = give(&w.d, "bob", Right::WatchFull, Some(&label), None);
        let scope = rows(&w.d)[0].0.body.session.clone().unwrap();
        assert_eq!(scope.origin, w.d.key.public());
        assert_eq!(w.d.session_ref(&key).unwrap().session, scope.session);
        for s in [format!("alex/{label}"), scope.session.clone()] {
            let plan = w.d.validate_issue("bob", Right::WatchFull, Some(&s), None, 60).unwrap();
            assert_eq!(plan.session.as_ref().map(|p| &p.0), Some(&scope));
            assert_eq!(plan.session.unwrap().1, label);
        }
        // It covers that session, and not another one here.
        assert_eq!(may(&w.d, &w.xps, "bob", Right::WatchFull, &key), Some(id));
        let (other_key, _) = session(&w.d, "s2", "acme/api");
        assert_eq!(may(&w.d, &w.xps, "bob", Right::WatchFull, &other_key), None);
        let listed = w.d.grants_list(false).unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(
            (listed[0].label.as_deref(), listed[0].machine.as_deref()),
            (Some(label.as_str()), Some(w.d.machine.as_str()))
        );
        assert_eq!(listed[0].session.as_deref(), Some(scope.session.as_str()));
    }

    #[tokio::test]
    async fn a_session_in_two_shared_projects_needs_project() {
        let w = world();
        verify(&w.d, "bob");
        let (_, label) = session(&w.d, "s1", "acme/api");
        w.d.project_create("api2", &["acme/api".to_string()]).unwrap();
        w.d.project_create("web", &["acme/web".to_string()]).unwrap();
        for p in ["api2", "web"] {
            w.d.project_change(p, &Change { add: vec!["bob".into()], ..Default::default() }).unwrap();
        }
        let e = w.d.validate_issue("bob", Right::WatchFull, Some(&label), None, 60).unwrap_err().to_string();
        assert_eq!(e, format!("{label} is in several projects with bob (api, api2): add --project to say which"));
        let plan = w.d.validate_issue("bob", Right::WatchFull, Some(&label), Some("api2"), 60).unwrap();
        assert_eq!(plan.project.name, "api2");
        let e = w.d.validate_issue("bob", Right::WatchFull, Some(&label), Some("web"), 60).unwrap_err().to_string();
        assert_eq!(e, format!("{label} works in acme/api, which project web does not list"));
    }

    #[tokio::test]
    async fn the_config_caps_the_lifetime() {
        let mut cfg = Config::default();
        cfg.grants.max_hours = 2;
        let w = world_with(cfg);
        verify(&w.d, "bob");
        let e = w.d.validate_issue("bob", Right::WatchFull, None, Some("api"), 121).unwrap_err().to_string();
        assert_eq!(e, "--for 121m is longer than this machine allows (2h, `[grants] max_hours` in config.toml)");
        assert_eq!(w.d.validate_issue("bob", Right::WatchFull, None, Some("api"), 120).unwrap().minutes, 120);
        // Set higher than 7 days in the daemon's config (read_private clamps it, but whatever the config says): 7 days.
        let mut cfg = Config::default();
        cfg.grants.max_hours = 1000;
        let w = world_with(cfg);
        verify(&w.d, "bob");
        let e = w.d.validate_issue("bob", Right::WatchFull, None, Some("api"), 8 * 24 * 60).unwrap_err().to_string();
        assert_eq!(e, "--for 8d is longer than this machine allows (168h, `[grants] max_hours` in config.toml)");
        assert!(w.d.validate_issue("bob", Right::WatchFull, None, Some("api"), 7 * 24 * 60).is_ok());
    }

    #[tokio::test]
    async fn revoke_stops_it_here_at_once() {
        let w = world();
        verify(&w.d, "bob");
        let (key, label) = session(&w.d, "s1", "acme/api");
        let id = give(&w.d, "bob", Right::WatchFull, Some(&label), None);
        assert_eq!(may(&w.d, &w.xps, "bob", Right::WatchFull, &key), Some(id.clone()));
        assert_eq!(w.d.grants_list(false).unwrap()[0].state, GrantState::Live);
        assert_eq!(
            w.d.grant_revoke(None, None, None, false).unwrap_err().to_string(),
            "say which grant: an id, --to <person>, or --all"
        );
        assert_eq!(w.d.grant_revoke(None, Some("carol".into()), None, false).unwrap(), "No live grant matches.");
        let said = w.d.grant_revoke(Some(id.clone()), None, None, false).unwrap();
        // A session grant is enforced on this machine only: nobody else to wait for.
        assert_eq!(said, format!("Revoked grant {id} (bob, watch-full). It stops here at once."));
        assert_eq!(may(&w.d, &w.xps, "bob", Right::WatchFull, &key), None);
        assert!(w.d.grants_list(false).unwrap().is_empty());
        assert_eq!(w.d.grants_list(true).unwrap()[0].state, GrantState::Revoked);
        assert_eq!(w.d.grant_revoke(Some(id.clone()), None, None, false).unwrap(), "No live grant matches.");
        // The revoke is kept, signed by this machine, for the machines that hold the grant.
        let team = w.d.team_state().unwrap();
        let revokes = w.d.inner.lock().unwrap().store.revokes(&grant::domain(&team)).unwrap();
        assert_eq!(revokes.len(), 1);
        let r = revokes[0].1.clone().unwrap();
        assert!(grant::accept_revoke(&team, &grant::domain(&team), &r, Some(&rows(&w.d)[0].0.body)));
        // A project grant: the desk enforces it too, and has not heard yet.
        let id = give(&w.d, "bob", Right::WatchFull, None, Some("api"));
        let said = w.d.grant_revoke(Some(id[..10].to_lowercase()), None, None, false).unwrap();
        assert!(said.starts_with(&format!("Revoked grant {id} (bob, watch-full). It stops here at once; desk stops when they next hear from this machine or from bob, at the latest when it would end at ")), "{said}");
        assert_eq!(may(&w.d, &w.xps, "bob", Right::WatchFull, &key), None);
    }

    #[tokio::test]
    async fn a_revoke_is_still_sent_after_a_day_while_its_grant_could_be_live_elsewhere() {
        let w = world();
        verify(&w.d, "bob");
        session(&w.d, "s1", "acme/api");
        let id = give(&w.d, "bob", Right::WatchFull, None, Some("api"));
        w.d.grant_revoke(Some(id.clone()), None, None, false).unwrap();
        let revokes = |at: i64| {
            w.d.inner.lock().unwrap().store.prune_grants(at).unwrap();
            w.d.grant_sync_for(&w.desk.public())
                .into_iter()
                .filter(|f| matches!(f, Wire::GrantRevoke { revoke } if revoke.body.grant == id))
                .count()
        };
        assert_eq!(revokes(util::now_ms()), 1);
        // Pruning more than a day after the revoke, while the grant has not ended: the desk, offline since, still hears.
        assert_eq!(revokes(util::now_ms() + grant::ENDED_KEEP_MS + 60_000), 1);
        // Once the grant has ended everywhere, nothing is left to say.
        let ends = rows(&w.d)[0].0.body.expires_at;
        assert_eq!(revokes(ends + grant::ENDED_KEEP_MS + 60_000), 0);
    }

    #[tokio::test]
    async fn removal_from_the_project_voids_for_good() {
        let w = world();
        verify(&w.d, "bob");
        let (key, _) = session(&w.d, "s1", "acme/api");
        let id = give(&w.d, "bob", Right::WatchFull, None, Some("api"));
        assert_eq!(may(&w.d, &w.xps, "bob", Right::WatchFull, &key), Some(id));
        w.d.project_change("api", &Change { remove: vec!["bob".into()], ..Default::default() }).unwrap();
        assert_eq!(may(&w.d, &w.xps, "bob", Right::WatchFull, &key), None);
        assert_eq!(w.d.grants_list(true).unwrap()[0].state, GrantState::Void);
        // Added back: the grant stays void.
        w.d.project_change("api", &Change { add: vec!["bob".into()], ..Default::default() }).unwrap();
        w.d.grants_rescope();
        assert_eq!(may(&w.d, &w.xps, "bob", Right::WatchFull, &key), None);
        assert_eq!(w.d.grants_list(true).unwrap()[0].state, GrantState::Void);
        // A copy of it that comes again is not kept.
        let (signed, ..) = rows(&w.d).remove(0);
        w.d.take_grant(w.desk.public(), signed, None);
        assert_eq!(w.d.grants_list(true).unwrap().len(), 1);
        assert_eq!(w.d.grants_list(true).unwrap()[0].state, GrantState::Void);
        // An archived project voids its grants as well.
        let id = give(&w.d, "bob", Right::WatchFull, None, Some("api"));
        assert!(may(&w.d, &w.xps, "bob", Right::WatchFull, &key).is_some());
        w.d.project_change("api", &Change { archive: true, ..Default::default() }).unwrap();
        let listed = w.d.grants_list(true).unwrap();
        assert_eq!(listed.iter().find(|g| g.id == id).unwrap().state, GrantState::Void);
    }

    #[tokio::test]
    async fn removal_from_the_team_voids() {
        let w = world();
        verify(&w.d, "bob");
        let (key, _) = session(&w.d, "s1", "acme/api");
        give(&w.d, "bob", Right::WatchFull, None, Some("api"));
        w.d.remove("bob").unwrap();
        assert_eq!(w.d.grants_list(true).unwrap()[0].state, GrantState::Void);
        assert_eq!(may(&w.d, &w.xps, "bob", Right::WatchFull, &key), None);
        // A grant signed on alex's desk voids when the desk is removed.
        let w = world();
        verify(&w.d, "bob");
        let team = w.d.team_state().unwrap();
        let domain = grant::domain(&team);
        let plan = w.d.validate_issue("bob", Right::WatchFull, None, Some("api"), 60).unwrap();
        let now = util::now_ms();
        let body = Grant {
            v: 1,
            id: ulid::Ulid::generate().to_string(),
            grantor: "alex".into(),
            grantee: "bob".into(),
            to: plan.to.clone(),
            right: Right::WatchFull,
            project: plan.project.id.clone(),
            session: None,
            issued_at: now,
            expires_at: now + 3_600_000,
        };
        w.d.take_grant(w.desk.public(), Signed::new(body, &w.desk, &domain, grant::KIND), None);
        assert_eq!(w.d.grants_list(false).unwrap().len(), 1);
        w.d.remove("alex/desk").unwrap();
        assert_eq!(w.d.grants_list(true).unwrap()[0].state, GrantState::Void);
        // Leaving the team drops them all.
        w.d.grants_forget_team(&w.d.inner.lock().unwrap());
        assert!(rows(&w.d).is_empty());
    }

    #[tokio::test]
    async fn approve_and_drive_issue_list_revoke_and_check_like_watch_full() {
        let w = world();
        verify(&w.d, "bob");
        let (key, label) = session(&w.d, "s1", "acme/api");
        for right in [Right::Approve, Right::Drive] {
            let status = issue(&w.d, "bob", right, Some(&label), None, 30).await.unwrap();
            assert_eq!(status.state, ConfirmState::Confirmed, "{status:?}");
            assert!(status.message.starts_with(&format!(
                "Gave bob {} over your session {label} on {} (project api) until ",
                right.as_str(),
                w.d.machine
            )));
        }
        let listed = w.d.grants_list(false).unwrap();
        let rights: Vec<&str> = listed.iter().map(|g| g.right.as_str()).collect();
        assert_eq!(rights, ["approve", "drive"]);
        assert!(listed.iter().all(|g| g.mine && g.grantee == "bob" && g.project == "api"));
        assert!(may(&w.d, &w.xps, "bob", Right::Approve, &key).is_some());
        assert!(may(&w.d, &w.xps, "bob", Right::Drive, &key).is_some());
        assert!(may(&w.d, &w.xps, "bob", Right::WatchFull, &key).is_none());
        // Not to carol, or from her machine.
        assert!(may(&w.d, &w.air, "carol", Right::Approve, &key).is_none());
        assert!(may(&w.d, &w.air, "bob", Right::Approve, &key).is_none());
        let said = w.d.grant_revoke(None, Some("bob".into()), Some(Right::Approve), false).unwrap();
        assert!(said.starts_with("Revoked grant ") && said.contains("(bob, approve)"), "{said}");
        assert!(may(&w.d, &w.xps, "bob", Right::Approve, &key).is_none());
        assert!(may(&w.d, &w.xps, "bob", Right::Drive, &key).is_some());
        let said = w.d.grant_revoke(None, None, None, true).unwrap();
        assert!(said.contains("(bob, drive)"), "{said}");
        assert!(may(&w.d, &w.xps, "bob", Right::Drive, &key).is_none());
        assert!(w.d.grants_list(false).unwrap().is_empty());
    }

    #[tokio::test]
    async fn grants_and_revokes_from_teammates_machines() {
        let w = world();
        verify(&w.d, "bob");
        let (key, _) = session(&w.d, "s1", "acme/api");
        let team = w.d.team_state().unwrap();
        let domain = grant::domain(&team);
        let plan = w.d.validate_issue("bob", Right::WatchFull, None, Some("api"), 60).unwrap();
        let now = util::now_ms();
        let body = Grant {
            v: 1,
            id: ulid::Ulid::generate().to_string(),
            grantor: "alex".into(),
            grantee: "bob".into(),
            to: plan.to.clone(),
            right: Right::WatchFull,
            project: plan.project.id.clone(),
            session: None,
            issued_at: now,
            expires_at: now + 3_600_000,
        };
        let signed = Signed::new(body.clone(), &w.desk, &domain, grant::KIND);
        // Sent on by bob's machine: refused; from alex's desk: kept, and enforced here.
        w.d.take_grant(w.xps.public(), signed.clone(), None);
        assert!(rows(&w.d).is_empty());
        w.d.take_grant(w.desk.public(), signed.clone(), None);
        assert_eq!(may(&w.d, &w.xps, "bob", Right::WatchFull, &key), Some(body.id.clone()));
        // This machine passes on to bob's machine what bob should hold, once its link says it takes grants.
        let sync = w.d.grant_sync_for(&w.xps.public());
        assert!(matches!(sync.as_slice(), [Wire::Grant { grant, .. }] if grant.body.id == body.id), "{sync:?}");
        assert!(w.d.grant_sync_for(&w.air.public()).is_empty());
        // carol's revoke counts for nothing; bob's does.
        let revoke = |person: &str, k: &SecretKey| {
            let r = GrantRevoke { v: 1, grant: body.id.clone(), person: person.into(), at: now };
            Signed::new(r, k, &domain, grant::REVOKE_KIND)
        };
        w.d.take_revoke(w.air.public(), revoke("carol", &w.air));
        assert!(may(&w.d, &w.xps, "bob", Right::WatchFull, &key).is_some());
        w.d.take_revoke(w.xps.public(), revoke("bob", &w.xps));
        assert_eq!(may(&w.d, &w.xps, "bob", Right::WatchFull, &key), None);
        let sync = w.d.grant_sync_for(&w.desk.public());
        assert!(matches!(sync.as_slice(), [Wire::GrantRevoke { revoke }] if revoke.body.grant == body.id), "{sync:?}");
        // A revoke that comes first: the grant is not kept when it comes.
        let other = Grant { id: ulid::Ulid::generate().to_string(), ..body.clone() };
        let r = GrantRevoke { v: 1, grant: other.id.clone(), person: "alex".into(), at: now };
        w.d.take_revoke(w.desk.public(), Signed::new(r, &w.desk, &domain, grant::REVOKE_KIND));
        w.d.take_grant(w.desk.public(), Signed::new(other, &w.desk, &domain, grant::KIND), None);
        assert_eq!(rows(&w.d).len(), 1);
    }
}
