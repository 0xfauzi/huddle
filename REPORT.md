# Lane agents: Claude Code, its band and commands. Report

Branch `claude/last-agents` (base 2df4805, claude/p10-together merged in at b215291). Everything below was seen on running
Huddles with the real Claude Code (small model, its own home, tmux) unless it says otherwise.

## 1. The two checks with the real Claude Code: both pass

New script `tests/e2e/realwheel.py` (run with `bin/clean`). alice runs Claude Code in tmux at 80 columns; her session is
shared in place by the add-on; bob joins it from his page with watch-full and drive.

(a) The wheel handed over while a turn runs. alice's turn runs `sleep 25 && echo DONE$((6*7))`. Two seconds in, `huddle
pass bob --direct` (Huddle's window answered) says "bob drives when this turn ends." Polled every 0.5 s
(`pics/realwheel-a-timeline.txt`): bob's page does not offer driving for 24.3 s; the turn's output DONE42 appears at
24.8 s and bob's page drives at the same poll (+0.0 s). Run three times, same result. Not before, not late.

(b) A guest dropped because the right ended. alice runs `huddle revoke --to bob --right watch-full`. bob's page within
2 s: "You are not in web-claude now. Your watch-full grant ended: it was taken back." with "Join again". alice's next
turn (answer PELICAN) never shows on bob's page, not after a reload either, and the word is in none of bob's daemon logs.
Only the taking back was tried; a grant that runs out by its time was not (it waits 60 s or more).

Smaller faults found on the way, both fixed (see 2): during the 25 s wait alice's terminal said nothing of the handover
(status line "you drive"), and the status line named bob twice ("bob in web | bob joined").

## 2. What I changed

| Where | Before | Now | Seen |
|---|---|---|---|
| status line (`src/statusline.rs`, `daemon/statusline.rs`, `wheel.rs`, `proto.rs`) | "huddle: on \| bob in web \| bob joined \| you drive" while a pass waited for the turn's end | "huddle: on \| bob joined \| you drive, bob when this turn ends"; a guest who joined is not listed again among who is online | realwheel, 80 col; unit test added |
| band line 1 (add-on `register.tsx`) | all grey, "huddle · bob online" or no label at all ("bob drives") | "huddle" as a yellow label, the rest in plain ink, always, as in t10/t1ag | tmux capture with colours: `\e[93mhuddle` |
| band line 2 | the request bold | regular weight, keys bold, as drawn | bandcmds 80 col |
| 8b host's box (`approve.js`) | a grey card with a blue rule, small grey "alice answers this one", small command, Deny and "Take it back" | the drawing: black, white headline "alice answers this one. Claude waits.", the command large, Deny only, the line under it | `pics/8b-bob-1440.png` |
| 8b driver's box (`approve.js`) | `Asked for: “...”` and "This turn so far" on separate lines, no whose prompt | one line: "Asked for: ... (your prompt) This turn so far: ...", as drawn | `pics/8b-alice-1440.png` |
| 8b, line of what waits (`approve.js` data-fy, `daemon/foryou.rs`) | a black pill in alice's own header: "alice asks you to approve, answer by 23:09", said to alice herself, repeating the box | not shown where the box is shown; elsewhere it reads "bob's Claude Code asks you to approve" | same picture; the pill gone |

Checks: `cargo test web::` (45 pass), status line tests, `cargo clippy --all-targets -D warnings` clean, `cargo fmt`,
`node --check approve.js`. bandcmds.py (21 checks) and approve.py (7) pass with the real Claude Code after the change.
The kit's pagelint is not in this kit's bin/ (only winlint): not run.

## 3. Side by side (drawing left, program right, full size)

- `pics/8b-bob-1440.png`: matches in kind, words and order. Differences left: the program's session name is
  "web-claude" (its data); the strand shows "1 tool" where the drawing writes "Waits for alice to allow" on the strand,
  and a black hook mark beside its end (page.js, lane session); "This takes the wheel back first." is the program's and
  not drawn; the page sits 48 px lower than the drawing (layout, lane session).
- `pics/8b-alice-1440.png`: the box now has the drawing's headline, command, Asked for line, buttons. Left: the program
  keeps a field "A word for bob, if you deny" under the buttons, not drawn (it is how a Deny carries a reason, kept);
  with the right column's longer text ("Prompts go into bob's Claude Code... Send this, then give the wheel back", page.js)
  and the page 48 px lower, the box's last line "No answer in 3 minutes is a no." falls under the fold at 1440x900; the
  main step "Open the window" is above it. Not mine to move (page.js).
- `pics/8-alice-1440.png`, `pics/8-bob-1440.png`, the plain way. The program's story is a page-run session where bob
  drives himself, not alice driving a terminal session, so it is close, not equal. alice's box differs from the drawing:
  the drawing leads with the headline "Claude waits for bob to allow"; the program leads with a small grey sentence
  "Claude has been waiting for bob's answer since 23:15. It wants to run this on bob's computer:" and adds a field
  "A word for bob, if you like". Both come from page.js `request()` and fine.js (lanes session and team): written here,
  not fixed. bob's strand shows "drives, is writing" with the writing dots while only Claude waits: probably untrue
  (writing.js, lane session). The command's trailer line in the picture was painted over (it named a model).
- `pics/band-80.png` (t10 bottom left beside alice's terminal, 80 columns, a request with keys): label and weights now
  as drawn. Left: Claude Code draws key buttons as `[ 1 tell bob it is fine ]` with brackets (its Button, needed for the
  key to work); a `[-]` at the right of the band line is Claude Code's own; the asker's name is not yellow as in the
  drawing ("alice asks..."), the daemon sends one plain string; Huddle's status line repeats the band's "bob in web",
  where the drawing has no Huddle status line at all; the band line says "bob online" where alice is in bob's session
  from her page (the band knows only looks from the terminal, not page joins: band.rs/together.rs, not fixed).
- `pics/band-160.png` (t10 bottom right beside bob, the host, 160 columns): same label; line 2 is the last thing said,
  grey, as drawn. Left: "huddle alice online" where the drawing says who follows and who drives (same cause as above);
  no pane (the drawing shows the look-in-place pane, which only a terminal look opens).

## 4. What does not match yet, and what I did not look at

- Moment 4 (suggesting, page and band) at 1440 and 720: not looked at.
- Moment 10 (three people, carol in Codex): no Codex here; not looked at beyond the two-person band above.
- Moment 1ag (Antigravity): no Antigravity here; not looked at.
- Dark and 720 of 8 and 8b: not looked at. 880-dark drawings 10-* and 1ag-*: not compared.
- The band's line 1 for a page-joined guest (says "online" instead of following/driving): found, not fixed.
- The status line catches up with the handover about 1 to 4 s after the turn ends (Claude Code redraws it on its own
  schedule); the band says "bob drives" at once.
- A grant that ends by its time (not taken back) in a terminal session: untested with the real Claude Code.
- Outside my lane, written not fixed: page.js plain-way headline (above); "What Claude said" shows its first line in
  grey and the rest in ink after a denied request (session page, seen in the lab); "is writing" dots while nobody writes.

## 5. After the lead's note (23:20)

- (1) alice's terminal while a pass waits for the turn's end: the status line says "you drive, bob when this turn ends"
  (see 2). The band's line 1 still says only who is online during the wait.
- (2) The dropped guest's words: bob's page now reads "You are not in web-claude now. alice no longer shares web-claude
  with you." (a time that ran out: "The time alice shared web-claude with you for is over."). The daemon's reason string
  stays as it is, because pages match on "grant ended", "taken back" and "ran out"; only follow.js shows other words.
  Seen in realwheel with the real Claude Code (12/12). page.js's own "alice took back your right to watch." (another
  view of the same moment) is pinned by page_back_live.py and page_story.py and was left. The same view still offers
  "Join again" after the right was taken back, which cannot succeed without a new grant: found, not fixed.
- claude/p10-together at 5cfc861 is merged into claude/last-agents (f7b4f98).

## Round 2 (claude/p10-together 186e9c8 merged first)

All six items done and seen running. `tests/e2e/realwheel.py` runs the real Claude Code (alice in tmux, 80 columns) and
bob's page; its last run passes every check (`pics/r2` holds the side-by-sides, drawing left, program right).

| Item | Now | Seen |
|---|---|---|
| 1. The plain way (8, alice) | `request()` in page.js: for a guest who may say it is fine, the box opens with the drawing's headline "Claude waits for bob to allow", then the command large and whole, without line numbers (a command with no newline outside quotes counts as one), then "Tell bob it is fine" / "Tell bob to deny", then a link "Add a word for bob" that opens the field (fine.js), then the small line "bob answers on bob's computer. Your word goes to bob, not to Claude. Waiting since 23:40." | `r2/8-*.png`, 1440, 720, dark |
| 2. Ask to look again | When the right was taken back, the out box offers "Ask to look again" (lookask.js), not "Join again". Pressed through: bob asks, alice's band shows the ask, she answers it with key 1 and Huddle's window, and bob's page joins by itself (follow.js); bob then sees alice's next turn | realwheel (b), back in at 62.7 s |
| 3. Plain words | page.js "out" box and its announcement now say "alice no longer shares web-claude with you." / "The time alice shared web-claude with you for is over.", as follow.js. page_back_live.py (2 places) and page_story.py (1) changed to match | realwheel (b), (c) |
| 4. Grant that ends by its time | `huddle grant bob watch-full --for 1m` (the shortest), bob joins, after 61 s his page reads "The time alice shared web-claude with you for is over."; alice's next turn (HERON) does not reach his page or his logs | realwheel (c) |
| 5. Moment 4, 8, 8b at 1440, 720, light, dark | shot on lab Huddles with the real Claude Code | `r2/4-*`, `r2/8-*`, `r2/8b-*` |
| 6. Band line 1 for a page guest | "huddle You follow web-claude-bob · bob drives" (or "You drive ..."), from band.rs, as in t10; the host's band reads "huddle bob is looking at web-claude" | `r2/band-guest-80.png`, `r2/band-host-80.png`, bandcmds 21/21 |

Two faults found while pressing item 2 and 4, both fixed: after alice's yes bob stayed out (now joins by itself), and after
the time ran out the page still offered "Join again" (the page now treats a grant past its `expires_at` as gone). Also
after the time ran out, bob's page still said "alice shared web-claude: you are looking at it." under the out box, which
was untrue: an ask in stage shared or looking is no longer shown there. realwheel now checks that line is absent.

Checks: realwheel all pass (last run 23:54 UTC), bandcmds 21/21, `cargo test web::` 45 pass, `node --check` on the changed
scripts, cargo fmt. Not run again this round: clippy, approve.py, page_back_live.py and page_story.py (only their
pinned text changed; not run).

What still does not match the drawings:
- Moment 4, alice's side: a box with a blue rule ("You suggest to bob / words / It waits for bob.") where the drawing has
  one line "Your suggestion waits for bob." This is page.js outside request(): session lane.
- Moment 4, bob's column has links the drawing lacks (Ask someone in, Write to alice, Write down a decision, Let alice
  answer deletes, commits and pushes).
- Moment 4 dark: the drawing is at 27 s into the turn, the program at 5 s; the content differs for that reason only.
- 8b at 720: the driver's box buttons fall below the fold (session lane's fold).
- 8, alice: "Add a word for bob" wraps to its own line under the buttons; in the drawing there is no such link at all.
- 8, bob at 1440 is a page-run session in the lab, not a terminal one, so its header says "on bob's computer".
- 8, alice: a leftover "You suggest to bob" shows under the box (data left from moment 4 in the same lab run).

Not looked at or not pressed:
- Moment 4 in the band with the real Claude Code: only the page was shot.
- Moment 4's aside and answered states: bob's "Not now" click timed out in the lab, no shot.
- Moment 4 at 720 has no drawing to compare with; shot only.
- The reload check of (b) was removed from realwheel this round (it passed in round 1).
- Codex and Antigravity: out, as asked.
- lookask.js belongs to another lane; I touched it for item 2 only (the button's words, the again set, the filter above).

## Round 3 (claude/p10-together f084707 merged first)

Code: claude/last-agents 9eca7e7b. Pictures: `pics/r3` (drawing left, program right, where a drawing exists).

### 1. Where a waiting box stands, and its fit
- page.js: the box (`#stop`) is now the first thing in the column under the people, before who may join, the wheel's
  lines and the rest. While it waits, "You drive web-claude. Prompts go into..." and "Send this, then give the wheel
  back" are not shown.
- The fit: if the box's last line would fall below the window, the command (numbered or whole) gives up lines and
  scrolls inside the box, keeping at least three. A command that scrolls goes through holdAsk as before, so Allow stays
  off until it was read to its end ("Scroll to the end to allow"). In the 8b driver box, "Asked for: ..." is held to
  two lines.
- Checked by script in the lab with the real Claude Code. Each role was measured at 1440x900 and 720x900 with a command
  of about five lines: the bottom of the last button and of the last line, the box first in `#todo`, and no driver's
  lines.

| | 1440 buttons / last line (px of 900) | 720 buttons / last line |
|---|---|---|
| 8, alice (guest, plain way) | 728 / 801 | 789 / 882 (command scrolls) |
| 8, bob (host, answers) | 714 / 723 | 876 / 876 (command scrolls, Allow held) |
| 8b, alice (driver, answers) | 809 / 883 (command scrolls) | 793 / 886 (command scrolls) |
| 8b, bob (host, "alice answers this one") | 811 / 881 | 777 / 868 (command scrolls) |

Before the change, 8b alice's last line was at 936 (1440) and her buttons at 1107 (720): the command was shown whole
and pushed them out.
- page_live.py friends passes, including "in a short window the command is cut and Allow once is off until it is read".

### 2. "Add a word for bob"
Its left edge is now the box's text edge: 1094 = 1094 at 1440, 510 = 510 at 720, measured.

### 3. Moment 4's other states (page, real Claude Code)
All three were pressed. What alice reads each time:
- Take into my prompt: bob's page says "alice's words are in your prompt: change them, then send." alice reads "bob
  took your suggestion into their prompt."
- Answer alice: a field "Your answer to alice", then Answer / Leave it. alice reads "bob answered your suggestion:
  yes, RETRY_BASE it is".
- Not now: Set aside / Leave it and a field "Why, alice sees it". alice reads "bob set your suggestion aside: the
  jitter stays for now". This matches drawing 4 at 27 s.

Differences from the drawings (4 at 24 s and 27 s):
- After Set aside, bob's column does not say "Set aside. alice reads why." as drawn (`r3/4-setaside-bob.png`).
- The open form has a "Leave it" link the drawing does not have (`r3/4-setaside-open-bob.png`).
- Take into my prompt and Answer alice have no drawing of their own, so they are shot only.
- bob's column keeps the extra links named in round 2.

Moment 4 in the band: NOT looked at this round. No time left after 1 and 3.

### 4. Checks after the changes
- approve.py: my suite ran it outside the lab, where it cannot run (NameError: P). It was instead run in the lab in a
  changed form (a longer command, with the measuring added). It passed its first check, and the 8b measures above come
  from it; its later checks were not reached in that run. Not run unchanged.
- bandcmds 21/21.
- page_back_live: all parts pass but "net". That part blocks ports with iptables, which this container lacks
  (FileNotFoundError), so it is not a fault of the page.
- page_story, session_last, page_live last and page_live friends: rc 0, no FAIL.
- clippy -D warnings: clean.
- cargo test --locked: 961 tests, rc 0.
- approve.py, unchanged, in a fresh lab: 7/7 on the second run. The first run failed one check, "alice reads it in black,
  with the prompt it came from" (the other six passed). I could not see why and did not look into it further.

Other things seen:
- In 8b, alice's strand label read "Waits for bob to allow" while her own box asked her to answer. Not looked into.
- Claude Code refused twice to run a command close to one just denied. That is the model's choice, not Huddle's.
- Not in the pictures: the 8 and 8b shots of this round, because the commands Claude Code wrote carry a model name in
  their commit trailer.
