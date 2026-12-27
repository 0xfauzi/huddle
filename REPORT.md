# Lane places: a place for each part of the code, for giant projects

Landed on `claude/p10-together` (last at 02a132c). Work branch: `claude/p10-places`.

## What now works, and how I saw it

All of it was told through real hooks (`huddle hook claude-code`) into real daemons, sessions named through the
daemon's `register` request as the MCP server does. Nothing was written into a store.

- **Where each session worked.** `src/parts.rs` (the rule, from the prototype's `where.js` and `daemon9.js`) and
  `src/daemon/web/parts.rs` (the daemon side) work it out from the activity Huddle already keeps: each session's turns,
  their files, the code's own folders. The view (`/api/view`) carries `near9`, `look9`, `meet9`, `busy`, `held`;
  new routes `/api/find`, `/api/folder`, `/api/away`, `/api/theirs`.
- **Near, with one meaning.** A same file today, one folder now, a file of yours lately; a turn of over 40 files and
  common ground make nothing near. Seen: bob's ledger-rules is "Same file as your ledger-limits: cache.py and 1 more";
  dana's 911-file rename-build and eli's spec codemod are never near (`shots/day.png`).
- **The project page on a busy day** folds what is not near into "15 more sessions today", with why and Show them
  (`shots/day.png`, `shots/fold-open.png`, row pitch 143 CSS px against the prototype's 145).
- **A folder's own page**: open here now, today, before today (everyone's), changes of over 40 files said apart, who
  knows it, folders in it, CODEOWNERS, the folder's README, Start a session here, Up to (`shots/folder.png`). Measured
  against the prototype at 1440: right column at 1047 px (prototype 1048), strand end at 866 (866).
- **A teammate's session by its files**, for sessions with no transcript here (`shots/teammate-session.png`).
- **Find across folders, files and sessions** (`shots/find-seer.png`). Find and Session now count "seer" the same:
  128 of 388 files in both (`shots/session.png`).
- **The way down and up**: folder words on near lines, Find answers, The folder's page, Up to, Folders in it; Back to
  the day. A reload brings back the folder or session that was open (the address is always /claim, so this goes
  through the reload's own record, not `#folder=`).
- **A small project is untouched**: two people, no fold, no Find, one near line (`shots/small-project.png`).
- **Unhappy paths** (`tests/e2e/places.py --small`, 20 s): bob on main's Huddle (built from c2cd13f) still feeds places
  to alice's new one; with bob's computer stopped, alice's view says "bob away" and keeps what it holds of him; Find
  for nothing and an untouched folder are empty.
- **Many thousand files**: the giant world (`places.py --keep giant`) is 7,972 files over nine days, five people,
  2,259 changes told by hooks. On the lab (8,000 files, 3,268 changes): Find 18 ms, folder 15 ms, theirs 12 ms, the
  places part of the view under 300 ms. `places_scale` (an ignored test, run by name) builds the index for 20
  people, 14 days, 120,540 changes in 381 ms in the debug build; near for 210 sessions 1 ms; Find 17 ms.
- **Faults fixed on the way**: ring and dash on the band now say "388 tools, 388 files"; turn folder rows lead with the
  folder's name; long paths wrap after slashes at 720 instead of being cut; the seer count; threads between teammates'
  sessions drawn; Before today shows teammates' sessions (`--small` at 720: "Yesterday bob worked 1 minute in
  round-cents"); FAULTS2 24 ("carol in settings-7" on running rows); a minute-long session reads "11:40" once (the
  teammate-session shot predates that fix and still shows "11:40 to 11:40").
- **The view's cost**: it asked for the team's computers twice per view and waited on the daemon's lock each time
  (about 1 s on the lab); now once. `activity_mark` read `COUNT(*)` over the whole table on every view; now `MAX(id)`.
- `tests/e2e/places.py`: one short e2e, 55 s (1,200 files, five people, nine days): near, Find, the folder page, a
  sweep's files, and the page at 1440 and 720 dark. `docs/page.md` has a Places section; `docs/page-coverage.md` has
  eight rows.

## What does not work, or only partly

- FAULTS2 25: knots sit inside both sessions' time, one thread per pair; but a same-file stitch between rows far apart
  draws one long grey line across four or five rows. Label spacing unchanged.
- FAULTS2 26: lists end in "and N more"; end times on the strand's line not done (left to the timeline lane).
- FAULTS2 18: the Team axis starts at the held day; the cut-off session name there is not fixed. Not seen on screen.
- FAULTS2 27a: not changed. The lowest person colour on the dark ground measures 4.5:1 (passes AA for text); changing
  it means changing draw.js's palette, which other lanes share.
- Uneven row pitch: fixed on the folder page (54 px); at 720 a wrapping folder name still makes its row taller.
- At 720 the fold row leaves about 55 px empty above its strips.
- Find's file lines say "N files with rules in their path in pkg/" without saying where in the path; a capped list
  ends in a sentence, not something to press.
- Common ground includes files three or more people changed in 14 days, as DESIGN.md says. In a synthetic dense team
  (15 changes per file) that made almost every file common and nothing near; the design's measurements on real
  repositories did not show this, but a very dense team would see fewer near lines.
- The base `/api/view` (not places) takes 1.2 to 2 s in the debug build; I did not measure it apart.

## What I did not try

- A release build's timings; all numbers above are the debug build.
- Team in the held state, "while you were away" on screen, the fold at 400 px, Turn at 720 dark.
- Prototype shots at 720 and dark: compared at 1440 light only (day, fold, Find, folder, session); real screens were
  checked by eye at 720 and dark.

## For the lead

- `bin/land` fast-forwards `/home/user/huddle-p10` to *its own* `FETCH_HEAD`, but the fetch runs in the lane's
  worktree (FETCH_HEAD is per worktree), so the integration worktree was 107 commits behind and every land was refused.
  I ran `git -C /home/user/huddle-p10 fetch origin claude/p10-together` before each land; I changed nothing else there.
- The page-coverage rows name `tests/e2e/places.py`, not the `e2e:SCRIPT PART` form, because that form is checked
  against a `part_X` function with clicks, which places.py does not have.
