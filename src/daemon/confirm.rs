//! Confirming in person: the one way this daemon learns that the person at this computer agrees to something that
//! raises trust (a teammate's keys marked verified). The daemon shows a window of its own on this computer's screen and
//! the requesting terminal shows a short code; the person types the code into the window and presses Confirm. No
//! request on the local socket and no CLI call can answer the window: a request only starts it, and waits for what came
//! of it. DESIGN.md ("Confirming in person") says what a program running as the same user can still do on each system.

use super::{Daemon, log};
use crate::{
    CLI,
    approval::{Decision, MAX_OPENS},
    proto::{ConfirmStarted, ConfirmState, ConfirmStatus},
};
use anyhow::{Result, anyhow, bail};
#[cfg(debug_assertions)]
use std::path::PathBuf;
use std::{
    collections::{HashMap, VecDeque},
    process::{Command, Stdio},
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::sync::oneshot;
use ulid::Ulid;

/// How long a window stays up.
pub(super) const CONFIRM_SECS: u64 = 120;
/// Windows started per 10 minutes, at most: a looping program can't keep putting them up. A window the person
/// confirmed with its code, or cancelled, does not count (see `begin_confirm`).
const MAX_PER_10_MIN: usize = 3;
const TEN_MIN: Duration = Duration::from_secs(600);
/// How long an outcome is kept for `confirm_wait`.
const KEEP_DONE: Duration = Duration::from_secs(600);
/// 31^4 = 923,521 codes, about 19.8 bits. A window takes one answer and closes.
const CODE_LEN: usize = 4;
/// No I, L, O, 0 or 1, which read alike.
const CODE_ALPHABET: &[u8; 31] = b"ABCDEFGHJKMNPQRSTUVWXYZ23456789";
/// Why a window the person cancelled recorded nothing.
const CANCELLED: &str = "Cancelled in confirmation dialog";
/// The window's title. `ask_user`'s pop-ups are titled "<who> asks"; this one never ends so.
pub(super) const TITLE: &str = "Huddle: confirm on this machine";
/// An approval window's title.
pub(super) const APPROVAL_TITLE: &str = "Huddle: approve on this machine";
/// Why an approval window the person closed answered nothing.
const CLOSE_PRESSED: &str = "Closed without answering";

/// What came of asking the person at this computer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Confirmation {
    Confirmed,
    Refused(String),
    Unavailable(String),
}

/// `command` of a window asked for on Huddle's page: the code shows there, not in a terminal.
pub(super) const ON_THE_PAGE: &str = "Huddle's page";

tokio::task_local! {
    /// Set while a Huddle page's request is answered (`web`): a window it opens shows its code on that page, whatever
    /// command would ask for the same from a terminal, so the window never sends the person to a terminal.
    pub(super) static FROM_PAGE: ();
}

/// What the person did if they asked for this window themselves. Most of what has a command is also on the page.
fn asked_by(command: &str) -> String {
    if command == ON_THE_PAGE {
        format!("ask for this on {ON_THE_PAGE}")
    } else {
        format!("run `{command}` or ask for this on {ON_THE_PAGE}")
    }
}

/// Where the code to type stands: the page that asked shows it, a command shows it in its terminal.
fn code_from(command: &str) -> &'static str {
    if command == ON_THE_PAGE { "the code Huddle's page shows" } else { "the code your terminal shows" }
}

/// What the window says.
#[derive(Debug, Clone)]
pub(super) struct ConfirmText {
    /// One line, e.g. "Mark bob's machine keys as verified".
    pub action: String,
    /// The details, plain text.
    pub body: String,
    /// The command the person ran, e.g. "huddle verify bob".
    pub command: String,
}

/// The confirmation windows started on this machine.
#[derive(Default)]
pub(super) struct Confirms {
    pending: HashMap<String, Pending>,
    /// When each window of the last 10 minutes started.
    started: VecDeque<Instant>,
    /// A window is up now.
    open: bool,
    /// How many approval windows each request has had (see `begin_approval`).
    opens: HashMap<String, u8>,
    /// The approval window up for a request: telling it the request was settled closes it.
    closers: HashMap<String, oneshot::Sender<String>>,
}

struct Pending {
    done: Option<(ConfirmState, String)>,
    /// The code was typed, and what it asked for is being done.
    answered: bool,
    /// When it started, then when it ended.
    at: Instant,
    /// When it started: its entry in `Confirms::started`.
    started: Instant,
}

/// What the window program said.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum DialogOutput {
    Answered {
        confirm: bool,
        typed: String,
    },
    /// Closed, or not answered in time.
    Closed,
    Failed(String),
    /// An approval window's answer: Allow (`allow`) or Refuse, with the code and the note typed.
    Chose {
        allow: bool,
        typed: String,
        note: String,
    },
}

/// What an approval window says.
#[derive(Debug, Clone)]
pub(super) struct ApprovalText {
    /// One line: who asks to approve what.
    pub head: String,
    /// The details and the tool call's input, as shown.
    pub body: String,
    /// The request hash's first 16 hex digits, in groups of 4.
    pub hash_short: String,
    /// The command the person ran.
    pub command: String,
}

/// What came of an approval window.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum ApprovalOutcome {
    Allowed {
        note: String,
    },
    Refused {
        note: String,
    },
    /// Nothing was answered, and why.
    Closed(String),
    Unavailable(String),
}

/// What runs once the person answered in an approval window: it checks again what it depends on, signs the answer and
/// sends it.
pub(super) type ApprovalThen = Box<dyn FnOnce(&Arc<Daemon>, Decision, String) -> Result<String> + Send>;

#[cfg(test)]
pub(super) type FakeDialog = Arc<dyn Fn(&ConfirmText) -> DialogOutput + Send + Sync>;

/// What runs once the person confirmed: it checks again what it depends on, and does the work.
pub(super) type Then = Box<dyn FnOnce(&Arc<Daemon>) -> Result<String> + Send>;

/// The same, for work that waits (on the network, say).
pub(super) type ThenAsync =
    Box<dyn FnOnce(Arc<Daemon>) -> std::pin::Pin<Box<dyn std::future::Future<Output = Result<String>> + Send>> + Send>;

/// How a window program's exit code, output and error output read.
type Parser = fn(Option<i32>, &str, &str) -> DialogOutput;

impl Daemon {
    /// Shows the window and waits for the person. The only place a `Confirmed` is made.
    pub(super) async fn confirm_in_person(&self, text: &ConfirmText, code: &str) -> Confirmation {
        let out = self.show_dialog(text).await;
        let c = match out {
            DialogOutput::Answered { confirm: true, typed } if code_matches(&typed, code) => Confirmation::Confirmed,
            DialogOutput::Answered { confirm: true, .. } => {
                Confirmation::Refused("the code entered didn't match".into())
            }
            DialogOutput::Answered { confirm: false, .. } => Confirmation::Refused(CANCELLED.into()),
            DialogOutput::Closed => {
                Confirmation::Refused("the confirmation dialog was closed without an answer".into())
            }
            DialogOutput::Failed(e) => Confirmation::Unavailable(e),
            DialogOutput::Chose { .. } => {
                Confirmation::Refused("the confirmation dialog was closed without an answer".into())
            }
        };
        let said = match &c {
            Confirmation::Confirmed => "confirmed",
            Confirmation::Refused(_) => "refused",
            Confirmation::Unavailable(_) => "unavailable",
        };
        log(&format!("confirmation for {}: {said}", text.action));
        c
    }

    async fn show_dialog(&self, text: &ConfirmText) -> DialogOutput {
        #[cfg(test)]
        if let Some(fake) = self.fake_dialog.lock().unwrap().clone() {
            return fake(text);
        }
        match dialog_command(text) {
            Ok((cmd, parse)) => run_dialog(cmd, CONFIRM_SECS, parse).await,
            Err(reason) => DialogOutput::Failed(reason),
        }
    }

    /// Whether a window can be shown here.
    fn ready(&self) -> Result<(), String> {
        #[cfg(test)]
        {
            if let Some(r) = self.fake_ready.lock().unwrap().clone() {
                return r;
            }
            if self.fake_dialog.lock().unwrap().is_some() {
                return Ok(());
            }
        }
        dialog_ready()
    }

    /// Room for windows now, for the page: whether one is up, how many more may open in these 10 minutes, and when the
    /// next may (ms since the epoch) when none may now.
    pub(super) fn window_room(&self) -> (bool, usize, Option<i64>) {
        let c = self.confirms.lock().unwrap();
        let recent: Vec<&Instant> = c.started.iter().filter(|t| t.elapsed() < TEN_MIN).collect();
        let left = MAX_PER_10_MIN.saturating_sub(recent.len());
        let free_at = recent
            .first()
            .filter(|_| left == 0)
            .map(|t| crate::util::now_ms() + i64::try_from((TEN_MIN - t.elapsed()).as_millis()).unwrap_or(0));
        (c.open, left, free_at)
    }

    /// Puts up a window asking the person to confirm `text`, and returns the code for the requesting terminal to show.
    /// Once the person confirms with that code, `then` runs: it checks again what it depends on, and does the work.
    pub(super) fn begin_confirm(self: &Arc<Self>, text: ConfirmText, then: Then) -> Result<ConfirmStarted> {
        self.begin_confirm_async(text, Box::new(move |d| Box::pin(async move { then(&d) })))
    }

    /// `begin_confirm` for something that counts only on this computer (a live session started, what is held passed on,
    /// a setting): asked on the page of a computer without a screen, its person's passkey answers in the window's place
    /// (`passkeys::passkey_instead`). Never for what says that this computer has a screen, nor for what teammates'
    /// computers check: those have records of their own.
    pub(super) fn begin_confirm_here(self: &Arc<Self>, text: ConfirmText, then: Then) -> Result<ConfirmStarted> {
        self.begin_confirm_here_async(text, Box::new(move |d| Box::pin(async move { then(&d) })))
    }

    /// `begin_confirm_here`, for work that waits.
    pub(super) fn begin_confirm_here_async(
        self: &Arc<Self>,
        text: ConfirmText,
        then: ThenAsync,
    ) -> Result<ConfirmStarted> {
        if let Some(who) = self.passkey_instead() {
            return self.passkey_here(&who, &text, None, then);
        }
        self.begin_confirm_async(text, then)
    }

    /// `begin_confirm` for giving `plan`'s right and then doing `then`. From a computer without a screen the grant goes
    /// with the passkey's proof, which the computers of the teammate check.
    pub(super) fn begin_confirm_giving(
        self: &Arc<Self>,
        text: ConfirmText,
        plan: super::grants::Plan,
        right: crate::grant::Right,
        then: Then,
    ) -> Result<ConfirmStarted> {
        if let Some(who) = self.passkey_instead() {
            let give = Some((Box::new(plan), right));
            return self.passkey_here(&who, &text, give, Box::new(move |d| Box::pin(async move { then(&d) })));
        }
        self.begin_confirm(
            text,
            Box::new(move |d| {
                d.give_grant(&plan, right).map_err(|e| anyhow!("Nothing was given: {e:#}"))?;
                then(d)
            }),
        )
    }

    /// A confirmation answered elsewhere than in a window (the passkey's page), for whoever waits on its ticket.
    pub(super) fn confirm_elsewhere(&self, ticket: &str, done: Option<(ConfirmState, String)>) {
        let now = Instant::now();
        self.confirms
            .lock()
            .unwrap()
            .pending
            .insert(ticket.into(), Pending { done, answered: false, at: now, started: now });
        self.confirm_moved();
    }

