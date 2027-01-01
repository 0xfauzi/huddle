//! The local API between the daemon and its clients (`huddle mcp`, the CLI, hooks): one JSON object per line
//! over `~/.Huddle/Huddle.sock`. Requests carry an `id` and get a [`Reply`] with the same id; a connection that
//! registered sessions also receives [`Event`]s for them.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

/// How quickly a session sees a message (ordered fastest first).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Tier {
    /// Injected into the conversation right away; wakes the session if it is idle.
    Push,
    /// Injected at the next tool call or when the turn ends; an idle session waits for its human.
    Turn,
    /// Seen only when the agent checks its inbox.
    Pull,
    /// Not on Huddle: cannot receive.
    None,
}

impl Tier {
    pub fn as_str(self) -> &'static str {
        match self {
            Tier::Push => "push",
            Tier::Turn => "turn",
            Tier::Pull => "pull",
            Tier::None => "none",
        }
    }

    pub fn parse(s: &str) -> Tier {
        match s {
            "push" => Tier::Push,
            "turn" => Tier::Turn,
            "pull" => Tier::Pull,
            _ => Tier::None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionReg {
    /// Stable id for this agent session: `<agent>:<agent's session id>`, or `proc:<pid>` when the agent gives none.
    pub key: String,
    pub agent: String,
    pub cwd: String,
    #[serde(default)]
    pub agent_session_id: Option<String>,
    /// The agent's process, used to match Claude Code's own session registry.
    #[serde(default)]
    pub pid: Option<u32>,
    pub tier: Tier,
    #[serde(default)]
    pub name: Option<String>,
    /// The Claude Code directory (`CLAUDE_CONFIG_DIR`, else `~/.claude`) of the session's Claude Code, whose registry
    /// names it. The daemon may run with another's (one started by another profile, or by no Claude at all).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub claude_dir: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HookCall {
    #[serde(default)]
    pub through_reason: Option<bool>,
    pub agent: String,
    /// `start`, `prompt`, `tool`, `stop`, `end`, or `doing` (only reports what the session is doing).
    /// Shell sessions explicitly report `busy`, `idle` or `end` without supplying activity.
    pub event: String,
    pub session_id: String,
    #[serde(default)]
    pub cwd: Option<String>,
    #[serde(default)]
    pub pid: Option<u32>,
    /// False when this event can't show the agent anything (so mail stays for a later event).
    #[serde(default = "yes")]
    pub mail: bool,
    /// The agent's transcript, which says what the session is doing.
    #[serde(default)]
    pub transcript: Option<String>,
    /// What the session is doing, from agents that say so themselves (the opencode plugin).
    #[serde(default)]
    pub doing: Option<String>,
    /// One of the person's own mailboxes, kept for good: a name they gave with `huddle listen --as` (the
    /// terminal always is one). Other `cli` sessions, such as the Reason CLI's one-off ask sessions, are sessions like
    /// any other. Older clients leave it out.
    #[serde(default)]
    pub keep: bool,
    /// The session's name, for sessions that pick one (`huddle listen --as`).
    #[serde(default)]
    pub name: Option<String>,
    /// Every folder the agent says the session is in (besides `cwd`): one turned off keeps it off.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub dirs: Vec<String>,
    /// The `CODEX_HOME` a Codex session's hooks run with, for `codex queue` and its thread names to use that home's
    /// app-server and files. Unset: the default home. Older hooks leave it out.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub codex_home: Option<String>,
    /// Metadata of this hook event for the activity log, reduced in the hook process. None: log nothing for it. Older
    /// daemons ignore it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub activity: Option<ActivityInput>,
    /// A tool call that ran, from Claude Code's and Codex's post-tool hooks, for the approval record to tie to its
    /// approval. Sent whether or not the activity log is on; the daemon keeps no input from it. Older daemons ignore
    /// it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seen: Option<SeenCall>,
    /// Claude Code only: what the joined-session drive needs of this event, worked out in the hook (no text leaves
    /// it). Older daemons ignore it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub claude: Option<Box<ClaudeFacts>>,
    /// Claude Code only: the event is a subagent's (its payload has `agent_id`). Claude Code 2.1.353 runs PreToolUse
    /// and PostToolUse for a subagent's tool calls under the parent's `session_id`, also while the parent is idle and
    /// the subagent runs in the background (checked against the real program). Older daemons ignore it.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub subagent: bool,
    /// What the hook could tell of the program that hosts the session (see `HostHint`), for `huddle doctor`. Older
    /// daemons ignore it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub host: Option<Box<HostHint>>,
}

/// What a hook can tell of the program a session runs in, from its own environment and, for Codex, the first line of
/// the session's transcript. Short tokens only, never a path or any other text: Claude Code's `CLAUDE_CODE_ENTRYPOINT`
/// (`cli` in a terminal, `sdk-cli` for `claude -p`, seen with Claude Code 2.1.353), Codex's `source/originator`
/// (`exec/codex_exec` for `codex exec`, seen with Codex 0.179.0), and the terminal's `TERM_PROGRAM`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct HostHint {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub entrypoint: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub terminal: Option<String>,
}

/// What a Claude Code hook tells the daemon for a hosted session's drive, beyond the event.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ClaudeFacts {
    /// UserPromptSubmit only: the epoch of the `<huddle-drive` frame the prompt holds, if it holds one. Nothing about
    /// a prompt without one says who wrote it: a prompt the person typed, a turn a session cron started and an
    /// unframed inbox post all look the same to the hook (checked against Claude Code 2.1.353).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drive_epoch: Option<u64>,
    /// The event is PostToolUseFailure, not PostToolUse.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub tool_failed: bool,
    /// The payload's `permission_mode` (`default`, `auto`, `acceptEdits`, `plan`, `bypassPermissions`, ...).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub permission_mode: Option<String>,
}

/// A tool call the agent ran, as its post-tool hook reports it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SeenCall {
    pub tool_use_id: String,
    pub tool: String,
    /// `approval::input_hash` of the input's canonical JSON.
    pub input_hash: String,
    /// The canonical JSON itself, when it fits `approval::MAX_INPUT_BYTES`.
    #[serde(default)]
    pub input: Option<String>,
    /// It failed (`PostToolUseFailure`).
    #[serde(default)]
    pub failed: bool,
}

/// One tool call the approval gate is asked about, from `huddle gate-hook`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct GateCall {
    pub agent: String,
    pub session_id: String,
    #[serde(default)]
    pub agent_type: Option<String>,
    #[serde(default)]
    pub cwd: Option<String>,
    /// The agent's permission mode.
    #[serde(default)]
    pub mode: Option<String>,
    pub tool: String,
    pub tool_use_id: String,
    /// The input's canonical JSON (`approval::canonical_json`).
    pub input: String,
    /// How long the hook waits, from its start.
    pub budget_secs: u64,
}

/// The gate's verdict on a call: allow, or deny with the reason the agent is shown, or (`ask`, never with `allow`) let
/// the agent ask its own person, with `reason` as the words of its prompt. A hook that does not know `ask` reads such
/// a verdict as a deny with that reason, so the call stays gated.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct GateVerdict {
    pub allow: bool,
    #[serde(default)]
    pub reason: String,
    /// The approval request made for it, if one was.
    #[serde(default)]
    pub request: Option<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub ask: bool,
}

/// The approval gate on this machine: whether it is on, the policies, the settings entry they need, and what the
/// agents' settings hold.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct GateShown {
    pub on: bool,
    pub policies: Vec<PolicyShown>,
    pub spec: Option<crate::gate::GateSpec>,
    #[serde(default)]
    pub settings: Vec<SettingsSeen>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PolicyShown {
    /// The project's id.
    pub project: String,
    pub name: String,
    pub rules: Vec<String>,
    /// Empty: anyone with a live approve grant.
    pub approvers: Vec<String>,
    pub wait_secs: u64,
    pub hash: String,
}

/// The gate's entry in one agent's settings, as last read.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SettingsSeen {
    pub agent: String,
    pub entry: bool,
    pub on_failure_block: bool,
    pub matcher: Option<String>,
    pub timeout: Option<u64>,
    pub disable_all_hooks: bool,
    pub version: Option<String>,
    /// Whether the entry is exactly the one `huddle gate` writes for the policies now: its command, matcher and
    /// timeout. None where that was not compared (no policy). Left out when None, so rows written before it existed
    /// keep their bytes.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub exact: Option<bool>,
}

