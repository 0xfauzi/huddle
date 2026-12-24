# Huddle's page, as it is: two people in one live session

What this is: alice (senior) and bob (junior), each on a Huddle of their own, with the page open side by side and
the real Claude Code (haiku) in one shared live session that bob hosts; carol is the third person in the team. I went
through the ten moments as people would, timed each step, and took both screens side by side at each step. Every
number below was measured in this run; every picture is in
`$SCRATCH/collab/pictures/` and I looked at each one.

## How it was run, and what was not

- **Ran.** Three Huddles (alice on "mbp", bob on "xps", carol on "fw"), each with a HOME and HUDDLE_HOME of its own, on
  this one computer, finding each other on the loopback network: so every delay below is the best case, with no real
  network in between. Program: the debug build of claude/phase-9-page at 731d00d (the clean worktree huddle-l-win,
  built 12:41 today, copied so that it could not change under me); page files from /home/user/huddle-p9-page/src/web
  at the same commit. The real Claude Code 2.1.357, model haiku, started by Huddle in bob's checkout through a wrapper
  that gives it the session's sign-in and a home of its own (no sign-in files copied). Chromium through Playwright,
  one browser context per person, 1440 x 900, light. Huddle's window is the debug stand-in (`HUDDLE_CONFIRM_BIN`): the
  code the page shows is typed into it, as people type it into the real window.
- **The lab.** `$SCRATCH/collab/work/up.py` (three people, team, project, one browser)
  and `x.py` (one step at a time); every step with its time is in `work/timeline.log`. The team was made and words
  compared on the command line; everything after that was done on the page.
- **Two passes.** Pass B, "not on a call": bob and alice reach each other only through Huddle. Pass A, "on a call":
  they talk (I timed what they say as pauses, and did on the page only what the talk leads to). Pass A was run for the
  moments where a call changes what happens on the page (1, 3, 5); for the others the page does the same either way,
  and the tables say what the call takes away.
- **Not run.** Codex (moment 10 had carol in Claude Code instead, headless `claude -p`, haiku; Codex is another part
  of this work). The approval gate for a teammate's agent ("Approve commands", "Open the window" for a request of
  someone else's agent): only read in docs/page.md and DESIGN.md, not run. Widths 720 and 400 and dark: not
  looked at in this run. A real network and a real window: not run.

## What every moment rests on (true in all of them)

- Nothing anyone types is seen by anyone else until it is sent. Measured: alice's unsent suggestion sat in alice's box
  for 6 s; bob's page never showed a mark of it (picture 03a); bob's unsent prompt was invisible to alice for the 5 s
  they shaped it on a call (A3a).
- A reply arrives as whole messages: in turn 2 alice saw "Claude is working 0:00 ... 0:07" and then the whole answer
  at once, 8 s after bob sent it (02a, 02b).
- Nothing on the page tells either person whether the other is looking at the page, at which view (Session, Turn,
  File), at which turn, or reading. The only presence is "alice" beside a strand on bob's page and "You" on alice's, and
  the word "left" 30.8 s after alice closed the tab (moment 9).
- Nobody is told anything outside the page: no sound, no notification, no title change was seen in any moment.

---

## (1) "Come and look at this": asking a teammate in

### Pass B, not on a call (bob, junior, is stuck in the live session bob hosts and wants alice)

