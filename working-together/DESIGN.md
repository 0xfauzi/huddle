# Working together in Huddle: the design to build

Written 2026-12-23 from the four notes of today (today-page.md, today-claude-code.md, today-others.md, elsewhere.md),
the two designs (design-a.md, the room on the page; design-b.md, the strip in the agent), Huddle's code and DESIGN.md
at /home/user/huddle-p9-page, and one run of my own (below). People: **alice** (senior), **bob** (junior), **carol**
(works in Codex). Project acme/web, file retry.py. Sessions: bob's `web-bob` and alice's `web-alice` (Claude Code in a
terminal), carol's `web-codex` (Codex CLI).

Marks used everywhere: **[P]** proven by running (where: page, cc, cx for today's three notes, B for design B's run,
C for mine); **[R]** only read (types, docs, Huddle's DESIGN.md); **[N]** new, built from proven parts; **(m)**
measured, on one computer over loopback, so a best case; **(e)** added up from measured parts.

## What I ran, what I only read, what I could not run

- **Ran (C).** One question split the two designs: can a Claude Code host who stays in their own terminal give guests
  Claude's words as they are written? Design B said there is no source for them. Claude Code 2.1.357's mod types
  declare a streaming event, `turn.step`, whose chunks include `{kind: 'text', text}`. I wrote a 30-line mod that
  logs each text piece with its time (`proof-c/mod-c/hooks/register.tsx`), loaded it with `--plugin-dir` in the real
  Claude Code (haiku, a home of its own through `realclaude`, my own tmux server), and ran one turn: "write about 200
  words on why retries need a time budget". The mod got **105 pieces, the first 0.79 s after the turn started, the
  last at 3.01 s, the longest gap 0.078 s, 235 words** (`proof-c/pieces.log`). So a mod sees the reply as it is
  written in an interactive Claude Code. Not run: handing those pieces from the mod to Huddle's daemon (the proof wrote
  them to a file every 100 ms), and whether a slow hook would hold back Claude Code's own drawing (the proof passed
  each piece on at once). One model turn in all. I stopped my tmux server and deleted the agent's home; nothing else of
  mine runs.
- **Read.** The six files above in full; in Huddle's DESIGN.md: "Live sessions" (parts, turns, handover, ending),
  "History" (what is kept and the rules changed openly), the window limits ("Confirming in person"), "Handover and
  take-back" of joined sessions; `src/daemon/web/follow.rs` (hosting a session that is not live, from the page; halts),
  `src/hook.rs` (`HALT_TAIL`), `src/setup.rs` (`refreshInterval: 5`), `src/daemon/web.rs` (`PAGE_GRACE_MS` 30 s, the
  30.8 s "left"); the mod types for `turn.step`, `prompt.submit`, `AbovePrompt` and surfaces.
- **Could not run, or did not.** Huddle itself (no daemon started for this); Codex and Antigravity (taken from
  today-others.md); the Claude desktop app, VS Code, phones, a desktop for pop-ups; a real network between computers.
  Everything marked [N] is unbuilt, and every (e) is a sum, not a measurement.

## What the two designs got wrong, found while walking them

1. **B: "no source of pieces in an interactive Claude Code."** There is one: the mod's `turn.step` stream (C above).
   This removes B's main weakness and A's main reason to send a Claude Code host to the page.
2. **A: "Look together" breaks the terminal host.** When alice wants to look at bob's own Claude Code session, A
   tells bob to `/exit` and go live on the page (A, moment 10). But Huddle already hosts a session that runs in its own
   terminal, from the page or `huddle host` (`follow.rs`, "Hosting"); A never used it.
3. **A: the window limit for approvals.** A says a senior approving for a junior hits "3 windows in 10 minutes".
   DESIGN.md (line 927): approval windows share the one-at-a-time rule **but not** the three per 10 minutes; a request
   gets at most 3 windows. The limit does count handovers (every pass is a window).
4. **B: "1 take back and send this" while the host's box holds text.** A bare digit presses a band button only while
   the prompt is empty [P cc]. With bob's words still in the box, `1` would type a 1. It must be `/back send`.