/// What the activity log takes of one hook event: never a prompt, a command line, file contents or a tool's output.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ActivityInput {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool: Option<String>,
    /// Paths relative to the repository's root (at most 16), or exactly one command kind.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub targets: Vec<String>,
    /// The repository and the branch the session's folder is on. The daemon reads them itself, never a hook's word.
    #[serde(skip)]
    pub on: Option<Box<(String, String)>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum Request {
    Register {
        session: SessionReg,
    },
    SetStatus {
        key: String,
        #[serde(default)]
        doing: Option<String>,
        #[serde(default)]
        name: Option<String>,
        /// Only an explicit rename may take an offline conversation's name and waiting mail.
        #[serde(default)]
        reclaim: bool,
    },
    /// From an agent's session (its key): it is about to edit `paths` (files or folders, relative to its folder or
    /// full paths) for `minutes`; or, with `let_go`, it lets go of them (of everything when none is named).
    Intend {
        key: String,
        #[serde(default)]
        paths: Vec<String>,
        #[serde(default)]
        minutes: Option<u32>,
        #[serde(default)]
        let_go: bool,
    },
    Who {
        #[serde(default)]
        me: Option<String>,
        #[serde(default)]
        filter: Option<String>,
        #[serde(default)]
        all: bool,
    },
    /// From an agent session: its key (or, for agents that reply through the CLI, its address or name).
    Send {
        /// Reuse for the same logical send, including after a lost response. Scoped to the sending session.
        #[serde(default)]
        idempotency_key: Option<String>,
        /// Local analytics only; never included in the peer message.
        #[serde(default, deserialize_with = "crate::usage::purpose")]
        purpose: Option<String>,
        from: String,
        to: String,
        body: String,
        #[serde(default)]
        reply_to: Option<String>,
        #[serde(default = "yes")]
        wake: bool,
        /// Also pop it up on the person's screen. With it, `to` may be your own user.
        #[serde(default)]
        notify: bool,
        /// Small text files carried in the message (the client reads them from the sender's paths).
        #[serde(default)]
        files: Vec<Attachment>,
    },
    /// A session's unread messages. With `peek` nothing is marked read: the client acknowledges with `Delivered`
    /// after showing the messages, so nothing is lost if it goes away first.
    Inbox {
        key: String,
        #[serde(default)]
        wait_secs: u64,
        #[serde(default)]
        peek: bool,
    },
    /// A session's unread messages, counted.
    Unread {
        key: String,
    },
    /// Asks this machine's person with a pop-up, for the session `key`, and waits (up to 10 minutes) for the answer.
    Ask {
        key: String,
        question: String,
        /// A teammate's message the question is about: shown with it, and sent the answer, signed.
        #[serde(default)]
        about: Option<String>,
    },
    /// A task act (`daemon/tasks.rs`, `Act`): for the session `key` (an agent, for its person), or for the person.
    Task {
        #[serde(default)]
        key: Option<String>,
        act: serde_json::Value,
    },
    /// Asks a teammate, a person, on behalf of the session `key`: its own person lets the question go first, then the
    /// teammate answers in words. Waits up to 10 minutes (src/daemon/askperson.rs).
    AskPerson {
        key: String,
        person: String,
        question: String,
    },
    /// The client gave up on this session's `Inbox` or `Ask` wait (the agent cancelled it): end it, and push what it
    /// was waiting for the usual way.
    StopWaiting {
        key: String,
    },
    /// The client injected these messages into its agent's conversation.
    Delivered {
        key: String,
        ids: Vec<String>,
    },
    /// The client couldn't push these messages into its agent's conversation (it knows no inbox for it): they stay
    /// unread.
    PushFailed {
        key: String,
        ids: Vec<String>,
    },
    /// An agent hook fired (`huddle hook`): keeps hook-only sessions alive and returns mail to inject.
    Hook(HookCall),
    /// For agents whose MCP calls carry no session id (Cursor, opencode): the hook-known session of this agent
    /// that is most likely making the call.
    Attach {
        agent: String,
        cwd: String,
    },
    /// For agents that give their MCP servers no session id, only their hooks (Gemini): the session id the hooks of
    /// agent process `pid` registered, if any.
    Linked {
        agent: String,
        pid: u32,
    },
    CreateTeam {
        name: String,
        person: String,
        /// The team's own relay, checked from this machine first: the same as `relays` with `own`.
        #[serde(default)]
        relay: Option<String>,
        /// Which relay the team uses (see `RelaySet`). Neither this nor `relay`: refused, saying the choice is needed
        /// (nothing is chosen for the person: there is no public relay to fall back to).
        #[serde(default)]
        relays: Option<RelaySet>,
        /// A Reason sign-in proof for this machine: then the name is the proof's.
        #[serde(default)]
        proof: Option<String>,
    },
    Join {
        ticket: String,
        person: String,
        #[serde(default)]
        proof: Option<String>,
    },
    /// Attach or refresh this machine's Reason sign-in proof.
    Proof {
        jws: String,
    },
    Invite {
        #[serde(default)]
        me: bool,
        #[serde(default = "day")]
        hours: u64,
    },
    Team,
    /// Local aggregate counters, read only by clients that opt into usage reporting.
    Usage,
    /// App-managed Antigravity sidecar subscribes to native delivery events on this connection.
    AntigravityAttach,
    /// Resolve an explicit native conversation only after its hook registered it.
    AntigravitySession {
        conversation_id: String,
    },
    /// Local delivery health, without message contents.
    Diagnostics,
    /// Delivery progress for this session's own outgoing messages; never returns their bodies.
    DeliveryStatus {
        from: String,
        ids: Vec<String>,
    },
    /// The team link, which anyone can use to join; `new` replaces it.
    Link {
        #[serde(default)]
        new: bool,
    },
    /// Remove a person (all their machines) or one machine from the team, once the person at this computer confirms it
    /// in Huddle's window. Replies `ConfirmStarted`.
    Remove {
        who: String,
    },
    Leave {
        /// Leave even if no teammate is online to hear it (they'll need to `huddle remove` this machine).
        #[serde(default)]
        force: bool,
    },
    /// Changes the team's relay choice for every machine of the team.
    SetRelay {
        /// The team's own relay, checked from this machine first: the same as `relays` with `own`. Neither this nor
        /// `relays`: refused (an older client's `relay default` asked for Reason's relays, which are not used any more).
        #[serde(default)]
        url: Option<String>,
        #[serde(default)]
        relays: Option<RelaySet>,
    },
    /// The team's relay on this computer (`huddle relay host`): `host` true starts it here (on `port`, reached by
    /// teammates at `address`), tests it from teammates' computers and, if one reached it (or `anyway`), makes it the
    /// team's relay; false stops it. Neither: what the team's relay is and whether it runs here. Replies text.
    OwnRelay {
        #[serde(default)]
        host: Option<bool>,
        #[serde(default)]
        port: Option<u16>,
        #[serde(default)]
        address: Option<String>,
        #[serde(default)]
        anyway: bool,
    },
    /// The key a relay server takes the team by (`huddle relay key`): the id of the computer that founded it; outside a
    /// team, this computer's (a team started here gets it). Replies text.
    RelayKey,
    /// This machine's id (its public key), kept from now on in `machine.key` if it was not yet (`huddle endpoint` in a
    /// fresh state folder). Replies text.
    Identity,
    /// Opens this person's page by a link to type or follow in a browser on another computer (a remote workspace, see
    /// `crate::workspace`): a one-use code for `/#c=CODE`, the port, and the outside address if one is set. `join` as
    /// for `PageOpen`. Replies `PageLink`.
    PageLink {
        #[serde(default)]
        join: Option<(String, String)>,
    },
    /// The team's projects, as this machine may see them.
    Projects,
    /// The project view for this machine's person (`crate::history::View`): sessions from `since` to `until` (ms;
    /// default the last 24 hours), and `session` in full when this person is in it. Replies `View`.
    View {
        #[serde(default)]
        since: Option<i64>,
        #[serde(default)]
        until: Option<i64>,
        #[serde(default)]
        session: Option<String>,
    },
    /// An action of the project view the daemon had no request for. Replies `ViewActed`.
    ViewAct {
        action: crate::history::ViewAction,
    },
    /// What history keeps here (`huddle history`), or (`clear`) deletes it now. Replies `history::Stats`.
    History {
        #[serde(default)]
        clear: bool,
    },
    /// Start a project with this machine's person as its owner.
    ProjectCreate {
        name: String,
        #[serde(default)]
        repos: Vec<String>,
    },
    /// Change a project this machine's person is an admin of.
    ProjectChange {
        project: String,
        #[serde(flatten)]
        change: crate::project::Change,
    },
    /// The 12-word code this machine and `person` compare to verify each other's machine keys.
    VerifyCode {
        person: String,
    },
    /// Ask the person at this computer, in a window this daemon shows, to confirm that `person`'s machines are the
    /// ones whose code they compared. `digest` is the one `VerifyCode` gave with the words that were compared. The
    /// reply is a ticket and the code the window asks for: only the window's answer records anything.
    VerifyStart {
        person: String,
        digest: String,
    },
    /// What came of a confirmation window started here, waiting up to `wait_secs` for it. Waiting confirms nothing.
    ConfirmWait {
        ticket: String,
        #[serde(default)]
        wait_secs: u64,
    },
    /// The request that once recorded a match on its own. Kept so older clients' requests still parse: it is always
    /// refused now, since any program running as this user could send it (DESIGN.md, "Confirming in person").
    VerifyConfirm {
        person: String,
        digest: String,
    },
    /// Drop this machine's record that `person`'s machines are verified.
    VerifyForget {
        person: String,
    },
    /// Ask the person at this computer, in a window this daemon shows, to give `to` the right `right` over a session
    /// of theirs here (`session`) or over every session of theirs in `project`, for `minutes`. Only the window's
    /// answer gives anything. Replies `ConfirmStarted`.
    GrantIssue {
        to: String,
        right: crate::grant::Right,
        #[serde(default)]
        session: Option<String>,
        #[serde(default)]
        project: Option<String>,
        minutes: u64,
    },
    /// The grants this machine holds: live ones, and with `all` those that ended in the last day. Replies
    /// `Vec<GrantInfo>`.
    Grants {
        #[serde(default)]
        all: bool,
    },
    /// Takes back live grants given by or to this machine's person: by id, by grantee, by right, or all of them.
    GrantRevoke {
        /// The grant's id, or its start. Named `grant` on the socket: a request's frame has an `id` of its own.
        #[serde(default, rename = "grant")]
        id: Option<String>,
        #[serde(default)]
        to: Option<String>,
        #[serde(default)]
        right: Option<crate::grant::Right>,
        #[serde(default)]
        all: bool,
    },
    Held,
    /// The person's own mailboxes here (`huddle mailbox`): listed, or one changed (`daemon/boxes.rs`).
    Mailboxes {
        #[serde(default)]
        change: Option<crate::boxes::BoxChange>,
    },
    /// Activity events this machine may show, after `after`, waiting up to `wait_secs` for one (`huddle watch`).
    ActivitySince {
        #[serde(default)]
        after: WatchCursor,
        /// With `after` at the start: only events from this time on (ms).
        #[serde(default)]
        since: Option<i64>,
        #[serde(default)]
        filter: ActivityFilter,
        #[serde(default)]
        wait_secs: u64,
        /// Also the content of sessions this machine's person holds a watch-full grant for (`huddle watch` without
        /// `--once`). While a connection asks so, this machine asks the grantors' machines for it. Older clients leave
        /// it out: metadata only.
        #[serde(default)]
        content: bool,
        /// Also the watching notices of this machine's person's sessions (`ActivityPage::watching`). Older clients leave
        /// it out and get none: they would not move the cursor past them, and would ask again at once.
        #[serde(default)]
        notices: bool,
    },
    /// What a hook read of a prompt or tool event, for the content ticket the daemon gave it (`HookReply::content`).
    /// Sent on only to grantees' machines that asked for it under a live watch-full grant; never stored. Replies null.
    HookContent {
        ticket: String,
        content: crate::grant::Content,
    },
    /// A summary of the activity this machine may show from `since` on, before `until` (None: now) (`huddle digest`).
    ActivityDigest {
        since: i64,
        #[serde(default)]
        until: Option<i64>,
        #[serde(default)]
        filter: ActivityFilter,
    },
    /// Searches what this computer keeps (activity, kept turns, kept messages) by words and narrowing (`huddle find`,
    /// the page's Find). Replies the same JSON as `GET /api/search`.
    Find {
        #[serde(default)]
        ask: FindAsk,
    },
    /// The approval requests waiting for this person's answer, and this machine's waiting for a teammate's. Replies
    /// `ApprovalsList`.
    Approvals,
    /// Opens an approval window on this computer for the request `id`, or the one with the earliest deadline. Only the
    /// window's answer allows anything. Replies `ApprovalOpened`; `ConfirmWait` waits on its ticket.
    ApprovalOpen {
        /// Named `request` on the socket: a request's frame has an `id` of its own.
        #[serde(default, rename = "request")]
        id: Option<String>,
    },
    /// Refuses the request `id`, with an optional note shown to the requesting agent. Replies what was done.
    ApprovalRefuse {
        /// Named `request` on the socket, as in `ApprovalOpen`.
        #[serde(rename = "request")]
        id: String,
        #[serde(default)]
        note: String,
    },
    /// Whether a tool call may run, from the approval gate's hook (`huddle gate-hook`). Replies `GateVerdict`; waits up
    /// to the call's budget for a teammate's answer.
    GateCheck(GateCall),
    /// The approval gate on this machine. Replies `GateShown`.
    GateShow,
    /// Sets the policy of one project: which tool calls in it wait for whose approval. Replies `GateShown`.
    GateSet {
        project: String,
        rules: Vec<String>,
        #[serde(default)]
        approvers: Vec<String>,
        #[serde(default)]
        wait_secs: Option<u64>,
    },
    /// Clears the policy of one project. Replies `GateShown`.
    GateClear {
        project: String,
    },
    /// Turns the gate off on this machine, or back on, with a row in the approval record. Replies `GateShown`.
    GateOff,
    GateOn,
    /// The whole approval record of this machine, with its signed head. Replies `approval::Bundle`.
    ApprovalExport {
        #[serde(default)]
        redact: bool,
    },
    /// The approval gate's and record's lines for `huddle doctor`. Replies `Vec<String>`.
    ApprovalDoctor,
    /// What `huddle doctor` asks of the daemon: its version, its network, teammates' machines, the hooks it has seen,
    /// and the confirmation window. Changes nothing; with `peer`, also dials that person's machines now (as the daemon
    /// does anyway) and says whether they answered. Replies `DoctorInfo`.
    Doctor {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        peer: Option<String>,
    },
    /// Approve (`release`) or drop held messages; no ids means all of them.
    Settle {
        #[serde(default)]
        ids: Vec<String>,
        release: bool,
    },
    Shutdown,
    /// Restarts the daemon to read changed settings, handing open pages over to the next one; answers with what the
    /// restart ends (live sessions, sessions teammates joined).
    Restart,
    /// Hosts a session of this machine's person (by activity id, address or name) while this connection lasts: guests
    /// with a live watch-full grant for it can join. Replies `HostedView`.
    Host {
        session: String,
    },
    /// Joins `host`'s session `session` (a label, or an activity id or a unique start of one) while this connection
    /// lasts. Replies `JoinedView`.
    JoinSession {
        host: String,
        session: String,
    },
    /// Joined-session rows after `after`, with the hosted sessions here and the join of this machine, waiting up to
    /// `wait_secs` for a row. Replies `JoinedPage`.
    JoinedSince {
        #[serde(default)]
        after: u64,
        #[serde(default)]
        wait_secs: u64,
    },
    /// Sends a line to the session this machine joined: a suggestion, or (Part B) a driver's prompt. Replies `JoinRow`.
    GuestSend {
        text: String,
        role: crate::joined::Role,
    },
    /// Releases the waiting suggestion or prompt with this code into the session: what `huddle turn` prints there.
    /// Replies `TurnText`.
    Turn {
        code: String,
        #[serde(default)]
        claude_session: Option<String>,
    },
    /// Drops the waiting suggestion or prompt with this code; its guest is told. Replies a line of text.
    Ignore {
        code: String,
    },
    /// Makes a guest of a session hosted here its driver: puts up a confirmation window, and gives the guest a drive
    /// grant over the session for `minutes` if it holds no live one. `direct`: its prompts go in without the host
    /// (Claude Code only). Replies `ConfirmStarted`.
    Pass {
        person: String,
        #[serde(default)]
        session: Option<String>,
        minutes: u64,
        #[serde(default)]
        direct: bool,
    },
    /// Takes the driver right back at once, with no window; `revoke` also revokes the guest's drive grant. Replies a
    /// line of text.
    Take {
        #[serde(default)]
        session: Option<String>,
        #[serde(default)]
        revoke: bool,
    },
    /// Clears the halt a take-back left on a Claude Code session of this machine, so its tool calls run again. Replies
    /// a line of text.
    Resume {
        #[serde(default)]
        session: Option<String>,
    },
    /// Starts a live session of a Claude Code session of this machine (`huddle live SESSION`): the checks, then the
    /// start window; once the host confirms it with the code, Claude Code starts and this connection is the bound view.
    /// For a session already live, the window binds this connection. `env`: the command's environment, held in memory
    /// to start Claude Code with; `program`: the `claude` it found. Replies `ConfirmStarted`.
    LiveStart {
        session: String,
        /// Start without binding this connection (an agent's MCP tool asked): the host binds a terminal later.
        #[serde(default)]
        unbound: bool,
        #[serde(default)]
        env: Vec<(String, String)>,
        #[serde(default)]
        program: Option<String>,
        /// Share the session with people who join only from now: none of its earlier turns is sent. An older CLI
        /// leaves it out: from the start, as the window says.
        #[serde(default)]
        from_now: bool,
    },
    /// The events of a live session after `after` (a host's session here, or this machine's live join), waiting up to
    /// `wait_secs` for one. The connection asking becomes one of the session's views. Replies `LivePage`.
    LiveSince {
        #[serde(default)]
        session: Option<String>,
        /// Only read: this connection does not become a view.
        #[serde(default)]
        peek: bool,
        after: u64,
        #[serde(default)]
        wait_secs: u64,
    },
    /// One action on a live session (`live::Action`). Replies `LiveActed`.
    LiveAct {
        #[serde(default)]
        session: Option<String>,
        action: crate::live::Action,
    },
    /// The live sessions here, this machine's live join, and processes a restart left. Replies a list of lines.
    LiveStatus,
    /// The turns from before this machine's live join that came from the host's machine, the oldest first, and what
    /// to say of them. Replies `LiveEarlierView`.
    LiveEarlier,
    /// Opens this person's page: a launch file for a browser (see `daemon::web`). `join`: a teammate's session (host,
    /// session) the page joins once it is open. Replies `PageOpened`.
    PageOpen {
        #[serde(default)]
        join: Option<(String, String)>,
    },
    /// What `huddle statusline` shows for one agent session of this machine (`agent`'s session `session_id`, as its
    /// hooks name it): whether the daemon sees it, who joined it, who drives and whether it is halted. Only reads.
    /// Replies `StatusLineInfo`.
    StatusLine {
        agent: String,
        session_id: String,
    },
    /// Working together: one act (`together::Act`, as JSON), taken only from a process no agent started. Replies the
    /// act's answer, `{"ok": ...}`.
    Together {
        act: serde_json::Value,
    },
    /// The strip (docs/together.md), once its `seq` is past `after`, waiting up to `wait_secs` for that.
    Strip {
        #[serde(default)]
        after: u64,
        #[serde(default)]
        wait_secs: u64,
    },
    /// `huddle answer`: answers the newest message that waits for this person (from the person `words` starts with,
    /// when it names one) with the rest of `words`. Replies with what happened, in words.
    AnswerWaiting {
        words: Vec<String>,
    },
}

