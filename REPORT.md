# Several questions at once in one conversation (issue 31): first pictures

Branch with the work: `claude/new-threads` (not pushed yet). Pictures from the running page, two real daemons
(alice on mbp, bob on xps), alice's side, the message panel of bob's api-claude open beside the project day.

## Two ideas

**A. Fold where it was mixed (chosen).** The panel stays one list in time order. A question and its answers become
one entry only when something else came between them. The entry stands where its newest message would stand, so what
is new is still at the bottom, next to the box to write in. Closed: the question, a coloured thread from it to the
last answer, "Show all 3 answers", and the last answer with its own line of where it got to (given, seen, refused).
Open: every answer hangs from the same thread, in place. The button stays where it was pressed.

**B. Quote instead of fold.** The list stays exactly in time order and nothing folds; every answer carries one grey
line of what it answers, and pressing it brings that question into view. It changes the least, but with three
questions open at once the reader still puts the conversation together in their head, and a thread of thirty is
thirty separate rows with thirty quotes.

A is chosen because it answers the problem (keep each question with its answers) without changing what a plain back
and forth looks like: a thread nobody mixed up stays message after message, exactly as before (the first pair in the
pictures). Marks are the page's own: the sender's dot, a thread in the asker's colour (a coloured thread means a
message), underlined words for actions, no boxes or cards.

## Pictures

- `pictures/1440-light-closed.png`: three questions asked at once; the first was answered before the next came, so it
  stays flat; the other two fold.
- `pictures/1440-light-one-open.png`: one thread open.
- `pictures/1440-dark.png`, `pictures/720-light.png`.
- `pictures/1440-light-thirty-open.png`: a thread of thirty, open. Answers whose question never reached this computer
  say so ("It answers a message this computer does not have.").

## Still to do on the branch

Answering a thread from the panel (with a draft kept per thread), the day's message line opening its thread in
place, conversations of earlier days and of a teammate who is away, cleared and expired messages going from every
place at once, the one-time lines lost on reload, the stopped `huddle listen` mailbox, and the end-to-end script.
