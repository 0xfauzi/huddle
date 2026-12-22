# Huddle's page: specification

Agreed by the owner on 2026-12-22, and copied here from the owner's design files as built in step 2 of "Live sessions"
(DESIGN.md). Where the build had to differ, the text below says so in a **Built:** note, and the last section lists every
difference with its reason. The page is `src/web/` (served by `src/daemon/web.rs`); `huddle page` opens it.

The reference page (`page/index.html` in the owner's design files, with sample data, a foot bar only for the prototype,
and its own check scripts) decides layout, type, colour, words and motion; it is not in this repository. Where this text
and the reference differ, this text decides. A rule that cannot hold is changed openly, with the reason in DESIGN.md.

## The idea
- Each person is a strand of ink in their own colour. Colour never means anything but a person. The driver's strand is thick and in the middle; the others lie beside it; strands cross where driving changes hands. Black is only for what waits for the person looking.
- Four levels: Project, Session, Turn, File. Moving between them keeps the strand on the screen and moves it to its new place.
- Something moves only when something happened. Nothing moves while the page is idle. Under reduced motion nothing moves.

## Project
- Project names in the header (only projects this person is in), with the number of live sessions of the others. Then one line of people with what they may do in plain words.
- One drawing of the day: every session is a strand on the same clock, from its real start to its end or to now. A vertical line marks now. The name, one line of text and the agent and computer sit where the strand begins.
- What a strand may show: for a session this person hosts or takes part in, who drove and when. For any other session only what Huddle already shares: one thin strand in the host's colour that swells where activity was, and changed files. Never the prompts, commands, output or drivers of a session the person is not in.
- The line of text is the status a session set with `huddle status` if there is one, else the latest prompt (own or joined sessions), else the changed files. The branch goes on the small line after the agent.
- Messages: a line leaves the sender's strand in the sender's colour and joins the receiver's. Not yet delivered: it stops short with an open ring. Held: it stops at a black bar. Pointing shows the text and its reply; a click opens the conversation. The number under a session opens the same by keyboard. Only messages sent or received by this person's own sessions. The word is "Given to dana's Codex", never "read".
- Sessions that write to each other lie next to each other. The order is set when the page opens and does not change by itself; new sessions are added at the end.
- At the right, level with each session: what waits for this person, or what is true now.
  **Built:** a teammate's session that is live cannot be told from one that is not (the `live_state` broadcast to
  every machine with a grant is not built), so "Join" is offered on every running session of a teammate who gave this
  person watch-full in the project.
- One panel at the right for the one open thing: a conversation with a box to write in, a person's access, or the go-live code. On a narrow window it goes below.
- Added to the reference (built): when something that waits for this person is outside the visible part, the header shows one black button, for example "2 wait for you", that scrolls to the first. It goes when nothing is hidden.
- Earlier days: a list under the drawing. Empty project: one sentence that says what to do.

## Session, Turn, File
As in the reference: columns are turns, rows are files; the request hangs from the cut in the strand; the box to write in stands where the next turn will be; a long session folds older turns. Changed lines come from the history step (see below); where a turn has none, say so in words and do not draw zero.

## Rules that hold whatever the drawing does
- Only the host answers the agent's permission requests. The command or change is shown whole. Hidden, control and direction-changing characters are marked where they are. If it scrolls, Allow stays off until the end was shown. Too large to show: deny only.
- Allow and Deny ignore presses for 700 ms after a request appears or changes (a choice), and the daemon refuses earlier answers. An answer carries the request's id and the hash of what was shown. No key answers a request, and focus never moves to it by itself. No "always allow".
- Text being written is never lost: not on a change of driver, a lost link or a refusal. The button says what sending does. After a change of driver it does nothing for 700 ms.
- Anything that gives more rights (going live, letting someone drive, granting, approving for a teammate) is confirmed in the window Huddle opens, never by the page alone. Anything that takes rights back works at once.
- Passing on or refusing a held message, and answering an agent's question, need a bound page (the code was typed). The existing window for an agent's question stays and the first answer counts.
  **Built:** each of these opens its own window with the message or question in it, and the page shows that window's
  code; the page holds no standing right for them. A binding is per live session ("Let this page act").
- A guest's text starting with / or !, or with a word starting with @, is refused before sending, with the reason beside the box.
- Everything from a person, an agent or a tool is put in as text, never as HTML. Links are not made clickable.
- Every tab may watch, stop, take back and end; the newest bound tab acts.
  **Built:** a host page opened for a session that is already live shows "Let this page act"; pressing it opens the
  window (it is not opened by itself, so that a reload does not use up one of the three windows in 10 minutes).
- The security of the web server is as in DESIGN.md "The web server" and requirement R5. The reference uses style attributes and fonts inside the file: the built page may use neither. Set styles through element.style or classes, and serve the fonts as files.

