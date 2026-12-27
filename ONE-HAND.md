# One hand

Every mark of the page is drawn by one function in `src/web/draw.js` (`HUD.draw`, written `D` below). A screen works
out where things fall (its clock, its rows) and calls these; it never draws a strand, a ring or a bar of its own.

The marks are ported from the agreed prototypes, not designed again:

- design3/full/src/b-team.js: ribbon9, bumps9, the braid of team() and the marks between rows.
- f-ink.js: thread9, clock9, axis9 and lines9.
- p8/design10: small() and weave(), which draw the project day's sessions and threads.

Proof: `par/hand/marks-beside.png`. It sets each mark, cut from the prototype, beside the same mark from draw.js, at
200%, in light and dark, and adds the whole Team drawing at 400 px. `par/hand/marks-more.png` shows states the
prototypes never showed:

- a session of one minute;
- forty turns;
- five handovers in ten minutes;
- eight people;
- a session over midnight;
- a project-day row with five handovers.

To make both sheets again:

    HUD_PROTO_TEAM=…/p9/design3/full/index.html HUD_PROTO_DAY=…/p8/design10/site/index.html \
    NODE_PATH=$(npm root -g) node tests/e2e/marks_beside.js marks-beside.png marks-more.png

## Common to all

- x and y are px in the drawing.
- `who` is a person's name. It sets their colour (`D.col`) and `data-who`, which focus and find use. `null` draws grey.
- `o.col` overrides the colour.
- `o.M` is the set of measures. Leave it out and `D.M()` picks one by the width of `#scroll`:

| set | width |
|-----|-------|
| `wide` | 900 px or more |
| `narrow` | under 900 px |
| `tiny` | under 560 px |

- `D.M(size, k)` scales the band weights of one set by k. The project day uses k for rows taller than 92 px.
- Dark mode needs nothing extra: every colour is a page variable (`--p0..--p7`, `--ink`, `--bg`, `--mid`, `--life`),
  each a `light-dark()` pair.

### The measures (`D.HAND`, from team())

| measure | wide | narrow | tiny | meaning |
|---|---|---|---|---|
| hair | 1.25 | 1.25 | 1 | a person's thread when nothing happens |
| sw | 3.6 | 3.6 | 3 | weight of a session that is not the driver's |
| swell / spread | 5 / 5 | 3.5 / 4 | 3.5 / 4 | height and width of one bell of work |
| drive | 16 | 12 | 9 | the driver's weight in a braid |
| in | 3.6 | 3.6 | 2.6 | weight of one who is in a session but not driving |
| pill | 8 | 6 | 4.6 | height of a past day's pill |
| under / underGap | 2 / 1.6 | 2 / 1.6 | 1.6 / 1.2 | the line under a pill for a day together |
| pin | 3.2 | 3.2 | 2.4 | the dot where a strand begins |
| ring / ringW | 4.2 / 2.2 | same | 3 / 2.2 | an open ring: expected, joined, away |
| ramp | 9 | 9 | 6 | how far a strand takes to swell up |
| cross | 30 | 22 | 18 | the longest a crossing may be |
| join | 56 | 40 | 28 | the curve from a row into a session |
| edge | 1.8 | 1.6 | 1.4 | the paper edge where one strand passes over |
| dot / knot | 3 / 3.2 | same | 2.2 / 2.4 | a message's end / a shared file's end |
| wait / waitOver | 5 / 8 | 5 / 8 | 5 / 7 | the black bar's width / how far it stands past the strand |
| turn | 2.5 | 2.2 | 2 | inset of the seam across a driving strand |

Shapes follow THEME rule 1:

- every end is round;
- a swell is a bell;
- a crossing has a clean gap, never a notch, fork or corner.

## The marks

### Strand with swells

    D.strand(x0, x1, y, who, {work:[{a, b, xs}], away, crowd, hair, sw, amp, spread, ramp, M}) -> {els, pts}

- What it draws: a hair from x0 to x1.
- Over each run of work [a, b] it rises to `sw`, with a bell at each moment of work in `xs`.
  - `xs` holds positions, or [position, weight 0..1].
  - Where bells crowd they merge into one swell, never more than `swell` high.
- `away`: the strand stops there; a ring and a grey hair run on to x1.
- A run shorter than two ramps (a session of one minute) keeps its whole bell.
- The round ends land on x0 and x1. Shorter than its own width, the strand is one dot.
- Use it for:
  - someone's day on the Team;
  - someone else's session on the project day: `hair: sw: 3.4k, amp: 12k, spread: 7k, ramp: .01`, with each bell
    weighted by how much work it was.

