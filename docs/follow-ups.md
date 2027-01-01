# Known and left for later

A fault stops a merge only when it loses someone's work, does something other than what was asked, weakens a safety rule,
or keeps someone out. Everything else is written here and does not hold anything up.

- Now and then a second press is needed when a button has moved in the quarter of a second before the first: a guard,
  so that nothing is answered by mistake. The button says so ("This just moved here. Press again."). What moves them is
  a request or a line coming in above; to keep those from moving anything, the box would need room held for them always.
- `huddle send` typed in an agent's shell goes out under the person's name.
- After the first full release: replaying a finished session, and viewing the page from another device (which needs a
  design for who may see what before anything is built).
- Writing together: the e2e checks of forged acts (both_write.py) use the page's API and a stale signature, not a frame
  replayed on the wire (the unit tests in src/daemon/joined.rs cover a replayed frame).
- Writing together: the other e2e parts stand each Huddle in for one without live-write-v1 (page_story.Part, write=False),
  so they keep testing the wheel an older guest gets; only both_write.py runs the new default.
- The day: a row where a question and a held message both wait is as high as the two in the right column (286 px at 1440
  wide), so its left side stands empty under three lines. Nothing pads it; one of the two would have to stand elsewhere.
  Left so: both are decisions of the reader, and the right column is the one place for what there is to do.
- Rules that wait for you: a verifier from before this change reports the new `asked_here` record rows as unknown
  and so says the record does not check out; it does not pass a record it cannot read.
- Rules that wait for you: Claude Code's terminal prompt for an "ask" was measured headless (its permission request
  comes); the interactive prompt in a terminal was not watched by a person here.
- Rules that wait for you: in bypassPermissions and dontAsk Claude Code was measured to ask too, but its documents do
  not say so, so Huddle refuses those calls there; once the documents say it, they could be asked instead.
- pair.md F9, F11 and F14 are in the live session's view and its windows, which another part of this work changes;
  they are left to it.
- The project day's Start a session opens the start screen only when Huddle knows a folder that holds the project's
  repository; with none known it opens the day's own row, which also starts other agents.
  Left so: the row becomes that one where it stands, and asks for the folder there.
- Panels: with a passkey in place of Huddle's window, letting a person drive who may not watch yet, or go on with several
  rights, asks once per right: each answer is a proof of one grant, which other computers check whole.
- In a window 640 px high a second thing that waits stands under the edge while a request is open. The request comes first
  there; the rest is reached by scrolling the side. At 720 px wide the dock cuts the buttons of a suggestion that waits under
  a request of five lines, until one scrolls.
- On a phone's width, where one drives (an older Huddle), a guest who has just come reads "started it" beside the host's
  name on two lines, 2 px over the next name: Follow takes the room beside it.
- Starting a team asks how its computers reach each other with nothing chosen. Choosing "None yet" for the person would save
  a press, but two people in different places would then have a team that does not connect; left as the owner's choice.
- Codex is not tried by the safety script.
- Huddle starts Claude Code only, on the start screen and from a project's day (choosing Codex there says to run it in a
  terminal): it joins a Codex session that runs already, and has no way to start one that a person can then type in. The
  start screen says so where a computer has Codex and no Claude Code.
- On the local network the library Huddle finds computers with lets about two of them answer each question, so on a network
  with many it takes tens of seconds to hear one of them. Four words are not held up by it any more (`net::Lan`). A team
  link still is, when its maker is off and another computer of the team, whose address the link does not carry, is to let
  one in. Letting all of a large team answer each question would fill a Wi-Fi with multicast.
- In a window 640 px high: with four people the box that asks lies over the last name; the page of a session that ended,
  Start a session and the words to compare need a scroll to their last line.
- Escape does not go back from Start a session, and a long folder's path is cut in its field there.
- While Claude Code is closing, a guest's page still looks live for that moment.
- The headline of Who may do what goes from one line to two as rights are given, and what is under it moves with it.
- On macOS a notification cannot be taken back once it is shown: it goes through `osascript`, which has no way to. An ask
  that was answered stays in Notification Center until it is cleared there. Taking it back needs Huddle to be an app with
  its own notifications.
- A session that ended overnight can read "Ended 17:18." on a guest's page with the time at which their Huddle learnt of it
  this morning, when the host's computer went off without a word. Mostly it says "yesterday at".
- Some things still have two names since the page was reworded: "computer" and "machine", "Answer" and "Reply", "Check
  again" and "Re-check", "Write to" and "Message".