    /// Tells whoever waits on a window that one was answered, closed, or done with what it asked.
    fn confirm_moved(&self) {
        self.confirm_moves.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        self.confirm_done.notify_waiters();
    }

    /// Whether the request this runs in came from Huddle's page.
    pub(super) fn from_page() -> bool {
        FROM_PAGE.try_with(|_| ()).is_ok()
    }

    /// Whether a window can open here now.
    pub(super) fn window_ready(&self) -> bool {
        self.ready().is_ok()
    }

    /// `begin_confirm`, for work that waits.
    pub(super) fn begin_confirm_async(self: &Arc<Self>, text: ConfirmText, then: ThenAsync) -> Result<ConfirmStarted> {
        let mut text = text;
        if FROM_PAGE.try_with(|_| ()).is_ok() {
            text.command = ON_THE_PAGE.into();
        }
        let (ticket, code) = {
            let mut c = self.confirms.lock().unwrap();
            c.pending.retain(|_, p| p.done.is_none() || p.at.elapsed() < KEEP_DONE);
            while c.started.front().is_some_and(|t| t.elapsed() >= TEN_MIN) {
                c.started.pop_front();
            }
            if c.open {
                bail!("Another confirmation dialog is already open on this machine — answer or close it first.");
            }
            if c.started.len() >= MAX_PER_10_MIN {
                // When the oldest of them is 10 minutes old, another may open: said in whole minutes, rounded up.
                let left = c.started.front().map_or(TEN_MIN, |t| TEN_MIN.saturating_sub(t.elapsed()));
                let mins = left.as_secs().div_ceil(60).max(1);
                bail!(
                    "Three confirmation dialogs were opened in the last 10 minutes — try again in {mins} \
                     minute{}.",
                    if mins == 1 { "" } else { "s" }
                );
            }
            if let super::elsewhere::Way::None(reason) = super::elsewhere::way(self.ready()) {
                if super::elsewhere::no_screen(&reason) {
                    let raise = super::elsewhere::Raise::Confirm { command: &text.command };
                    bail!(super::elsewhere::refusal(&self.machine, &reason, raise));
                }
                bail!(
                    "Nothing was recorded: {} couldn't open a confirmation dialog ({reason}). Try again while at this \
                     machine's screen.",
                    self.machine
                );
            }
            let (ticket, code, now) = (Ulid::generate().to_string(), new_code(), Instant::now());
            c.open = true;
            c.started.push_back(now);
            c.pending.insert(ticket.clone(), Pending { done: None, answered: false, at: now, started: now });
            (ticket, code)
        };
        let (this, t, k) = (self.clone(), ticket.clone(), code.clone());
        tokio::spawn(async move {
            let said = this.confirm_in_person(&text, &k).await;
            // A window the person cancelled does not count toward the limit: a program that keeps opening windows can
            // then not lock the person out for 10 minutes once they cancel its windows. Nor does one the person
            // confirmed with its code: that is the person acting, not a program putting windows up, and a first
            // session (verify, grant, go live, let drive) needs four in a few minutes.
            let uncounted = matches!(&said, Confirmation::Confirmed)
                || matches!(&said, Confirmation::Refused(why) if why == CANCELLED);
            if matches!(&said, Confirmation::Confirmed) {
                this.passkey_window_answered();
                // Said at once: what was asked for can take seconds (each agent's own program is run to connect it).
                if let Some(p) = this.confirms.lock().unwrap().pending.get_mut(&t) {
                    p.answered = true;
                }
                this.confirm_moved();
            }
            let done = match said {
                Confirmation::Confirmed => match then(this.clone()).await {
                    Ok(said) => (ConfirmState::Confirmed, said),
                    Err(e) => (ConfirmState::Refused, format!("{e:#}")),
                },
                Confirmation::Refused(why) => (ConfirmState::Refused, format!("Nothing was recorded: {why}.")),
                Confirmation::Unavailable(why) => (
                    ConfirmState::Unavailable,
                    format!(
                        "Nothing was recorded: {} couldn't open a confirmation dialog here ({why}). Run `{}` again \
                         while at this machine's screen.",
                        this.machine, text.command
                    ),
                ),
            };
            {
                let mut c = this.confirms.lock().unwrap();
                c.open = false;
                if let Some(p) = c.pending.get_mut(&t) {
                    let started = p.started;
                    *p = Pending { done: Some(done), answered: true, at: Instant::now(), started };
                    if uncounted && let Some(i) = c.started.iter().position(|s| *s == started) {
                        c.started.remove(i);
                    }
                }
            }
            this.confirm_moved();
        });
        Ok(ConfirmStarted { ticket, code, secs: CONFIRM_SECS, note: None, passkey: None })
    }

    /// The window `ticket` is still up, waiting for its person.
    pub(super) fn confirm_pending(&self, ticket: &str) -> bool {
        self.confirms.lock().unwrap().pending.get(ticket).is_some_and(|p| p.done.is_none())
    }

    /// What came of the window `ticket`, waiting up to `wait_secs` for it. Waiting never confirms anything.
    pub(super) async fn confirm_wait(&self, ticket: &str, wait_secs: u64) -> Result<ConfirmStatus> {
        let deadline = tokio::time::Instant::now() + Duration::from_secs(wait_secs.min(CONFIRM_SECS + 30));
        loop {
            let woke = self.confirm_done.notified();
            tokio::pin!(woke);
            woke.as_mut().enable();
            {
                let c = self.confirms.lock().unwrap();
                let p = c.pending.get(ticket).ok_or_else(|| anyhow!("no confirmation {ticket} on this machine"))?;
                if let Some((state, message)) = &p.done {
                    return Ok(ConfirmStatus { state: *state, message: message.clone(), answered: true });
                }
                if wait_secs == 0 {
                    let message = "the window is still up".into();
                    return Ok(ConfirmStatus { state: ConfirmState::Pending, message, answered: p.answered });
                }
            }
            if tokio::time::Instant::now() >= deadline {
                return Ok(ConfirmStatus {
                    state: ConfirmState::Pending,
                    message: "the window is still up".into(),
                    answered: false,
                });
            }
            let _ = tokio::time::timeout_at(deadline, woke).await;
        }
    }
}

impl Daemon {
    /// Shows an approval window and waits for the person. The only place an `Allowed` is made: only with the code the
    /// terminal shows. Refusing needs no code, as it only lowers what happens.
    pub(super) async fn approve_in_person(&self, t: &ApprovalText, code: &str, secs: u64) -> ApprovalOutcome {
        let o = match self.show_approval_dialog(t, secs).await {
            DialogOutput::Chose { allow: true, typed, note } if code_matches(&typed, code) => {
                ApprovalOutcome::Allowed { note }
            }
            DialogOutput::Chose { allow: true, .. } => {
                ApprovalOutcome::Closed("the code typed in the window was not the one Huddle showed".into())
            }
            DialogOutput::Chose { allow: false, note, .. } => ApprovalOutcome::Refused { note },
            DialogOutput::Answered { .. } => ApprovalOutcome::Closed(CLOSE_PRESSED.into()),
            DialogOutput::Closed => ApprovalOutcome::Closed("the approval dialog was closed without an answer".into()),
            DialogOutput::Failed(e) => ApprovalOutcome::Unavailable(e),
        };
        let said = match &o {
            ApprovalOutcome::Allowed { .. } => "allowed",
            ApprovalOutcome::Refused { .. } => "refused",
            ApprovalOutcome::Closed(_) => "closed",
            ApprovalOutcome::Unavailable(_) => "unavailable",
        };
        log(&format!("approval window: {said}"));
        o
    }

    async fn show_approval_dialog(&self, t: &ApprovalText, secs: u64) -> DialogOutput {
        #[cfg(test)]
        if let Some(fake) = self.fake_dialog.lock().unwrap().clone() {
            return fake(&ConfirmText { action: t.head.clone(), body: t.body.clone(), command: t.command.clone() });
        }
        #[cfg(debug_assertions)]
        if let Some(bin) = test_dialog() {
            let mut cmd = crate::util::no_window(Command::new(bin));
            helper_env(&mut cmd);
            cmd.env("HUDDLE_HOME", crate::paths::home())
                .env("HUDDLE_CONFIRM_KIND", "approval")
                .env("HUDDLE_CONFIRM_TITLE", APPROVAL_TITLE)
                .env("HUDDLE_CONFIRM_TEXT", render_approval_window(t))
                .env("HUDDLE_CONFIRM_SECS", secs.to_string());
            return run_dialog(cmd, secs, approval_panel_exit).await;
        }
        os_approval(t, secs).await
    }

    /// Puts up an approval window for the inbound request `request`, and returns the code for the requesting terminal
    /// to show. It shares the one-window-at-a-time rule with confirmation windows, but not their limit of three per 10
    /// minutes: in its place, a request gets at most `MAX_OPENS` windows, and the caller opens one only for a request
    /// still waiting. Once the person answers, `then` runs with the decision and note.
    pub(super) fn begin_approval(
        self: &Arc<Self>,
        request: String,
        t: ApprovalText,
        secs: u64,
        then: ApprovalThen,
    ) -> Result<ConfirmStarted> {
        let (ticket, code, settled) = {
            let mut c = self.confirms.lock().unwrap();
            c.pending.retain(|_, p| p.done.is_none() || p.at.elapsed() < KEEP_DONE);
            if c.open {
                bail!("Another confirmation dialog is already open on this machine — answer or close it first.");
            }
            if c.opens.get(&request).copied().unwrap_or(0) >= MAX_OPENS {
                bail!(
                    "Nothing was answered: this request had its {MAX_OPENS} windows already. To refuse it, run `{CLI} \
                     approvals refuse {request}`."
                );
            }
            if let super::elsewhere::Way::None(reason) = super::elsewhere::way(self.ready()) {
                if super::elsewhere::no_screen(&reason) {
                    let raise = super::elsewhere::Raise::Approval { request: &request };
                    bail!(super::elsewhere::refusal(&self.machine, &reason, raise));
                }
                bail!(
                    "Nothing was answered: {} could not show an approval window here ({reason}). To refuse, run `{CLI} \
                     approvals refuse {request}`.",
                    self.machine
                );
            }
            let (ticket, code, now) = (Ulid::generate().to_string(), new_code(), Instant::now());
            let (tx, rx) = oneshot::channel();
            c.open = true;
            *c.opens.entry(request.clone()).or_default() += 1;
            c.closers.insert(request.clone(), tx);
            c.pending.insert(ticket.clone(), Pending { done: None, answered: false, at: now, started: now });
            (ticket, code, rx)
        };
        let (this, tk, k) = (self.clone(), ticket.clone(), code.clone());
        tokio::spawn(async move {
            // Settled first: a request settled while its window is up is not answered from that window.
            let outcome = tokio::select! {
                biased;
                Ok(why) = settled => ApprovalOutcome::Closed(format!("the request was settled: {why}")),
                o = this.approve_in_person(&t, &k, secs) => o,
            };
            let sent = |r: Result<String>| match r {
                Ok(said) => (ConfirmState::Confirmed, said),
                Err(e) => (ConfirmState::Refused, format!("Nothing was answered: {e:#}.")),
            };
            let done = match outcome {
                ApprovalOutcome::Allowed { note } => {
                    this.passkey_window_answered();
                    sent(then(&this, Decision::Allow, note))
                }
                ApprovalOutcome::Refused { note } => sent(then(&this, Decision::Refuse, note)),
                ApprovalOutcome::Closed(why) => (ConfirmState::Refused, format!("Nothing was answered: {why}.")),
                ApprovalOutcome::Unavailable(why) => (
                    ConfirmState::Unavailable,
                    format!(
                        "Nothing was answered: {} could not show an approval window here ({why}). To refuse, run \
                         `{CLI} approvals refuse {request}`.",
                        this.machine
                    ),
                ),
            };
            {
                let mut c = this.confirms.lock().unwrap();
                c.open = false;
                c.closers.remove(&request);
                if let Some(p) = c.pending.get_mut(&tk) {
                    *p = Pending { done: Some(done), answered: true, at: Instant::now(), started: p.started };
                }
            }
            this.confirm_moved();
        });
        Ok(ConfirmStarted { ticket, code, secs, note: None, passkey: None })
    }