fn day() -> u64 {
    24
}

fn yes() -> bool {
    true
}

/// `*`, `person/*` or `repo:<name>`, on any machine (`…@machine`): for a person at a terminal, never an agent.
pub fn is_group(to: &str) -> bool {
    let to = to.rsplit_once('@').map_or(to, |(s, _)| s);
    to == "*" || to.starts_with("repo:") || to.ends_with("/*")
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Frame<T> {
    pub id: u64,
    #[serde(flatten)]
    pub body: T,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Reply {
    pub id: u64,
    pub ok: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    /// A proven pre-dispatch send refusal, or a team failure (see [error_code]).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
}

impl Reply {
    pub fn ok(id: u64, result: Value) -> Self {
        Reply { id, ok: true, result: Some(result), error: None, code: None }
    }

    pub fn err(id: u64, e: anyhow::Error) -> Self {
        let error = format!("{e:#}");
        let code = match e.downcast_ref::<SendError>() {
            Some(send) => send.not_dispatched.then_some("send_not_dispatched"),
            None => error_code(&error),
        };
        Reply { id, ok: false, result: None, code: code.map(String::from), error: Some(error) }
    }
}

/// A send's failure phase comes from its side effects, never from its error text.
#[derive(Debug)]
pub struct SendError {
    pub cause: anyhow::Error,
    pub not_dispatched: bool,
}

impl std::fmt::Display for SendError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.cause)
    }
}

