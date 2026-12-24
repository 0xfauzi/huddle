# Huddle, every screen (phase 9 design)

Prototype: `design/index.html`, one file of about 313 KB, with the fonts inlined and no requests to other hosts. It is the
phase 8 prototype (p8/design10/site/index.html) with a layer on top: `src/a-core.js`, `b-team.js`, `c-computer.js`,
`d-start.js`, `e-rest.js` and `src/p9.css`, joined by `src/build.py`. The foot bar list "New screens" holds 83 states. Each
opens directly with `index.html?p9=STATE`. Without `?p9` the page is phase 8 as it was. `before.html` is the previous version,
kept for the before pictures.

All names, times, keys, words, codes and counts are sample data. Where a number is a Huddle default it says so.

Pictures: `design/final/`, 2x pixel density. `01-` to `08-` are the story in order. `p1-` to `p5-` are before and after
pairs at 1440x900 for the five REQUIRED CHANGES. `x-` are more states, narrow widths and dark mode.

The sections below "The screens" were written for the first version. Where they disagree with the second version below,
the second version is right.

## Second version: what changed and why

### Review findings

- **Guests see a live session from its start.** Built since the first version (commit cd33e9e on claude/phase-9): the
  host's computer sends the kept turns to a guest who joins with watch-full. `arrive` folds the earlier turns into one
  column ("Three earlier turns", Unfold them), labels each strand, and marks where you joined. `arrive-none` is the host
  who chose "from now on".
- **This computer** is its own page (`computer`), one screen at 1440x900: agents on the left, four daily sentences, Health in
  one line and "Less often" links on the right. Rare settings open as sections (`more`, `setting-restart`, `relay-test`,
  `history-clear`, `record`, `record-check`, `health-all`). Measured at 1440: the section was 1752 px tall and the page 2782 px;
  now the page is 772 px.
- **agents-code**: the code now sits on the acme strand where the agents join it. Measured: the code's bottom edge was at
  1173 px (below the fold at 900), now 383 px.
- **join-read** now says only what a link holds: the team name and up to three computers to ask. It draws three grey
  unnamed fibres. Who is in acme shows once you are in.
- **join-offline** has no retry loop, because the daemon does not have one: "Try again" and "Tried at 14:21". The words
  say the link names three computers and none answered.
- **Compare dates**: verify::Record keeps no date. The ring is now drawn at the end of the strand without a date, with
  "Words compared" in the right column. A date would be new daemon data.
- **second-done and proj-panel** now agree. A computer counts as the person's in a project when a computer of theirs
  already in the project let it in (project.rs person_machines). alice-studio-2, let in by alice-laptop with four words,
  counts. bob-studio, which joined with the team link, does not, and proj-panel draws it as a dotted waiting fibre with
  "Let bob-studio in" (code L8QC).
- **Held or delivered**: the sample now says "held for you" for everyone, and eli is the one exception, delivered. This is a
  chosen sample; the daemon default is deliver (config.rs Inbound, Policy::Accept).
- **Dead ends**: a script clicks no buttons but lists every visible button or link without an action, in all states. The
  only one left is "Starting acme", which is a status, not a button to press. New screens for the missing ones:
  `record` (the approval log, today and yesterday), `record-check` (check a copy someone sent you), `folders` (folders kept
  off the network, with a list of folders your sessions ran in), `relay-test`, `join-agents` and `join-compare` for the person
  who joins, `second-agents`, agent toggles on `start-done`, `new-session-folder`.
- **Untrue claims removed**: no "page opens without a terminal"; no "open Huddle from your applications" except where
  Huddle is installed as an app (see daemon work); the menu bar sentence shows only on a Mac; `stopped` words depend on the OS
  and do not say Windows restarts Huddle.
- **Start headlines** are one per step: Name the team. Starting acme. Huddle is starting again. Huddle did not come back.
  The link is for acme. Joining acme. No one in acme answered. You are in acme. And so on.
- **The panel** no longer covers This computer (a separate page now). When a panel is open the drawing narrows so nothing
  sits under it, and the other strands and labels dim.
- **Sideways scroll**: none at 1440, 720 or 400 in any state, light or dark (measured).
- **The Team tree** keeps its curves at 720 and 400. The facts move to a list under the tree.
- **Tree crossing**: people are ordered depth first by who let them in, newest first, so no branch crosses a strand.
  Labels have one anchor, after the branch and above the strand. The "Someone new" thread is short and starts from the
  lowest strand. `team-20` draws a 20 person team.
- **join-done**: eli's strand comes from above, touches alice's (who let eli in) and runs below. The next steps sit on the
  strand, above the fold.
