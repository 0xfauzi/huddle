# Whole product, from nothing to a day of work (lane last-whole)

Built from claude/p10-together at 186e9c8 (debug build), my fixes on claude/last-whole. Two homes on one computer
(alice on "mbp", bob on "xps"), later carol ("nuc") and dave ("box"), each with its own HOME and HUDDLE_HOME, driven
through tests/e2e/page_story.py's Part in Chromium, 1440x900 light, then some screens at 720 and in dark. Claude Code
is the stand-in (`huddle fake-claude-stream`); the real one was not used. Pictures are in pics/, named by step.

Severity: STOPS (cannot go on), MISLEADS (says something untrue or loses something), CARELESS (looks unmade).

## Fixed (on claude/last-whole, each checked in a fresh home with a browser)

1. MISLEADS, first run: alice presses Connect Claude Code, confirms the window, Claude Code is connected (its config
   and agents-connected.json are written), and the page says "Claude Code / Left out. Connect it later from This
   computer." (pics/walk-08-left-out.png). Cause, from the daemon log: the window's "confirmed" reaches the page at
   ...718449 and Huddle writes the connection at ...718650, 200 ms later; the page read the agents once, too early.
   Now an agent that was asked for and still reads as only found is read again for up to 3 s. After:
   pics/verify-v1-connected.png ("Claude Code is connected.").
2. CARELESS, This computer: the line under the title ("This computer, a Linux computer, in acme as alice...") and
   "Checked 23:52." under Every check stood at x=56, every other thing at 28 (pics/walk-79-this-computer.png): the
   global `.lead9` margin inside #comp's own padding. Measured after: x=28 (pics/verify-v2-computer.png).
