# The look, and the kit that keeps it

Agreed with the owner on 29 December 2026: "This violates our design quite heavily which uses icons and motion quite
heavily", then "Yes build it, just ensure it's very well executed with ridiculous polish", and "we don't do gradients do we?"

## The rules
1. **What can be done is an icon.** One that everybody knows (close, find, add, send, settings) stands alone and says its
   name on hover and focus. One that is unusual, or that cannot be undone, carries a word. Never an underlined word for an
   action. An underlined word is a link to a place: a session, a file, a person.
2. **A choice stands open.** On or off is a switch. How far a person may go is a band. One of two to four is `one`, all in
   view. Which people are their names in their colours. A list that has to be opened only where there are many (folders,
   branches, the people of a big team).
3. **Few words.** One line for a control at most. A sentence never explains what the control beside it shows. What a right
   means in full is said where it is confirmed: Huddle's window. What the person must know before a step that cannot be
   undone stays, in one sentence.
4. **Flat.** No gradient, no fade from one colour to another, no shadow on anything but the page's own floating card. A test
   holds it (`nothing_on_the_page_is_a_gradient`).
5. **Things move as they do in life, once.** An icon makes its movement on hover, focus and press. A band, a switch and a mark
   go from where they are to where they are going, also when the page draws itself again meanwhile. What waits for Huddle's
   window breathes. What is on its way has a dot going along its line. Nothing else moves by itself. With reduced motion,
   nothing moves.
   What a press moves goes from its old place to its new one (`K.glide`, round every draw): no screen moves things by itself.
   A press is never without an answer: where Huddle takes longer than a tenth of a second, a dot runs along the foot of what
   was pressed until it has answered (`K.sent`, round every request). So a screen reads what it needs at once, not one after
   another, and never shows a step it leaves again a moment later.
6. **Nothing claims what is not so.** A right that is raised, or a rule that is loosened, moves only when the window was
   answered: until then `wait` shows what was asked. Taking back is at once.
7. **Colour is a person.** Everything else is ink, grey and paper.