| t (s) | bob does / sees | alice does / sees |
|---|---|---|
| 0 | Is on the session. No "invite", "ask someone in" or "share" anywhere on it. Has to know that alice needs a right first, and where rights are given. Goes to Team, presses alice. | Is on the project day. Sees bob's session as a strand: "api-claude, Changed nothing yet, Claude Code on bob's computer, Write". No Join (01a). |
| 0.1 | Presses "Give alice more". A sentence: "Let alice watch in full in api, every session, for 1 hour." | |
| 3.4 | Presses "Give"; Huddle's window opens; types its code (0.3 s). Page: "Given. alice may watch all of api in full until 13:53." | Nothing yet. |
| 27.1 | | First sign, 23.5 s after the window: grey words "bob lets you watch" in the header line beside bob's dot (01b). Nothing in the session's row; no Join. Nothing says why or that bob wants anything. |
| 64 | Presses "Done", then "Write to alice". Panel: "None of alice's agents runs with Huddle now. Write to alice instead: it shows on alice's Huddle page." | |
| 69.4 | Writes "Could you come and look at my api-claude session? ..." and presses "Write to alice". | |
| 69.6 | Refused: "Not sent: no session called 'alice/terminal'. Run list_team (or `huddle who`) to see who is around (sessions without Huddle can't receive)." The button reads "No one can get it". bob's text stays in the box (01c). | Nothing, for 90 s watched. |
| (alice happens to look) | | Presses the grey "bob lets you watch": a panel of what alice lets bob do (all "not given") and "bob lets you watch bob's sessions, until 13:53". Still no Join. |
| +4.1 | | Closes the panel. Only now the row shows "Join" (01d). |
| +9.4 | | Presses Join (0.2 s), then Open: bob's session from its start, "You joined at 12:56. Everything from 12:53 is here, from bob's computer" (01e). |
| +10.7 | The session shows a thin blue line "alice" with "Let drive" beside it. No words "alice joined"; on Team (where bob was) nothing at all. | |

What bob had to know: that a right comes before a join; that rights are on Team, under a person, under "Give alice
more"; that "Write to alice" goes to alice's agents and not to alice. What bob could not tell: whether alice saw any of it,
and (after the refusal) any way to reach alice at all on the page. What alice could not tell: that bob wanted them, or
why; that a session waits for them. Time to get alice in, if alice happens to look at the header at once: about 40 s
and 7 presses for the two of them; if not, never.

### Pass A, on a call

| t (s) | bob | alice |
|---|---|---|
| 0 | Says "come and look". The watch right for alice still runs (given in pass B), so no window. Starts a new live session: "Start it", window code, "You drive" at 0.9 s. | Has the project day open. |
| 1.8 | Says "it is up, api-claude-2, join it". | |
| 4.4 | | The new row "api-claude-2, Running now, You may watch it in full until 13:53, Join" is there, 2.6 s after bob was told it runs (A1a). |
| 11.6 | Goes to "Session" to see the new session, and finds the session that ended earlier, not the new one; has to go to Project and press "Open" on api-claude-2. | Join (0.2 s), Open. In. |

On a call the asking is spoken; what remains is the right (one window, first time only) and finding the session.
With no right yet it is the same 4 presses and window as in pass B. The page's own "Session" tab takes the host back
to the session that ended, not the one running.

## (2) Following along and pointing at a line or a step

| t (s) | bob (drives) | alice (guest) |
|---|---|---|
| 0.5 | Sends "Show me retry.py with line numbers, then say ... which line makes the extra call." | 0.2 s later: the prompt as a new column, "Claude is working 0:00". |
| 0.7 to 7 | "Claude is working 0:01 ... 0:07", once a second. | The same, a tenth of a second apart. Nothing of the answer until it is whole. |
| 8 | The whole answer at once, in the Session view as one line cut short: "1 import time 2 3 4 def retry(call, tries=5, base=0.1): 5 ..." (02b). | The same. |
| +0.1 | Stays on Session. | Presses "Turn": the answer whole, with its line numbers, and "Line 11 (return call()) makes the extra call" (02c). |

Pointing: there is no way to point. Neither person can mark a line, a step or a turn for the other; pointing at a turn
underlines it on one's own page only. The file itself is not on alice's page at all (its text stays on bob's
computer; File shows bars for lines changed, not the file), so alice can point only by writing "line 11" in a
suggestion, which bob must then read and find in an editor. On a call, alice says "line 11" and bob has to switch
to Turn too to see it: bob's page does not show that alice is on Turn, nor which turn alice is reading.

## (3) Writing at the same time: seeing each other write, shaping one prompt, who sends

### Pass B

