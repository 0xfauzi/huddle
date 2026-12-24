READY 2026-12-22 21:48 UTC

# Sessions that are not live: hosting, waiting words, the wheel, halts, left-over processes, following

For the builder of `src/web/follow.js` (now one line, waiting for this). Everything here is drawn in
`proto/` with the page's own `page.css`, `draw.js`, `clock.js` and fonts, so the code moves over: `proto/s.js` is the
screens (`HUD.sess`), `proto/s.css` the few rules they add (all `sx-`). Open `proto/index.html?s=<state>` (add
`&theme=dark`); the states are listed below and in `states.txt`. The first version and its judgement are in
`judged/` and `JUDGED.md`: do not build from them.

Pictures: `final/<state>-<1440|720|400>[-dark].png` for every state (54 states, 324 pictures, taken at twice the pixels);
`final/motion-*.png` for every change that moves; `final/sessions-sheet-*.png` beside the approved pictures at the same
width.

## The idea

The Session level as 12-guest-arrives draws it, and nothing new beside it. A session that is not live is still a
session: its turns as columns (who asked, when, the question, what came of it), under them the braid of the people in it
(the wheel is the top lane; whoever holds it lies thick there), under that the files each turn changed. Everything this
lane adds is a mark on that drawing at its minute, and, where it needs you, the approved black-rule wait at the top
right with one filled button:

- a teammate's suggestion, or the prompt of someone you let drive, is the **held message** of 07-team: a curve from their
  lane that lands on the agent's strand, with a **black bar** there while it waits for you. Copied in: the curve stays in
  their colour and ends in a dot. Dropped, or dropped by itself after 15 minutes: the curve turns grey and touches the
  strand with nothing on it.
