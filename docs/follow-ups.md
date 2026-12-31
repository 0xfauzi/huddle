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
- The morning after, a guest's page can show a session that ended with the computer as running; "Ask to join" there leads
  nowhere until the host goes live again. No end was ever heard for it, and a teammate's session counts as ended only
  while their computer is not reached (`history.rs`, `end`); once it is back, the session reads as running. The likely
  fix is to end one that the computer's presence no longer lists, once a presence has come from it; whether a presence
  lists every running session needs checking first.
- Sessions, projects and rights have their own random user now (`robot_team.py`); removing someone from the team, folders
  and answers to messages are not in it yet.
- Not tried by the safety script: a hand-written client of the connection between computers, a right to drive that runs
  out during a turn, and Codex.
- After a guest's Huddle restarts, their page no longer shows a suggestion of theirs that still waits with the host. The
  guest's own rows live only in memory; the fix is for the host to send a guest's waiting suggestions back when they join
  (a new field in the join's view), or for the guest to keep its own on disk.
- A guest whose computer sleeps for about eight seconds or more loses the wheel and asks for it again.
- After the first full release: replaying a finished session, and viewing the page from another device (which needs a
  design for who may see what before anything is built).
- Notification choices per project (issue 23): the writer of a message reads "it waits on their page" when any one of
  the person's projects is muted or quiet now, not only the project the message belongs to. It says less, never more,
  but it is less exact than it could be.
- A finished turn of a session in no project never reaches the screen: there is no project to choose it in.
- Quiet hours are typed as 24-hour times (22:00); "10pm" is refused with a line that says how to write it.
- The theme's own check (`theme/check.js` beside the prototypes) was not at hand in this container, so the project
  panel's new part was checked by eye at 200% only.
- Work asked for: a task asked while the other computer is away, whose Huddle then turns out to be too old for tasks,
  never arrives, and the asker is not told; an ask made while both are linked is refused with a sentence.
- Work asked for: taking someone out of a project does not bump the tasks' sequence; the page reads again when the
  project's people change and every 30 s.
- Work asked for: a press on the computer's own notification of a task opens the project day in view, not always the
  task's project; the header's line opens the right one.
- Work asked for: what became of a task is read on one computer at a time; a person with two sees it as new on each.
- What happened today: a teammate's lines have no branch, as their computer does not send it; the strands of the day
  are not narrowed with the lines.
- Work asked for: Taken and Blocked draw the same line; the words say which. A drawing for blocked needs a mark
  THEME.md does not have yet.
- Work asked for: the drawings at 720 px wide stand to the right of the words, as New session's do.
- A page reloaded three times within about half a second once said "This page closed" (GitHub, one run; not seen in 84
  tries here). Opening Huddle again brings it back and nothing is lost.
- A point being written goes out of sight when the next turn starts and the page shows the newest turn. Its words are
  kept: they show again on the turn it was started on. The page should say so, or stay on that turn while someone
  writes.
- What happened today, scrolled up: "N new lines since you scrolled up" once said 24 where 3 were new (one run on a
  busy computer; the next run was right). The lines themselves were right.
- A session with a long unsent draft above a long command that waits: at 1440 by 900 the bottom 20 px of "Do not
  allow" stand below the window until the page is scrolled (robot.py --seed 1010, act 107).
- An invitation opened on a computer whose Huddle is newer than the maker's says the maker's computer did not answer,
  not that its Huddle is too old to make one.
- An invitation's rights last at most the person's grant setting (8 hours by default) from opening: a longer session
  outlives them, and the page has no way yet to give them again but a new invitation.
- A folder without a git remote cannot be invited into; the start refuses it in words rather than offering to add one.
- Writing together: while a writer's turn runs, the band's last stretch still crosses back to the host's row at the
  strands' ends (the ends' rows are laid out around the host); it should stay on the band of whoever asked the turn.
- Writing together: a host restart ends the session as before, so both_write.py checks a guest's restart and lost link,
  not the host's; and the forged checks use the page's API and a stale signature, not a frame replayed on the wire
  (the unit tests in src/daemon/joined.rs cover a replayed frame).
- Writing together: the other e2e parts stand each Huddle in for one without live-write-v1 (page_story.Part, write=False),
  so they keep testing the wheel an older guest gets; only both_write.py runs the new default.
- A handover being written: once on GitHub's slow machine, twelve redraws moved the page by 450 px while it was open
  (tests/e2e/tasks.py, "a redraw with the handover open"); not seen on a faster one. What was written stays.
- Rules that wait for you: a verifier from before this change reports the new `asked_here` record rows as unknown
  and so says the record does not check out; it does not pass a record it cannot read.
- Rules that wait for you: Claude Code's terminal prompt for an "ask" was measured headless (its permission request
  comes); the interactive prompt in a terminal was not watched by a person here.
- Rules that wait for you: in bypassPermissions and dontAsk Claude Code was measured to ask too, but its documents do
  not say so, so Huddle refuses those calls there; once the documents say it, they could be asked instead.
- A teammate's Today list: two sessions with the same agent and the same minute read alike; the project page tells
  them apart with a short tag, and the list could use the same tag.
- pair.md F9, F11 and F14 are in the live session's view and its windows, which another part of this work changes;
  they are left to it.
