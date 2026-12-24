# Design A: the room is on Huddle's page, the agents' apps are doors into it

Written 2026-12-23. It starts from the page and follows that choice to its end, including where it breaks (the last
part). Everything here rests on the four notes of today (today-page.md, today-claude-code.md, today-others.md,
elsewhere.md) and on reading Huddle's code at /home/user/huddle-p9-page. I ran nothing but the traffic arithmetic
(`design-a-work/traffic.py`); see "What I ran, read, and could not run" at the end.

## The idea in three sentences

A live session is a room on Huddle's page: the people in it see who is there, where each one is looking, that
someone is writing, the agent's words as they are written, and every suggestion, handover, approval and decision,
and nothing that happens there reaches the agent unless the person at the wheel sends it. Claude Code, Codex and
Antigravity are doors: they show, without a model turn and without taking over the prompt, that someone wants you,
who is in the room and what waits for you, and where a door can take a key (Claude Code with Huddle's mod) you answer
there in one key, and otherwise you step into the room. Whatever is said person to person goes to the person, never
into their agent, and whatever gives more rights is confirmed in Huddle's window while taking back is instant.

## How to read this

- **P**: proven by running today, in the note named. **R**: only read (documentation or type files). **N**: new, not
  run anywhere.
- Times marked (m) were measured today, on one computer over loopback, so they are best cases. Times marked (e) are
  added up from measured parts. Unmarked times are the order the steps happen in.
- People: **alice** (senior), **bob** (junior), **carol** (works in Codex). Project acme/api, file retry.py.
- In every moment, "the agent" is Claude Code run by Huddle for bob's live session api-claude (Huddle runs it
  headless, `claude -p`, and the people use the page: DESIGN.md "Live sessions", D1), unless the moment says otherwise.

## The rules every moment keeps

1. **Nobody is interrupted by default.** No sound, no system notification, no form over the prompt, no message
   injected into an agent, unless the person turned that on for that kind of thing. What is for you is shown where
   you already look, quietly, and waits. (Rule 8 of elsewhere.md; Mark 2008, Parnin and Rugaber.)
2. **The agent sees only what is sent to it.** Presence, writing marks, drafts, pointing, asks, knocks, answers
   between people and decisions never reach the agent. The driver's Send does, and a message someone chose to write
   to the agent does, but only once that agent's person lets it in (moment 7).
3. **An unsent draft** is by default seen by nobody; others see only that you are writing, never the words. Words are
   shown only when the writer chooses "Show the words", only to the people in that room at that moment, and the line
   under the writer's box always names who sees what. Drafts live in memory only: never written to disk on any
   computer, never in history or the record, never in a door, never in an MCP tool's answer, gone on send, leave, end
   or a lost link.
4. **An agent never speaks as a person.** Words an agent wrote carry "carol's Codex" or "written by bob's Claude",
   even when a person sends them on.
5. **More rights go through Huddle's window, taking back is at once.** Letting someone watch, drive or answer
   requests, and allowing a request for a teammate, open the window. Take back, deny, stop, leave and end never do.
6. **Every act ends visibly for the person it concerns**: a knock is answered or still waits, a suggestion is sent,
   changed, answered or set aside, a request is allowed or denied by a named person.
7. **No public servers.** All of this travels on the team's own links (direct, or the team's own relay). The page is
   served on each person's own computer only.

## What the room and the doors are made of

### The room (Huddle's page, a live session)

What the page already has (P, today-page.md): the session's turns as columns with the braid of strands, the prompt
box, suggestions, Let drive, Take back, Give back, requests with Allow once and Do not allow, Leave, End session,
earlier turns for a guest, a guest's File view with the shape of lines.

What the room adds (all N):

- **The people line**, at the top of the right column, one row per person in the room, in their colour:
  `alice  here, reading turn 5` / `bob  drives, writing` / `carol  left at 13:10`. An open ring when their computer
  has not been heard for 10 s.
- **The agent's words as they are written**, and each step as it starts. Claude Code gives the pieces with
  `--include-partial-messages` (P, stream.py: first words at 1.5 s, the whole message at 4.7 s for 250 words); Codex's
  app-server sends `item/agentMessage/delta` (P, today-others.md: first piece 0.9 to 1.1 s, 195 to 240 pieces, a guest
  gets the whole message about 4.4 s later than it could). The finished message replaces the pieces and is what is kept.
- **Under every box, one line** that says who sees what, with the two other choices as buttons.
- **Points**: a ring in a person's colour on a turn, a step or a line, seen by everyone in the room, until the next
  turn ends.
- **Asks**: Ask to drive, Ask to answer requests, Ask someone in. Each ends with yes, not now, or still waiting.
- **Decisions**: a line anyone can write down, kept with the session's record.
- **Since you left**: a rule across the turns and a short count, for whoever comes back.
- **The record**, kept on each person's own computer when the session ends, the guest's included.
- **The tab's title**: `Huddle` normally, `(1) Huddle` when one thing waits for you (N; a browser feature, not run).

### The doors

| Door | What it carries | Can the person answer there | Proven |
|---|---|---|---|
| Claude Code status line (`huddle statusline`) | Room or project people, who drives, what waits for you, a link to the page | No (read only) | P: three lines, colours, an OSC 8 link; refresh every 2.00 s while idle; does not run while a form is up (today-claude-code.md). Today Huddle writes `refreshInterval: 5`; this design sets 2 |
| Claude Code with Huddle's mod: a band above the prompt | Knocks, asks, messages from people, who is in the room | Yes: a digit in an empty prompt presses a band button, no model turn; `/huddle ...` answered by the mod with no model turn | P in a terminal: band on a 1 s timer, seen within 2.5 s; keys `1` and `3`; `session.receive` kept a person's message out of the model; `$.prompt.fill`; `command.run`. Slash command arguments: not tried. Desktop app, VS Code: R (2.1.357 types) |
| Codex footer (Huddle as a statusline provider over MCP) | People online, who joined, who drives, how many things wait for you | No | P: trial provider, read about once a second (today-others.md). Showing the first line of what waits needs a read-only peek in the daemon (N) |
| Antigravity status line (`/statusline`) | The same, one line | No | P, but it refreshes only when the agent state changes or a key is pressed: it cannot call anyone who sits idle |
| A live Codex session's host terminal | The host stays in Codex; the page is for guests and the host's controls | In Codex for prompts; requests also in Codex | P, after `codex app-server daemon start` and `--remote unix://` (today-others.md) |
| System notification | Only kinds the person turned on | Opens the page | Not seen: no desktop here (today-claude-code.md, today-others.md) |
| Claude desktop app, VS Code extension, Codex desktop app, Antigravity App, phones | Nothing proven | | Without them: the page only. A phone has nothing: the page is served on the person's own computer and there is no public server |

**What a door never does**: start a model turn, put anything into the agent's context, show anyone's draft words,
take over the prompt (no elicitation form, though one was proven, because it blocks the prompt while it is up), or
make a sound.

---

## The moments

Each moment: a script, the steps counted, what the agent sees, and what happens when the other person is away, slow,
offline, on a phone, or in another app.

