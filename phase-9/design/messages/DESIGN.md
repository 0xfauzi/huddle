READY 2026-12-22 22:53

# Messages: writing to one or many, held messages, a message on your screen

Prototype: `proto/index.html?s=<state>` (no server; open the file). Pictures: `final/<state>-<1440|720|400>[-dark].png`
(400 is the whole page height), motion strips `final/motion-*.png` (open, asking, sent, held passed on: frames at 0.1,
0.35, 0.6, 1.0, 1.6 s; taking a row out: 0, 80, 160, 260, 600 ms after the press). The
first designer's version, judged and replaced, is in `judge/first/` and is not to be built. Judgment of both versions:
`JUDGED.md`. Who it is for and what they see first: `WHY.md`.

`proto/msg.js` and `proto/msg.css` are written to move into the page as `src/web/write.js` and a block of `page.css`:
they use only `HUD.core` (h, sv, col, hm, marked, me), `HUD.draw` (fibre, ring, drawIn, pick, wcode, sure, win, bad,
lnk, btn) and `HUD.clock.ribbon`, and every class is prefixed `mw9` (write), `mh9` (held), `mr9` (a row), `mt9`
(waits). `proto/data.js` stands in for the routes; `proto/back.js` and `proto/states.js` are the stand-in page and are
not to be moved.

## The idea: how far it goes

Every session that would get the message is a row: its name, then its own strand at the right (their colour, a
ribbon, round where it starts and flat where it meets now, as on the day). Your line (your colour) comes down from the
line under what you write and runs toward each strand. **How far your line runs is the answer**, read down the panel in
one look:

| Your line | Means | Words under it |
|---|---|---|
| runs all the way, dot on the joint | it gets it now (woken) | none (the sentence above says it once) |
| all the way, open ring on the joint | it is there, read at the agent's next pause or check | none for a pause; inbox says how |
| stops at a bar in the holder's colour, 24 short | its person holds it | Held until eli passes it on. |
| stops 8 short at a ring; their strand is a hair | that session is not running; it waits there | Not running now. It waits on bob-mbp for the next run. |
| stops not half way, at a ring; their strand a hair | their computer is away; it waits on yours | dana-desktop is away since 11:40. It goes when it is back. |
| cut 30 after it starts, an ink tick | not sent | Not sent: eli-laptop runs an older Huddle that takes no files. (600) |
| a grey hair, 8 short | Huddle is still asking that computer | none (the sentence says "Asking each computer what would happen…") |
| no line, their strand faint | left out by you | none; the label is `--mid` |

Black is used for exactly one thing: what waits for you (your own held bar, the held-for-you bar, the waits). A bar
in eli's colour says it waits for eli. The page's weave draws every held bar black today; change it to the same rule.

Held for you is the same row turned round: each message's line comes in from the left edge in the sender's colour and
stops at one black bar; your session's strand waits after the bar. Passing on lifts the bar and the lines run on to a
dot; refusing cuts each line well short of where the bar was.

A message on someone's screen is the page's wait (black left rule) with its text quoted; its answer opens Write in
answer mode, where the one row is the person's Huddle page.

## Where it lives

- In the one right-hand panel (`#side`: fixed right 28, top 76, width 360 from 900 up; in the flow above the day
  below 900, max-width 640). One panel at a time, as now.
- Entry: "Write to them" as the last item of the project's people line (a link like the repositories; when the line
  is full it wraps with the line's other items); on a session page "Write to it"; on a person "Write to bob"; on Team "Write to
  everyone". Each opens Write with the matching choice made.