| t (s) | bob | alice |
|---|---|---|
| 0.3 | Types "Fix line 11 so it" in the box (unsent). | |
| 0.9 | | Types a suggestion "Remove the last return call() and re-raise the last error instead, then run the test" (unsent). |
| 0.9 to 7 | Sees nothing of alice's writing (03a). | Sees nothing of bob's. Neither knows the other is writing the same thing. |
| 7.2 | | Presses "Suggest to bob". alice's side: the text in a blue bar, "Waiting for bob". |
| 7.4 | 0.2 s later: "alice / Remove the last return ... / Send to Claude / Not now" under bob's own box, which still holds "Fix line 11 so it" (03b). Two buttons say "Send to Claude". | |

Shaping one prompt together is not possible: bob cannot change alice's text before sending it (only "Send to Claude"
or "Not now"), cannot take it into the driver's box, and alice cannot see or touch bob's. Who sends: always the driver, by
pressing one of two same-named buttons.

### Pass A (on a call)

| t (s) | bob | alice |
|---|---|---|
| 0 | | Says "write: make retry print each failed attempt". |
| 0.2 | Types it. | Sees an empty "What should Claude do next?" box on alice's page (A3a). Asks bob to read it out. |
| 0.2 to 4.2 | Reads it out (4 s). | Listens. |
| 4.6 | Retypes with alice's "and the wait too". | |
| 5.1 | Presses Send. | Sees the prompt 0.2 s later, for the first time as text. |
| 15.0 | Request "It wants to change this file"; | says "yes, allow it". |
| 16.1 | Allow once. Turn done at 18.1 s (A3b). | |

On a call the voice carries the draft, and the page shows it only once sent.

## (4) Suggesting, and what becomes of it

| t (s) | bob | alice |
|---|---|---|
| 0.1 | Presses "Send to Claude" on alice's suggestion. Page: "Sent: it goes in when Claude Code is idle." | 0.2 s: the suggestion becomes a turn "alice 12:57", in alice's colour. No words "bob sent your suggestion". |
| 5.5 | "Claude stopped 0:00 ago. It wants to change this file on your computer: retry.py", Allow once / Do not allow. | The same black box, "Only bob can answer. Claude waits until bob does." (04a) |
| 6.4 | Allow once (after 700 ms), then the test command, Allow once. | |
| 10 | Done: "I removed the trailing return call() ... (1 passed)". bob's own old draft "Fix line 11 so it" is still in the box, its button black. | Same answer (04b). |
| **Declined** 0.2 | | Suggests "Also add a test that retry waits longer each time". |
| 0.5 | Sees it, presses "Not now". Page: "Dropped alice's suggestion K7HW; alice is told." | |
| 1.7 to 48.6 | | Still "Waiting for bob" under the suggestion, 48 s later and to the end of the session; the screen reader line said "your suggestion 01MAHFNR... is on its way to bob" (04c, 05b). |

What becomes of a suggestion: sent on, it is a turn in the suggester's name (good). Declined, the suggester is never
told, though the host's page says so; and the page leaks ids ("K7HW", "01MAHFNR...") into both people's words.

## (5) Handing over the wheel, asking for it, taking it back

### Pass B

| t (s) | bob | alice |
|---|---|---|
| 0.2 | | No "ask to drive". Writes it as a suggestion: "(to bob, not Claude) Can I drive for a few minutes?" (05a) |
| 0.6 | Sees it with "Send to Claude" beside it: one wrong press sends alice's question to Claude. | |
| 1.9 | Presses "Not now" (alice is not told, see 4), then "Let drive": "Type ZH5W into the window Huddle opened". | |
| 6.3 | Types the code; the window said "alice's prompts will go into the live session ... as soon as Claude Code is idle, without you ... permission requests come to you only". | |
| 6.5 | Page: "alice drives", "Take back", and bob's own old draft now under a black "Take back and send": one press takes the wheel back. | 0.2 s: "You drive now.", alice's box becomes "What should Claude do?", "Give back". The braid crosses (05b). |
| | **Mid-turn take back.** alice sends a turn; bob, 3.6 s into it, presses "Take back". | |
| 4.4 | "Stopped / You took the wheel back", Send to Claude, Let drive. | 0.3 s: "Stopped / bob took the wheel back"; alice's box is a suggestion box again (05c). The prompt is kept as a turn that did nothing. |