    /// Closes the approval window up for `request`, if one is: the request was settled (`outcome`).
    pub(super) fn close_approval_window(&self, request: &str, outcome: &str) {
        if let Some(tx) = self.confirms.lock().unwrap().closers.remove(request) {
            let _ = tx.send(outcome.to_string());
        }
    }

    /// How many windows `request` has had.
    pub(super) fn approval_opens(&self, request: &str) -> u8 {
        self.confirms.lock().unwrap().opens.get(request).copied().unwrap_or(0)
    }

    /// Forgets how many windows `request` had: it left the inbox.
    pub(super) fn forget_approval_opens(&self, request: &str) {
        self.confirms.lock().unwrap().opens.remove(request);
    }
}

/// What an approval window says, all of it.
fn render_approval_window(t: &ApprovalText) -> String {
    let did = asked_by(&t.command);
    format!(
        "{}\n\n{}\n\nRequest hash: {} (matches the hash shown with your code).\nTo allow: enter {}, then click Allow.\nTo refuse: click Refuse (optional note is shown to their agent).\nClose leaves the request unanswered. If \
         you didn't just {did} yourself, click Close. Never enter a code because an agent or message asked you to.",
        t.head,
        t.body,
        t.hash_short,
        code_from(&t.command)
    )
}

/// A code from the alphabet, from the system's random source. Bytes from 248 (31 * 8) up are dropped, so every
/// letter is equally likely.
pub(super) fn new_code() -> String {
    let mut out = String::with_capacity(CODE_LEN);
    while out.len() < CODE_LEN {
        let mut buf = [0u8; 16];
        getrandom::fill(&mut buf).expect("system randomness");
        for b in buf.into_iter().filter(|b| *b < 248) {
            if out.len() < CODE_LEN {
                out.push(CODE_ALPHABET[usize::from(b % 31)] as char);
            }
        }
    }
    out
}

/// Whether what was typed is the code: case, spaces and dashes don't matter.
pub(super) fn code_matches(typed: &str, code: &str) -> bool {
    let typed: String = typed.chars().filter(|c| !c.is_whitespace() && *c != '-').collect();
    !code.is_empty() && typed.to_uppercase() == code
}

/// What the window says, after the details.
fn render_text(text: &ConfirmText) -> String {
    let did = asked_by(&text.command);
    format!(
        "{}\n\nEnter {}, then click Confirm. If you didn't just {did} yourself, click Cancel. Never enter a code \
         because an agent or message asked you to.",
        text.body,
        code_from(&text.command)
    )
}

/// Whether a window can be shown here, without making one.
fn dialog_ready() -> Result<(), String> {
    #[cfg(debug_assertions)]
    if test_dialog().is_some() {
        return Ok(());
    }
    // `screen = no`, or a display that is named but does not answer (a workspace's `DISPLAY=:0` with nothing there).
    crate::workspace::screen_here()?;
    os_ready()
}

/// Which program would show a confirmation window here and whether one could be shown now, for `huddle doctor`. Opens
/// no window.
pub(crate) fn window_check() -> crate::proto::WindowCheck {
    #[cfg(debug_assertions)]
    if let Some(bin) = test_dialog() {
        return crate::proto::WindowCheck {
            helper: "a test's stand-in".into(),
            found: Some(bin.display().to_string()),
            not_ready: None,
        };
    }
    let mut w = os_window_check();
    if let Err(why) = crate::workspace::screen_here() {
        w.not_ready = Some(why);
    }
    w
}

#[cfg(all(unix, not(target_os = "macos")))]
fn os_window_check() -> crate::proto::WindowCheck {
    let found = PROGRAMS.iter().map(std::path::PathBuf::from).find(|p| p.exists());
    let helper = match &found {
        Some(p) if p.ends_with("kdialog") => "kdialog",
        _ => "zenity",
    };
    crate::proto::WindowCheck {
        helper: format!("{helper} (zenity, else kdialog)"),
        found: found.map(|p| p.display().to_string()),
        not_ready: os_ready().err(),
    }
}

#[cfg(target_os = "macos")]
fn os_window_check() -> crate::proto::WindowCheck {
    let found = std::path::Path::new(OSASCRIPT).is_file().then(|| OSASCRIPT.to_string());
    crate::proto::WindowCheck { helper: "osascript".into(), found, not_ready: os_ready().err() }
}

#[cfg(windows)]
fn os_window_check() -> crate::proto::WindowCheck {
    let found = std::path::Path::new(POWERSHELL).is_file().then(|| POWERSHELL.to_string());
    crate::proto::WindowCheck { helper: "PowerShell".into(), found, not_ready: os_ready().err() }
}

/// The window program to run for `text`, and how to read what it says.
fn dialog_command(text: &ConfirmText) -> Result<(Command, Parser), String> {
    #[cfg(debug_assertions)]
    if let Some(bin) = test_dialog() {
        let mut cmd = crate::util::no_window(Command::new(bin));
        helper_env(&mut cmd);
        cmd.env("HUDDLE_HOME", crate::paths::home())
            .env("HUDDLE_CONFIRM_TITLE", TITLE)
            .env("HUDDLE_CONFIRM_TEXT", render_text(text));
        return Ok((cmd, panel_exit));
    }
    os_command(text)
}

/// Debug builds only: a program that stands in for the window (and for the person), for end-to-end tests. Release builds
/// have no such path, and nothing else reads this variable, so its name is not in a release binary (CI checks).
#[cfg(debug_assertions)]
fn test_dialog() -> Option<PathBuf> {
    crate::paths::env_var_os("CONFIRM_BIN").map(PathBuf::from)
}

/// Runs the window program until it ends, or until `secs` (and a margin) have passed: then it is killed, and the
/// window counts as closed.
///
/// On Unix its output and error output are each one end of a socket pair, not a pipe. Any program running as the same
/// user can open another process's pipe for writing through `/proc/<pid>/fd` on Linux (Yama limits only attaching), and
/// so could put the code in the answer before the window writes it; a socket can't be opened that way, and an unnamed
/// pair can't be connected to.
async fn run_dialog(cmd: Command, secs: u64, parse: Parser) -> DialogOutput {
    run_dialog_input(cmd, secs, parse, None).await
}

/// `run_dialog`, with `input` on the program's standard input. On Unix that is one end of a socket pair too, for the
/// same reason as its output.
async fn run_dialog_input(cmd: Command, secs: u64, parse: Parser, input: Option<String>) -> DialogOutput {
    let mut cmd = crate::util::no_window(tokio::process::Command::from(cmd));
    cmd.kill_on_drop(true);
    #[cfg(unix)]
    let stdin = match input {
        None => {
            cmd.stdin(Stdio::null());
            None
        }
        Some(text) => {
            let pair = || -> std::io::Result<_> {
                let (ours, theirs) = std::os::unix::net::UnixStream::pair()?;
                ours.set_nonblocking(true)?;
                Ok((tokio::net::UnixStream::from_std(ours)?, std::os::fd::OwnedFd::from(theirs)))
            };
            match pair() {
                Ok((ours, theirs)) => {
                    cmd.stdin(Stdio::from(theirs));
                    Some((ours, text))
                }
                Err(e) => return DialogOutput::Failed(format!("no channel to the window program: {e}")),
            }
        }
    };
    #[cfg(not(unix))]
    let stdin = {
        cmd.stdin(if input.is_some() { Stdio::piped() } else { Stdio::null() });
        input
    };
    #[cfg(unix)]
    let (out, err) = {
        let pair = || -> std::io::Result<_> {
            let (ours, theirs) = std::os::unix::net::UnixStream::pair()?;
            ours.set_nonblocking(true)?;
            Ok((tokio::net::UnixStream::from_std(ours)?, std::os::fd::OwnedFd::from(theirs)))
        };
        let ((out, out_theirs), (err, err_theirs)) = match (pair(), pair()) {
            (Ok(o), Ok(e)) => (o, e),
            (Err(e), _) | (_, Err(e)) => return DialogOutput::Failed(format!("no channel to the window program: {e}")),
        };
        cmd.stdout(Stdio::from(out_theirs)).stderr(Stdio::from(err_theirs));
        (out, err)
    };
    #[cfg(not(unix))]
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    let child = cmd.spawn();
    // The command holds this process's copies of the program's ends: drop them, so reading ends when the program does.
    drop(cmd);
    let mut child = match child {
        Ok(c) => c,
        Err(e) => return DialogOutput::Failed(format!("the window program did not start: {e}")),
    };
    #[cfg(not(unix))]
    let (out, err) = (child.stdout.take(), child.stderr.take());
    #[cfg(not(unix))]
    let stdin = child.stdin.take().zip(stdin);
    let run = async {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let (mut o, mut e) = (Vec::new(), Vec::new());
        // What the program is given to read. It may close its end early: that is no failure.
        let write_in = async {
            if let Some((mut to, text)) = stdin {
                let _ = to.write_all(text.as_bytes()).await;
                let _ = to.shutdown().await;
            }
        };
        let read_out = async {
            #[cfg(unix)]
            let mut out = out;
            #[cfg(not(unix))]
            let Some(mut out) = out else { return Ok(0) };
            out.read_to_end(&mut o).await
        };
        let read_err = async {
            #[cfg(unix)]
            let mut err = err;
            #[cfg(not(unix))]
            let Some(mut err) = err else { return Ok(0) };
            err.read_to_end(&mut e).await
        };
        let (status, read_out, read_err, ()) = tokio::join!(child.wait(), read_out, read_err, write_in);
        read_out?;
        read_err?;
        Ok::<_, std::io::Error>((status?, o, e))
    };
    match tokio::time::timeout(Duration::from_secs(secs + 10), run).await {
        Ok(Ok((status, o, e))) => parse(status.code(), &String::from_utf8_lossy(&o), &String::from_utf8_lossy(&e)),
        Ok(Err(e)) => DialogOutput::Failed(e.to_string()),
        // Dropping the child kills the program.
        Err(_) => DialogOutput::Closed,
    }
}

#[cfg(any(debug_assertions, test, target_os = "macos", windows))]
/// A panel's output (macOS, Windows, the test stand-in): `confirm` and the code typed on the next line, or `cancel`.
/// Anything else, nothing included, is no answer.
fn parse_panel(stdout: &str) -> DialogOutput {
    let mut lines = stdout.lines();
    match lines.next().map(str::trim) {
        Some("confirm") => {
            DialogOutput::Answered { confirm: true, typed: lines.next().unwrap_or_default().trim().to_string() }
        }
        Some("cancel") => DialogOutput::Answered { confirm: false, typed: String::new() },
        _ => DialogOutput::Closed,
    }
}

