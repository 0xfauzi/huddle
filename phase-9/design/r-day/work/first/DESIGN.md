# The project day

For the builder of the Project level of the page (today `day.js`, `page.js` `platform`). The prototype is
`proto/index.html?s=STATE&theme=light|dark`. It loads the page's own `page.css`, `draw.js`, `clock.js` and fonts,
unchanged, plus `core.js` (a shim of `HUD.core`), `data.js` (the sample day), `rday.js` (the drawing, meant to move
over as it is), `app.js` (the prototype's state machine) and `day.css` (the `dy-` rules, meant to be appended to
`page.css`). Every picture in `final/` is at device scale 2 and named `STATE-WIDTH[-dark][-full].png`.

## The idea, in three sentences

1. A project's day is one clock that ends at now, with one strand per session; running sessions are drawn large,
   in the order of what waits for you, and everything that ended today is folded small into one band beneath them.
2. What waits for you is a black bar on its strand, and the same row carries at its right the words and the one
   filled button that answers it; nothing else on the screen is black.
3. Who is on what is read off the strands themselves: a live session is a braid of the people in it, a message is
   a thread between two strands, a file two sessions change is a stitch with its name; yesterday and the week below
   are the cover's own sums, with the cover's sentences, so this page and the cover are one family.

## What the person sees, in order

| Second | What | How it is made to come first |
| --- | --- | --- |
| 0 to 1 | What waits for me | The lede opens with "Three things wait for you." in ink. The rows with a wait come first. Each has a black bar on its strand and a 3 px black rule in front of its words. The first of them carries the only filled button on the screen. |
| 1 to 4 | Who is on what, and what collides | The rest of the lede in ink: "bob and carol are in retry-timeouts with you; bob and eli both change ci.yml." The braid of retry-timeouts shows bob and carol as lanes under the host, with their names at their join dots. The stitch between deploy-fix and faster-ci carries `.github/workflows/ci.yml` (folder grey, file name ink). |
| 4 to 10 | The rest | The lede's grey tail ("dana has been away since 11:40; 11 sessions ended."), the other running rows, the new-session row, the Ended today band, then yesterday and last week. |

At 1440x900 the three waits and their buttons are all above the fold (`busy-1440.png`). The main action, "Open the
window", sits at y=375.

## The drawing

All measures are CSS px at 1440 unless stated otherwise.

### The clock
* One clock for the whole page: `K.make(0, nowX, {now, hist:0, t0})`. `t0` is the first start of the day less 10
  minutes, floored to the whole hour, and at least two hours before now. Labels come from `K.axis`: whole hours in
  mid grey, and now in ink 600 (`14:20`).
* `nowX = width - rightW - 48`, with `rightW = min(400, 28% of width)` when the width is 1000 or more. Under 1000
  there is no right column: `nowX = width - 4`, and each row's words go under its strand.
