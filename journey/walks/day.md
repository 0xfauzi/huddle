# First use of Huddle: a day of ordinary tasks (lab `day`)

Screenshots are in /tmp/claude-0/s/695587826819/scratchpad/walk/day/shots/ and are named by number: 004 = 004-alice.png or 004-bob.png as given.
"Action" = a click, a fill, a typed code or a scroll by a person. The lab ran 96 commands of that kind; misses of the lab tool (wrong element, moved target, scrolling without a wheel) are left out, which gives 82.

Limits: a system notification outside the page cannot be seen in this lab, so "alice was not told" means "on Huddle's page". Codex is not installed on alice's lab computer. Claude is a stand-in.

## 1. Paths and counts

| Task | Result | Places looked at before the right one | Actions | Windows | Codes |
|---|---|---|---|---|---|
| 1 tell bob, bob answers | done | 0 | 7 | 0 | 0 |
| 2 ask for work, follow it | done, but alice is never told | 0 | 22 (alice 11, bob 11) | 0 | 0 |
| (alice starts a session, so that task 3 has an answer) | done | 0 | 9 | 1 | 1 |
| 3 what has alice been doing | partly: when, not what | 3 | 5 | 0 | 0 |
| 4 no deleting without my agreement | not possible as asked; made it worse | 5 | 24 | 1 | 1 |
| 5 quiet this evening | done | 0 (page already known from task 4) | 3 | 0 | 0 |
| 6 Codex connected? | answer is "not found", no way on | 0 (same page) | 3 | 0 | 0 |
| 7 find the message | found; opening it went elsewhere | 0 | 3 | 0 | 0 |
| 8 bob out | done | 0 | 6 | 1 | 1 |
| Total | | 8 | 82 | 3 | 3 |

### Task 1
Looked first at "Write to bob": it is the darkest link on the page and says the task.
- alice, press "Write to bob", 004-alice
- alice, write the message, 005-alice
- alice, "Send to bob", 006-alice; bob gets a black pill, 007-bob
- bob, press the pill, 008-bob (moves him from Project to Team)
- bob, "Answer", 009-bob
- bob, write; "Send the answer", 011-bob; alice sees the answer at once, twice (pill and panel), 012-alice
Not understood: "Words compared" (008-bob).

### Task 2
Looked first at "Work asked for / Ask for work" on Project. It had vanished while the Write panel was open (012-alice), so the panel had to be closed.
- alice, "Close", 013-alice; "Ask for work", 014-alice
- alice, Title and Done when; "Send to bob": grey, nothing happens, no reason, 015-, 017-, 019-alice
- alice, guess that Goal is required, 020-alice; "Send to bob", 022-alice
- bob, press the pill "alice asked you for work in api" (not which work), 023-bob, 024-bob
- bob, press the title to see goal and "done when", 025-bob
- bob, "Take it", 028-bob; alice's Project page says "bob took it", 029-alice
- alice goes to Team, 030-alice
- bob, "Other answers" (guess), 031-bob; "Blocked", 032-bob; writes; "Send", 034-bob
- alice on Team: nothing, 035-alice; 20 seconds later nothing, 036-alice
- alice goes to look on Project: "Blocked since 18:36: I need the Redis URL", only "Cancel it", 037-alice; back to Team
- bob, "Other answers", 038-bob; "Give the result", 039-bob; writes; "Give it", 040-bob
- alice on Team: nothing, 041-alice; still nothing at 18:39, 057-alice; goes to look, 042-alice
Does alice find out without looking? No, neither for stuck nor for done.
Not understood: "gives no right to approve, drive or watch" (014-alice), "A task gives no right: taking it approves, drives and watches nothing" (025-bob).

### Before task 3: alice does something
- alice, "Start a session", 043-alice; "Start it", 044-alice (now asks for the folder); types it; "Check it"; "Start in ~/code/api", 046-, 047-alice; code in the window, 048-alice; "Open", 049-alice; prompt; "Send to Claude", 050-alice

### Task 3
Looked first at "What happened today" on Project, 051-bob: one line, "alice's api-claude started".
- bob, "All of today", 052-bob: only scrolls to the same line
- bob, "api-claude" in the list, 053-bob: only scrolls back up
- bob, the large name api-claude, 054-bob: "You are not in this session. Huddle shows only when it ran and what it changed."
- bob, Team, 055-bob: "alice works in api-claude."
- bob, the name alice, 056-bob: "alice worked in your projects today." No list of today, only a link to "alice's last week".

