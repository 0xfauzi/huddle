# Messages: writing to many, held messages, a message on your screen

For the builder in huddle-l-messages. Draw exactly this. The prototype is `proto/index.html` (open it from disk; `?s=<state>`
shows one state, `&theme=dark` forces dark; no `?s` lists every state). It loads the page's own `page.css`, `draw.js` and
`clock.js` unchanged; everything new is in `proto/msg.js` and `proto/msg.css` and moves over as
`src/web/write.js` and the `/* write.js */` part of `page.css`. `proto/back.js`, `data.js`, `states.js`, `ideas.js` and
`proto.css` are stand-ins (the day, Team, the sample) and do not move.

Pictures: `final/<state>-<width>[-dark].png` at 1440, 720 and 400, light and dark, device scale 2 (210 pictures).
Motion: `final/motion-w-open.png`, `final/motion-w-sent.png`, `final/motion-h-passed.png` (frames at 0.1, 0.35, 0.6, 1.0, 1.6 s).
Beside the approved pictures: `messages-sheet-write.png` (beside 11-project-people), `messages-sheet-held.png`
(beside x-team-held), `messages-sheet-held-400.png` (beside x-team-400), `messages-sheet-sent.png` (beside 08-person).

## The idea

What you write gets a strand: the underline of what you write is your strand, and it forks once for every session that
will get it. Each branch ends at that session's own short strand in its person's colour, and the end of the branch says
what will happen there before you send (a dot joins it now, a ring waits on it, the branch stops short where the
computer is away, a bar holds it, a cut refuses it), with the same in words beside it. After sending the same ends
settle into what did happen, and held messages for you are the same drawing turned round: their threads come in and stop
at one black bar until you pass them on (the bar lifts, the threads run through to your sessions) or refuse them (cut).

## Why this one (three ideas, same data)

Asked of each: what does the person see in the first second?

- **A. The fork** (`final/idea-fork-1440.png`, chosen). In the first second: six branches, three of them end in a filled
  dot, one in a ring, one stops short, one at a pink bar. "Three get it now and three do not" is seen before anything is
  read. It works for one session, for six, for twenty, and for sessions outside the project, because it does not depend
  on where the sessions sit on the day.
- **B. On the day** (`final/idea-day-1440.png`, rejected). Your strand runs down beside "now" and turns into each
  session's ribbon. In the first second you see the day, not the message: every mark crowds at the now line, the
  composer is squeezed into the right column, and sessions outside payments-api (ledger-export, search-ranking,
  dns-cutover) cannot be drawn at all, so they become a sentence at the foot of the page. At 400 the day is too narrow
  for marks at its end.
- **C. When it arrives** (`final/idea-clock-1440.png`, rejected). A column per moment (Now, At its next check, When
  its computer is back, When its person passes it on, Never). In the first second you see a table. The columns promise
  an order in time that nobody knows (dana's computer may be back before carol's agent checks), it is a status grid the
  design bar forbids, and at 400 five columns do not fit.

## Where it lives

