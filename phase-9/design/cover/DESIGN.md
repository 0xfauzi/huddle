READY 2026-12-22 21:59 UTC (final version: the loom; the first version is kept only in work/first/)

# What a day or a week came to

For the builder of `sum.js`. The prototype is `proto/index.html?s=STATE&theme=light|dark` (add `&slow=6` to watch a
motion at a sixth of its speed). Every picture named here is in `final/` at twice its size: `STATE-WIDTH.png`,
`STATE-WIDTH-dark.png`, and `-full` for the whole page. The prototype draws with the page's own `draw.js`, `clock.js`
and `page.css`, copied unchanged from `src/web`. What is new:

* `cover.css`: move it under "sum.js: later additions" in page.css.
* `model.js` (`HUD.coverModel`): turns `/api/sum` into lanes, people, stitches, asks and files.
* `loom.js` (`HUD.cover`): the drawing (`CV.stage`) and the small one for the project day (`CV.mini`).
* `screen.js` (`HUD.coverScreen`): the words around the drawing: the bar, the lede, what waits, the opened detail,
  the plain-text copy.
* `app.js`: the states, render, focus and motion. `render()`, `animate()`, `notKept()`, `nobody()`, `ghost()` and
  `before()` move into sum.js; the `STATES` table and `source()` are prototype only.

`core.js` (a stand-in for `HUD.core`) and `data.js` (sample data) are prototype only.

## The idea: the loom

The pieces of work are lanes, named once at the left with their hours and task, largest first. Each person is
**one strand** that moves from lane to lane in the order their work went:

* thick where their agents were busy (beads across a week, a swelling across a day);
* a hair in their colour between sittings;
* a curve down or up to the next lane where they moved on.

Where someone watched or drove in a host's live session, their strand runs thin beside the host's, fuller where
they drove. At the right edge every strand settles into its person's name and hours, as the project panel's people
bundle does.

On the strands are only two kinds of mark:

* **A stitch**: a grey line with knots between two people who changed one file within the overlap window. The file
  is named once, in mono, with "N minutes apart".
* **Something asked**: a line in the asker's colour, from the asker's strand to the strand of whoever was asked.
  It ends in a dot in the answerer's colour where it was answered (or said yes to), a grey cut where it was refused,
  an open ring where nobody answered, and a black bar where it waits for you. Questions between sessions and requests
  for a yes are the same mark, drawn as the record of approvals draws them.

Under the lanes, "What changed most": the top files as rows on the same clock, with a tick in the changer's colour
for each change, a grey bracket over a stitched pair, and the count at the right.

In the first second you see what the time went into, who carried it and in which order, and the few places where
two people touched. The sentence above says the same in words. What waits for you is the one black thing on the
screen.

## Why this one

`final/ideas-side-by-side.png` shows four ideas on the same week of payments-api with five people:
`week-1440.png` (the loom), `idea-tracks-1440.png`, `idea-people-rows-1440.png` and `idea-bands-1440.png`.

* **People on the clock** (a row per person): this is the Team screen again. It answers "who was busy when", not
  "what did the time go into". Rejected.
* **Bands** (people flowing into work, work into files): it shows proportions, but time is gone and nothing can
  stand where it happened. The bands are filled areas, which the page has none of. Rejected.
* **Tracks** (the first version): each piece of work is a block with its people as separate pieces. A person is cut
  into as many pieces as they had tracks, so a handover cannot be seen. It reads as a list of blocks: a form in
  disguise. It also had five kinds of mark, threads cut by titles and jagged ribbons. Rejected; see `JUDGED.md`.
