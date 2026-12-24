# What a day or a week came to

For the builder of `sum.js`. The prototype is `proto/index.html?s=STATE&theme=light|dark`; every picture named
here is in `final/` at twice its size (`STATE-WIDTH.png`, `STATE-WIDTH-dark.png`). The prototype draws with the
page's own `draw.js`, `clock.js` and `page.css`, unchanged; what is new is `cover.css` (move it under
"sum.js: later additions" in page.css), `model.js` (what the drawing needs, from `/api/sum`), `cover.js` (the
drawing) and `screen.js` (the words around it). `core.js`, `data.js`, `ideas.js` and `app.js` are prototype only.

## The idea

Each piece of work in the period is a track across the days, and the people who worked on it lie on it as their
own coloured strands, as thick as their agents were busy. Where two people changed one file close together a grey
stitch joins their strands, a question from one session to another is a thread that ends in a dot where it was
answered and an open ring (or, when it waits for you, a black bar) where it was not, and an approval is a flag
standing on the strand. In the first second you see what the time went into and who carried it; the sentence above
says the same in words, and anything still waiting for you is the one black thing on the screen.

## Why this one: three ideas on the same week

`final/ideas-side-by-side.png`, `idea-a-1440.png`, `idea-b-1440.png`, `idea-c-1440.png` (and `idea-a-day`,
`idea-b-day`). All three show last week of payments-api, five people.

* **A, people on the clock.** A row per person over the week, as Team draws them. In the first second you see
  *who was busy when*. But Team already shows exactly that (13 days of beads), the rows look alike, and the
  question "what did the week go into" needs reading the small labels along each row. Collisions become long
  vertical lines between rows of people, not between pieces of work. Rejected: it repeats a screen that exists and
  does not answer the screen's question.
* **B, where it went.** People flow into pieces of work, work flows into files, bands as wide as hours. In the first
  second you see *proportions*: retry-timeouts is the big one. But time is gone: nobody can tell that the
  collision on config.rs was Tuesday afternoon, or that refund-emails finished Wednesday; questions and approvals have
  nowhere to stand; and the bands are a chart, not strands (the page has no filled areas, and a person's colour as
  a translucent band mixes into other colours where bands cross). Rejected.
* **C, tracks (kept).** In the first second you see the pieces of work as tracks, how long each ran, whose colour is
  on each and how thick, and the few places where something happened between two people. It keeps time (days
  across), keeps people (colours, same as everywhere), keeps the moments (stitches, threads, flags) where they
  happened, and reads as the project day does: same strands, same labels above, same grey hair.

Answering "what does the person see in the first second?": A answers "who was busy", B "what was big", C "what
the time went into, who carried it, and where it touched". C is the question asked.

## Where it is reached from

* **The project day.** Under "New session" and before "Earlier", a section "Before today" with two rows:
  Yesterday and Last week. Each row: the name and date on the left (17px, 600; 14px mid), a small drawing of the
  period 380px wide (each person's sittings as 3.2px strands on the period's clock, day gaps as `tm-gap`), and
  one sentence: "dana, eli and bob: 13 hours 20 in 3 pieces of work, the most in refund-emails." Below the rows,
  two links: "The week before", "Any day or week". The whole row is one button; its accessible name is the name,
  the date and the sentence, then "Open it". Picture: `entry-1440.png`, `entry-720.png`, `entry-400.png`. This
  replaces the draft "This week" link of `day.js` and the draft rows of `sum.js`.
* **A person on Team.** "Last week" link beside the person's name: opens this screen with scope = that person.
* **Team, all projects.** Opens with scope = all projects.
* From inside: a day name on the week axis opens that day; "All of last week" on a day opens its week.

## The screen, from top

1. **The bar** (`nav.cv-bar`, margin-top 26px): one sentence with its changeable words underlined, as the page's
   `D.pick`: "**Last week**, 14 to 20 December, in **payments-api**" (19px, the date mid). For a person:
   "…, for **bob**". The period choices are Today, Yesterday, This week, Last week; the scope choices are each
   project, "all projects", then each person ("you" for me). On the right (links, 15px, at least 24px tall, 44px
   under 560px): "The week before" / "The week after" (only when it is not in the future), on a day "The day before",
   "The day after", "All of last week"; and "Copy it as text". Under 900px the links go under the sentence.
   Pictures `pickp-1440.png`, `picks-1440.png` show the two choices open.
