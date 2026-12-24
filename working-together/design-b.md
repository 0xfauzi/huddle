# Design B: start from the agent

People stay in the Claude Code, Codex or Antigravity they already have open. Huddle lives at the edge of that
screen. The page is where one goes to look closer.

People: **alice** (senior) and **bob** (junior), each in their own Claude Code in a terminal; **carol** in Codex CLI.
Project `web` (acme/web), file `retry.py`. Sessions: bob's `web-bob` (Claude Code), alice's `web-alice` (Claude Code),
carol's `web-codex` (Codex).

How sure each part is, marked everywhere below:

- **[P]** proven by running, with where: (page) today-page.md, (cc) today-claude-code.md, (cx) today-others.md, (B)
  my own run for this design, described at the end.
- **[R]** only read (Claude Code 2.1.357's mod types, Huddle's DESIGN.md, vendor docs). Each [R] says what happens
  without it.
- **[N]** new: Huddle does not have it, and it is built from [P] parts.

## The idea in three sentences

1. Huddle adds one quiet strip to each agent people already use (a band above the prompt in Claude Code, a footer
   line in Codex, a status line in Antigravity) that says who is here, who is writing, and the one thing that waits
   for you, and it is answered with one key or one slash command that never reaches the model.
2. What a person says goes to people and stays out of every agent's context unless a person passes it in, an agent
   only ever speaks as that person's agent, and agent-to-agent mail is shown to the owner first.
3. The page is the magnifier: the reply as it is written, the line someone points at, the turn-by-turn record; every
   strip line opens the page at that spot, and every new right goes through Huddle's own window, while taking back is
   one command and works at once.

---

## Part 1. The one way of working

### The places, and what each can carry