- While Write is open the day dims (opacity .16, the page's rule) the strands of sessions that would not get it.
- After sending, the day receives the message the page's way: from a start dot 58 left and 40 above the strand's end,
  your thread curves down onto the end of each session that has it (`M xs ys C xs+26 ys xe-10 y-24 xe-10 y`), with the
  same mark as in the panel (dot, ring, or the holder's bar). Nothing is drawn on an ended session.
- Held for you opens from the wait "Four messages from teammates' agents are held for you, the oldest since 10:05."
  (Read them). While the panel is open that wait is not repeated in the waits. One held message keeps the approved
  single panel (x-team-held).

## Measures (CSS px, from the section's left edge)

| What | Value |
|---|---|
| Panel width W | 360 (the panel); below 900, the flow width up to 640 |
| Your strand (trunk) | x 4, straight down from the underline of what you write (which runs over it, so they meet without a corner) to the last row's branch; 2 wide before sending, 3 from Send on |
| Underline of what you write | 2px `--mine` (the page's `.write`), full width |
| Joint S | `round(max(150, min(W-170, W*.47)))`: 169 at 360. With more than 8 rows (dense): `round(max(120, min(W-210, W*.36)))` |
| Branch | `M4 y-18 C4 y-6 8 y 18 y H X`: leaves the trunk 18 above the row and turns level |
| X (where it stops) | through S; held S-24; not running S-8; away `4+max(46,(S-4)*.4)`; cut 34; asking S-8 |
| Dot | r 4.6, filled with your colour, 2.2 ring of `--bg`. Answered: ring r 8.2 in your colour around a dot r 4.4 in theirs |
| Ring | `D.ring`, r 4.8 at the joint, 4.4 where it stops short |
| Bar | 6 x 22, rx 3, centred on X+1: holder's colour, `--ink` when the holder is you |
| Cut tick | 16 tall, 2.4 wide, `--ink`; the line ends butt |
| Their strand | `K.ribbon` 6 wide from S to W (dense: S to S+30); a 1.6 hair from S+8 with a 3.6 ring at S+4 when not running or away; opacity .3 when left out |
| Row | button, full width; label (`b` name 16/22 600 + session 16/22 `--mid`) starts at S-22 so it sits over the joint; 18px slot for the line; words 15/21 `--ink` start at 22 under it (600 when not sent) |
| Text | textarea 19/25 500, grows with the text from 56; after sending a blockquote of the same type |
| Files | one line each: 14px mono name + size `--mid`, "Take off" at the right; each hangs on the trunk by a short line to x 17 |
| Sentence | "To [pick]." and "It [pick] [and pick]." on two lines, 16/26; the summary 15/21 `--mid` under it |
| Action row | sticky to the panel's (or, below 900, the screen's) bottom on `--bg`, padding-left 22: one filled button that names the count, "Ctrl Enter" (Cmd on a Mac) in `--mid` |
| Held row | label 15/21 ("dana's Codex 10:05, to retry-timeouts", names never break), lines from x 0 to S-24, bar at S-24, your strand from S, the message 17/24 under it |

Below 500 every link and pick has a 44px hit area (`::after` inset -14 -6, `z-index` 2), the sentence lines are 44
tall with 24 above them, rows and buttons are at least 44 tall. Nothing else changes size.

## States and words

Data: `GET /api/write/to` (sessions offered), `POST /api/write/check` (`recipients[].will`, `why`, `until`; `choices[].why`;
`notify.ok`; file limits), `POST /api/write/send` (`state`, `note`, `screen`, then the message's `stage`),
`GET /api/write/held`, `POST /api/write/held` (`pass`, `ids`), `GET /api/write/refused` (`by`), `POST /api/write/seen`,
and the waits `held` and `shown`.

Before sending, from `will`: `now` dot; `now` with "waits for each one's next pause" ring; `pause` ring; `inbox` ring +
"In its inbox. Gemini CLI reads it when it next checks."; `held` bar + "Held until eli passes it on."; `waits` hair +
"Not running now. It waits on bob-mbp for the next run." (yours: "Not running now. Huddle keeps it here for a day.");
`offline` away + "dana-desktop is away since 11:40. It goes when it is back."; `refused` cut + "Not sent: " + `why`.
Files with a session whose Huddle takes none: cut + "Not sent: eli-laptop runs an older Huddle that takes no files."

After sending, from `state` then `stage`: `pushed`/`handed_to_agent` dot, no words unless later than the send
("Given at 14:22."); `replied` answered mark + "Answered at 14:23:" + the answer quoted + "Read it"; `queued` for an
inbox ring + "In its inbox since 14:21."; `held` bar + "Held by eli since 14:21."; offline away + "Waits for
dana-desktop, away since 11:40."; `rejected`/refused cut + "Not sent: …"; `expired` cut + "Not given: it waited a day."

The summary under the sentence says what most rows share, once: "Six sessions of five people. Three get it now." /
"Each gets it now." / "Three get it at their next pause, without waking." / one session "bob's cache-warmup gets it
now." / after "Three have it." / asking "Six sessions. Asking each computer what would happen…". The same words are
never under a row and in the summary.

| State | What is on screen (words not in the lists above) |
|---|---|
| `w-open` | "Write", Close. Placeholder "What should they know?". "Add files". "To [everyone in payments-api]." "It [wakes each agent]." Rows. "Three more run outside payments-api. Show them". "Press a session to take it out or put it back." Button "Send to six sessions", "Ctrl Enter". Foot "It comes from you, not from one of your agents." Motion: trunk then branches draw in 55 ms apart. |
| `w-asking` | Grey hairs, summary "Six sessions. Asking each computer what would happen…". Send is already enabled: asking is never a reason to wait. |
| `w-ready` | As w-open with the text. |
| `w-pick` | The pick opens in the sentence, one choice a line: everyone in payments-api, everything you run, everything bob runs, everything carol runs, everything dana runs, everything eli runs, every session you can reach, sessions you choose. The full stop hides while it is open. |
| `w-leftout` | eli's faster-ci pressed: its branch draws back (.3 s), its strand fades; the pick reads "sessions you choose"; "Send to five sessions". Pressing again puts it back. |
| `w-outside` | "Outside payments-api" then the chosen ones outside it, with the same rows. |
| `w-person` | "To [everything bob runs]." Only bob's sessions are listed (cache-warmup, and ledger-export under "Outside payments-api"), then "Seven more you can reach. Show them" (which switches to sessions you choose). "Send to two sessions". |
| `w-nobody` | Everything dana runs, none running: no rows; a ring at the foot of the trunk and `choices[].why`: "None of dana's agents runs with Huddle now: dana-desktop is away since 11:40." then "[Write to dana] instead: it shows on dana's Huddle page when dana is back." Button idle "Choose who gets it". |
| `w-one` | One chosen: "It [wakes the agent] and [also shows on bob's screen]." (choices "shows on no one's screen" / "also shows on bob's screen"; only when `notify.ok`). The others stay listed, faint, to be pressed back in. "Send to bob". |
| `w-one-sent` | "Sent at 14:21". "To bob's cache-warmup. Also on bob's screen." "bob's cache-warmup has it since 14:21." If `screen.shown` is false: under the row "Not on bob's screen: bob-mbp has no desktop to show it on." |
| `w-pause` | "It [waits for each one's next pause]." Rings on every joint; summary "Three get it at their next pause, without waking." |
| `w-files` | Two files hang on the trunk; eli's row cut with the no-files words. Button still "Send to six sessions": five get it with the files. |
| `w-file-bad` | Under the files, `D.bad`: "deploy.zip is not a text file. Only text goes with a message: code, notes, logs, settings." Send waits until it is taken off. |
| `w-file-big` | "migration-14-05.log is 310 KB; a file can be at most 256 KB. Take it off, or send a part of it." Other limits: "At most 10 files.", "These files come to 530 KB; all together can be at most 512 KB." |
| `w-many` | Twenty sessions (every one you can reach): dense rows, short strands, long names wrap at their hyphens inside the label column; the action row stays in reach. "Send to twenty sessions". |
| `w-none` | "No session has run in payments-api yet, so nothing here can take a message. [Write to bob, carol, dana or eli] instead: it shows on their Huddle page." Button idle "Choose who gets it". |
| `w-sending` | Lines go to 3 wide; button "Sending to six…" disabled; nothing else moves. |
| `w-sent` | Heading "Sent at 14:21"; the text becomes a quote; "To everyone in payments-api." Motion: each line runs out to where it stopped, 55 ms apart, the marks pop (.36 s) after; the day receives it. Button "Write another" (outlined). |
| `w-sent-later` | Two minutes later, in place: retry-timeouts answered (mark and quote), carol's took it ("Given at 14:22."), eli passed it on ("Given at 14:23."). Only what changed moves. |
| `w-sent-files` | eli's cut: first button (filled) "Send it to eli without the files", then "Write another". |
| `w-error` | Above the button, `D.bad`: "Huddle on this computer did not answer. Nothing was sent; what you wrote is still here." |
| `a-wait` | Team wait: "bob wants you to see this, 14:12." the text quoted, "Answer" (filled small) "Seen" (outlined small). On the Team weave, bob's thread arrives on your strand with a black dot. From an agent: "bob's Claude Code in cache-warmup asks you, 14:16." |
| `a-answer` | Heading "Answer bob". The message on top with a 5px rule in bob's colour, "bob at 14:12, on your screen". One row: bob's Huddle page. Summary "It shows on bob's Huddle page now." Button "Send the answer". Foot "It comes from you, and joins what it answers." |
| `a-answered` | "Answered at 14:22"; the wait is gone from your Team; your thread reaches bob's row. |
| `a-bob` | bob's page: "alice answered you, 14:22." + quote + Answer / Seen. |
| `a-agent` | Answer to an agent that asked: its question on top; "It [wakes the agent]."; one row bob's cache-warmup. |
| `a-seen` | The wait is gone; nothing else moves. |
| `h-panel` | "Four held for you", Close. Sub (`--mid`): "Your agents have not seen them. You hold what teammates' agents write to yours, except eli's. [Change]". Rows as above. "Pass on all four" (filled, wrapped by `D.win`), "Refuse all four" (outlined), "Press one to leave it out." |
| `h-leftout` | One pressed: its line faint, "Left out of this. It stays held." Buttons "Pass on three", "Refuse three"; "One left out stays held." |
| `h-code` | `D.wcode('K7QM', …)`: "Type this code into the window Huddle opened. It lists the four messages. Only that window passes them on." "Hide the code". One window for all of them. |
| `h-passed` | "Passed on four", sub "Your agents have them since 14:21." The bars lift (.42 s, 55 ms apart) and each line runs on to a dot on your strand. Close. |
| `h-sure` | `D.sure`: "Refuse all four? dana, bob and carol are told. Nothing of them reaches your agents, and a refused message cannot be passed on later." "Refuse all four" / "Keep them". |
| `h-refused` | "Refused four", sub "dana, bob and carol were told at 14:21. A refused message cannot be passed on later." Each line cut 46 short of the bar's place; your strand faint. Close. |
| `h-limit` | `D.bad` under the buttons: "Huddle has opened three windows on this computer in the last 10 minutes, the most it opens. Try again after 14:29; until then they stay held." |
| `h-nowin` | The page's own no-window note at the top; Pass on is marked "Needs Huddle's window" (`D.win`); Refuse works. |
| `h-program` | From `write/refused` with `by: program`: wait "Two held messages from dana were refused at 13:02 by a program on this computer, not on a Huddle page." then (`--mid`) "If that was not you, an agent here may have done it. dana was told they were refused. [Read them]" (opens them in place, "Hide them"). `other_page`: "on another Huddle page". `this_page` is not shown. |

Undone: there is no unsend (the daemon has none, and the page never suggests one). Everything that can be taken back
is taken back at once: a row taken out, a file taken off, the pick, the code hidden, "Keep them"; a failed send keeps
the text; Close keeps a draft for the next open.

## Keyboard and screen reader

- Write: focus goes to the text. Tab order: text, Add files, each Take off, the picks, each row, Show them, Send,
  Close. Ctrl Enter (Cmd Enter) sends from anywhere in the panel. Escape closes and keeps the draft.
- Each row is `button aria-pressed`, labelled in full: "bob, cache-warmup, Claude Code. Gets it now." / "… Held until
  eli passes it on." / "… Left out." Space or Enter toggles. Send has `aria-describedby` on the sentence.
- Each drawing is `aria-hidden`: every mark has its words in the row's label.
- `#tell` (`role=status`) after check: "Six sessions. Three get it now, one in its inbox, one waits for dana-desktop,
  one held by eli."; after send: "Sent to six. One held, one waits."; held: "Passed on four." / "Refused four. Their
  senders were told."; errors say their text.
- Held rows: `button aria-pressed`, "dana's Codex to your retry-timeouts at 10:05: <text>". Focus after Send goes to
  "Write another"; after Pass on or Refuse, to Close; after Keep them, to Refuse.

## Motion

Only on change; nothing moves while idle; `prefers-reduced-motion` shows the end state at once.
Open: the trunk draws in (`drawin`), branches follow 55 ms apart, marks pop after their line (`pop9`, .36 s).
Take out: the branch draws back (`drawout`, .3 s), the strand fades. Send: widths 2 to 3, then each line runs out to
its stop. Later changes (answered, passed on by eli) redraw only that row. Held: bars lift (`lift9`), lines run on.
A new wait joins with the page's `fadein`.

## Measured

`tools/measure.js` on all 37 states at 1440, 720, 400, light and dark (`shots/measure.txt`): no sideways scroll, no text
over text or over a drawn line, contrast at least 4.5:1 for all text in the panel and the waits, every target at least
24 (44 at 400) by hit testing, the filled button wholly above 900 at 1440x900. 222 of 222 pass; after the last change
the 25 states with a write panel were measured again, 150 of 150 (`shots/measured.txt`).

## The daemon needs

- `write/check`: `offline` with `machine` and `since` (for "dana-desktop is away since 11:40"); `waits` with the
  session's `machine`; `inbox` for agents that read at their next check; `nofiles` (or a per-recipient refusal when
  files are attached) with the machine's name.
- `write/to`: mark sessions outside the open project (`repo` is enough) so they gather under "Outside payments-api".
- `write/send` and the messages it makes: per recipient `state`, `at`, and later `stage` with `at`, so "Given at 14:22."
  and "Answered at 14:23:" can be said; the answer's text with `replied`.
- An answer (`reply_to`) to a person's own Huddle page must become a `shown` wait on their page.

## Other ideas, and why not

- **A. How far it goes (chosen).** The length of one line answers the only question asked here, for twenty sessions as
  for one, and the same drawing reads backwards for held messages.
- **B. The fork (first version, `judge/first/`).** A 60px fork with 5px marks on 30px stubs: the differences were too
  small to read in one look, words repeated "Gets it now." on every row, and the hooks on the day started in mid air.
- **C. On the day.** Drawing the message straight onto the day's strands answers "where" but not "what will happen",
  needs the day to be in view (it is not on Team or at 400), and cannot hold twenty sessions or files.
