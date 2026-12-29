# Pair walk: alice and bob, one session, first use

Screenshots are in /tmp/claude-0/s/695587826819/scratchpad/walk/pair/shots/ ; "004" below means 004-alice.png or 004-bob.png there.
An action is one click, one text typed, one key chord, or one code typed and confirmed. Four presses that missed because of
the test tool (two on Suggest, one on Take it, one on empty space while re-reading) are not counted and are not findings.

| Task | Actions | Confirmation windows | Codes |
|---|---|---|---|
| 1 start and ask | 9 | 1 | 1 |
| 2 bob gets in | 5 (bob 3, alice 2) | 1 | 1 |
| 3 suggest, send; suggest, turn down | 7 (3 + 4) | 0 | 0 |
| 4 hand over, run a command | 6 | 1 | 1 |
| 5 take back | 1 (plus 2 by bob to get Claude working) | 0 | 0 |
| 6 leave, end, look again | 7 (1 + 2 + 4) | 0 | 0 |
| Total | 37 | 3 (all alice) | 3 |

Every task was finished. I was never stuck for 6 actions.

## 1. Paths

Task 1
1. alice presses Start a session (002). A form appears lower down the page, not where the button was (004).
2. alice presses "a folder" (004 -> 005). Expected the api checkout, or a list. Got an empty path field.
3. alice types ~/code/api (005).
4. alice presses Check it (006).
5. alice presses Start in ~/code/api (006 -> 007).
6. alice types KS9Z in the separate window and confirms (007 -> 008).
7. alice presses Open (008 -> 010). Expected to be there already.
8. alice types the question (010).
9. alice presses Send to Claude (011).

Task 2
1. bob presses Ask to join (009 -> 012). Expected the request to be sent. A letter form opened.
2. bob presses Send to alice (012 -> 014). alice's page shows a black "bob asks to join" (015).
3. alice presses Let bob watch it (015 -> 016).
4. alice types 7W9A in the window (016 -> 017).
5. bob presses Join (018 -> 019). Everything from the start is there.