- **Project panel**: people are strands that join the project's bundle; a person being added is dotted.
- **arrive**: wider columns, paths do not break mid-word, every strand labelled, the "before" rule spans its stretch.
- **Codex**: "No Codex session has reached Huddle yet. If you have run Codex since connecting it, type /hooks there and
  trust Huddle's two entries." This says what Huddle sees, not a guess about what is unfinished.
- **Contrast**: measured with a script on all 83 states at 1440, 720 and 400, light and dark. "Someone new" and found agents
  are at least 4.5:1. Dimmed text uses the grey ink at full opacity: 3.30:1 on white (light mode). Only exceptions: the
  "Prototype:" controls (they are not part of the design) and the page behind the `stopped` bar, which is faded on purpose.
- **Small text**: the new screens have no text under 14 px except "5 people" (13 px, phase 8's header) and the
  prototype controls. The phase 8 project day still has 13 px texts; not mine.
- **First day**: `team-first` and `computer-first`. Folder choice for a new session: `new-session-folder`.

### The weakest three, improved in this round

1. **`left` and `first` at 400**: the strand was a short hook. Now the strand is longer and the fork labels are smaller.
2. **`start-restart` and `start-fail`**: the strand now ends in a cut with a waiting ring that pulses (not with reduced
   motion); when Huddle did not come back the ring is replaced by a dotted thread.
3. **`arrive` at 720 and 400**: more earlier turns fold at narrow widths (4 at 720, 5 at 400), so the columns that remain
   are readable. Also the This computer agents at 400: Codex text no longer runs into the join curve.

## Where screens live

The page stays one place. The zoom line at the top gains one level on the left: **Team, Project, Session, Turn, File**.

- **Start** (no team on this computer) is a bare page with no zoom line. Your strand comes in from the left and forks:
  "Start a team" or "Join a team". When there is a team, Start never shows again, unless you leave.
- **Team** is new. It is "right now" with two weeks behind it: one row per person on one clock. Left of a fine line, the
  13 days before today (weekend days half as wide); right of it, today from 08:00 to now; then the names. Each person is one
  thread that swells where they worked in a project you share and carries your colour underneath on days you were in one
  session together. Today the thread swells along that person's sessions, and the people in your session braid as in a
  phase 8 session (the driver thick). Messages land on what they reach; a file two sessions change is a stitch with its
  name beside it. Black is only what waits for you. The right column is a name with one grey phrase; "Ask to join" and
  "Take back" show on hover and focus, not as a button on every row. With 20 people rows are one line and fall into here,
  here with nothing in your projects today, and away.
  Under the drawing: **This computer** (agents, how Huddle behaves here, health, the approval record, leave, take off).
- **Project** (phase 8's day) gains "New project" in the header, the project's repositories under its people, and the project
  panel (people, computers not in yet, repositories, the rules before an agent acts, end the project). A new session starts
  from a row at the foot of the day. "This week" sits above "Earlier".
- **Session** gains the guest's arrival: the whole session from its first turn, with a dashed mark where you joined.
- One right-hand panel, as in phase 8, holds whatever is open: a person, invite, compare words, give access, the project.
  Opening one dims the other strands so the one you are dealing with stands out.
- When Huddle stops, a bar comes over whatever page is open; the page fades behind it.

No tabs, no cards, no settings dashboard. Settings are sentences with the changeable words underlined.

## Rules for every action

- **More rights go through Huddle's window.** The page asks the daemon, the daemon opens its own window on that computer
  and shows a four-character code (K7QM, 4R2X and so on in the prototype); the person types the code there and confirms.
  The page shows the code large, in mono, with "Type this code into the window Huddle opened." and Cancel. This is
  phase 8's rule, kept. The page never grants by itself.
- **Fewer rights happen at once**, with an in-page "are you sure" for anything that cannot be undone: a short block with a
  black rule on its left, a black button that says exactly what happens, and an outlined button to keep things as they are.
- When no window can open (no desktop session; `compare-nowin`), the page says so and names the command that does the same
  in a terminal. This is the only place a command appears as an instruction.
- Requests that restart the daemon (CreateTeam, Join, SetRelay, Leave, folder changes, stop) end the page today
  (measured for init in MAP.md). The design assumes the daemon will either not exit for these, or the page will reconnect
  by itself. The prototype draws the second: a cut strand and "Huddle is starting again ... This page comes back by
  itself." If it does not come back in time, "Huddle did not come back" with what to do.

## The screens

Each entry: state name in the prototype, what it shows, the actions, the daemon request behind each (from MAP.md; "new"
means there is no such request today), and the words.

### 1. First start, no team

| State | Shows | Actions and requests | Words |
|---|---|---|---|
| `first` | Your name on an underline; your strand forks into two dotted paths. Hovering a choice inks its path. | Start a team, Join a team (no request yet) | "Nobody else is here yet." "Huddle lets your team's coding agents and people work in the same sessions. Start a team and send the link, or join a team someone sent you." |
| `start-name` | The upper path is inked; the team name is typed large where it ends. | Start the team: `CreateTeam`. "Join a team instead". | "Name the team" "Teammates see it. Your computer is the first in it." |
| `start-working` | Button turns to "Starting acme". | none | |
| `start-restart` | Your strand is cut and waits. | none; the page reconnects | "Huddle is starting again on this computer, to join the network as acme. This page comes back by itself." |
| `start-fail` | The cut stays, faint. | Try again; Open the health check | "Huddle did not come back." with the next step |
| `start-done` | Your strand with a dotted thread for "Someone new". The team link with Copy. Then "Connect your agents". | Copy the link: `Link`. Four words for one person instead: `Invite --code`. Connect these: setup apply (new, in the daemon), through a window. | "acme has started." "Only you are in it. Send the link to the people you work with, then connect your agents." "Anyone with it can join acme, so send it privately. They see names and computers, nothing more, until a project includes them." |
| `agents-code` | The window code for connecting agents, with the list of files that change. | Cancel | "Type this code into the window Huddle opened." |
| `agents-done` | What is connected and the one step left in Codex. | Open the team | "One step is left in Codex: type /hooks there and trust Huddle's two entries." |

The agents list: each agent found on this computer, the files connecting it changes (for example
`~/.claude/settings.json and ~/.claude.json: adds Huddle's tools and hooks`), "Keep Huddle running" (the background service),
and agents found but left out ("Found. Left out: press to include."). Gemini CLI says it needs `/permissions trust`.

### 2. Join a team, and a second computer

Each step has its own headline. Your strand (pink, as eli) waits with an open ring; once the link is read the team shows as
a bundle of four strands with a dotted "you?" slot; joining, your strand curves into the bundle.

| State | Headline | Actions and requests | Other words |
|---|---|---|---|
| `join-paste` | "Join a team." | the field reads the link as it is pasted (new: read a link without joining) | "Paste the link someone sent you, or four words from a teammate or from your other computer." |
| `join-read` | "acme, started by alice." | Join acme as eli: `Join`. Not now. | "Four people and six computers. Joining shows you to them and them to you. Nothing else is shared until a project includes you." |
| `join-joining` | "Joining acme." | none (restart) | "Your strand goes in through alice-laptop." |
| `join-done` | "You are in acme." | Connect (agents), Compare (words with alice), Open the team | "Nothing is shared yet: a project decides who sees whose sessions. Ask alice, bob or dana to add you to one." |
| `join-bad` | "That is not a team link." | | "This looks like a chat link. Open the message it came from and copy the hd1- link inside it." |
| `join-old` | "That link was replaced." | | "Ask alice for the new link." |
| `join-used` | "Those words were used." | | "These were used, or their 24 hours are over. Ask bob for new ones." |
| `join-taken` | "acme has an eli already." | a second name field; Join acme as eli-r | "If that eli is you on another computer, use four words from that computer instead of the link." |
| `join-other` | "This computer is in northwind." | Leave northwind and join acme: `Leave` then `Join`. Stay in northwind. | "Joining acme takes it out of northwind: northwind's people stop seeing it, and you leave its projects." |
| `join-offline` | "acme does not answer yet." | keeps trying | "The link reaches alice-laptop first, and it is offline. Huddle keeps trying while this page is open; you can also ask alice to open their computer, or someone else in acme for four words." "Last tried 14:21. Trying again." |
| `second` | "Add this computer to acme." | Join as alice: `Join` with an `Invite --me` code | "Type the four words that your other computer showed. This computer joins as you, not as a new person." |
| `second-done` | "This computer is in acme." | Connect Claude Code, Open the team | "It is one of alice's computers now. Your projects let it in." |

### 3. Team

| State | Shows | Actions and requests |
|---|---|---|
| `team`, `team-first`, `team-two`, `team-20`, `team-joined` | Rows on one clock: 13 days, then today, then the names (see Where screens live). Waits at the top right, each a black rule, a sentence and one button. Find a person (20 people), Invite someone, This computer, level with the clock. | Click a name or a session name: open that person or session. Reads `Team`, `Who --all`, the activity log (14 days), session rosters and status lines, messages, grants and who let whom in. |
| `team-bob` | Panel: bob's computers, each with Take out (`Remove` of one computer, at once); the 12 words; "What you gave bob" and "What bob gave you" with Take back / Drop (`GrantRevoke`, at once); Give bob more. | |
| `compare`, `compare-code`, `compare-nowin`, `compare-done` | The 12 words large in mono, numbered; your computers and their keys; theirs. "They all match": `VerifyStart` + `ConfirmWait`, window. "They do not": what to do. With no window: the command to run instead. Done: the ring of your colour draws itself around carol's strand. | |
| `give`, `give-code` | A sentence: "Let eli [watch in full] in [payments-api], [every session], for [2 hours]." Give: `GrantIssue`, window. Length is capped by `grants.max_hours`, default 8. | |
| `offline` | dana is offline since 11:40: what waits for dana (a grant, a request), and that it is delivered when dana is back. | |
| `remove`, `removed` | "Take carol out of acme?" "carol's computers stop reaching yours and carol leaves every project. To come back carol needs the team link, so make a new one if carol has it." `Remove`, at once. After: the strand ends with a cut. | |
| `invite`, `invite-new`, `invite-friend` | The team link with Copy and "Make a new link" (`Link --new`, at once: the old one stops). Four words for one person (`Invite --code`; "works once, within 24 hours, while this computer is online"; 24 is the default). | |
| `invite-me`, `invite-me-words`, `invite-me-joined` | Another computer of yours: `Invite --me`, window first (it lets a computer in as you). Then the words, and a dashed fibre waiting on your strand; when the computer joins the fibre draws in. | |

### 4. This computer (under the Team drawing)

| Part | Actions and requests | Words |
|---|---|---|
| Header | none | "alice-laptop, key 4F2A 91C0. Huddle runs in the background and starts when you log in." |
| Agents | Each found agent is a row. The line beside it is that agent's last 14 days on this computer, from the activity log: a mark for each day a session ran. An agent whose setup is not finished has a dotted line and an open ring, and its text is black. Agents found but not connected have no line and a Connect button. Connect: setup detect and apply in the daemon (new), window, with the list of files it changes. | "Sessions on 11 of the last 14 days. Teammates in your projects see them." "Not finished: Huddle sees no Codex sessions yet. In Codex, type /hooks and trust Huddle's two entries." "Not found here: ..." |
| How Huddle behaves here | Sentences with the changeable words underlined; settings read and write are new (`Config::save` moves into the daemon). Sharing more goes through a window (`setting-raise`); sharing less is saved at once (`setting-saved`); the relay restarts Huddle (`setting-restart`: window, then the cut strand). | "Messages from teammates' agents to yours are [held for you]." "Teammates see [the last folder and the branch] of where your sessions run." "Claude Code sessions started without Huddle are [not shown] to teammates." "Huddle [looks] for teammates on this local network." "Sessions in [~/personal] stay off the network." "Access you give lasts at most [8] hours." "Keep what sessions did for [14] days, at most [50000] events. Two sessions are changing the same file when they touch it within [120] minutes." "Keep the turns of sessions you were in for [30] days, on this computer only." "When two computers cannot reach each other directly, they go through [Huddle's test relay]." "Teammates reach this computer on [any free port]. A debug log is [not written]." "Huddle shows in the menu bar: [yes]." (On a Mac.) The numbers shown are Huddle's defaults. |
| Health | Check again: `Doctor` with its checks moved into the daemon (new). Problems are black bars, fine checks grey dots, checks that could not finish open rings. Put them back: setup apply, window. Try to reach a teammate: `Doctor --peer`. Test the relay. Save the report. | "Checked 14:21. Two problems, one check that could not finish." "Claude Code lost Huddle's hooks. Something rewrote ~/.claude/settings.json at 11:02." |
| The record of approvals | Read, Save a copy, Save a copy without commands and paths: `ApprovalExport`. Check a copy someone sent you: new (the offline check runs in the CLI today). | "112 requests asked and answered on this computer since 2 Nov, each signed." |
| Foot | Leave acme: `Leave`, at once with "are you sure", then the Start page as `left`. Take Huddle off this computer: setup remove in the daemon (new), at once with "are you sure". About line. | "Leave acme on this computer?" "Take Huddle off this computer?" "Huddle comes out of Claude Code and Codex and stops starting when you log in. This page closes. Your team stays on this computer, so setting Huddle up again brings it back as it was." "Huddle 0.1.0. Type: Host Grotesk and Spline Sans Mono, SIL Open Font License 1.1." |

### 5. Projects

| State | Shows | Actions and requests |
|---|---|---|
| `proj-none` | "You are in no project yet." "A project shares the sessions of some repositories with some people. Make one, or ask someone in acme to add you to theirs." | Make a project; Open the team |
| `proj-new` | Name, repositories (from those seen in this computer's sessions, or typed owner/name), people to add. | Make it: `ProjectCreate` (at once: only the maker is in it). Adding people: `ProjectChange{add}`, window. |
| `proj-made` | The empty day of a new project and its panel. | "Nothing ran in billing today. Start an agent in acme/billing and its session shows here." |
| `proj-panel`, `proj-add`, `proj-repo` | People with Take out / Take back (at once); "Not in yet: bob-studio, a new computer of bob's." Let it in (window); Add eli (window, P6JR); Let someone change the project (window); repositories with Take out (at once) and Add a repository (window). | `ProjectChange` |
| `gate`, `gate-loosen` | "In payments-api, [changes and commands] wait for [dana or bob] to say yes. A call waits up to [5 minutes], then it is refused." (5 minutes is the default; the range is 30 s to 9 min.) Stricter: `GateSet`, at once. Looser, other approvers, turning it off here: window (W3LC). "On this computer the rules are on. Turn them off here": `GateOff`, window. The daemon must write the agents' settings files (new). | |
| `proj-end` | "End payments-api?" `ProjectChange{archive}`, at once. | |
| `new-session` | A row at the foot of the day: "New session. Start [Claude Code] in [~/code/payments]. Live from the start, so that bob and carol can join." Start it: a new `LiveStart` in a folder, window (Q5NA). | |
| `week` | "This week": one line per day with small strands, a sentence of counts and the most changed file, and Open the day. `ActivityDigest`. | |
| `refuse` | Next to "Open the window": a note field and Refuse. `ApprovalRefuse` with a note, at once. | "Refused. dana's agent got your note." |
| `approver-offline` | "Waits for dana's approval ... dana is offline since 11:40. bob may answer too. If no one does by 14:25, it is refused." Ask bob. | |

### 6. Session: a guest arrives in a live session that already has turns

| State | Shows |
|---|---|
| `arrive` | The whole session from 09:04: each turn as a column (who asked, when, the question, what the agent said), the braid of who drove (alice thick, carol joining at 10:12 and driving at 13:05), and the files each turn changed. A dashed mark in your colour where you joined at 14:20; your strand starts there with an open ring and draws in. Right: "You joined at 14:20. Everything from 09:04 is here, from alice's computer." Your suggestion box. Who is in the session, level with their strands. |
| `arrive-getting` | The columns are grey bars while the turns arrive. "Getting the six turns before that from alice's computer." |
| `arrive-none` | "Six turns ran here before you came. alice's Huddle keeps none of them, so only what happens from now on shows." "alice keeps turns for 0 days. That is alice's choice, on alice's computer." |

At 400 wide the turns scroll sideways, the newest in view.

**This needs a daemon change and the owner's decision.** Today a guest sees only what happens after they join. To show the
session from the start, the host's Huddle must send the turns it keeps to a guest who joins with watch-full (a new request,
for example "send the kept turns of this session to this joined guest"). This changes the phase 8 rule "Nothing kept here is
ever sent to another computer". The design limits it to: guests who joined the session, with watch-full, only that session,
only what the host keeps (the host's own `history.keep_days`). `arrive-none` is what a guest sees when the host keeps
nothing.

### 7. Everywhere

| State | Shows |
|---|---|
| `stopped` | A bar over the page: your strand frays. "Huddle on this computer stopped at 14:22." "Nothing reaches this page now. If Huddle runs in the background, it starts again by itself and this page comes back with it. If not, open Huddle from your applications." Try now. "Looking for it every few seconds." |
| `stopped-back` | "Huddle is back." "This page is live again." It fades. |

When Huddle is not running at all the page cannot open. That case needs a native message from the operating system side
(the menu bar icon or the app launcher). It is described here and not drawn.

## Daemon work this design needs (summary)

New or moved: setup detect, apply and remove in the daemon; settings read and write; doctor checks in the daemon; writing the
agents' gate settings; reading a link without joining (local: the link holds the team name and keys); LiveStart for a new
session in a folder; the approval record's offline check; a window for every raising request the socket gives today without
one (project add, repo, admin; invite --me; gate off, clear and looser set; resume; host). Web routes as listed in MAP.md.
The page must survive or reconnect after a daemon restart.

Also new for this version: an app entry (a Mac app, a Start menu entry, a .desktop file, and "Open Huddle" in the menu bar
icon, which today offers only Copy team link and Hide menu bar icon) so that "Open Huddle" is true. A restart of the daemon on
Windows after it stops. A date for each compare, if the owner wants dates on the rings. Sending kept turns to a guest is built
(cd33e9e).

## Changes the owner asked for after the first version (MAP.md, "REQUIRED CHANGES")

All six done. Pictures in `final/`:

- 1, This computer on one screen, rare settings out of the way: `p1-before-this-computer`, `p1-after-this-computer`.
- 2, the lines beside agents (days with sessions in the last 14, curving into this computer's strand):
  `p2-before-agent-lines` (the rough first version), `p2-after-agent-lines`.
- 3, Connect your agents on the strand, code visible at 1440x900: `p3-before-*`, `p3-after-*`.
- 4, headlines true for each join step: `p4-before-join-read`, `p4-after-join-read`, `p4-after-join-done`.
- 5, less small grey text on Team and in panels: `p5-before-team`, `p5-after-team`, `p5-before-person-panel`,
  `p5-after-person-panel`. Measured with the same script: 21 texts under 14 px on Team before (28 with the panel), 0 after.
- 6, no gendered pronouns: kept.

## What I am least sure about

1. **Ring without a date** for compared words. It says "you compared" but not when. If dates matter, the daemon must keep them.
2. **Many windows.** Every raising change goes through a window with a code. Making a project for five people may be several
   codes in a row. Batching was not designed.
3. **The prototype injects into the phase 8 page.** The real page will need the screens built into page.js.
4. **`team-20`** fits on one screen with one-line rows; a team of 50 was not drawn.
5. **The folder list for a new session** (`new-session-folder`) is laid out right-aligned under the session row at 1440; it
   reads, but it is the least finished screen.

## What I did not check

- Nothing on macOS, Windows or a Linux desktop: only headless Chromium on Linux. Clipboard, downloads and the page's CSP
  were not tested; buttons that copy or save do nothing in the prototype.
- No daemon or web route was run or changed. I made no changes in the repository.
- The dead-end check lists buttons with no action; it does not click through every path.
- Keyboard use and screen readers were not tested beyond labels on fields and aria-pressed on the agent toggles.
- Dark mode was measured for contrast in all states but looked at only for Team and This computer at 1440.
- The narrow phase 8 project day (not mine) has overlapping labels at 400 wide; not changed.

---
## CHANGE AFTER APPROVAL (owner, 2026-12-22): "don't get lazy with the screens. Even the team one looks a little lazy"
The Team drawing (the family tree) is NOT approved any more. It is being redesigned in ../design3/. Do not spend time polishing the tree: build what surrounds it (panels, actions, words) and leave the drawing itself in one replaceable function. The same bar holds for every other screen: a strand must carry true information or not be there; no label may cut a strand; no broken dashes; nothing that reads as a form or a status list.

Owner's choice for Team (12:36): "right now", from ../design3/b-now/. It is being finished in ../design3/full/ and replaces the family tree.

### Done in full/ (Team, "right now")
The family tree is gone from every state. All Team states, panels included, now draw rows on one clock (src/b-team.js).
- History placement: three were tried and looked at (final/x-team-of-20.png: left of each row, chosen;
  final/x-history-b-beside-name.png: beads at the end of each name line, which reads as a table and leaves the away rows
  empty; final/x-history-c-panel-only.png: only in a person's panel, which empties the lower left again). The panel keeps a
  larger strip of the same two weeks for each person.
- Words on the drawing are placed against a map of the ink: a session's status line stops before any line that crosses it
  and drops when it does not fit whole; the changed file's name takes the first free gap beside its stitch.
- 20 colours chosen for distance in light and dark together (tools/pal2.py).
- Pictures: final/05-team.png and final/x-team-*.png replaced; final/p5-*team* and p5-*person-panel* removed (they showed the tree).

### Done in full/: every other new screen held to the Team drawing
Each changed screen was shot at 1440 before (before3.html) and after (index.html), then checked at 720 and 400 and in
dark. Pictures in final/: q-before-STATE.png and q-after-STATE.png for each state below (2x), plus
q-after-start-done-400, q-after-join-done-400, q-after-computer-720, q-after-proj-new-400 and q-after-*-dark.
The story pictures 01-first, 02-agents-code, 04-join-done and 06-this-computer were made again.

**One grammar for all of them (src/f-ink.js, used by c-computer.js, d-start.js, e-rest.js and b-team.js).**
- `clock9(x0,x1,{t0,hist,gap})`: the Team clock. It has 13 days of history (one cell a day, weekend cells narrower), a gap
  line, and then today from 08:00 to now (14:20). It returns X(time) for today and XD(day) for history.
- `axis9(box,c,y)`: the labels "9 Dec", every Monday, the hours and the black "14:20". A label is skipped when it would
  touch another one.
- `lines9(g,c,y0,y1)`: the hairline at now and at the gap. They are not dashed.
- `thread9(g,c,y,{col,hist,today,stop})`: one ribbon, the same as a Team row. History days are beads, and today's
  sessions are swellings whose width follows the turn count. After `stop`, the thread goes on as a grey hair
  (var(--life)): Huddle saw nothing more, which is not the same as "did nothing".
- `settle9(x1,y1,x2,y2)`: the one curve that leaves a strand and settles on a row. Every branch on every screen uses
  it, so all the joins have the same shape.
- `repoDraw(W,mode,rows,o)`: a group of threads, one per repository or folder, with a pressable mono label on the left.
  In mode 'project' the chosen threads bend after now into one strand (or into an open ring at `o.slot`). In mode
  'none' they stop at now. `o.one` makes it a choice of one.
- `admit9(items,slot)`: your own hair from 2 Nov to now. Each person or computer you let in leaves it on the day they
  came (a dot there, the name and date at the end of its row), newest on top so that no branch crosses another. An
  open ring at the end of your hair is the next one.
Rules that all of these keep: black is only for what waits for you (.tm-wait: black rule, sentence, one button). Grey
hair means "known, quiet". An open ring means "expected, not yet". A cut mark means "a limit". A label never sits on
a strand: it sits on the line before a strand starts or after it ends.

**What was lazy, and what is drawn now.**
| Screen (state) | Lazy before | Now |
|---|---|---|
| This computer (computer, computer-first) | "8 DecToday" labels collided; dashed agent lines that said nothing; text ran into the next row; pill buttons in the rows | Each agent is a thread on the Team clock with its real 14 days of sessions (activity log). The connected threads bend into one knot, "alice-laptop, this computer". Codex is a hair from the day it was connected to an open ring at now, because no session has reached Huddle since; its one step is in black. Gemini and opencode have no thread, only a grey name and "Found here. Connect". "Not found here" is one line below. |
| Connecting agents (agent-connect, agents-code, agents-done) | Dotted lines hung in the air; Codex text overlapped Gemini | agent-connect: Gemini's hair comes in grey, ends in an open ring, and the window code sits under it. agents-done: each fibre starts right after the agent's name, runs along the name line and joins the acme strand. It is drawn in once, which is the only motion here, because something did happen. Codex stops short in an open ring until its hooks are trusted. |
| Health (health-problems) | A list of checks, form-like | One sentence ("Checked 14:21. One problem waits for you."), the problem as a black .tm-wait with "Put them back", and one grey sentence for what is not a problem (dana-desktop is offline). On the Claude Code thread above, the thread stops at 11:02 with a black bar and goes on grey: from that point its sessions did not reach Huddle. |
| Less often (more, setting-restart, history-clear) | A form page with an empty right half | Each group is a row: the sentences on the left and a drawing on the right. What this computer keeps is a ruler of 60 days with three threads (what sessions did, turns you were in, the record of approvals). Each thread has a cut mark at its limit and follows the inputs as they change. The network is a drawing: alice-laptop connects directly to bob-mbp and eli-laptop, and to bob-studio and carol-linux through a ring labelled "Huddle's test relay" (or "your team's relay"). dana-desktop, which is offline, is a grey hair. |
| The record of approvals (record) | A table with colour dashes that meant nothing | A 50-day thread that swells with the requests of each day. The two days shown are inked, the rest are grey. Each row's mark is a line in the colour of the person who asked. It ends in a dot in the colour of whoever said yes, in a cut for a refusal, or in an open ring for no answer. |
| First start (first, start-name, start-fail) | The name sat on a form underline; the fork was dotted | The name is typed on your strand, and "Your name. Teammates see it." sits under it. The two paths are grey hairs that ink on hover. start-fail uses a grey hair, not dots. |
| Start and join (start-done, start-words) | Dotted lines in mid-air; the link broke over two lines; a prototype note overlapped the strand | The agents join the strand "acme since 14:18, alice-laptop". "Someone new" is a grey hair from the strand to an open ring, then the link on one line with Copy. At 400 the connect button sits under the agents and their fibres run down the right edge, so nothing crosses the text. |
| Being in (join-done, second-done, join-compare, join-agents) | Flat lines that said nothing | "In acme": the clock runs from 2 Nov to today. Each computer is a fibre that starts on the day it joined (who let whom in). Offline computers end in an open ring at the time they were last seen. A person's fibres meet at the name. Your strand comes in now from above, touches the computer that let you in (a small ring), and settles on your row; on a second computer it settles into your own row. No sessions are drawn: no project is shared yet. |
| No project (proj-none) | An empty page | Your own sessions on this computer, one thread per repository, all stopping at now. Only you see them. "Make a project of acme/billing" sits beside the drawing. |
| New project (proj-new) | A form with an empty right side | The same threads. The repositories you press bend into one project strand, and the name is typed on that strand. Under it: "Only you are in it until you add people." and the button "Make billing". |
| New session, the folder (new-session-folder) | A right-aligned list of chips | The folders your sessions ran in, each a thread of those sessions on the same clock. The one you press bends into the open ring of the new session. "or type the full path" sits below. |
| Invite (invite, invite-friend, invite-me) | Three headings, each with one button | The team link: your hair, with bob, dana and eli branching off on the days you let them in, and an open ring "someone new" at the end. Four words: your hair and one open ring ("one person, once"). Another computer of yours: alice-studio branching off on 20 Nov, and a ring "joins as you" in your own colour. |

**Left alone, because they already meet the bar:** the guest arrives (arrive), stopped and stopped-back, the compare
panel (large numbered words, a sentence for each side), the person panel (the strip of 14 days from Team), give access
(one sentence with picks), rules (gate: sentences, not a form), and the project panel (the people bundle). join-read,
join-offline and join-joining kept their layout, with dots replaced by hairs.

**Builder notes.**
- Measure before drawing: a drawing inside a panel or a project section has clientWidth 0 until layout. Use
  getBoundingClientRect inside a timeout, or the scroll box's width.
- A row's height is max(pitch, measured text height + 22). Never use a fixed pitch for rows that can wrap.
- A branch label is drawn at the end of its row, never at the point where it leaves the strand.
- Below 560 px, the subtitles under names in "in acme" become short ("2 computers", "just now"), and the "let in by"
  phrase is dropped from the label: the lede above already says who let you in.

### Director's pass (full/, after both reports)

Looked at every state at 1440, the main ones at 720 and 400, and Team, This computer, the relay and the held message in
dark. Fixed what was careless, and drew the relay question, which the owner asked for and nothing had drawn yet.

**The relay (owner's change: no public relays).**
- Start a team now has one more step after the name, `start-relay`: "How acme connects." The team's strand bends down
  and forks into three ways, nothing chosen: One of our computers, Our own server, None yet. The lede says in one
  sentence what a relay sees and that Huddle uses no public relay. Choosing inks that hair and opens one follow-up:
  - `start-relay-pc`: which computer and the address teammates reach it at; whether they can is known only when the
    first one joins, and the Team page says who could not.
  - `start-relay-own`, `start-relay-ok`, `start-relay-bad`: the address and Test it. Passing ends the hair in a dot
    ("Reached relay.acme.dev in 38 ms"); failing ends it in a cut, with what to check, Test again, or None yet for now.
  - `start-relay-none`: computers that cannot reach each other directly do not connect, and the Team page says which.
- `relay-unset`: a team made before the question. Less often, Network shows one black waiting sentence, and the drawing
  ends the ways to bob-studio and carol-linux in a cut ("cannot connect"). The same three ways follow.
- Less often, Network: "Huddle's test relay" is gone everywhere. The relay is drawn below the computers, labelled
  `relay.acme.dev`, and the ways through it go down to it and back up, so no label sits on a strand. Changing it
  (`setting-restart`) uses the same three ways, then the window, then Huddle restarts.
- Needs daemon work: a relay test from the page, running the relay inside Huddle, and a stored "not chosen yet" for
  older teams. In Coder workspaces (no screen) the window for codes cannot open: the page must say so, as
  `compare-nowin` does.

**Fixed.**
- History beads on Team, This computer and the threads of repositories and folders were sampled ribbons whose ends came
  out as hexagons, and "together" showed as blue specks inside them. Each day is now one bead with round ends; a fine line
  of your colour lies under it for the hours you were in one session together. The person panel's strip uses the same
  marks. The key under the drawing says "bead", not "swells".
- A session that ended shortly before its person joined your session was cut off square (the join ramp forced a
  hair for 56 px). Bumps that crowd on a narrow clock now merge into one swell instead of adding up to a spike, and
  they taper at a session's ends.
- "Read it" for the held message opened a request of a different kind. It now opens a panel with the message (`held`):
  who wrote, the text, "Held until you pass it on", Pass it on, Refuse.
- Dotted lines (the computer waiting to be let into a project, a person being added, the health check running, the new
  session) are now a grey hair with an open ring: no broken dashes anywhere. The guest's join mark is a solid hair.
- A guest's unfolded earlier turns were cut mid-word at the left edge: columns are now sized so whole columns fill the
  view, and "Before you joined" sits at the right end when the turns scroll.
- The new session's open ring under the folder threads is labelled "the new session".
- At 400 and 720 the name on the start strand was cut to "alic"; the team name placeholder was cut; the team link wrapped
  to an orphan letter (now shown by its two ends; Copy copies all of it); This computer had no link on Team at 400.
- The group headings for 20 people touched the first name under them.
- "See every check" started one space in on its own line.

**Pictures** (`final/`, 2x, without the prototype bar or prototype-only links): the story `01-first`, `02-start-relay`,
`03-start-done`, `04-agents-done`, `05-join-read`, `06-join-done`, `07-team`, `08-person`, `09-this-computer`,
`10-network-relay`, `11-project-people`, `12-guest-arrives`; `x-relay-*` for the relay states; `x-team-*` and `q-after-*`
shot again from this version. The history placement studies B and C were removed: they showed the old bead drawing.