- **Write** opens in the one right-hand panel (`#side`, fixed right 28, top 76, width 360 at 900 and wider; in the flow
  above the day or Team below 900). Opening it dims the strands of sessions that will not get it (opacity .16, the
  page's rule); the ones that will stay full. Entry points: "Write to them" at the end of the project's people line; on a
  session page "Write to it"; on a person "Write to bob"; on Team "Write to everyone". Each opens Write with the matching
  choice already made.
- **Held for you** opens in the same panel from the wait "Four messages from teammates' agents are held for you, the
  oldest since 10:05." (Read them). One held message keeps the approved single panel (x-team-held); two or more open this
  one.
- **Shown on your screen** is a wait (kind `shown`) in Team's waits and above a session; its Answer opens Write in
  answer mode.

## Measures (all in CSS px)

Write panel, from the section's left edge:

| What | Where |
|---|---|
| Section padding-left | 24 (the gutter the drawing lives in) |
| Your strand (trunk) | x 7, from the bottom of the underline to the last branch; 1.8 wide before sending, 3 while sending and after |
| Underline of what you write | 3px, your colour (`--mine`), across the full width; it is the top of the trunk (joined by a 14px curve) |
| Branch | leaves the trunk 30px above the row, turns with a 20px curve, runs level to x 60 |
| Mark | centre x 63, r 4.6, 2.2 ring of `--bg` around filled dots |
| Their strand | x 66 to 96, 6 wide, butt ends, their colour; dotted (0.1 9, round, 5 wide) when their computer is away; opacity .3 when left out or refused |
| Text | x 108 (row padding-left 84 inside the 24 gutter) |
| Row | button, padding 5 0 6 84; line 1 name 16/22 600 + session 16/22 `--mid`; line 2 outcome 15/21 `--ink` |
| What you write | textarea 19/25 500, grows with the text (min 56), no box; after sending a blockquote with the same type |
| Files | one line each, 14px mono name + size in `--mid`, "Take off" at the right; a 3-line sheet glyph (16/12/14 long, 2 wide, 4 apart) hangs on the trunk at x 15 |
| Action row | sticky to the bottom of the panel (and of the screen below 900) on `--bg`, so Send is always in reach with 20 rows |
| Held: bar | x 44, 7 wide, rx 3.5, from 12 above the first chosen row to 12 below the last; `--ink` |
| Held: their threads | from the panel's left edge to the bar, 3 wide, their colour |

Below 500: every link and choice in a sentence has a 48px hit area (inline-flex, min-height 48, margin -12 0, so the
words do not move), rows are at least 44 tall, sentence lines are 46 tall, buttons in the panel and waits are 44.

## States, words, and what is drawn from which data

Data: `GET /api/write/to` (sessions), `POST /api/write/check` (`recipients[].will`, `why`, `notify`), `POST /api/write/send`
(`recipients[].state`, `note`), the view's messages (stage) after sending, waits of kind `held` and `shown`,
`POST /api/write/held`, `GET /api/write/refused` (`by`).

### Before sending (one row per recipient from `write/check`)

| `will` | Mark | Their strand | Words (line 2) |
|---|---|---|---|
| `now` | your-colour dot joins their strand | solid | Gets it now. |
| `now` with fyi | ring on the joint | solid | At its next pause. Not woken. |
| `pause` | ring on the joint | solid | At its next pause. Not woken. |
| `inbox` | ring on the joint | solid | In its inbox, read at its next check. |
| `waits` (not running) | branch stops short, ring | dotted | Not running. Huddle keeps it for a day. |
| `offline` | branch stops short, ring | dotted | Away since 11:40. It goes once dana-desktop is back. |
| `held` | bar in the holder's colour at the joint | solid | Held until eli passes it on. |
| `refused` | branch cut (butt end + ink tick) | faint | Not sent: eli-laptop has an older Huddle, which takes no files. (600) |
| no answer yet | dotted branch (1 5) | solid | Asking Huddle… |
| left out | no branch | faint | on line 1 after the session: "left out" in `--mid` |

The bar is black only when it waits for you (your own held message). A bar in someone else's colour says it waits for
them. This differs from page.js today, which draws every held bar black; change the weave too so the rule is one rule.

| State (`?s=`) | Title | Words that are not in the table above |
|---|---|---|
| `w-open` | First sight | Heading "Write", Close. Placeholder "What should they know?". "Attach files". "To [everyone in payments-api]." "It [wakes each agent]." Button "Send to six sessions" + "Ctrl Enter". Foot "It comes from you, not from one of your agents." Motion: trunk then branches draw in. |
| `w-asking` | While Huddle asks each computer | Every row "Asking Huddle…", dotted branches; Send already enabled (asking is never a reason to wait). |
| `w-ready` | Written, ready | As above with the text. |
| `w-pick` | The choice of who gets it | The pick opens in the sentence, one choice per line: everyone in payments-api, everything you run, everything bob runs, everything carol runs, everything dana runs, everything eli runs, every session you can reach, sessions you choose. The full stop hides while open. The fork redraws as rows change. |
| `w-leftout` | eli's taken out by pressing | Pressing a row takes it out (its branch draws back, its strand fades) and pressing again puts it back. The pick becomes "sessions you choose". Button "Send to five sessions". |
| `w-outside` | Outside the project too | "Outside payments-api" then bob's ledger-export, carol's search-ranking, eli's dns-cutover. Collapsed by default as "Three more run outside payments-api. Show them". |
| `w-person` | Everything bob runs | cache-warmup and ledger-export; the others "left out". "Send to two sessions". |
| `w-one` | One session, shown on bob's screen | "It [wakes the agent]." "It [also shows on bob's screen]." (choices: "shows on no one's screen" / "also shows on bob's screen"). The screen sentence appears only when exactly one session is chosen; with more, it is not drawn (the daemon refuses it). Button "Send to bob". |
| `w-pause` | Not woken | "It [waits for each agent's next pause]." Rows: "At its next pause. Not woken." |
| `w-files` | Two files | Files hang on the trunk. eli's row is cut with the refused words. Button still "Send to six sessions": five get it with files. |
| `w-file-bad` | A file that cannot go | Under the files, 15px ink: "deploy.zip is not a text file. Only text goes with a message: code, notes, logs, settings." Other limits: "At most 10 files.", "retry-dump.log is 310 KB. One file can be at most 256 KB.", "These files come to 530 KB. All files together can be at most 512 KB." |
| `w-none` | Nothing to write to | "No session has run in payments-api yet, so nothing here can take a message. [Write to bob, carol, dana or eli] instead: it shows on their Huddle page." Button idle "Choose who gets it". |
| `w-sending` | Sending | Branches 3 wide; button "Sending to six…" disabled. |
| `w-sent` | Sent | Heading "Sent at 14:21". The text becomes a quote with your underline. "To everyone in payments-api: six sessions of five people." Rows from `write/send` then stages: "Given at 14:21." / "In its inbox since 14:21." / "Waits for dana-desktop, away since 11:40." / "Held by eli since 14:21." / "Not sent: …". Buttons "Write another" (outlined). Motion: branches draw in 55 ms apart, each mark pops 520 ms after its branch starts, each row's words fade in with its mark. On the day, a short line in your colour arrives at each chosen session's end. |
| `w-sent-later` | Two minutes later | retry-timeouts: "Answered at 14:23:" + the answer in quotes + "Read it"; its dot becomes their colour ringed in yours. eli passed it on: "Given at 14:23." carol's agent took it: "Given at 14:22." |
| `w-sent-files` | Sent with files, eli's refused | eli: "Not sent: eli-laptop has an older Huddle, which takes no files." First button (filled) "Send it to eli without the files", then "Write another". |
| `w-error` | Huddle did not answer | Above the button, `D.bad`: "Huddle on this computer did not answer. Nothing was sent; what you wrote is still here." Nothing else changes. |
| `a-wait` | Team: bob wants you to see this | Wait (black left rule): "bob wants you to see this, 14:12." the text in quotes, "Answer" (filled small) "Seen" (outlined small). From an agent: "bob's Claude Code in cache-warmup asks you, 14:16." |
| `a-answer` | Answer bob | Heading "Answer bob". Their message on top with a 5px rule in bob's colour and "bob, 14:12, shown on your screen". "To bob." One row: bob on bob's Huddle page, "Gets it now." "It [wakes the agent]." "It [shows on no one's screen]." Button "Send the answer". Foot "It comes from you, and joins what it answers." |
| `a-answered` | Answered | "Sent at 14:22"; row "In its inbox since 14:21." The wait on your Team is gone. |
| `a-bob` | bob's page | bob's Team wait: "alice answered you, 14:22." + quote + Answer / Seen. |
| `a-agent` | Answer an agent that asked | "To bob's Claude Code in cache-warmup." |
| `a-seen` | After Seen | The wait is gone; nothing else moves. |

