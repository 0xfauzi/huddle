# Known and left for later

A fault stops a merge only when it loses someone's work, does something other than what was asked, weakens a safety rule,
or keeps someone out. Everything else is written here and does not hold anything up.

- At a width of 720, pressing Join leaves you on your day; open the session from there.
- Now and then a second press is needed when a button has moved in the quarter of a second before the first.
- A prompt that waits its turn cannot be taken back.
- A stopped `huddle listen` mailbox in a folder its owner then turned off (`huddle folder <path> off`) refuses every
  message, also the owner's own: Huddle leaves offline sessions of an off folder out of who is there, and a live one
  cannot start there. The rule stays; what is missing is a sentence that names the folder instead of "no session called".
- The page does not say everywhere that a teammate's Huddle is too old; a shared draft also says so when that person is
  only not connected.
- After the host's computer crashes, a guest still reads "live" for about six seconds.
- Receipts are not copied between two computers of one person.
- `huddle send` typed in an agent's shell goes out under the person's name.
- `tests/e2e/lines.py` runs only inside a lab.
- Asking for the wheel in a project you were just taken out of, or taking an offer that was withdrawn, answers as if it
  had gone through. Nothing moves.
- An agent that sends one other agent more than 12 messages in 10 minutes is refused by the loop guard (`LOOP_LIMIT`
  in `src/daemon/mail.rs`; the sender is told to check with its user). The question it was answering still reads
  "Answered" on the asker's page, because the answerer's computer reports it answered before the asker's refuses it.
- Pressing an answer within about a second of the request's appearing does nothing, and nothing says why.
- The morning after, a guest's page can show a session that ended with the computer as running; "Ask to join" there leads
  nowhere until the host goes live again.
- Sessions, projects and rights have their own random user now (`robot_team.py`); removing someone from the team, folders
  and answers to messages are not in it yet.
- Not tried by the safety script: a hand-written client of the connection between computers, a right to drive that runs
  out during a turn, and Codex.
- A suggestion kept for someone whose connection was lost is dropped, and the page says so, when the host sends it before
  they are back.
- After a guest's Huddle restarts, their page no longer shows a suggestion of theirs that still waits with the host.
- A guest whose computer sleeps for about eight seconds or more loses the wheel and asks for it again.