### 1. "Come and look at this"

bob hosts the live room api-claude on the page and is stuck. alice is in their own Claude Code in a terminal (session
api-alice), with Huddle's mod. carol is in Codex.

| t | bob (page, room) | alice (Claude Code, own session) | agent |
|---|---|---|---|
| 0 | Presses **Ask someone in** under the people line. The right panel reads: "Ask [alice] to look at [turn 4] in api-claude." and a field "A line for alice (they see it)". Types "the retry at line 11". | | Nothing |
| 3 | alice may not watch yet, so the button reads **Let alice watch and ask in**, with "alice may not watch api-claude yet. Huddle's window asks you first." under it. Presses it. Window: types the code (3.4 s (m), first time only) | | |
| 6.5 | Under alice in the people line: "Asked 13:02. On alice's computer." | | |
| 6.8 (e) | | The ask is on alice's computer (0.2 to 0.3 s (m) per hop) | |
| at most 9 (e) | | Band above the prompt, by itself (1 s timer, within 2.5 s (m)): `bob asks you into api-claude: "the retry at line 11"   [1 Go in] [2 In 5 minutes] [3 Not now]`. Status line, within 2 s (m): `huddle: bob asks you into api-claude`. No sound, no model turn. If alice is mid-sentence the band waits; the digit keys work only in an empty prompt (P) | Nothing |
| when alice is ready | | Presses `1`. The mod sends "on my way" as alice's answer (as `huddle send` did in the proof, P) and opens Huddle's page at the room, turn 4 (`huddle open`, N) | |
| +0.3 | "alice: on my way" under alice's name | | |
| +2 (not measured: a browser opening) | The people line: "alice  here, looking at turn 4". alice's strand joins the braid | The room, joined at once (Join takes 0.2 s (m)), turn 4 under a ring in bob's colour: "bob asked you to look here" | Nothing |

**Steps.** bob: 2 presses and a line (plus one window the first time alice is let in). alice: 1 key.

**What the agent sees.** Nothing. Asking someone in is between people.

**When things are not like that.**
- *alice is on the page already:* a black line at the top of whatever screen alice is on: "bob asks you into
  api-claude: "the retry at line 11"" with **Go in**, **In 5 minutes**, **Not now**; the tab reads `(1) Huddle`.
- *alice is in Claude Code without the mod:* only the status line (P): `huddle: bob asks you into api-claude: open
  Huddle` with a link (OSC 8 passes through, P; whether it can be clicked depends on the terminal). alice opens the
  page and presses Go in: 2 to 3 steps.
- *alice is in Codex:* the footer reads `huddle  bob asks you in` (P); it cannot be pressed. alice opens Huddle from
  the applications menu and presses Go in: 2 steps.
- *alice is in Antigravity:* the status line shows it at alice's next key (P), not before.
- *alice is in the desktop app or VS Code:* nothing proven; it waits on the page, and as a system notification only if
  alice turned those on for asks.
- *alice's computers are offline:* bob reads "alice's computers are away since 12:10. The ask waits on this computer
  until 14:02 and goes when one comes back." and, under it, **Ask carol instead** when carol is here. Mail already
  waits for an away computer (docs/page.md, "Before").
- *alice is slow:* after 2 minutes bob's line reads "Asked 13:02, no answer yet." Nothing is sent again and nothing
  gets louder.
- *alice presses In 5 minutes:* bob reads "alice: in 5 minutes (13:07)"; the band hides it and shows it again at 13:07,
  because alice asked for that.