#[cfg(any(debug_assertions, test, target_os = "macos", windows))]
/// A panel program's exit: 0 with what it printed; killed, closed; else it failed.
fn panel_exit(code: Option<i32>, stdout: &str, stderr: &str) -> DialogOutput {
    match code {
        Some(0) => parse_panel(stdout),
        None => DialogOutput::Closed,
        Some(n) => DialogOutput::Failed(match crate::util::one_line(stderr, 300) {
            e if e.is_empty() => format!("the window program exited with {n}"),
            e => e,
        }),
    }
}

#[cfg(any(debug_assertions, test, target_os = "macos", windows))]
/// An approval panel's output (macOS, Windows, the test stand-in): `allow` or `refuse`, then the code typed and the
/// note on the next lines; or `cancel` (Close). Anything else, nothing included, is no answer.
fn parse_approval_panel(stdout: &str) -> DialogOutput {
    let mut lines = stdout.lines();
    let allow = match lines.next().map(str::trim) {
        Some("allow") => true,
        Some("refuse") => false,
        Some("cancel") => return DialogOutput::Answered { confirm: false, typed: String::new() },
        _ => return DialogOutput::Closed,
    };
    let typed = lines.next().unwrap_or_default().trim().to_string();
    let note = lines.collect::<Vec<_>>().join(" ").trim().to_string();
    DialogOutput::Chose { allow, typed, note }
}

#[cfg(any(debug_assertions, test, target_os = "macos", windows))]
/// An approval panel program's exit: as `panel_exit`, read by `parse_approval_panel`.
fn approval_panel_exit(code: Option<i32>, stdout: &str, stderr: &str) -> DialogOutput {
    match code {
        Some(0) => parse_approval_panel(stdout),
        _ => panel_exit(code, stdout, stderr),
    }
}

/// zenity's and kdialog's entry box: 0 is OK with the text typed, 1 is Cancel (or the window closed), 5 is zenity's
/// timeout. zenity also exits with 1 when it can't open a window: then it says why on its error output, so 1 with
/// something there is a window that may never have shown.
#[cfg(all(unix, not(target_os = "macos")))]
fn parse_entry(code: Option<i32>, stdout: &str, stderr: &str) -> DialogOutput {
    match code {
        Some(0) => {
            DialogOutput::Answered { confirm: true, typed: stdout.lines().next().unwrap_or_default().to_string() }
        }
        Some(1) => match crate::util::one_line(stderr, 300) {
            e if e.is_empty() => DialogOutput::Answered { confirm: false, typed: String::new() },
            e => DialogOutput::Failed(format!("Cancel was pressed, or the window could not open: {e}")),
        },
        Some(5) | None => DialogOutput::Closed,
        Some(n) => DialogOutput::Failed(format!("the window program exited with {n}")),
    }
}

/// zenity's text box, the first step of an approval window: 0 is Answer, 1 is Close (or a window that could not
/// open, with something on its error output), 5 its timeout.
#[cfg(all(unix, not(target_os = "macos")))]
fn parse_text_info(code: Option<i32>, stdout: &str, stderr: &str) -> DialogOutput {
    match parse_entry(code, stdout, stderr) {
        DialogOutput::Answered { confirm: true, .. } => DialogOutput::Answered { confirm: true, typed: String::new() },
        other => other,
    }
}

/// zenity's form, the second step of an approval window: the answer, the code and the note, joined by the unit
/// separator. No answer chosen is none.
#[cfg(all(unix, not(target_os = "macos")))]
fn parse_zenity_forms(code: Option<i32>, stdout: &str, stderr: &str) -> DialogOutput {
    match code {
        Some(0) => {
            let line = stdout.trim_end_matches(['\n', '\r']);
            let mut parts = line.split('\x1f');
            let answer = parts.next().unwrap_or_default().trim();
            let typed = parts.next().unwrap_or_default().trim().to_string();
            let note = parts.collect::<Vec<_>>().join(" ").trim().to_string();
            match answer {
                "Allow" => DialogOutput::Chose { allow: true, typed, note },
                "Refuse" => DialogOutput::Chose { allow: false, typed, note },
                _ => DialogOutput::Closed,
            }
        }
        _ => parse_entry(code, stdout, stderr),
    }
}

/// The window program's environment: on Unix only what it needs to reach the desktop, so a library or search path set
/// for the daemon (`LD_PRELOAD`, `LD_LIBRARY_PATH`, `DYLD_*`, `PATH`) never reaches it.
pub(crate) fn helper_env(cmd: &mut Command) {
    #[cfg(unix)]
    {
        const KEEP: [&str; 8] = [
            "DISPLAY",
            "WAYLAND_DISPLAY",
            "XDG_RUNTIME_DIR",
            "XAUTHORITY",
            "DBUS_SESSION_BUS_ADDRESS",
            "HOME",
            "LANG",
            "LC_ALL",
        ];
        cmd.env_clear();
        for name in KEEP {
            if let Some(v) = std::env::var_os(name) {
                cmd.env(name, v);
            }
        }
        cmd.env("PATH", "/usr/bin:/bin");
    }
    #[cfg(windows)]
    {
        // The system's own modules only, so a module path set for the daemon can't load code into the window.
        let root = std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into());
        let modules = std::path::Path::new(&root).join(r"system32\WindowsPowerShell\v1.0\Modules");
        cmd.env("PSModulePath", modules);
    }
}

#[cfg(target_os = "macos")]
pub(crate) const OSASCRIPT: &str = "/usr/bin/osascript";

#[cfg(target_os = "macos")]
fn os_ready() -> Result<(), String> {
    if std::path::Path::new(OSASCRIPT).is_file() { Ok(()) } else { Err(format!("{OSASCRIPT} is missing")) }
}

/// A titled panel that floats on top without taking the keyboard until clicked: the text, a box for the code, Cancel
/// (Escape) and Confirm (Return). It closes on its own after `secs`. Prints `confirm` and the code typed, or `cancel`;
/// nothing if it closed unanswered.
#[cfg(target_os = "macos")]
const CONFIRM_PANEL: &str = r#"ObjC.import("Cocoa")
function run([title, text, secs]) {
  const app = $.NSApplication.sharedApplication
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory)
  let answer = null
  ObjC.registerSubclass({ name: "ConfirmAnswer", methods: {
    "confirm:": { types: ["void", ["id"]], implementation: () => { answer = `confirm\n${field.stringValue.js}`; app.stop(null) } },
    "cancel:": { types: ["void", ["id"]], implementation: () => { answer = "cancel"; app.stop(null) } },
  } })
  const target = $.ConfirmAnswer.alloc.init
  const label = $.NSTextField.wrappingLabelWithString(text)
  const h = Math.max(label.cell.cellSizeForBounds($.NSMakeRect(0, 0, 440, 1e7)).height, 48)
  const panel = $.NSPanel.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(0, 0, 480, h + 96), 1 | 128, 2, false)
  panel.title = title
  panel.level = 8
  panel.becomesKeyOnlyIfNeeded = true
  panel.collectionBehavior = 1 | 256
  const put = (view, x, y, w, vh) => { view.frame = $.NSMakeRect(x, y, w, vh); panel.contentView.addSubview(view) }
  put(label, 20, 84, 440, h)
  const field = $.NSTextField.alloc.init
  field.placeholderString = "The code"
  field.target = target
  field.action = "confirm:"
  put(field, 20, 48, 440, 24)
  panel.initialFirstResponder = field
  const button = (name, x, action, key) => {
    const b = $.NSButton.buttonWithTitleTargetAction(name, target, action)
    b.keyEquivalent = key
    put(b, x, 10, 96, 30)
  }
  button("Cancel", 264, "cancel:", "\u001b")
  button("Confirm", 364, "confirm:", "\r")
  panel.center
  panel.orderFrontRegardless
  $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(Number(secs), app, "stop:", null, false)
  app.run
  return answer || ""
}"#;

/// The approval panel: the request in a scrolling, read-only text view, a box for the code, one for the note, and
/// Close (Escape), Refuse and Allow. No button is on Return. Prints `allow` or `refuse` with the code and the note, or
/// `cancel`; nothing if it closed unanswered. Unverified on a Mac: not run in this build's tests.
#[cfg(target_os = "macos")]
const APPROVAL_PANEL: &str = r#"ObjC.import("Cocoa")
function run([title, text, secs]) {
  const app = $.NSApplication.sharedApplication
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory)
  let answer = null
  let code = null
  let note = null
  ObjC.registerSubclass({ name: "ApprovalAnswer", methods: {
    "allow:": { types: ["void", ["id"]], implementation: () => { answer = `allow\n${code.stringValue.js}\n${note.stringValue.js}`; app.stop(null) } },
    "refuse:": { types: ["void", ["id"]], implementation: () => { answer = `refuse\n${code.stringValue.js}\n${note.stringValue.js}`; app.stop(null) } },
    "cancel:": { types: ["void", ["id"]], implementation: () => { answer = "cancel"; app.stop(null) } },
  } })
  const target = $.ApprovalAnswer.alloc.init
  const panel = $.NSPanel.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(0, 0, 680, 520), 1 | 128, 2, false)
  panel.title = title
  panel.level = 8
  panel.becomesKeyOnlyIfNeeded = true
  panel.collectionBehavior = 1 | 256
  const put = (view, x, y, w, vh) => { view.frame = $.NSMakeRect(x, y, w, vh); panel.contentView.addSubview(view) }
  const scroll = $.NSScrollView.alloc.initWithFrame($.NSMakeRect(20, 140, 640, 360))
  scroll.hasVerticalScroller = true
  const view = $.NSTextView.alloc.initWithFrame($.NSMakeRect(0, 0, 640, 360))
  view.editable = false
  view.string = text
  scroll.documentView = view
  panel.contentView.addSubview(scroll)
  code = $.NSTextField.alloc.init
  code.placeholderString = "The code"
  put(code, 20, 100, 640, 24)
  note = $.NSTextField.alloc.init
  note.placeholderString = "Note (optional, shown to their agent)"
  put(note, 20, 64, 640, 24)
  const button = (name, x, action, key) => {
    const b = $.NSButton.buttonWithTitleTargetAction(name, target, action)
    b.keyEquivalent = key
    put(b, x, 16, 96, 30)
  }
  button("Close", 364, "cancel:", "\u001b")
  button("Refuse", 464, "refuse:", "")
  button("Allow", 564, "allow:", "")
  panel.initialFirstResponder = code
  panel.center
  panel.orderFrontRegardless
  $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(Number(secs), app, "stop:", null, false)
  app.run
  return answer || ""
}"#;

#[cfg(target_os = "macos")]
async fn os_approval(t: &ApprovalText, secs: u64) -> DialogOutput {
    if let Err(e) = os_ready() {
        return DialogOutput::Failed(e);
    }
    let mut cmd = crate::util::no_window(Command::new(OSASCRIPT));
    helper_env(&mut cmd);
    cmd.args(["-l", "JavaScript", "-e", APPROVAL_PANEL, APPROVAL_TITLE, &render_approval_window(t), &secs.to_string()]);
    run_dialog(cmd, secs, approval_panel_exit).await
}

#[cfg(target_os = "macos")]
fn os_command(text: &ConfirmText) -> Result<(Command, Parser), String> {
    os_ready()?;
    let mut cmd = crate::util::no_window(Command::new(OSASCRIPT));
    helper_env(&mut cmd);
    cmd.args(["-l", "JavaScript", "-e", CONFIRM_PANEL, TITLE, &render_text(text), &CONFIRM_SECS.to_string()]);
    Ok((cmd, panel_exit))
}