### Task 4
Looked first under Team, "More" (likeliest place for settings), then "Who may do what" (the exact words of my question).
- alice, Team, 057-alice; "More", 058-alice; "Who may do what", 059-alice: about people only
- alice, "This computer", 061-alice; scroll to the end, 062-alice: nothing about approval of agents
- alice, "The record of approvals", 064-alice: mentions "a project's rule", no link to one
- alice, Find, 065-alice: searches words, not settings
- alice, Project; "acme/api" (looks like the repository), 066-alice: here it is, "Before an agent acts"
- alice, "nothing", 067-alice: no choice about deleting; "changes and commands", 068-alice: "Nobody may approve here now ... these calls are refused at once"
- alice, "anyone you let approve", 069-alice: the choices are bob, or anyone I let. Not me.
- alice, session; prompt with an rm; send, 071-alice: "Not run: nobody allowed it", I was never asked
- alice, Project; "acme/api" (first press shut the panel that was still open, 072-alice), again, 073-alice; "Turn them off here", 074-alice; code
- alice, session; prompt with an rm; send, 075-alice: with no rule Huddle asks me. That is what I wanted from the start.
- alice, "Do not allow"

### Task 5
Went to This computer because I had seen "Quiet" there during task 4.
- alice, Team; "This computer"; "until tomorrow", 078-alice: "Quiet until 08:00 tomorrow. Show again now. Saved."

### Task 6
- Same page, 061-alice and 081-alice: "Not found here: Codex, ...", beside "Everything works."
- alice, "See every check", 079-alice: no line about Codex
- alice, Team; "This computer" to get back (no way back on the page), 081-alice

### Task 7
- alice, Find; types "staging password", 082-alice: 1 match, right one
- alice, press "You to bob", 083-alice: "Compare words with bob", 12 words

### Task 8
Looked first at the name bob on Team.
- alice, "Close", 086-alice; "bob", 087-alice; scroll to the end, 090-alice
- alice, "Take bob out of acme", 091-alice; "Take bob out", 093-alice; code, 095-alice
- bob's page by itself: "This computer is no longer in acme. alice took it out at 18:44.", 096-bob

## 2. Findings, worst first

1. **Stopped me. The rule for "ask before an agent acts" cannot ask me, and choosing it makes every change be refused.** 068-, 069-, 071-alice.
   Expected: "changes and commands wait for me". Happened: it waits for "anyone you let approve", choices bob or anyone I let; "Nobody may approve here now ... refused at once"; my own agent's command was "Not run: nobody allowed it" without asking me. One click put it on; a window and a code were needed to take it off.
   Smallest change: offer "you" as the first choice and as the default; do not switch a rule on while nobody can approve.
2. **Stopped me. The page says nothing waits, although Huddle already asks me before a command.** 066-alice against 075-alice.
   Expected: to read that I am asked already. Happened: "In api, nothing waits for anyone", so I made the rule of finding 1; with the rules off, the command waited for my "Allow once".
   Smallest change: say it there: "Claude Code asks you before it runs a command its own settings do not allow. A teammate's yes is needed for: nothing."
3. **Stopped me. Whoever asked for work is not told that it is blocked, nor that it is done.** 035-, 036-, 041-, 057-alice.
   Expected: the black pill a message gets (012-alice). Happened: nothing on any page except the row on Project; "Now" there does not count it as waiting either (037-alice). bob was stuck and alice would not know.
   Smallest change: the same pill for blocked, declined and done, and blocked under "Now" as waiting for alice.
4. **Slowed me. A found message opens a security check instead of the message.** 082- to 083-alice.
   Expected: the conversation with bob. Happened: "Compare words with bob", 12 words, a black "They all match", though the same screen says "Words compared." I had to close it and press bob's name to see the conversation (087-alice). Someone in a hurry presses "They all match" without comparing.
   Smallest change: open bob's panel at that message.
5. **Slowed me. The project's settings are behind "acme/api".** 013-, 066-alice.
   Expected: a repository link. Happened: people, rules for agents, notifications and quiet hours. I looked in five other places first, one of them called "Who may do what".
   Smallest change: name the link "Settings" (or "api's settings"), and link to it from "Who may do what" and "The record of approvals".
6. **Slowed me. "Send to bob" stays grey and the form says empty fields are fine.** 015-, 017-, 019-alice, solved in 020-alice.
   Expected: "Fields left empty are not sent" means optional. Happened: Goal is required, nothing says so.
   Smallest change: let it go with a title alone, or write "needs a goal" beside the grey button.