impl std::error::Error for SendError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        // Display already carries the cause's first message; keep the remaining chain without repeating it.
        self.cause.source()
    }
}

/// The failures a client acts on, by what the message says (as every build says it, a joiner hears an inviting machine's
/// own words): `same_account_needs_owner` when one of the person's own computers should let this one in, `name_taken`
/// when the name is someone else's in the team.
pub fn error_code(error: &str) -> Option<&'static str> {
    if error.contains(crate::team::SAME_ACCOUNT) {
        Some(crate::team::SAME_ACCOUNT)
    } else if error.contains("is already in this team") {
        Some("name_taken")
    } else {
        None
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "event", rename_all = "snake_case")]
pub enum Event {
    /// Inject `text` into the conversation of session `key`, then acknowledge with [`Request::Delivered`].
    Deliver { key: String, ids: Vec<String>, text: String },
}

/// A person's answer in an `ask_user` pop-up about a teammate's request, signed by the machine they gave it on: it
/// names the request, so it can't be passed off as the answer to another.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Approval {
    /// The request (a message id) and the session that sent it.
    pub about: String,
    pub asker: String,
    pub approver: String,
    pub approved: bool,
    /// What the person saw: the agent's question and the request.
    pub question: String,
    pub request: String,
    pub note: String,
    pub at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Message {
    pub id: String,
    /// The agent session it came from (`person/session`).
    pub from: String,
    pub from_agent: Option<String>,
    pub from_repo: Option<String>,
    /// The resolved recipient address.
    pub to: String,
    /// The address as the sender typed it, when it was a group (`*`, `repo:api`, `alex/*`).
    pub via: Option<String>,
    pub reply_to: Option<String>,
    pub body: String,
    pub wake: bool,
    /// Pop it up on the person's screen too (and, sent to your own user rather than a session, only that).
    #[serde(default)]
    pub notify: bool,
    pub sent_at: i64,
    /// A person's signed answer to the request this replies to (`ask_user` with `about`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub approval: Option<Box<crate::team::Signed<Approval>>>,
    /// Small text files that came with it. An engine from before files drops this field, so a sender only puts it on
    /// a message for a machine whose presence says it takes files.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub files: Vec<Attachment>,
    /// Where a person wrote it from on their page (a session, a turn of it), so that the one it goes to can open it with
    /// the rights they already have. An engine from before it drops this field.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub place: Option<MsgPlace>,
}

/// The place a message was written from: a session's activity id, and one of its turns.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MsgPlace {
    pub session: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub turn: Option<String>,
    /// Sent as an ask to join that session (the page's "Ask to join"): only then is it one. Never taken from the place
    /// alone. An engine from before it drops this field, and its message is a plain one.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub ask: bool,
    /// Sent when its writer opened the twelve words to compare with the one it goes to (the page's "Check that this
    /// is bob"): their page opens its own words for the writer beside it, so both see them at once. It carries no
    /// words, and comparing still goes through Huddle's window. An engine from before it drops this field.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub check: bool,
}

/// A small text file carried in a message.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Attachment {
    pub name: String,
    /// The text: on the wire, in the outbox and while held. Empty once it is saved in the recipient's inbox folder.
    #[serde(default)]
    pub content: String,
    /// Where it is saved on this computer: only in what the daemon tells its own clients, never taken from a peer.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Registered {
    pub name: String,
    pub address: String,
    pub unread: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Directory {
    /// Where the asking session, or this machine, stands with the team's projects.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scope: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub config_warning: Option<String>,
    pub team: Option<String>,
    pub person: String,
    pub machine: String,
    pub machines: Vec<MachineInfo>,
    pub sessions: Vec<SessionInfo>,
}

/// A project, for `project` and `who`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ProjectInfo {
    pub id: String,
    pub name: String,
    pub repos: Vec<String>,
    /// Each person with the names of their machines that are in it.
    pub people: std::collections::BTreeMap<String, Vec<String>>,
    pub admins: Vec<String>,
    pub owner: String,
    /// This machine is in it.
    pub mine: bool,
    /// Machines (`person/machine`) of people in it that are not: their person or an admin adds them again.
    pub left_out: Vec<String>,
    /// Each person in it, with whether this machine verified their machine keys (`huddle verify`). Older engines
    /// leave it out.
    #[serde(default)]
    pub keys: std::collections::BTreeMap<String, KeyCheck>,
}

/// Whether this machine verified a person's machine keys with `huddle verify`. Kept on this machine only.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum KeyCheck {
    /// This machine's own person.
    You,
    /// Every machine the person has now was verified, under this name.
    Verified,
    /// Not verified, or not by this machine. An engine that doesn't check keys says nothing, which reads as this.
    #[default]
    Unverified,
    /// The person was verified, and has a machine key since that wasn't: verify again.
    Changed,
    /// Every machine the person has now came in by an invitation this person made, or was verified, and at least one
    /// came in by an invitation (DESIGN.md, "Invitations"): words were never compared for it. It counts for watching and
    /// writing to Claude in the one session the invitation named, through the grants it gave, and for nothing else.
    Invited,
}

/// What `huddle verify <person>` shows: the code to compare, and the machines it covers.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct VerifyInfo {
    pub person: String,
    /// Twelve words, read as three groups of four.
    pub words: Vec<String>,
    /// The 64 hex digits the words come from. `VerifyStart` sends it back.
    pub digest: String,
    pub status: KeyCheck,
    /// This machine's person's machines the code covers, as `name (short key)`.
    pub mine: Vec<String>,
    /// The other person's.
    pub theirs: Vec<String>,
    /// This machine holds a mark for the person made before marks needed a confirmation window. It no longer counts.
    #[serde(default)]
    pub legacy: bool,
}

/// A grant as `huddle grants` shows it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct GrantInfo {
    pub id: String,
    pub grantor: String,
    pub grantee: String,
    pub right: String,
    /// The project's name (its id's start, if this machine knows no project by that id).
    pub project: String,
    /// The session's activity id, for a grant over one session.
    pub session: Option<String>,
    /// The session's name, where this machine knows it.
    pub label: Option<String>,
    /// The name of the machine the session runs on.
    pub machine: Option<String>,
    /// The grantee's machines that get it, as `name (short key)`.
    pub to: Vec<String>,
    pub issued_at: i64,
    /// When it ends on this machine.
    pub expires_at: i64,
    pub state: GrantState,
    /// Given by this machine's person.
    pub mine: bool,
    /// Who is using it now (filled in for watch-full).
    #[serde(default)]
    pub watching: Vec<WatchingInfo>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GrantState {
    Live,
    Expired,
    Revoked,
    /// Ended here because the team changed: the grantee or grantor left the project or the team.
    Void,
}

/// A grantee machine using a grant now, and since when.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WatchingInfo {
    pub machine: String,
    pub since: i64,
}