2. **The sentence** (`h1.tm-lede.cv-lede`, clamp(26px, 2.3vw, 34px); 24 to 30px under 900px). Ink part, then a
   grey part (`span`) of at most two sentences. Exact rules:
   * one piece of work holds at least a quarter of the hours: "Last week went mostly into retry-timeouts: 33 hours
     50, by you, bob and carol." For a day the subject is the day: "Thursday went mostly into …", "Today went …".
   * otherwise: "20 people worked 362 hours in payments-api last week, the most in faster-ci."
   * one person: "Only you worked in payments-api last week: 37 hours 50, most of it in retry-timeouts."; team of 1
     adds "Nobody else is in payments-api yet."
   * scope a person: "bob worked 36 hours 10 last week, in four pieces of work across payments-api and storefront."
     grey: "Most of it in ledger-export. bob drove in your retry-timeouts."
   * grey, stitches: "You and dana changed config.rs 29 minutes apart on Tuesday, and bob and eli did the same with
     Cargo.toml." or "…, and four more files were changed like that." (a day leaves out "on Tuesday").
   * grey, questions (only when there is no stitch sentence, and never what the black block says): "Three questions
     went between sessions; one has no answer."
   * grey, one person and an approval that did not run: "Your npm publish asked for an approval; nobody answered in
     5 minutes, so it did not run."
   * Names are written as people chose them, also at the start of a sentence ("bob worked …", "carol’s
     webhook-docs asked …"); "You"/"Your" is capitalised.
3. **What waits for you** (`tm-wait`, the page's black block, to the right of the sentence at 1440, under it below
   900px): only an unanswered question to one of my sessions. "carol’s webhook-docs asked your retry-timeouts on
   Thursday at 11:00: “Is 2 then 4 seconds the final schedule? I am writing it down.” It has no answer." Button
   "Answer carol" (the screen's one filled button) opens the message box of `messages`, to carol's session.
   When: "today at 10:05", "yesterday at 15:10", "on Thursday at 11:00", older "on Monday 14 December at 15:10".
   Measured: the button's bottom is at 277px at 1440x900, 417 at 720, 574 at 400.
4. **Notes** (15px mid, max 70ch), only when true: kept days cut the period ("This computer keeps what agents did
   for 14 days: nothing before 14:20 on Tuesday 8 December is left, so the week starts there."), or the period was
   cut at the event limit ("This period had more than 200 000 events. Huddle read them up to Thursday 14:10; what
   came after is not drawn.").
5. **The drawing** (margin-top 34px), described below; at 1440 the people column is on its right (310px wide, 56px
   gap; 260px when more than 9 people).
6. **Who worked how long** (under 900px only, as a heading and a grid of the people buttons).
7. **The key** (15px mid, max 78ch): "Each track is a piece of work: the sessions that share its name. A strand is
   a person in it, as thick as what their agent did; a thin one beside it watched, a fuller one drove, and a grey
   hair is a night or more when the work waited. A stitch joins two people who changed one file within 120
   minutes. A thread is a question from one session to another: a dot where it was answered, an open ring where it
   was not. A flag is a request for approval: a dot for yes, a cut for no, a ring for no answer." Parts that are
   not drawn are left out; "120" is `overlap_minutes`; for all projects it starts "Each track is a project".

## The drawing (`CV.stage`)

**Clock.** A week: seven day cells across the drawing width, Saturday and Sunday at 0.55 of a weekday when nothing
happened on them (full width when they hold work), a gap between days of 20px (12 under 900, 8 under 560) drawn as
`tm-gap`. Within each day only the hours that hold work, at least 9 of them (8:00 to 18:00 when empty). A day: the
hours from the first work to the last, at least 6; today ends at now, with the `tm-now` line and the time in
600 ink. Axis labels: day buttons "Mon 14" (14px mid; under 560px "M 14", weekend just "19"; the button is the
whole cell wide and 44px tall there), hours "09:00" on a day, the last one right-aligned at the edge. Days this
computer no longer keeps: label "Not kept" under the day name and a 1.5px mid line at `kept_from` down the drawing.

**Tracks.** One per piece of work: sessions with the same label in the scope (a person's scope: project + label;
all projects: one per project). Ordered by when they began; when a stitch or a question joins two tracks, the order
that keeps joined tracks next to each other wins at a small price per pair out of time order (8 tracks or fewer:
all orders tried; more: the later track is moved under the earlier). At most 10 tracks (8 under 900, 7 under 560);
the rest fold into one row "Two smaller pieces of work" with "webhook-docs and charge-states: 5 hours 10" (more than
three: "a, b and 4 more: …"), its strands at 0.6 thickness; pressing it shows them all
(`twenty-unfold-1440-full.png`).

Each track row, top to bottom:
* **name button** `.cv-tn` at the x where the track begins (pulled left so it fits): the label (18px 600 ink) and
  the task sentence (15px mid) on one line when it fits, else under it (max 390px, then as many lines as it takes;
  the row grows by them). Min height 24px (44 under 560px). Pressing it on a week opens the track (below); on a day
  opens the session.
* **lanes**, 20px under the name (16 under 560): one per person in it, largest first, 14px apart (10 under 560;
  18/13 on a day). A person's sittings (beats no more than 30 minutes apart on one day) are ribbons from
  `K.ribbon`, width = hair + (max − hair) · √(n / busiest) with n the beats smoothed over 3.2 steps (week) or 1.3
  steps (day); max 12px a week, 15px a day (8 / 11 under 560); hair 1.3px. Between sittings on one day: a 1.3px
  hair in the person's colour; across a night: grey hair `--life`. A guest (from `with`): a 2.2px strand under the
  host's while they watched, 0.52 of max while they drove. A track that began before the period: grey hair from
  the left edge to its first strand, and a cut mark (`cv-cut`) at the edge.
* **what it came to** `.cv-ct` (14px; names 600 ink, the rest mid), after the end of the last strand when it fits
  on one line ("bob 10 h 30. Ended Tuesday."), on two lines after it, or under the strands right-aligned to their
  end. A week says "Ended Tuesday." / "Went on into this week." / "Still going." / "Quiet since Friday."; a day
  says "Ended 17:02. Most changed: client.rs and config.rs." / "Went on the next day. …". When the period was cut:
  "Not read after Thu 14:10." Two files with one last part keep their folder (src/limit.rs and tests/limit.rs).

**Stitches** (from `overlaps`): a 1.5px mid curve with halo from (a.at on a's strand) to (b.at on b's strand),
knots `tm-knot` at both ends. Its file is named once, in mono 13.5px beside the curve where nothing else is (a
second stitch on the same file, and every stitch under 560px, is not named in the drawing: the sentence and the
ledger name it). The button for it (24px, 44 under 560) is on its later knot.

**Threads** (questions between sessions): the sender's colour, from a 2.8px dot on the sender's strand to 14px
later on the receiver's: a 4.6px dot in the answerer's colour if answered, a black bar 5x18 if it waits for me,
the page's open ring in the receiver's colour otherwise. Button on its end.

**Flags** (approval records of the period): a stem rising 12px from the asker's strand; on top a dot in the
colour of who said yes, a 2.6px black cut for a refusal, an open ring for no answer.

**What changed most** (`h3`, "What changed most, of 20 files"): the 5 files (4 under 560) changed most, each a row
30px tall across the clock with a 2px tick per change in the changer's colour, a pair of grey dots where a stitch
was; the file name in the people column (folder mid, name ink 500, "18 changes").

**People column** (1440): a button per person, most hours first: name (21px 600) and hours ("37 h 50", 16px mid),
under it the person's week as a 220x12 strip of their sittings (5px strands, day gaps), then where the hours went
("retry-timeouts, error-pages and charge-states", 15px mid). With more than 9 people: one line each, 16px, a
short strand of their colour before the name. The button follows the person (below).

## Every state

| State | Picture | What changes |
|---|---|---|
| Last week, 5 people | `week-*.png`, whole page `week-1440-full.png` | the main picture |
| This week so far | `thisweek-*` | only days up to today; today ends at now; live tracks "Still going." |
| A day | `day-*` (Thu 17) | hours across; "Ended 17:02", "Went on the next day" |
| Yesterday | `yesterday-*` | as a day |
| Today, live | `today-*` | now line, "Still going.", waits block says "today at 10:05" |
| A quiet day | `quiet-*` (Sun 20) | one 40-minute track, one flag; grey says nobody answered the approval |
| Nobody worked | `none-*` (Sat 19) | "Nobody worked in payments-api on Saturday." grey "As far as this computer knows: it was on, and no session sent anything." The day as one grey hair between the last work before (a strand stub in that person's colour, button "Friday 17:40 / faster-ci ended, eli", opens that day) and the first after ("Sunday 14:40 / charge-states began, you"). |
| Not kept at all | `notkept-*` (week of 30 Nov) | "Huddle on this computer does not know what the week of 30 November came to." grey "It keeps what agents did for 14 days, and that week ended 15 days ago." A ruler of the last six weeks: grey hair, the kept days as a 5px strand in my colour from a cut mark to Today, "Kept: 14 days" above its end, the week asked for as an open ring on the hair with its name under it. "What agents did is kept only on each computer, never sent to another one, so no teammate’s Huddle can fill this in either. Keep more days" (opens This computer, the keep setting). No "Copy it as text". |
| Partly kept | `partial-*` (week of 7 Dec) | Mon and Tue morning "Not kept", the kept line, the note; tracks start at the line with a cut mark |
| Team of 1 | `solo-*` | "Only you …", "Nobody else is in payments-api yet." |
| Team of 20 | `twenty-*`, `twenty-unfold-*` | the fold row; one-line people list with colour marks; stitches named once |
| A person, all projects | `person-*` (bob) | tracks are project + label; people column lists who shared that work |
| All projects | `all-*` | tracks are projects |
| Following a person | `focus-*`, `focus-day-*` | others' strands and ticks at 0.16; the person's path drawn through their tracks in time order |
| A track opened | `unfold-*` | each session its own lane, each guest one lane; "Your Claude Code on alice-laptop, 35 prompts. Open"; "bob drove, Tuesday and Thursday"; "carol watched, Wednesday" |
| A stitch opened | `stitch-*` | room opens under the lower track: "src/config.rs / dana changed it on Tuesday 15 December at 14:02, in refund-emails. / You changed it at 14:31, in retry-timeouts: 29 minutes later. / See both changes · Close" |
| A question opened | `ask-*` (no answer), `askd-*` (answered) | sender, receiver, when, the words (17px), the answer or "No answer yet." (600); "Answer carol" outlined (the black one stays the only filled button) |
| An approval opened | `approval-*` | "bob’s agent in rate-limits, on Monday 14 December at 12:40, asked to run / rm -rf target/ / You refused it: “Use cargo clean.” / The record of approvals · Close" |
| Choosing days / scope | `pickp-*`, `picks-*` | the page's `D.pick` options inline |
| Copied | `copied-*` | the link reads "Copied" in ink for 2 s; screen reader hears "Copied: what it came to, as text." |
| Reading | `loading-*` | "Reading last week from what this computer keeps." (mid) and the empty clock; nothing moves |
| Older Huddle | `older-*` | "This Huddle cannot sum up a week yet." "Huddle on this computer is older than this page. It updates by itself, and then this page shows what the week came to." (when `/api/sum` is 404) |
| Event limit | `cut-*` | the note; a line at the cut labelled "Not read after 14:10"; nothing after it |
| Entry on the project day | `entry-*` | above |
| Motion | `motion-*.png` | frames, below |

Undone: every opening has its way back in place: the same name, day, person or mark pressed again closes it, as do
Close and Escape; a period step has its opposite link; the scope and period words choose again.

## Data: what is there and what is new

From `/api/sum` as the builder has it (`sum.rs`): `from`, `to`, `now`, `step`, `kept_from`, `keep_days`,
`overlap_minutes`, `cut`, `people[].sessions[]` with `id, machine, label, agent, first, last, ended, prompts,
beats [[t,n]]`, `edited`, `files[]` with `by` and `at [[t,person]]`, `files_changed`, `overlaps[]` with
`file, at, a{person,label}, b{person,label}`, `asked[]` (approval records with `answer`, `by`, `note`).

New, marked NEW in the prototype's `data.js`:
1. **NEW `sessions[].text`**: the task sentence the session was started with (the project day already shows it).
2. **NEW `sessions[].with[]`**: `{person, from, to, drove}` for each person who was in the live session, from the
   live-session join and drive events. Without it, guests are not drawn and "drove" is not said.
3. **NEW `overlaps[].a.at`, `overlaps[].b.at`**: the time of each side's change (today only `at`).
4. **NEW `messages[]`** between sessions in the period: `{at, from{person,label}, to{person,label}, body (first
   200 chars, text), held, answer{at, person, body} | null}` from the message store (`reply_to`).
5. **NEW scope**: `GET /api/sum?person=bob` (all projects that person was in) and `?all=1` (every project; tracks
   per project). Both read only what this computer keeps.
6. **NEW `sessions[].next`**: the first beat after `to`, so a track can say "Went on the next day" (or ask for one
   step more than the period).
7. On 404 from `/api/sum`, the "older Huddle" state.

Every mark is from these: strand width from `beats`; sittings from `beats` 30 minutes apart; hours are the union
of a person's sittings (plus `with` spans); stitches from `overlaps`; threads from `messages`; flags from `asked`;
ticks from `files[].at`; the cut from `cut`; the not-kept line from `kept_from`. Everything from people and
agents is text through `h()`; nothing is HTML.

## Keyboard and screen reader

Tab order (measured, 35 stops on the main picture): the two pick words, the step links, "Copy it as text", the
black block's button, the seven day buttons ("Open Monday 14 December"), the track names, the stitches, threads
and flags (in that order, each in time order), the people. Names read aloud are whole sentences, for example
"rate-limits, Limit each customer to ten calls a second. bob 10 hours 30. Ended Tue 12:40. Most changed:
src/limit.rs and tests/limit.rs. Show its sessions"; "src/config.rs: changed by dana in refund-emails at Tue 14:02,
and by you in retry-timeouts at 14:31. Show both"; "carol: 6 hours 20, in webhook-docs and retry-timeouts. Follow
carol". The drawing's svg is `aria-hidden`; every mark has a button. Track buttons carry `aria-expanded`, people
buttons `aria-pressed`. An opened mark is a `role=group` with a name ("Two changes to one file"), focus moves into
it, Escape and Close close it and return focus to the mark. Changes are said through `#tell`: "Opening Thursday 17
December.", "Following bob.", "Copied: what it came to, as text." Focus is drawn by the page's own rule.

## Motion (none with reduced motion; nothing moves while idle)

* **First sight** (`motion-first.png`): the ink is revealed left to right by a clip, 900ms
  cubic-bezier(.16,1,.3,1), 120ms delay; names and words fade in over 420ms from 700ms.
* **A day from the week** (`motion-zoom.png`): the day's column widens into the whole drawing: the new svg starts
  at the old cell's x and scale and goes to full, 520ms, opacity .35 to 1; words fade in from 380ms.
* **A week or day before/after** (`motion-step.png`): the drawing slides 48px from the side it comes from and
  fades in, 320ms.
* **Following a person** (`motion-focus.png`): others step back to 0.16 in 160ms; the path draws in with
  `D.drawIn`.
* **Opening a track** (`motion-unfold.png`): the opened track settles from 6px above in 420ms; session words fade
  in from 220ms. **Opening a mark** (`motion-open.png`): the rows below are drawn where they now are; the words
  fade and rise 6px in 180ms.
* **Copied**: the word changes; no movement.

## Measured (`work/measure.js`, every state at 1440, 720, 400, and dark)

87 views: no text over text, no text touching a strand, no sideways scroll, every text 4.5:1 or more against what is
behind it, every target 24px or more (44 under 560px; inline links in sentences are exempt), the main action above
the fold at 1440x900 (bottom 277px). 200% zoom of 1440 is the 720 view; 400 is past 300%. Cover sheets:
`final/cover-sheet-week.png` (beside 11-project-people), `-person` (08-person), `-all` (07-team), `-notkept`
(09-this-computer), `-unfold` (12-guest-arrives), `-today`.

## Rejected along the way

* A detail box laid over the drawing: it hid tracks and cut words in half. Replaced by room opened under the track.
* Naming every stitch's file and minutes in the drawing: five copies of "src/config.rs" in a team of 20. The file is
  named once; minutes are in the sentence and in the opened mark.
* "Ended 00:00" for work that went on past midnight: it says "Went on the next day".
* A list of statuses per track ("3 sessions, 2 people, 14 files"): the strands already say it.
* Showing the people column beside the ledger when the drawing is short: they collided; the ledger now starts under
  the column.