### Past-day pills

    D.pill(a, b, y, who, {h, with:[c, d], me, M}) -> [rect, line?]
    D.under(c, d, y, {h, gap, th, me, M}) -> rect
    D.hair(x0, x1, y, who, {d, life, w, M}) -> path

- The pill: one past day's work, round ends, never shorter than 0.9 of its height.
- `with` or `D.under`: the line of your colour under the pill, for the hours you were in a session with them.
- `D.hair`: the thread the pills sit on.
  - `d`: along another path, such as the curve from whoever asked them in.
  - `life`: grey, they are away.
- Use them for the 13 days left of the gap on the Team, and for a person's strip on their own panel (h 8).

### Live band

    D.band(x0, x1, y, who, {w, M}) -> path

- One band at full weight, round at both ends, which land on x0 and x1.
- Use it for a live session with one person: your own session on the project day, `w: 16.6k`.
- design10 centres its caps on the start and the end, so pass x0 - 8.3k.
- If the session waits for you, end at the wait bar minus 1.

### Handover braid, two or more people

    D.braid({start, end, now, members:[{name, from, to, stop, row}], drive:[[x, name]], lanes, turns},
            {lane(i), in, drive, cross, crowd, minRun, join, upright, ahead, alone, rings, ring, cls, M})
      -> {els, laneY(name, x), width(name, x), driverAt(x), pts, cross}

- Each member is a strand on a lane; `lane(0)` is the driver's.
- The driver swells to `drive`; the others are `in`.
- When the wheel changes hands, the two swap lanes as a smooth braid:
  - the one passing over is edged with paper;
  - the one moving under is drawn first, so the gap is clean at every crossing.
- Lanes are kept steady: a new driver swaps lanes only with the one on lane 0. With eight people, a handover moves
  two strands, not all of them.
- A run shorter than `minRun` px is left to the one before it.
- Crossings never overlap:
  - each is at most `cross` long;
  - a crowd of handovers gets `crowd` × the room to the next.
- `row`: the member comes in from their row with a join curve and goes back to it at `to`.
- `stop`: their strand ends there (flat), and the lanes stay as they are.
- A ring is drawn where someone joined; `turns` are seams across the driver.
- Team: the defaults (crowd 1).
- Project day, as design10:

      lane: i => i ? mid ± (off + j·step) : mid
      in 3.4k, drive 16.6k, cross 19, crowd .4, minRun 9, upright, ahead

  - `ahead`: each crossing ends at the handover.
  - `upright`: the width is measured straight up and down, so a steep crossing narrows into a clean X.
  - From the fourth person on, the lanes step outward on both sides, instead of stacking two people on one lane.

### Join

    D.join(x0, y0, x1, y1, who, {w0, w1, flat}) -> path
    D.ring(x, y, who, {r, sw, M}) -> circle
    D.pin(x, y, who, {r, M}) -> circle

- The curve from a person's row into a session lane. It thickens from hair to `in` over its last quarter.
- `D.ring`: the open ring where they joined, or are expected.
- `D.pin`: the filled dot where a strand begins.

### Away

    D.away(x, y, who, {to, M}) -> [hair?, ring]
    D.cut(x, y, {half}) -> line

- `D.away`: the strand stops where Huddle last saw them. A ring stands there, and a grey hair runs on to `to` (now).
- `D.cut`: a session ended by a decision (taken out, taken back, refused): a short grey bar.

### Waits

    D.wait(x, y, {hw, w, M}) -> rect
    D.waitWords(text, button) -> div

- Black, and only for what waits for you: a bar across the strand where it began to wait.
- `D.waitWords`: the sentence beside it with its one button, behind a black rule.
- Use it for:
  - a message held for you;
  - an agent's question;
  - a new computer;
  - a session that asks you (project day: `w: 6k, hw: 26k - waitOver`).

### Message thread

    D.thread(a:{x, y, hw}, b:{x, y, hw}, who, {held, M}) -> {line, end}
    D.thread(a:{x, y}, b:{x, y}, who, {level:true, free, end, at, tail, held, col}) -> {line, end, d}

- In the sender's colour.
- Team form: from the edge of the sender's strand to the edge of the receiver's. It ends on a dot of its colour, or,
  when held, stops short before the wait bar.