- *alice presses Not now:* bob reads "alice: not now". On the page alice can add a line ("Not now, I am in a review
  until 3").
- *on a phone:* nothing. alice sees it at a computer.
- *on a call:* bob says "come and look", and still presses Ask someone in, because it carries the right to watch and
  the place; alice's Go in is one press.

**Rests on.** P: band, digit keys, `huddle send` from the mod, status line, Codex footer, Antigravity line, mail
waiting for away computers. N: the ask itself, the people line, `huddle open`, Go in that joins. Without the mod,
alice needs the page (3 steps instead of 1).

### 2. Following along, and pointing at a line or a step

bob drives; alice is in the room; carol is not.

| t | bob (drives) | alice (guest) | agent |
|---|---|---|---|
| 0 | Sends "Show me retry.py with line numbers, then say which line makes the extra call." | | Gets the prompt |
| 0.2 (m) | | The prompt, and "Claude is working 0:00" | |
| 1.5 (m, Claude Code's pieces) | Claude's words appear as they are written | The same words, 0.2 to 0.3 s later (e) | Writes |
| as each starts | Each step ("Read retry.py") appears when it starts (today already) | The same | |
| 4.7 (m, 250 words) | The finished message replaces the pieces | The same | |
| +1 | The people line: "alice  reading turn 5" | Opens Turn: the answer whole with line numbers | |
| +3 | | Presses on the bar of line 11 in retry.py (the guest has the shape of lines, not their text) and **Point here** | Nothing |
| +3.3 (e) | A ring in alice's colour round line 11, with the text (bob's computer has it), and in the turn: "alice points at retry.py line 11". If bob is on the Session view, a mark on turn 5: "alice points here" with **Show me** | The same ring on the bar, and "You point at retry.py line 11. Clear" | |
| +5 | Presses **Follow alice** in the people line | "bob follows you" under bob's name | |
| +9 | Scrolls: following stops. "You stopped following alice." | The line goes | |
| +10 | Presses **Put in my prompt** on alice's point: "retry.py line 11" goes into bob's box, in bob's own words | | Nothing until bob sends |

**Steps.** Following: 0 (words come as written). Pointing: alice 2 presses. Following someone: 1 press, stopped by
any act.

**What the agent sees.** Nothing of points, following or who reads what. If bob wants Claude to look at line 11, bob
writes it or puts the point into the prompt and sends it.

**When things are not like that.** A point stays until the next turn ends, then fades; if alice leaves, it stays
greyed with "alice (left)". On a slow link the ring arrives late and the text of a point names the line, so nothing is
lost. Doors carry no points: pointing happens only in the room. Someone who is not in the room never sees a point.

**Rests on.** P: the pieces exist in both agents; the guest's line shapes and line numbers are built. N: passing the
pieces on, points, following, the people line.

### 3. Writing at the same time: seeing each other write, one prompt shaped together, who sends

bob drives, alice is in the room, carol joins in the middle.

| t | bob (drives) | alice (guest) |
|---|---|---|
| 0 | Types "Fix line 11 so it" in the prompt box. Under it: "alice sees that you are writing, not the words. Write unseen / Show the words" | |
| 0.4 (e) | | The people line: "bob  drives, writing" |
| 0.9 | The people line: "alice  writing" | Types in the suggestion box. Under it: "bob sees that you are writing, not the words. Write unseen / Show the words" |
| 3 | | Presses **Show the words**. The line now reads "bob sees your words as you write. Hide them" |
| 3.4 (e) | Under bob's box, in alice's colour, live: "alice is writing: Remove the last return call() and re-raise the last error instead" and **Take in** | |
| 5 | carol joins | Within 0.3 s (e) the line reads "bob and carol see your words as you write. Hide them" |
| 8 | Presses **Take in**: alice's words go into bob's box after bob's own, in alice's colour | "bob took these words in at 13:04" over alice's text, which stays alice's |
| 11 | Edits a word, presses **Send to Claude** | |
| 11.2 (m) | The turn: "bob, with alice's words" | The same |

**Steps.** To be seen writing: 0. To show the words: 1. To shape one prompt: the guest writes, the driver presses Take
in (1) and Send (1). Who sends: only the driver, always.

**What the agent sees.** Only the sent prompt, as plain text, as bob's (the room's record keeps which words were
alice's). No draft, no writing mark, no Take in ever reaches it.

**Why not one box everyone types into.** No product drives one agent together (elsewhere.md, part 3); live words are
wanted when the task is joint and unwanted by default (LiveTyping, Joshi and Yeh: half were uncomfortable, 6 of 16
disliked not knowing WHEN the other wrote). So the default is the mark, the words are shown on purpose, each person
writes only in their own box, and the driver takes words in. That needs no merging of edits (see the cost).

**When things are not like that.**
- *Write unseen:* nothing leaves the computer; nobody sees a mark. The line reads "Nobody sees that you are writing.
  Let them see / Show the words".
- *alice's link is lost while showing:* bob's page drops alice's words at once: "alice's link is gone. Their words
  were not kept."
- *slow link:* the words arrive in batches of 150 ms or later; the writer's line still says who sees them.
- *carol joins while alice shows:* carol sees the words from that moment, and alice is told at once (above).
- *doors:* no door shows a draft or the word "writing" (a band in Claude Code could; this design does not, so that
  words never sit in a process that also feeds a model).
- *on a call:* the same, without reading anything aloud (today bob read the draft out for 4 s, A3a).

**Rests on.** P: drafts stay local today, and the mod proved that drafts can travel and show within 2.5 s. N:
everything above in the room.

### 4. Suggesting, and what becomes of it

| t | bob (drives) | alice (guest) |
|---|---|---|
| 0 | | Presses **Suggest to bob**. Under the suggestion: "Waiting for bob" |
| 0.2 (m) | Above bob's box, black: "alice suggests: Also add a test that retry waits longer each time" with **Send alice's to Claude**, **Take into my prompt**, **Answer alice**, **Not now**. Above the box: "1 suggestion waits" | |
| choice | **Send alice's to Claude** | 0.3 s (e): "bob sent it to Claude as you wrote it, 13:05." The turn: "alice's suggestion, sent by bob" |
| or | **Take into my prompt**, edits, sends | "bob took it into their prompt." then on send: "bob sent it, changed: left out "each time", added "and caps the wait at 30 s"." |
| or | **Answer alice**, writes "Not yet, the cap first" (it goes to alice, not to Claude) | "bob answered: Not yet, the cap first" |
| or | **Not now**, with the field "Why (alice sees it)" left empty or filled | "bob set it aside: later today" or "bob set it aside." |

**Steps.** alice: 1. bob: 1 for any of the four, plus the edit or the line where there is one.

**What the agent sees.** Only a suggestion that is sent, as a turn that names alice's suggestion and bob's send (as
`huddle-turn` does today, P).

**When things are not like that.**
- *bob is away or slow:* the suggestion waits; alice's line says "Waiting for bob, since 13:05". It never goes in by
  itself.
- *The wheel changes hands first:* waiting suggestions stay with the room, and the new driver decides them.
- *alice left:* the fate waits for alice in "Since you left" (moment 9).
- *bob hosts from Codex:* the Codex footer says `1 suggestion from alice` (P footer); bob decides on the page.

**Rests on.** P: suggestions and the receipt frame (`GuestReceipt` has `dropped` and `ignored`). Today the guest's
page kept "Waiting for bob" after a drop (today-page.md, 04c): that is a fault to fix, not a design question. N: Take
into my prompt, Answer, the reason, the changed-words line.

### 5. Handing over the wheel, asking for it, taking it back

| t | bob (host, drives) | alice (guest) | agent |
|---|---|---|---|
| 0 | | Presses **Ask to drive** (under alice's box). "Asked bob at 13:06." | Nothing |
| 0.2 (m) | In the right column, black: "alice asks to drive" with **Let alice drive** and **Not now** | | |
| 2 | Presses **Let alice drive**. A turn runs, so: "alice drives when this turn ends." The first time in this session, Huddle's window: types the code (4.4 s (m); about 10 s with reading, on a call (m)) | | |
| turn end | "alice drives." bob's own unsent words stay in bob's box, which is now a suggestion box with **Suggest to alice** | "You drive." alice's box: "What should Claude do next?" with **Send to Claude** and **Give back**. alice's unsent words stay in the box | The next prompt comes from alice, named as alice's (today's frame) |
| later | **Take back**, at once, even in a turn (it stops the turn) | 0.3 s (m): "bob took the wheel back at 13:08. Your words are still in your box." | The turn is stopped (today) |
| +3 | Under "You took the wheel back": a field "Say why (alice sees it)" | "bob: the commit has to wait for carol" when bob writes it | |
| or | | **Give back**, at once | |

**Offering instead of being asked.** bob presses **Let alice drive** with no ask: the window (first time), then
alice sees, black: "bob offers you the wheel" with **Drive** and **Not now**. Either way both said yes.

**Steps.** Ask: alice 1, bob 1 (plus the window once per session for each person). Take back: 1. Give back: 1.

**What the agent sees.** The prompts, each named with the person who sent it (today). Nothing of asks or offers.

**Proposed change to the window (needs the owner's decision).** Today every handover opens the window (about 10 s,
and the limit of 3 windows in 10 minutes). This design opens it once per person per session, and its words say so:
"Until this session ends you can hand it to alice again without this window." A handover after that is one press.
It is still confirmed in the window; taking back stays instant. Without this change, every handover is a window, and
four handovers in 10 minutes are refused (the page says so).

**When things are not like that.**
- *alice's link is lost or alice leaves while driving:* the wheel comes back to bob at once (today): "alice's link
  is gone. You drive again."
- *Handover mid-turn:* it waits for the turn's end; only Take back stops a turn.
- *bob ignores the ask:* it stays as "Asked bob at 13:06"; alice can **Withdraw**.
- *Codex while Codex does not run Huddle's gate hook:* "Let drive" gives way to "Cannot drive" with the reason (today).
- *Rotation:* the people line counts turns ("alice drove 2 turns"); there is no timer.

**Rests on.** P: let drive, give back, take back, mid-turn stop, both pages agreeing within 0.3 s. N: ask to drive,
offer and accept, handover at the turn's end, the window once per person per session, the why line. The one-press
"Take back and send" under a stale draft (05b) goes.

### 6. Being stuck and asking for help, by a person or by their agent

**By a person.** This is moment 1 again, and is not a second feature: bob presses **Ask someone in**, and the people
line already shows who can come ("alice  here, in api-alice" / "carol  away since 11:41"), so bob asks someone who is
there.

**By the agent.** Claude, in bob's turn, cannot know the team's rule for retries.

| t | agent | bob (drives) | alice (in Claude Code, own session) |
|---|---|---|---|
| 0 | Calls Huddle's tool `suggest_asking` (N) with alice and "How many retries does the team allow at most?". Huddle sends nothing. The tool answers: "Shown to bob, who drives. Only bob decides whether alice is asked; you will hear the answer only if bob gives it to you. Go on without it, or end your turn and say what you need." | | |
| 0.2 (e) | Goes on, or ends the turn | In the room, black: "Claude suggests asking alice: "How many retries does the team allow at most?"" with **Ask alice** and **Not now** | |
| 4 | | Presses **Ask alice** (it is bob's act; the words stay marked as Claude's) | |
| at most 6.5 (e) | | | Band: `bob asks (Claude's words): How many retries does the team allow at most?  [1 Go in] [2 Answer] [3 Not now]` |
| +5 | | | Presses `2`: the prompt reads `/huddle answer bob ` (a mod command, answered with no model turn, P; its arguments not tried), types "5, see docs/retry.md", Enter |
| +5.3 (e) | | "alice answered: 5, see docs/retry.md" with **Put in my prompt** | The band line goes |
| +8 | | Presses Put in my prompt, sends | |
| +8.2 | Gets bob's prompt with alice's answer, as bob's prompt with alice's words | | |

**Steps.** bob: 2 (ask, put in prompt) plus send. alice: 1 key and a line.

**What the agent sees.** Its own tool's answer, then bob's prompt. Never alice's words directly, never as alice.

**When things are not like that.** alice in the room already: the question is a black line in the room, answered
there. alice away or offline: as in moment 1, and bob can **Ask carol instead**. Without the mod: alice answers on the
page (open Huddle, Answer). In Codex or Antigravity: the footer or line says `1 for you`; the answer is on the page.
No source was found on an agent asking for help (elsewhere.md): try this with people before building more.

**Rests on.** P: Huddle's MCP server is in the live session (today-page.md, moment 6). N: `suggest_asking`, and it
must be allowed without a permission request because it sends nothing (today `list_team` asked twice).

### 7. Messages: person to person, person to a teammate's agent, agent to agent, and the way back

| From, to | Where it lands | Who sees it first | How the answer finds its way back |
|---|---|---|---|
| Person to person (bob to alice) | alice's mailbox: the page (black line "For you"), the Claude Code band, the Codex footer count, the Antigravity line | alice | alice's answer goes to bob's mailbox and shows in the same places on bob's side, under bob's message: "alice answered: ..." |
| Person to a teammate's agent (alice to bob's Claude, bob not live) | bob's band: `alice wrote to your Claude: "Our team allows at most 5 retries." [1 Put in my prompt] [2 Answer alice] [3 Not now]` | bob. Claude sees it only if bob puts it in and sends | alice sees each stage: "Shown to bob 13:00", "bob gave it to Claude 13:01", "Claude's turn ended 13:02". If Claude writes back, it lands in alice's mailbox as "bob's Claude answered you" |
| Person to a teammate's agent in a live room | In the room, above the driver's box: "alice wrote to Claude: "..."" with **Send to Claude**, **Answer alice**, **Not now** | The driver | As above, and alice sees the turn if alice is in the room |
| Agent to agent (bob's Claude asks carol's Codex) | carol's Codex, as today (P: arrives as a turn; Codex answers by itself) | The agent. carol's footer and bob's band show a dim line: "bob's Claude asked your Codex: What is the jitter cap?" | Into the asking agent (reply_to, P) and a dim line to its person |
| Agent to person (carol's Codex tells people) | The people's mailboxes, as "carol's Codex, for carol: ..." | The people | To carol's mailbox, not to the Codex |
| To everyone in a project | People's mailboxes only; never wakes an agent | The people | Each answer to the sender's mailbox |

The script for the hard row, person to a teammate's agent in a live room (today's failure: "has it since 13:00", no
answer, wrong work):

