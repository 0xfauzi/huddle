READY 22 Dec 2026, 21:55 UTC

# Who may do what: rights, messages, reaching computers, checks, records, keys, a project's end

For the builder. This is the second version: the first was judged against the bar and the approved pictures, and
what failed is in `JUDGED.md`; everything below replaces it. The prototype is `proto/` (open
`proto/index.html?s=STATE`; dark follows the system). It runs on the page's own `page.css`, `draw.js` and `clock.js`
(copied from `src/web` into `proto/page/`, current as of this version), so the code moves over almost as it is:

- `proto/rights.js` becomes `src/web/rights.js`: `R.model`, `R.access`, `R.list`, `R.hover`, `R.strip`, `R.msgs`, `R.reach`, the three motions, and the words (`R.tag`, `R.may`, `R.sentence`, `R.endWords`, `R.late`).
- `proto/screens.js` holds the screens around it (Who may do what, giving, the person panel, the report, the record check, the relay keys, the project panel). Fold it into `rights.js`, and the person panel into `team.js` `sidePanel`.
- `proto/rights.css` goes into page.css as it is (all `rg-` classes; it leans on `tm-`, `say`, `sent2`, `row9`, `copy`, `wc`, `sure`, `pick`).
- `proto/core.js`, `proto/data.js`, `proto/proto.js` are prototype only: a fixed clock (22 Dec 2026, 14:20), sample data in the daemon's own shapes, the state switcher.

The sample data has the shapes the rights lane's daemon answers (`docs/page-api.md`, "Rights and checks"):
`GET /api/access` (grants with `state`, `ended_by`, `watching`; people with `words`, `can_give`, `why_not`, `inbound`;
`windows`), `POST /api/rights/take` (`said`, `taken[].late`), `GET /api/reach` (`machines[].said`), `GET /api/report`
(`text`, `removed`, `holds`), `GET /api/keys` (`serve`), `GET /api/projects/loosens`, `POST /api/record/check`.
The words the page shows for refusals and for taking back are the daemon's own sentences.

Pictures in `final/`: `<state>-<width>[-dark].png` for every state at 1440, 720 and 400, light and dark
(deviceScaleFactor 2); `motion-<state>-<ms>.png` frames; `zoom200-*.png`; `rights-sheet-*.png` beside the closest
approved picture; `measure.json` and `measure.log`.

## The idea