#[cfg(windows)]
pub(crate) const POWERSHELL: &str = r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe";

#[cfg(windows)]
fn os_ready() -> Result<(), String> {
    if std::path::Path::new(POWERSHELL).is_file() { Ok(()) } else { Err(format!("{POWERSHELL} is missing")) }
}

/// A form shown on top without taking the keyboard from the window in front: the text, a box for the code, Confirm
/// (Return once clicked into) and Cancel (Escape). It closes on its own after `HUDDLE_CONFIRM_SECS`.
#[cfg(windows)]
const CONFIRM_PANEL: &str = r#"$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -WarningAction SilentlyContinue -ReferencedAssemblies System.Windows.Forms -TypeDefinition 'public class ConfirmPanel : System.Windows.Forms.Form { protected override bool ShowWithoutActivation { get { return true; } } }'
$f = New-Object ConfirmPanel
$f.Text = $env:HUDDLE_CONFIRM_TITLE; $f.TopMost = $true; $f.StartPosition = 'CenterScreen'; $f.FormBorderStyle = 'FixedDialog'
$f.MinimizeBox = $false; $f.MaximizeBox = $false; $f.AutoSize = $true; $f.AutoSizeMode = 'GrowAndShrink'; $f.Padding = 12
$l = New-Object Windows.Forms.FlowLayoutPanel; $l.FlowDirection = 'TopDown'; $l.AutoSize = $true
$q = New-Object Windows.Forms.Label; $q.UseMnemonic = $false; $q.AutoSize = $true; $q.MaximumSize = '460,0'; $q.Text = $env:HUDDLE_CONFIRM_TEXT
$c = New-Object Windows.Forms.Label; $c.UseMnemonic = $false; $c.AutoSize = $true; $c.Text = 'The code'
$code = New-Object Windows.Forms.TextBox; $code.Width = 460
$b = New-Object Windows.Forms.FlowLayoutPanel; $b.FlowDirection = 'RightToLeft'; $b.Width = 460; $b.Height = 34
$yes = New-Object Windows.Forms.Button; $yes.Text = 'Confirm'; $no = New-Object Windows.Forms.Button; $no.Text = 'Cancel'
$b.Controls.AddRange(@($yes, $no)); $l.Controls.AddRange(@($q, $c, $code, $b)); $f.Controls.Add($l)
$f.AcceptButton = $yes; $f.CancelButton = $no; $f.ActiveControl = $code
$script:answer = ''
$yes.Add_Click({ $script:answer = "confirm`n" + $code.Text; $f.Close() })
$no.Add_Click({ $script:answer = 'cancel'; $f.Close() })
$t = New-Object Windows.Forms.Timer; $t.Interval = [int]$env:HUDDLE_CONFIRM_SECS * 1000; $t.Add_Tick({ $f.Close() }); $t.Start()
[Windows.Forms.Application]::Run($f)
if ($script:answer) { $script:answer }"#;

/// The approval form: the request in a read-only text box that scrolls, a box for the code, one for the note, and
/// Close (Escape), Refuse and Allow, with nothing on Return. Unverified on Windows: not run in this build's tests.
#[cfg(windows)]
const APPROVAL_PANEL: &str = r#"$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -WarningAction SilentlyContinue -ReferencedAssemblies System.Windows.Forms -TypeDefinition 'public class ApprovalPanel : System.Windows.Forms.Form { protected override bool ShowWithoutActivation { get { return true; } } }'
$f = New-Object ApprovalPanel
$f.Text = $env:HUDDLE_CONFIRM_TITLE; $f.TopMost = $true; $f.StartPosition = 'CenterScreen'; $f.FormBorderStyle = 'FixedDialog'
$f.MinimizeBox = $false; $f.MaximizeBox = $false; $f.AutoSize = $true; $f.AutoSizeMode = 'GrowAndShrink'; $f.Padding = 12
$l = New-Object Windows.Forms.FlowLayoutPanel; $l.FlowDirection = 'TopDown'; $l.AutoSize = $true
$q = New-Object Windows.Forms.TextBox; $q.Multiline = $true; $q.ReadOnly = $true; $q.ScrollBars = 'Vertical'; $q.Width = 640; $q.Height = 360; $q.Text = $env:HUDDLE_CONFIRM_TEXT -replace "`r?`n", "`r`n"
$c = New-Object Windows.Forms.Label; $c.UseMnemonic = $false; $c.AutoSize = $true; $c.Text = 'The code'
$code = New-Object Windows.Forms.TextBox; $code.Width = 640
$n = New-Object Windows.Forms.Label; $n.UseMnemonic = $false; $n.AutoSize = $true; $n.Text = 'Note (optional, shown to their agent)'
$note = New-Object Windows.Forms.TextBox; $note.Width = 640
$b = New-Object Windows.Forms.FlowLayoutPanel; $b.FlowDirection = 'RightToLeft'; $b.Width = 640; $b.Height = 34
$allow = New-Object Windows.Forms.Button; $allow.Text = 'Allow'
$refuse = New-Object Windows.Forms.Button; $refuse.Text = 'Refuse'
$close = New-Object Windows.Forms.Button; $close.Text = 'Close'
$b.Controls.AddRange(@($allow, $refuse, $close)); $l.Controls.AddRange(@($q, $c, $code, $n, $note, $b)); $f.Controls.Add($l)
$f.CancelButton = $close; $f.ActiveControl = $code
$script:answer = ''
$allow.Add_Click({ $script:answer = "allow`n" + $code.Text + "`n" + $note.Text; $f.Close() })
$refuse.Add_Click({ $script:answer = "refuse`n" + $code.Text + "`n" + $note.Text; $f.Close() })
$close.Add_Click({ $script:answer = 'cancel'; $f.Close() })
$t = New-Object Windows.Forms.Timer; $t.Interval = [int]$env:HUDDLE_CONFIRM_SECS * 1000; $t.Add_Tick({ $f.Close() }); $t.Start()
[Windows.Forms.Application]::Run($f)
if ($script:answer) { $script:answer }"#;

#[cfg(windows)]
async fn os_approval(t: &ApprovalText, secs: u64) -> DialogOutput {
    if let Err(e) = os_ready() {
        return DialogOutput::Failed(e);
    }
    let mut cmd = super::notify::powershell_at(POWERSHELL.into(), APPROVAL_PANEL);
    helper_env(&mut cmd);
    cmd.env("HUDDLE_CONFIRM_TITLE", APPROVAL_TITLE)
        .env("HUDDLE_CONFIRM_TEXT", render_approval_window(t))
        .env("HUDDLE_CONFIRM_SECS", secs.to_string());
    run_dialog(cmd, secs, approval_panel_exit).await
}

#[cfg(windows)]
fn os_command(text: &ConfirmText) -> Result<(Command, Parser), String> {
    os_ready()?;
    let mut cmd = super::notify::powershell_at(POWERSHELL.into(), CONFIRM_PANEL);
    helper_env(&mut cmd);
    cmd.env("HUDDLE_CONFIRM_TITLE", TITLE)
        .env("HUDDLE_CONFIRM_TEXT", render_text(text))
        .env("HUDDLE_CONFIRM_SECS", CONFIRM_SECS.to_string());
    Ok((cmd, panel_exit))
}

/// The entry-box programs, in the order tried. notify-send is never one: a notification has no text box, and its text
/// and answer travel on the session bus, where another program can own the notification service.
#[cfg(all(unix, not(target_os = "macos")))]
const PROGRAMS: [&str; 4] =
    ["/usr/bin/zenity", "/run/current-system/sw/bin/zenity", "/usr/bin/kdialog", "/run/current-system/sw/bin/kdialog"];

/// The program to run, given the daemon's variables (`var`) and which files exist. The display is the daemon's own
/// `WAYLAND_DISPLAY` or `DISPLAY`, never a guessed one: `$XDG_RUNTIME_DIR/wayland-0` and `/tmp/.X11-unix/X0` can be made
/// by any program running as this user when nothing else holds them, and a window on its display server is one it
/// answers.
#[cfg(all(unix, not(target_os = "macos")))]
fn linux_window(
    var: impl Fn(&str) -> Option<std::ffi::OsString>,
    exists: impl Fn(&std::path::Path) -> bool,
) -> Result<std::path::PathBuf, String> {
    let set = |name: &str| var(name).filter(|v| !v.is_empty());
    if set("WAYLAND_DISPLAY").is_none() && set("DISPLAY").is_none() {
        return Err(NO_DISPLAY.into());
    }
    PROGRAMS.iter().map(std::path::PathBuf::from).find(|p| exists(p)).ok_or_else(|| ZENITY.into())
}

/// Why no window opens where the desktop has no program for one: said to a person, on the page as in the terminal.
#[cfg(all(unix, not(target_os = "macos")))]
const ZENITY: &str = "Huddle's window needs the program zenity, which is not on this computer. Add zenity from your \
                      system's software, and the window opens";

/// Why a daemon started without the desktop's variables (a login service, say) shows no window, and what to do.
#[cfg(all(unix, not(target_os = "macos")))]
const NO_DISPLAY: &str = "the daemon has neither WAYLAND_DISPLAY nor DISPLAY set. If it runs as a systemd user \
                          service, run `systemctl --user import-environment WAYLAND_DISPLAY DISPLAY XAUTHORITY` from \
                          your desktop session and then `huddle stop`, so it starts again with them";

/// The program that shows a window here (zenity, else kdialog), for the message an app entry shows when the page
/// cannot open (`crate::open`).
#[cfg(all(unix, not(target_os = "macos")))]
pub(crate) fn window_program() -> Result<std::path::PathBuf, String> {
    linux_window(|n| std::env::var_os(n), |p| p.exists())
}

#[cfg(all(unix, not(target_os = "macos")))]
fn os_ready() -> Result<(), String> {
    linux_window(|n| std::env::var_os(n), |p| p.exists()).map(|_| ())
}

/// The window's words in lines of at most `WRAP` characters: neither zenity 4 nor kdialog wraps them, and a window wider
/// than the screen hides the end of what is being allowed. Nothing is left out: a word longer than a line (a path) is
/// cut across lines, and a line that fits stays as it is.
#[cfg(all(unix, not(target_os = "macos")))]
fn wrapped(text: &str) -> String {
    const WRAP: usize = 84;
    let mut out = Vec::new();
    for line in text.split('\n') {
        let mut rest: Vec<char> = line.chars().collect();
        while rest.len() > WRAP {
            let space = rest[..=WRAP].iter().rposition(|c| *c == ' ').filter(|i| rest[..*i].iter().any(|c| *c != ' '));
            let tail = rest.split_off(space.unwrap_or(WRAP));
            out.push(rest.into_iter().collect::<String>());
            rest = if space.is_some() { tail[1..].to_vec() } else { tail };
        }
        out.push(rest.into_iter().collect());
    }
    out.join("\n")
}