7. **Slowed me. Alice cannot answer a "Blocked".** 037-alice.
   Expected: "Answer" beside "I need the Redis URL for staging". Happened: only "Cancel it".
   Smallest change: an "Answer bob" link that opens the Write panel with the task quoted.
8. **Slowed me. The health problem sends me to a place that does not exist.** 079-, 081-alice, rest of the page in 078-alice.
   "Approval gate: off on this machine (1 policies): turn it on again under Rules on This computer." I am on This computer; it has no Rules. "Approval gate" and "policies" are called rules everywhere else. It calls my own choice a problem.
   Smallest change: a "Turn them on again" button in that box; one word, rules.
9. **Slowed me. "What has alice done today" has no answer that says so.** 051- to 056-bob.
   Expected: a list for alice, today. Happened: "started", and two links that only scroll ("All of today", 052-bob, and the session name, 053-bob). That Huddle does not show what alice asked is said only after pressing the large session name (054-bob). alice's panel, the best place, has "last week" and no today; the work she asked for is not in "What happened today".
   Smallest change: in alice's panel list today's lines, with "what alice asks her agents is not shown to you".
10. **Slowed me. Codex: "Not found here" and "Everything works" side by side, no next step.** 061-, 079-alice.
    I said I used Codex; the page does not say how it looked, what to do, or that a check left it out.
    Smallest change: make each name pressable: where Huddle looked, and "Check again after installing".
11. **Slowed me. "bob's xps says it has a screen that only bob uses. Confirm it".** 030-alice, still there in 087-alice.
    No reason, no word on what confirming changes or what happens if I do not. It is the only black button on Team for the whole day.
    Smallest change: one sentence of what it allows, and "Not now".
12. **Small. Bob cannot see goal and "done when" before "Take it".** 024-bob; the title that opens them does not look pressable (025-bob). Show them on work that waits for me.
13. **Small. "Blocked" and "Say how it goes" are under "Other answers".** 028-, 031-bob; once blocked, "Give the result" moves in there too (034-, 038-bob). Four links fit; show all.
14. **Small. The names on Team do not look pressable**, yet hold the conversation, the day and "Take bob out". 055-bob, 057-alice. Underline them like every other link.
15. **Small. The same event three times on one screen** (Lately, the session, What happened today, partly Now). 072-alice. Drop "Lately" when the list below is in view.
16. **Small. "Start it" does not start:** it asks for a folder, then the button moves to the left and is called "Start in ~/code/api". 043- to 046-alice. Ask for the folder in the first step.
17. **Small. Words:** "Words compared" as a fact about a person on every screen (008-, 057-alice), "gives no right to approve, drive or watch" (014-alice), "strand" (095-alice), "You is blocked" (034-bob), "Done, declined or cancelled" above work that is done (042-alice), "Take out" for a computer beside "Take bob out" for the person (090-alice).
18. **Small. The pill for work does not say which work.** 023-bob. Messages quote their first words; do the same with the title.

## 3. Clear; do not touch
- Write to bob, and what the panel says after sending: on bob's computer, shown, answered (005-, 006-, 010-, 012-alice).
- The black pill for messages; Yes / Later / No / Answer (007-, 008-bob).
- The request box in a session: the command, "Allow once", "Do not allow", "Say why" (075-alice).
- Quiet "for an hour or until tomorrow", then "Quiet until 08:00 tomorrow. Show again now" (061-, 078-alice).
- Find: results as I type, matched words in bold, honest about what it holds (065-, 082-alice).
- Taking bob out: it says what stops, that the link changes too; alice sees the result, bob is told by whom and when (091-, 093-, 095-alice, 096-bob).
- The row of asked work with its state in one sentence (029-, 037-alice).

## 4. Where I expected each task to live
1. Tell bob: on bob. It is there.
2. Ask for work: beside "Write to bob", on bob; follow it where messages arrive (the pill) and under "Now".
3. What alice did: on alice's name, first thing in her panel: today.
4. Ask before deleting: "Who may do what", with agents beside people; or a "Settings" link on the project.
5. Quiet: in reach from every page, near Find; or where the pill is. "This computer" was luck.
6. Agents connected: "This computer". Right place, wants a next step.
7. Find: "Find". Right place; the result should open the conversation.
8. Take bob out: on bob's name. Right place, once one knows the name can be pressed.