A right is a lease, so it is drawn on today's clock. Each person with a right either way today has a strand, as on
Team, with the name at the right. A right is a thread that leaves the strand at the moment it was given and runs
beside it: above, in their colour, when they may act in your sessions; below, in your colour, when you may act in
theirs. Its width is the right: watching in full fine, approving commands middle, driving thick (the driver is thick
everywhere on the page). The clock goes on past now: a live right goes on as a pale band of its colour to an open ring
where it runs out. One that ran out bends back into the strand; one taken back stops at a cut. In the first second you
see which threads still cross the now line and how far past it each reaches. The next press takes one back (at once)
or gives one (a new thread from now to its ring, confirmed in Huddle's window).

Not a form in disguise: nothing here is a list of settings. Giving is one sentence whose words are picks, drawn as the
thread it will make before it is made; taking back is pressing the thread.

### Ideas set aside (`final/idea-b-1440.png`, `final/idea-c-1440.png`; `idea-a` is the chosen one)
- **B, rights lie along the sessions they are for**: a person with rights in three sessions is in three places, so "take everything back from bob" has no place; a right over a whole project belongs to no one session.
- **C, fuses from you, no clock**: loses when a right was given and how it ended ("ran out" and "taken back" look alike), and cannot share Team's clock.

## Who may do what (`R.access`)

Reached from Team ("Who may do what", beside "Invite someone" and "This computer") and from a person's panel. The top
is Team's: `tm-top`, the lede `tm-lede` left, and in Team's waits column the actions.

**Lede** (black, then grey): the strongest right you gave, then what runs out within 30 minutes, else who else has
one; grey: who lets you into theirs. "bob may drive retry-timeouts until 17:00. carol's right to watch retry-timeouts
runs out at 14:32. dana and eli let you into theirs." With none live: "No one may act in your sessions now. The last
right ran out at 13:00." With nothing today: "No one may watch, approve in or drive your sessions. And you may not in
anyone's."

**Actions**: **Give a right** (outlined: black is only for what waits for you), "Take back all 4" when more than one
is out, and one line: "Huddle asks in its window before anyone gets one. Taking one back works at once." With nothing
today the line says what a right is: "To watch in full, approve commands or drive, in one session or a whole project,
for up to 8 hours. Huddle asks in its window first; taking one back works at once." After taking back, the daemon's
`said` takes the line's place, its first sentence in ink: "bob may no longer drive in your sessions."

**The clock** (`R.clock`, `R.axis`): today from `K.first` (08:00, earlier if a right started earlier, and up to one
hour earlier still when the words before the first thread need the room) to now, then on past now at the same pixels
per hour to the last ring rounded up to the hour (at least now + 2 hours; while giving, to the chosen end). No days
before today: they were unreadable specks in the first version, and a right is about now. Hours after now are in
`--off`; hours that crowd the first label give way.

**Rows** (`R.model`): one per person with a right either way today (live, or ended today). Order: the strongest right
you gave them today, live or not, then the earliest given; the order does not change when a right ends or is taken
back. Everyone else is named once under the drawing: "frank: nothing given either way today." With no rights at all
today, every teammate's strand is drawn bare (true: they are there; nothing is given) and nothing is written per row.
Name column at the right `max(250, min(330, 23%))`: the name as on Team (23px 600), then only what the threads do not
say: "in retry-timeouts now" (a `watching` entry), "away since 11:40", "A new computer since you compared words."
(`words: changed`), "dana-desktop has not heard yet." (`late`).

**Strand**: a 1.5px hair in their colour to the name; for someone away, a pale hair from an open ring at `last_seen`.

**Threads**: lanes 21px apart (15 below 900px), above for rights you gave, below for rights you got; each takes the
nearest lane free from its words before it to its words after it. `K.ribbon` from the strand over a 30px ramp to its
lane (watch in full 4px, approve 7.5, drive 12.5; below 900px 3.2, 6, 10), to now; then `color-mix(colour 30%, bg)`
to an open ring r 4.6 at `expires_at`. Ran out: grey `--dot`, ramping back into the strand. Taken back: grey to
`ended_at` and a `.tm-cut`. Taken back but a computer has not heard (`taken[].late`): the cut, then a dotted grey hair
on to a grey ring at `would_have_ended`. Watching now: a small bg-coloured dot on the thread at now.

**Words** (1440 and anything 900 or wider): before the thread, right-aligned 8px before it, 14/18 600
(`drive retry-timeouts`, `watch all of payments-api`, `approve in refund-emails`, rights you got begin "you" in 400).
After the ring the end: "17:00"; after an ended one "ran out 13:00", "taken back 11:50", "carol took it back 10:35".
When there is no room before, the words go after the end. Words after an ended thread never lie across the now line:
when they would, they start 10px after now in the same lane. Every label sits on `--bg`.

**Take back**: hidden until you point at or focus the thread (its words, or the 18px-wide unseen stroke along it),
then "Take back" shows after the end, and the other threads drop to 30%. A press on the thread does the same on a
touch screen (`U.sel`). A right you got says "Drop it". Pressing either works at once, no question
(`POST /api/rights/take {grant}`).

**Below 900px** (`R.list`, 720 and 400): the drawing alone, names at the right as on approved Team at 720 and 400,
no words on it; under it, Team's own narrow list (`tm-list`, a swatch per person) with one sentence per person whose
parts are the rights, each a pressable link: "bob may drive retry-timeouts until 17:00, and may watch all of
payments-api in full until 17:40." Pressing a part selects that thread on the drawing and shows "Take back" right
after it; nothing else is shown per right. A second line in grey says what the threads do not ("In retry-timeouts now.
A new computer since you compared words.").

**The key**, once under the drawing (only when there is something drawn): "Above a strand, in that person's colour:
what they may do in your sessions. Below it, in yours: what you may do in theirs. Fine is watching in full, middle
approving commands, thick driving. Each live right runs past now to the ring where it ends; 8 hours is the longest
this computer lets one last."

### States
- `access`, `access-hover` (bob's drive selected: the others at 30%, "Take back" after 17:00).
- `access-cut`, `access-cut-motion`: "bob may no longer drive in your sessions." The thread greys and is cut at 14:20.
- `access-cut-late`: dana's watch taken back while dana-desktop is away: "dana may no longer watch in full in your sessions. dana-desktop has not heard yet and stops when it next hears from you, at the latest when it would have ended." The dotted hair runs on to 18:00.
- `access-dropped`: you drop what dana gave you: "You dropped what dana gave you: you may no longer approve commands in dana's sessions."
- `access-all-sure`: "Take back all 4 rights you gave? bob, carol and dana lose them at once. What others gave you stays." **Take them all back** / Keep them. `access-all-done`: the daemon's sentences, one per person.
- `access-runout` (14:31, carol's ring a minute away), `access-ranout` (14:33: carol's thread grey, back in the strand, "ran out 14:32"). Nothing moves while idle: a right running out shows at the page's next redraw.
- `access-ended`, `access-none` (bare strands, no list, no key), `access-many` (20 people), `access-long` (long names and session names: words go after the ring; names wrap).

## Giving (`POST /api/rights/give` → `{confirm}` or `{error, why}`)

The actions column becomes one sentence (`sent2`, page `D.pick`): "Let [carol] [watch] [retry-timeouts] in full for
[an hour], until 15:20." What: `watch` (the sentence adds "in full" after the place), `approve commands in`, `drive`.
Where: your live sessions in projects you share with them, then "all of payments-api". How long: 30 minutes, an hour,
2 hours, 4 hours, "8 hours, the longest" (`max_hours`). The until-time follows the length.

On the drawing, everything else dims to 32% and the right being made is drawn in full ink in the person's colour, in
the lane nearest their strand (the others move out one lane, so nothing crosses it): it leaves the strand at now, and
its band after now is dashed, to a ring at the chosen end, with its words after the ring ("watch retry-timeouts
until 15:20"). Changing the length slides the ring (`R.slideMotion`). Under the sentence: **Give it** (filled: it waits
for you), "Not now", and what it covers: "Only retry-timeouts, on this computer. Huddle asks in its window first." /
"Every session of yours in payments-api, now and later, on this computer. Huddle asks in its window first."

- `give`, `give-approve`, `give-drive`, `give-project`, `give-longest` (to 22:20), `give-pick` (the length pick open).
- `give-code`: the sentence freezes in bold; the window code (`D.wcode`): "K7QM. Type this code into the window Huddle opened. It says what carol may do, where, and until when." Hide the code.
- `give-done`, motion: the dashed band becomes solid and draws from now to the ring. "Given. carol may approve commands in retry-timeouts until 16:20." / "It shows on the clock, and runs out by itself. Taking it back works at once." / Give another, Done.
- Refusals, in the daemon's words (`why`), shown before anything is asked where `/api/access` already knows (`can_give`, `why_not`):
  - `give-words` (bob, `words: changed`): "bob has a computer that came after you compared words. Compare words with bob again first." **Compare words with bob** (outlined). No preview.
  - `give-unverified` (frank): "Compare words with frank first: a right goes only to someone whose words you compared."
  - `give-noproject`: "You and dana are in no project together. A right is over sessions in a project you share." "Add dana to payments-api".
  - `give-session`: "search-facets works in acme/storefront, which no project of yours and bob lists." The picks stay open; changing one clears it.
  - `give-many`: "You have 64 rights given that are still on. Take some back first." No Give it; "Take some back", "Not now".
  - `give-closed`: "Nothing was given: the window was closed before the code was typed." **Try again**.
  - `give-limit` (more than 3 windows in 10 minutes, `windows.ok: false`): "Huddle opened its window 3 times in the last 10 minutes on this computer, so it waits until 14:27 to open it again. Nothing was given." The button becomes a quiet, disabled "Opens again at 14:27".
  - `give-offline` (dana away): "dana is away since 11:40. It reaches dana-desktop when dana is back, and runs out at 16:20 all the same."
  - With no window at all, the page's `D.win` greys Give it with "Needs Huddle's window".

## A person's panel (`#side9`, 352 wide; first on the page below 900px)

"bob" / "In acme since 4 Nov. You let bob in." Then:

- **Rights today** (`R.strip`), with "Take back all 2" beside the heading when more than one is out (taking back everything from a person: `POST /api/rights/take {to}`): a short clock (first right today, now, last ring). Each right is its words, which wrap ("Drive retry-timeouts until 17:00") with **Take back** at the end of the line, then its thread on that clock under it. The now line is drawn only through the thread rows, never through words. Rights you got: "You: approve commands in refund-emails until 16:00" with "Drop it". Ended ones grey: "taken back at 14:20", "ran out at 13:00"; late: "taken back at 14:20. dana-desktop has not heard yet. It stops when it does, and at 18:00 at the latest."
- "Give bob a right" when the daemon allows it; otherwise its `why_not` sentence ("bob has a computer that came after you compared words. Compare words with bob again first.").
- `person-give`: the same sentence in the panel; the new thread dashed on the short clock, "until 15:20, if you give it".
- **Messages from bob's agents** (`R.msgs`): their hair above, yours below, each message today a curve down: a dot where it was delivered, a black bar where it waits for you (held), a cut where it was refused; "the next", grey, at now shows what happens to the next one. "From now on they are [held for you], as for everyone." Picks: delivered to your agents, held for you, refused (`POST /api/settings inbound.people.bob`). Delivered gives more, so the window asks (`person-deliver-code`: "4R2X. Delivered means bob's agents reach yours without asking you first."). Held and refused work at once (`person-refuse`: "From now on it is refused, and bob's agent is told.").
- **Computers**, with "Try to reach them now" (`GET /api/reach?person=bob`): a curve from this computer to each of theirs, drawn while Huddle tries ("Trying…"; "Huddle dials each one from here and waits up to 10 seconds."). Answered: a dot and the daemon's words with the time: "Answered, directly, in 38 ms.", "Answered, through the relay, in 142 ms." Not answered: a cut and the daemon's sentence: "No answer in 10 seconds. It may be asleep, off, or on a network yours cannot reach without a relay." Try again.
- "Take bob out of acme".
- States: `person`, `person-take`, `person-dana`, `person-late`, `person-drop`, `person-give`, `person-deliver-code`, `person-refuse`, `person-eli`, `person-frank`, `person-reach-trying`, `person-reach-done`, `person-reach-fail`.

## This computer

### The report of Huddle's checks (`report`, `report-saved`; `GET /api/report`)
The verdict leads, as a lede: "Read it before you send it. It names acme, its people and computers, and the address
teammates reach this one at. Your home folder and your account's name are taken out." (from `holds` and `removed`).
Then the file exactly as it will be saved, line by line in the mono face (the real `huddle doctor` report: sections,
`ok` / `PROBLEM` / `unknown` / `-` rows, `->` fix lines), with a gutter mark per check: a dot in your colour (ok), a
black bar (problem: it waits for you), an open ring (unknown), a small grey dot (information). Beside it: "1 problem
and 1 that could not be checked. The black mark is the problem; the ring, the computer that did not answer."; "Taken
out before you see it: your home folder (3 times) and your account's name (once). Your home folder is written as ~.";
**Save the report** (outlined), Not now. Saved: "Saved. ..." and "Saved as huddle-doctor.txt in your Downloads folder."
The file's region carries `data-file="report"`: it is data, and the page's word checks (BANNED in
`tests/e2e/page_story.py`, which would match the file's own last line) must skip it.

### A record someone sent (`check` and its states; `POST /api/record/check`)
- `check`: "Check a record someone sent you. Huddle checks every signature, and that no row is missing, changed or used twice. Nothing leaves this computer." Then "Drop the file here, or choose it." (the label of a real file input) over an empty hair between two open rings where the record will be drawn; "Its sender saves it from their record with "Save a copy"." `check-over`: "Let go to check it.", the hair and rings in ink. `check-checking`: "Checking carol-approvals-21-dec.huddle… 212 rows." the days fill in.
- `check-ok`: "carol's record holds. 84 requests on carol-linux, 3 Nov to 21 Dec." The record as a thread in carol's colour, a bead a day as tall as that day's requests, its first and last day above it and "71 allowed, 9 refused, 4 with no answer in time" under it. Then one paragraph: "Every row is signed by the computer that wrote it; none is missing or used twice. 6 turns were by a guest, and the driver changed twice. carol-linux is the computer you compared words with." and where it came from: "From carol-approvals-21-dec.huddle, saved on carol-linux on 21 Dec at 17:44. Checked here at 14:21."
- `check-bad`: "carol's record does not hold. Row 97, dated 24 Nov at 15:08, was changed after it was signed. The other 211 rows hold." A black bar on that day; the rest stay in colour, because the check (as `huddle approvals verify` really does) fails only the changed row. "Each row is signed by the computer that wrote it and holds the one before it, so a changed row shows, and the rest are still checked. What row 97 says now cannot be trusted; ask carol for the record again."
- `check-other` (`held_to_this_team: false`): "Its signatures hold, but not in acme. The record belongs to another team, so it says nothing about anyone here." All grey.
- `check-unreadable`: "That is not an approval record. holiday.png is a picture. Ask for the file their Huddle saved."

### A relay server of acme's own (`keys`, `keys-copied`; `GET /api/keys`)
"A relay server of acme's own is started with acme's key. It then lets acme's computers through, and no one else's."
Then "On the server, with Huddle installed there, run:" and the daemon's `serve` line in Team's `copy` block with
Copy (the brief's one exception: running a server). Then who goes through the relay now: from this computer, curves to
each teammate's computer, straight for those reached directly, bent through the relay's ring for the others, grey to an
open ring for the one away. Then the two keys, acme's first: "acme's key" and "This computer's key, which a relay asks
for when it lets one computer through by itself.", each with Copy it. "Neither key is a secret: a key says who a
computer or a team is, and lets no one in alone."

## The project panel (`proj` and its states; `GET /api/projects`, `/api/projects/loosens`, `POST /api/projects/change`)

People's strands bend from their names into one bundle (admins carry "changes it"); a computer waiting to be let in
(bob-studio) sits above the bundle, a grey hair to an open ring, "waits to be let in", so nothing crosses it.
Repositories come in from below through a black bar labelled "rules": the rules before an agent acts, which wait for
you to keep. "Before an agent acts: In payments-api, [changes and commands] wait for [dana or bob] to say yes. A call
waits up to [5 minutes], then it is refused." "Add someone", "Add a repository", "End payments-api".

- `proj-pick` (carol): "carol sees the sessions of payments-api and works in them." **Let carol change it** (window), "Take carol out of payments-api" (at once). `proj-pick-admin` (bob): "Take that back". `proj-pick-wait` (bob-studio). `proj-admin-code` (W3LC: "carol could then add people, take out repositories and loosen the rules."), `proj-admin-done`.
- `proj-repo-sure`: "Take acme/payments-docs out?" and the daemon's loosen sentences: "The project's rules stop counting there: changes and commands waited for dana or bob to say yes. Your sessions in it run their tool calls without asking anyone. Rules others in it set on their own computers stop counting there too." **Take it out** (window) / Keep it. `proj-repo-code` (P4ZD), `proj-repo-done`: the repository's hair stops at a cut short of the bar.
- `proj-end-sure`: "End payments-api? bob, carol, dana and eli stop seeing its sessions, and you theirs." and the daemon's lines: "Its rules before an agent acts go: in its repositories (acme/payments and acme/payments-docs), changes and commands waited for dana or bob to say yes. Your sessions there run their tool calls without asking anyone. Rules others in it set on their own computers stop counting there too." **End it** (window) / Keep it. `proj-end-code` (N8TE).
- `proj-ended`: said once, under the name: "You ended it at 14:22." Everything grey, the bundle cut; "Nothing waits any more: changes and commands run without asking anyone." and "What happened in it stays in each person's history and record. To share again, make a new project."

## Keyboard and screen reader

- The drawing is `aria-hidden`. Every thread's words are a `button` whose `aria-label` is the whole sentence (`R.sentence`: "bob may drive retry-timeouts, until 17:00." / "You could approve commands in dana's refund-emails. dana took it back at 10:35."). Focus on them does what pointing does, and the "Take back" link after them comes next in the tab order, labelled "Take back: " + the sentence.
- Below 900px each right is a link with `role=button`, `aria-pressed` (Enter and Space), and "Take back" follows it once pressed.
- Picks are the page's `D.pick` with labels Who, May do what, Where, For how long. The file chooser is a real input and its label. The report is a region labelled "The report, as it will be saved".
- Taking back and giving say what happened in `#tell`, with the daemon's `said`.

## Motion (none with reduced motion; nothing moves while idle)

- **Taking back** (`R.cutMotion`, 640ms; `final/motion-access-cut-motion-*.png`): the pale band past now shrinks back into now (420ms) while its ring slides back and fades; the thread greys; the cut grows in (240ms from 380ms); the end words fade in.
- **Given** (`R.inkMotion`, 900ms; `motion-give-done-*`): the band past now draws from now to its end (700ms), the ring appears (260ms from 640ms).
- **Choosing a length** (`R.slideMotion`, 320ms; `motion-give-slide-motion-*`): the ring slides to its new end.
- **Reaching** (`D.drawIn`; `motion-person-reach-trying-*`): the curves draw toward each computer while Huddle tries.

## Checks (`measure.js`; `final/measure.json`, `final/measure.log`)

Every state at 1440, 720 and 400, light and dark: no text over other text; no text over a strand (every drawn path
and line sampled every 3px against every text box that is not dimmed); no sideways scroll; text at 4.5:1 against its
own background (dimmed and ended text excepted); targets 24px or more (44 at 400); the main filled action inside
1440x900. Result of the last run: 396 runs (66 states, 3 widths, 2 themes), 0 with a problem.

## Open

- `max_hours` above 8 (up to 168) makes the stretch after now long while giving; the prototype scales to the chosen end, which at a week would squeeze today. A break after a day, like the gap before today on Team, is the likely answer.
- `/api/record/check` returns counts, not who answered each request; the page says no more than the counts.
- The prototype's narrow list sentences grow with many rights for one person (`access-many` at 400 is long but true).
