# Newcomer walk: "bob and me in the same Claude Code session on api, both able to tell Claude what to do"

Screenshots are in /tmp/claude-0/s/695587826819/scratchpad/walk/new/shots/ and are cited by number (e.g. 031 = 031-alice.png).

How clean the test was:
- While checking why a click missed, I opened lab.py. Its set-up code names a few later buttons ("Make a project", "Make api") and the values api and acme/api. I chose each step from what was on screen, but I was not perfectly naive from step 2 on.
- Screenshots 003 and 004 show no change because my tool clicked the words "Start a team" in the paragraph, not the button. Tool error, not a finding.
- One person played both parts, so bob always knew what alice wanted. Two real people would need extra calls or chat messages, which are not counted.
- Not tried: sending a suggestion, "Send this, then give the wheel back", "Four words", inviting bob before starting a session, or waiting out the one-hour limits.

## 1. The path taken

Alice's page was already open (002).

1. alice: click "Start a team" (002 -> 005)
2. alice: type team name "acme" (005)
3. alice: click "Next" (-> 006)
4. alice: choose "None yet" for how computers connect (006 -> 007)
5. alice: click "Start acme" (-> 008)
6. alice: click "Connect Claude Code" (-> 009, WINDOW 1)
7. alice: type code BU65 (-> 010, CODE 1)
8. alice: click "Copy the link", send it to bob (-> 011)
9. bob: open Huddle (012) - switch 1
10. bob: click "Join a team" (-> 013)
11. bob: paste the link (014); it read itself (-> 015)
12. bob: click "Join acme as bob" (-> 016)
13. bob: click "Connect your agents" (-> 017, WINDOW 2)
14. bob: type code YU8X (-> 018, CODE 2)
15. alice: click "Make a project with bob" (019 -> 020) - switch 2
16. alice: type project name "api" (021)
17. alice: type repository "acme/api" (021)
18. alice: click "Make api" (-> 022, WINDOW 3)
19. alice: type code PD59 (-> 023, CODE 3)
20. alice: click "Start a session" (-> 025)
21. alice: click "a folder" (-> 026)
22. alice: type "~/code/api" (027)
23. alice: click "Check it" (-> 027)
24. alice: click "Start in ~/code/api" (-> 028, WINDOW 4)
25. alice: type code QR3F (-> 029, CODE 4)
26. alice: click "Open" (-> 031)
27. alice: type a first prompt (031)
28. alice: click "Send to Claude" (-> 032). Alice can write to Claude.
29. bob: click "Open api" (030 -> 033) - switch 3
30. bob: click "Ask to join" (-> 034)
31. bob: click "Send to alice" (-> 036)
32. alice: click the pill "bob asks to join" (037 -> 038) - switch 4
33. alice: click "Compare words with bob" (-> 039)
34. bob: no words on his page (040); click the name "alice" (-> 041) - switch 5
35. bob: click "Compare words with alice on the Team page" (-> 042)
36. bob: click "They all match" (-> 043, WINDOW 5)
37. bob: type code 4CPC (-> 044, CODE 5)
38. alice: click "They all match" (-> 045, WINDOW 6) - switch 6
39. alice: type code AHG6 (-> 046, CODE 6)
40. alice: click "Let bob watch it" (-> 047, WINDOW 7)
41. alice: type code K7JR (-> 048, CODE 7)
42. bob: click "Join" (049 -> 050) - switch 7
43. bob: click "Ask to drive" (-> 052)
44. alice: click the pill "bob asks to drive" (053 -> 054) - switch 8
45. alice: click "Let bob drive" (-> 055, WINDOW 8)
46. alice: type code 72G8 (-> 057, CODE 8). Bob can write to Claude (058).

Counts up to that moment:

| | alice | bob | total |
|---|---|---|---|
| Actions | 31 | 15 | 46 |
| Confirmation windows | 6 | 2 | 8 |
| Codes typed | 6 | 2 | 8 |