### Pass A (on a call)

| t (s) | bob | alice |
|---|---|---|
| 0 | | Says "let me drive for a bit". |
| 0.1 | Let drive; window; reads it about 5 s; types the code. | |
| 10.4 | | 0.2 s after the code: "Give back", alice's box is the driver's. |
| 11.5 to 13.6 | | Sends a turn (2.1 s). Says "yours again", presses "Give back". |
| 13.9 | 0.2 s: "You drive now", "Let drive" (A5). | |

Handing over costs one window every time (about 10 s on a call). Asking for the wheel has no button and its only
channel puts the question next to "Send to Claude". Taking back and giving back are instant and both pages agree.

## (6) Being stuck and asking for help

- **By a person:** bob's way is moment 1, pass B: a right, then a message that the page refuses ("no session called
  'alice/terminal'"). With alice only on the page, the page has no way for bob to say "help" to alice.
- **By their agent** (bob asks Claude, in the live session, to ask alice):

| t (s) | bob | alice |
|---|---|---|
| 0.4 | Sends "Use the huddle tools to ask alice how many retries our team allows at most." | Sees the prompt 0.2 s later. |
| 2.7, 5.8 | Two requests to allow `mcp__huddle__list_team` (with and without a filter); allows both. | Sees each request, "Only bob can answer". |
| 9.6 | Answer: "I didn't send the question. list_team shows no live agent session for alice ... Alice needs to start a session ..." | Reads, on alice's own page, that the agent cannot reach alice, while alice is a guest in the very session it runs in (06a). |

The agent cannot reach a person, only a person's agent sessions; a guest in its own session is not one.

## (7) Messages: person to person, person to a teammate's agent, agent to agent, and the answer's way back

| t (s) | Who | What happened |
|---|---|---|
| (1) | bob to alice, person to person | Refused, as in moment 1: "Not sent: no session called 'alice/terminal'. Run list_team (or `huddle who`) ..." (01c). |
| 0 | alice, on the project day, "Write to it" on bob's session | Panel: "To sessions you choose. It wakes the agent and shows on no one's screen. bob's api-claude gets it now." (07a) |
| 7.7 | alice sends "Our team allows at most 5 retries. Please add a comment saying so above retry()." | 0.2 s: "Sent at 13:00 ... bob's api-claude has it since 13:00." |
| 12.7 | bob | A new row "Messages / From alice / Our team allows ..." in bob's session; nothing else (07b). |
| 12.7 to 87.7 | Claude | Did not wake: no turn started in 75 s, though alice's panel said "It wakes the agent". alice's own project day still said "You are not in this session" for the session alice was in. |
| 0.5 | bob, next turn: "Did you get a message from alice? If so, do what it asks and reply to [alice] through huddle that it is done." (the words bob sent) | Claude asks to use `mcp__huddle__live` twice (`{}`, then `events`), bob allows. |
| 11.3 | Claude | Did the wrong thing: it took alice's earlier turn that bob had stopped ("add a test that retry waits longer") as "alice's request", wrote that test, ran it. The message about 5 retries was not acted on. |
| 17.4 | Claude | To "reply to alice" it used `mcp__huddle__live` "send", which would put its text into the same session as bob's own prompt. Huddle's window opened on bob's computer ("Claude Code gets this text as your own prompt: Done: added test_waits_longer_each_time ...") and Claude told bob: "read the window and type DBZD into it". The page showed nothing of this window. The window closed unanswered; nothing reached alice. |
| (10) | carol's agent to bob's agent | Arrived; see moment 10. |

How the answer finds its way back: it does not. alice's page holds "has it since 13:00" for good; no answer, no
"read", no "done". A message to a live agent is not given to the agent until the next turn, and then the agent may
mistake which message is meant.