#[cfg(all(unix, not(target_os = "macos")))]
fn os_command(text: &ConfirmText) -> Result<(Command, Parser), String> {
    let program = linux_window(|n| std::env::var_os(n), |p| p.exists())?;
    let mut cmd = crate::util::no_window(Command::new(&program));
    helper_env(&mut cmd);
    let text = wrapped(&render_text(text));
    if program.ends_with("zenity") {
        cmd.args(["--entry".into(), format!("--title={TITLE}"), format!("--text={}", super::notify::markup(&text))])
            .args(["--ok-label=Confirm", "--cancel-label=Cancel", &format!("--timeout={CONFIRM_SECS}"), "--width=520"]);
    } else {
        // kdialog has no timeout: `run_dialog` ends it.
        cmd.args(["--title", TITLE, "--inputbox", &text]);
    }
    Ok((cmd, parse_entry))
}

/// An approval window on Linux: zenity only, in two steps. First the request in a text box (on standard input), with
/// Answer and Close; then a form for the answer, the code and the note. kdialog has no such form: refusing from the
/// terminal still works there.
#[cfg(all(unix, not(target_os = "macos")))]
async fn os_approval(t: &ApprovalText, secs: u64) -> DialogOutput {
    let program = match linux_window(|n| std::env::var_os(n), |p| p.exists()) {
        Ok(p) => p,
        Err(e) => return DialogOutput::Failed(e),
    };
    if !program.ends_with("zenity") {
        return DialogOutput::Failed("approval windows need zenity".into());
    }
    let started = Instant::now();
    let mut cmd = crate::util::no_window(Command::new(&program));
    helper_env(&mut cmd);
    cmd.args(["--text-info".into(), format!("--title={APPROVAL_TITLE}"), "--width=760".into(), "--height=560".into()])
        .args(["--ok-label=Answer", "--cancel-label=Close", &format!("--timeout={secs}")]);
    match run_dialog_input(cmd, secs, parse_text_info, Some(render_approval_window(t))).await {
        DialogOutput::Answered { confirm: true, .. } => {}
        other => return other,
    }
    let left = secs.saturating_sub(started.elapsed().as_secs());
    if left == 0 {
        return DialogOutput::Closed;
    }
    let how = format!(
        "{}\n\nRequest hash: {}\nTo allow: choose Allow and type {}. To refuse: choose Refuse. A note is optional; \
         their agent is shown it. Close answers nothing.",
        t.head,
        t.hash_short,
        code_from(&t.command)
    );
    let mut cmd = crate::util::no_window(Command::new(&program));
    helper_env(&mut cmd);
    cmd.args([
        "--forms".into(),
        format!("--title={APPROVAL_TITLE}"),
        format!("--text={}", super::notify::markup(&wrapped(&how))),
    ])
    .args(["--add-combo=Answer", "--combo-values=Refuse|Allow", "--add-entry=Code"])
    .args(["--add-entry=Note (optional, shown to their agent)", "--separator=\x1f", "--ok-label=Send"])
    .args(["--cancel-label=Close", &format!("--timeout={left}")]);
    run_dialog(cmd, left, parse_zenity_forms).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::Config;
    use std::sync::atomic::{AtomicUsize, Ordering};

    /// Tests that set `HUDDLE_CONFIRM_BIN` hold this.
    static ENV: crate::locks::Mutex<()> = crate::locks::Mutex::new(());

    fn daemon(answer: impl Fn(&ConfirmText) -> DialogOutput + Send + Sync + 'static) -> Arc<Daemon> {
        let d = Arc::new(super::super::test_daemon(Config::default()));
        *d.fake_dialog.lock().unwrap() = Some(Arc::new(answer));
        d
    }

    fn text() -> ConfirmText {
        ConfirmText { action: "Do it".into(), body: "Details".into(), command: "huddle do it".into() }
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    #[test]
    fn a_long_line_is_wrapped_and_nothing_is_lost() {
        let path = "/x".repeat(100);
        let long = format!(
            "Watch in full: {}\n\n  short, as it is\nIn {path} now",
            "bob sees every command ".repeat(20).trim_end()
        );
        let w = wrapped(&long);
        assert!(w.lines().all(|l| l.chars().count() <= 84), "{w}");
        assert!(w.contains("\n\n  short, as it is\n"), "{w}");
        let bare = |s: &str| s.chars().filter(|c| !c.is_whitespace()).collect::<String>();
        assert_eq!(bare(&w), bare(&long));
        assert_eq!(wrapped("one\ntwo"), "one\ntwo");
        assert_eq!(wrapped(&"\u{e9}".repeat(200)).lines().count(), 3);
    }

    /// The `then` for a test: counts its runs.
    fn counting(runs: &Arc<AtomicUsize>) -> Then {
        let runs = runs.clone();
        Box::new(move |_| {
            runs.fetch_add(1, Ordering::SeqCst);
            Ok("done".into())
        })
    }

    async fn outcome(d: &Arc<Daemon>, ticket: &str) -> ConfirmStatus {
        d.confirm_wait(ticket, 10).await.unwrap()
    }

    // The tests run on a current-thread runtime: a window's task runs only once the test awaits, so what the stand-in
    // person types can be set after `begin_confirm` returns the code.

    #[tokio::test]
    async fn confirmed_only_with_the_code_from_the_terminal() {
        let shown = Arc::new(crate::locks::Mutex::new(String::new()));
        let typed = shown.clone();
        let d = daemon(move |_| DialogOutput::Answered { confirm: true, typed: typed.lock().unwrap().clone() });
        let runs = Arc::new(AtomicUsize::new(0));
        let started = d.begin_confirm(text(), counting(&runs)).unwrap();
        assert_eq!((started.code.len(), started.secs), (CODE_LEN, CONFIRM_SECS));
        // As the person may type it: lower case, with a dash.
        *shown.lock().unwrap() = format!("{}-{}", &started.code[..2], &started.code[2..]).to_lowercase();
        let status = outcome(&d, &started.ticket).await;
        assert_eq!(status, ConfirmStatus { state: ConfirmState::Confirmed, message: "done".into(), answered: true });
        assert_eq!(runs.load(Ordering::SeqCst), 1);
        // The outcome stays for a later wait; the window is closed.
        assert_eq!(outcome(&d, &started.ticket).await.state, ConfirmState::Confirmed);
        assert!(!d.confirms.lock().unwrap().open);
        // A `then` that finds things changed: refused with its reason.
        let started = d.begin_confirm(text(), Box::new(|_| Err(anyhow!("the machines changed")))).unwrap();
        *shown.lock().unwrap() = started.code.clone();
        assert_eq!(
            outcome(&d, &started.ticket).await,
            ConfirmStatus { state: ConfirmState::Refused, message: "the machines changed".into(), answered: true }
        );
    }

    #[tokio::test]
    async fn a_wrong_code_cancel_or_silence_records_nothing() {
        for (answer, why) in [
            (DialogOutput::Answered { confirm: true, typed: "WXYZ".into() }, "didn't match"),
            (DialogOutput::Answered { confirm: true, typed: String::new() }, "didn't match"),
            (DialogOutput::Answered { confirm: false, typed: String::new() }, "Cancelled in confirmation dialog"),
            (DialogOutput::Closed, "closed without an answer"),
        ] {
            let d = daemon(move |_| answer.clone());
            let runs = Arc::new(AtomicUsize::new(0));
            // Never the code: a fixed "WXYZ" could be one, so pass the window a code it can't be.
            let got = d.confirm_in_person(&text(), "ABCD").await;
            assert!(matches!(&got, Confirmation::Refused(r) if r.contains(why)), "{got:?}");
            let started = d.begin_confirm(text(), counting(&runs)).unwrap();
            let status = outcome(&d, &started.ticket).await;
            if started.code != "WXYZ" {
                assert_eq!(status.state, ConfirmState::Refused, "{status:?}");
                assert!(status.message.starts_with("Nothing was recorded: ") && status.message.contains(why));
                assert_eq!(runs.load(Ordering::SeqCst), 0);
            }
        }
    }

    #[tokio::test]
    async fn no_window_is_unavailable_and_records_nothing() {
        let d = daemon(|_| DialogOutput::Failed("no screen".into()));
        assert_eq!(d.confirm_in_person(&text(), "ABCD").await, Confirmation::Unavailable("no screen".into()));
        let runs = Arc::new(AtomicUsize::new(0));
        let started = d.begin_confirm(text(), counting(&runs)).unwrap();
        let status = outcome(&d, &started.ticket).await;
        assert_eq!(status.state, ConfirmState::Unavailable);
        assert!(status.message.contains("couldn't open a confirmation dialog here (no screen)"), "{status:?}");
        assert!(status.message.contains("Run `huddle do it` again"), "{status:?}");
        // When the machine can't show one at all, nothing starts.
        *d.fake_ready.lock().unwrap() = Some(Err("no desktop session".into()));
        let e = d.begin_confirm(text(), counting(&runs)).unwrap_err().to_string();
        assert!(e.starts_with("Nothing was recorded: ") && e.contains("(no desktop session)"), "{e}");
        assert_eq!(runs.load(Ordering::SeqCst), 0);
        assert!(!d.confirms.lock().unwrap().open);
    }

    #[tokio::test]
    async fn without_a_screen_nothing_starts_and_the_refusal_says_what_to_do_today() {
        let d = daemon(|_| DialogOutput::Answered { confirm: true, typed: String::new() });
        let why = format!("{}: DISPLAY=:0 does not answer", crate::workspace::NO_SCREEN);
        *d.fake_ready.lock().unwrap() = Some(Err(why.clone()));
        let runs = Arc::new(AtomicUsize::new(0));
        let e = d.begin_confirm(text(), counting(&runs)).unwrap_err().to_string();
        assert!(e.starts_with("Nothing was recorded on ") && e.contains(&why), "{e}");
        assert!(e.contains("Run `huddle do it` on a computer of yours that has a screen"), "{e}");
        let got = Arc::new(crate::locks::Mutex::new(Vec::new()));
        let e = d.begin_approval("R1".into(), approval_text(), 60, answering(&got)).unwrap_err().to_string();
        assert!(e.starts_with("Nothing was answered on ") && e.contains("`huddle approvals refuse R1`"), "{e}");
        assert_eq!(runs.load(Ordering::SeqCst), 0);
        assert!(!d.confirms.lock().unwrap().open);
    }

    #[tokio::test]
    async fn a_cancelled_window_does_not_count_toward_the_limit() {
        let d = daemon(|_| DialogOutput::Answered { confirm: false, typed: String::new() });
        let runs = Arc::new(AtomicUsize::new(0));
        for _ in 0..5 {
            let next = d.begin_confirm(text(), counting(&runs)).unwrap();
            assert_eq!(outcome(&d, &next.ticket).await.state, ConfirmState::Refused);
        }
        assert!(d.confirms.lock().unwrap().started.is_empty());
        assert_eq!(runs.load(Ordering::SeqCst), 0);
    }

    #[tokio::test]
    async fn a_confirmed_window_does_not_count_toward_the_limit() {
        // Found in the two-person run: verify, a grant, going live and letting drive are four windows the person
        // confirms within minutes, and the fourth was refused.
        let shown = Arc::new(crate::locks::Mutex::new(String::new()));
        let typed = shown.clone();
        let d = daemon(move |_| DialogOutput::Answered { confirm: true, typed: typed.lock().unwrap().clone() });
        let runs = Arc::new(AtomicUsize::new(0));
        for _ in 0..5 {
            let next = d.begin_confirm(text(), counting(&runs)).unwrap();
            *shown.lock().unwrap() = next.code.clone();
            assert_eq!(outcome(&d, &next.ticket).await.state, ConfirmState::Confirmed);
        }
        assert_eq!(runs.load(Ordering::SeqCst), 5);
        assert!(d.confirms.lock().unwrap().started.is_empty());
        // A wrong code is not the person confirming: it counts.
        *shown.lock().unwrap() = "ZZZZ".into();
        for _ in 0..3 {
            let next = d.begin_confirm(text(), counting(&runs)).unwrap();
            assert_eq!(outcome(&d, &next.ticket).await.state, ConfirmState::Refused);
        }
        let e = d.begin_confirm(text(), counting(&runs)).unwrap_err().to_string();
        assert!(e.contains("Three confirmation dialogs were opened in the last 10 minutes"), "{e}");
        assert_eq!(runs.load(Ordering::SeqCst), 5);
    }

    #[tokio::test]
    async fn one_window_at_a_time_and_three_per_ten_minutes() {
        let d = daemon(|_| DialogOutput::Closed);
        let runs = Arc::new(AtomicUsize::new(0));
        let first = d.begin_confirm(text(), counting(&runs)).unwrap();
        let e = d.begin_confirm(text(), counting(&runs)).unwrap_err().to_string();
        assert!(e.contains("Another confirmation dialog is already open"), "{e}");
        // Waiting says it is still up, and confirms nothing.
        let waiting = d.confirm_wait(&first.ticket, 0).await.unwrap();
        assert_eq!(waiting.state, ConfirmState::Pending);
        assert_eq!(outcome(&d, &first.ticket).await.state, ConfirmState::Refused);
        for _ in 0..2 {
            let next = d.begin_confirm(text(), counting(&runs)).unwrap();
            assert_eq!(outcome(&d, &next.ticket).await.state, ConfirmState::Refused);
        }
        let e = d.begin_confirm(text(), counting(&runs)).unwrap_err().to_string();
        assert!(e.contains("Three confirmation dialogs were opened in the last 10 minutes"), "{e}");
        assert!(d.confirm_wait("01NOSUCHTICKET", 0).await.unwrap_err().to_string().contains("no confirmation"));
        assert_eq!(runs.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn the_code_is_four_characters_from_the_alphabet_and_varies() {
        let codes: std::collections::HashSet<String> = (0..50).map(|_| new_code()).collect();
        for c in &codes {
            assert_eq!(c.len(), CODE_LEN);
            assert!(c.bytes().all(|b| CODE_ALPHABET.contains(&b)), "{c}");
        }
        assert!(codes.len() > 40, "{}", codes.len());
        assert!(!CODE_ALPHABET.iter().any(|b| b"ILO01".contains(b)));
        assert_eq!(31 * 8, 248);
    }

    #[test]
    fn code_matches_ignores_case_spaces_and_dashes() {
        assert!(code_matches("ABCD", "ABCD"));
        assert!(code_matches("ab-cd", "ABCD"));
        assert!(code_matches(" a b c d \n", "ABCD"));
        assert!(!code_matches("ABCE", "ABCD"));
        assert!(!code_matches("ABC", "ABCD"));
        assert!(!code_matches("", ""));
    }

    #[test]
    fn parse_panel_and_parse_entry_map_every_exit() {
        let yes = |t: &str| DialogOutput::Answered { confirm: true, typed: t.into() };
        let no = DialogOutput::Answered { confirm: false, typed: String::new() };
        assert_eq!(parse_panel("confirm\nAB CD\n"), yes("AB CD"));
        assert_eq!(parse_panel("confirm\n"), yes(""));
        assert_eq!(parse_panel("cancel\n"), no);
        assert_eq!(parse_panel(""), DialogOutput::Closed);
        assert_eq!(parse_panel("approve\nABCD"), DialogOutput::Closed);
        assert_eq!(panel_exit(Some(0), "confirm\nABCD", ""), yes("ABCD"));
        assert_eq!(panel_exit(None, "confirm\nABCD", ""), DialogOutput::Closed);
        assert_eq!(panel_exit(Some(2), "", "boom\n"), DialogOutput::Failed("boom".into()));
        assert_eq!(panel_exit(Some(2), "", ""), DialogOutput::Failed("the window program exited with 2".into()));
        #[cfg(all(unix, not(target_os = "macos")))]
        {
            assert_eq!(parse_entry(Some(0), "ABCD\n", ""), yes("ABCD"));
            assert_eq!(parse_entry(Some(1), "", ""), no);
            // zenity with no display to open: exit 1 too, but not a Cancel.
            assert_eq!(
                parse_entry(Some(1), "", "zenity: cannot open display\n"),
                DialogOutput::Failed(
                    "Cancel was pressed, or the window could not open: zenity: cannot open display".into()
                )
            );
            assert_eq!(parse_entry(Some(5), "", ""), DialogOutput::Closed);
            assert_eq!(parse_entry(None, "", ""), DialogOutput::Closed);
            assert_eq!(
                parse_entry(Some(255), "", ""),
                DialogOutput::Failed("the window program exited with 255".into())
            );
        }
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    #[test]
    fn linux_finds_a_display_and_a_program_or_says_why_not() {
        use std::{collections::HashMap, ffi::OsString, path::Path};
        let run = |vars: &[(&str, &str)], files: &[&str]| {
            let vars: HashMap<String, OsString> = vars.iter().map(|(k, v)| (k.to_string(), (*v).into())).collect();
            linux_window(|n| vars.get(n).cloned(), |p: &Path| files.iter().any(|f| Path::new(f) == p))
        };
        let zenity = "/usr/bin/zenity";
        let program = run(&[("DISPLAY", ":1")], &[zenity]).unwrap();
        assert_eq!(program.to_str(), Some(zenity));
        let program = run(&[("WAYLAND_DISPLAY", "wayland-1")], &["/usr/bin/kdialog"]).unwrap();
        assert_eq!(program.to_str(), Some("/usr/bin/kdialog"));
        // Without the daemon's own display variables, no guess at one, whatever sockets exist: fails closed.
        for files in [&[zenity, "/run/user/7/wayland-0"][..], &[zenity, "/tmp/.X11-unix/X0", "/home/a/.Xauthority"]] {
            let e =
                run(&[("XDG_RUNTIME_DIR", "/run/user/7"), ("HOME", "/home/a"), ("DISPLAY", "")], files).unwrap_err();
            assert_eq!(e, NO_DISPLAY);
        }
        assert!(NO_DISPLAY.contains("import-environment"));
        assert_eq!(run(&[("DISPLAY", ":0")], &["/usr/bin/notify-send"]).unwrap_err(), ZENITY);
    }

    #[test]
    fn the_title_is_not_one_ask_user_can_make() {
        // ask_user's pop-ups are titled "<who> asks", with Approve and Deny.
        assert!(!TITLE.ends_with(" asks"));
        assert!(!TITLE.contains("Approve") && !TITLE.contains("Deny"));
        let said = render_text(&text());
        assert!(said.starts_with("Details\n\n") && said.contains("`huddle do it`") && said.contains("click Cancel"));
    }

    fn approval_text() -> ApprovalText {
        ApprovalText {
            head: "alex's session asks".into(),
            body: "$ ls".into(),
            hash_short: "abcd ef01 2345 6789".into(),
            command: "huddle approvals answer".into(),
        }
    }

    /// The `then` of an approval window for a test: keeps what it was given.
    fn answering(got: &Arc<crate::locks::Mutex<Vec<(Decision, String)>>>) -> ApprovalThen {
        let got = got.clone();
        Box::new(move |_, d, note| {
            got.lock().unwrap().push((d, note));
            Ok("sent".into())
        })
    }

    type Got = Arc<crate::locks::Mutex<Vec<(Decision, String)>>>;

    #[tokio::test]
    async fn approval_allowed_only_with_the_code() {
        let typed = Arc::new(crate::locks::Mutex::new(String::new()));
        let t = typed.clone();
        let d =
            daemon(move |_| DialogOutput::Chose { allow: true, typed: t.lock().unwrap().clone(), note: "ok".into() });
        let got: Got = Default::default();
        let started = d.begin_approval("R1".into(), approval_text(), 60, answering(&got)).unwrap();
        assert_eq!((started.code.len(), started.secs), (CODE_LEN, 60));
        *typed.lock().unwrap() = started.code.to_lowercase();
        let status = outcome(&d, &started.ticket).await;
        assert_eq!(status, ConfirmStatus { state: ConfirmState::Confirmed, message: "sent".into(), answered: true });
        assert_eq!(got.lock().unwrap().as_slice(), &[(Decision::Allow, "ok".to_string())]);
        // A wrong code, or none: nothing is answered, and the request is not refused either.
        for wrong in ["WXYZ", ""] {
            let started = d.begin_approval("R2".into(), approval_text(), 60, answering(&got)).unwrap();
            *typed.lock().unwrap() = wrong.into();
            let status = outcome(&d, &started.ticket).await;
            if started.code != wrong {
                assert_eq!(status.state, ConfirmState::Refused, "{status:?}");
                assert!(status.message.starts_with("Nothing was answered: the code typed"), "{status:?}");
            }
        }
        assert_eq!(got.lock().unwrap().len(), 1);
        assert_eq!(
            d.approve_in_person(&approval_text(), "ABCD", 60).await,
            ApprovalOutcome::Closed("the code typed in the window was not the one Huddle showed".into())
        );
    }

    #[tokio::test]
    async fn approval_refused_without_a_code_carries_the_note() {
        let d = daemon(|_| DialogOutput::Chose { allow: false, typed: String::new(), note: "not on main".into() });
        let got: Got = Default::default();
        let started = d.begin_approval("R1".into(), approval_text(), 60, answering(&got)).unwrap();
        assert_eq!(outcome(&d, &started.ticket).await.state, ConfirmState::Confirmed);
        assert_eq!(got.lock().unwrap().as_slice(), &[(Decision::Refuse, "not on main".to_string())]);
    }

    #[tokio::test]
    async fn approval_close_answers_nothing() {
        for (answer, why) in [
            (DialogOutput::Answered { confirm: false, typed: String::new() }, "Closed without answering"),
            (DialogOutput::Closed, "closed without an answer"),
            (DialogOutput::Answered { confirm: true, typed: "ABCD".into() }, "Closed without answering"),
        ] {
            let d = daemon(move |_| answer.clone());
            let got: Got = Default::default();
            let started = d.begin_approval("R1".into(), approval_text(), 60, answering(&got)).unwrap();
            let status = outcome(&d, &started.ticket).await;
            assert_eq!(status.state, ConfirmState::Refused);
            assert!(status.message.starts_with("Nothing was answered: ") && status.message.contains(why), "{status:?}");
            assert!(got.lock().unwrap().is_empty());
        }
        let d = daemon(|_| DialogOutput::Failed("no screen".into()));
        let got: Got = Default::default();
        let started = d.begin_approval("R1".into(), approval_text(), 60, answering(&got)).unwrap();
        let status = outcome(&d, &started.ticket).await;
        assert_eq!(status.state, ConfirmState::Unavailable);
        assert!(status.message.contains("(no screen)") && status.message.contains("approvals refuse R1"), "{status:?}");
    }

    #[tokio::test]
    async fn approval_windows_do_not_use_the_ten_minute_budget() {
        let d = daemon(|_| DialogOutput::Closed);
        let got: Got = Default::default();
        for i in 0..MAX_PER_10_MIN + 2 {
            let started = d.begin_approval(format!("R{i}"), approval_text(), 60, answering(&got)).unwrap();
            outcome(&d, &started.ticket).await;
        }
        assert!(d.confirms.lock().unwrap().started.is_empty());
        // A verification can still start.
        let runs = Arc::new(AtomicUsize::new(0));
        assert!(d.begin_confirm(text(), counting(&runs)).is_ok());
    }

    #[tokio::test]
    async fn one_window_at_a_time_across_verify_and_approval() {
        let d = daemon(|_| DialogOutput::Closed);
        let got: Got = Default::default();
        let runs = Arc::new(AtomicUsize::new(0));
        let first = d.begin_confirm(text(), counting(&runs)).unwrap();
        let e = d.begin_approval("R1".into(), approval_text(), 60, answering(&got)).unwrap_err().to_string();
        assert!(e.contains("Another confirmation dialog is already open"), "{e}");
        outcome(&d, &first.ticket).await;
        let second = d.begin_approval("R1".into(), approval_text(), 60, answering(&got)).unwrap();
        let e = d.begin_confirm(text(), counting(&runs)).unwrap_err().to_string();
        assert!(e.contains("Another confirmation dialog is already open"), "{e}");
        outcome(&d, &second.ticket).await;
        // The failed start did not count as one of the request's windows.
        assert_eq!(d.approval_opens("R1"), 1);
    }

    #[tokio::test]
    async fn a_request_opens_at_most_three_times() {
        let d = daemon(|_| DialogOutput::Closed);
        let got: Got = Default::default();
        for _ in 0..MAX_OPENS {
            let started = d.begin_approval("R1".into(), approval_text(), 60, answering(&got)).unwrap();
            outcome(&d, &started.ticket).await;
        }
        let e = d.begin_approval("R1".into(), approval_text(), 60, answering(&got)).unwrap_err().to_string();
        assert!(e.contains("had its 3 windows already") && e.contains("approvals refuse R1"), "{e}");
        // Another request opens.
        assert!(d.begin_approval("R2".into(), approval_text(), 60, answering(&got)).is_ok());
        d.forget_approval_opens("R1");
        assert_eq!(d.approval_opens("R1"), 0);
    }

    #[tokio::test]
    async fn a_settled_request_closes_its_window() {
        let d = daemon(|_| DialogOutput::Chose { allow: false, typed: String::new(), note: String::new() });
        let got: Got = Default::default();
        let started = d.begin_approval("R1".into(), approval_text(), 60, answering(&got)).unwrap();
        d.close_approval_window("R1", "allowed by carol");
        let status = outcome(&d, &started.ticket).await;
        assert_eq!(status.message, "Nothing was answered: the request was settled: allowed by carol.");
        assert!(got.lock().unwrap().is_empty());
    }

    #[test]
    fn parse_approval_panel_reads_allow_refuse_cancel_and_rejects_others() {
        let chose = |allow: bool, typed: &str, note: &str| DialogOutput::Chose {
            allow,
            typed: typed.into(),
            note: note.into(),
        };
        assert_eq!(parse_approval_panel("allow\nAB CD\nfine by me\n"), chose(true, "AB CD", "fine by me"));
        assert_eq!(parse_approval_panel("allow\nABCD"), chose(true, "ABCD", ""));
        assert_eq!(parse_approval_panel("refuse\n\nnot on main"), chose(false, "", "not on main"));
        assert_eq!(parse_approval_panel("refuse\n"), chose(false, "", ""));
        assert_eq!(parse_approval_panel("cancel\n"), DialogOutput::Answered { confirm: false, typed: String::new() });
        for other in ["", "confirm\nABCD", "Allow\nABCD", "approve\nABCD", "\nallow"] {
            assert_eq!(parse_approval_panel(other), DialogOutput::Closed, "{other:?}");
        }
        assert_eq!(approval_panel_exit(Some(0), "allow\nABCD\n", ""), chose(true, "ABCD", ""));
        assert_eq!(approval_panel_exit(None, "allow\nABCD\n", ""), DialogOutput::Closed);
        assert_eq!(approval_panel_exit(Some(2), "", "boom"), DialogOutput::Failed("boom".into()));
        // What the window says.
        let said = render_approval_window(&approval_text());
        assert!(said.starts_with("alex's session asks\n\n$ ls\n\nRequest hash: abcd ef01 2345 6789 ("), "{said}");
        assert!(said.contains("`huddle approvals answer`") && said.contains("click Close"), "{said}");
        assert!(!APPROVAL_TITLE.ends_with(" asks"));
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    #[test]
    fn zenity_forms_output_parses_with_unit_separator() {
        let chose = |allow: bool, typed: &str, note: &str| DialogOutput::Chose {
            allow,
            typed: typed.into(),
            note: note.into(),
        };
        assert_eq!(parse_zenity_forms(Some(0), "Allow\x1fAB CD\x1fok then\n", ""), chose(true, "AB CD", "ok then"));
        assert_eq!(parse_zenity_forms(Some(0), "Refuse\x1f\x1fnot now\n", ""), chose(false, "", "not now"));
        // A note with the separator in it stays one note.
        assert_eq!(parse_zenity_forms(Some(0), "Refuse\x1f\x1fa\x1fb\n", ""), chose(false, "", "a b"));
        // No answer chosen.
        assert_eq!(parse_zenity_forms(Some(0), "\x1fABCD\x1f\n", ""), DialogOutput::Closed);
        assert_eq!(
            parse_zenity_forms(Some(1), "", ""),
            DialogOutput::Answered { confirm: false, typed: String::new() }
        );
        assert_eq!(parse_zenity_forms(Some(5), "", ""), DialogOutput::Closed);
        assert_eq!(
            parse_text_info(Some(0), "the whole text\n", ""),
            DialogOutput::Answered { confirm: true, typed: String::new() }
        );
        assert_eq!(parse_text_info(Some(5), "", ""), DialogOutput::Closed);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn the_text_goes_to_the_window_program_on_its_input() {
        let mut cmd = Command::new("/bin/sh");
        cmd.args(["-c", "read first; printf 'allow\\n%s\\n' \"$first\""]);
        assert_eq!(
            run_dialog_input(cmd, 5, approval_panel_exit, Some("ABCD\nmore".into())).await,
            DialogOutput::Chose { allow: true, typed: "ABCD".into(), note: String::new() }
        );
    }

    #[cfg(unix)]
    #[test]
    fn helper_env_drops_ld_preload() {
        let mut cmd = Command::new("/bin/true");
        cmd.env("LD_PRELOAD", "/tmp/evil.so").env("DYLD_INSERT_LIBRARIES", "/tmp/evil.dylib");
        helper_env(&mut cmd);
        let envs: HashMap<_, _> = cmd.get_envs().collect();
        for name in ["LD_PRELOAD", "LD_LIBRARY_PATH", "DYLD_INSERT_LIBRARIES"] {
            assert!(envs.get(std::ffi::OsStr::new(name)).is_none_or(|v| v.is_none()), "{name}: {envs:?}");
        }
        assert_eq!(envs.get(std::ffi::OsStr::new("PATH")), Some(&Some(std::ffi::OsStr::new("/usr/bin:/bin"))));
    }

    /// A script, made executable, that prints `out`.
    #[cfg(all(unix, debug_assertions))]
    fn script(out: &str) -> PathBuf {
        let path = std::env::temp_dir().join(format!("huddle-confirm-{}", Ulid::generate()));
        std::fs::write(&path, format!("#!/bin/sh\nprintf '{out}'\n")).unwrap();
        crate::util::chmod(&path, 0o755).unwrap();
        path
    }

    #[cfg(debug_assertions)]
    #[tokio::test]
    async fn the_seam_works_in_debug() {
        #[cfg(unix)]
        let bin = script("confirm\\nABCD\\n");
        #[cfg(not(unix))]
        let bin = PathBuf::from("fake-confirm.exe");
        let (made, ready) = {
            let _env = ENV.lock().unwrap_or_else(|e| e.into_inner());
            // SAFETY: tests that read this variable hold `ENV`; nothing else reads it.
            unsafe { std::env::set_var("HUDDLE_CONFIRM_BIN", &bin) };
            let made = dialog_command(&text());
            let ready = dialog_ready();
            unsafe { std::env::remove_var("HUDDLE_CONFIRM_BIN") };
            (made, ready)
        };
        let (cmd, parse) = made.unwrap();
        assert_eq!(ready, Ok(()));
        assert_eq!(std::path::Path::new(cmd.get_program()), bin);
        let envs: HashMap<_, _> = cmd.get_envs().collect();
        assert_eq!(envs.get(std::ffi::OsStr::new("HUDDLE_CONFIRM_TITLE")), Some(&Some(std::ffi::OsStr::new(TITLE))));
        #[cfg(unix)]
        {
            assert_eq!(run_dialog(cmd, 5, parse).await, DialogOutput::Answered { confirm: true, typed: "ABCD".into() });
            std::fs::remove_file(&bin).unwrap();
        }
        #[cfg(not(unix))]
        let _ = parse;
    }

    #[cfg(not(debug_assertions))]
    #[test]
    fn release_ignores_the_seam() {
        assert!(!cfg!(debug_assertions));
        let bin = std::env::current_exe().unwrap();
        let _env = ENV.lock().unwrap_or_else(|e| e.into_inner());
        // SAFETY: tests that read this variable hold `ENV`; nothing else reads it.
        unsafe { std::env::set_var("HUDDLE_CONFIRM_BIN", &bin) };
        let made = dialog_command(&text());
        unsafe { std::env::remove_var("HUDDLE_CONFIRM_BIN") };
        if let Ok((cmd, _)) = made {
            assert_ne!(std::path::Path::new(cmd.get_program()), bin);
        }
    }

    /// Another program of the same user can't write into the window program's answer through `/proc/<pid>/fd/1`, as it
    /// could into a pipe. The program here tries it on itself, which `/proc` allows exactly as it allows any other
    /// process of the same user under Yama's default; with a pipe the line would land first and spoil the answer.
    #[cfg(target_os = "linux")]
    #[tokio::test]
    async fn the_answer_channel_cannot_be_opened_through_proc() {
        let mut cmd = Command::new("/bin/sh");
        cmd.args([
            "-c",
            r#"{ printf 'cancel\n' > /proc/$$/fd/1; } 2>/dev/null; { printf 'x' > /proc/$$/fd/2; } 2>/dev/null; printf 'confirm\nABCD\n'"#,
        ]);
        assert_eq!(
            run_dialog(cmd, 5, panel_exit).await,
            DialogOutput::Answered { confirm: true, typed: "ABCD".into() }
        );
        // The same writes into a pipe do land: what the socket pair is there to stop.
        let out = std::process::Command::new("/bin/sh")
            .args(["-c", r#"printf 'cancel\n' > /proc/$$/fd/1; printf 'confirm\nABCD\n'"#])
            .stdout(Stdio::piped())
            .output()
            .unwrap();
        assert_eq!(
            parse_panel(&String::from_utf8_lossy(&out.stdout)),
            DialogOutput::Answered { confirm: false, typed: String::new() }
        );
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_window_that_outlives_its_time_is_killed_and_counts_as_closed() {
        let mut cmd = Command::new("/bin/sh");
        cmd.args(["-c", "sleep 30"]);
        let started = Instant::now();
        // 0 seconds and the margin of 10.
        assert_eq!(run_dialog(cmd, 0, panel_exit).await, DialogOutput::Closed);
        assert!(started.elapsed() < Duration::from_secs(20));
        let cmd = Command::new("/nonexistent/window");
        assert!(matches!(run_dialog(cmd, 1, panel_exit).await, DialogOutput::Failed(_)));
    }
}
