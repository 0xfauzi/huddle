# Several questions at once in one conversation (issue 31): second pictures

Work: `claude/new-threads`. Pictures at deviceScaleFactor 2 from the running page: two real daemons (alice on mbp, bob
on xps), alice's side, the panel of bob's api-claude open beside the project day. Idea A (fold where it was mixed)
as chosen before; the first report's reasons stand.

## What changed after the review

1. **The line.** One SVG path per thread, from `draw.js` (`D.branch`, built on `D.limb`, the bend the page's lists
   already use), in the asker's colour at a message thread's weight (`.tm-msg`, 2 px, round caps, solid). It starts at
   the centre of the question's dot and ends at the centre of each answer's dot; the dots are real elements now, so
   it is measured, not guessed, and drawn again when the thread changes size. `tests/e2e/page_threads.py` checks it:
   one path per thread, its starts and ends on dot centres, and nothing of it outside the dots' box. The question's
   words are indented to its name, so the stem never runs through them. A question this computer does not have is
   a hollow ring in the asker's colour, and the line starts at it.
2. **Words.** "Show both answers" for two; "Show all 30 answers" above that.
3. **A long thread open.** It has "Show the last answer only" under its answers too. Pressed there, the thread closes
   and the page scrolls so its last answer ends where the button was (measured: 26 px off at the very end of the
   panel, where there is nothing more to scroll).
4. **Answering.** Over the field: "It answers “Which branch has the retry fix?” and goes to bob’s Claude Code." with
   "Write a new message instead"; the button is "Send the answer"; under it: "Sent as you, not as one of your agents.
   bob’s Claude Code gets it as the answer to its message." The lines about writing to bob as a person are gone while
   answering. The plain field, not answering, is as before.

## Pictures

- `1440-light-closed.png`, `1440-light-open.png`, `1440-dark-open.png`, `720-light-closed.png`
- `1440-light-answering.png`: a thread being answered, with its draft.
- `1440-light-bob-away.png`: bob's Huddle stopped; the conversation is all there.
- `1440-light-question-missing.png`: the question was deleted from this computer.
- `1440-light-thirty-open.png`, `1440-light-thirty-closed-in-place.png`: thirty answers, then closed from under them.

## Found

- An agent sending answers fast is cut off after 8 (the send limit); the question then reads "Answered" though the
  answer never arrived (`And is the release still on for Thursday?` in the pictures). The thirty were put in the
  store directly for these pictures.