- The thin line from the host's strand to the invitation's ring is drawn once where the strand stands; while the
  session scrolls under the sticky strand it is not drawn again.
- Before reading an invitation a person's own strand is blue (they are "you"); once read, the host takes blue and the
  person invited the next colour, as the drawing shows. The same person changes colour between two screens.
- A person invited to write into a session that a project's rule covers writes from the moment they are in only once
  Claude Code's first hook was heard; before that the host presses "Let write" (no window).
- The project day's Start a session opens the start screen only when Huddle knows a folder that holds the project's
  repository; with none known it opens the day's own row, which also starts other agents.
- The start screen starts Claude Code only; Codex and others start from the project day's New session row.
- The page harness's stub daemon (tests/web/stub.js) has no invitation routes, so the harness walks the new first
  screen only as far as Start a team without a session; the invitation's screens are walked by page_invited.py.
- docs/two-person-test.md still walks the longer way in (a team link, twelve words first, the wheel). It works, but the
  start of docs/get-started.md is the way to try first.
- Panels: raising a person's band by more than one stop asks one window per right; one window naming several rights
  would need the daemon to take several rights in one grant.
- Panels: the project panel is 127 words of 185 (bob picked: 139 of 207), not yet half; about 45 are the notices' part.
- Panels: the day's notice that nobody may approve hides while the project's panel is open (said there, once); with
  the panel closed it stands at the top as before.
- Panels: the rules choose among four waits (30 s, 2, 5, 9 min) as before; a wait set from the terminal to another
  value shows no choice pressed.
- The way in and This computer in the kit's look: the relay's own pages (relay.html, relay-confirm.js,
  relay-register.js) are served without the page's kit and keep their two plain buttons; they already have no
  underlined action, and what they say about rights is left as it is.
- Two choices can hold more than four answers and still open a list: Of what in the summing up (projects and people),
  and the relay in Network (Choose a relay, no relay).
- The agents not found on This computer stay underlined names: each opens how to connect that agent.
- The feed's rows carry no action of their own today, only links to a session or a turn, so no icons appear at their end on
  hover; when a row gets one (answer, write to its person), it goes there, quiet until hover or focus.
- tasks.py, "the line at the top names the task": once in six runs, under load, the header's line was hidden when read;
  the same check passes alone. Its wait of 1.6 s after scrolling to the top may be short on a busy machine.
- start.js still draws "and one more" as an underlined word on the start screen's header row; the page header has the kit's
  count instead. The start screen belongs to the way in.
- The person and invite panels in team.js (Make a new link, Give bob more, Take back, Drop, the right's lists) keep their
  underlined words: they are redrawn by the part that does the panels.
- kit.js: when a container is drawn again with replaceChildren, a kit control that is a direct child of it vanishes (K.stay
  moves the old control into the new drawing, then the old children are removed, the moved one with them). Keeping it in
  kit.js moved Allow on the session screen by 8 px (web.py), so the waits pill puts its controls in a span instead.
- This computer has 246 words shown (399 with Network and storage open), from 268 (432) before the kit's look: short
  of half. What is left is mostly what each setting means for teammates and the agent's next step, which the CLI says
  in the same words; cutting it further needs the owner's word on what may go unsaid.
- Four words are looked for on the local network by multicast (mDNS). With about ten Huddles started at once on one
  machine (page_start.py, all parts together) a search sometimes finds nobody in its 30 s; alone it works each time. Not
  yet measured on a real network with many Huddles. An invitation carries its own address and does not depend on this.
- The look of the session's right side: "Copy its address" (reach.js) in the header, "Say why" under a request
  (approve.js) and "Add a word for" (fine.js) are still underlined actions; they belong to the header and to what waits.
- The look: the Team page's boxes (boxes.js: Rename, Put away, Retire) and the messages (write.js) keep underlined actions.
- At 720 the header's Find (parts.js) stands right of the zoom tabs, so session_last.py's "tabs keep their place at the
  right edge" reads 69 px; it reads the same with the page files from before this look.
- Writing together at 720 and below, the line under a person's band shows only on hover, focus and while it waits for
  Huddle's window: the strands stand closer there.
- tests/web/run.js (the page on a stub, not in CI) has fallen behind the page: "Give it to", "Give ben more" and "Try now"
  are no longer where it presses, and it calls "text over text" for a person's line on the project's day that a picture
  shows clean. The same in 0.1.8.
- Opening a session draws in two steps, and a project stands without its words for about half a second (seen in the
  owner's recording of 30 December). "Ask to look" still pushes the drawing down.
- The page is looked at in WebKit by hand only; CI runs Chromium.
- Just after midnight, a session that is open but quiet at that moment leaves the project's and Team's day until it does
  something again: the page asks for what has news since midnight, says "No session is open" and lists the session under
  Earlier. The day should begin with every session that is still open. Decide first how long a quiet session that never
  said it ended counts as open (page_ask.py and page_mailboxes.py fail when they run across midnight UTC because of it).
- restart.py: with commands asking for Huddle while it restarts, the page is sometimes not back within 15 s (measured
  here: 4 of 18 restarts with 0.1.9's guide, 7 of 18 with 0.1.8).
