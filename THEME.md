# The agreed look. It stands above every other design file here (00:40, 23 December)

The owner, tonight: "The UI needs to be faithful to our agreed prototypes. I'm seeing very careless and low quality implementations", then:
"It's okay to redesign as long as it's faithful to our theme".

## What was agreed: two prototypes, both to be opened and used before you touch a screen
- /home/user/designs/phase-9/prototype/index.html : every screen, 83 states, `?p9=STATE` (list: states2.txt beside it; text: DESIGN-P9.md). Pictures: final/.
- /home/user/designs/phase-8/prototype/index.html : project day, session, turn, file (the same page without ?p9).
- Its pictures at 1440 with the foot bar: theme/proto/. The foot bar and "Prototype:" links are not part of the look.
Designs in par/design/ are proposals. Where one looks different from the prototypes in kind (not in what it shows), the prototypes win.

## The theme
1. THE STRAND IS SOFT. A person is one round-ended strand. Work is a soft swell (a smooth bell, never a hexagon, diamond, notch or fork); a past day is a
   pill with round ends on a hair; a live session is the full thick band. Driving changes hands as a smooth braid: strands cross with a clean gap where one
   passes over the other (see ?p9=team and the project day). Curves leave and arrive level. Nothing is cut square, nothing kinks.
2. FEW MARKS, EACH ONE MEANING: open ring = joined here, or expected; ring at an end = away; black bar = waits for you, and only that; coloured thread = message;
   grey thread with two dots = the same file in two sessions; hairline = now.
3. THE DRAWING IS THE PAGE. Strands run the full width at a generous, even pitch; names stand at their strand on one x; words label the drawing. Text and
   buttons never push the rows apart. What can be done to a strand stands to its right, at its height.
4. TYPE: Host Grotesk, tight and medium for the one headline (28 to 68 px, weight 500), 13 to 23 px otherwise, 600 for names, grey for the rest; Spline Sans Mono
   only for commands, paths, codes. Exactly the size/line height/weight sets in theme/tokens.json. Three text colours: ink, grey, white on black.
5. BUTTONS: pills, 34 px high (40 for the main step), one filled; everything else is an underlined word. No cards, boxes, icons, shadows, badges, tables.
6. WHITE SPACE IS EVEN: 28 px page margin, one left edge, things that belong together near each other. A page that stops halfway is not calm but unfinished.
7. MOTION as in the prototype: strands draw themselves in, a handover slides, nothing bounces; none with reduced motion.

## How it is kept
- Marks come only from draw.js (ONE-HAND.md lists them), ported from the prototypes' own code. A screen that computes its own shape for a mark that exists fails.
- `const {theme}=require('/home/user/huddle-kit/par/theme/check.js'); await theme(page)` lists every type style, line weight and button shape that is not in the
  prototypes (0 on them). Your screens: 0, or each one left has a reason that a designer would accept.
- theme/compare shows the prototype and the real page side by side with the same people, sessions and clock. Look at every pair you touch.
- Redesign where the real data needs it (many people, two people, waits, long names, no data), in this look, so that a stranger would say one person made both.
- Care: at 200% every joint, end and baseline is right. Words are English a person would say ("You drive", not "You drives").
- A day does not end at midnight: two friends at 00:25, in a session that began at 21:40, must see it whole.