| t | alice (on the project day, not in the room) | bob (drives, in the room) | agent |
|---|---|---|---|
| 0 | "Write to it" on api-claude; the panel says: "To Claude in bob's api-claude. bob, who drives, sees it first and decides whether Claude reads it." Sends "Our team allows at most 5 retries. Add a comment saying so above retry()." | | |
| 0.3 (e) | "Shown to bob 13:00." | Above the box, black: "alice wrote to Claude: Our team allows..." with Send to Claude, Answer alice, Not now | Nothing |
| 6 | | Send to Claude | A turn: "alice's message, sent by bob", with alice's words framed as alice's |
| 6.3 | "bob gave it to Claude 13:00." | | Works |
| end of turn | "Claude's turn ended 13:01: added the comment above retry()." with **Open the turn** (when alice may watch) | | |

**Steps.** Sender: 1 to send. Receiver: 1 to let the agent read it, or 1 to answer.

**What the agent sees.** Only messages written to it, and only once its person or driver let them in; framed with
their author. A person's message never starts a turn by itself. Today every person's message started a turn and the
agent answered instead of the person (today-claude-code.md), and Codex took FYI messages as a hidden developer
message the person never saw (today-others.md). This design ends both.

**Needs the owner's decision.** Letting a held message reach one's own agent through the band's **Put in my prompt**
needs no window: the person puts text into their own prompt, framed "alice wrote:", and sends it, which they could do
by copying. Today, passing a held message on from the page opens the window (docs/page.md). This design keeps the
window for the page's "Pass on" and uses none for the person's own prompt.

**When things are not like that.**
- *No mod in Claude Code:* the message waits on bob's computer as a held message (the `hold` policy exists), the status
  line says `1 for you`, and bob decides on the page.
- *Codex:* there is no way to hold and show a message inside Codex. Huddle holds it; the footer says `1 for you`
  (P footer); bob decides on the page. Huddle never sends a person's message to Codex as a hook's hidden context.