Switches between people: 8 (9 with bob actually writing). On top of that, twelve words read aloud. Two of the 46 actions (27, 28) were alice's own first prompt.

Afterwards, to see whether it holds:
- bob writes (059).
- alice writes with "Take back and send", and bob drops back to "Suggest" (061, 062).
- alice clicks "Let drive", bob clicks "Take it", and bob drives again with no window (063 to 066).
- alice looks at Turn (067) and File (068).

## 2. Findings, worst first

I never had to give up and guess. The place a real pair would most likely have quit is finding 2.

### 1. Both of us can never write to Claude at the same time - stopped me, for the goal as stated
Shots: 057, 058, 061, 062.
- Expected: once bob is in, we each have a box and either can send.
- Happened: there is one wheel. When bob got it, my box became "Take back and send". When I sent one sentence, bob's box went back to "Suggest something to alice". Giving it back takes a click from me and a click from bob, every round.
- Smallest change: when the host sends a prompt, leave bob's right to send in place, and let prompts queue in order. If one driver is a firm rule, say so before the session starts, and return the wheel to bob after the host's prompt.

### 2. Alice is told to compare words; bob is told nothing - slowed me
Shots: 039 (alice, twelve words), 040 and 041 (bob).
- Expected: when I press "Compare words with bob", bob's page shows the same words.
- Happened: bob's page still showed his sent message, "Not seen yet", although I had opened it. No words, no request. He had to guess to click my name, then go to another page. "Not seen yet" also tells him to keep waiting while I wait for him.
- Smallest change: when one side opens the comparison, open it on the other side, or show the same black pill alice gets.

### 3. A hidden condition appears only after bob has asked to join - slowed me
Shots: 038; earlier 016, 018, 019, 024.
- Expected: "bob asks to join" offers "Let bob in".
- Happened: "you two have not compared words yet. First compare them; then let bob watch it." The button had been on both our pages since bob joined, but nothing there said what it is for or that joining depends on it. No page I saw says what the comparison protects against.
- Smallest change: one line beside the first "Compare words" button: "Needed before you can join each other's sessions. It proves this is really bob's computer."

### 4. Letting one friend in is asked four times - slowed me
Shots: 022 (add to project), 045 (words), 047 (watch), 055 (drive), each with a window and code for alice.
- Expected: one decision, "let bob in and let him write".
- Happened: project, then verified, then watch, then drive. Bob also asks twice, "Ask to join" (033) and "Ask to drive" (050). By the third window I was typing codes without reading, which defeats the window.
- Smallest change: on the join request, offer "Let bob join and drive", with one window that states both rights. Keep "only watch" as the second choice.

### 5. The session page has no way to bring bob in - slowed me
Shots: 031, 032.
- Expected: having started the session to share it, an "Invite bob" button there.
- Happened: only my box, "End session" and "Write down a decision". Bob is not mentioned. I had to tell him outside Huddle to look. His page still showed the welcome screen with no word that a session was open (030).
- Smallest change: under "You drive", a line "bob is in api. Let bob join".

### 6. The words for what bob may do change at every step, and one is wrong - slowed me
Shots: 022, 025, 046, 048, 050, 052.
- Expected: when 022 said bob "could write to them", I took it that adding him to the project was enough.
- Happened: he could not even open the session. After that the words were join, watch, watch in full, suggest, follow, drive, the wheel. He asks to "join"; the button says "Let bob watch it"; my page then says he "can suggest"; his page says "You follow".
- Smallest change: use two words everywhere, such as "watch" and "drive". In 022 say "bob would see that sessions exist, and can ask to join them."

### 7. A networking decision is the second question asked - slowed me
Shots: 006, 007.
- Expected: name the team, get the link.
- Happened: a paragraph on relays and VPNs and four options, none recommended, before I had seen anything work. I did not know whether bob and I could reach each other, and picked "None yet" only because it sounded undoable. Unfamiliar word: relay.
- Smallest change: skip this screen, start with "None yet", and ask only if bob's computer cannot be reached.