/// A confirmation window that is up on this computer: the ticket to wait on, and the code the requesting terminal shows
/// for the person to type into the window.
/// What `PageLink` gives.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PageLink {
    /// The page's port on this computer (`127.0.0.1`).
    pub port: u16,
    /// The one-use code, for `/#c=CODE` or the launch page's box.
    pub code: String,
    /// `[web] origin`, if set.
    #[serde(default)]
    pub origin: Option<String>,
    /// How long the code is good, in minutes.
    pub minutes: u32,
}

/// What `PageOpen` gives: the launch file to open in a browser, and the port the page is served on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PageOpened {
    pub file: String,
    pub port: u16,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ConfirmStarted {
    pub ticket: String,
    pub code: String,
    /// How long the window stays up.
    pub secs: u64,
    /// A sentence the asking terminal says before the code (going live: what people who join will see).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    /// On the page of a computer without a screen: no window, the person's passkey answers on this page of the relay.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub passkey: Option<PasskeyPage>,
}

/// The relay's confirm page for one confirmation. The page that opens it adds its own address to `url`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PasskeyPage {
    pub url: String,
    pub nonce: String,
    pub origin: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ConfirmState {
    /// The window is still up.
    Pending,
    Confirmed,
    Refused,
    /// No window could be shown.
    Unavailable,
}

/// The approval requests `huddle approvals` lists.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ApprovalsList {
    /// Waiting for this person's answer, earliest deadline first.
    pub inbound: Vec<InboundInfo>,
    /// This machine's, waiting for a teammate's answer.
    pub outbound: Vec<OutboundInfo>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct InboundInfo {
    pub id: String,
    /// The session's person.
    pub owner: String,
    /// The gate machine's name.
    pub machine: String,
    pub agent: String,
    pub label: String,
    pub tool: String,
    /// The first line of the call as shown, at most 80 characters.
    pub summary: String,
    /// The whole call as shown, every line (at most 4000 characters, with a mark saying what was cut): the page shows
    /// this, so what is approved is seen before Yes.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub whole: String,
    pub deadline: i64,
    /// How many windows were opened for it.
    pub opens: u8,
    /// The owner's session it is of (its activity id), as the request says.
    #[serde(default)]
    pub session: String,
    /// The guest who drives that session now, whose prompt made the call, as the gate machine says.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub driver: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct OutboundInfo {
    pub id: String,
    pub label: String,
    pub tool: String,
    pub summary: String,
    /// The whole call as shown (as `InboundInfo::whole`).
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub whole: String,
    /// The people asked.
    pub asked: Vec<String>,
    /// The people who hold approve over the session, but none of whose computers could be reached to ask.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub unreached: Vec<String>,
    /// The session's activity id.
    #[serde(default)]
    pub session: String,
    pub created_at: i64,
    pub deadline: i64,
}

/// An approval window that is up on this computer: the ticket to wait on, the code the terminal shows, and all of the
/// request, as the terminal shows it, with its hash (64 hex digits).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ApprovalOpened {
    pub ticket: String,
    pub code: String,
    pub secs: u64,
    pub id: String,
    pub text: String,
    pub hash: String,
}

/// What came of a confirmation window, with what to tell the person.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ConfirmStatus {
    pub state: ConfirmState,
    pub message: String,
    /// The person answered with the code: while still pending, Huddle is doing what was asked.
    #[serde(default)]
    pub answered: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MachineInfo {
    pub person: String,
    pub machine: String,
    pub endpoint: String,
    pub is_me: bool,
    pub online: bool,
    /// `direct` or `relay` while connected.
    pub link: Option<String>,
    pub rtt_ms: Option<u64>,
    pub last_seen: Option<i64>,
    /// The person is verified (it's per person, the same on each of their machines): a machine of theirs carries a
    /// Reason sign-in proof for their name, good now.
    #[serde(default)]
    pub verified: bool,
    /// This machine carries such a proof itself.
    #[serde(default)]
    pub has_proof: bool,
    /// Whether this machine verified the person's machine keys (`huddle verify`). Unrelated to `verified`.
    #[serde(default)]
    pub keys: KeyCheck,
    /// The machine announced itself from a Huddle from before teams were private: from its side it still uses
    /// Reason's relays and n0's address lookup, whatever the team chose. Updating Huddle there ends that.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub older_network: bool,
}

/// Which relay a team's machines use (DESIGN.md, "Relays"). There is no public one: a relay the team runs, or none
/// yet. In the signed team state it is the meta's `relay` (none: `None`), and it goes with the team link. As JSON:
/// `{"kind": "own", "url": "https://relay.example.com"}` or `{"kind": "none"}`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum RelayChoice {
    /// The team's own iroh relay: one of its computers, or a server it runs.
    Own { url: String },
    /// No relay yet: only computers that reach each other directly (the same network, or a VPN) connect.
    #[serde(rename = "none")]
    Direct,
}

impl RelayChoice {
    /// The relay as the team state holds it.
    pub fn url(&self) -> Option<&str> {
        match self {
            RelayChoice::Own { url } => Some(url),
            RelayChoice::Direct => None,
        }
    }
}

/// A relay choice as asked for: with `own`, `unchecked` keeps the relay even though it did not answer from this
/// machine (it is checked otherwise, and refused with `RELAY_UNANSWERED` if it does not answer).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RelaySet {
    #[serde(flatten)]
    pub choice: RelayChoice,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub unchecked: bool,
}

impl From<RelayChoice> for RelaySet {
    fn from(choice: RelayChoice) -> Self {
        RelaySet { choice, unchecked: false }
    }
}

/// How a refusal for a relay that did not answer begins: the guided setup offers to keep it anyway.
pub const RELAY_UNANSWERED: &str = "couldn't reach relay";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TeamInfo {
    /// The team's id, 32 hex digits (the Reason CLI and connector route by it).
    #[serde(default, rename = "team_id")]
    pub id: String,
    pub name: String,
    /// `name` again, under the name `team --json` gives it.
    #[serde(default)]
    pub team_name: String,
    /// The team's own relay; `None` for a team with none yet (its computers then connect only directly).
    pub relay: Option<String>,
    /// Whether this machine is on its relay right now (`None` while the network isn't up).
    #[serde(default)]
    pub relay_connected: Option<bool>,
    pub person: String,
    pub machine: String,
    pub machines: Vec<MachineInfo>,
    /// What this engine takes beyond what every version does (`files`), for local clients that pass such things on
    /// for others. Older engines leave it out.
    #[serde(default)]
    pub features: Vec<String>,
    /// Per-day totals of messages sent and received on this machine, returned to local clients on the socket: sent
    /// once the receiving machine took them, received once in a mailbox here (a held one once approved). For the days
    /// (UTC) from six before today to tomorrow that had any. Older engines leave it out.
    #[serde(default)]
    pub messages: Vec<DayCount>,
    /// The UDP port the network is on (`None` while it isn't up). Older engines leave it out.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub udp: Option<UdpPort>,
    /// In the answer to starting or joining a team: the daemon starts again for it, so a caller waits for the next one
    /// (`wait_exit`). An older engine, which always does, leaves it out.
    #[serde(default = "yes", skip_serializing_if = "std::ops::Not::not")]
    pub restarts: bool,
}

/// One thing that waited for the person here, as `huddle doctor` tells it: its kind, who it came from, when it began to
/// wait and when it stopped. Never what it said.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Waited {
    pub kind: String,
    /// The teammate it came from, where it came from one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from: Option<String>,
    /// The last letters of its id: two asks of one person are told apart by them.
    pub id: String,
    pub began: i64,
    /// None: it waits still.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ended: Option<i64>,
}

/// The daemon's side of `huddle doctor`.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct DoctorInfo {
    pub version: String,
    pub pid: u32,
    /// The program file this daemon was started from, and its modification time then (seconds since 1970): doctor
    /// compares it with the file on disk now, which an update replaces under a running daemon. Older engines leave it
    /// out.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub program: Option<(String, u64)>,
    /// The team's name, if this machine is in one.
    #[serde(default)]
    pub team: Option<String>,
    /// Whether the network runs (it runs only in a team).
    #[serde(default)]
    pub network_up: bool,
    /// The relays the network uses, each with whether it is connected now.
    #[serde(default)]
    pub relays: Vec<RelayState>,
    /// The team runs its own relay (without one, computers connect only directly).
    #[serde(default)]
    pub own_relay: bool,
    /// The direct addresses this machine has now (its own network interfaces): where teammates on the same network
    /// or VPN reach it.
    #[serde(default)]
    pub direct: Vec<String>,
    /// How the relays are reached: "directly" or "through the proxy at host:port".
    #[serde(default)]
    pub way: Option<String>,
    /// Local-network discovery (mDNS) is on.
    #[serde(default)]
    pub lan: bool,
    #[serde(default)]
    pub udp: Option<UdpPort>,
    #[serde(default)]
    pub machines: Vec<MachineInfo>,
    /// The last hook event of each agent on this machine.
    #[serde(default)]
    pub hooks: Vec<HookSeen>,
    #[serde(default)]
    pub window: Option<WindowCheck>,
    #[serde(default)]
    pub peer: Option<PeerProbe>,
    /// The approval gate's and record's lines (as `ApprovalDoctor`).
    #[serde(default)]
    pub gate: Vec<String>,
    /// Passkeys, as this computer sees them (`daemon::passkeys`). Absent from an older daemon.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub passkeys: Option<PasskeyDoctor>,
    /// When this daemon started (ms). Older daemons leave it out.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub started_at: Option<i64>,
    /// Each agent's sessions here now: how many have Huddle's MCP server connected (see `doctor::agents`).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub reach: Vec<AgentReach>,
    /// What waited for the person here in the last days, oldest first (`foryou-waited` in Huddle's folder). Older
    /// daemons leave it out.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub waited: Option<Vec<Waited>>,
}