### Held for you

| State | Words and drawing |
|---|---|
| `h-panel` | Heading "Four held for you", Close. Sub (`--mid`): "Your agents have not seen them. You hold what teammates' agents write to yours, except eli's. [Change]". One row per message: "dana's Codex at 10:05, to retry-timeouts" (session names never break) then the message 17px. Threads in their colours stop at one black bar. Buttons "Pass on all four" (filled, `D.win` wraps it), "Refuse all four" (outlined), note "Press one to leave it out." |
| `h-leftout` | Pressing a row leaves it out: its thread fades, it keeps its own small black bar, line "Left out of this. It stays held." The big bar shrinks to the others. Buttons "Pass on three", "Refuse three"; note "One left out stays held." |
| `h-code` | `D.wcode('K7QM', 'It lists the four messages. Only that window passes them on.')`, "Hide the code". One window for all of them. |
| `h-passed` | Heading "Passed on four", sub "Your agents have them since 14:21." Motion: the bar lifts (scaleY to 0, 450 ms), each thread draws on to a dot and your session's strand (70 ms apart). Each row "Given to your retry-timeouts at 14:21." Button "Close". |
| `h-sure` | `D.sure('Refuse all four?', 'dana, bob and carol are told. Nothing of them reaches your agents, and a refused message cannot be passed on later.', 'Refuse all four', …, 'Keep them')`. Keep them puts everything back as it was. |
| `h-refused` | Heading "Refused four", sub "dana, bob and carol were told at 14:21. A refused message cannot be passed on later." Each thread cut short of where the bar was (butt end + ink tick), "Refused. Not given to your agent." Button "Close". |
| `h-limit` | Under the buttons, `D.bad`: "Huddle has opened three windows on this computer in the last 10 minutes, the most it opens. Try again after 14:29; until then they stay held." |
| `h-nowin` | The page's no-window note at the top: "Huddle cannot open its window on this computer. It runs on a server with no screen." Pass on is marked "Needs Huddle's window" (`D.win`); Refuse works. |
| `h-program` | From `write/refused` with `by: 'a program'`: wait "Two held messages from dana were refused at 13:02 by a program on this computer, not on a Huddle page." then (`--mid`) "If that was not you, an agent here may have done it. dana was told they were refused. [Read them]" which opens the two in place ("Hide them"). `by: 'another page'` says "on another Huddle page". `by: 'this page'` is not shown. |