3. CARELESS, health: a check was titled "Daemon's relay". Now "The relay this computer is on" (page names table only;
   the command line's words and the e2e test that reads them are unchanged).
4. CARELESS, join: once a link is read, bob's strand dropped to a ring 120 px below acme's lines while his place in
   acme (the thin line named "bob") stood above it: the two never met (pics/walk-12-link-ok.png). Now the strand comes
   level into that line and its ring stands where the line begins (pics/verify2-v4-link-read-1440.png, -dark). 720
   is unchanged.
5. MISLEADS, setup: a reload at "How acme connects." went back to the first screen and the team's name was gone. Now
   the step and what was typed come back (this tab only, sessionStorage, added to the page rules' named list in
   web/tests.rs). pics/verify3-v5-reloaded-relay.png. `cargo test web::` 45 passed, e2e page_story.py team 27 passed.
6. MISLEADS, join: Back from "Those words were used." or "That link was replaced." went to the first screen; it now
   comes back to the empty link field (pics/verify4-v7-back-to-field.png).
7. CARELESS, relay step: after "One of our computers" was chosen, the pointer resting on "Our own server" drew a
   second branch as thick as the chosen one (pics/walk-05-relay-own.png). Now a hovered way is drawn thin once one is
   chosen (pics/verify5-v8-relay-hover.png).

## Not fixed: outside my files (sent to the lead as found)

1. STOPS, project day (day.js): alice presses "Let bob watch it" on bob's ask before comparing words. The refusal is
   added to the ask's block, which grows upward over "Last 15 minutes / Today", and its "Compare words with bob"
   button cannot be pressed: section#newsess lies over it (elementFromPoint = SECTION.nsec).
   pics/walk-27-compare-covered.png.
2. MISLEADS (team.js / day.js): alice then compares words from Team (bob's row), and bob's ask "Can I join
   api-claude?" disappears from her Team and Project without an answer (pics/walk-29b.png,
   walk-31-project-after-compare.png); bob's page still waits. The only way on: project > People > bob > Allow to
   watch.
3. MISLEADS, live page (page.js / suggest): after bob drives and sends "RUN: ls src" himself, his right column says
   "alice sent it, with your words." over "You / RUN: ls src / It did not reach Claude.", during the turn and after it
   ended with "ls src worked" (pics/walk-44-bob-during-approval.png, walk-45-drove.png). It stays after he leaves.
4. MISLEADS, Team and session after bob was taken out (team.js, page.js): bob's earlier message "I am stepping away
   for ten minutes" still offers "Let bob watch it" (filled), "Yes / Later / No", "Answer" (pics/walk-88-team-720.png),
   and the session's Messages row offers "Let bob watch it for an hour" (walk-89-session-720.png). Known in the team
   lane's list; still there.
5. MISLEADS, record (record9.js): "Turns: You 3, bob 1" while the session draws the turn of bob's held message, given
   by alice, as "bob 23:47". No "Allowed" line although alice allowed `ls src` once (pics/walk-59-record.png).
6. MISLEADS, Team: "bob is in api-claude with you." after alice's restart ended that session; bob's row "In
   api-claude with you since 23:44" after he joined again at 23:53.
7. CARELESS, the header pill: `bob wrote to you: "I am stepping away for te… , 23:46`: the cut eats the closing
   quote and leaves a space before the comma (every screen at 1440; at 720 it is whole).
8. CARELESS, ended session: browser-default radio buttons "from its start / from now" (DESIGN-BAR 4),
   pics/walk-57-ended.png.
9. CARELESS, stand-in only: the given message's reply shows "Please check the README too </huddle-message> Written by
   bob". The stand-in echoes the frame; with the real Claude Code it may not happen. Not checked with the real one.
10. CARELESS, project day: with one session the page stops at half height (pics/walk-95-project-1440-dark.png,
   DESIGN-BAR 13).

## Not fixed, in my files, too big for now

- (Was: setup and the browser's Back. Now fixed, see "Second walk".)
- The Claude Code add-on was not offered in the page: the stand-in says 2.1.200 and the window says "not adding Huddle
  beside the prompt ... update Claude Code, then run `huddle setup`" (a command, in Huddle's window). With a new
  enough Claude Code the question was not seen.

## Second walk (merged build f084707 plus 3b62b56; three people, alice's second computer)

Fixed (number 10, commit 3b62b56 on claude/last-whole):
- Back, Forward and reload during setup (name, relay, paste) stay inside the page and keep what was typed. Back once a
  team exists does not go back into setup. Checked at 1440, 720 and dark (pics/v6-*).
- A bad link is said under the field, beside it, with the headline staying "Join a team": cut-off link, chat link, or
  "not a team link or four words", each with Read it and Back. The strand bends to the end of the field's line and
  stops at an open ring, instead of drawing a team that is not there (pics/v6-*, pics/w2-*).
- web tests 45 pass, page_story team 27 PASS, pagelint and node --check clean.

Seen, not fixed:
1. MISLEADS, live view (sent to the lead): alice's computer asleep (kill -STOP 60 s) with an approval waiting. bob's
   page says "The link to alice's computer was lost" and "cat src/lib.rs ran" while it had not run. After -CONT bob's
   page says "alice's Huddle is too old to take your word here". Both clear after Allow once (pics/w2-b06..b10).
2. CARELESS, day.js: bob asleep 60 s; on waking: "Since you left (1 minute) Nobody asked anything new." Right, but
   it says "you left" for a computer that slept.
3. CARELESS, start.js: at 720 the relay step's tree of choices starts at a loose dot under the field, not joined to
   acme's strand, which runs off to the right 200 px higher (pics/w2-a04-relay-720-dark.png).
4. MISLEADS, CLI: `huddle grant --project api carol watch-full` after carol left: exit 1 (good, as the lead said), but
   the words are "Nothing was given: run `huddle grant ...` in a terminal at this computer." The real reason is that
   carol is not in the team; `huddle verify carol` says so ("carol has no machine in the team now"). Grant should
   check that first.
5. Minor: carol's page after leaving shows two faint coloured lines under her name field: the old team's strands,
   with no word saying what they are (pics/w2-w2-e02-carol-after-leave.png).

Works: start at 720 and dark; connect says "Claude Code is connected."; bob joins by link, carol by four words, air
(alice's second computer) by "Another computer of yours" with the window, and air's page says it is one of alice's
computers. Team page with three people. verify both ways. bob asleep 60 s mid-turn: alice's page says bob is not
reached, bob catches up after waking. `huddle stop` by hand with the page open: "Huddle on this computer stopped at
00:21" with Try now; bare `huddle` brings the page back by itself. This computer, every check, network and storage
at 1440, 720 and dark: nothing wider than the window. carol leaves from This computer: her page "You left acme. This
computer is on its own again."; alice's page "carol left acme. carol's strand ends where carol left." and the count
drops to 2 people (pics/w2-w2-e01..e03).

## Third round (lead's items 1 to 6; claude/last-whole 56bf1e1, 19c9294, ae65628)

1. A command whose request was still open when the link was lost (or Huddle here stopped, or you left) no longer
   says "ran": it says "no answer yet when the link was lost", because nobody here knows more (page.js, beside `over`).
2. `host_takes` (fine.rs) has three states: takes it; too old (a presence was heard and it lacked the feature); not
   reached now ("alice's computer is being reached again: you can tell alice once it is"). Used for the word to the
   host, a decision (guestdecide.rs) and the ask for the wheel (wheel.rs). Measured with the sleep test: after
   kill -CONT the link that takes the guest's word was back 0.3 s and 1.8 s later (two runs). Not changed, still the
   same mix-up: writing.rs `writing_audience` puts a person whose computer has no together link now among "too old"
   (writing.js then says their Huddle is too old to show words as they are written). point.rs reads the stored presence
   (peer_has), so a sleeping computer is not called old there.
3. "Since you left (1 minute)" is now "Since 00:22 (1 minute)": the record's marks keep no reason, so a sleep and a
   leaving cannot be told apart; the time is what is known. record.py follows.
4. `huddle grant ... carol` after carol left: "Nothing was given: carol is not in acme now." before the terminal check.
5. The 720 relay step: the ways hang from acme's strand (it drops to the right of the name, above the question), no
   loose dot (pics/v6-relay-720.png).
6. tests/e2e/sleep.py (in runs.txt): alice asleep with a request open, bob asleep while driving; 13 checks, 150 s with
   SLEEP_S=45. SLEEP_CASES=hostdrive,both adds alice asleep while bob drives and both asleep.
   Runs: SLEEP_S=45 (all pass, 150 s), SLEEP_S=240 host and guest (all pass, 540 s), SLEEP_S=30 and 60 hostdrive and
   both. Found and fixed with it (ae65628): alice's computer asleep while bob drives. On waking, alice's page said
   "bob's computer stopped answering: you drive again", and bob's turn was stopped. The daemon now notes when it
   stood still itself (a thread ticking each second sees a gap of 10 s or more); a link that closes within 45 s of that
   says "your computer stopped answering for a while and lost the link to bob's" (pics/sleep-host-asleep-guest-drove.png).
   The wheel still comes back to alice and bob's turn still stops: whether bob should keep the wheel after the host's
   sleep is a design question, not decided here.

- Lead's addition, the 1440 relay step joint (commit after ae65628): the team field's line (a 2 px inset shadow) sat
  0.2 px above the strand; snapped to device pixels at 2x, that is a one-pixel step just left of "acme". Measured rows at
  2x: field 798-801, strand 800-803. The field is now moved, after drawing, so its line's centre is the strand's
  measured y; both now on rows 800-803. Crops at 2x, 3x enlarged: pics/relay-1440-joint-before.png,
  pics/relay-1440-joint-after.png. Same on the name step.

Still open from this round:
- writing.rs `writing_audience`: a person with no together link right now is put among "too old"; writing.js then
  says their Huddle is too old to show words as they are written. Needs a third state that writing.js can show.
- After the host's sleep, alice's page still lists "bob follows" while bob's link is being made again.
- A real suspend (lid closed) was not tried: SIGSTOP stands in for it. The stall watch uses the wall clock, which moves
  across a suspend, so it should see one, but that is not measured.

## Works (seen, pressed)

install.sh from a checkout says there is no release and gives the two build lines. Start a team with "One of our
computers" as relay; the link; bob joins by link (both see each other, alice "Reached directly, 5 ms"). Project,
adding bob through the window. Session from the page (window names the folder), first turn. bob asks to join; let
watch (via the project panel); bob sees from the start; suggestion sent on; ask to drive, let drive (window), bob
drives, approval on alice's page, Allow once, "ls src worked"; give back. Message to alice (shows at once), message
to her Claude Code held, given through the window, answered. Decision written down, seen by bob. End session, record
read. Go live again. bob's Huddle `kill -9`: his page says it stopped, comes back by itself after `huddle up`, Join
again works and says "Since you left (1 minute) Nobody asked anything new". alice's Huddle stopped while an approval
waited: both pages say the session ended, and alice's says the command did not run. Four words used once by carol;
dave with the same words: "Those words were used." Old link after "Make a new link": "That link was replaced." A
second tab with the page's address: a plain refusal. Taking bob out mid-session: his page "This computer is no longer
in acme ... left alice's session". carol leaves from This computer. Quiet for an hour and "told until when" (window).
Health: 12 checks. Network, storage. Console: no script errors on bob, carol, dave. On alice's page, once during the
walk, the browser blocked a script: "Loading the script 'http://127.0.0.1:36145/api.js' violates ... script-src
'nonce-...'" (CSP). It came after one of: alice's Huddle stopped and started again with `huddle up` while the page
was open, or a reload of the page in a live session. Not traced to which; it needs a run that reads the console after
each. Also 403s after the restarts (old token, expected) and connection refused while alice's Huddle was stopped.

## Not tried

Pointing (point.js); "Write unseen / together"; the real Claude Code; Codex and other agents; a VPN or own-server
relay; Windows/macOS windows; mailboxes beyond reading the line; deleting kept turns; "Take Huddle off this computer";
Join another team; the record of approvals and relay keys pages; 720 and dark of the live session while driving;
settings and history pages at 720 and dark in the second walk (only This computer, health and storage were).
target/lock-order.log was not written in this build.