/// One agent's sessions as this daemon holds them now: those whose MCP server (`huddle mcp`) is connected to it, and
/// those known only from their hooks whose program still runs. Counts and times only: no names, folders or prompts.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct AgentReach {
    /// As its hooks name it (`claude-code`, `codex`).
    pub agent: String,
    #[serde(default)]
    pub connected: usize,
    /// When the longest-connected of them registered.
    #[serde(default)]
    pub since: Option<i64>,
    /// Sessions whose hooks reach Huddle, whose program still runs, with no MCP server connected.
    #[serde(default)]
    pub hooks_only: usize,
}

/// What `huddle doctor` says of passkeys.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
pub struct PasskeyDoctor {
    /// This computer says it has no screen only its person reaches.
    pub no_screen: bool,
    /// The team checks passkeys.
    pub checks: bool,
    /// The confirm origin that counts now.
    pub origin: Option<String>,
    /// Why this computer cannot confirm with a passkey now.
    pub why_not: Option<String>,
    /// This person's passkeys that count.
    pub mine: usize,
    /// Computers of the team that run a Huddle that does not check passkeys.
    pub not_checking: Vec<String>,
    /// This computer's project changes that its teammates' computers do not count, with why.
    pub unconfirmed: Vec<(String, String)>,
    /// The team counts this computer as one with a screen that only its person reaches.
    #[serde(default)]
    pub screen: bool,
    /// Computers this one took out of the team that its teammates' computers do not count as out, with why.
    #[serde(default)]
    pub removals_unconfirmed: Vec<(String, String)>,
    /// Why teammates' computers do not take the relay this computer moved the team to, if they do not.
    #[serde(default)]
    pub relay_unconfirmed: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RelayState {
    pub url: String,
    pub connected: bool,
    #[serde(default)]
    pub error: Option<String>,
}

/// The last hook event of one agent here.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HookSeen {
    pub agent: String,
    pub event: String,
    pub at: i64,
    #[serde(default)]
    pub host: Option<HostHint>,
    /// Seen by this daemon since it started (else read from the activity log, which keeps no host).
    #[serde(default)]
    pub live: bool,
}

/// Which program would show a confirmation window, as the daemon (which shows it) finds it. No window is opened.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WindowCheck {
    /// zenity, kdialog, osascript, PowerShell, or a test's stand-in.
    pub helper: String,
    /// Where it was found, if it was.
    #[serde(default)]
    pub found: Option<String>,
    /// Why no window could be shown now; `None` when one could.
    #[serde(default)]
    pub not_ready: Option<String>,
}

/// One person's machines, dialed now for `huddle doctor --peer`.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct PeerProbe {
    pub asked: String,
    pub machines: Vec<PeerReach>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PeerReach {
    pub person: String,
    pub machine: String,
    pub reached: bool,
    /// `direct` or `relay`.
    #[serde(default)]
    pub link: Option<String>,
    #[serde(default)]
    pub rtt_ms: Option<u64>,
    /// How long it took to answer, or how long was waited.
    pub waited_ms: u64,
}

/// The UDP port direct paths come in on, and the one `port` in the config asked for, if any.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct UdpPort {
    pub port: u16,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fixed: Option<u16>,
    /// `fixed` couldn't be bound, so `port` is a random one.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub fell_back: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DayCount {
    /// `YYYY-MM-DD`, UTC.
    pub day: String,
    pub sent: u64,
    pub received: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LinkInfo {
    pub team: String,
    /// A page with the one command to run (the ticket rides in the `#fragment`, which never reaches the server).
    pub url: String,
    pub ticket: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InviteInfo {
    /// Four words, like `plum-tiger-lake-orbit`. For a team with its own relay, the long form (a code would need n0's
    /// address lookup to find this machine).
    pub code: String,
    /// The same invite as a long `hd1-…` string, for when the inviting machine will be offline.
    pub ticket: String,
    pub hours: u64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct HookReply {
    pub address: Option<String>,
    /// Messages to put in the agent's context, framed.
    pub text: Option<String>,
    /// Their ids, to acknowledge with `Delivered` once shown.
    #[serde(default)]
    pub ids: Vec<String>,
    /// Whether the hook should say who the session is on Huddle. `None` from older daemons.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub intro: Option<bool>,
    /// A one-use ticket for the event's content (`Request::HookContent`): only while a grantee watches the session
    /// under a live watch-full grant. Without it, the hook reads no content.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub content: Option<String>,
    /// Claude Code's post-tool hooks of a hosted session whose host took the driver right back: end the turn, for
    /// this reason.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub halt: Option<String>,
    /// Claude Code's prompt hook of a session whose host passed the driver right again after a halt: say so to the
    /// model, once (`additionalContext`). Older hooks ignore it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub notice: Option<String>,
    /// Claude Code's post-tool hook of a session that turned to a file a teammate's session holds: say so to the
    /// model (`additionalContext`). Older hooks ignore it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub heads_up: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SessionInfo {
    pub address: String,
    pub name: String,
    pub person: String,
    pub machine: String,
    pub agent: String,
    pub cwd: String,
    pub repo: Option<String>,
    pub branch: Option<String>,
    /// `busy`, `idle`, `live` (running, activity unknown) or `offline`.
    pub status: String,
    /// When `status` last changed (for `offline`: last seen), ms since epoch.
    pub since: Option<i64>,
    pub doing: Option<String>,
    pub tier: Tier,
    pub unread: u32,
    pub is_me: bool,
    /// The session's activity id, where its activity log has one: teammates who are told of the session get its
    /// activity too (the same projects decide both), so their pages can tie the two. Older engines leave it out, and
    /// ignore it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub activity: Option<String>,
    /// The name its activity goes by now (its label): a name someone chose is the label from then on, a title never
    /// is. Older engines leave it out, and ignore it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    /// It runs live, hosted from its person's Huddle (a live session of the page, or one hosted with `huddle host`):
    /// teammates whom its person lets watch it in full can join it now. Older engines leave it out, and ignore it.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub hosted: bool,
    /// Its person's Huddle runs it (a live session started or opened on the page): only its host's and its driver's
    /// prompts start its turns, so a message waits for its next turn and wakes nothing. Older engines leave it out.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub turns_only: bool,
    /// A request of its agent's waits for the answer of the people the project's rule names (its gate), until a time:
    /// everyone told of the session can see that it waits, and for whom. Older engines leave it out, and ignore it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub waits: Option<SessionWaits>,
    /// How its own machine hands it a message now (`now`, `pause`, `turn` or `inbox`, as `reach::Will`), told in
    /// presence so that teammates can say before writing when it will be read. Older engines leave it out: when is then
    /// unknown to them. Never trusted for more than words.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub takes: Option<String>,
    /// For whoever asked (`who`, `list_team`): when a message sent now would be read, and what they may do there.
    /// Worked out by the asking machine, never taken from a teammate's.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reach: Option<Reach>,
    /// What it holds now: files it is editing and what it said it is about to edit, each until a time (DESIGN.md,
    /// "Saying what one is about to edit"). Older engines leave it out, and ignore it.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub intents: Vec<Intent>,
}

/// A file, or a folder (its path ends in `/`), that a session is editing or said it is about to edit, relative to the
/// root of its repository. It only informs: nothing is locked.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Intent {
    pub repo: String,
    pub path: String,
    pub since: i64,
    pub until: i64,
    /// Said ahead; otherwise held because the session edited it.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub said: bool,
    /// When the session last edited it (held because it edited it); 0 for one said ahead.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub last: i64,
}

fn is_zero(n: &i64) -> bool {
    *n == 0
}

/// When a message sent now is read at a session, and what the one asking may do there, in words (`reach.rs`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Reach {
    /// `now`, `pause`, `turn`, `inbox`, `held`, `waits`, `offline`, `refused`, `none` (not on Huddle) or `unknown`.
    pub will: String,
    /// A few words for a column: "at once", "at its next step", "after bob passes it on".
    pub short: String,
    /// The sentence the page and agents read.
    pub words: String,
    /// What else they may do there (join it live), or why not, when there is something to say.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub may: Option<String>,
}

/// Who a session's waiting request is asked of, and until when it waits (the gate's deadline).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SessionWaits {
    pub people: Vec<String>,
    pub until: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SendResult {
    pub ids: Vec<String>,
    pub recipients: Vec<Recipient>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Recipient {
    pub address: String,
    /// `pushed`, `queued` or `inbox`.
    pub state: String,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Inbox {
    pub messages: Vec<Message>,
    /// The messages framed for an agent's context.
    pub text: String,
}

/// Where `huddle watch` is: the last event and overlap ids it has seen.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct WatchCursor {
    #[serde(default)]
    pub events: i64,
    #[serde(default)]
    pub overlaps: i64,
    /// The last content row (watch-full) and watching notice seen.
    #[serde(default)]
    pub content: u64,
    #[serde(default)]
    pub notices: u64,
}

/// Which activity to show: only sessions one project covers, only one person's, or only one session (by activity id).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ActivityFilter {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub person: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub session: Option<String>,
}

