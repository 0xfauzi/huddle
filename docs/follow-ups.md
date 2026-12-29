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