| Place | What it carries | How it is answered | Costs a model turn | Basis |
|---|---|---|---|---|
| **The band** (Claude Code, terminal): a mod's `AbovePrompt`, up to 3 lines | who is here, who writes, the one thing that waits for you, with up to 3 keys | a bare digit `1`, `2` or `3` while the prompt is empty | no | [P] (cc): band redrawn by a 1 s timer, keys `1` and `3` pressed, `huddle send` run from a key |
| **Slash commands of the mod** (`/knock`, `/tell`, `/answer`, `/point`, `/drive`, `/back`, `/look`, `/decide`, `/together`, `/quiet`, `/record`) | the person's words, after the command | Enter | no | [P] (B): `/knock alice why does retry call twice?` reached the mod as `args="alice why does retry call twice?"`, answered by the mod, no `turn.start` |
| **`>` prompts** | a prompt typed in your own box that starts with `>` goes to the shared session (as a suggestion, or as a prompt when you drive), never to your Claude | Enter | no | [P] (B): `prompt.submit` returned `{drop}`, Claude Code drew `∷ Prompt dropped by a hook: Sent to bob's session, not to your Claude.`, no `turn.start`; the box was cleared by `$.prompt.fill` 87 ms after Enter |
| **The pane** (Claude Code): docked at the right of the conversation | the session you follow: turns, steps as they start, replies | keys only through the band | no | [P] (cc): docked at 110 columns, redrawn on change |
| **Mod status entry** under the prompt | one short line, for example `alice follows web-bob` | none | no | [P] (cc) |
| **Huddle's status line** (Claude Code, terminal; without the mod) | `huddle: on \| bob asks you to look \| alice drives` | none, read only | no | [P] (cc): refresh 2.00 s while idle |
| **Codex footer** (a statusline provider served by Huddle's MCP server) | who is online, who drives, what waits for you, first words of it | none, read only | no | [P] (cx): footer refreshed about once a second |
| **Antigravity status line** (`/statusline` command) | the same, one line | none | no | [P] (cx): it refreshes only when something changes in Antigravity (a keystroke counts), so it cannot call an idle person |
| **The page** | the reply as it is written, Turn and File views, pointing at a line by clicking it, the write-together box, the record, rights | buttons; rights through the window | no | [P] (page) |
| **Huddle's window** (native) | every new right: watch, drive, approve for someone | the code shown in the band or on the page | no | [P] (page, cc): the window with a typed code |
| **A pop-up** of the system | only if the receiver turned on pop-ups for that kind | click | no | [P] (cc): Huddle's `--notify` exists; no desktop here, so not seen |

What the band looks like (the frame of all scripts below; widths are 110 columns, as in the proofs):

```
alice is here, following web-bob                                                           (huddle)
alice suggests: also add a test that retry waits longer each time   1 put in my prompt   2 send as written   3 not now
───────────────────────────────────────────────────────────────────────────────────────────────────────────────
❯
───────────────────────────────────────────────────────────────────────────────────────────────────────────────
  huddle: on | alice joined | you drive
```

Line 1 is ambient and changes quietly. Line 2 is the one thing that waits for this person, oldest first; more waiting
shows as `and 2 more: /huddle`. Nothing in the band ever moves the prompt, takes the keys while the prompt holds text,
or reaches the model.

### Five rules every moment keeps

1. **Words from a person go to a person.** The address `alice` (a person, new) reaches alice's band, footer, status
   line and page, on every computer of alice's that is on, and no agent. Today it is refused ("no session called
   'alice/terminal'", page) or it starts a turn in alice's agent, which answers instead of alice (cc, cx). [N]
2. **An agent speaks as an agent.** Anything an agent sends is drawn as `bob's Claude` or `carol's Codex`, never as
   `bob`. Mail from a teammate's agent is shown to the owner first, with `1 give it to Claude`; the owner may turn on
   "teammates' agents may wake mine". [N] Today alice's Codex edited alice's file on bob's word, and alice's Claude
   answered bob's agent, with nobody asked (cx, cc).
3. **A draft is the writer's.** Writing in your own box for your own Claude is never seen by anyone. Writing a `>`
   prompt for a shared session shows the others only the words `alice is writing`, never the text, unless the writer
   turned on `/together`. The writer's band always says who sees it. Drafts are never kept, never sent to people
   outside the session, never shown to an agent. [N, built from P]
4. **Nobody is interrupted by default.** The band, the footer and the status lines change quietly. A pop-up comes
   only for kinds the receiver turned on (`/huddle pop-ups`). Nothing that reaches an agent's context is used to
   tell a person anything (Codex's hidden developer message, cx, is not used for anything a person should know).
5. **Rights go through Huddle's window; taking back is one command.** The band shows the code the window wants, as
   the page does today. `/back`, `/leave`, `3 not now` and every refusal work at once, with no window.

---

## Part 2. The ten moments, as scripts

Times are from the moment the first person acts. Where a time is measured it says (page), (cc), (cx) or (B); the rest
are what the design must reach, built from those numbers: a band shows a change within about 1.5 s (a 1 s timer [P]
plus 0.2 to 0.3 s between two computers on loopback [P page]; the draft band measured under 2.5 s [P cc]); Codex's
footer within about 1 s of the daemon knowing [P cx]; a window takes 3 to 5 s to read and answer [P page: 3.4 s from
press to typed code, about 10 s on a call with reading].

### (1) "Come and look at this": asking a teammate in

bob is stuck in `web-bob`. alice is in their own Claude Code, in the middle of their own work. carol is in Codex.

| t (s) | bob (Claude Code, hosts web-bob) | alice (Claude Code, own work) | Agents |
|---|---|---|---|
| 0 | Types `/knock alice the last retry calls twice, why?` and Enter. | | nothing |
| 0.1 | Band: `alice may not watch web-bob yet. Huddle's window asks you: type 7QK4 there.` Huddle's window: `Let alice watch web-bob for 2 hours? alice sees your prompts, Claude's steps and replies.` | | nothing |
| 3.5 | Types `7QK4` in the window. Band: `Asked alice to look at web-bob. alice may watch it until 15:04. /knock withdraw takes it back.` | | nothing |
| 5 | | Band line 2, in bob's colour: `bob asks you to look at web-bob: the last retry calls twice, why?   1 look   2 in 10 minutes   3 not now`. Status line: `huddle: on \| bob asks you to look`. alice keeps typing; nothing moves. | nothing |
| 40 | | alice's turn ends; prompt empty; presses `1`. | nothing |
| 41 | Band line 1: `alice is looking, from the start of web-bob`. Status entry: `alice follows web-bob`. | Pane opens at the right: `web-bob, bob's Claude Code · bob drives`, the turns from the start, the last one open. Band: `You follow web-bob. /look stop` | nothing |

**Steps.** bob: 2 the first time (command, code), 1 after (`/knock alice ...`). alice: 1 (a key; or `/look bob` if
the prompt holds text).

**The agent sees.** Nothing, either side. Today the same knock started a turn in alice's Claude, which reviewed
`retry.py` and answered bob's agent before alice did anything (cc).

**When alice is:**
- *at the computer, not looking*: the line waits in the band and the status line. bob's band after 2 minutes: `alice
  has not answered. It shows in alice's Claude Code since 13:02.` No pop-up unless alice turned on pop-ups for knocks.
- *slow*: `2 in 10 minutes` tells bob `alice: in 10 minutes (13:12)`, and alice's band brings it back at 13:12.
- *offline*: bob's band: `alice is offline. alice gets this when a computer of theirs is on, until web-bob ends.`
- *on a phone*: nothing reaches it. Huddle has no server, and no part of Huddle runs on a phone. alice learns of it at
  a computer. (Claude Code's mobile app may draw a mod's band [R, types], but there is no Huddle daemon behind it.)
- *in Codex*: footer: `huddle  bob asks you to look at web-bob`. Answered in a terminal (`huddle look bob`) or on the
  page (the black `Join` on web-bob). Codex has no way to answer from inside without a model turn [P cx].
- *in Antigravity*: the status line shows it at alice's next keystroke there [P cx], not before.
- *on the page*: web-bob's row on the project day carries the black wait `bob asks you to look` with `Join`.
- *without the mod*: the status line shows `bob asks you to look`; `huddle look bob` in a terminal.

**On a call.** bob says it. alice types `/look bob`: 1 step. The window is still bob's if alice had no right.

**Rests on.** Mod command with words [P B]; band and keys [P cc]; the window [P page, cc]. A grant reached the other
page only after 23.5 s (page, cause not found): the knock must carry the grant in the same send [N], so alice's `look`
does not wait for it. Running `huddle grant` from a mod: not run; the window needs a person to type its code, so a
model cannot pass it from its own shell either.

### (2) Following along, and pointing at a line or a step

bob drives web-bob; alice follows in their pane.

| t (s) | bob | alice | Agents |
|---|---|---|---|
| 0 | Sends `show me retry.py with line numbers and say which line makes the extra call`. | Pane: `bob · turn 6 · 13:03` and the prompt, 0.2 to 0.3 s later. | bob's Claude works. |
| 1 to 7 | Own Claude Code as always. | Pane, one line per step as it starts: `Read retry.py`, then its output with line numbers. | |
| 8 | | Pane: the whole reply when the turn ends. | |
| 12 | | Types `/point retry.py:11 this return runs after the last sleep`. | nothing |
| 13 | Band: `alice points at retry.py line 11: this return runs after the last sleep` and below it the line, read from bob's own checkout: `11      return call()`, with `1 put in my prompt   2 open on the page`. | Band: `You point at retry.py line 11 in web-bob. It fades when the next turn ends.` | nothing |
| 15 | Presses `1`: the box reads `retry.py line 11 (return call()): `. Types the rest, sends. | Pane: the new turn. The point fades at its end. | bob's Claude gets bob's prompt only. |

**Steps.** alice: 1 command. bob: 1 key, then writes as usual.

**Pointing at a step.** `/point step 3` points at the third step of the last turn: `alice points at step 3 of turn 6:
Ran python3 -m pytest`. On the page, clicking a line number in the Turn view does the same; the point shows in both
bands.

**Following shows on both sides**: bob's status entry `alice follows web-bob`; it stops when alice closes the pane
(`/look stop`) or leaves.

**Word by word.** For a Claude Code host in their own terminal, guests get each step as it starts (from Huddle's hooks
[P cc]) and the reply whole at the end of the message: Huddle has no source of the pieces in an interactive Claude
Code. For a Codex host the pane and the page show the reply as it is written: Codex sends `item/agentMessage/delta`
(195 to 240 pieces, first after about 1 s [P cx]), and Huddle drops them today (`live_codex.rs`, the `agentMessage`
arm of `item/started`). If a Claude Code host wants it word by word, they hand the session to Huddle (today's live
session, `claude -p`, where `--include-partial-messages` gives pieces [P, stream.py]) and use the page.

**When alice is away** the pane keeps going; coming back is moment 9. **Offline**: the join ends; bob's band `alice
left`. **In Codex**: no pane; the page or `huddle join-session`. **Without the mod**: `huddle join-session` in a second
terminal [P cc], fixed to show the reply as text, not JSON with `\n` (a fault seen today).

**Rests on.** Pane [P cc]; `$.fs.read` of the line on bob's computer [P cc, used by the mod]; `$.prompt.fill` [P cc].
The line's text never leaves bob's computer: alice sees only what tool outputs already showed under watch-full.

### (3) Writing at the same time: seeing each other write, shaping one prompt, who sends

bob drives web-bob; alice is a guest; both are in their own Claude Code.

| t (s) | bob (driver; bob's own box is the session's) | alice (guest) |
|---|---|---|
| 0 | Types `Fix line 11 so it`. | Band: `bob is writing`. |
| 0.1 | Band: `alice sees that you are writing. /quiet to write unseen.` | |
| 2 | | Types `> re-raise the last error instead of calling again`. alice's band: `bob sees that you are writing for web-bob. /quiet to write unseen.` |
| 3 | Band: `alice is writing for web-bob`. | |
| 4 | | Sends it (Enter): it becomes a suggestion (moment 4). Or, to shape one prompt together: |
| 4 | | Types `/together`. Band: `bob sees your words as you write. /together off to stop.` |
| 5 | Band: `alice: re-raise the last error instead of calling again   1 add to my prompt` (words, live, within about 1.5 s). | |
| 9 | Presses `1`. Box: `Fix line 11 so it re-raise the last error instead of calling again`. Edits to `Fix line 11 so it re-raises the last error instead of calling again, then run the test.` Sends. | Band: `bob sent it, with your words.` alice's own box still holds what alice wrote; it is hers. |

**Who sends.** Always the driver, from their own box. There is one sender and one box: no two cursors in one box
(see "Not to build").

**What the writer sees.** Every second that anyone can see anything of one's writing, one's own band says who and what
(`sees that you are writing` for the mark, `sees your words as you write` with `/together`). `/quiet` turns the mark
off for that session; `/together off` stops the words.

**The rules on drafts, and how this holds them.**
- *Never reaches an agent*: a draft travels only between daemons and bands; a band is not in the model's context. Only
  the person's own Enter sends anything.
- *Never kept*: the host's daemon holds the newest text of each writer in memory only, drops it at send, at an empty
  box, after 30 s with no change, and when the writer leaves; it is not in history.db, the activity log, or a debug
  build's frame log (that log records every frame today: drafts must be left out of it) [N].
- *Only to people already in the session*: the host's daemon passes draft frames only to the people joined at that
  moment; someone who joins later gets nothing earlier, only the next change.
- *Your own Claude's drafts*: a prompt that does not start with `>` is for your own Claude and is never shown, as a
  mark or as text, to anyone.

**What the agent sees.** Only the prompt the driver sent. The record says `bob, with alice's words`.

**When the other is away** nothing waits: a draft is not a message. **Offline**: their marks go. **Carol in Codex**:
Codex has no hook on its composer and no app-server message carries a draft [P cx], so carol's writing in Codex is
never seen; carol sees others' marks in the footer (`bob is writing`); to write together carol uses the page's box.
**Antigravity**: a draft in one terminal does not show in another even on its own shared server [P cx]; same as Codex.

**Rests on.** `prompt.edit` [P cc]; drafts shown in the other's band within 2.5 s through a shared folder [P cc]
(Huddle has no draft frame yet: [N]); `$.prompt.fill` append [P cc]; `>` dropped and cleared [P B].

### (4) Suggesting, and what becomes of it

| t (s) | alice (guest) | bob (driver) |
|---|---|---|
| 0 | Types `> also add a test that retry waits longer each time` and Enter. Claude Code: `∷ Prompt dropped by a hook: Suggested to bob, not sent to your Claude.` Box clears. Band: `Your suggestion waits for bob.` | |
| 1 | | Band: `alice suggests: also add a test that retry waits longer each time   1 put in my prompt   2 send as written   3 not now`. Status entry: `1 suggestion waits`. |
| **1 put in my prompt** | | Box holds alice's words; bob changes them to `add a test that the waits grow: 0.1, 0.2, 0.4` and sends. |
| | Band: `bob sent your suggestion, changed: add a test that the waits grow: 0.1, 0.2, 0.4` | The turn, in the record: `bob, from alice's suggestion, changed`. |
| **2 send as written** | Band: `bob sent your suggestion as you wrote it.` | It goes in framed as alice's words (`<huddle-turn from="alice">`, as today). |
| **3 not now** | Band: `bob set your suggestion aside.` and, if bob typed `/why it can wait until the fix lands`, `bob: it can wait until the fix lands`. | One key. |

**Steps.** alice 1. bob 1 (send as written) or 1 plus editing, or 1 (not now) plus optional `/why`.

**Every suggestion ends visibly.** Today a declined suggestion read `Waiting for bob` on alice's page 48 s later and to
the end (page). Here the daemon sends its end to the suggester in all three cases [N, a `Fate`-like receipt].

**What the agent sees.** Only what bob sends. A suggestion set aside never reaches any agent.

**When bob is away**: alice's band after 2 minutes: `bob has not looked yet. It shows in bob's Claude Code since 13:05.`
**bob in Codex** (carol hosting is the same): footer `alice suggests: also add a test…`; sent with `:send` in
Huddle's view [P cx] or from the page, not edited inside Codex. **An Antigravity host**: `! huddle turn` shows the text
to the person and the model never gets it [P cx], so for Antigravity the page offers `Copy` and says `Paste it into
Antigravity to send it.`; Huddle must stop telling the guest it was forwarded.

**Rests on.** `>` drop and clear [P B]; band keys [P cc]; `$.prompt.fill` [P cc]. "Send as written" in one key needs
`$.prompt.submit` [R types]; without it, `2` fills the box and bob presses Enter (2 keys).

### (5) Handing over the wheel, asking for it, taking it back

| t (s) | alice (guest) | bob (host, drives) | Agents |
|---|---|---|---|
| 0 | Types `/drive`. Band: `You asked bob for the wheel of web-bob.` | | |
| 1 | | Band: `alice asks to drive web-bob.   1 let alice drive   3 not now`. | |
| 4 | | Presses `1`. Band: `Huddle's window asks you: type 4MRX there.` Window: `Let alice drive web-bob? alice's prompts go into your Claude Code without you. Permission requests still come to you. Take it back at any time with /back.` | |
| 9 | | Types `4MRX`. Band: `alice drives. /back takes the wheel back.` Status line: `huddle: on \| alice joined \| alice drives`. | |
| 9.3 | Band: `You drive web-bob. Prompts that start with > go into it. /back gives it back.` | | |
| 20 | Sends `> run the test and show me the output`. | Own Claude Code shows it as alice's (`<huddle-drive from="alice">`, as today). | bob's Claude: a turn, told the text is alice's. |
| **Offer** | Band: `bob offers you the wheel of web-bob.   1 take it   3 not now` | `/drive alice` and the window, as above. | |
| **bob types while alice drives** | | bob's own prompt is held in bob's box: `∷ Prompt dropped by a hook: alice drives. Your words stay in your prompt.` Band: `alice drives.   1 take back and send this   3 keep it`. | nothing |
| **Take back** | Band: `bob took the wheel back. What you were writing is still in your prompt.` | `/back`, or `1` above. At once, no window. | A running turn of alice's ends at its next tool call (as today) |
| **Give back** | `/back`. Band: `You gave the wheel back to bob.` | Band: `You drive again.` | |

**Steps.** Asking: alice 1, bob 2 (key, code). Offering: bob 2, alice 1. Taking back: 1. Giving back: 1.

**Between turns.** A pass answered while a turn runs takes effect when it ends: `alice drives after this turn.` A
driver's prompt that arrives mid-turn waits for the turn's end: Claude Code merges a message sent mid-turn into the
running turn [P, DESIGN.md "Turns", measured] [N for the inbox route].

**Taking back mid-turn, and the fault it must not keep.** Today `take` sets a halt that ends every tool call, the
host's own next prompt included, and the model went on refusing after `resume` (cc). Here the mod lifts the halt when
the host's own Enter starts a prompt: `prompt.submit` carries `origin` (the person's Enter, a peer, a plugin) [R types;
my run logged the text, not the origin]. Huddle's hook cannot tell those apart today, which is why only an explicit
act clears the halt (`hook.rs`, `HALT_TAIL`). With `$.turn.abort` [R types] the mod could end alice's running turn at
once instead of at its next tool call. Without either: as today, plus a band line `Claude was stopped. /resume lets
it use tools again.`

**Rotation counted in turns** (optional): `/drive alice 3` gives the wheel for 3 turns; both bands show `alice drives
(turn 1 of 3)`; it comes back by itself at the end of the third.

**What the agent sees.** The driver's prompts framed as theirs [P cc, cx]. It is never told the wheel moved except
through that frame.

**Codex host (carol)**: footer `bob drives (direct)` [P cx]; carol's own typing in Codex still starts turns (Huddle
cannot hold Codex's composer): Huddle shows them as `carol, in Codex` and the driver sees them. **Antigravity**: no
drive path into an idle Antigravity [P cx]; not offered. **On a phone**: rights cannot be given (no window there).

**Rests on.** Band keys [P cc]; the window [P cc]; direct drive into Claude Code and Codex [P cc, cx]; `>` drop keeping
text in the box [P B: the dropped text stayed in the box until the mod cleared it].

### (6) Being stuck and asking for help, by a person or by their agent

**By a person**: moment 1 with `/knock` (a knock is the help request; it carries the place).

**By their agent.** bob asks Claude to find out how many retries the team allows.

| t (s) | bob | alice | bob's Claude |
|---|---|---|---|
| 0 | Sends `ask alice how many retries our team allows at most`. | | Calls Huddle's tool `ask_person` (person `alice`, the question) [N]. It waits on the answer. |
| 2 | Band: `Your Claude wants to ask alice: how many retries does the team allow at most?   1 send   3 do not send` | | waits |
| 3 | Presses `1`. Band: `Sent to alice, from your Claude.` | Band: `bob's Claude asks you, for bob: how many retries does the team allow at most?   /answer to reply` | waits |
| 30 | | Types `/answer 5 at most, it is the team's rule`. Band: `Answered bob's Claude.` | |
| 30.3 | Band: `alice answered your Claude: 5 at most, it is the team's rule` | | The tool returns `alice (a person) answered: 5 at most, it is the team's rule`, and the turn goes on. |

**Steps.** bob 1 key. alice 1 command.

**Why bob's key.** An agent asking a person goes out under bob's name ("for bob"); bob decides it goes. bob can turn
on "my Claude may ask teammates without me" (`/huddle let-ask on`). Today the agent could not reach alice at all, even
while alice was a guest in its own session (page): the person address fixes that.

**When alice is away or slow**: the tool's wait ends after 10 minutes (the limit `ask_user` has today); the agent is
told `alice has not answered yet; it waits in alice's band` and bob's band keeps `alice has not answered`. A later
answer comes to bob's Claude as a message framed as alice's, a person's, and to bob's band. **Offline**: the tool
returns at once: `alice is offline. Ask someone else, or wait.` **alice in Codex**: footer `bob's Claude asks you:
how many retries…`, answered in a terminal (`huddle answer`) or on the page.

**Rests on.** `check_inbox` long-poll and `ask_user`'s wait exist [P, DESIGN.md "What the agent sees"]; band and
command [P cc, B]. That nobody studied an agent asking a person (elsewhere.md) stands: try it with people first.

### (7) Messages: person to person, person to a teammate's agent, agent to agent, and the way back

| From, to | Typed as | Shows where | The way back | Model turn |
|---|---|---|---|---|
| person to person | `/tell alice can you pair at 3?` | alice's band (`bob: can you pair at 3?   1 yes   2 later   3 no`), status line `1 from bob`, Codex footer, page | `1` sends `yes` back; or `/answer ...`; it shows in bob's band under the question: `alice: yes` | none |
| person to everyone in a repo | `/tell repo:web heads up: renaming get() today` | each person's band | answers go to the sender and show to everyone it was sent to: `bob answered carol: ok` | none |
| person to a teammate's agent | `/tell alice/web-alice please add a comment above retry()` | alice's band first: `bob wrote to your Claude: please add a comment above retry()   1 give it to Claude   3 not now` | the agent's answer goes to bob's band as `alice's Claude: done` | only when alice presses `1` |
| agent to agent | the agent calls `send_message` to `bob/web-bob` | bob's band first: `carol's Codex asks your Claude: is fetch() used in client.py?   1 give it to Claude   3 not now`; carol's Codex footer: `asked bob's Claude, waits for bob` | the answer goes to carol's Codex and both owners see it: `bob's Claude answered carol's Codex` | in each agent, when its owner lets it |
| agent to a person | `ask_person`, moment 6 | the person's band, named `bob's Claude` | moment 6 | the asking agent's turn only |

**The answer finds its way back** because each message keeps its thread (`reply_to`, as today) and the sender's place
is a person or an agent session, never a terminal mailbox that only `huddle listen` reads (a fault today, cc, cx).

**Words a person reads, not "read".** Stages a sender sees: `in alice's Claude Code since 13:02`, `alice answered`,
`alice said not now`, `given to alice's Claude`. Never "read", as the page's spec already says.

**When the receiver is away**: it waits in their band; nothing pops up unless they turned it on. **Offline**: `waits
for alice's computers`. **Only on the page**: it is in the page's messages. **Codex person**: footer shows the first
line and a count [N: the daemon needs a read-only peek that does not mark it read, cx]. **Antigravity**: status line at
the next keystroke [P cx]; mail to the agent itself waits for the person's next prompt there [P cx].

**What is stopped.** Person messages no longer enter an agent's context as "Another Claude session sent a message"
(cc). For old Huddle builds that still post them into the inbox, the mod's `session.receive` takes them out of the
model's path and shows them in the band [P cc: carol's message, `{consumed}`, no turn].

### (8) Approving something risky for someone

alice drives web-bob (bob hosts). alice's prompt leads Claude to `rm -rf .pytest_cache __pycache__ && git add
retry.py && git commit -m ...`.

| t (s) | bob (host) | alice (drives) | bob's Claude |
|---|---|---|---|
| 0 | | | Asks for permission. |
| 0.1 | Claude Code's own permission dialog, in bob's terminal, as always. Band: `In alice's turn. alice is told.` | Band: `Claude waits for bob to allow: rm -rf .pytest_cache __pycache__ && git add retry.py && git commit -m "retry: re-raise last error"   1 tell bob it is fine   2 tell bob to deny` | waits |
| 3 | Band: `alice says: fine, I asked for it.` | Presses `1`. | |
| 6 | Allows once in Claude Code. | Band: `bob allowed it.` | runs |

**The other way, for teams that want it**: bob routes risky commands in turns alice drives to alice, with Huddle's
gate (`class:shell`, approver: the driver of the turn) [N for "the driver of the turn"; the gate itself P cc]. Then:

| t (s) | bob (host) | alice (approver) |
|---|---|---|
| 0 | Band: `Waits for alice to approve: rm -rf ... (alice's turn).` | Band, black: `bob's Claude wants to run, in your turn: rm -rf .pytest_cache __pycache__ && git add retry.py && git commit -m ...   1 open in Huddle's window` |
| 2 | | Presses `1`. Huddle's window shows the whole command, the prompt that led to it, and what the turn did so far; code `R2PT` in the band. |
| 8 | Band: `alice allowed it: caches only, fine.` Claude Code may still ask bob too, if bob's own settings ask for this command. | Types the code, allows, note `caches only, fine`. |

**Steps.** Plain way: alice 1 key, bob as always. Gate way: alice 2 (key, code).

**Why not move Claude Code's own dialog.** In an interactive Claude Code that dialog belongs to bob's terminal;
Huddle cannot answer it from another computer, and should not. What Huddle adds is the knowing person's word beside it,
and the gate where a team wants a second person. Claude Code's mod `Ask` (text above a permission prompt) could put
`alice says: fine` right above the dialog [R types]; without it, it is the band's line above the prompt.

**Today's faults this removes.** The approver learned of a gate request only by running `huddle approvals` in a third
terminal (cc); afterwards nobody saw who approved or the note (cc, cx). Here both are in the band and in the record.

**Approvals wear out** (elsewhere.md, rule 11): the gate is for a class of command the team chose, never every call.

**When alice is away**: the gate's wait runs out (30 s to 9 minutes, as today), which is a no; bob's band says
`alice did not answer in 3 minutes: it was not run.` **On a phone**: no window there, so no approval from a phone.
**Codex host**: Codex's own dialog in carol's terminal; Huddle's line carries Codex's reason, which it drops today
(cx).

### (9) Leaving, coming back, ending: what happened, what was decided

| t | bob (host) | alice (guest) |
|---|---|---|
| leave | Band: `alice left 13:10.` at once. | `/leave` (or closes the pane). Band: `You left web-bob.` |
| terminal closed without leaving | Band: `alice is away` after 10 s with no word from alice's band, `alice left` after 60 s. | |
| away 12 min | bob drives 2 turns; carol's suggestion sent; bob types `/decide no change to fetch()'s signature today`. | |
| back | Band: `alice is back.` | `/look bob`. Band: `Since you left (12 minutes): bob drove 2 turns, carol's suggestion was sent, 1 decision: no change to fetch()'s signature today.   1 read the record`. The pane marks the turns since alice left. |
| end | `/end`. Band: `web-bob is no longer shared. Your Claude Code goes on as before.` | Band: `bob ended sharing web-bob 13:31. The record stays with you.   1 read the record` |

**The record** (`/record`, answered by the mod, no model turn [P cc: a mod command answered with text]):

```
web-bob, 12:53 to 13:31 · bob, alice, carol
Turns: bob 9, alice 3 (13:04 to 13:09)
Suggestions: alice 2 (1 sent changed, 1 set aside: "it can wait until the fix lands"), carol 1 (sent as written)
Allowed for someone: alice allowed rm -rf .pytest_cache __pycache__ && git commit (13:07, "caches only, fine")
Decided: no change to fetch()'s signature today (bob, 13:22)
Open: alice's question "should retry log each failure?" has no answer
Changed: retry.py +14 -6, test_retry.py +22
```

**What was decided** is only what a person marked with `/decide` (or `1 mark as decided` under any message or
suggestion): people's words, never an agent's summary. The rest is counted from what happened, as `huddle digest`
counts today, by person and with what became of each suggestion.

**Where it is kept.** On each person's own computer, for the history days. The guest's copy is the record above, not
the transcript: a frame from the host's daemon at the end [N]. This sends something kept to another computer, which
the history rule today forbids except for a live guest's earlier turns: **the owner decides**. Without it, the guest
keeps what their own band and pane saw in memory until they close Claude Code, which is what today's page promises
and then breaks (page: the guest lost all 8 turns 0.5 s after the end).

**When someone is offline at the end**: they get the record when they are next on, if the host's computer is on.

### (10) Three people in one project, two in Claude Code and one in Codex, each in their own session

alice in web-alice, bob in web-bob (Claude Code), carol in web-codex (Codex). Nobody opens the page.

| t (s) | carol (Codex) | alice (Claude Code) | bob (Claude Code) | Agents |
|---|---|---|---|---|
| 0 | Footer: `huddle  alice, bob online · bob edits retry.py too` (from Huddle's overlap warnings, which exist). | Band line 1: `bob and carol in web · bob edits retry.py, carol client.py` | Band line 1: `alice and carol in web · carol edits client.py` | none |
| 5 | Asks Codex: `tell everyone in web I am renaming get() to http_get today; please do not change fetch()'s signature`. | | | carol's Codex: one turn (carol asked it), sends to `repo:web`. |
| 7 | Footer: `sent to alice, bob` | Band: `carol's Codex, for carol, to everyone in web: renaming get() to http_get today; please do not change fetch()'s signature   1 ok   2 give it to Claude   3 mark as decided` | The same. | No turn in alice's or bob's Claude. Today both started turns and each asked its own person a different question (cc). |
| 20 | | | Presses `1`. | |
| 20.3 | Footer: `bob: ok` | Band: `bob answered carol: ok` | | |
| 40 | | Presses `2`: Claude gets it, framed `carol wrote this to everyone in web; alice gave it to you.` | | alice's Claude: one turn, chosen by alice. |
| 45 | | Claude says the change in retry.py adds `max_delay` to fetch(). alice types `/tell carol my retry.py change touches fetch(): I will keep max_delay out`. | | |
| 46 | Footer: `alice: my retry.py change touches fetch(): I will…` and `1 for you` | | | |

**Steps.** carol 1 prompt (a model turn, carol's choice: from Codex that is the only way without a terminal). alice 2
keys and 1 command. bob 1 key.

**What each agent sees.** carol's Codex: carol's prompt and the receipts. alice's Claude: only what alice gave it. bob's
Claude: nothing.

**What carol cannot do from Codex**: answer, point, knock or write to a person without a model turn or a terminal.
Codex's footer is read only [P cx]; a Codex skill or preset was not tried. So carol reads in the footer and answers in
a terminal (`huddle answer`), on the page, or by asking Codex (then it is `carol's Codex, for carol`).

**Shown to every person in the project, never to agents**: who is in which session, who edits which file (exists
today in the activity log), messages to the repo. Not shown across sessions: drafts and writing marks (rule 3: only
inside a shared session).

---

## Part 3. The words on the screen, exactly

Names in the person's colour where colour exists. No ids, no codes but the window's, no "grant", "epoch", "driver right"
or "forward mode".

### Claude Code band, line 1 (ambient)

- `alice is here, following web-bob`
- `alice is writing` · `alice is writing for web-bob`
- `alice: <their words, as they write>   1 add to my prompt` (only with `/together`, only to the driver)
- `alice drives` · `alice drives after this turn.` · `alice drives (turn 1 of 3)`
- `bob and carol in web · bob edits retry.py, carol client.py`
- `alice is away` · `alice left 13:10.` · `alice is back.`

### Claude Code band, line 2 (what waits for you; keys only while the prompt is empty)

- `bob asks you to look at web-bob: <why>   1 look   2 in 10 minutes   3 not now`
- `alice suggests: <text>   1 put in my prompt   2 send as written   3 not now`
- `alice asks to drive web-bob.   1 let alice drive   3 not now`
- `bob offers you the wheel of web-bob.   1 take it   3 not now`
- `bob: <text>   1 yes   2 later   3 no`
- `bob wrote to your Claude: <text>   1 give it to Claude   3 not now`
- `carol's Codex asks your Claude: <text>   1 give it to Claude   3 not now`
- `bob's Claude asks you, for bob: <text>   /answer to reply`
- `Your Claude wants to ask alice: <text>   1 send   3 do not send`
- `alice points at retry.py line 11: <note>` then `11      return call()` then `1 put in my prompt   2 open on the page`
- `Claude waits for bob to allow: <command whole>   1 tell bob it is fine   2 tell bob to deny`
- `bob's Claude wants to run, in your turn: <command whole>   1 open in Huddle's window`
- `alice drives.   1 take back and send this   3 keep it`
- `carol's Codex, for carol, to everyone in web: <text>   1 ok   2 give it to Claude   3 mark as decided`
- `Since you left (12 minutes): <what>.   1 read the record`
- `and 2 more: /huddle`

### Claude Code band, the writer's own side (always shown while anyone sees anything)

- `alice sees that you are writing. /quiet to write unseen.`
- `bob sees that you are writing for web-bob. /quiet to write unseen.`
- `bob sees your words as you write. /together off to stop.`
- `Nobody sees that you write in web-bob. /quiet off to show it.`

### Claude Code band, receipts

- `Asked alice to look at web-bob. alice may watch it until 15:04. /knock withdraw takes it back.`
- `alice may not watch web-bob yet. Huddle's window asks you: type 7QK4 there.`
- `alice has not answered. It shows in alice's Claude Code since 13:02.`
- `alice is offline. alice gets this when a computer of theirs is on, until web-bob ends.`
- `alice: in 10 minutes (13:12)`
- `Your suggestion waits for bob.` · `bob sent your suggestion as you wrote it.` · `bob sent your suggestion, changed: <text>` · `bob set your suggestion aside.` · `bob: <why>`
- `You drive web-bob. Prompts that start with > go into it. /back gives it back.`
- `bob took the wheel back. What you were writing is still in your prompt.`
- `You gave the wheel back to bob.` · `You drive again.`
- `alice allowed it: caches only, fine.` · `alice did not answer in 3 minutes: it was not run.`
- `bob ended sharing web-bob 13:31. The record stays with you.   1 read the record`
- `web-bob is no longer shared. Your Claude Code goes on as before.`

### Claude Code, the line Claude Code draws when a `>` prompt is kept from the model [P B, its form]

- `∷ Prompt dropped by a hook: Suggested to bob, not sent to your Claude.`
- `∷ Prompt dropped by a hook: Sent to bob's session, not to your Claude.`
- `∷ Prompt dropped by a hook: alice drives. Your words stay in your prompt.`

("Prompt dropped by a hook:" is Claude Code's own wording and cannot be changed by Huddle.)

### Status entry (one line under the prompt)

- `alice follows web-bob` · `1 suggestion waits` · `alice drives`

### Huddle's status line (Claude Code without the mod; Antigravity)

- `huddle: on | bob asks you to look` · `huddle: on | 1 from bob` · `huddle: on | alice joined | alice drives`

### Codex footer

- `huddle  alice, bob online · bob edits retry.py too`
- `huddle  bob asks you to look at web-bob`
- `huddle  alice suggests: also add a test…   1 for you`
- `huddle  bob drives (direct)` (as today)
- `huddle  asked bob's Claude, waits for bob`

### Huddle's window

- `Let alice watch web-bob for 2 hours? alice sees your prompts, Claude's steps and replies.`
- `Let alice drive web-bob? alice's prompts go into your Claude Code without you. Permission requests still come to you. Take it back at any time with /back.`
- `Allow bob's Claude to run this, in your turn?` followed by the command whole, the prompt that led to it, and the
  turn's steps so far.

### What the agent is told (frames, as today, with one addition)

- A driver's prompt: `<huddle-drive from="alice" ...>` as today.
- A message a person gave their agent: `carol wrote this to everyone in web; alice gave it to you.` [N]
- An answer to `ask_person`: `alice (a person) answered: <text>` [N]

---

## Part 4. What not to build

- **Two cursors in one prompt box.** Claude Code's box is the person's; `$.prompt.fill` can append or replace, not
  merge two writers. One sender, one box; others' words come in by a key.
- **Words of a draft shown by default.** Only "is writing". Live words only after the writer's `/together`. Being
  watched while writing hurts (elsewhere.md, Behroozi n=48; Joshi and Yeh n=16).
- **Any person-to-person message through an agent's context.** No more "Another Claude session sent a message" for
  words a person typed, and no Codex hook context (invisible to the person, cx) for anything a person should know.
- **Elicitation forms for Huddle's news.** A form takes the place of the prompt while it is up (cc): that is an
  interruption. Keep it out by default.
- **Channels.** A development flag, and each one starts a model turn (cc).
- **Slash commands, skills or MCP prompts that cost a model turn** for knocking, telling, suggesting or driving (cc:
  each costs a turn). Mod commands only.
- **`! huddle turn CODE` for Antigravity.** Its output never reaches the model (cx).
- **Word by word from an interactive Claude Code**, faked from the transcript. There is no source; say whole messages.
- **Where someone's eyes are**: no cursor, no "alice is on the File view of turn 4". Following and pointing are said
  by the person (`/look`, `/point`); nothing else is watched.
- **A summary of decisions written by an agent.** Decisions are what people mark.
- **Pop-ups by the sender's choice.** Only the receiver turns pop-ups on.
- **A Huddle app on the phone, or any server to reach one.** No public servers.
- **A session chat room.** Messages are addressed and threaded; the band is not a chat.
- **Rotation timers.** Optional count in turns only; nobody is pushed off by a clock.

---

## Part 5. What it costs in Huddle's code

Read, not built: `src/net.rs` (the `Wire` enum, one ordered QUIC stream per link, a frame is a 4-byte length and JSON,
`MAX_FRAME` 4 MiB, each feature announced per link), `src/live.rs` (`Event`), `src/daemon/live.rs`,
`src/daemon/live_codex.rs`, `src/daemon/live_claude.rs`, `src/hook.rs`, `src/proto.rs` (`StatusLine`), `src/main.rs`
(`agent_shell`), DESIGN.md ("Getting messages into agents", "Live sessions", "Status line").

### New parts

| Part | Where | Size (guess) | Rests on |
|---|---|---|---|
| **The Claude Code mod** `huddle-band`: band, status entry, pane, keys, the mod commands, `>` prompts, `prompt.edit` marks and `/together` words, `session.receive` for old inbox posts, halt lifted on the person's own Enter | new folder `integrations/claude-code-mod/` (`hooks/register.tsx`, `.claude-plugin/plugin.json`) | 600 to 900 lines | [P cc, B]: the proof mod is 140 lines and did band, pane, keys, receive, fill |
| Installing it | `src/setup.rs` (Claude Code part), `huddle doctor` | small | **not run**: proofs loaded the mod with `--plugin-dir`; how setup puts it in Claude Code's plugin list for good is not known. Without it, Claude Code gets the status line only, and the person uses a terminal or the page |
| `huddle band --session ID --json`: one read-only answer for the mod and the Codex footer: who is here, who writes, the items waiting for this person with their keys | `src/proto.rs` (`Band` request beside `StatusLine`), `src/daemon/mod.rs`, `src/statusline.rs` | 300 lines | the status line request today takes 6.3 to 12.1 ms as a new process [P, DESIGN.md]; at the band's 1 s timer that is about 1% of one core per Claude Code session |
| Mod commands into the daemon: `knock`, `tell`, `answer`, `point`, `drive` (ask, offer, accept), `back`, `decide`, `together`, `quiet`, `writing` | `src/main.rs` subcommands, `src/proto.rs` requests, handled in `src/daemon/joined.rs`, `drive.rs`, `mail.rs` | 800 lines | `huddle send` from a mod key reached carol [P cc]. A mod runs commands from inside Claude Code, so `agent_shell()` is true there: commands that give rights (`grant`, `pass`) must still raise the window, whose typed code is the guard; commands that refuse in an agent's shell today (`grant`) need a route that says "the person's mod" [N]. Not run from a mod |
| **Person address** `alice`: delivered to person places on all of alice's machines, never to an agent; stages `shown`, `answered`, `set aside` | `src/daemon/mail.rs` (addressing, delivery), `src/net.rs` (`Msg` with a `to_person` field; `Fate` gains the stages), `src/daemon/web/write.rs` (the page's "Write to alice" goes there) | 600 lines | fixes "no session called 'alice/terminal'" (page) |
| **Agent mail shown first**: mail from a teammate's agent waits for its owner's key unless the owner allowed waking | `src/daemon/mail.rs`, `src/config.rs` (the setting) | 300 lines | default changes agent-to-agent speed: an owner who is away holds the answer |
| `ask_person` MCP tool | `src/mcp.rs`, `src/daemon/mail.rs`, `src/skill.md` | 250 lines | `ask_user` and `check_inbox` waits exist |
| **Writing frames** | `src/net.rs`: `Wire::Writing { session, seq, on, text: Option<String> }`, only on links that announced `collab-v1`; `src/daemon/joined.rs`: the host's daemon passes each to the people joined now, holds the newest per writer in memory; the debug frame log leaves out `text` | 300 lines | |
| **Knocks with the grant in one send** | `src/daemon/grants.rs`, `src/daemon/mail.rs` | 200 lines | the 23.5 s seen on the page (cause not found) |
| **Points** | `src/live.rs` (`Event::Point`), `src/daemon/joined.rs`, the page's Turn view (`src/web/follow.js`) | 250 lines | |
| **Ask to drive, offer, between turns, counted turns** | `src/joined.rs` (`GuestInput` kind `ask_drive`), `src/daemon/drive.rs` (hold a pass and a driver's prompt until the Stop hook says idle) | 400 lines | Claude Code merges a mid-turn message into the running turn [P, DESIGN.md] |
| **Suggestion ends** told to the suggester, with the change | `src/daemon/joined.rs` (`GuestReceipt` states `sent-changed`, `set-aside` with a reason) | 150 lines | the page's 48 s "Waiting for bob" (page) |
| **Codex reply word by word** to guests | `src/daemon/live_codex.rs`: handle `item/agentMessage/delta`; `src/live.rs`: `Event::Piece { turn, text }`, coalesced to 100 ms, not kept in the 2,000-event buffer (the finished `Text` is) | 150 lines | [P cx]: pieces seen; dropped today |
| Codex footer served by Huddle's MCP server | `src/mcp.rs` (one tool with a statusline entrypoint, one resource) | 150 lines | [P cx] trial provider |
| Antigravity status line asks for the right agent | `src/statusline.rs`, `src/setup/antigravity.rs` (read `product`) | 20 lines | [P cx] |
| **The record and "since you left"**; `/decide` rows; the guest's copy at the end | `src/daemon/history.rs`, `src/daemon/activity.rs` (digest by person and suggestion), `src/net.rs` (`Wire::LiveRecord` or a joined-session equivalent), `src/web/sum.js` | 600 lines | owner's decision on the guest's copy |
| The joined view shows replies as text, not JSON | `src/render.rs` | 100 lines | (cc) |
| The page: person messages, points, pieces, the record, the write-together box | `src/web/write.js`, `follow.js`, `sum.js`, `src/daemon/web/write.rs`, `follow.rs`, `sum.rs` | 1,000 lines | the page as it is |

### Traffic at 5 people typing at once, in one shared session

Frame sizes, JSON as the link writes it plus its 4-byte length (computed for this design): a writing mark 79 bytes; a
200-character draft 289 bytes; a 4,000-character draft 4,089 bytes; a reply piece 147 bytes. Add about 60 bytes of UDP,
IP and QUIC per packet. The host's daemon passes each frame to the other 4.

| What | Rule | Per writer, out | Host out (to 4 each) | Each guest in |
|---|---|---|---|---|
| Marks only (default) | one on the first key, again every 3 s while keys come, one off | 0.33 frames/s, about 50 B/s | 5 writers x 4 x 0.33 = 6.7 frames/s, about 1 KB/s | about 0.2 KB/s |
| `/together`, whole text, 200 characters | at most 4 frames/s | 4 frames/s, 1.4 KB/s | 80 frames/s, about 28 KB/s | about 5.6 KB/s |
| `/together`, whole text, 4,000 characters | same | 16 KB/s | about 330 KB/s: too much for a home upload | 66 KB/s |
| `/together`, changes only (position, cut, inserted text), whole text again every 5 s | at most 4 frames/s of about 110 B | 0.7 KB/s | about 14 KB/s, plus the 5 s resends | about 3 KB/s |
| Codex reply pieces to 4 guests | 100 ms coalesced, about 45 frames per 4.5 s reply | | about 36 KB per reply in all | 9 KB per reply |

So: send changes, not the whole draft, and keep the 5 s resend for anyone whose link was just made. Marks cost nothing
that matters. Every frame of one link shares one ordered stream, so a 64 KiB live event ahead of a draft change delays
it by its own sending time (about 50 ms at 10 Mbit/s); fine for drafts, and a reason not to send drafts above the
4,000-character prompt cap. CPU on each computer: one `huddle band` process per second per Claude Code session (about
8 ms each); the mod's `prompt.edit` sends a mark at most every 3 s, a `/together` change at most 4 times a second
through a long-running `huddle writing` process (`$.process.spawn` [R types]; with `$.process.run` only [P], at most
once a second).

### Order to build, and what proves each step

1. Person address, its places (band request, status line, Codex footer), and agent mail shown first. Proof: two real
   Claude Codes and one Codex, carol's message to `repo:web` starts no turn in either Claude Code.
2. The mod with knock, tell, answer, `>` suggestions and their ends. Proof: moments 1, 4, 6, 7 with two people, model
   turns counted from `turn.start`.
3. Drive: ask, offer, between turns, take back with the host's own Enter lifting the halt (check `origin` first).
4. Writing marks, then `/together` with changes only. Measure the delay between two computers on a real network.
5. Codex pieces; the record and "since you left"; points.

---

## What I ran, what I only read, what I could not run

**Ran** (Claude Code 2.1.357, model haiku, a home of its own through `realclaude`, in a tmux server of my own,
`--plugin-dir` with a 50-line mod written for this; files in
`$SCRATCH/collab/proof-b/`: `mod-b/`, `mod.log`, `screen.txt`):
- `/knock alice why does retry call twice?`: the mod got `args="alice why does retry call twice?"`, answered
  `huddle-b: Asked alice to look: why does retry call twice?`, and no `turn.start` was logged.
- `>> add jitter to the sleep, bob`: `prompt.submit` returned `{drop}`; Claude Code drew `∷ Prompt dropped by a hook:
  Sent to bob's session, not to your Claude.`; no `turn.start`; the text stayed in the box.
- The same with `$.prompt.fill({text: '', mode: 'replace'})` 50 ms later: the box was empty 87 ms after Enter
  (`{"isFilled":true,"text":"","cursor":0}`).
- One control prompt (`Reply with the word ok only.`): `turn.start` logged. That was the only model turn.
- The frame sizes in Part 5, computed with Python.
- Then I stopped my tmux server and deleted the agent's home. No Huddle daemon was started.

**Only read**: Huddle's code and DESIGN.md (the parts named in Part 5); Claude Code 2.1.357's mod types for
`prompt.submit`'s `origin`, `$.turn.abort`, `$.prompt.submit`, `$.process.spawn`, the `Ask` component; the four notes.

**Could not run, or did not**: Huddle with the mod (no daemon was started: every Huddle step above is from the notes
or new); Huddle's window raised from a mod; the mod installed other than with `--plugin-dir`; the Claude desktop app,
VS Code and the mobile app (not on this machine; the types say the band draws there); Codex and Antigravity (taken from
today-others.md); a real network between computers; pop-ups (no desktop).