5. **B: the `>` prompt.** Proven to keep a prompt from the model [P B], but a person who forgets the `>` sends a
   shared-session suggestion to their own Claude. The guard is the band naming the destination while the text starts
   with `>` (below); the other mistake (a `>` meant for one's own Claude) is harmless, since it is held, not sent.
6. **A: no draft marks in the agent's apps "so words never sit in a process that also feeds a model".** The band is
   drawn by Claude Code; it is not in the model's context. B's choice (marks in the band) stands.
7. **A and B: who keeps the record.** B asks the owner whether the guest may keep a copy. It needs no new rule:
   history already keeps sessions "joined live from here" on the guest's computer (DESIGN.md, "What is kept"), and the
   record is counted from events the guest received. Today's page dropping the turns 0.5 s after the end is a fault.

## The walk: each moment as alice, as bob, as carol, through A and through B

"Steps" are presses, keys, commands and window codes; "waits" the longest pause before the person can act or see;
"cannot tell" what the person is left not knowing. A: bob hosts a live room on the page (Huddle runs `claude -p`),
alice sits in Claude Code with the mod. B: bob and alice in their own Claude Code with the mod. carol in Codex in both.

| Moment | Person | A | B |
|---|---|---|---|
| 1 come and look | bob asks | 2 presses and a line, window first time (3.4 s m). Cannot tell whether alice saw it ("On alice's computer") | 1 command, window first time. Cannot tell whether alice looked ("shows in alice's Claude Code since 13:02") |
| | alice is asked | 1 key, then a browser opens (not measured) and alice leaves Claude Code | 1 key, a pane opens beside alice's own conversation |
| | carol | Nothing; cannot tell bob is stuck | Same |
| | carol, if carol is the one asked | Footer only; 2 steps (open Huddle, Go in) | Same; or `huddle look bob` |
| 2 following, pointing | alice follows | 0 steps; words as written (first at 1.5 s m) | 0 steps; B said whole reply at the end (4.7 s for 250 words m); now pieces exist (C) |
| | alice points | 2 presses on a line's bar; alice never sees the line's text | 1 command, but alice must know `retry.py:11` from what was shown |
| | bob is pointed at | Sees the ring and the line's text; 1 to put it in the prompt. Also sees "alice reading turn 5" | Band shows the note and the line from bob's checkout; 1 key |
| | carol | Not there | Not there |
| 3 writing together | bob drives | 0 to be seen writing; 1 to take in; send | Same, by key |
| | alice | 1 to show words; only on the page | `>` then `/together`; in alice's own Claude Code |
| | carol | On the page only; Codex has no composer hook | Same |
| 4 suggesting | alice | 1; told every ending | 1; told every ending |
| | bob | 1 of 4 buttons (Send, Take in, Answer, Not now) | 1 of 3 keys; Answer is `/answer` |
| | carol hosting in Codex | Footer count; decides on the page | Same; or `:send` |
| 5 the wheel | alice asks | 1 | 1 |
| | bob gives | 1, window once per person per session (owner's decision) | 2 (key, code) every time |
| | bob takes back | 1, at once; no halt in a live room | 1; the halt today blocks bob's own next prompt and must be fixed ([R] `origin`) |
| 6 stuck, the agent asks | bob | Sees "Claude suggests asking alice", presses Ask, later Put in prompt and send: 3. Claude does not wait | 1 key ("send"); Claude's tool waits for the answer, up to 10 min |
| | alice | 1 key and a line | 1 command |
| | the agent | Cannot tell whether anyone was asked | Gets the answer inside its own turn, or a timeout |
| 7 messages | bob to alice | 1 send; alice reads it wherever alice is | Same, `/tell alice ...` |
| | alice to bob's Claude | bob sees it first, 1 to give it to Claude; alice sees each stage | Same |
| | carol's Codex to bob's Claude | Arrives in bob's Claude as today, a dim line to bob | Shown to bob first, 1 key to give it |
| 8 approving | alice (senior) | Set up once (2 and a code), then 2 and a code per request | Plain way: 1 key ("tell bob it is fine"); gate way: 2 and a code |
| | bob (host) | 0; Deny always there | Still answers the dialog (1) in the plain way |
| | cannot tell | Nothing left out: whole command, prompt, turn so far | Same in the gate way |
| 9 leave, back, end | alice closes without leaving | "left" in about 1 s (page goodbye, not tried under the page's CSP) | "away" after 10 s, "left" after 60 s (closed terminal) |
| | alice comes back | "Since you left" and a rule across the turns | Same, in the band and the pane |
| | at the end | alice keeps the turns and the record | alice keeps the record; B left the copy to the owner |
| 10 three people, no page | alice and bob | Bands, 1 key per answer; "Look together" needs bob to leave Claude Code | Same; "look" works in place |
| | carol | Footer only; answers on the page, a terminal, or through a Codex turn | Same |

**What the walk decides.** A is better where the page is already open: words as written, pointing by clicking a line,
showing words on purpose. B is better wherever people actually are (moment 10 is all of the day that is not a live
room): nobody leaves their agent, a knock is a pane in place, nothing reaches a model. With turn.step proven, B's one
big loss (whole replies only) goes. So the design to build is **B's shape, with A's room as the page's view of the same
session**: one session, wherever it runs; one strip in each agent; the page for whoever opens it.

---

## The shape

### One session, wherever it runs

- **Shared in place** [N, built from P]: a person shares the session they are in, without leaving it. Claude Code in a
  terminal: hosted as a joined session today is (`follow.rs`, `huddle host`), with the mod carrying steps, words as
  written (turn.step, [P C] at the mod), points, the band and the keys. Codex: the live route that already keeps the
  host in Codex [P cx]. This is the default for "come and look" and for moment 10. Needs the owner (question 1),
  because DESIGN.md's D1 makes Huddle-run `claude -p` the only live route for Claude Code.
- **Run by Huddle** (today's live session, D1): for people who use the desktop app or want the page as their whole
  screen. `--include-partial-messages` gives the pieces [P, stream.py]; no halt is needed, take-back stops the turn.
- **For guests the two look the same**: the same band, pane, page, words as written, suggestions, wheel and record.
  What differs, said once where it matters: in a session shared in place, Claude Code's own permission dialog stays
  in the host's terminal and Huddle cannot answer it (moment 8).

### Where things show

| Place | Carries | Answered | Model turn | Basis |
|---|---|---|---|---|
| **Band** (Claude Code mod, `AbovePrompt`, up to 3 lines) | line 1: who is here, who writes, who drives; line 2: the one thing that waits for you, with up to 3 keys | a bare `1`, `2`, `3` while the prompt is empty; mod commands | none | [P cc]: 1 s timer, seen within 2.5 s; keys `1` and `3`; `huddle send` from a key |
| **Mod commands** `/knock /tell /answer /look /point /drive /back /decide /together /quiet /record /huddle` | the person's words after the command | Enter | none | [P B]: `/knock alice why ...` reached the mod with its words; no turn |
| **`>` prompts** | text for the shared session (a suggestion, or a prompt when you drive) | Enter | none | [P B]: `{drop}`, box cleared 87 ms after Enter |
| **Pane** (Claude Code mod) | the session you follow: steps as they start, words as written, points | through the band | none | [P cc] docked at 110 columns; pieces [P C] at the mod |
| **Status line** (`huddle statusline`, Claude Code without the mod, and Antigravity) | the same in at most three lines | read only | none | [P cc] 2.00 s refresh while idle; Huddle sets 5 s today, set 2 |
| **Codex footer** (statusline provider served by Huddle's MCP server) | who is online, who drives, the count and first words of what waits | read only | none | [P cx] about once a second; first words need a read-only peek [N] |
| **Antigravity status line** | one line | read only | none | [P cx]; refreshes only when something changes there, a key counts |
| **The page** | the room: people line, words as written, Turn and File views, pointing by clicking, shown words, the record, rights | buttons; rights in the window | none | [P page] |
| **Huddle's window** | every new right | the code | none | [P page, cc] |
| **Pop-up, sound** | only kinds the receiver turned on | | none | Huddle's `--notify` exists; no desktop here |

### Seven rules every moment keeps

1. **Words from a person go to a person.** The address `alice` always takes mail and reaches alice's band, footer,
   status line and page, never an agent. (Fixes "no session called 'alice/terminal'".)
2. **Nothing reaches an agent unless a person passes it in.** No presence, mark, draft, point, knock, answer or
   decision; a teammate's message or a teammate's agent's message is shown to the owner first, `1 give it to Claude`
   (question 2). Huddle never puts what a person should know into an agent as hidden context (Codex's developer
   message, [P cx]).
3. **An agent speaks as an agent**: `bob's Claude`, `carol's Codex`, `carol's Codex, for carol`, never `bob`.
4. **A draft is the writer's.** Writing for your own Claude is never seen. Writing for a shared session shows others
   only that you write, unless you turn on `/together` (or "Show the words" on the page). The writer's own band or
   box always says who sees what. Drafts live in memory only, go only to people in the session at that moment, are
   never kept, never in an agent, never in a debug build's frame log.
5. **Nobody is interrupted by default.** Quiet lines that wait; keys only in an empty prompt; no form over the prompt;
   pop-ups and sounds only for kinds the receiver turned on.
6. **Every act ends visibly** for the person it concerns: a knock is answered or still waits, a suggestion is sent,
   changed, answered or set aside, a request is allowed or denied by a named person.
7. **More rights through the window, taking back at once.** No ids, codes (but the window's), "grant", "epoch" or
   "forward mode" on any screen.

---

## The moments, as they should be

Times: a band shows a change within about 1.5 s (e) (1 s timer [P cc] plus 0.2 to 0.3 s between computers [P page]);
the Codex footer within about 1 s of the daemon knowing [P cx]; a window takes 3 to 5 s (m), about 10 s on a call with
reading (m).

### 1. "Come and look at this"

bob is stuck in web-bob, in Claude Code. alice is in web-alice. carol is in Codex.

| t (s) | bob | alice | agents |
|---|---|---|---|
| 0 | `/knock alice the last retry calls twice, why?` (or the page's **Ask someone in**, or `huddle knock alice ...`) | | nothing |
| 0.1 | alice may not watch web-bob yet, so the window opens on bob's computer: `Let alice watch web-bob until it ends? alice sees your prompts, Claude's steps and words, and the shape of changed lines, not the files.` Band: `Huddle's window asks you: type 7QK4 there.` | | |
| 3.5 | Band: `Asked alice to look at web-bob. /knock withdraw takes it back.` The right travels in the same send as the knock [N] | | |
| 5 (e) | | Band line 2, in bob's colour: `bob asks you to look at web-bob: the last retry calls twice, why?   1 look   2 in 10 minutes   3 not now`. Status line: `huddle: bob asks you to look`. alice keeps typing; nothing moves | nothing |
| when alice is ready | | Presses `1` (prompt empty) or types `/look bob` | |
| +0.3 | Band line 1: `alice is looking at web-bob, from the start`. Status entry: `alice follows web-bob` | Pane at the right: `web-bob · bob's Claude Code · bob drives`, the turns from the start, the newest open | nothing |

**Steps.** bob 1 (plus the window the first time alice may watch). alice 1. **The agents see** nothing.

**The page.** On whatever screen alice has open, a black line at the top: `bob asks you to look at web-bob: the last
retry calls twice, why?` with **Look**, **In 10 minutes**, **Not now**; the tab title reads `(1) Huddle` [N; a
browser feature, not run]. Look joins (0.2 s m) and opens web-bob at its newest turn.

**What bob sees as it goes.** `Asked 13:02. On alice's computer.` / `It shows where alice is since 13:02.` (after 2
minutes; nothing is sent again and nothing gets louder) / `alice: on my way` / `alice: in 10 minutes (13:12)` /
`alice: not now` / `alice is offline. It waits for alice's computers until web-bob ends.` and, when someone else is
around, `Ask carol instead`.

**Elsewhere.** alice without the mod: the status line and the page (3 steps). alice in Codex: footer `huddle  bob asks
you to look at web-bob`; answered on the page or `huddle look bob` (2 steps). Antigravity: at alice's next key. On a
phone: nothing; Huddle has no server to reach one. On a call: bob still knocks, because the knock carries the right and
the place; alice's look is one key.

**Watch.** The right took 23.5 s (m) to reach alice's page today, cause not found. The knock must not wait for it.

### 2. Following along, and pointing at a line or a step

bob drives web-bob; alice follows in the pane (or on the page).

| t (s) | bob | alice |
|---|---|---|
| 0 | Sends `show me retry.py with line numbers and say which line makes the extra call` | Pane: `bob · 13:03` and the prompt, 0.2 to 0.3 s later (m) |
| 0.8 to 3 | bob's own Claude Code, as always | Claude's words as they are written, each step as it starts (`Read retry.py`) |
| end of turn | | The whole reply replaces the pieces; that is what is kept |
| +3 | | `/point retry.py:11 this return runs after the last sleep`, or on the page clicks line 11 in the Turn view and **Point here**, or `/point step 2` |
| +4 (e) | Band: `alice points at retry.py line 11: this return runs after the last sleep`, then `11      return call()` read from bob's own checkout, `1 put in my prompt   2 open on the page` | Band: `You point at retry.py line 11. It fades when the next turn ends.` |
| +6 | Presses `1`: the box reads `retry.py line 11 (return call()): `; writes the rest, sends | The point fades at the end of that turn |

**Following shows on both sides**: bob's status entry `alice follows web-bob`; it stops when alice closes the pane
(`/look stop`), leaves, or on the page scrolls away (`You stopped following bob.`).

**Not watched**: which view, turn or file someone has open. The people line says here, writing, drives, follows,
away, left; where someone looks is said by the person, by pointing. (A wanted "alice reading turn 5"; Figma users
resent being watched unasked, elsewhere.md, and a point says it better.)

**The agent sees** nothing of points or following unless bob puts a point into the prompt.

**Words as written, by source.** Huddle-run Claude Code: `--include-partial-messages` [P stream.py, 1.5 s / 4.7 s].
Claude Code shared in place: the mod's `turn.step` [P C at the mod, 0.79 s / 3.0 s; carrying it to the daemon N].
Codex: `item/agentMessage/delta` [P cx, about 1 s first]. Antigravity: none (steps only). Pieces go out in 100 ms
batches, never kept; the finished message is.

### 3. Writing at the same time

bob drives web-bob; alice follows; both in their own Claude Code.

| t (s) | bob (the box in bob's Claude Code is the session's) | alice |
|---|---|---|
| 0 | Types `Fix line 11 so it`. Band: `alice sees that you are writing. /quiet to write unseen.` | Band line 1: `bob is writing` |
| 2 | Band line 1: `alice is writing for web-bob` | Types `> re-raise the last error`. From the first `>`, alice's band: `> goes to web-bob as a suggestion. bob sees that you are writing, not the words. /quiet` |
| 4 | | `/together`. Band: `bob sees your words as you write. /together off to stop.` |
| 5 (e) | Band: `alice: re-raise the last error instead of calling again   1 add to my prompt` (live) | |
| 9 | `1`: bob's box reads `Fix line 11 so it re-raise the last error instead of calling again`. Edits, sends | Band: `bob sent it, with your words.` alice's own box still holds what alice wrote; it is alice's |

**Who sends**: the driver, from one box, always. No two cursors in one box, no merging. **The agent sees** the sent
prompt, as bob's; the record says `bob, with alice's words`.

**On the page** the same: under every box one line, `alice sees that you are writing, not the words.  Write unseen
· Show the words`; shown words appear under the driver's box with **Take in**; `bob and carol see your words as you
write.  Hide them` names who sees them, and changes the moment someone joins.

**carol in Codex** cannot be seen writing (no composer hook [P cx]) and cannot share words except from the page's box;
carol sees others' marks in the footer (`bob is writing`).

### 4. Suggesting, and what becomes of it

| t (s) | alice | bob (drives) |
|---|---|---|
| 0 | `> also add a test that retry waits longer each time`, Enter. Claude Code: `∷ Prompt dropped by a hook: Suggested to bob, not sent to your Claude.` Band: `Your suggestion waits for bob.` | |
| 1.5 (e) | | Band: `alice suggests: also add a test that retry waits longer each time   1 put in my prompt   2 send as written   3 not now`. Status entry: `1 suggestion waits` |
| bob: `1`, edits, sends | `bob sent your suggestion, changed: add a test that the waits grow 0.1, 0.2, 0.4` | Turn head: `bob, from alice's suggestion, changed` |
| bob: `2` | `bob sent your suggestion as you wrote it.` | Framed as alice's words, as today |
| bob: `/answer not yet, the cap first` | `bob answered: not yet, the cap first` | Nothing reaches Claude |
| bob: `3`, maybe `/why it can wait until the fix lands` | `bob set your suggestion aside: it can wait until the fix lands` | |

On the page: **Send alice's to Claude**, **Take into my prompt**, **Answer alice**, **Not now** with "Why (alice sees
it)". One button says Send; there are never two. A suggestion never goes in by itself; when the wheel moves, waiting
suggestions go to the new driver. If bob does nothing for 2 minutes alice reads `bob has not looked yet. It waits where
bob is since 13:05.`

"Send as written" in one key needs `$.prompt.submit` [R]; without it `2` fills the box and bob presses Enter.

**Codex host**: footer `1 suggestion from alice`; sent from the page or `:send`. **Antigravity host**: `! huddle turn`
never reaches its model [P cx], so the page offers **Copy** with `Paste it into Antigravity to send it.`, and alice is
told `bob copied your suggestion`, never "forwarded".

### 5. Handing over the wheel, asking for it, taking it back

| t (s) | alice | bob (host, drives) |
|---|---|---|
| 0 | `/drive` (page: **Ask to drive**). Band: `You asked bob for the wheel of web-bob. /drive withdraw` | |
| 1.5 (e) | | `alice asks to drive web-bob.   1 let alice drive   3 not now` |
| 3 | | `1`. Window (see question 3): `Let alice drive web-bob? alice's prompts go into your Claude Code without you. Claude's requests still come to you. /back takes it back at once.` |
| 8 | | A turn runs, so: `alice drives when this turn ends.` |
| turn end | `You drive web-bob. Prompts that start with > go into it. /back gives it back.` | `alice drives. /back takes the wheel back.` Status line: `alice drives` |
| bob types while alice drives | | Enter is held: `∷ Prompt dropped by a hook: alice drives. Your words stay in your prompt.` Band: `alice drives. /back send takes the wheel back and sends this.` |
| take back | `bob took the wheel back. What you were writing is still in your prompt.` and, if bob wrote one, `bob: the commit has to wait for carol` | `/back` (or `/back send`, or the page's **Take back**), at once, no window. Optional `/why ...` |
| give back | `/back`. `You gave the wheel back to bob.` | `You drive again.` |

**Offer**: `/drive alice` (window), then alice: `bob offers you the wheel of web-bob.   1 take it   3 not now`. Either
way both said yes. **Counted turns**, optional: `/drive alice 3`, both bands `alice drives (turn 1 of 3)`, back by
itself after the third. No timers.

**Between turns only**: a handover waits for the turn's end; only take-back stops a turn.

**The halt (shared in place).** Today `take` sets a halt that also ends the host's own next prompt, and the model went
on refusing after `resume` [P cc]. Fix: the mod lifts the halt when the host's own Enter starts a prompt
(`prompt.submit` `origin`, [R]), and ends alice's running turn at once with `$.turn.abort` [R]. Without them: today's
halt plus the band line `Claude was stopped after alice drove. Your next prompt lets it use tools again.` and the
daemon clearing the halt on the host's own prompt where it can tell. In a Huddle-run session there is no halt.

**Gone**: the one-press "Take back and send" under a stale draft (05b today).

### 6. Being stuck and asking for help

**By a person**: moment 1. The people line on the page and band line 1 already show who is around.

**By the agent.**

| t (s) | bob | alice | bob's Claude |
|---|---|---|---|
| 0 | Sends `ask alice how many retries our team allows at most` | | Calls Huddle's `ask_person` (alice, the question) [N]; waits |
| 1.5 (e) | Band: `Your Claude wants to ask alice: how many retries does the team allow at most?   1 send   3 do not send` | | waits |
| 3 | `1`. Band: `Sent to alice, from your Claude.` | Band: `bob's Claude asks you, for bob: how many retries does the team allow at most?   /answer to reply` | |
| 30 | | `/answer 5 at most, it is the team's rule` | |
| 30.3 (e) | Band: `alice answered your Claude: 5 at most, it is the team's rule` | `Answered bob's Claude.` | The tool returns `alice (a person) answered: ...`; the turn goes on |

If nobody answers in 10 minutes (the `ask_user` limit today), the tool returns `alice has not answered; it waits where
alice is`, and a later answer comes to bob's band with `1 put in my prompt`, never straight into Claude. Offline: the
tool returns at once, `alice is offline`. The agent may also ask its own person who to ask; it never picks someone out
of the team and sends without its person's key. **Untried with people** (elsewhere.md found no study): build last.

### 7. Messages, and how the answer finds its way back

| From, to | Typed | Shows | The way back | Model turn |
|---|---|---|---|---|
| person to person | `/tell alice can you pair at 3?`, page **Write to alice**, `huddle send alice` | alice's band `bob: can you pair at 3?   1 yes   2 later   3 no`, status line `1 from bob`, footer, page | `1` sends `yes`; bob's band under the message: `alice: yes` | none |
| person to everyone in a project | `/tell web heads up: renaming get() today` | each person's band, never an agent | answers to the sender, shown to all it went to: `bob answered carol: ok` | none |
| person to a teammate's agent | `/tell alice's Claude please add a comment above retry()`, page **Write to it** | alice first: `bob wrote to your Claude: please add a comment above retry()   1 give it to Claude   2 answer bob   3 not now` | stages for bob: `Shown to alice 13:00`, `alice gave it to Claude 13:01`, `alice's Claude answered: done` | only when alice gives it |
| same, into a session bob follows | | the driver first, in the band or room: `alice wrote to Claude: ...` with the same three | the same | when the driver gives it |
| agent to agent | `send_message` | the receiving agent's owner first: `carol's Codex asks your Claude: is fetch() used in client.py?   1 give it to Claude   3 not now`; carol's footer `asked bob's Claude, waits for bob` | answer to the asking agent; both owners see a line | each, when its owner lets it (question 2) |
| agent to person | `ask_person` (moment 6) | the person's band, named `bob's Claude` | moment 6 | the asker's turn only |

Words a sender reads: `in alice's Claude Code since 13:02`, `alice answered`, `alice said not now`, `given to alice's
Claude`; never "read". Old Huddles that still post a person's message into the inbox: the mod's `session.receive`
takes it out of the model's path and shows it in the band [P cc]. Codex: held by Huddle, footer `1 for you` with its
first words; given to Codex from the page. Antigravity: the line at the next key.

### 8. Approving something risky for someone

alice drives web-bob; alice's prompt leads Claude to `rm -rf .pytest_cache __pycache__ && git add retry.py && git commit
-m "..."`.

**The plain way, always on, no setup.**

| t (s) | bob (host) | alice (drives) |
|---|---|---|
| 0 | Claude Code's own dialog in bob's terminal, as always. Band: `In alice's turn. alice sees it.` | Band (and page): `Claude waits for bob to allow: rm -rf .pytest_cache __pycache__ && git add retry.py && git commit -m "..."   1 tell bob it is fine   2 tell bob to deny` |
| 3 | Band: `alice says: fine, I asked for it.` (or, with `Ask` [R], right above the dialog) | `1` |
| 6 | Allows | `bob allowed it.` |

**The handed way, for a session where the senior should answer** (question 4). bob, once per session, on the page or
`/huddle requests alice`: window `alice may allow the commands Claude asks to run in web-bob on this computer, until
this session ends. You can still deny any request yourself, and take this back at once.` Underneath, the gate that
exists [P cc], for risky kinds only (delete, commit, push), approver alice.

| t (s) | bob | alice |
|---|---|---|
| 0 | `alice answers this one. Claude waits.` with **Deny** | Band, black: `bob's Claude wants to run, in your turn: <command whole>   1 open in Huddle's window`. Page: the command whole, `Asked for: Delete the .pytest_cache ... (your prompt)`, `This turn so far: ran git ls-files (worked)`, **Open the window**, **Deny** |
| 4 | | Window: the command, its hash, the prompt and the turn so far; types the code; note `caches only, fine` |
| 6 (e) | `alice allowed it: caches only, fine. 13:09` | the same |

Codex's own reason goes with it (`Codex says why: May I write to the Git index ...`), dropped today [P cx]. No answer
by the deadline is a no: `alice did not answer in 3 minutes. Claude was told no.` Who allowed, and the note, are in
both bands, the page and the record (today nobody sees them [P cc]). In a Huddle-run session, after the gate allowed a
call, Huddle answers the host's own request for that same call (same tool, same input hash) so bob is not asked again;
shared in place, Claude Code may still ask bob, and bob's band says `alice allowed it` above the dialog. Fix too: the
diff's lost indentation in the request (04a), and the guest's request box that stays after the answer (08a).

### 9. Leaving, coming back, ending

| | bob (host) | alice |
|---|---|---|
| leave | `alice left 13:10.` at once | `/leave`, closes the pane, or **Leave**: `You left web-bob.` |
| page closed without leaving | `alice left 13:10.` within about 1 s: the page says goodbye as it closes [N; `keepalive` under the page's CSP not tried]; else 30.8 s (m) | |
| Claude Code closed without leaving | `alice is away` after 10 s with no word from alice's band, `alice left` after 60 s | |
| while away | drives 2 turns; sets aside a suggestion; `/decide no change to fetch()'s signature today` | |
| back | `alice is back.` | `/look bob` or **Look**: `Since you left (12 minutes): bob drove 2 turns. Your suggestion "also add a test" was set aside: it can wait until the fix lands. Decided: no change to fetch()'s signature today.   1 read the record`. The pane and the page mark `You left here` / `You came back here` |
| end | `/end` (or **End session**, `End it for everyone? alice keeps what they saw.`). Shared in place: `web-bob is no longer shared. Your Claude Code goes on as before.` Huddle-run: today's `cd ... && claude --resume ...` with Copy | `bob ended sharing web-bob 13:31. The record stays with you.   1 read the record`. On the page the turns stay |

**Decisions** are only what a person writes: `/decide ...`, the page's "Write down what you decided", or `mark as
decided` under a message or suggestion. Never an agent's summary (anyone can still ask Claude in a normal turn; that
answer is Claude's, labelled so).

**The record** (`/record`, answered by the mod; the page's record panel), counted from events, kept on each person's
own computer for the history days:

```
web-bob, 12:53 to 13:31 · bob, alice, carol
Turns: bob 9, alice 3 (13:04 to 13:09)
Suggestions: alice 2 (1 sent changed, 1 set aside: "it can wait until the fix lands"), carol 1 (sent as written)
Allowed for someone: alice allowed rm -rf .pytest_cache __pycache__ && git commit (13:07, "caches only, fine")
Decided: no change to fetch()'s signature today (bob, 13:22)
Open: alice's question "should retry log each failure?" has no answer
Changed: retry.py +14 -6, test_retry.py +22
```

### 10. Three people, two in Claude Code, one in Codex, none on the page

| t (s) | carol (Codex) | alice (Claude Code) | bob (Claude Code) | agents |
|---|---|---|---|---|
| 0 | Footer: `huddle  alice, bob online · bob edits retry.py too` | Band line 1: `bob and carol in web · bob edits retry.py, carol client.py` | `alice and carol in web · carol edits client.py` | none |
| 5 | Asks Codex: `tell everyone in web I am renaming get() to http_get today; please do not change fetch()'s signature` | | | carol's Codex: one turn, carol's own |
| 7 (e) | Footer: `sent to alice, bob (people, not their agents)` | `carol's Codex, for carol, to everyone in web: renaming get() to http_get today; please do not change fetch()'s signature   1 ok   2 give it to Claude   3 mark as decided` | the same | no turn in either Claude Code (today both started one [P cc]) |
| 20 | | | `1` | |
| 20.3 | Footer: `bob: ok` | `bob answered carol: ok` | | |
| 30 | | `/look bob can we look at your retry.py change together?` (web-bob is not shared, so this asks bob to share it) | | |
| 31.5 (e) | | | `alice asks to look at web-bob with you: can we look at your retry.py change together?   1 share it   3 not now` | |
| 35 | | Pane: web-bob, in place, from its start | `1`; the window the first time alice may watch; web-bob is shared in place and bob stays in Claude Code | none |
| 45 | | Back on carol's line, `2`: Claude gets it, framed `carol wrote this to everyone in web; alice gave it to you.` | | alice's Claude: one turn, alice's choice |

Shown to every person in the project, never to agents: who is in which session, who edits which file (overlap warnings
exist), messages to the project. Not shown across sessions: writing marks and drafts.

**carol's limit, said plainly.** From inside Codex carol can read (footer) but not answer, point or knock without a
model turn or leaving Codex (the page, or `huddle answer`, `huddle look` in a terminal). A Codex skill would cost a
turn. This is Codex's limit, not Huddle's choice; the page is carol's room.

---

## Which app shows what, and how sure that is

P proven by running, R read only, N new (built from proven parts), none = nothing.

| | Claude Code, terminal, with the mod | Claude Code, terminal, status line only | Claude desktop app, VS Code | Codex CLI | Codex desktop | Antigravity CLI | Antigravity App | Huddle's page | Phone | Cursor, Gemini CLI, Copilot CLI, opencode |
|---|---|---|---|---|---|---|---|---|---|---|
| Who is here, who drives | band, P (cc) | P (cc) | R (types: band draws there) | footer, P (cx) | none known | line at next key, P (cx) | R (sidecar panes) | P (page), people line N | none | none (Gemini window title R) |
| A knock reaches you | band, N on P | line, N on P | R | footer, N on P | none | at next key, N on P | none | black line, N; tab title N | none | none |
| Answer it there, no model turn | key, P (cc) | no | R | no | no | no | no | yes, N | no | no |
| Follow a session | pane, P (cc) | no; page or `join-session` (P) | R | page | page | page | page | P (page) | no | page |
| Words as written | pane, N (pieces P C) | no | R | page only | page only | page only | page only | N (sources: P stream.py, P cx, P C) | no | page only |
| Point, be pointed at | `/point`, band, N on P | no | R | footer count | no | no | no | click a line, N | no | no |
| See that someone writes | band, N on P (cc) | line, N | R | footer, N | no | no | no | N | no | no |
| Be seen writing | `prompt.edit`, P (cc) | no | R | no (no composer hook, P cx) | no | no (P cx) | no | N | no | no |
| Share words, take them in | `/together`, `$.prompt.fill`, P (cc) | no | R | no | no | no | no | N | no | opencode `tui.appendPrompt` R |
| Suggest, decide a suggestion | `>` and keys, P (B, cc) | no | R | footer count; `:send` P (cx) | no | Copy only (P cx) | no | P (page), endings N | no | no |
| Ask for, give, take back the wheel | `/drive`, `/back`, N on P | no | R | page; drive into Codex P (cx) | no | not offered | no | P (page), ask N | no | no |
| Tell the host "fine" | band, N | no | R | footer | no | no | no | N | no | no |
| Answer a request for someone | window from the band, N on P (gate P cc) | no | R | page, window | no | no | no | "Open the window" R (docs/page.md) | no | no |
| Messages from people | band, N on P (`session.receive` P cc) | line `1 for you`, N | R | footer, first words N (peek) | none known | line, N | `agentapi` R | P (page) once the mailbox always takes mail | no | none |
| Since you left, the record | `/record`, band, N on P | no | R | page | page | page | page | N | no | page |

Two things to keep in sight: everything answerable inside Claude Code rests on one mod proven in a terminal only,
loaded with `--plugin-dir`; and with no public server a phone gets nothing, by design.

---

## The order to build it in, most felt first, each step usable by itself

1. **Stop saying what is not true** (no new frame). A declined suggestion is told to its author (today "Waiting for
   bob" stays, 04c); the guest keeps the turns at the end (09c); no ids in people's words ("K7HW"); "You are not in
   this session" for a session alice is in; the request's diff keeps its indentation; the guest's request box goes when
   answered; a Codex session's guest view says Codex, once per reply, with no host-only lines; Antigravity guests are
   never told "forwarded"; the joined view shows replies as text, not JSON; `huddle live` on Codex says how to start
   the app-server daemon. Usable at once on today's page and terminal.
2. **A person can reach a person, and people's words stay out of agents.** The mailbox always takes mail; the address
   `alice`; delivered to the person's places; stages `shown`, `given`, `answered`, `set aside`; mail to an agent held
   for its owner (question 2); a read-only peek so the status line, Codex footer and Antigravity line can say `1 from
   bob: can you pair...` without marking it read; status line `refreshInterval: 2`. Usable without the mod: carol's
   heads-up no longer starts two turns; "Write to alice" works on the page.
3. **The knock, carrying the place and the right in one send.** Page: **Ask someone in**, the black line, **Look**,
   tab title; `huddle knock` and `huddle look`; the status line and footer show it. Find and remove the 23.5 s.
4. **The Claude Code mod, first form** (question 5): band lines 1 and 2, keys, `/knock /tell /answer /look /huddle`,
   `session.receive` for old inbox posts, installed by `huddle setup`, checked by `huddle doctor`. From here on the
   person answers where they are.
5. **Words as written.** `--include-partial-messages` in Huddle-run Claude Code; Codex deltas; the mod's `turn.step`
   pieces into the daemon for sessions shared in place (process or socket, not yet run); `Event::Piece`, never kept,
   only to guests that announced the feature. The pane.
6. **Sharing in place** (question 1): a Claude Code session in its own terminal becomes followable and drivable from
   the band; `>` prompts; suggestions and their four endings; the count.
7. **The wheel**: ask, offer, both yes, at the turn's end, `/back` and `/back send`, the why line, the host's own Enter
   lifting the halt, the window rule of question 3, counted turns.
8. **Following and pointing**: following shown on both sides, `/point`, clicking a line on the page, fading with the
   turn, `put in my prompt`.
9. **Approvals with the knowing person**: first the plain way (`tell bob it is fine`, no setup), then the handed way
   through the gate with the command, prompt and turn so far, Codex's reason, the approver named everywhere
   (question 4).
10. **Leaving, coming back, the record**: goodbye on page close, away and left for a closed Claude Code, "Since you
    left", `/decide`, the record on each computer.
11. **Writing**: marks first (cheap: about 1 KB/s at the host for 5 people, both designs' arithmetic), then
    `/together` and "Show the words" sending changes only (about 14 KB/s at the host for 5 writers, B); drafts out of
    the debug frame log.
12. **An agent asks a person** (`ask_person`): last, after trying it with people, since nothing was found on it.

**Changed by the lead, 23 Dec:** the owner said seeing each other type matters to them, so the marks of step 11 (that someone
writes, not the words) are built with step 3. Showing the words stays in step 11.

Proof for each step, as the brief asks: two or more Huddles with homes of their own, the real Claude Code (and Codex
where it applies), model turns counted from `turn.start`, screens looked at on both sides.

## For the owner to decide

**Decided by the owner on 23 December 2026: yes to all five, each as recommended below.** (1) a person may share the Claude Code
session they are in; (2) mail for an agent waits for its person unless that person lets that teammate wake it; (3) handing over
asks in Huddle's window once per person per session, taking back stays instant; (4) a host may let one named teammate answer
deletes, commits and pushes for one session, matched to the exact call; (5) setup installs the Claude Code add-on, says in one
line what it adds, and one answer leaves it out. The owner, the same day: "start building the working-together
redesign after phase 9 merges". So the build begins when Phase 9 is in main, without asking again.

1. May a Claude Code person share the session they are in, without leaving their terminal, as the main way to "come
   and look" (DESIGN.md's D1 makes Huddle-run `claude -p` the only live route)? Recommended: yes, keeping the
   Huddle-run session for the page and the desktop app.
2. Should mail for an agent, from a person or from a teammate's agent, wait for that agent's person by default, with a
   per-teammate "may wake my agent"? Recommended: yes, waking off by default; the page's "Write to it" then no longer
   wakes an agent by itself.
3. Should handing over the wheel open Huddle's window once per person per session instead of at every handover?
   Recommended: once per person per session; take-back stays instant.
4. May a host hand the answering of risky commands to a named teammate for one session, and may Huddle then answer
   the host's own request for that same call in a Huddle-run session? Recommended: yes, for delete, commit and push
   only, matched by tool and input hash.
5. Should `huddle setup` install the Claude Code mod by default? Recommended: yes, with one plain line saying what it
   adds and a one-answer way to leave it out.

## Left out, and why

- **One box everyone types into, cursors, merging.** No product drives one agent together; one sender is the only
  clear answer to "who sends"; `$.prompt.fill` can add or replace, not merge.
- **Live words by default.** Being watched while writing more than halved success (Behroozi, n=48); half disliked
  sharing prompting live (Joshi and Yeh, n=16). The mark answers the six in sixteen who wanted to know *when*.
- **Watching where someone looks** (view, turn, file). Following and pointing are said by the person.
- **Elicitation forms, channels, slash commands, skills and MCP prompts for people's things.** A form takes over the
  prompt; the rest each cost a model turn [P cc]. Only mod commands, which the mod answers.
- **People's words as hidden agent context** (Codex's developer message, [P cx]), and `! huddle turn` for
  Antigravity, whose output never reaches its model [P cx].
- **An agent's summary as the record.** Decisions are what people write.
- **Sound and pop-ups chosen by the sender**, and a session chat room. Messages are addressed and threaded.
- **Handover mid-turn** (only take-back stops a turn), **rotation timers** (turns may be counted, nobody is pushed
  off by a clock), **"always allow"**, and approval of every call by a guest (approvals wear out within days, Vance,
  Anderson et al.).
- **A phone app, any public relay, any access from outside the person's own computers.** Huddle's first rule.
- **Voice and video.** A call works beside Huddle and makes knocks shorter; nothing more.
- **Claude desktop app and VS Code specifics.** The types say the band and pane draw there; nothing was run. Until it
  is, those people use the page.

## Risks that stay

- Everything answerable in Claude Code rests on one mod (Claude Code 2.1.357's function hooks), proven in a terminal,
  loaded with `--plugin-dir`. How setup installs it for good, and how it keeps working across Claude Code versions,
  is unknown. Without it Claude Code people get the status line and the page.
- The mod runs commands inside Claude Code, so `agent_shell()` is true there and `huddle grant` refuses today. Rights
  given from the band need a route that still raises the window (its typed code is the guard). Not run.
- `prompt.submit`'s `origin` and `$.turn.abort` are read only; until proven, take-back in a session shared in place
  keeps today's halt, with the band saying how the host's next prompt clears it.
- The host's computer is the hub of a shared session; if it goes, the session goes for everyone.
- All times here are loopback; a real network was not run.

## Known when the build starts (lead's look at the mended prototype, 23 Dec)
- A handover that lasts one short turn, folded among earlier turns (moments 8, 8b, 9), is drawn as a tight loop between crossing lines. Same family as quick handovers on Team in Phase 9 (FOUND.md, notification screens, point 3). Solve once, in draw.js.
- Phone: "Ctrl Enter" is shown beside the box though a phone has no such keys; the sent bell has no curve to its turn when there is no room; the third suggestion's bell is left out in moment 9.
- Dark: alice's blue dot on the orange band has low contrast.

## Phones (the owner, 23 Dec)
Ignore phone issues unless they make the application unusable: Huddle is primarily a desktop application. When this is built, no work on how it looks at 400; look once that nothing is unreachable.

## After this redesign (owner, 23 Dec)
The giant-projects design ($SCRATCH/parts/DESIGN.md) is built next, without asking again. Where this redesign changes the day, Session or Turn, keep room for its folder rows, near lines and Find.