/// A search of what this computer keeps (`daemon/web/search.rs`): words, then narrowing. Every field may be left out.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FindAsk {
    /// Plain words, each to be found (a "quoted phrase" is one word); case is not told apart.
    #[serde(default)]
    pub q: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub person: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repo: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub branch: Option<String>,
    /// A file: its path, or the end of it (`login.rs`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
    /// A session's activity id.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub session: Option<String>,
    /// `turn` (what was asked and answered), `change` (what an agent did) or `message`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
    /// From and before, in ms.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to: Option<i64>,
    /// How many matches to answer at most (newest first): 100 when left out, 1000 at most.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit: Option<usize>,
}

/// One line of a joined session's views (`huddle host`, `huddle join-session`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct JoinRow {
    pub id: u64,
    pub at: i64,
    /// joined | left | refused-join | suggestion | prompt | receipt | driver | halt | note
    pub kind: String,
    /// The session's activity id.
    pub session: String,
    #[serde(default)]
    pub person: Option<String>,
    #[serde(default)]
    pub code: Option<String>,
    /// The input's text: only in the host's rows and in the guest's rows about its own inputs.
    #[serde(default)]
    pub text: Option<String>,
    #[serde(default)]
    pub state: Option<String>,
    pub note: String,
}

/// A guest of a hosted session.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct GuestInfo {
    pub person: String,
    pub machine: String,
    /// "navigator" or "driver".
    pub role: String,
    pub since: i64,
}

/// A guest's input waiting for the host.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Waiting {
    pub code: String,
    pub id: String,
    pub person: String,
    /// "suggestion" or "prompt".
    pub role: String,
    pub text: String,
    pub at: i64,
    pub state: String,
}

/// A session this machine hosts, as its host sees it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct HostedView {
    pub session: String,
    pub label: String,
    pub repo: Option<String>,
    pub agent: String,
    /// None: the host drives.
    pub driver: Option<String>,
    pub mode: String,
    pub epoch: u64,
    pub guests: Vec<GuestInfo>,
    pub waiting: Vec<Waiting>,
    pub halt: bool,
}

/// What `StatusLine` returns. Holds no prompt, no session name, no path: only what the status line shows.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct StatusLineInfo {
    /// This machine is in a team.
    pub team: bool,
    /// `live`: the daemon sees the session now (its hooks ran); `off`: its hooks say it is in a folder that is off;
    /// `unknown`: no hook of it has reached the daemon.
    pub seen: String,
    /// The session is hosted (`huddle host` runs for it).
    pub hosted: bool,
    /// The people who joined it, in name order.
    #[serde(default)]
    pub guests: Vec<String>,
    /// The guest who drives; None: the host does.
    #[serde(default)]
    pub driver: Option<String>,
    /// `forward` or `direct`, while a guest drives.
    #[serde(default)]
    pub mode: Option<String>,
    /// A take-back left a halt on it: its tool calls end the turn until `huddle resume`.
    pub halt: bool,
    /// Teammates with a computer online who are in a project of this session's repository (else in any project with
    /// this person), in name order; never their sessions or files. Older daemons leave these out.
    #[serde(default)]
    pub here: Vec<String>,
    /// That project's name, when there is one.
    #[serde(default)]
    pub project: Option<String>,
    /// What was written to this person and waits for them (not seen, not answered): read only, never marked read.
    #[serde(default)]
    pub waiting: Option<Waits>,
    /// What teammates or their agents wrote to this person's agents, held for the person to give or not.
    #[serde(default)]
    pub held: Option<Waits>,
    /// The guest who drives when the running turn ends (a pass asked while it ran). Older daemons leave it out.
    #[serde(default)]
    pub next: Option<String>,
}

/// Messages that wait, for a status line or footer: how many, who wrote them, and the newest's first words.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Waits {
    pub count: u32,
    /// Who wrote them, newest first, each once: a person by name, an agent as `bob's Claude Code`.
    pub from: Vec<String>,
    /// The newest one's first words, one plain line.
    pub first: String,
    /// The newest one was written to this agent (held only): `your Claude Code`.
    #[serde(default)]
    pub to: Option<String>,
}

/// What `JoinedSince` returns.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct JoinedPage {
    pub rows: Vec<JoinRow>,
    pub hosted: Vec<HostedView>,
    pub joined: Option<crate::joined::JoinedView>,
    pub cursor: u64,
}

/// The turns from before a live join, as the join view prints them.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct LiveEarlierView {
    pub session: String,
    /// The oldest first.
    pub turns: Vec<crate::live::EarlierTurn>,
    pub note: Option<String>,
    /// Nothing more is on the way.
    pub done: bool,
}

/// A page of a live session's stream.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct LivePage {
    /// `host`, `guest`, or `starting` (the start window was confirmed and Claude Code is starting).
    pub role: String,
    pub session: String,
    pub label: String,
    pub info: Option<crate::live::Info>,
    pub items: Vec<crate::live::Item>,
    /// The last item's number (or `after`).
    pub last: u64,
    /// Items before these that are no longer kept.
    pub not_kept: u64,
    /// The session ended and this page holds its last item.
    pub ended: bool,
    /// This connection was bound in a window; it acts while it is the newest bound view.
    pub bound: bool,
    pub acting: bool,
    /// Another view acts (a page of this person's that is open, or `huddle` outside the page): this one only watches
    /// because of it. False when no view acts, such as after the page that acted was closed.
    #[serde(default)]
    pub others_act: bool,
    /// A guest's page: the host's machine has said nothing for `live::LOST_AFTER_MS` while the session was live, so the
    /// connection to it counts as gone and nothing is sent.
    #[serde(default)]
    pub lost: bool,
    /// A guest's page: the host's computer does not answer now (`net::beats`); the link to it is not given up yet.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub quiet: bool,
    /// A guest's page: when this machine's join ended from here (the person left, or the last page holding it
    /// closed, `left_closed`), so the page says they left and when, not that a connection was lost.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub left_at: Option<i64>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub left_closed: bool,
    /// The session it was left for, when this person joined another.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub left_for: Option<String>,
    /// A guest's page: changes whenever earlier turns came from the host's machine, or what it said of them did, so
    /// the page reads the session again (`View::detail`).
    #[serde(default)]
    pub earlier: u64,
    /// A guest's page: what this person sent into the session and what the host's machine said became of each, as the
    /// join's rows have them (an input's row, then its receipts), so the page says it where it was written.
    #[serde(default)]
    pub mine: Vec<JoinRow>,
    /// A guest's page: the host's Huddle takes a waiting suggestion back out when its writer asks.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub takes_out: bool,
    /// A host's page: what a window of Huddle's that is up now asks about this session, when something other than
    /// this page opened it (an agent's tool, a command), so the page says that it waits and for what.
    #[serde(default)]
    pub window: Option<String>,
}

/// What came of a live action: a line, and the window it put up, if it needs one.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LiveActed {
    pub said: String,
    #[serde(default)]
    pub confirm: Option<ConfirmStarted>,
    /// The whole words of a prompt taken back from the queue: the views show it cut.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
}

/// What `huddle turn` prints into the session.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TurnText {
    pub session: String,
    pub label: String,
    pub text: String,
}

/// One activity event, as `huddle watch` shows it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ActivityRow {
    pub id: i64,
    pub machine: String,
    /// The session runs on this machine.
    pub mine: bool,
    pub person: String,
    pub label: String,
    pub agent: String,
    pub repo: Option<String>,
    pub session: String,
    pub seq: u64,
    pub at: i64,
    pub kind: String,
    pub tool: Option<String>,
    pub class: Option<String>,
    pub target: Option<String>,
}

/// Two sessions of different people that edited the same file in the same repository close together.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OverlapRow {
    pub id: i64,
    pub repo: String,
    pub target: String,
    pub a: Party,
    pub b: Party,
    pub at: i64,
}

/// One side of an overlap.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Party {
    pub person: String,
    pub label: String,
    pub machine: String,
}

/// What `ActivitySince` returns: events in id order, and the cursor to ask from next.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ActivityPage {
    pub events: Vec<ActivityRow>,
    #[serde(default)]
    pub overlaps: Vec<OverlapRow>,
    pub cursor: WatchCursor,
    /// Content of sessions this machine's person holds a watch-full grant for, while it asked for it.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub content: Vec<ContentRow>,
    /// Teammates starting and stopping to watch this person's sessions in full.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub watching: Vec<WatchingRow>,
}