## Type and words
- Host Grotesk and Spline Sans Mono, from `page/host.woff2` and `page/mono.woff2` and the corrected hyphen font inside the reference. Before embedding them check each licence, including whether a changed font may keep its name, and add the notices. Report the added size.
  **Built:** `src/web/host.woff2` (20,296 bytes), `src/web/mono.woff2` (36,476 bytes) and `src/web/hyphen.woff2` (876
  bytes, taken out of the reference's inline data and served as a file). All three are under the SIL Open Font License
  1.1 (`src/web/OFL.txt`, and NOTICE). The hyphen font is a modified Host Grotesk; its name table calls it
  "HuddleHyphen", not "Host Grotesk", and none of the three name tables declares a Reserved Font Name.
- Plain words. Never "driver right", "epoch", "grant" or "forward mode" on the page. No emoji, no em dashes. Names are written as people write them.
- Sizes and colours as in the reference, light and dark after the system setting. Visible focus everywhere. Real buttons, labels and headings; finished messages, new requests and driver changes are announced once.

## What Huddle must keep for this page (the history step)
Only on this person's own computer, only for sessions they host or take part in, for 30 days (a choice; one setting changes the number, 0 keeps nothing, one command deletes it now), files readable by this user only:
- turns: who, when, prompt, the agent's last reply, tools used with worked or failed, requests and who answered;
- changed files and changed lines per turn, from git snapshots before and after the turn, with a separate index and object folder so that the person's repository is never changed. Measured earlier: 23 ms median in Huddle's own repository, 84 ms median with 50,000 files, 1.8 s the first time. Ignored files are not seen; what the person edits by hand during a turn is counted with the agent's changes: the page says "changed during this turn". Files the redaction rules hide stay hidden. No git repository: no lines, and the page says so.
- messages to and from this person's own sessions, with their stage. Today the text is dropped after delivery or a day after reading: change README and DESIGN where they promise that.
- Nothing kept here is ever sent to another computer because of this step. (Changed later, by the owner's decision: a guest who joins a live session gets its earlier turns kept here; see "Earlier turns of a guest" below.)

## Checks
At 1440, 1280, 1100, 720 and 400 wide, light and dark, as host and as guest: every state of the reference, compared with it by picture; labels never overlap; a day with 41 messages and one with twelve sessions; a 300-line command; hidden characters; a 200-character word; markup in every text; text arriving while the pointer is over Allow; a driver change while typing; a session of 2,000 turns; no redraw while idle; the longest frame of each transition, measured.


## Data for the drawings (phase 9)

What the screens read beyond the routes in DESIGN.md, "The page's actions". Every field is additive; nothing that
existed changed shape. Times are ms since the epoch (UTC): the page cuts days on its own clock. Each route keeps the
checks every page route has. Where Huddle does not know something it says `null`, never a guess. Nothing about work
in a repository no project of this person's (shared with its owner) lists appears, in a list or in a count.

- `GET /api/team/days` (`src/daemon/web/days.rs`): `{now, from, keep_days, cut, sessions: [{id, person, machine,
  agent, label, start, end, last_at, project, together, with?}]}`. Every session the activity log holds
  (`activity.keep_days`, 14 by default); `from` is the later of now minus those days and the log's oldest row. A
  teammate's session is listed only if a project this computer and that session's computer are both in lists its
  repository now (the log is held to the projects as they stand, whatever it was given before); `project` is the first
  such project by name. This person's own sessions are listed with the first of their projects that lists the
  repository, or `null`. `end` is `null` only while it runs: no end event after its start, its computer online, and
  an event in the last hour (a choice); else its last event. `together`: `[[from, to], ...]`, the stretches this
  person and `person` were both in the session, from the join and leave marks history keeps of a live session this
  person joined as a guest (empty when there are none, and for this person's own sessions). `with`, on a live session
  this person hosted: `[{person, together}]` for each person who joined it. Sessions history kept that the log no
  longer has are listed from history. At most 20000 sessions, the latest, with `cut: true`.
- `GET /api/view`: each session also has `overlaps: [{file, session, person, at}]`: for each file another person's
  session also changed (`also_changing`), that session's activity id, its person, and when the overlap was found (the
  later of the two changes); only where this person may see the other session. At most 50 a session.
- `GET /api/folders`: also `ran: [{folder, repo, sessions: [start ms]}]` and `since`: each folder this computer's
  sessions ran in (those of `sessions_ran_in`, and those known from the activity log), with the repository its events
  name (`null` outside a git repository) and when each of its sessions in the last 14 days started. The folder is kept
  with the session's activity id from this version on (`activity_sessions.cwd`, on this computer only); a session
  only its hooks knew, from before, has no folder and is not here.
- `GET /api/team`: also `window: {ok, why}` (whether Huddle's window can open on this computer now, from the check
  `huddle doctor` runs, which opens no window; `why` in plain words when it cannot), `version`, `app` (Huddle's entry
  is in this person's applications) and `os` (`mac`, `windows`, `linux`).
- `GET /api/people`: each computer also has `compared` (whether this computer compared words that cover that
  computer's key as it is in the team now; `null` for this person's own) and `compared_at` (when, from the record of
  the comparison; `null` when not compared). `last_seen` of a teammate's computer is kept across a restart (written
  when its link closes, and every 5 minutes while it is up), so a computer offline since before Huddle started still
  has a time, at most 5 minutes early; one never seen has `null`.
- `GET /api/record/rows?days=N` (1 to 366; 0 or none: all) or `?since=ms`: `{count, since, from, cut, rows: [{id, at,
  person, where, repo, tool, summary, asked_here, answer, by, note}]}`. One row per request this computer's record
  holds: asked by an agent here (`asked_here: true`) or asked of this person. `answer`: `allowed`, `refused`,
  `timeout`, `no-approver`, `busy`, `withdrawn`, or `null` while it waits; the first ending counts. `summary` is the
  first line of the call as the window showed it, at most 80 characters (`null` in a copy without inputs). `count`
  and `since` cover the whole record. At most 2000 rows, the latest, with `cut`. A `days` that is not a number is 400.
- `GET /api/licence`: `{text}`, the fonts' licence (`src/web/OFL.txt`).

Not here, because another part builds it: the relay (`team.relay`, the `relay` field of `POST /api/team/start`,
`POST /api/relay/test`), from the relay work on its own branch.

## Where the build differs, and why

- **Names of sessions.** A session with no name (one known only from its hooks) is shown as its agent and the last four
  characters of its id, for example "Claude Code 4yse".
- **Messages in the drawing.** Only messages to or from sessions with a Huddle name (an agent session with Huddle's MCP
  server, or a terminal mailbox) have an address; messages between a person's terminals have no strand to join and
  show only in the conversation panel of a session they belong to.
- **Codex.** Built in step 3 (DESIGN.md, "Built in step 3"): the host's page of a live Codex session is the reference's
  "codex" state ("Write in your Codex terminal", no box for prompts, "You can also answer in your Codex terminal" under a
  request). Beyond the reference: a request Huddle leaves to the terminal shows with no Allow or Deny and says so; a
  command still running after a stop is said under the state; settings that got looser show as "Nothing is sent now";
  a turn typed in the terminal is marked "in the terminal"; and "Let drive" gives way to "Cannot drive" with the reason
  while Codex does not run Huddle's gate hook.
- **Stop, while a request waits.** "Claude is working" does not show then: it is not working. "Stop Claude" is under the
  request, so that nothing cuts the black shape.
- **Ask to join.** Offered on a running session of a teammate who has not given this person watch-full, if the session has
  a name. It opens the talk box with "Please ask dana whether I can join this session." for this person to change or
  send: it goes to that session's agent, as any message does, and gives no right. The host gives access from their own page.
- **A teammate's request for approval.** "Open the window" opens the approval window and shows its code and the request's
  hash; only that window answers. A request too long for the window to show whole is left to
  `huddle approvals answer`, which shows all of it. The request is drawn on a session only if that session is the asking
  person's.
- **Waits with no strand.** A held message, question or request whose session is not in the day (for example, one whose
  agent has closed) shows above the drawing.
- **Where a strand ends.** This person's own Claude Code session that is no longer open ends at its last event, even
  if it never said that it ended. A teammate's session of that kind cannot be told from an open one, and runs to now.
- **The talk box.** "Let it finish first" and "Also show it to" in the reference have no daemon action behind them
  (`ViewAction::Write` takes the address, the text and a reply id), so the built box has the text and Send only.
- **Earlier turns of a guest.** A guest's page shows the session from its start: the turns the host's computer kept
  from before it went live (who, when, the prompt, the last reply, the tools with worked or failed, the changed file
  names with line counts, each tool's command or input as the live stream shows it, which for a file tool is the text
  it wrote; no snapshots, so no diff and no file level for them), then the live stream. The host
  chooses "from its start" or "from now" in the "Not live" box; the window says it again. When none were kept, or the
  host shares from now, or the host's Huddle is older, the guest's page says so above the drawing.
- **2,000 turns.** Drawn by the same folding code as the reference, but not checked with a real session of 2,000 turns:
  the test's sessions are made by hook calls, and 2,000 of them did not fit in a test of about a minute.
- **When Huddle restarts.** Starting, joining or leaving a team, a new relay and a folder change restart Huddle on this
  computer. An open page comes back by itself on the next one, with a one-use code it was handed on its stream (DESIGN.md,
  "The page before a team, and across a restart"); while it waits it draws nothing new, and its screen reader line says
  "Huddle on this computer is starting again." and then "Huddle is back.". `huddle stop` still stops, and the page shows
  that Huddle stopped, as before. The screens for starting and joining are not built yet.
- **Actions under the screens.** The requests the team, project, rights, gate, record and computer screens need are
  built (DESIGN.md, "The page's actions"); the screens are not drawn yet. Whatever gives someone more goes through
  Huddle's window, one window for several such changes; taking away is at once.
- **Opening without a terminal.** Huddle is in the person's applications (a `Huddle.app`, a Start menu shortcut, a
  .desktop file), and the macOS menu bar icon has "Open Huddle"; each does what `huddle page` does. When the page
  cannot open, a message of the system's says why, since no page can (DESIGN.md, "Opening Huddle without a terminal").
  The installers open the page at the end. The page's words still name commands in places; those are not changed yet.