* Hour lines `.dy-hr` (1 px `--rule`). Now is `.tm-now` (the page's own), drawn from the first row to the end of
  the Ended today band.

### A running session (one row)
* **Strand**: `K.ribbon` of the session's activity (`beats`, from `/api/view` turns). Base 6 px (5 at 720 and 400),
  swelling by up to 8 px (6) where the agent worked. The colour is the person's (`D.col`).
* **After a question or an approval** the strand goes thin (2.4 px) to now: it waits.
* **Away** (`last_seen` older than the presence window): the strand ends where Huddle last saw it, in an open ring
  (`D.ring`, r 4.6). A grey hair (`--life`, 1.4 px) runs from there to now. Words: "dana away since 11:40" and
  "dana-desktop is offline. Huddle has seen nothing of this session since."
* **Live with guests** (a braid): the driver is lane 0 at full weight. Each guest lane is 16 px under it, 2.6 px,
  in the guest's colour, starting at their join time with a 3 px dot. The guest's name is right-aligned just left of
  that dot (14 px). At a driver change the lanes swap with an eased S over 22 px (bob drives from 13:25 in the
  sample).
* **Name and intent**: a button `.dy-tn`. Name 19 px 600 ink, intent 15/21 mid, at most 420 wide.
  * When the morning leaves room (at least 200 px; 150 at 400), the label stands right-aligned **before** the
    strand's start, on its line, so the words lead into the strand.
  * Otherwise it stands above the strand. No label is ever crossed by a strand or a thread: labels sit where no
    strand is, and threads have a `--bg` halo.
* **Black bar**: 4 px wide, from 6 px above the strand to 6 px below it. For a held message it spans the whole
  braid, and the message thread ends on it. It is drawn at the time of the wait (`at`).
* **Leader**: when a row's words cannot stand level with its strand (the words above them are taller), a 1.3 px
  `--bar` curve runs from the strand's end at now to the first line of its words.

### The right column (1440), or under the strand (720, 400)
The words of each row flow down the column as near their row as the words above allow. A row moves down only when
its words would drift more than 40 px below it.

| Row kind | Words |
| --- | --- |
| Approval | **"bob's Claude Code waits for your yes to run"** / `git push origin deploy-fix` (mono 16) / "Asked at 14:16. Refused at 14:25 if no one answers." / [Open the window] [Refuse] |
| Question | **"Your Claude asks you, since 14:12"** / the question as a quote (17/24, 500) / a field "Your answer" on the same line as [Answer] [Say no] |
| Held | **"dana's Codex wrote to retry-timeouts at 10:25. It is held for you."** / [Read it] |
| Live, mine | "**You** host, **bob** drives since 13:25 and **carol** watches since 10:12." / Write to Claude  Open |
| Someone else's | "**eli** runs Claude Code since 11:50" / Write to eli's Claude  Ask to join |
| Away | "**dana** away since 11:40" / "dana-desktop is offline. Huddle has seen nothing of this session since." |

At 720 and 400 a stitch is not drawn across the words between two rows. Instead each strand gets a short stitch mark
at the time, and the row's words get a line: "`ci.yml` is changed here and in eli's faster-ci too, 13:31 and 13:48."
A message between two rows becomes two short ends (leaving, arriving) for the same reason.

### Messages and stitches
* **Message thread** (only messages of my own sessions, as the API gives them): 1.6 px in the sender's colour,
  from 22 px before the time on the sender's strand to the time on the receiver's strand. It ends in a 3 px dot
  when given, or on the black bar when held.
* **Stitch** (`overlaps[]`): a 1.3 px ink line between the two strands at the later change, with a 3.4 px dot at
  each end. The file name is mono 14: the folder in mid grey and the base name in ink. It is placed where it
  clears every other label; when it cannot, it is left out and the row's words carry it.
* A stitch or thread that touches a session that has **ended** is drawn only while one of its two sessions is
  pointed at or focused (`.dy-e`, opacity 0 to 1 in 160 ms). This keeps the morning quiet.

### Starting a new session (in the drawing)
* At the bottom of the running rows there is an open ring in my colour at now, r 5.2: the session that is not
  yet. To its left, right-aligned, is the line "New session" (19/600) and "Start [Claude Code] in
  [~/code/payments]." The two picks are the page's `.pick`.
* In the right column: "Live from the start, so that bob, carol, dana and eli can join. It runs on this computer
  and uses your plan." and [Start it]. Start it is filled only when nothing waits for me.
* **Folders** (`new-folders`): the folder pick opens, in the drawing itself, one hair per folder this project uses
  (`/api/folders`). Each hair carries today's runs in my colour (5 px, at 45% when the folder is not chosen). The
  folder name (mono 15) and "4 sessions today" (14) sit above its hair. The chosen folder's hair curves up into the
  open ring at now. Under the list is "Or type the full path". At 720 and 400 the list starts under the words.
* **Code** (`new-code`): the page's `D.wcode('Q5NA', …)` with "It shows the folder, that Claude Code asks before it
  changes anything, and who may join." and [Cancel].
* **Started** (`new-started`): the ring becomes a strand from now (it draws in), labelled "new session" / "Nothing
  asked yet.". Words: "It runs in ~/code/payments, live from the start." / Open it  Stop it.

### Writing to a session (in the drawing)
* "Write to eli's Claude" opens a field in that row's words (`write`). A 1.8 px curve in my colour draws in from
  the field to the strand's end at now, and ends in an open ring: not yet given. The button reads [Send], filled
  (the wait buttons lose their fill while writing), then [Cancel]. Under them: "Sent as you. eli sees it with the
  session."
* **Sent** (`write-sent`): the ring fills to a dot. Words: "Given to eli's Claude at 14:21." then the text in grey,
  then "Write again".
* **Held by them** (`write-held`): the ring stays open. Words: "Sent at 14:21. eli holds what teammates write, so it
  waits for eli."

### Ended today
* A band titled "Ended today" (16/600). Each ended session is a 3.4 px bead strand at its true time on the same
  clock, packed into lanes 26 px apart (24 at 720 and 400), in the person's colour.
* The label (14/22, 500, mid) comes after the bead. When that would leave the page it comes before the bead, so
  nothing is cut at 400.
* Each label is a button. Pointing at it lifts its stitches and threads (see above).
* In the right column, the day's sum in the cover's words: "**11 sessions ended**, 11 h 35 of agents' work. Most
  changed: csv.rs." / "What today came to", which opens the cover's day sum (`/api/sum?from=today`).

### Yesterday and last week
Two columns under a rule (one column under 1000). Each is the cover's drawing small: yesterday's sessions as beads
on its own clock, and the week as seven day columns of per-person beads. Each has the cover's own sentence,
unchanged ("Monday went mostly into retry-timeouts: 6 hours 40, by you and bob. carol and eli changed Cargo.toml 40
minutes apart.") and the link "What Monday came to" / "What last week came to". Only this project's sessions are
counted. The real page today lists other projects' sessions under Earlier, which is a bug.

### The head of the page
* Project list: the current project in ink, the others mid. A project where something waits for me carries a 3 px
  black rule and "1 for you" (14/600 ink). A project with nothing today carries "quiet" (14 mid). Then "New project".
* Day line: "**Today**, 22 December, with [swatch] **bob**, [swatch] **carol**, [swatch] **dana** and [swatch]
  **eli**", then the steps "Yesterday", "Last week", "People and rules" at its right.
* Lede `.dy-lede`: clamp(23px, 2.2vw, 32px)/1.16, at most 34em wide.
  * The ink part is the count of waits, then live sessions with me, then running collisions.
  * The grey part is who is away, then others working (by name when two or fewer, else "4 other sessions run"),
    then "11 sessions ended."
  * Names are never capitalised.

## States

Each state is at 1440 (and `-dark`), and at 720 and 400 as `-full`.

| State | Picture | What changes |
| --- | --- | --- |
| Busy day | `busy-*` (also `busy-1440-full`, `busy-720-dark-full`, `busy-400-dark-full`) | 16 sessions, 5 people, 3 repositories, one live braid with two guests, a held message, a question, an approval, two collisions (ci.yml running, config.rs with an away session). |
| Pointing at a session | `focus-*` | Everything else drops to 25%, and the session's stitches, threads and words stay. Pointing at an ended label also shows its hidden stitches. |
| Approve: code | `approve-code-*` | "Open the window" becomes the code K7QM (`D.wcode`, 44 px), "Type this code into the window Huddle opened." "It shows the command in full." [Cancel]. |
| Approve: done | `approve-done-*` | The bar becomes a dot in my colour. The words become "You said yes at 14:21. bob's Claude Code ran git push." The lede counts "Two things wait". The approval's row keeps its place (rows do not reorder while the page is open). |
| Refusing | `refusing-*` | A field "A note for bob's Claude Code", then [Refuse] filled and [Keep it waiting]. |
| Refused | `refused-*` | The bar becomes a cut mark (a 1.6 px slash). "You refused at 14:21. bob's Claude Code got your note." |
| Answering | `answer-*` | The question's [Answer] is the filled one while typing. |
| Answered | `answered-*` | "You answered at 14:21. Claude goes on." The strand is no longer thin after the dot. |
| Held: read | `held-read-*` | The message as a quote, "From refund-emails, on dana's computer.", [Pass it on] [Refuse]. |
| Held: passed | `held-passed-*` | The thread now ends in a dot on the braid. "Given to Claude at 14:21." |
| Held: refused | `held-refused-*` | A cut mark. "Refused at 14:21. Claude never sees it." |
| Writing | `write-*`, `write-sent-*`, `write-held-*` | See "Writing to a session". |
| A stitch named | `stitch-*` | The ci.yml stitch is chosen. The title of its label reads "ci.yml: deploy-fix and faster-ci both changed it, 13:31 and 13:48". |
| New session | `new-folders-*`, `new-code-*`, `new-started-*` | See "Starting a new session". |
| A session ends while open | `ends-*` | faster-ci folds into the Ended today band (motion below). Its stitch with deploy-fix becomes a hidden `.dy-e`. The lede drops "both change ci.yml". |
| Someone joins | `joined-*` | eli's lane draws in under the braid from 14:18. "…, carol watches since 10:12 and eli watches since 14:18." |
| Quiet day | `quiet-*` | Two ended sessions and a message. The lede is grey only: "2 sessions ended." Start it is filled (nothing waits). |
| One short session | `one-*` | release-script from 14:14, a stub of a strand. The clock still spans two hours, so a short session is short. |
| Nothing yet today | `none-*` | "Nothing has run in payments-api today. Yesterday bob and you worked here; what it came to is below." Only the new-session ring and Start it (filled). |
| A new project | `fresh-*` | "Nothing has run in payments-api yet." / "Start an agent in one of its folders, here or on your computer, and its session shows here as it runs." No yesterday or week. |
| Another project | `store-*` | storefront: 3 people, 2 running, 3 ended, nothing waits. Its "1 for you" mark moves to payments-api in the list. |
| Many (34) | `crowd-*` | 8 running and 26 ended; the band packs into 9 lanes. The lede's grey part reads "4 other sessions run". |
| Long names | `long-*` | A 59-character name and a three-line intent. The label goes above the strand and wraps at 560. |
| Three ideas | `ideaA-1440`, `ideaB-1440`, `ideaC-1440` | See "What was rejected". |
| Motion | `motion-held-passed-{40,140,320}ms`, `motion-new-start-*` | Frames of the two main changes. |
| Next to the approved picture | `sheet-busy-beside-11-project-people.png` | |

Yesterday and last week are in every `-full` picture, under the day.

## Data: what is drawn from where

| Mark | Source |
| --- | --- |
| Rows, strands, start, end, away | `GET /api/view` `sessions[]`: `id, label, intent, person, agent, repo, start, end, last_seen, live, guests{person:joined}, drivers[[person,since]]` |
| Swellings | the session's turns (`turns[].at`) as `beats` |
| Black bars and wait words | `waits[]` of kind `approval` (`command, by, at, deadline`), `question` (`text, at`) and `held` (`from, text, at`). A `gate` wait is drawn as an approval without a command. |
| Threads | `messages[]` of my own sessions: `from, to, at, state` (given or held) |
| Stitches | `overlaps[]`: `{file, session, person, at}` on each side, paired into `{a, b, file, ta, tb}` |
| Folder hairs | `GET /api/folders` with `today: [[start,end]]` and `n` |
| Ended sum, yesterday, week | `GET /api/sum` (the cover's model). The words are the cover's, unchanged. |
| Project list marks | `GET /api/projects` plus the per-project wait count from `/api/view` |

Acts (the page API):
* An approval is opened with `viewAct {act:'approval', id}`, which returns the window code. It is refused with
  `/api/approvals/refuse {id, note}`.
* A question is answered with `viewAct {act:'answer', id, approve:true, note}`. "Say no" sends `approve:false`.
  The note is the answer. The built page shows Approve/Deny for a question today; it must show a field.
* A held message is passed or refused with `{act:'held', id, pass}`.
* A new session is `POST /api/sessions/new {folder, agent}`, which returns the confirm code.

## Keyboard and screen reader
* Reading order is the visual order: the project list, the day line and steps, the lede (an `h2`, `tabindex=-1`,
  focused after a project change), then per row: the name button, then its words and buttons. Then the new
  session, the Ended today labels and the sums.
* Each name button's accessible name is "deploy-fix. Make the deploy script stop at the first error. bob runs
  Claude Code since 12:40." An ended label reads "csv-columns, bob's, 10:00 to 11:15. …". A stitch label reads as
  its title.
* Focus on a name or label does what pointing does (the dimming). Enter opens the session. Escape cancels a field
  being written (write, refusing note, answer) and puts focus back on the button that opened it.
* After an act the polite status `#tell` says what happened: "Done.", "Refused.", "Given to eli's Claude at 14:21.",
  "Sent. It waits for eli." Focus moves to the row's new first link, never to the top.
* The drawing is `aria-hidden`; everything in it is said in the words.

## Measures, checked by script
`work/measure.js` runs the prototype in a browser for every state at 1440, 720 and 400 and reports:
* text boxes that overlap;
* sideways scroll;
* text under 14 px;
* targets under 24 px (44 at 400);
* more than one filled button.

All 81 runs pass. `work/contrast.js`: the lowest text contrast is 6.04:1 light and 7.54:1 dark (mid grey on the
page). At 400, links, labels and picks keep their place and grow a 44 px hit area with padding and a negative
margin. The 200% zoom check is the 720 set: a 1440 window at 200% lays out at 720 CSS px, and those pictures are
taken at scale 2.

## Motion
Nothing moves while idle. Everything below is off under `prefers-reduced-motion` (the pictures are taken with it
on).
* **Rows move** (a wait resolved, a session ended, a row added): FLIP. Each word block and label goes from where it
  was to where it is in 340 ms `cubic-bezier(.2,.7,.2,1)`. New marks fade in over 260 ms. Threads and stitches are
  redrawn, not moved: they fade in.
* **A bar resolved**: the bar is replaced by the dot or cut mark (fade 260 ms). The black rule of the words goes,
  and the block shortens with the rows below following by FLIP.
* **Someone joins**: their lane draws in from the join dot (`D.drawIn`).
* **A session starts**: the ring's strand draws in from now. The new row's words fade in.
* **A session ends**: its strand fades out of the running rows while its bead fades into its lane in Ended today,
  and the rows below slide up.
* **Writing**: the curve from the field to the strand draws in (`D.drawIn`). On Sent the ring fills.

## What was rejected, and why
* **B, one strand per person** (`ideaB-1440.png`): the Team drawing cut to one project. In the first second it
  shows five people and their busy mornings. But a person's two sessions overlap on one line. The live session
  has to be pulled across lines, so the braid is tangled with everyone's morning. The waits belong to people
  rather than to the strand that waits, so the black bar and its words are far apart. The stitches cross every
  line. It answers "who" first and "what waits" third.
* **C, a bent clock** (`ideaC-1440.png`): the last hour and a half as wide as the whole morning, so running work
  is large. In the first second it shows the present well. But one clock that is not even breaks the family with
  the cover and the Team view, where a minute is a minute everywhere. A short session from 13:30 looks longer than
  a long one from 9:00. The hour labels crowd at the knee, and the morning's collisions are pressed into a few
  pixels. The idea kept from it: running rows large and ended work folded small, which A does with one even clock.
* **Waits in a list above the drawing** (the real page today): the approval fell below the fold at 1440x900, and
  a wait was read apart from the strand it stops. A puts the bar and its words on one row.
* **Labels above every strand** (an earlier A): threads and stitches crossed them, and the morning stayed empty.
  The "before" labels use the empty morning for words.
* **Ordering rows by start**: the order would change what is first in the first second each time. The rows are
  ordered by waits once when the page opens, and do not reorder while it is open; what moves is said, not jumped.

## Open questions for the builder
* At 720 and 400, a stitch between two running rows has its name only in the words. A second picture would be
  needed if the stitch itself must carry the name there.
* A hidden stitch label in the ended band, once focused, can sit on an ended label (`src/db.rs` over
  `schema-check`). It shows only while focused, but it should be placed clear of the ended labels.