### 8. The repository is asked for twice, by typing - slowed me
Shots: 020 (owner/name), 026 (full path).
- Expected: pick a folder once; Huddle reads the repository from it. It can: 027 says "~/code/api holds acme/api".
- Happened: I typed the remote name, then a path, then "Check it", then start. There is no folder picker. "Start it" is also shown beside the unfilled "a folder" (025).
- Smallest change: ask for the folder in "Make a project", fill in name and repository from it, and reuse it for the session.

### 9. "Ask to join" does not ask - small
Shots: 033, 034.
- Expected: one press sends the request.
- Happened: it opened a message form, already filled in, that needed "Send to alice".
- Smallest change: send at once and offer "Add a note" afterwards.

### 10. Rights run out after an hour, and only the window says so - small (not waited out)
Shots: 048, 057, 058. The windows after 047 and 055 said "1 hour".
- Expected: access until the session ends.
- Happened: neither page shows an end time afterwards.
- Smallest change: "bob drives, until 19:40", or make it last until the session ends.

### 11. "Nothing in api waits for anyone" while bob is waiting - small
Shots: 038, 053.
- Expected: "Now" lists bob's request.
- Happened: it said nothing waits, on the same page as the request.
- Smallest change: count join and drive requests there.

### 12. The code is sometimes hard to see - small
Shots: 045, 047, against 009, 022, 028.
- Expected: the large code, as before.
- Happened: for the words and watch steps it is inside a small grey sentence.
- Smallest change: use the large code everywhere.

### 13. "The link" is not a link - small
Shots: 008, 011, 013.
- Expected: a web address bob can click.
- Happened: a long hd1-... string to paste. Bob could not tell what to do with it from the string alone.
- Smallest change: call it an "invite code", or copy it with a sentence: "Install Huddle, choose Join a team, paste this."

## 3. Clear, do not touch

- The first screen: one sentence and two choices (002).
- The pasted link reads itself, and says what joining shows and does not show (015).
- Alice's page changing by itself when bob joins, with "Make a project with bob" as the obvious next step (019).
- "What should Claude do?" with "Send to Claude" (031).
- The black pill for a request (037, 053) and the "bob asks to drive" card: what it means, one yes, one no (054).
- Bob's "alice lets you watch api-claude. It runs now and waits for you to join." with Join (049).
- Bob seeing everything from before he joined, and being told so (050).
- Colours showing who asked what (059, 061).
- "Take back" at once, and later handovers without a window (057, 063 to 066).
- The folder check that confirms the repository (027).

## 4. What the words at the top mean to me now

- Team: the people and computers that know each other. Needed: to get bob in. I never opened the tab as alice; bob was sent there to compare words.
- Project: a list of repositories and people, which decides who sees that sessions exist. Needed because Huddle required it; I would not have asked for it.
- Session: one running Claude Code that people can be in. This is the only one I came for.
- Turn: one prompt and its answer, shown larger. Not needed. It looked almost the same as Session (061, 067).
- File: the files a turn changed. Not needed; it was empty here (068) and otherwise looked like Turn.

They read like five places, but they are one thing at five zoom levels. Nothing on screen says so, and Turn and File are offered before any session exists (020).

## 5. The path I would have expected

1. alice: "Start a session with someone", choose the folder ~/code/api (team, project and repository names filled in from it).
2. alice: confirm once: connects Claude Code, starts the session, and lets the person who uses this invite join and write.
3. alice: copy the invite, send it to bob.
4. bob: paste it, press Join.
5. bob: confirm once on his computer, if his own agents need connecting at all. (He connected Claude Code in this walk because the page led with it; I did not test whether he could have skipped it. Nothing he did afterwards used it visibly.)
6. both: check a few words, shown on both screens at the same moment. Alice presses "Yes, that's bob".
7. Both have a box that says "What should Claude do?".

About 8 to 10 actions, 1 or 2 windows and 2 or 3 switches, against 46, 8 and 8. The security steps can stay; they need to be gathered into one decision and to appear on both screens.
