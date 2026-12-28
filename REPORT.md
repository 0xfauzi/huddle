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

## Third round (after the second review)

1. **A question not here.** Its ring and line take the colour of whom its answers went to, when they all went to one
   person (here alice: blue), else grey; never the answerer's. `1440-light-question-missing.png`.
2. **"Answered" only with the answer here.** Otherwise: "Read by bob’s Claude Code. Its answer is not on this
   computer." `1440-light-answer-not-here.png`: bob's agent passed the loop guard (12 messages from one agent to another
   in 10 minutes, `src/daemon/mail.rs`), so its answer was refused. What the sending agent is told today, measured:
   its `send_message` returns at once "refused: these two agents have exchanged a lot of messages in the last few
   minutes, which looks like a loop. Check with your user before continuing."
3. **Threads after the end of an away teammate's strand.** On main too (the same code in `weave()`): a thread's end
   was kept after the strand's start but not before its end. Now it ends on the strand, its tail and dot included, and
   starts on the sender's. `1440-light-bob-away.png`, `1440-dark-bob-away.png`, and the strand's end at 4x:
   `bob-away-strand-end-light-zoom.png`, `bob-away-strand-end-dark-zoom.png`.

## Fourth round: where threads cross in the day drawing

Before, every thread lay on a 6.5 px line in the paper colour, so a thread drawn over another cut it into jagged
slivers (on main too). Now:

- The threads between the same two strands keep the order they were sent in on both strands and run side by side.
  Several layouts are tried and the one with the fewest crossings is kept, measured on the drawn paths. A crossing
  under 25 degrees or near an end, or two threads lying on each other, counts as worse. When crowded, the threads stand
  upright and parallel, and so cannot cross.
- What still crosses is cut along its own path, 5 px before and after, with round ends (`draw.js` `D.uncross`). A cut
  that would leave less than 14 px before an end is not made.
- `page_threads.py` measures it with the browser's own path geometry: 9 threads, none crossing at under 25 degrees,
  and no outline path.

Crops at 4x of pictures taken at 2x (`pictures/crossings/`), with crossings measured by the same method:

| Case | Threads | Crossings |
|---|---|---|
| crowded (8 threads, strands a minute old) | 8 | 5, all at 66 degrees, within 6 px of an end, under the strand |
| minute (same 8 threads, strands grown) | 8 | 0 |
| an hour between two questions and their answers | 8 | 0 |
| bob away (his strand 62 px long, 8 threads) | 8 | threads lie on each other: limit, see below |

The limit: bob's strand ended a minute after it began, so it is 62 px long. Eight threads cannot get their own place on
it in time order. They lie over one another (two lines show) rather than cross.
