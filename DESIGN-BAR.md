# READ THEME.md FIRST: the agreed look, above everything here. A screen that is not in it fails before the points below are looked at.

# The design bar (the owner, today: "Don't get lazy with the UI implementations in your workflows")

Screens that work but look like a form with a heading are not done. The owner has already rejected earlier screens as "very lazy",
"horrible. You're a designer not an amateur web developer", "a little lazy". Assume the same eye looks at yours.

## Before you draw
Write three sentences in <your folder>/WHY.md: who opens this and in what situation; the one thing they must see in the
first second; what they do next. Then find the ONE drawing that shows that thing. Only after that place words and controls.

## What lazy looks like. Any of these fails the screen
1. A stack of headings, sentences and buttons where the thing has a shape: time, who, with whom, how much, from where to
   where. Draw the shape on the strands; words label it.
2. A feature put in a new panel, dialog or section because that was easy, when it belongs on the strand, the session or
   the person it is about.
3. Rows that look alike with a status word each; a table of numbers; a form with every option visible at once.
4. Browser-default anything: select boxes, file inputs, checkboxes, date fields, focus rings nobody chose.
5. Empty space that comes from having nothing to say, or one small thing at the left edge of 1440 pixels.
6. The same treatment for things of different weight. One thing leads. At most one filled button on a screen.
7. Text cut with an ellipsis that hides the part that matters; raw ids, paths, codes; the same fact said twice.
8. States forgotten: nothing yet, one, many (20), very long names, waiting, refused, offline, done, undone, no window.
9. Alignment by accident: text that starts at a new x for no reason; baselines that miss each other by 1 to 6 px; a label
   that touches or crosses a strand; strands that end square, kink or change width without meaning.
10. A half-screen window (720) as an afterthought. (Phones, 400: only what makes it unusable, the owner, 23 Dec; see BRIEF.md.)
11. Dark mode as an inversion: strands must keep their person's colour and their weight against the dark.
12. Change without motion where something moved, joined, left or was taken back; or motion that means nothing. Short, once,
    from where it was to where it is, none when the person asked for less motion.

## Proof you owe, for every screen or state you add or change
- The alternatives you tried on real data (at least two that differ in idea, not in spacing) and why the kept one wins.
- <lane>-sheet-<screen>.png: your screen beside the approved picture closest to it, same width, one image. Look at it.
  If a stranger could tell which of the two was made by the designer, go on working.
- A second look zoomed to 200% at each edge, end, label and joint; name what you corrected.
- Measured, by script on the real page: no text over a strand or another text, no sideways scroll, contrast 4.5:1 for text,
  targets of 24 px or more , the main action above the fold at 1440x900.
A report that says "matches the design" without these is not accepted.

## The last round
Every screen is judged afterwards by someone who did not build it, sees only the pictures and the running page, and may send it
back as often as needed. Do it properly now.

## Added 23:50, after the owner said it a third time: "Reminding you again, no laziness". Both points fail a screen by themselves
13. TWO FRIENDS, ONE EVENING. The owner will use Huddle with friends: two people, one repository, one or two sessions, a few turns. That is the
    first world to design and to judge, before five or twenty people. Every screen was drawn for rich data, and with two people a third to a half
    of it is blank at 1440x900. A drawing with little in it must come closer: the same strands larger, with what was really asked, answered and changed
    shown at a size one reads, the axis cut to the time in which something happened. Never filler: no tips, no slogans, no legend grown to fill.
    Measure with bin/empty.py (share below the last mark; largest blank rectangle) and look: air around a thing is good, a page that stops halfway is not.
14. ONE HAND. All screens are seen in one minute by one person. A bead, the start and end of a strand, a join, a thread, a stitch, what waits, the
    axis, the clock at now, a title with its line under it: each looks and is measured the same on every screen (see ONE-HAND.md when it is there).
    A screen that draws its own version of a mark fails, however good it is alone.
