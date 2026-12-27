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