8. **Nothing done in one part moves another.** A session has three: the drawing, the side beside it (who is in it, what
   waits, what can be done), and the box to write in, under both. Each has its own room and its own scroll. What opens in the
   side scrolls in the side; a long draft takes its lines from the foot. The side can be hidden, with one button left of the
   tabs; what cannot wait is then said over the box. (30 December 2026: "the page jumps around a lot especially when I'm
   doing stuff on the right pane". Typing had moved the drawing by 132 px, a form by 252.)
9. **There is always a way back, in one place.** The first thing in the header, named on hover: to the screen before this one,
   as the browser's Back; one up where there is none. The tabs never move.
10. The strands, type, margins and marks stay as they were agreed (soft strands, clean crossings, one filled button, 28 px).

## The frame
One frame for every screen from 900 px up, so that going from one to the next, or opening something, moves nothing else.
- **The header is one row, always as high.** From the left: back, the name, what belongs to it (as icons), then what waits,
  the side's own button, the five tabs, Find. Each stands at the same place on every screen, whether something waits or not.
  Where the row is full, the name's own words give way; it never takes a second row.
- **The right column is 360 px**, 28 from the window's edge; what is left of it ends 34 before it. On Team it holds the
  people, on a project what each session waits for, in a session who is in it and what can be done.
- **What opens, opens over the right column**, as wide as it, and covers it: a person, Invite, Write, a project's settings.
  The left does not move, narrow or scroll. Escape and its cross close it, and the keyboard goes back to what opened it.
- **Find opens over the page**, and pushes nothing.
- **What waits stands under the headline**, side by side, at most three and then how many more: never beside an empty half.
- **Room**: 8 px between a control and its own line, 20 between two controls of a group, 44 between groups. Nothing stands
  alone in the middle of nothing: a screen with little on it says what there is and offers the next step, near the top left.
- Below 900 px it is one column, and what opens stands over it whole.

## Motion
Motion here says where a thing came from, where it went, and that a press was heard. It is part of the design of each
screen, not added at the end.
- **What it is stays itself.** A session is one strand on the project's day and the band across its own page: going from one
  to the other, the strand becomes the band, and back. The same for whatever is on both sides of a press: a suggestion that
  is sent goes from the box to its place on the line, a person who joins comes in on their own strand, a wait that is
  answered closes into the line it stood on. A thing never vanishes in one place and turns up in another.
- **What opens, closes the way it came.** The panel comes in from the right and goes out to the right (`K.glide` does both);
  what hangs under the header comes down from it and goes up into it (`K.come`, `K.leave`). What is taken off the page is
  gone at once for the program and the keyboard: only its picture goes.
- **Three lengths, one curve.** 120 ms for the answer to a press or a hover, 200 for what comes or goes in its place, 280 to
  420 for what travels, more the further it goes. In: `cubic-bezier(.2,.75,.2,1)`. Out: `cubic-bezier(.4,0,.8,.4)`, shorter
  than in. Nothing takes longer, but for a drawing that draws itself the first time.
- **Never two things in one place.** What goes uncovers what stands under it; words are never faded through other words. No
  empty page between two pages.
- **Drawn again is not moved again.** Huddle draws a screen anew whenever something arrives. A movement on its way goes on from
  where it was; nothing that stands still starts over.
- **What waits lives.** Where something is under way for longer than a moment, the drawing shows it going on: the dot on
  its line, the strand growing at now, the step that is being done. No spinner, no still sentence that ends in dots.
- **Say which wait it is.** There are five, each drawn by `K.wait` as what is true, in the colours of who is in it. Huddle is at
  work: a piece runs along the line, or the line fills where the steps can be counted. A person was asked: what one asked goes
  over once and lies in their ring, which breathes; if it drops by itself, the ring runs out with the time. A person asks you:
  their strand stops at a bar, as on the day. An agent is at work: its turns run out from now. A computer is away: the strand
  is broken off and **nothing moves**, because nothing happens until it is back.
- **A wait never claims more than is known.** Nothing fills by a guessed time, nothing is shown as sent again when it was sent
  once. How long it has been is said from one minute on. After a minute the movement slows to a third: what waits for an hour
  must not pull at the eye.
- **A wait has a beginning and an end.** It takes its place at once at the press, with its full height, so that nothing moves
  when words come. What is there within 300 ms shows no wait at all. It ends into its answer: the ring closes, the line reaches
  its end, what was waited for stands in that place. And it says what one can do meanwhile: take it back, ask another, go on.
- **What is read is drawn as it will stand.** A screen that is being read shows its own lines and places, not an empty page.
- **Look at it frame by frame**: `film()` in `tests/e2e/look.js` puts every frame after a press on one sheet, with its time. The
  first frame after a press must already differ.

## The kit (`src/web/kit.js`, `HUD.kit`)
A screen makes no icon, switch, band, tooltip or segmented choice of its own. Every one takes a `key`, unique on the page and
the same at each drawing: by it the control stays in place when the screen is drawn again. Handlers use `e.currentTarget`.

| Call | For |
|---|---|
| `K.icon(name,{size})` | a picture beside words, not pressed. Names: `K.names` |
| `K.ib(icon,name,f,{key,keys,more,on,off,cls:'q'})` | an icon alone, 40 px; `q` is quiet (grey) |
| `K.act(icon,word,f,{key,label,more,off})` | an icon with its word |
| `K.dock([icon,word,f,{key}],...)` | two to five actions in a row, the word under each |
| `K.btn(icon,word,f,{key,open})` | the filled button (one on a screen), or the open one |
| `K.go(name,f,{key,ready,keys})` | the round button that sends |
| `K.band({key,who,label,stops:[[value,icon,says]],at,wait,set,empty,none,fixed})` | how far; `empty` when nothing at all is a choice |
| `K.sw({key,icon,word,sub,on,set,off,busy})` | on or off |
| `K.one({key,label,opts:[[value,word,icon]],at,set})` | one of a few |
| `K.who({key,label,people,on:Set,wait:Set,set,say,fixed})` | which people |
| `K.span({key,label,from,to,set})` | from when to when, on a bar from noon to noon |
| `K.come(e)`, `K.leave(e,how,ms)` | what opens under the header; the picture of what closes (`side`, `drop`, `fade`), before it is removed |
| `K.wait({key,kind,from,to,say,since,until,of:[n,all]})` | a wait: `work`, `person`, `you`, `agent`, `away`; what can be done meanwhile stands under it |
| `K.fold(key,open,...nodes)` | what comes and goes with a choice, sliding open |

A row of words and icons is a kit line: class `kl9` on the row (or on the list whose items hold one control each). An
icon in it makes the row no higher, and its drawing stands on the x-height centre of the words beside it, within 1 px;
an icon with its word keeps its 40 px target but lays out as one line; the last icon's drawing, not its box, ends the
line on the column's edge. Measured at 1440 and 1280x640 by `page_rights.py lines`.

An icon that is missing is added to `kit.js`: 24 by 24, the one round stroke of 1.9, at most three parts, one of them moving.
Look at it at 24 px beside its neighbours before it goes in.

## Before a screen is done
At 1440, 1280x640 and 720, light and dark, looked at in full size. Each control used with the mouse and with the keyboard
alone. Every icon alone has a name. Nothing jumps when the page draws again.