/// The content of one event of a teammate's session, under a watch-full grant this machine's person holds. Kept in
/// memory only, while a `huddle watch` asks for it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ContentRow {
    pub id: u64,
    pub grant: String,
    /// The session's machine, and its person (the grantor).
    pub machine: String,
    pub person: String,
    /// The session's name and repository, from its activity event, or "?" before that arrived.
    pub label: String,
    pub repo: Option<String>,
    pub session: String,
    pub seq: u64,
    pub at: i64,
    pub kind: String,
    pub tool: Option<String>,
    pub prompt: Option<String>,
    pub command: Option<String>,
    pub input: Option<String>,
    pub output: Option<String>,
    /// Claude's reply at the end of a turn: only for a hosted session's guests.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reply: Option<String>,
}

/// A teammate started (`on`) or stopped watching this person's sessions in full, on this machine.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WatchingRow {
    pub id: u64,
    pub grant: String,
    pub grantee: String,
    /// The grantee's machine.
    pub machine: String,
    /// What the grant covers, as text.
    pub label: String,
    /// When it started or stopped.
    pub since: i64,
    pub on: bool,
}

/// What `ActivityDigest` returns: per person and per session, what their sessions did in a period, and the overlaps.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Digest {
    pub since: i64,
    pub until: i64,
    pub people: Vec<DigestPerson>,
    #[serde(default)]
    pub overlaps: Vec<OverlapRow>,
}

/// One person's sessions in a digest, with their totals.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct DigestPerson {
    pub person: String,
    pub prompts: u64,
    pub tools: u64,
    /// Distinct files (by repository and path) edited or written, across the person's sessions.
    pub edited_files: u64,
    pub sessions: Vec<DigestSession>,
}

/// One session in a digest.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct DigestSession {
    pub machine: String,
    pub label: String,
    pub agent: String,
    pub repo: Option<String>,
    pub first_at: i64,
    pub last_at: i64,
    /// Its end was logged in the period.
    pub ended: bool,
    pub prompts: u64,
    /// Tool calls: events of one call with several targets count once.
    pub tools: u64,
    /// Tool calls by class.
    pub by_class: BTreeMap<String, u64>,
    /// Shell calls by command kind.
    pub commands: BTreeMap<String, u64>,
    /// The 10 files edited or written most, with how many times: by count, then name.
    pub edited: Vec<(String, u64)>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Unread {
    pub count: u32,
    pub from: Vec<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn requests_with_an_id_of_their_own_read_back_through_a_frame() {
        // A frame's own `id` sits next to the request's fields, so no request may have a field called `id`.
        let req = Request::GrantRevoke { id: Some("01ARZ3".into()), to: None, right: None, all: false };
        let line = serde_json::to_string(&Frame { id: 7, body: &req }).unwrap();
        let back: Frame<Request> = serde_json::from_str(&line).unwrap();
        assert_eq!(back.id, 7);
        assert!(matches!(back.body, Request::GrantRevoke { id: Some(i), .. } if i == "01ARZ3"), "{line}");
        let req = Request::ApprovalOpen { id: Some("01MAAT".into()) };
        let line = serde_json::to_string(&Frame { id: 9, body: &req }).unwrap();
        let back: Frame<Request> = serde_json::from_str(&line).unwrap();
        assert!(matches!(back.body, Request::ApprovalOpen { id: Some(i) } if i == "01MAAT"), "{line}");
        let req = Request::ApprovalRefuse { id: "01MAAT".into(), note: "no".into() };
        let line = serde_json::to_string(&Frame { id: 10, body: &req }).unwrap();
        let back: Frame<Request> = serde_json::from_str(&line).unwrap();
        assert!(matches!(back.body, Request::ApprovalRefuse { id, .. } if id == "01MAAT"), "{line}");
        let req = Request::HookContent { ticket: "t".into(), content: crate::grant::Content::default() };
        let line = serde_json::to_string(&Frame { id: 8, body: &req }).unwrap();
        assert!(matches!(serde_json::from_str::<Frame<Request>>(&line).unwrap().body, Request::HookContent { .. }));
    }

    #[test]
    fn a_hook_names_its_codex_home_and_an_older_hook_leaves_it_out() {
        let old = serde_json::json!({"op": "hook", "agent": "codex", "event": "start", "session_id": "t1"});
        let Request::Hook(h) = serde_json::from_value(old).unwrap() else { panic!("a hook") };
        assert_eq!(h.codex_home, None);
        let new = serde_json::json!({"op": "hook", "agent": "codex", "event": "start", "session_id": "t1",
            "codex_home": "/work/.codex-b"});
        let Request::Hook(h) = serde_json::from_value(new).unwrap() else { panic!("a hook") };
        assert_eq!(h.codex_home.as_deref(), Some("/work/.codex-b"));
        // Without one, nothing new goes to an older daemon.
        let v = serde_json::to_value(Request::Hook(HookCall { codex_home: None, ..h.clone() })).unwrap();
        assert!(v.get("codex_home").is_none());
        // Nor an activity field when there is nothing to log.
        assert!(v.get("activity").is_none());
        assert_eq!(h.activity, None);
        // A hook's activity reads back as sent; an empty one (an event that is not a tool call) as an empty object.
        let input = ActivityInput { tool: Some("Edit".into()), targets: vec!["src/lib.rs".into()], on: None };
        let v = serde_json::to_value(Request::Hook(HookCall { activity: Some(input.clone()), ..h.clone() })).unwrap();
        assert_eq!(v["activity"], serde_json::json!({"tool": "Edit", "targets": ["src/lib.rs"]}));
        let Request::Hook(back) = serde_json::from_value(v).unwrap() else { panic!("a hook") };
        assert_eq!(back.activity, Some(input));
        let v =
            serde_json::to_value(Request::Hook(HookCall { activity: Some(ActivityInput::default()), ..h })).unwrap();
        assert_eq!(v["activity"], serde_json::json!({}));
        let Request::Hook(back) = serde_json::from_value(v).unwrap() else { panic!("a hook") };
        assert_eq!(back.activity, Some(ActivityInput::default()));
    }

    #[test]
    fn the_team_reply_names_the_team_by_id_and_name() {
        let t = TeamInfo {
            restarts: false,
            id: "00112233445566778899aabbccddeeff".into(),
            name: "vibes".into(),
            team_name: "vibes".into(),
            relay: None,
            relay_connected: None,
            person: "alex".into(),
            machine: "mbp".into(),
            machines: vec![],
            features: vec![],
            messages: vec![DayCount { day: "2026-10-20".into(), sent: 3, received: 1 }],
            udp: Some(UdpPort { port: 41641, fixed: Some(41641), fell_back: false }),
        };
        let v = serde_json::to_value(&t).unwrap();
        assert_eq!(v["team_id"], "00112233445566778899aabbccddeeff");
        assert_eq!((v["team_name"].as_str(), v["name"].as_str()), (Some("vibes"), Some("vibes")));
        assert_eq!(v["messages"], serde_json::json!([{"day": "2026-10-20", "sent": 3, "received": 1}]));
        // A reply from a daemon before these fields still reads.
        let old: TeamInfo =
            serde_json::from_value(serde_json::json!({"name": "vibes", "relay": null, "person": "alex",
            "machine": "mbp", "machines": []}))
            .unwrap();
        assert_eq!((old.id.as_str(), old.name.as_str()), ("", "vibes"));
        assert!(old.messages.is_empty());
        assert_eq!(v["udp"], serde_json::json!({"port": 41641, "fixed": 41641}));
        assert!(old.udp.is_none());
    }

    #[test]
    fn error_replies_carry_a_code_the_reason_cli_acts_on() {
        let reply = |m: &str| serde_json::to_value(Reply::err(7, anyhow::anyhow!(m.to_string()))).unwrap();
        assert_eq!(
            reply("'alex' is already in this team; join with another name (--as)"),
            serde_json::json!({"id": 7, "ok": false, "error": "'alex' is already in this team; join with another name (--as)",
                               "code": "name_taken"})
        );
        let same = "only one of alex's own computers lets this one in as alex (same_account_needs_owner)";
        assert_eq!(reply(same)["code"], "same_account_needs_owner");
        // Anything else, and every success, has none.
        assert_eq!(reply("this sign-in proof expired; sign in again").get("code"), None);
        assert_eq!(serde_json::to_value(Reply::ok(7, serde_json::json!(1))).unwrap().get("code"), None);
    }

    #[test]
    fn send_codes_follow_the_typed_phase_and_preserve_the_error_chain() {
        for not_dispatched in [true, false] {
            let cause = anyhow::anyhow!("disk full").context("saving receipt");
            let text = format!("{cause:#}");
            let error: anyhow::Error = SendError { cause, not_dispatched }.into();
            assert_eq!(format!("{error:#}"), text);
            let reply = serde_json::to_value(Reply::err(7, error)).unwrap();
            assert_eq!(reply["error"], text);
            assert_eq!(reply.get("code").and_then(Value::as_str), not_dispatched.then_some("send_not_dispatched"));
        }
        // A send failure cannot acquire a team or retry code from text in an underlying error.
        for text in ["send_not_dispatched", "alex is already in this team", crate::team::SAME_ACCOUNT] {
            let error = SendError { cause: anyhow::anyhow!(text), not_dispatched: false };
            let reply = serde_json::to_value(Reply::err(7, error.into())).unwrap();
            assert_eq!(reply["error"], text);
            assert_eq!(reply.get("code"), None);
        }
        assert_eq!(Reply::err(7, anyhow::anyhow!("send_not_dispatched")).code, None);
    }
}