Task 3
1. bob types a suggestion (021).
2. bob presses Suggest (025). alice sees it with buttons (026).
3. alice presses Send bob's to Claude (026 -> 027; bob's side 028).
4. bob types a second suggestion (029).
5. bob presses Ctrl+Enter (029).
6. alice presses Not now (029 -> 030).
7. alice presses Set aside (030 -> 032; bob's side 033).

Task 4
1. alice presses Let drive (032 -> 034).
2. alice types YHUW in the window (034 -> 036).
3. bob presses Take it (037 -> 040; alice's side 041).
4. bob types a request that runs npm test (042).
5. bob presses Ctrl+Enter (042; alice's side 043).
6. alice presses Allow once (043 -> 044; bob's side 045).

Task 5
1. and 2. bob types and sends a long job (046, 047).
3. alice presses Take back (046 -> 048; bob's side 049). Immediate, Claude stopped, no window.

Task 6
1. bob presses Leave (049 -> 050; alice's side 051).
2. alice presses End session (051 -> 052).
3. alice presses End it (052 -> 053; bob's side 054).
4. alice presses Read the record (053 -> 055).
5. alice presses Project, as if coming back later (056).
6. alice presses the session's name (056 -> 057).
7. alice presses one prompt to read that turn (057 -> 059).

Did alice notice what waited for her? Yes each time, with Huddle's session page in front of her: join request 015, suggestion 026,
permission 043. I did not test her being on another page or in another program.
Did bob know his state? Yes while inside (019, 037, 040, 042, 049). No after leaving (050), and wrongly after the end (054).

## 2. Findings, worst first

Nothing stopped me.

F1. Slowed me. Three separate windows and three codes for one pairing. 007, 016, 034.
Expected: to start Claude on my own computer with one press, and to say yes to bob with one press. Happened: a code for start, another
for letting bob watch, another for letting him drive. The page never says why a code is needed; the reason and the consequences
(1 hour, my plan, secrets visible) are only in the window.
Smallest change: under the code, one line saying why ("The code proves it is you and not an agent"). Bigger saving: when starting in a project
with bob in it, let the start window also grant "bob may watch", so task 2 needs no code.

F2. Slowed me. The start form makes me type the path of a repository the project already names. 004, 005, 006.
Expected: "Start Claude Code in ~/code/api" filled in, since the page says acme/api. Happened: "Start Claude Code in a folder", an empty
field, "None of your sessions ran in a repository of api yet", then Check it, then a second start button.
Smallest change: let the start button check the typed path itself, dropping Check it. Better: offer checkouts of acme/api found on this computer.

F3. Slowed me. After the code, the session has started but I am left on the project page. 008.
Expected: the box to ask Claude something. Happened: a small Open at the top, and below it a "New session ... Start it" form, still open and
larger, which looks as if nothing had started.
Smallest change: open the session when the window is confirmed; at least close the form.

F4. Slowed me (bob is told something false). A suggestion alice turned down comes back as waiting. 033 against 054.
Expected: "alice set it aside". Happened: 033 says so, but after the session ended bob's page says "You suggest to alice: Rewrite the whole thing in
Rust. It waits for alice." alice's record says 1 set aside (055).
Smallest change: the ended page should keep the set-aside answer.

F5. Slowed me. After Leave, bob's page loses what he just did and does not say he left. 050.
Expected: "You left at 18:37" and the session as I saw it. Happened: four turns became "Worked 18:34 to 18:37", with "Which files it
changed shows here once you are in it", "You may join" and "alice hosts api-claude now". His turns come back when alice ends it (054).
The text also says "alice copies into Claude Code what alice wants", but she sent it with one press (026). It offers "Join it" or "Follow it",
while someone who joined was called "follow" (019).
Smallest change: "You left at 18:37. Join again", with the turns he saw left in place, and correct the sentence about copying.

F6. Slowed me. Turning a suggestion down is worded so I had to guess twice. 029, 030, 032.
Expected: No, or Decline. Happened: "Not now" (sounds like later), then "Set aside" next to "Leave it" (either could be the refusal). After that,
alice's page shows only "Sent, with bob's words.", which is about the earlier suggestion and reads as if I had just sent this one.
Smallest change: "Turn down", then "Turn down" / "Cancel", and replace the old line with "You turned down bob's suggestion".

F7. Slowed me. Ask to join does not ask, it opens a letter. 012.
Expected: request sent. Happened: a Write panel with "Add files", "It asks to join alice's api-claude. Leave it out", "It comes from you, not from one of
your agents", and a second button to press.
Smallest change: Ask to join sends at once; "Add a note" stays optional.

F8. Small. The code to hand over is drawn on top of "bob follows". 034.
Expected: a readable code as in 007. Happened: "Type YHUW into the window Huddle opened" overlaps the word "follows". The code also looks
different in all three places (007, 016, 034).
Smallest change: put it on its own line, in the style of 007.

F9. Small. Two statements about who may answer Claude contradict each other. 020, and the windows of tasks 1 and 4.
Expected: one rule. Happened: the windows say "guests cannot answer one" and "bob cannot answer them"; the page offers "Let bob answer deletes,
commits and pushes". I also did not understand why it is exactly those, the riskiest ones.
Smallest change: in the window, "bob cannot answer them unless you allow it", and word the link so that it says what it adds.

F10. Small. "Nothing in api waits for anyone" while bob's request waits for alice, and later while the session "waits for you to join". 014, 018.
Smallest change: count join requests, or drop the sentence.

F11. Small. The hour limit on driving is only in the window. 041, 040.
Expected: "bob drives until 19:36", like "may join until 19:35" (017). Happened: neither page shows it.
Smallest change: add the time beside "drives".

F12. Small. Many words for a few states: watch, join, follow, drive, wheel, host, live, in. "Go live again" (053) is the first time alice's page uses "live
again" for what she knew as starting a session. 015 "asks to join" is answered by "Let bob watch it".
Smallest change: answer "asks to join" with "Let bob join"; use drive or wheel, not both.

F13. Small. Credit for bob's words disappears from the session once there is a later turn. 027 "with bob's words", 043 only "You 18:36". It is still in the turn (059).
Smallest change: keep it.

F14. Small. On alice's own screen the bar says "Waits for alice to allow". 043. Smallest change: "Waits for you".

F15. Small. "Why, for bob (optional)" with a black Send to bob stays after bob left, and while alice ends the session. 051, 052. There are then two
black buttons, End it and Send to bob. Smallest change: remove it when the session is being ended.

Not a finding: turn 2 shows "fake reply to:" with nothing after it (027, 059). I cannot tell whether that is the stand-in or the page cutting a reply
at its first line. Worth a check with a reply of several paragraphs.

## 3. Clear, do not touch

- Take back: one press, no window, Claude stops, both told what happened and that changes stay (048, 049). The best moment of the app.
- The black permission card: the command, on whose computer, Allow once / Do not allow; bob is told whom he waits for (042, 043).
- The offer to bob: what it means, Take it / Not now (037).
- Who drives and who follows, always beside the bars, and the crossing colours when it changes (040, 041).
- "Take back and send" for alice while bob drives (041).
- bob sees the whole session from its start and is told so (019).
- Suggestion card with Send bob's to Claude (026); both sides told (027, 028).
- The join request in the header with its answer beside it (015).
- End session asks once, in the page, without a code (052). The ended session stays readable (053), and the record is short and right (055).
- Clear prompt boxes: "What should Claude do?" against "Suggest something to alice" (010, 019).

## 4. Shortest path I would have expected

1. Start a session (folder known) -> confirm once -> lands in the session -> type -> Send. 4 actions against 9.
2. bob Ask to join -> alice Let bob join -> bob is in. 2 to 3 actions, no code, against 5 and one code.
3. bob types -> Suggest -> alice Send: 3, as it is. Turning down: types -> Suggest -> Turn down: 3 against 4.
4. alice Let drive (one confirmation) -> bob Take it -> types -> sends -> alice Allow once. 6, as it is; 5 without the code.
5. Take back. 1, as it is.
6. Leave (1). End session, End it (2). Looking again: the session is already on screen (0), or one press from the project (1). As it is, apart from F5.