- **lending the wheel** swaps lanes with an S (the lent person's strand becomes the thick top lane), and past now only
  what is promised is drawn: a **hollow band** in their colour to the minute the wheel comes back ("until 15:05").
  Taking it back swaps back at once and the band shrinks away.
- a **halt** (Claude Code after a take-back) is a black bar at the end of the thick stretch, and the strand goes on as a
  hair while it stands still. Let go on: the bar turns grey, the strand thickens again; the thin stretch stays.
- a **restart** is a fine full-height line named once ("Huddle started again 14:28"); a **process left over** goes on
  past it as a black line (black: it waits for you) to a black bar at now. Ended: a grey line ending in a grey dot. Left
  running: a grey line to an open ring.
- **following in full**: the turns before you followed are grey columns that say what was done, not what was said
  ("7 tool calls, in templates/502.html, src/errors.rs"), under a rule "Before you followed: what Claude Code did, not
  what was said"; the turn since then is the big column, with its steps as they happen (time, tool, target, output). Your
  lane starts with an open ring at the minute you began, and your colour runs up from it, as where you joined on 12.
- on the **project day** (approved 11), the session line says it in words ("hosted since 13:40. bob drives until 15:05."),
  the people in it join under the strand, and a black bar at the strand's end says something waits; the same wait as on
  the Session level stands at the top right.

## Geometry (1440; the numbers are in `sessView`)

- Page padding as `#p9`. Right column `RW = clamp(300, 25.7% of the content, 356)`, 44 px gap; at 1100 and under there is no
  right column (see Narrow).
- File gutter `FG` 118 (104 at 720, 58 at 400): grey folder, bold name, as on 12.
- Columns: the last turn is the open one, at least `max(290, 34%)` of the drawing; earlier turns get 205 px each, and fold
  into "Two earlier turns" (name and time per line, `Unfold them`) when they would get less. A column spans from its turn
  to the next; the open one ends at now. Columns are bottom-aligned on the braid (as on 12), except in the follow view,
  where they hang from the rule.
- Past now: 36 px, or 140 when a band is drawn (wheel lent, or the lending previewed).
- Braid: first lane 62 px under the columns; lanes 30 px apart; the thick strand 15 px (13 at 720, 11 at 400), the thin
  3.2 (2.6 at 400); the S takes 22 px either side of the minute (14 at 400). Names right-aligned 12 px before where each
  lane begins; the host's at the gutter.
- Files: 44 px under the last lane, 52 px a row, at most 5 rows then "and 2 more"; in each column a short stack of 2.6 px
  butt-ended lines, one per change, in the colour of who asked (grey for turns seen only as events). Never dashes.
- The right column: what is true now (bold sentence, grey sentence) or what waits (black rule, header line "carol
  suggests, 14:16", the words in 19 px, the buttons, one grey line); under it, the people, each row level with where
  their lane is at now (pushed down by real height when two would touch), with one link where there is something to do.

## Marks (all in `tm-` classes the page has, or `sx-` in s.css)

| Mark | Means | Drawn |
|---|---|---|
| thick strand, top lane | who holds the wheel | `tm-s tm-drv` ribbon, 15 px |
| thin strand | in the session | `tm-s` ribbon, 3.2 px |
| open ring | expected: may join, not reached, followed from here | `tm-ring` |
| grey hair | known and quiet: may join (hosted), no news from a computer | `sx-hair sx-life` |
| fine white cut in the thick strand | a new turn | `tm-turn` |
| cut across a strand | a limit: left, stopped, agent ended | `tm-cut` |
| curve + black bar | words that wait for you | `tm-msg` + `tm-halo` + `tm-blk` 5 x (BG+14) |
| curve + dot | words copied in | `tm-msg` + `tm-dot` |
| grey curve | words dropped (by you, by themselves, by a take-back) | `tm-msg` in `--dot` |
| open ring on the strand | your own words, sent, not yet taken (guest's view) | `tm-ring` |
| hollow band past now | the wheel promised until a minute | `sx-band`, `--bg` fill, 1.6 px stroke in their colour |
| black bar at the end of the thick | a halt | `tm-blk`; grey (`--dot`) once let go on |
| full-height fine line | Huddle started again | `sx-rst` |
| black line past the restart | a process left over, waiting for you | `sx-blk` |

Text never stands on a strand; the restart is named above the braid, the band's minute above the band.

## States: what Huddle says, what the page shows, what each action does

Daemon names are from `docs/page-api.md` in the builder's tree (`GET /api/hosting`, `/api/follow`, the routes under it).
"Window" means Huddle's own window with the four-character code (`D.wcode`); everything that gives more rights goes
through it; taking back is at once. Times are sample data.

### Hosting (the host, alice)

| State | Data | Shown | Action |
|---|---|---|---|
| `offer` | session in `hostable`, `may_join` has bob, carol | status "Only you see refund-emails in full." + why; bob and carol as open rings at now in their lanes ("may join, until 17:00") | `Host refund-emails` (the one filled button) |
| `offer-code` | `{confirm}` from `POST /api/host` | the window's code K7QM with what it allows; `Hide the code` | confirmed in the window: `hosted` |
| `offer-none` | `may_join` empty | the sentence says nobody may watch your sessions in full, and offers it with a pick of who | `Let them` (the grant flow the page has) |
| `offer-nowin` | `why: no-window` | calm wait (grey rule): Huddle cannot open its window here, so it cannot host; why | none |
| `offer-windows` | `window.left == 0`, `next_in_ms` | the button drawn not possible, with "opened three times in ten minutes. It can open again at 13:46, eight minutes from now." | none until then |
| `hosted` | `hosted[]` with `since`, `ends.page_closed_ms` | grey hairs draw in from 13:40 to the rings; status says it lasts while a Huddle page is open here (30 s) | `Stop hosting` link in your row |
| `joined` | `guests[]` | the guest's ring at 13:52 and their thin lane | `Let carol drive` in their row |
| `waits` | `waiting[0]` (suggestion) | curve + black bar at 14:16; the words top right with `Copy for Codex` (filled) and `Drop`; "It drops by itself at 14:31 if you do nothing. carol is told either way." (`expires_at`) | copy: `POST /api/host/copy` gives the text to paste; drop: `/api/host/drop` |
| `waits-many` | 3 waiting | three bars; three blocks, oldest first, "1 of 3"; only the first has the filled button | as above |
| `eight` | 8 waiting (the most) | eight bars; the first block, then a calm block: "Eight is as many as wait at once: what bob or carol sends now is refused, and they are told." `Show all eight` | as above |
| `copied` | receipt `released` | bar out, dot in; calm block "Copied. Paste it into Codex." + it is framed as carol's | none |
| `copied-turn` | next turn's prompt arrives | a new column rises: "carol 14:22, suggested" | none |
| `dropped` | receipt `ignored` | bar out, curve grey; "Dropped. Nothing of it reached Codex." | none |
| `expired` | receipt `dropped` (waited too long) | curve grey; "It dropped by itself at 14:31, after 15 minutes." | none |
| `stopped` / `ended-page` / `ended-restart` / `ended-agent` | hosting gone (`said`, page closed 30 s, restart, agent ended) | guests' lanes end in cuts at 14:29; people in the list turn grey; the sentence names the cause | `Host it again` (outlined) except when the agent ended |

### The wheel

| State | Data | Shown | Action |
|---|---|---|---|
| `drive-pick` | `may_drive` (with `why` for who may not) | "Let bob drive for [an hour], until 15:04." (a pick: half an hour to eight hours, minutes 1..1440), the band previewed faint past now; carol's row says why carol may not ("watches until 16:00 only") | `Let bob drive` (outlined: it opens the window), `Not now` |
| `drive-code` | `{confirm}` from `/api/host/pass` | code 4R2X | confirmed: `driving` |
| `driving` | `driver {person, until}` | the S: bob thick on top since 14:05; the band to 15:05 | `Take the wheel back` in bob's row |
| `prompt` | `waiting[]` role `prompt` | bob's own bar on the thick strand (no curve: bob holds it); block "bob drives, and wrote, 14:18" | copy / drop as a suggestion |
| `taken` | `/api/host/take` `{said}` | the S back at once, the band shrinks away, bob's waiting prompt goes grey | `Let bob drive again`, `Take back bob's right to drive` (`revoke`) |
| `lease-ended` | `driver.until` passed | the S back at 15:05; "bob's hour ended at 15:05." | `Let bob drive again` |

### A halt (Claude Code after a take-back)

| State | Data | Shown | Action |
|---|---|---|---|
| `halt` | `hosted[].halt {why, at}` or `halts[]` | black bar at the end of bob's thick stretch, the strand a hair after; black-rule wait: "Claude Code in error-pages stops at each tool call." + why, and that what you type in its terminal still goes in | `Let it use its tools again` |
| `halt-code` | `{confirm}` from `/api/resume` | code W3LC | confirmed: `halt-gone` |
| `halt-gone` | halt gone | bar grey, strand thick again from 14:36, the new turn's column | none |
| `halt-restart` | `halts[]` with `running: false` | the halt from before the restart, and that it holds when Claude Code starts again | `Let it use its tools again` |

### Left over by a restart

| State | Data | Shown | Action |
|---|---|---|---|
| `leftover` | `leftovers[]` `checked: true` | black line past the restart to a black bar at now; "Claude Code still runs rate-limits, on its own." + what ending does | `End it` (filled), `Leave it running` |
| `leftover-ended` | `/api/leftover/end` `{said}` | black turns grey, ends in a dot | `Start a new session in ~/code/payments` |
| `leftover-left` | page-side choice (kept in the page) | grey line to an open ring | `End it after all` |
| `leftover-refused` | `why: gone` | the block stays and says Huddle did not end it: it had already stopped | as before |
| `leftover-unchecked` | `checked: false` | "may still run"; Huddle will not end it; quit it in the computer's list of running programs | `I have ended it` |

No pid on the page: the session, the folder and the time say which.

### The guest's side (bob)

| State | Data | Shown | Action |
|---|---|---|---|
| `guest-may` | a hosted session bob may join | your lane as a grey hair to an open ring | `Join refund-emails` (`/api/join`) |
| `guest-joined` | `joined`, `you: navigator` | "Before you joined, from alice's computer" over the earlier columns; your colour up to your ring at 13:44; the suggestion box as on 12 | `Suggest to alice` (`/api/guest/suggest` role `suggest`) |
| `guest-sent` | row `state: sent` | open ring on the strand at 13:56; calm block "It waits on alice's computer..." with when it drops by itself | none |
| `guest-copied` | receipt `released` | ring becomes a dot; the new column is yours | none |
| `guest-dropped` | receipt `ignored` | curve grey; "alice did not take it, at 13:58." | none |
| `guest-drives` | `you: driver`, `until` | you thick on top, the band to 15:05 | `Send to alice` (role `drive`) |
| `guest-offline` | `host_online: false` | every lane but yours stops at 14:22 and goes on as a grey hair to an open ring; "The link to alice's computer closed." | `Join again` |
| header | | `Leave` beside the session's name, as on 12 | `/api/guest/leave` |

### Following in full (bob follows alice's error-pages)

| State | Data | Shown | Action |
|---|---|---|---|
| `follow` | `/api/follow`: `events` from before, `content` from when the page began | grey event columns, the open column with steps (time, tool, mono target, output in a soft box, at most 4 lines, then "and 9 more lines, in the Turn view") | `Stop following` (outlined; `/api/follow/stop`) |
| `follow-quiet` | no new events | the last turn's result; "Claude Code waits for alice since 14:21." | as above |
| `follow-offline` | `host.online: false` | alice's lane a grey hair to an open ring from 14:20 | none |
| `follow-ended` | after `followStop` | your lane cut at 14:20; what you saw stays until you leave the page | none |
| `follow-taken` | `why: no-grant` | the same, and that alice took back the right | none |
| `followed` (alice's view) | a follower of yours | bob's lane with ring at 14:12 and your colour line; "bob follows error-pages in full since 14:12." | `Take back bob's right` (at once), `Host it` |
| `followed-back` | after taking it back | bob's lane cut | `Let bob watch again` |

Nothing a follower writes reaches the session unless it is hosted; the status says so once.

### First sight: the project day (`day-*`)

`day-offer` (a link "Host it" in the label), `day-hosted`, `day-waits` (black bar at the strand's end, the wait at the
top right with `Copy for Codex`, `Drop`, `Open refund-emails`), `day-halt`, `day-leftover`, `day-follow` (bob: "You may
watch it in full until 17:00. Follow it"), `day-followed` (alice: "bob follows it in full since 14:12. Take back bob's
right"). The rest of the project page is the existing one (approved 11), untouched.

## Narrow

- 720: no right column; what is true now or what waits comes first, then the drawing, then the people as a list with a
  rule between rows. Columns fold as at 1440 by width.
- 400: the turns stack: one line per earlier turn ("Three earlier turns"), then the open turn in full width, then
  "Changed send.rs." in words; the braid under it, drawn smaller (11 px thick, 30 px lanes), no file rows; the people as a
  list. Buttons 44 px high, links 24 px (only in these views: the page's `.k` is 40 px; see below). The day view puts each
  label above its strand.

## Motion (`final/motion-*.png`; CSS in s.css; once, never while idle; none under reduced motion)

copy (the bar fades as the dot pops, the block comes in), drop (the bar fades, the curve is grey), new turn (the column
rises 12 px and fades in), lend (the band grows from now), take back (the band shrinks into now), join (the new lane and
ring come in), let go on (the black bar fades to grey), end left-over (black fades out, grey in), stop hosting (the cuts
come in), host (the grey hairs draw in from where hosting began).

## Alternatives tried

1. **The first version** (`judged/`): its own clock for the Session level, waits as a black bracket from the strand to
   a block in the right column, people as a list of status entries. Rejected: a second, poorer project day; a connector
   drawn to tie a list to a drawing; see JUDGED.md.
2. **What waits as the next column** (`proto/index.html?s=waits&alt=next`, picture `judged/alt-next-column-1440.png`): carol's words drawn past now as the column
   after the open turn, the curve landing at its foot, the buttons under the words. Rejected after looking at it beside
   the chosen one: it squeezes the turns that happened (three fold where two did), it says the words are the next turn
   before anyone took them (they may be dropped, or drop by themselves), and it puts carol's words over the band that
   promises bob the wheel, as if carol's suggestion were bob's hour. The approved Team grammar keeps what waits at the
   top right; the session keeps the same place.
3. **The lent wheel as a filled band** (`proto/index.html?s=driving&alt=fill`, picture `judged/alt-filled-band-1440.png`,
   light above, dark below): the band past now filled with bob's tint to 15:05. Rejected: in light the tint is so pale
   the promise reads as nothing; in dark it is a brown smear (the first version's failure 11); and a filled shape past
   now says something happened there. Hollow is the page's word for expected.

## Measured (`measure.js`, every state, 1440, 720 and 400, light and dark)

No sideways scroll; no text over text; no text over a drawn strand (the now line included); every text 4.5:1 or more on
its ground; targets 24 px or more (44 at 400); the main action above the fold at 1440 x 900. Result:
54 states x 3 widths x 2 themes = 324 pictures, 0 with problems (light 162/0, dark 162/0). Run: `node measure.js $(cat states.txt) 1440,720,400 [dark]`.

## For the builder

- `K.ribbon` in clock.js draws round caps with sweep flag 1: both caps bite into the strand. Use sweep 0 (as `RIB` in
  proto/s.js does) for this view; fixing it in clock.js fixes the same bite wherever the page asks for a round cap
  (teamdraw.js line 94).
- The page's `.k` is 40 px high at every width; the bar wants 44 at 400. s.css raises it inside these views only.
- Style only through the CSSOM (`sv`'s `style` key, `D.at`), never a style attribute in markup; text only through `h()`.
- `leftover-left` ("Leave it running") has no daemon route: the page keeps the choice per session for the day and asks
  no more. If the daemon should remember it, it needs a field.
- The guest's suggestion box is 12's; `Suggest to alice` stays outlined because the wait or nothing is the one filled
  thing on the screen.
