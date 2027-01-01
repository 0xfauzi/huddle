# Known and left for later

A fault stops a merge only when it loses someone's work, does something other than what was asked, weakens a safety rule,
or keeps someone out. Everything else is written here and does not hold anything up.

- Now and then a second press is needed when a button has moved in the quarter of a second before the first.
- A stopped `huddle listen` mailbox in a folder its owner then turned off (`huddle folder <path> off`) refuses every
  message, also the owner's own: Huddle leaves offline sessions of an off folder out of who is there, and a live one
  cannot start there. The rule stays; what is missing is a sentence that names the folder instead of "no session called".
- The page does not say everywhere that a teammate's Huddle is too old; a shared draft also says so when that person is
  only not connected.
- After the host's computer crashes, a guest still reads "live" for about six seconds. The state comes every 5 s and the
  link is taken for dead after 8 s of silence; saying "not answering" within two or three seconds needs a faster probe
  on the link that both Huddles understand, which is a new frame, not a change to the page.
- Receipts are not copied between two computers of one person.
- `huddle send` typed in an agent's shell goes out under the person's name.
- `tests/e2e/lines.py` runs only inside a lab.
- Loading a page again drops lines that are said once ("A message from carol is held for you."); the message itself stays
  in the held list.
- Sessions, projects and rights have their own random user now (`robot_team.py`); removing someone from the team, folders
  and answers to messages are not in it yet.
- Not tried by the safety script: a hand-written client of the connection between computers, a right to drive that runs
  out during a turn, and Codex.
- After the first full release: replaying a finished session, and viewing the page from another device (which needs a
  design for who may see what before anything is built).
- Notification choices per project (issue 23): the writer of a message reads "it waits on their page" when any one of
  the person's projects is muted or quiet now, not only the project the message belongs to. It says less, never more,
  but it is less exact than it could be.
- A finished turn of a session in no project never reaches the screen: there is no project to choose it in.
- Quiet hours are typed as 24-hour times (22:00); "10pm" is refused with a line that says how to write it.
- The theme's own check (`theme/check.js` beside the prototypes) was not at hand in this container, so the project
  panel's new part was checked by eye at 200% only.
- Work asked for: taking someone out of a project does not bump the tasks' sequence; the page reads again when the
  project's people change and every 30 s.
- What happened today: a teammate's lines have no branch, as their computer does not send it; the strands of the day
  are not narrowed with the lines.
- Work asked for: Taken and Blocked draw the same line; the words say which. A drawing for blocked needs a mark
  THEME.md does not have yet.
- A page reloaded three times within about half a second once said "This page closed" (GitHub, one run; not seen in 84
  tries here). Opening Huddle again brings it back and nothing is lost.
- What happened today, scrolled up: "N new lines since you scrolled up" once said 24 where 3 were new (one run on a
  busy computer; the next run was right). The lines themselves were right.
- An invitation opened on a computer whose Huddle is newer than the maker's says the maker's computer did not answer,
  not that its Huddle is too old to make one.
- A folder without a git remote cannot be invited into; the start refuses it in words rather than offering to add one.
- Writing together: a host restart ends the session as before, so both_write.py checks a guest's restart and lost link,
  not the host's; and the forged checks use the page's API and a stale signature, not a frame replayed on the wire
  (the unit tests in src/daemon/joined.rs cover a replayed frame).
- Writing together: the other e2e parts stand each Huddle in for one without live-write-v1 (page_story.Part, write=False),
  so they keep testing the wheel an older guest gets; only both_write.py runs the new default.
- A handover being written: once on GitHub's slow machine, twelve redraws moved the page by 450 px while it was open
  (tests/e2e/tasks.py, "a redraw with the handover open"); not seen on a faster one. What was written stays.
- The day: a row where a question and a held message both wait is as high as the two in the right column (286 px at 1440
  wide), so its left side stands empty under three lines. Nothing pads it; one of the two would have to stand elsewhere.
- The day: a project with nothing yet says so in a sentence with a button; it is not drawn as a strand yet to start, as
  New session is on a day with sessions.
- Rules that wait for you: a verifier from before this change reports the new `asked_here` record rows as unknown
  and so says the record does not check out; it does not pass a record it cannot read.
- Rules that wait for you: Claude Code's terminal prompt for an "ask" was measured headless (its permission request
  comes); the interactive prompt in a terminal was not watched by a person here.
- Rules that wait for you: in bypassPermissions and dontAsk Claude Code was measured to ask too, but its documents do
  not say so, so Huddle refuses those calls there; once the documents say it, they could be asked instead.
- pair.md F9, F11 and F14 are in the live session's view and its windows, which another part of this work changes;
  they are left to it.
- The thin line from the host's strand to the invitation's ring is drawn once where the strand stands; while the
  session scrolls under the sticky strand it is not drawn again.
- A person invited to write into a session that a project's rule covers writes from the moment they are in only once
  Claude Code's first hook was heard; before that the host presses "Let write" (no window).
- The project day's Start a session opens the start screen only when Huddle knows a folder that holds the project's
  repository; with none known it opens the day's own row, which also starts other agents.