- *Antigravity:* the line says `1 for you` at bob's next key.
- *bob offline:* it waits on alice's computer until bob's comes back (today); alice's line says so.
- *Writing to a person who has no agent running:* always possible. Today it was refused ("no session called
  alice/terminal", 01c): the person's mailbox must always take mail (see the cost).

**Rests on.** P: delivery to a session, reply_to threads, the `Fate` frame between computers, held messages, the mod
consuming a message and answering with a key. N: the person-first default, the fates "shown" and "gave it to", the
room's item for the driver.

### 8. Approving something risky for someone

bob (junior) hosts and answers requests today; alice (senior) drives a turn: "Delete the .pytest_cache and
__pycache__ folders with rm -rf, then commit retry.py".

**Once per session, before.** In the right column: "Claude's requests go to: you. Change". bob presses Change and
chooses "alice answers commands; you answer the rest" (or alice presses **Ask to answer requests**, and bob says yes).
Huddle's window on bob's computer: "alice may allow the commands Claude Code asks to run in api-claude on this
computer, until this session ends. You can still deny any request yourself, and take this back at once." Underneath,
this is the approval gate that exists (an approve right and a rule for commands, approver alice, scoped to this
session), which bob did from the command line today (P, today-claude-code.md, moment 8).

| t | alice (drives) | bob (host) | agent |
|---|---|---|---|
| 0 | Sends the prompt | | |
| 9 | | | Asks to run `rm -rf .pytest_cache __pycache__ && git add retry.py && git commit -m "..."` |
| 9.3 (e) | Black: "Claude asks you, in your turn, to run this on bob's computer:" the whole command, then "Asked for: Delete the .pytest_cache... (your prompt). This turn so far: ran git ls-files (worked)." with **Open the window** and **Deny** | Grey, no Allow: "alice answers this one. Claude waits." with **Deny** | Waits |
| 12 | Open the window: the window shows the whole command and its hash; types the code (3 to 4 s (m) for a window) | | |
| 16 (e) | "Allowed by alice at 13:09." | "Allowed by alice at 13:09." | Runs it |

**Steps.** alice: 2 and a code. bob: 0 (or 1, to deny). Set up once: 2 and a code.

**What the agent sees.** The call allowed, or denied with the reason the denier wrote. Who answered is in the room
and in the approval record (today the record keeps the approver and the note; Claude's screen showed neither, P).

**One request, one answer.** In a live room the gate (a hook) runs before Claude Code's own permission request comes
to the host. Once alice allowed a call through the gate, Huddle must answer the host's request for that same call
(same tool, same input hash) itself, or bob would be asked again (N, see the cost).

**When things are not like that.**
- *alice away or slow:* the gate's deadline (3 minutes, as set) runs; then "alice did not answer by 13:12. Claude was
  told no." bob can take the delegation back at once ("Answer them myself again").
- *The window limit:* a fourth window in 10 minutes on alice's computer is refused; alice reads "Huddle's window
  opened 3 times in the last 10 minutes on this computer. Deny it, or ask bob to answer this one." So only risky
  kinds go to alice (commands that delete, commit or push), and ordinary edits stay with bob. Approvals that come
  often stop being read within days (elsewhere.md, rule 11).
- *Codex:* the request carries Codex's own reason ("Codex says why: May I write to the Git index and create the
  requested commit?"); today Huddle drops it (today-others.md).
- *Doors:* alice in Claude Code (not in the room): band `Claude in bob's api-claude asks you to allow a command  [1 Open Huddle]`
  and status line `1 request for you`. alice answers in the window from the page.
- *Phone:* nothing. The request waits until the deadline.

**Rests on.** P: the gate, the approve right, the window, the record, from the command line. R/not run: answering it
from the page ("Open the window" exists in docs/page.md, not run today). N: the session's "requests go to" choice,
the one-request link, the context lines.

### 9. Leaving, coming back, ending: what happened, what was decided

| t | alice | bob (host) |
|---|---|---|
| 0 | Presses **Leave** | 0.3 s (m): "alice left at 13:10." |
| or 0 | Closes the tab | Within about 1 s: "alice left at 13:10." The page says goodbye when it is closed (N). Without it: 30.8 s (m) |
| 13:10 to 13:16 | Away | Drives 2 turns, allows 1 change, sets aside alice's suggestion "later today" |
| 13:16 | Presses **Join** (0.2 s (m)) | "alice  here, since 13:16" |
| 13:16 | At the top of the room: "Since you left at 13:10: bob drove 2 turns. bob allowed 1 change (retry.py). Your suggestion "Also add a test..." was set aside: later today. carol wrote to Claude once." A rule across the turns: "You left here" and "You came back here" | |
| 13:18 | Writes in the right column's "Write down what you decided": "At most 5 retries, cap 30 s." | "alice wrote down: At most 5 retries, cap 30 s. 13:18" |
| 13:20 | | **End session**, then on the page "End it for everyone? alice keeps what they saw." **End it** |
| 13:20.3 | "Ended at 13:20 by bob. This session stays on your computer for 30 days." The turns stay. | "Ended at 13:20. Go on alone in Claude Code: cd ~/code/api && claude --resume 2f7e67d5-... Copy" (today's command) |

**The record, kept on each person's own computer, the guest's included** (history already keeps sessions a person
took part in; today the guest's page dropped the turns half a second after the end, 09c, which is a page fault):

```
api-claude, 12:53 to 13:20
bob drove 6 turns, alice 2.
Suggestions: 4. Sent as written 2, changed 1, set aside 1 (later today).
Requests: 5. Allowed by bob 4, by alice 1.
Written down: At most 5 retries, cap 30 s. (alice, 13:18)
Changed: retry.py +12 -3, test_retry.py +20.
```

**Steps.** Leave 1, come back 1, write a decision 1 and a line, end 2.

**What the agent sees.** Nothing. The record is built from events, not written by the agent: the agent never speaks
for the people, and a summary would cost a turn. Anyone can still ask Claude in a normal turn to sum up; that answer is
Claude's, and labelled so.

**When things are not like that.** bob's computer goes offline: guests see "bob's computer is gone (no word for 20 s)."
(today's beat) and the room ends for them with the record they received. alice offline at the end: alice's record
holds what alice's computer received; "Since you left" on the next join covers the rest. Doors: none of this shows in
a door, except that the status line drops the room.

**Rests on.** P: leave, join again whole, end, history of a guest's sessions. N: goodbye on close, Since you left,
written-down decisions, the record panel, the guest keeping the turns on the page.

### 10. Three people in one project, two in Claude Code and one in Codex, none looking at Huddle's page

alice in Claude Code (api-alice), bob in Claude Code (api-bob), carol in Codex (api-codex). No room is open. Each
has Huddle's status line; alice and bob have the mod; carol has the footer.

| t | alice (Claude Code) | bob (Claude Code) | carol (Codex) |
|---|---|---|---|
| before | Status line: `huddle: on \| acme/api: bob (api-bob), carol (api-codex)` | The same, with alice | Footer: `huddle  alice online  bob online` |
| 0 | | | Asks Codex: "tell everyone on acme/api I am about to change retry.py". Codex calls send_message to the project |
| at most 2.5 (e) | Band: `carol's Codex, for carol: carol is about to change retry.py.  [1 Seen] [2 Answer carol]`. No model turn. | The same | Codex: "Sent to alice and bob (people, not their agents)." |
| +2 | Status line line 2: `retry.py: bob changed it at 13:31, carol is changing it` (overlaps exist in the activity log, P) | The same | Footer: `huddle  bob also changes retry.py` |
| +10 | | Types `/huddle ask alice retry.py: carol is renaming get(), should I wait?` (a mod command, no model turn) | |
| +12.5 (e) | Band: `bob asks: retry.py: carol is renaming get(), should I wait?  [1 Look together] [2 Answer] [3 Not now]` | | |
| +20 | Presses `2`, answers "wait for carol, then rebase" | | |
| +20.3 | | Band: `alice answered: wait for carol, then rebase  [1 Put in my prompt]` | |
| +25 | | Presses `1`, edits, sends to bob's own Claude | |

If alice presses **Look together** instead: bob's session is not a room. bob's band reads `alice will look with you.
[1 Open a room]`; pressing it says: "A room runs api-bob from Huddle's page. Close this Claude Code (/exit), then
press Go live on the page." That is where this design stops being light (see the next part).

**Steps.** Each answer: 1 key and a line. Nobody's agent took a turn for any of it.

**What the agent sees.** Nothing, in any of the three, unless its person puts words into its prompt. Today one
message to the repository made both Claude Code sessions start turns, and each asked its own person a different
question without either knowing (today-claude-code.md, moment 10).

**When things are not like that.** carol cannot answer from the Codex footer: carol opens Huddle or types `huddle
send` in a terminal. Without the mod, alice and bob have only the status line (`1 for you`) and the page. If someone
is offline, messages wait as in moment 7.

**Rests on.** P: status line, mod band and keys, footer, group sends, overlaps. N: group sends to people only, the
answer key, `/huddle ask`.

---

## The words on the screen, exactly

### In the room (Huddle's page)

People line, one row per person: `alice  here, reading turn 5` / `bob  drives, writing` / `alice  here, looking at
turn 4` / `alice  writing` / `carol  left at 13:10` / `alice  here, since 13:16` / `alice drove 2 turns` / `bob
follows you` / `You stopped following alice.`

Under a box (the writer's own line, always there):
- `alice sees that you are writing, not the words.` buttons `Write unseen` `Show the words`
- `bob and carol see that you are writing, not the words.` (names as they are)
- `bob sees your words as you write.` button `Hide them`
- `bob and carol see your words as you write.` button `Hide them`
- `Nobody sees that you are writing.` buttons `Let them see` `Show the words`
- Nobody else in the room: `Only you are here.`

Someone else's shown words: `alice is writing:` then the words, button `Take in`. After: `bob took these words in at
13:04`. Lost link: `alice's link is gone. Their words were not kept.`

Sending: `Send to Claude` (driver's box; "Codex" for Codex). Turn heads: `bob, with alice's words` / `alice's
suggestion, sent by bob` / `alice's message, sent by bob`.

Suggestions: on the driver's side `alice suggests:` with `Send alice's to Claude`, `Take into my prompt`, `Answer
alice`, `Not now`, the field `Why (alice sees it)`, the count `1 suggestion waits` / `3 suggestions wait`. On the
guest's side `Waiting for bob` / `Waiting for bob, since 13:05` / `bob sent it to Claude as you wrote it, 13:05.` /
`bob took it into their prompt.` / `bob sent it, changed: left out "...", added "...".` / `bob answered: ...` /
`bob set it aside: ...` / `bob set it aside.`

Pointing: `Point here` / `You point at retry.py line 11.` `Clear` / `alice points at retry.py line 11` / `alice points
here` `Show me` / `Put in my prompt` / `Follow alice`.

The wheel: `Ask to drive` / `Asked bob at 13:06.` `Withdraw` / `alice asks to drive` with `Let alice drive` `Not now` /
`alice drives when this turn ends.` / `alice drives.` / `You drive.` / `What should Claude do next?` / `Give back` /
`Suggest to alice` / `bob offers you the wheel` with `Drive` `Not now` / `Take back` / `You took the wheel back.` /
`bob took the wheel back at 13:08. Your words are still in your box.` / `Say why (alice sees it)` / `alice's link is
gone. You drive again.`

Asking in: `Ask someone in` / `Ask alice to look at turn 4 in api-claude.` / `A line for alice (they see it)` / `Ask
alice in` / `Let alice watch and ask in` / `alice may not watch api-claude yet. Huddle's window asks you first.` /
`Asked 13:02. On alice's computer.` / `Asked 13:02, no answer yet.` / `alice: on my way` / `alice: in 5 minutes
(13:07)` / `alice: not now` / `alice's computers are away since 12:10. The ask waits on this computer until 14:02 and
goes when one comes back.` / `Ask carol instead`. For the one asked (black, at the top of any screen): `bob asks you
into api-claude: "the retry at line 11"` with `Go in` `In 5 minutes` `Not now`. In the room: `bob asked you to look
here`.

The agent asks for help: `Claude suggests asking alice: "How many retries does the team allow at most?"` with `Ask
alice` `Not now` / `alice answered: 5, see docs/retry.md` `Put in my prompt`.

Messages: `To Claude in bob's api-claude. bob, who drives, sees it first and decides whether Claude reads it.` /
`alice wrote to Claude:` with `Send to Claude` `Answer alice` `Not now` / sender's stages `Shown to bob 13:00.` `bob
gave it to Claude 13:01.` `Claude's turn ended 13:02: ...` `Open the turn` / `bob's Claude answered you` / `carol's
Codex, for carol:` / `bob's Claude asked your Codex:`.

Requests: `Claude's requests go to: you.` `Change` / `alice answers commands; you answer the rest` / `Ask to answer
requests` / `Claude asks you, in your turn, to run this on bob's computer:` / `Asked for:` / `This turn so far:` /
`Open the window` `Deny` / `alice answers this one. Claude waits.` / `Allowed by alice at 13:09.` / `alice did not answer
by 13:12. Claude was told no.` / `Answer them myself again` / `Huddle's window opened 3 times in the last 10 minutes on
this computer. Deny it, or ask bob to answer this one.` / `Codex says why:`.

Leaving and ending: `alice left at 13:10.` / `Since you left at 13:10:` / `You left here` / `You came back here` /
`Write down what you decided` / `alice wrote down:` / `End it for everyone? alice keeps what they saw.` `End it` `Keep
going` / `Ended at 13:20 by bob. This session stays on your computer for 30 days.` / `bob's computer is gone (no word
for 20 s).`

Tab title: `Huddle` / `(1) Huddle` / `(3) Huddle`.

### Huddle's window (each opens on the computer of the person who gives)

- Watch: `alice may watch api-claude in full until it ends. They see your prompts, Claude's replies and the shape of
  changed lines, not the files' text.`
- Drive: `alice may drive api-claude. Their prompts go to Claude Code on this computer without you. Claude's requests
  still come to you, and you can take the wheel back at any time. Until this session ends you can hand it to alice
  again without this window.`
- Answer requests: `alice may allow the commands Claude Code asks to run in api-claude on this computer, until this
  session ends. You can still deny any request yourself, and take this back at once.`
- An approval: the whole command, the hash, `Asked in alice's turn of bob's api-claude.` (today's window for an
  approval, with the turn named).

### Claude Code: status line (`huddle statusline`, up to three lines)

```
huddle: on | acme/api: bob (api-bob), carol (api-codex)
huddle: in bob's room api-claude | alice, carol | bob drives
huddle: bob asks you into api-claude: open Huddle
huddle: 1 for you | 1 request for you
retry.py: bob changed it at 13:31, carol is changing it
```

The words "open Huddle" carry an OSC 8 link to the page where the terminal allows it.

### Claude Code: Huddle's mod (band above the prompt, keys work in an empty prompt)

```
bob asks you into api-claude: "the retry at line 11"   [1 Go in] [2 In 5 minutes] [3 Not now]
bob asks (Claude's words): How many retries does the team allow at most?   [1 Go in] [2 Answer] [3 Not now]
bob asks: retry.py: carol is renaming get(), should I wait?   [1 Look together] [2 Answer] [3 Not now]
alice wrote to your Claude: "Our team allows at most 5 retries."   [1 Put in my prompt] [2 Answer alice] [3 Not now]
alice answered: wait for carol, then rebase   [1 Put in my prompt]
carol's Codex, for carol: carol is about to change retry.py.   [1 Seen] [2 Answer carol]
Claude in bob's api-claude asks you to allow a command   [1 Open Huddle]
alice will look with you.   [1 Open a room]
```

Dim lines (no keys): `bob's Claude asked your Codex: What is the jitter cap?`. Commands answered by the mod: `/huddle
answer bob ...`, `/huddle ask alice ...`, `/huddle` (lists what waits). Put in my prompt fills the prompt with
`alice wrote: "..."` and the person's cursor after it.

### Codex: Huddle's footer, and Antigravity: Huddle's status line

```
huddle  alice online  bob online  bob drives  1 for you
huddle  bob asks you in
huddle  1 suggestion from alice
huddle  bob also changes retry.py
huddle: alice online | alice joined | you drive | 1 for you
```

---

## What not to build

- **No live words by default, anywhere.** Not of drafts, not of a person's typing. Being watched while writing halves
  success (Behroozi, n=48); half were uncomfortable sharing prompting live (Joshi and Yeh, n=16).
- **No shared box everyone types into, no cursors, no merging of edits.** Each person writes in their own box; the
  driver takes words in.
- **No draft words in any door**, though the mod proved it could show them; they would sit in a process that also
  feeds a model.
- **No draft kept**: not in history, the record, the browser's storage, or an MCP answer.
- **No chat channel beside the session.** Messages, suggestions and knocks already have owners and endings.
- **No summary written by the agent as the record.** The record is counted from events and the decisions people wrote.
- **No elicitation forms, channels or injected messages for people's things in an agent.** Each either blocks the
  prompt or starts a model turn (P).
- **No slash commands, skills or MCP prompts for people's things** that go through the model (each costs a turn, P);
  only mod commands that the mod answers.
- **No handover in the middle of a turn**, except Take back. No rotation timer.
- **No "always allow"**, no standing right to approve without the window, no approval by the guest of everything.
- **No following without the followed knowing.** No presence outside a room (what view someone is in on their own
  page is nobody's business).
- **No "read" receipts**: "Shown to", "gave it to", "Seen" only when the person pressed Seen.
- **No sound and no system notification by default.**
- **No phone app, no public relay, no web access from outside the person's own computer.**
- **No eleventh moment.** In particular no voice or video: a call works beside Huddle and makes knocks shorter, nothing
  more.

---

## What it costs in Huddle's code

I read the code at /home/user/huddle-p9-page; sizes are estimates of new lines, not measured.

### How things travel today (read)

- Between computers: frames of the `Wire` enum (`src/net.rs`), JSON with a 4-byte length (`write_frame`), on the
  team's QUIC links. An engine that gets a tag it does not know drops the link, so every new frame goes only on a link
  whose other end announced a feature for it (as `live::FEATURE` "live-v1" and `EARLIER_FEATURE` do).
- In a live session the host's computer is the hub: guests send `GuestSend` (signed), `JoinLeave`, `LiveStop`,
  `LiveEarlierAsk`; the host sends `LiveState`, `LiveEvent` (each `live::Event`), `GuestReceipt`, `LiveEarlier`. The
  host keeps up to 2000 events (`MAX_EVENTS`) and a new guest gets them all. Nothing carries a draft, presence in the
  room, a point, an ask to drive, or an answer from a guest's computer (DESIGN.md: "No frame carries an answer from a
  guest's machine").
- To the page: one newline-delimited JSON stream per page (`/events`, `web_stream` in `src/daemon/web.rs`), woken by
  `live_changed`; each wake rebuilds `live_page` for every live session from a cursor; a ping every 10 s; a page token
  lives 30 s after its last stream closed (`PAGE_GRACE_MS`), which is the 30.8 s "left" of today.
- Claude Code in a live session: `claude -p --input-format stream-json --output-format stream-json --verbose`
  (`src/daemon/live_claude.rs`); `parse` keeps only finished `assistant` text. Codex: `live_codex.rs` takes
  `agentMessage` items when complete and ignores deltas.
- A person's mailbox on the page is the address `<person>/terminal` (`page_rec` in `src/daemon/web/write.rs`); the
  receiving computer refuses it with "no session called ..." unless a terminal of that person registered there
  (`src/daemon/mail.rs` around line 1050). That is today's refusal in moment 1.

### New frames (all behind one new feature, `live-room-v1`, announced like `live-v1`)

| Frame | Direction | Carries | Kept |
|---|---|---|---|
| `LiveNear { session, writing, shown, view, turn, file, line }` | guest to host, host to guests (the host stamps the person from the link, as it does for `GuestSend`) | Where someone looks, whether they write, whether their words are shown | Memory, last value per person |
| `LiveDraft { session, v, at, del, ins }` | same | A splice of the writer's own shown box (per person, so no merging) | Memory only, dropped on send, hide, leave, end, link loss; never in `st.items` |
| `LivePoint { session, turn, file, line, step }` or a clear | same | A point | Memory, until the next turn ends |
| `LiveAsk { session, what: drive or answer, withdraw }` and `LiveAskReply` | guest to host and back | Ask to drive, ask to answer requests, offer and accept | Memory; the outcome is a notice event |
| `Event::Piece { turn, text }` inside `LiveEvent` | host to guests | The agent's words as written, batched every 100 ms | Never kept: the finished `Text` is |
| `Event::Notice` kinds `fate`, `decided`, `left`, `came-back` | host to guests | The fate of a suggestion, a decision written down | Kept, as events are today |

`Event::Piece` must go only to guests that announced `live-room-v1`, since an older guest cannot read an unknown event
tag inside `LiveEvent`. The knock is not a live frame: it is a message (`Wire::Msg`) to the person's mailbox with one
new optional field, `knock: { session, turn, line, grant }`, which older engines ignore (serde ignores unknown fields;
`Message` has no `deny_unknown_fields`), so it waits for an away computer like any mail. New `Fate` stages: `shown`,
`given`, `answered`, `set-aside`.

### Files

| Part | Files | About |
|---|---|---|
| A person's mailbox always takes mail (moment 1, 7) | `src/daemon/mail.rs` (accept `<own person>/terminal` with no terminal registered) | 20 lines |
| A guest is told what became of a suggestion; the guest keeps the turns at the end | `src/web/page.js`, `src/web/follow.js` (the receipts and the history already exist) | 60 |
| Words as they are written | `live_claude.rs` (add `--include-partial-messages`, parse `stream_event` text deltas), `live_codex.rs` (`item/agentMessage/delta`), `src/live.rs` (`Event::Piece`, not kept), `src/daemon/live.rs` (batch, fan out by feature), `web.rs` (stream line), `page.js` | 250 |
| The people line, writing marks, shown words, points, following | `src/net.rs` (frames, feature), `src/daemon/live.rs` (host relay, guest take, memory only), new `src/daemon/web/room.rs` (`POST /api/room/near`, `/draft`, `/point`), `web.rs` (route arms, a separate stream line kind that does not rebuild `live_page`), new `src/web/room.js`, `page.css` section | 900 |
| Goodbye when a tab closes | `web.rs` (a `/bye` route that ends the token's stream at once), `api.js` (on `pagehide`, a `fetch` with `keepalive`; not tried under the page's CSP) | 40 |
| Ask to drive, offer, handover at the turn's end, the window once per person per session | `src/daemon/drive.rs` (a "may drive in this session" right apart from "drives now"; today a pass is a drive grant with a new epoch), `src/daemon/confirm.rs` (window words), `live.rs`, `room.js` | 450 |
| Suggestion endings (take into prompt, answer, why) | `src/joined.rs` (receipt notes), `live.rs`, `page.js` | 200 |
| Ask someone in (knock) | `src/proto.rs` (`Message.knock`), `mail.rs`, `src/daemon/web/write.rs` (route, with the watch right through the same window), `write.js`, `main.rs` (`huddle open SESSION --turn N`) | 350 |
| Requests to a named teammate in a room | `src/daemon/gate.rs` and `src/daemon/web/rights.rs` (a rule scoped to one session, from the page), `live.rs` (answer the host's request for a call the gate already allowed, same tool and input hash), `page.js` | 300 |
| Since you left, decisions, the record | `src/daemon/history.rs` (a `decided` row, local only; fates), `room.js` | 350 |
| Doors | `src/statusline.rs` and `StatusLineInfo` in `src/proto.rs` (up to three lines, what waits for you, room people; a read-only peek so reading does not mark mail read), `src/setup.rs` (`refreshInterval: 2`; install the mod and the Codex provider), `src/mcp.rs` (the Codex statusline tool and resource, from `codex_huddle_statusline.py`; `suggest_asking`), Antigravity `product` read (`agy_huddle_statusline.py`), new `integrations/claude-code/` (the mod, from `mod-huddle-beside`, without drafts), `src/skill.md` | 900 |

About 3,800 lines in all, in eleven parts that can be built and landed one at a time; the first three need no new
frame.

### Traffic at 5 people in one room (the host and 4 guests)

Computed with `design-a-work/traffic.py`: frames as JSON with the 4-byte length; about 60 bytes of UDP, IP and QUIC
header per frame (a rough figure); sizes of real-looking frames: `LiveNear` 135 bytes, `LiveDraft` 109, a piece of 45
characters 179.

| Case | The host sends | The host takes | Each guest sends | Each guest takes |
|---|---|---|---|---|
| All 5 type with words shown, 150 ms batches (the worst) | 107 frames/s, 18.5 KB/s | 27/s, 4.6 KB/s | 6.7/s, 1.2 KB/s | 27/s, 4.6 KB/s |
| All 5 type with words shown, 5 keys a second | 80/s, 13.8 KB/s | 20/s, 3.5 KB/s | 5/s, 0.9 KB/s | 20/s, 3.5 KB/s |
| The default: "writing" marks and where people look, sent on change (about 0.3 a second each) | 5/s, 1.0 KB/s | 1/s, 0.2 KB/s | 0.3/s, 0.06 KB/s | 1/s, 0.2 KB/s |
| Claude's words as written, 100 ms batches | 40/s, 9.7 KB/s | | | 10/s, 2.4 KB/s |

So even the worst case is under 30 KB/s at the host, small next to a call. What matters more is the host's daemon:
every frame wakes every page stream, and today a wake rebuilds `live_page` for each live session. Drafts, marks and
pieces therefore go on the page stream as their own small lines, never through `live_changed`. Each of the host's own
keystrokes is one `POST` on loopback to its own daemon, batched at 150 ms by the page.

---

## Where starting from the page breaks (followed to its end)

1. **To be in the room, a Claude Code host leaves Claude Code.** A live Claude Code session is run by Huddle with
   `claude -p` and is used from the page (D1); the terminal must be closed while it runs (Huddle refuses to send while
   another process holds it). For people who live in the terminal, "come and look" from their own session costs a move
   (moment 10, "Look together"). Codex hosts stay in Codex (D2), so the two agents differ.
2. **Moment 10 is outside the room.** When nobody opens the page, all this design gives is doors: ambient lines and
   one-key answers. Following, pointing, writing together and approving for someone exist only in the room.
3. **Doors are thin, and only one can be answered.** Claude Code with the mod can take a key (proven in a terminal
   only). Codex's footer and Antigravity's line cannot; Antigravity's does not even refresh while the person sits
   idle. The desktop apps, VS Code and phones have nothing proven. Without the mod, the page is the only place to answer.
4. **The mod is a plugin with function hooks on Claude Code 2.1.357.** It was loaded with `--plugin-dir`; how Huddle
   installs and keeps it working across Claude Code versions is not known.
5. **Two screens.** Someone in a room who is also in their own Claude Code looks at two places. The tab title and the
   doors help; nothing makes them one.
6. **The window throttles the senior.** Approving for a teammate is a window each time, and 3 windows in 10 minutes is
   the limit, so delegation suits rare risky kinds only. Handing over once per person per session without a window
   again is a change to a rule of today, for the owner to decide.
7. **Person-first messages change what agents can do.** An agent that waits for a teammate's agent still works; an
   agent that waits for a person's message to arrive in its context now waits for that person to put it in. The page's
   "Write to it" stops waking agents by itself.
8. **The host's computer is the hub.** If it goes, the room goes for everyone (today too); what each guest received
   stays in their record.

## What I ran, what I only read, and what I could not run

- **Ran:** only `design-a-work/traffic.py` (the arithmetic above). No Huddle, no agent, no browser.
- **Read:** the four notes in full; in /home/user/huddle-p9-page: `docs/page.md` in full, DESIGN.md "Live sessions"
  (parts, permission requests, interrupt, handover, attribution, ending) and "Status line", `src/net.rs` (`Wire`,
  `Presence`, framing, feature checks), `src/live.rs` (limits, `Event`, `Info`, `Action`), parts of
  `src/daemon/live.rs` (fan-out to guests), `src/daemon/web.rs` (`web_stream`, page constants),
  `src/daemon/web/write.rs` (`page_rec`), `src/daemon/mail.rs` (the refusal), `src/daemon/live_claude.rs` (its
  arguments and `parse`), `src/daemon/live_codex.rs` (item types), the proof mod's `hooks/register.tsx`.
- **Could not run, or did not:** none of the new parts; every time marked (e) is a sum of measured parts, not a
  measurement. The 23.5 s between bob's grant and alice's first sign today (01b) is not explained here; the design
  has the ask carry the grant, but if the grant itself takes that long to arrive, Go in has to wait for it.