Undone: there is no unsend (the daemon has none, and the page never says otherwise). What can be taken back is taken
back at once: a row taken out, a file taken off, the pick, the code hidden, "Keep them", and a failed send keeps the text.

## Keyboard and screen reader

- Write: focus goes to the text when it opens. Tab order: text, Attach files, each file's Take off, the pick, each row,
  Show them, the option picks, Send, Close. Ctrl Enter (Cmd Enter) sends from anywhere in the panel. Escape closes the
  panel when the text is empty or unchanged; with text it asks nothing and keeps the draft for the next open.
- Each row is a `button aria-pressed`, labelled in full: "bob, cache-warmup, Claude Code. Gets it now." / "… Left out."
  Space or Enter toggles. The send button has `aria-describedby` on the "To …" sentence.
- The drawing is `aria-hidden`; every mark has its words in the row.
- `role=status` (`#tell`) says, after check: "Six sessions. Three get it now, one in its inbox, one waits for
  dana-desktop, one held by eli."; after send: "Sent to six. One held, one waits."; for held: "Passed on four." /
  "Refused four. Their senders were told."; on error the error text.
- Held rows are `button aria-pressed` labelled "dana's Codex to your retry-timeouts at 10:05: <text>".
- Focus after an action: after Send, on "Write another"; after Pass on or Refuse, on Close; after Keep them, on Refuse.

## Motion

Only on change; nothing moves while idle; `prefers-reduced-motion` shows the end state.
Opening: the trunk draws in (page `drawin`, .9 s), branches follow 55 ms apart. Taking a row out: its branch draws
back (reverse `drawin`, .3 s) and its strand fades to .3; putting it back draws it in. Sending: widths go 1.8 to 3
(.2 s), then the sent motion above. Held: pass and refuse motions above. A new held message or shown message joins the
waits with the page's `fadein`.

## Measured

`tools/measure.js` on all 32 states of the chosen design at 1440, 720 and 400, light and dark: 192 of 192 pass
(`shots/measure.txt`): no sideways scroll; no text over other text or over a line of the drawing; contrast at least
4.5:1 for all text in the panel and waits (dimming included); every target at least 24 px, 44 px at 400 (measured by hit
testing); the filled button wholly above 900 at 1440x900. Text scrolling under the sticky action row is not counted.

Corrections made after the 200% look: the action row once covered the fork (made only the button row sticky); a class
clash drew a rule above "Left out." (renamed); session names broke at their hyphen (kept whole); the now label was cut
at the right edge; the fork did not redraw when the pick opened (it now redraws on any size change); the text box was
clipped at 400 (it grows with the text); "Dana" was capitalised at the start of a sentence (names keep their case).

## The daemon needs

- `write/check` must answer `pause` for fyi and `inbox` for agents that read at their next check, and give `machine` and
  `since` for `offline` so the words can say "Away since 11:40 … dana-desktop".
- `write/send` results must arrive per recipient with `state` and `at`; the page then follows the message stages.
- `write/to` should mark sessions outside the open project (`repo` is enough) so they collapse into "Three more …".
- An answer (`reply_to`) to a person's own mailbox must become a `shown` wait on their page.