* **The loom** (kept): one person stays one strand, as everywhere on the page; the pieces of work stay what the
  screen is about; time runs across. The handovers ("bob took retry-timeouts on Tuesday, then went to
  ledger-export") are the curves themselves.

## Where it is reached from

* **The project day** (`entry-1440.png`, `entry-720.png`, `entry-400.png`). A section "Before today" sits between
  "New session" and "Earlier", in place of the draft "This week" link. It holds:
  * one sentence, with "Last week" and "Yesterday" as links (19px, 600, ink): "**Last week** went mostly into
    retry-timeouts: 33 hours 50, by you, bob and carol. *You and dana changed config.rs 29 minutes apart on
    Tuesday.* **Yesterday** dana, eli and bob worked 13 hours 20, the most in refund-emails.";
  * the small loom of the last eight days (`CV.mini`): each day name is a button that opens that day, and
    "Yesterday" is in ink;
  * "The week before", a link.
* **Team, a person's name**: "Last week" opens this screen with scope = that person (`person-*.png`).
* **Team, all projects**: opens it with scope = all projects; the lanes are then projects (`all-*.png`).
* **From inside**: a day name on the week's axis opens that day; on a day, "All of last week" opens its week.

## The screen, from the top

1. **The bar** (`nav.cv-bar`): one sentence, with the words you can change underlined as the page's `D.pick` draws
   them: "**Last week**, 14 to 20 December, in **payments-api**" (19px, the date in mid). For a person it reads
   "…, for **bob**".
   * Period choices: Today, Yesterday, This week, Last week.
   * Scope choices: each project, "all projects", then each person ("you" for me).
   * On the right: "The week before" and "The week after" (only when it is not in the future). On a day: "The day
     before", "The day after" and "All of last week". Then "Copy it as text", which turns into "Copied" (ink) for 2 s.
2. **The lede** (`h1.tm-lede`, 36px at 1440, clamped): what it came to, in ink, then one or two grey sentences.
   * The ink sentence: "Last week went mostly into retry-timeouts: 33 hours 50, by you, bob and carol." When no lane
     has a quarter of the hours: "20 people worked 309 hours 30 in payments-api last week, the most in faster-ci."
   * The grey: the first stitch ("You and dana changed config.rs 29 minutes apart on Tuesday."), else what was asked.
   * One person: "Only you worked in payments-api on Sunday: 40 minutes in charge-states. Your npm publish asked for
     a yes; nobody answered in 5 minutes, so it did not run."
   * For a person: "bob worked 36 hours 10 last week, in four pieces of work across payments-api and storefront.
     Most of it in ledger-export, and bob drove in your retry-timeouts."
3. **What waits for you** (`tm-waits > tm-wait`, at the right of the lede as on Team): a question to you with no
   answer. "carol's webhook-docs asked your retry-timeouts on Thursday at 11:00: "…"", then **Answer carol** (`.k`,
   the screen's one filled button). Its mark in the drawing is the black bar. Measured: its bottom is at 253px at
   1440x900.
4. **A note** (15px, mid), only when it applies: what is not kept, what was cut at the event limit, or whom you are
   following ("Following bob: 32 hours 10 on 5 days, rate-limits, retry-timeouts and ledger-export, in that order.
   *Show everyone*").
5. **The loom** (`CV.stage`, below).
6. Under 560px only, the people as one sentence (`.cv-who`): "**You** 37 h 50, **bob** 32 h 10, …", because the
   names column has no room for the hours.
7. **The key** (`.cv-key`, 15px, mid, 74ch): only the marks that are on the screen, in three sentences at most.

## The drawing (`CV.stage(Md, o)`)

Sizes come from `CV.size(width)`:

| mode | width | lanes' column | gap | names' column | settle | strand max, pitch (week) | strand max, pitch (day) |
|---|---|---|---|---|---|---|---|
| wide | 1100 and up | 300 | 28 | 196 | 64 | 13, 19 | 17, 24 |
| mid | 560 to 1099 | 146 | 20 | 112 | 40 | 8.5, 13.5 | 12, 18 |
| tiny | under 560 | 86 | 12 | 54 | 20 | 6.5, 10.5 | 9, 14 |

* **The clock** (`CV.clock`):
  * A week is seven cells, each covering the hours worked that week (at least 08:00 to 19:00); a weekend with
    nothing in it is .42 as wide. Night is a fine `tm-gap` line. Day names are buttons: "Mon 14", or "Mon", or "M",
    whichever fits every cell.
  * A day covers the hours worked (at least 6). Hour labels are thinned so that none touch: steps of 1, 2, 3, 4 or
    6 hours, at least 46px apart (50 under 560), and never within 50px of the now label. A live day ends at now
    with `tm-now` and the time in bold.
* **Lanes**:
  * One per label (per project for "all"; per project and label for a person), largest first. Then they are
    ordered so that strands, stitches and asks cross as few lanes as possible (a small exhaustive search up to 8
    lanes, with a price for each pair out of hours order).
  * A lane's name is a button (`.cv-ln`, `aria-expanded`): the name (18px 600), the hours inline (wide) or under it,
    and at wide the task in at most three lines (14px mid).
  * More than 9 lanes (8 under 1100) folds the rest into one lane "Seventeen smaller pieces of work", 500 weight.
    Pressing it shows every lane (`twenty-unfold-*`).
* **A person's strand**:
  * Sittings are beats no more than 30 minutes apart on one day.
  * The strand's width at each point follows the beats, smoothed by a gaussian (sigma 50 minutes for a week, 14 for
    a day). A week's strand is at least .6 of the maximum, so that it reads as a bead.
  * Round ends; a strand meeting now is flat.
  * Between sittings, a 1.3px hair in the person's colour on their lane. To move lanes, it curves (smoothstep) over
    40px (week) or 56px (day) just before the next sitting.
  * A guest (from `with`) runs thin beside the host, .26 of the maximum, or .62 where they drove.
  * After the last sitting, a hair to the end of the period, then a curve (`D.curve`, .55) into the person's row
    at the right. The rows (`.cv-pp`, `aria-pressed`) are placed as near their strand's end as the rows above allow.
  * When a lane began before the period, a grey hair comes in from the left edge, with a short grey cut where what
    is known begins.
* **Stitches**: from each overlap's `a.at` and `b.at` on the two people's strands; a 1.5px `--mid` line with a halo,
  and `tm-knot` at both ends. The file label is placed at the nearest point where it touches no strand, mark or
  other label; if there is none, it is not drawn (the button still names the file). Not drawn under 560.
* **Asks**: from the asker's strand at the time asked, a 1.8px line in the asker's colour with a halo. It goes to
  the asked person's strand (a small knot where it meets it), then 9px beyond, and ends in one of:
  * a 5px dot in the answerer's colour (answered, or yes);
  * a grey cut (refused);
  * an open ring (no answer);
  * a 6x18 black bar (waits for you).

  An approval with nobody asked goes 13px straight up from the strand.
* **A button for every mark** (`.cv-hit`, 24px, or 44px under 560) on the mark's end. Its name is a whole sentence;
  see "Keyboard" below.
* **What changed most**: 5 files (4 at mid, 3 at tiny). The directory is drawn in mid above the base name (no
  directory at tiny). Each change is a 14px tick in the changer's colour. The count is at the right: "18 changes",
  or "18" at tiny.

## Opening something: a lane, a stitch, an ask

Pressing a lane's name, or a mark's button, opens what it holds (`SC.detail`, a `role=group` with a name, a 3px
left rule in the asker's colour, or mid):

* **A lane**: each session as one line ("**Your Claude Code** on alice-laptop, 35 prompts, Monday to Thursday. bob
  drove Tuesday, carol watched Wednesday and bob drove Thursday."), then *Open the session*. After the sessions:
  "Ended Thursday 17:05. Most changed: config.rs and client.rs."
* **A stitch**: the whole path, in mono; who changed it when and in which piece of work; then *See both changes*.
* **A question**: who asked whom when, the words, the answer and how much later (or "No answer yet." in 600). When
  it waits for you, the outlined *Answer carol* (`.k.o`; the filled one stays in the black block).
* **A request for a yes**: who, where, when, the command in mono, then "You refused it: "Use cargo clean."" (or
  "bob said yes.", or "Nobody answered in 5 minutes, so it did not run."), then *The record of approvals*.

Where it opens:

* **1100px and wider**: in the lanes' column, under the lane it belongs to (under the higher of the two lanes for a
  stitch or an ask). The lanes below move down by its height. That column never has a strand in it, so nothing is
  covered and no strand is cut.
* **Under 1100**: under the last lane, full width up to 600px, and it is scrolled into view.

While it is open, everyone it does not involve steps back to .16 (as when following a person), and so do the other
marks.

To close it, press the same name or mark again, *Close*, or Escape. Focus goes back to what opened it, once the room
has closed.

Pictures: `unfold-*`, `stitch-*`, `ask-*` (waits for you), `askd-*` (answered, after it was held), `approval-*`
(refused). At 720 and 400, `-full` shows the opened part.

## Every state (pictures at 1440, 720 and 400, light and dark)

| state | what it shows |
|---|---|
| `week` | Last week, payments-api, 5 people, two stitches, five asks, one waits for you |
| `thisweek` | the week so far: the live day ends at now |
| `day` | Thursday 17: hours across; a lane opens its session |
| `yesterday`, `today` | today is live: the strands end flat at now, with 14:20 in bold |
| `quiet` | a quiet day: one person, 40 minutes, an approval nobody answered |
| `none` | Saturday, nobody worked: each person's grey hair across the empty day, coming in from where their work last was ("error-pages until Fri 16:50") and going on to where it went next ("then charge-states from Sun 14:40"); each end opens that day |
| `notkept` | a week this computer does not keep: six weeks on one line, the kept 14 days as your own strand, the week asked for as an open ring beyond a cut, and "Keep more days" (to This computer) |
| `partial` | a week partly kept: a "Kept from Tue 14:20" line, the days before it not kept and not pressable |
| `solo` | a team of one: "Nobody else is in payments-api yet." |
| `twenty`, `twenty-unfold` | a team of 20, folded to 9 lanes, then every lane |
| `person` | one person (bob) across projects |
| `all` | all projects: lanes are projects |
| `focus`, `focus-day` | following bob: the others step back to .16, and bob's path draws in |
| `unfold`, `stitch`, `ask`, `askd`, `approval` | something opened (above) |
| `pickp`, `picks` | the period and scope picks opened |
| `copied` | after "Copy it as text" |
| `loading` | "Reading last week from what this computer keeps.": the clock and five grey hairs |
| `older` | 404 from `/api/sum`: "This Huddle cannot sum up a week yet. Huddle on this computer is older than this page. It updates by itself, and then this page shows what the week came to." |
| `cut` | more than 200 000 events: a "Not read after 14:10" line; after it, strands go on as grey hairs |
| `entry` | "Before today" on the project day |

Undoing: every opening has its way back in the same place. The same name, day, person or mark pressed again
closes it, as do Close and Escape. A step has its opposite link, and the period and scope words choose again.

## Data: what is there and what is new

From `/api/sum` as the builder has it: `from`, `to`, `now`, `kept_from`, `keep_days`, `overlap_minutes`, `cut`;
sessions with `person, machine, label, agent, first, last, prompts, beats [[t,n]], changes [[t,person,file]]`;
`overlaps[]` with `file, at, a{person,label}, b{person,label}`; and `asked[]` (approval records with `answer`, `by`,
`note`).

New, needed by this design:

1. **`sessions[].text`**: the task sentence the session was started with (the project day already shows it).
2. **`sessions[].with[]`**: `{person, from, to, drove}` for everyone who was in a live session, from the join and
   drive events. Without it, guests are not drawn and "drove" is not said.
3. **`overlaps[].a.at` and `overlaps[].b.at`**: when each side's change was made (today there is only `at`).
4. **`messages[]`** between sessions in the period: `{at, from{person,label}, to{person,label}, body (the first 200
   characters, as text), held, answer{at, person, body} | null}`, from the message store.
5. **Scopes**: `GET /api/sum?person=bob` (every project that person was in) and `?all=1` (every project). Both read
   only what this computer keeps.
6. **`sessions[].next`**: the first beat after `to`, so a lane can say "Went on the next day".
7. A 404 from `/api/sum` shows the `older` state.

Everything from people and agents is text through `h()`; nothing is HTML. The loom reads nothing else.

## Keyboard and screen reader

Tab order, measured (`work/keys2.js`):

1. the zoom bar;
2. "Which days: Last week. Change", then "Of what: payments-api. Change";
3. the step links, then "Copy it as text";
4. "Answer carol";
5. the seven day buttons ("Open Monday 14 December");
6. the lanes, the marks (in time order) and the people.

Names are whole sentences, for example:

* "retry-timeouts, Make 409 final, and add a test that fails without the change. 33 hours 50, by you, bob and
  carol. Show its sessions"
* "src/config.rs: changed by dana in refund-emails Tue 14:02, and by you in retry-timeouts at 14:31, 29 minutes
  later. Show both"
* "carol's webhook-docs asked your retry-timeouts, Thu 11:00: it waits for you. Show it"
* "bob: 32 hours 10, in rate-limits, retry-timeouts and ledger-export. Follow bob"

The svg is `aria-hidden`. Lanes carry `aria-expanded`, people `aria-pressed`, and marks `aria-expanded`.

* Opening moves focus into the group; Escape or Close returns it to the opener (measured).
* After any redraw, focus stays on the same control: "Follow bob", pressed twice, says "Following bob." and then
  "Showing everyone."
* Said through `#tell`: "Opening Thursday 17 December.", "Following bob.", "Showing everyone.", "Closed.",
  "Copied: what it came to, as text."

## Motion

There is no motion with reduced motion, and nothing moves while idle. Strips: `final/motion-NAME-WIDTH.png`, six
frames each.

* **First sight**: nothing moves; the screen is simply there.
* **A step** (the week or day before or after): the drawing slides 48px in from that side and fades in, 320ms,
  `cubic-bezier(.16,1,.3,1)`.
* **A day opened from the week** (`motion-zoom`): the day's column widens into the whole drawing (the svg scales from
  that cell's x and width), 520ms. The words fade in after 360ms.
* **Following a person** (`motion-follow`): the others step back to .16 (opacity transition .16s), and the person's
  hairs and curves draw in (the page's `drawin`, .9s).
* **Opening or closing** (`motion-open-lane`, `motion-close-lane`, `motion-open-ask`): the room grows or shrinks over
  260ms. The loom is drawn again at each frame with the room's height at that moment, so every strand stays whole
  while the lanes below move. The words then fade in over 160ms. Focus moves when the motion ends.
* **Showing every piece of work** (`motion-unfold`): the lane names fade in, 260ms.
* **Period or scope chosen**: a fade, 240ms.

## Measured (`work/measure.js`: 28 states, at 1440, 720 and 400, light and dark)

* No text over a strand or a mark. Every point of every line of text is hit-tested against the painted svg.
* No text over other text.
* No sideways scroll.
* Text contrast at least 4.5:1 everywhere, dimmed people included: they go to `--mid`, not to .16.
* Targets at least 24px, and 44px at 400.
* The one filled button is above the fold at 1440x900 (bottom at 253px).
* No script error and no CSP problem: no inline style attribute, no handler, no outside request (the prototype sets
  styles through the DOM only).

Results: `work/m-*.txt` (person re-measured after its last change: `work/m-person-recheck.txt`). The 200% zoom looks are `final/zoom-200-*.png`. The sheets beside the approved pictures
are `final/cover-sheet-*.png`.

## What the sheets showed and what was changed for them

* Beside 11-project-people: the lanes' words now sit in the left column, as the project day's do. The strands are
  full-height beads, not worms, and settle into names as the people bundle does.
* Beside x-team-400: at 400 the drawing keeps the same idea, with names only, hours as a sentence, and day letters.
* Beside q-after-record: an ask is the record's own mark (a line in the asker's colour, ending in the answerer's dot).
* Zoom: ask lines go through the asked strand to their end mark, so no dot floats. Labels keep clear of the 24px
  targets. A cut period's strands turn grey after the cut, instead of claiming hairs nobody knows about.