- `level`: the project day's form (design10 weave()). It leaves level, runs into the other row level, and ends on one
  of these:
  - `end: 'held'`: a bar. It is black; `held: colour` when a teammate holds it.
  - `'open'`: not there yet, a ring.
  - `'given'`: a short tick on the strand at `at`.
  - `free`: written from nowhere on the page, a dot at the start.
- `line` goes behind the rows and `end` in front of them.

### Shared-file thread

    D.stitch(x, y1, y2, {M}) -> [halo, line, knot, knot]
    D.stitchWords(file, sub, {one}) -> div

- One file changed in two sessions: grey and straight between the two strands, with a knot on each strand.
- Its words: the file in mono, and "changed in both" under it.

### Axis and now line

    D.axis(box, [[x, text, 'st'|'en'|'now'|'']], {y, gap}) -> box
    D.now(x, y0, y1)
    D.gap(x, y0, y1)

- `D.axis` places labels:
  - 'st' starts at x, 'en' ends at x, and the rest are centred.
  - Labels are measured where they are laid out.
  - A label closer than `gap` (6) to one already placed is left out, so the order given is the order of importance:
    now, the first day, then the hours.
  - After layout, an hour that touches the first label or now gives way.
- `HUD.clock.axis` chooses the Team clock's labels.
  - Over midnight it names the midnight by its date ("24 Dec").
  - `HUD.clock.first` starts today's part at the hour a session from the evening before began, so a session begun
    at 21:40 is seen whole at 00:25.
- `D.now`: the hairline at now. `D.gap`: the fine line between the past days and today.

### Name at a strand

    D.who(name, phrase, {off, x, xb, xl, act, on, open, aria, you, cls}) -> div.tm-r

- Where a person's strand ends: the name (You for you) large, with what is true now in grey after it.
- `x`: a second line under them. With `xl` [words, f], the line ends in underlined words.
- `act`: the one thing to do, shown at the row's right on hover or focus.
- `off`: away or out, the name grey.
- Place it with `D.at(el, nameX, y, {w})`.

### Title with its line

    D.title(name, line, {big, cls, key, on, aria, ended}) -> button.tm-sn
    D.title(name, line, {day:true, late, meta, on}) -> div.lb

- A session's name, with the line of what was asked after it (`big`: under it, larger), standing just above where its
  strand begins.
- `day`: the project day's form. The name, the line, and `meta` (where and whose) in grey under them, standing over
  the row.

### Buttons and underlined words

    D.btn(text, f, 'k'|'k s'|'k o'|'k s o', attrs) -> button
    D.lnk(text, f, attrs) -> button.lnk

- `D.btn`: a pill button.
  - `k`: filled. Use it only for the one thing that waits for you.
  - `k o`: outlined.
  - `s`: small, as on the project day's right column.
- `D.lnk`: underlined words, for every other action in a sentence.

### Motion

    D.reveal(el, {delay, dur})

- Once, when something has just come: a wipe in from the left.
- Never while idle, and nothing at all when less motion is asked for.

## Where they are called now

| screen | marks it calls |
|---|---|
| `teamdraw.js` (Team, a person's panel, a young team) | pills, `under`, hairs, away, cut, pin, ring, wait, turn, thread, stitch and stitchWords, who, title, gap |
| `clock.js` | the ribbon (`D.ribbonPath`), bumps, `D.now`, `D.gap`, `D.axis`, plus the midnight start (`first`) |
| `page.js`, the project day | `small()` uses band, strand and braid; `weave()` uses thread (level) |

The day's own clock keeps its labels. It now runs from the evening before when a session crossed midnight.

The Team braid in teamdraw.js keeps its own lane solver: rooms, ropes, joins from rows and the young team. Its pieces
are drawn with `K.ribbon` (that is, `D.ribbonPath`) and the marks above. Moving it whole onto `D.braid` is not a plain
swap.

## A short turn at the wheel (23 Dec)
A stretch too narrow for two crossings and a level run between them is not crossed for. The band stays with whoever had it;
the short turn lies on it as a round-ended piece of the other's colour, edged with paper, inside its own turn. Everyone keeps
their lane. `D.bit(a,b,y,h,who)` in draw.js draws the piece; `D.braid` decides for Team and the prototype (`o.brief:0` turns it
off), `braid()` in page.js for the Session page (`BITS`). Not in the thin rope of many turns or a phone's fold.