## (8) Approving something risky for someone

| t (s) | bob (host) | alice (drives) |
|---|---|---|
| 1.5 | | Sends "Delete the .pytest_cache and __pycache__ folders with rm -rf, then commit retry.py ...". The screen reader line: "your prompt 01MAHFR0... is on its way to bob". |
| 9.2 | Claude runs `git ls-files ...` without asking. | Sees it run. |
| 10.0 | "It wants to run this on your computer: rm -rf .pytest_cache __pycache__ && git add retry.py && git commit ...", Allow once, Do not allow, Say why. | The same black box, "Only bob can answer. Claude waits until bob does." (08b) |
| 10.3 to 14.4 | Reads (4 s), allows. | Can only wait; has no way to say "that is fine" or "stop" except a suggestion, which bob sees under the request. |
| 18.4 | Done: "The cache folders are deleted, but the commit did not happen." | Same. |

The junior approves the senior's risky command; the senior, who asked for it and knows what it does, cannot. In
the request for the change in moment 4, the diff in the black box lost its indentation (every line flush), in a Python
file where indentation is the meaning (04a). In picture 08a alice's page still showed the request box after bob had
allowed it and Claude was working (0:13 on bob's page). The approval gate for a teammate's own agent (another person's
session asking alice) was not run.

## (9) Leaving, coming back, ending: what happened, what was decided

| t (s) | bob | alice |
|---|---|---|
| 0.1 | | Presses "Leave": "bob runs it live now. bob lets you watch it in full, so you can join it. Join". |
| 1.1 | "alice / left", at once (09a). | |
| (away) | Sends a turn, allows one edit, done at 10.5 s. | Away. |
| 0.3 | | Presses Join: back in 0.2 s; everything is there, but nothing marks what happened while alice was away; alice's strand runs on unbroken through that time (09b). |
| **Closed tab** 0 | | Closes the tab without Leave. |
| 30.8 | "alice / left", 30.8 s later. Until then alice looked present. | |
| **End** 3.3 | "End session", "End it" (asked on the page). | |
| 3.5 | "Ended. Go on alone in Claude Code. cd /tmp/.../code/api && claude --resume 2f7e67d5-... Copy. bob ended it. alice can read this until they close their page." | "Ended. bob ended this session. You can read it until you close this page." |
| 4.0 | | Half a second later the session was gone from alice's page: "Follow api-claude in full? Follow it ... bob ended it at 13:03 ... bob 12:53 Worked 12:53 to 13:03". All eight turns replaced by one line (09c). |
| after | Project day: the session with its last prompt, "1 message", "Ready to go live / Go live". | Project day: the same, with "You are not in this session. Huddle shows only when it ran and what it changed." (09d) |

What was decided: nothing holds it. No summary, no list of what changed, no note of who agreed to what; the guest
loses even the turns on their own page at the end, against the page's own words; the host keeps the turns until the
history ends (30 days) and a terminal command to go on alone.

## (10) Three people in one project, in their own agents, none looking at the page

Ran: bob's live session api-claude-2 (alice a guest in it, driving for a turn); carol's own Claude Code, headless
(`claude -p`, haiku, Huddle's MCP server, `--allowedTools "mcp__huddle__*"`), in carol's own checkout; carol asks the
agent to tell everyone working on acme/api that carol is about to change retry.py. Codex was not run by me.

| t (s) | carol | bob | alice |
|---|---|---|---|
| 0 to 5.4 | carol's agent: "I sent the line to one session: bob's `api-claude-2` on [bob's] xps machine. The delivery was accepted ... The only other person on acme/api is alice, and [alice] has no live sessions." | | |
| 9.4 | | In bob's session, a row "Messages / From carol's Claude / carol is about to change retry.py too." Only on the session's page; nothing on Team; bob's Claude not woken (10a). | Nothing: alice is in the same session but does not see messages to it from anyone but alice. |

Without the page open, none of the three would know: carol's warning sits in a row of bob's page; alice is not
addressable at all; nobody sees that two people now change retry.py.

---

## The ten worst things for people working together, worst first

1. **A person cannot reach a person.** "Write to alice" on alice's own Huddle page was refused with "Not sent: no
   session called 'alice/terminal'. Run list_team (or `huddle who`) ..." (01c), and a person who is only on the page
   (even a guest in your own session) cannot be reached by your agent either (06a). The one thing "come and look"
   needs, a word from one person to another, does not exist on the page today.
2. **Nobody is told anything.** Every signal is a quiet change somewhere on a page the other may not be looking at:
   "bob lets you watch" in grey after 23.5 s (01b), "Join" only once a panel is closed, a "Messages" row in a session,
   "left" after 30.8 s. No notification, sound or tab title in any of the ten moments. Not on a call, alice never
   learns bob wants them.
3. **No one sees anyone write, and there is no shared draft.** Unsent text is invisible (03a, A3a); a suggestion
   cannot be edited by the driver or merged into the driver's box; two "Send to Claude" buttons stand side by side
   (03b). Shaping one prompt together means reading it out on a call, or sending and re-sending.
4. **A declined suggestion is never told.** bob's page says "Dropped alice's suggestion K7HW; alice is told."; alice's
   page said "Waiting for bob" 48 s later and to the end (04c, 05b, 08b). The suggester cannot tell taken from lost.
5. **Ending throws the guest out of what they just did.** "You can read it until you close this page", then 0.5 s
   later all turns gone, replaced by "Worked 12:53 to 13:03" and an offer to "Follow it" (09c). Nothing anywhere keeps
   what was decided; the host gets a terminal command.
6. **A message to a live agent waits, unread, and comes back to nobody.** alice's message "has it since 13:00" but
   Claude did not wake in 75 s (the panel said "It wakes the agent"); on the next turn Claude took alice's stopped
   turn for alice's message and did the wrong work; its "reply to alice" became a prompt into bob's own session behind a
   window the page never showed, which the agent asked bob to type a code into (07b, 07c).
7. **The person who knows cannot approve, and no one can point.** The junior host answers every request, including
   the senior's `rm -rf ... && git commit` (08b); the senior has no "fine" or "stop" but a suggestion. Neither can mark
   a line or a turn for the other, and the file's text never reaches the guest (02c). The diff in the request lost its
   indentation (04a); the guest's request box stayed after the host answered (08a).
8. **Asking for the wheel has no button, and its stand-in is dangerous.** The only way is a suggestion, shown next
   to "Send to Claude" (05a); each handover is a window (about 10 s on a call). Meanwhile the host's stale draft sits
   under a black "Take back and send" (05b), one press from taking the wheel back by accident.
9. **Is the other here, and where are they looking?** Presence is a name on a line; a closed tab still looks present
   for 30.8 s; the host cannot tell whether the guest is on Session, Turn or File, or at which turn; coming back shows
   no mark of what happened while away (09b); on Team nothing shows that someone joined.
10. **Words that are not true, or not for people.** alice's project day says "You are not in this session" for the
    session alice is in (07a, 09d); Team says "You started acme" on bob's page though alice did, and "carol joined acme
    just now" twelve minutes later (06a); ids reach people ("K7HW", "your prompt 01MAHFR0... is on its way to bob");
    after the end the host's "Session" opens the ended session, not the new one; a refusal names `huddle who` and
    "list_team".

## Other things seen once

- A turn here was 4 to 10 s of "Claude is working 0:0N" ticking once a second on both pages, then the whole answer
  at once; mid-turn text appears only between tool calls (moment 8, 9.4 s).
- The Session view cuts Claude's answer to one line with its line breaks lost ("1 import time 2 3 4 def ..."); the
  Turn view shows it whole.
- A turn alice drove, stopped by bob's take back, stays as alice's turn with "Stopped / bob took the wheel back".
- The page made no request to another host and had no script error (checked by the harness for bob's page at the
  end; alice's page was closed by then).