- The start screen starts Claude Code only; Codex and others start from the project day's New session row.
- The page harness's stub daemon (tests/web/stub.js) has no invitation routes, so the harness walks the new first
  screen only as far as Start a team without a session; the invitation's screens are walked by page_invited.py.
- docs/two-person-test.md still walks the longer way in (a team link, twelve words first, the wheel). It works, but the
  start of docs/get-started.md is the way to try first.
- Panels: with a passkey in place of Huddle's window, raising a person's band by more than one stop, or letting them go
  on with more than one right, asks once per right: each answer is a proof of one grant, which other computers check.
- Panels: the project panel is 127 words of 185 (bob picked: 139 of 207), not yet half; about 45 are the notices' part.
- Panels: the day's notice that nobody may approve hides while the project's panel is open (said there, once); with
  the panel closed it stands at the top as before.
- Panels: the rules choose among four waits (30 s, 2, 5, 9 min) as before; a wait set from the terminal to another
  value shows no choice pressed.
- Two choices can hold more than four answers and still open a list: Of what in the summing up (projects and people),
  and the relay in Network (Choose a relay, no relay).
- The feed's rows carry no action of their own today, only links to a session or a turn, so no icons appear at their end on
  hover; when a row gets one (answer, write to its person), it goes there, quiet until hover or focus.
- tasks.py, "the line at the top names the task": once in six runs, under load, the header's line was hidden when read;
  the same check passes alone. Its wait of 1.6 s after scrolling to the top may be short on a busy machine.
- Team draws an invitation nobody has used as a line with nobody on it only while the page that made it stays open: Huddle
  does not list a team's open invitations to the page. After a reload the line is gone, though the words still work.
- start.js still draws "and one more" as an underlined word on the start screen's header row; the page header has the kit's
  count instead. The start screen belongs to the way in.
- kit.js: when a container is drawn again with replaceChildren, a kit control that is a direct child of it vanishes (K.stay
  moves the old control into the new drawing, then the old children are removed, the moved one with them). Keeping it in
  kit.js moved Allow on the session screen by 8 px (web.py), so the waits pill puts its controls in a span instead.
- Four words are looked for on the local network by multicast (mDNS). With about ten Huddles started at once on one
  machine (page_start.py, all parts together) a search sometimes finds nobody in its 30 s; alone it works each time. Not
  yet measured on a real network with many Huddles. An invitation carries its own address and does not depend on this.
- Who was handed a session's answers is known only to its host's page and to that person's: another guest reads "Only
  alice can answer" also when carol may. The host's info would have to carry it to every guest.
- In a window 640 px high a request for the host's answer covers the rows of who is in the session, and a second thing
  that waits stands under the edge. The request comes first there; the rest is reached by scrolling the side.
- One who left a live session and is asked in again has two buttons for one thing, Join again and Look. Look also answers
  who asked; one of the two could go, once Join again answers too.
- As a guest joins again, the first line of the side stands over "Sees" under their name for about 0.2 s, until the
  strands' row has its new height.
- A live session's strands stand 56 px apart and those of an ended one 47 px: they move once when it ends.
- A teammate's session is drawn twice: on its own page (`P9.outside`) and, for one of many files opened from the day, by
  its folders (`HUD.screens.theirs`), whose times are those of the turn, not of the file. The second has its own place in
  the way back and in the checks of large projects, so making them one is a piece of work of its own.
- The look: the messages (write.js) keep a few underlined actions.
- Writing together at 720 and below, the line under a person's band shows only on hover, focus and while it waits for
  Huddle's window: the strands stand closer there.
- tests/web/run.js (the page on a stub, not in CI) has fallen behind the page: "Give it to", "Give ben more" and "Try now"
  are no longer where it presses, and it calls "text over text" for a person's line on the project's day that a picture
  shows clean. The same in 0.1.8.
- The page is looked at in WebKit by hand only; CI runs Chromium.
- At a window 720 px wide, in a session with two people, "Ask to drive" under "You follow" stands almost on the next
  person's name (2 px of air).
- A person who joins a team of more than two by its link sees their strand in the second colour until the team answers, then
  in their own: the link does not say how many joined before them.
- Four words with nothing after them pasted on the first screen are read as an invitation only when written with dashes,
  as Huddle shows them; typed with spaces they go into the field of Open an invitation.
- Starting a team asks how its computers reach each other with nothing chosen. Choosing "None yet" for the person would save
  a press, but two people in different places would then have a team that does not connect; left as the owner's choice.
- At 720 px the team on the way in by a link stands below the form and is cut at the window's end.
- What a teammate may do is chosen in three ways: a band per project in their panel on Team, three "Allow for 1 hour"
  buttons in their panel on a project's day (page.js `access`), and a sentence with choices on Who may do what.
- The headline of This computer stands about 15 px higher than those of Team and Who may do what.
- "Huddle is back." lies over the first line of the page for the moments it is shown.
- A live session that ends says "You ended it" first and Go live again about half a second later, once Huddle has answered
  what can be done with it.
