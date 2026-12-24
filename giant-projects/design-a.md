# Design A: the project shows where your work meets; a part is a place you reach

Written 23 Dec 2026 against REASON.md, today's page (/home/user/huddle-p9-page, read only), the theme files in
p9/par and collab/DESIGN.md. Everything marked **(m)** was measured by the scripts in `parts/a/` on the histories in
`parts/r` (outputs `a/o1.txt` to `a/o5.txt`); **(c)** was read in the product's code or DESIGN.md; the rest is argument.
A merged change stands in for a session throughout. Where that matters it is said: a change carries the date it
landed and every file of the whole piece of work, so "two people in one part within a day" counts more meetings than
two live sessions at one moment would have. Every "now" number below is an upper bound.

## In one paragraph

Places are folders, and the rule that finds them reads only the list of files in the checkout, never who worked where.
So two computers give the same part the same name without agreeing first: 95 to 100 % of edits land in the same part
on checkouts sixty days apart (m), where the cut by recent work that REASON.md proposes puts only 59 to 98 % of this
week's edits in the same part on two computers that hold 56 and 7 days of history (m). The project opens on the
sessions whose work meets yours, because that list is short for one person at every size (1 to 3 parts a day, p90 3
to 10, m), while the team's list is not (7 to 28 parts a day for twenty people, p90 18 to 42, m). Everything else is
one folded row that names its parts. A part is not a level and not a room: it is a page you reach by pressing its name
wherever it is written, by typing, or from the folder you start a session in, and it draws the same strands, stitches
and rings as every other page. Nothing about a part is stored; what must last goes into the repository. Two friends
never see any of it.

---

## 1. Where REASON.md is wrong

1. **"No free text" and "the prompt's words stay on their computer" are not true today.** Presence carries each
   session's `doing`: Claude Code's title (written from the first prompt) and the task in progress on its todo list,
   up to 120 characters, to every computer in the project (c: `src/doing.rs` lines 1 to 3 and `MAX_LEN`, DESIGN.md
   "For transcript-backed adapters", `src/daemon/history.rs` line 951 `line: status`). Teammates also see "the last
   component of the working directory" (c: DESIGN.md "Defaults"). What is true: the activity log holds no free text,
   and a session's label in it is deliberately the name from before the title (c: "Redaction"). This matters twice
   here. Finding by typing can match a live session's title but not a finished one's. And a session can be placed
   before it edits anything: from its working folder, which is already sent.
2. **"How finely it is cut may depend on the work; what a name means may not" does not hold together.** If the cut
   depends on the work, the part that contains a file depends on the work, so "bob is in your part" is true on one
   screen and false on the other. Measured with REASON's own cut (2 % of the work), between a computer with 56 days
   of history and one that joined 7 days ago, the share of this week's edits that fall in the same part: k8s 59 %,
   grafana 71 %, ruff 80 %, sentry 83 %, posthog 88 %, hass 98 % (m, `a1.py`). REASON's stability number (73 to 89 %)
   compares one computer with itself a month later; it never compared two computers at the same moment, which is the
   case that breaks shared words.
3. **"Where people meet is short at every size" is true for one person, not for the team.** For a team of twenty, the
   parts where two or more of them worked within two days: median 7 to 28, p90 18 to 42, most 24 to 84 (m, `a2.py`,
   busier half of days). Drawn as today's project rows (104 px each) that is two to four screens. For one person of the
   same team: the parts they worked in where someone else of the team also was, median 1 to 3, p90 3 to 10 (m). So the
   page must be cut by the person looking, not by the team.
4. **Being near someone is the normal state, not a signal.** Of a team of twenty's changes, 51 to 77 % had another of
   the team in the same part within a day (hass, with 1,000 integrations, 22 %); within one same file 8 to 32 % (m).
   A mark that lights up for "same part" would be lit most of the time. Only the same file may draw a mark.
5. **Measure 2's owner scores are flattered.** "0.91 to 1.0" comes from an unlimited 2 % cut, which scores higher the
   finer it cuts; the other direction (0.37 to 0.80) is the honest half. k8s's 1.00 is meaningless: its CODEOWNERS
   resolves to one owner, its "whole" score is 0.00 (o.k8s). posthog's "1 % keep their part a month later" (p.posthog)
   is an artefact of 18 days of history and was dropped without a word.
6. **"17.2 screens on a phone."** Huddle's page listens on 127.0.0.1 only and no web port is ever reached from another
   machine (c: DESIGN.md "Where it listens"); collab/DESIGN.md: "On a phone: nothing". The 400 px page is a narrow
   window beside an editor. That is the case to design for; a phone is not a case Huddle has.
7. **The two trees also meet in the working folder**, not only in the file: a session started in
   `services/identity` says "identity" to the team before its first edit (item 1).
8. **Today's Turn view says "That turn is not kept here." 45 times** (big/turn-1440.png, one per file row). The design
   bar's rule 7 ("the same fact said twice"). Said once, above the rows.
9. **Common ground was not separated.** 7 to 24 % of changes touch files at the top of a repository, CI, translation
   catalogues or generated code (m: grafana 24 %, posthog 18 %, hass 16 %); in hass every new integration edits the
   same root files. Counted as a part, "the top of grafana" is where everybody meets every day. It must make no meeting.

## 2. What was measured

All on the last 56 days, changes of at most 100 files, bots left out. Teams are people whose work falls in similar parts
(REASON's method), so they meet more than an average team.

| | django | grafana | sentry | hass | k8s | ruff | posthog | Huddle |
|---|---|---|---|---|---|---|---|---|
| files in the tree | 7,037 | 26,072 | 24,295 | 31,948 | 26,612 | 6,654 | 77,342 | 237 |
| parts touched in 56 days | 58 | 372 | 313 | 1,208 | 148 | 267 | 964 | 95 |
| largest part, share of changes | 32 % | 10 % | 13 % | 14 % (top) | 14 % | 48 % | 19 % | 47 % |
| change stays in one part | 50 % | 44 % | 44 % | 76 % | 68 % | 48 % | 42 % | 31 % |
| owners, one owner a part / one part an owner | none | .87 / .55 | .87 / .70 | 1.0 / .89 | none | 1.0 / .56 | .91 / .74 | none |
| same part, checkout 60 days older | 100 % | 99.9 % | 95.2 % | 100 % | 95.9 % | 80.2 % | 96.6 % | young repo |
| REASON's cut, 56-day vs 7-day computer | 100 % | 71 % | 83 % | 98 % | 59 % | 80 % | 88 % | |
| two in one part one day, then one file within 3 days | (10 pairs) | 43 % | 31 % | 77 % | 31 % | 60 % | 52 % | (3 pairs) |
| ... times as often as two in different parts | | 13 | 10 | 17 | 15 | 6 | 4.5 | |

Ruff's 80 % is a real move (a crate split out in the sixty days); any rule follows the code. The rule ignores
CODEOWNERS and still matches it as well as the cut by work did (o.grafana .86/.55, o.sentry .86/.68).

**One team's day** (m, `a2.py`; median, p90, most):

| | 5 people | 20 people |
|---|---|---|
| changes a day | 5 to 35 | 14 to 82 |
| parts a day | 6 to 41 | 22 to 98 |
| parts where two or more meet within two days | 1 to 6 (p90 6 to 13) | 7 to 28 (p90 18 to 42, most 84) |
| **one person: their parts where another also was** | **0 to 2 (p90 3 to 7)** | **1 to 3 (p90 5 to 10)** |
| one person: their files another also changed | 0 to 2 (p90 1 to 10) | 0 to 1 (p90 2 to 8) |
| a change has a teammate in its part within a day | 6 to 71 % | 22 to 77 % |
| ... in one same file | 2 to 31 % | 8 to 32 % |

**Away three days** (Q7; anyone in the project): your parts others changed 2 to 14 (p90 10 to 79); their changes
there 7 to 226 (p90 22 to 499); **your own files they changed 1 to 18 (p90 9 to 51)**. Files are the short list; parts
are not (posthog: 212 changes in your parts in three days).

**Typing a word** (Q3; 40 words drawn from file names changed in 14 days, `a4.py`): a word names a part median 0
times (p90 1 to 2); it is in the names of median 2 to 4 files in the five large repositories (Huddle 1; p90 5 to 42, most 362); those
files were touched by median 1 to 5 changes (Huddle 8; p90 4 to 44). People type words of files, not names of parts.

**Big changes** (Q4, Q5; `a5.py`): changes of 30 to 60 files span median 5 to 8 parts (p90 12 to 22); the largest part
holds 47 to 67 % of the files, the three largest 82 to 94 %; 2 or 3 parts hold one file each. Changes of 200 to 700
files: 14 to 51 parts, three largest hold 44 to 94 %, 2 to 18 parts with one file. hass is different: its big changes
are sweeps, the same file in every integration (`config_flow.py` 36 times in 57 files, `quality_scale.yaml` 50 in 50,
`test_switch.py` 144 in 667).

---

## 3. The rule: what a part is and what it is called

Runnable as `parts/a/rule.py` (84 lines; the version measured above). In words:

1. **Input**: the list of files at the checkout (`git ls-files`), nothing else. No history, no people, no clock.
2. **Cut**: start at the repository's top. A folder with more than T files below it, where T = 3 % of the
   repository's files but at least 80, is opened: each folder in it becomes a candidate, and the files lying directly in
   it stay together as one part. Folders that are not opened are parts, with everything below them.
3. **A crowded flat folder**: a folder with more than max(12, 3 % of the repository) code files lying directly in it,
   and those files more than half of what lies there, does not keep them together: each file name (without
   extension, without `test_`, `_test`, `.test`, `.spec`) is a part. Never in a repository of 80 files or fewer, never
   for files that are not code, never under `fixtures`, `testdata`, `snapshots`, `resources`, `corpus`, `cases`,
   `generated`, `migrations`, `icons`, `locales`.
4. **Many repositories**: in a project of more than one repository, a repository of fewer than 200 files is one part,
   named by the repository.
5. **Name**: the last folder on the part's path that is not a location word. Location words are a fixed list (`src`,
   `lib`, `app`, `pkg`, `packages`, `internal`, `tests`, `static`, `public`, `components`, `features`, `views`,
   `services`, `plugins`, `crates`, `staging`, `cmd`, `e2e` and the like) plus any opened folder at the top of the
   repository or with twelve or more subfolders (that is how `homeassistant`, `src/sentry`, `apis` count as places to
   stand, not things). Files at the top of a repository are "the top of <repository>".
6. **Joining**: parts of one repository with the same name are one part when every folder above the name is a
   location word: `src/sentry/seer`, `static/app/views/seer`, `static/app/utils/seer` and `tests/sentry/seer` are
   "seer". Never across repositories. Never for names that mean nothing alone (`utils`, `common`, `helpers`, `types`,
   `api`, `models`, `config`, `docs`, `core`, `tests`, `index` and about forty more): those keep their folder.
7. **Clashes**: two parts that are not joined but would have the same name are both said with the folder above
   (`src/api`, `tests/api`; across repositories, with the repository: `kubelet` and `kubernetes/kubelet`).
8. **Common ground**: the top of a repository, `.github`, `locales`, `i18n`, `translations`, `generated` and lock
   files belong to no part. They make no meeting. One same file there is still one same file.

### Why joining only at mirrored places

Joining every same name in one repository (REASON's proposal) on grafana made 39 joins; I judge about ten false:
`unified` (unified storage with unified alerting), `search` (four unrelated searches), `home`, `settings`,
`variables`, `sidebar`, `custom` (m, `MIRROR=0`). Joining only where everything above the name is a location word made
21 joins in grafana, none I judge false, and raised the file-meeting rate from 41 to 44 % and the owner score from
.84 to .88 (m). sentry: 102 joins, the eight largest all one thing each (`seer`, `preprod`, `discover`, `feedback`,
`replays`, `integrations`, `issues`, `dashboards`). hass: 875 joins, each integration with its tests (`zwave_js`,
`shelly`); its share of changes inside one part rose from 31 to 76 % and the owner score to 1.0 / .89 (m). Price: what
a person thinks of as one thing is sometimes two parts (`apis/provisioning` beside `provisioning` in grafana,
`src/api` beside `tests/api` in sentry).

### The names it gives, and would a person say them

Most used in the last 56 days (m, `a1.py`; my judgement, not a test with people):

- **grafana**: `pkg/tests`, the top of grafana, `locales`, `core`, `alerting`, `resource`, `.github`,
  `grafana-runtime`, `featuremgmt`, `scene`, `plugins`, `grafana-data`, `e2e-playwright`, `provisioning`,
  `dashboard`, `ngalert`, `registry/provisioning`, `panel-edit`, `storage/search`, `apiserver`, `authz`, `setting`,
  `grafana-ui/Table`, `explore`. About 22 of the 30 most used are words grafana people use; `resource`, `scene`,
  `registry`, `extensions` are folder words a newcomer would not guess; `pkg/tests` is said "the integration tests".
- **sentry**: `seer`, `src/api`, `integrations`, `dashboards`, `tests/api`, `settings`, `gsApp`, `snuba`,
  `issueDetails`, `scraps`, `investigations`, `performance`, `inbox`, `events`, `issues`, `workflow_engine`,
  `notifications`, `discover`, `seerExplorer`, `components/core`, `insights`, `auth`. About 25 of 30. Camel names
  (`issueDetails`) are shown as written and found by "issue details".
- **hass**: `zwave_js`, `shelly`, `script`, `mqtt`, `knx`, `matter`, `tuya`, `template`, `homekit`, `esphome`,
  `homeassistant/helpers`, `tests/helpers`. Integration names, exactly what people say. 2,080 parts in all.
- **k8s**: `scheduler`, `apiserver/storage`, `pkg/apis`, `apiserver`, `e2e`, `kubelet`,
  `dynamic-resource-allocation`, `features`, `hack`, `api/core`, `controller`, `kubectl`, `cm`, `kuberuntime`,
  `v1.37.0`. Mostly right; `cm` and `v1.37.0` are folder words.
- **ruff**: `ty_python_semantic` (48 % of all changes), `ty_python_core`, `ty`, `generics`, `ty_ide`,
  `ruff_linter/pylint`, `ruff_linter/flake8_bugbear`. Crate names are what people say; one part holding half the
  work says little (see "Weakest").
- **posthog**: `warehouse_sources`, `services`, `docs`, `workflows`, `nodejs`, `api`, `tasks`, `settings`, `test`,
  `hogql`, `models`, `messaging`, `src`, `dashboards`, `lib`. The weakest: in 77,342 files, 3 % is 2,320 files, so
  `services`, `api`, `test`, `src`, `lib` stay whole and carry names that mean nothing. A cap of 400 files made it worse
  (`mcp/api`, `mcp/generated`, `data_imports`; same part on an older checkout 94 %, owner "whole" .74 to .39, m), so
  there is no cap.
- **Everything in one folder (Huddle itself, 237 files)**: `src` (52 files), `src/daemon` (31), `src/web` (21),
  `src/daemon/web` (14) and `tests/e2e` (69) are crowded flat folders, so files are parts, joined by name: `page`, `team`, `day`, `draw`,
  `computer`, `start`, `rights`, `sum`, `follow`, `teamdraw`, `store`, `history`, `mail`, `net`, `joined`, `live`,
  `directory`, `setup`, `api`, `hook`, `activity` (`src/activity.rs` with `src/daemon/activity.rs`), `gate`,
  `statusline`. These are what Huddle's builders say ("the team screen", "draw.js"). But `page` alone is in 47 % of
  changes and `tests` (`tests/web/stub.js`) in 47 %: in a small repository the page is the work, and parts say less
  than files do.
- **24 small repositories** (k8s's staging folders taken as the repositories they are published as, `a3.py`): every
  one of the 24 smallest (13 to 159 files) is one part named by itself: `kubelet`, `kms`, `kube-proxy`,
  `cri-client`, `component-helpers`, `kube-aggregator`. No two clash. Before rule 4, a 119-file repository was cut
  into 13 parts (`apis`, `cmd`, `config`, `generated`), 19 names clashed across repositories and two flat ones became
  one part per file (`LICENSE`, `OWNERS`). That is why rule 4 exists.
- **src, tests and static mirrors**: sentry (`seer` from four trees) and hass (each integration with its tests) above.
  django's tests are `<name>_tests` folders; the rule drops `_tests`, so `humanize_tests` joins `humanize`.

In short: about eight in ten of the names used most are words a person of that code says; the rest are a folder
with its parent (`src/api`), a folder word (`cm`, `resource`) or, in very large repositories, a generic word
(`services`). Nobody is asked to fix a name: there is no renaming (section 9, choice 2).

---

## 4. How both computers mean the same part

- **The computer that made the edit names it.** Its daemon has the checkout, runs the rule on `git ls-files` (cached,
  run again when HEAD moves), and every `edit` or `write` event gains two short strings: `part` (the joined key, for
  example `n:seer` or `f:src/sentry/api`) and `part_name` (`seer`, `src/api`). Both are made of segments of the event's
  own target path, so nothing new about the code leaves the computer. The receiving computer checks them as it checks
  a target (`activity::tidy`: plain slugs, at most 120 characters) and keeps them in the log with the event.
- **So no receiver needs a checkout.** A lead with none of the 24 repositories sees the same names as the people who
  work in them.
- **Disagreement is limited to checkouts at different commits**: 95 to 100 % of edits get the same part on checkouts
  sixty days apart (m). Two people on one branch agree exactly.
- **A sender can mislabel only its own events** (events are authored only as the machine they came from, c:
  "Events and their one writer"). The worst it does is put its own session in the wrong part.
- **An older Huddle sends no part.** The receiver then runs the rule on its own checkout of that repository if it has
  one; else it names the part by the event's path alone (the first folder that is not a location word). It shows no
  warning; the one place where this differs from the sender's own page is a session that sits in another part.
- **The session's starting folder.** Presence already carries the working folder's last component (c). When that
  word is the name of a part of the session's repository, the session is "starting in identity" until its first edit:
  an open ring, the theme's mark for "expected".
- **Reading never places anyone.** A session that read 200 files is where it edited, or where it started.

---

## 5. Who sees any of this

Parts appear in a project only when **three or more people of it changed files in the last 14 days, and at least one
of its repositories has more than one part**. Below that there are no part words, no fold, no part pages, no find by
part; the screens are today's. Two friends with one repository never meet the word "part", whatever the size of the
repository. A third friend who edits makes it appear the next day; the first sentence it adds is the only change they
see on the project day.

Independent of size, the Session and Turn views group files by part when a turn or a session changed more than 12
files (section 6.3). Two friends with small turns never see it; two friends with a 480-file session get a list that
fits.

---

## 6. The screens

Marks only from draw.js: band, strand with bells, braid, stitch, ring, pin, wait, thread, axis, now, who, title,
btn, lnk. No new mark. A part is shown by words standing at the drawing, never by a box, badge or colour (colour is a
person).

### 6.1 The project's day at 64 sessions (20 people, 24 repositories), as alice

Today (big/project-1440.png): three lines of repository names, two of people, the axis from 08:00, strands bunched
in the last hour at the right, six of 64 sessions in view, 9.7 screens.

**At 1440 x 900, top to bottom:**

1. Header as today: project names, tabs. The people line keeps only those with a right in alice's sessions or alice
   in theirs (`bob can drive`, `carol can suggest`, `dana approves changes and commands`), then the underlined word
   `16 more people`. The repository paragraph becomes one underlined word: `24 repositories`. Pressed, each opens the
   list in place, one press closes it. (28 px saved per line; the drawing starts at y 190 instead of 270.)
2. **The sentence**, 23 px, ink, one or two lines, at the page's left edge:
   `bob is in identity with you, and carol changed token.rs too.`
   `identity`, `bob`, `carol` and `token.rs` are underlined: each opens its own page (part, person panel, file).
   When something waits, the sentence starts with it in black, as the Team's does.
   Nobody near: `Nobody else changed identity or checkout today.` and, grey, under it, only when true:
   `Not heard from today: eli's and fay's computers.` (rule 36: never "nobody" for what cannot be known).
3. **The axis**, cut to the hours in which something happened today (as for a few-data day), not from 08:00.
4. **Your sessions**, full band (rule 22), then **the sessions that meet yours**, each right under the one it meets,
   drawn exactly as today (title day form, strand with bells). Between two rows that meet:
   - same file: the stitch, with `token.rs` and `changed in both` (D.stitchWords), as today;
   - same part only: no mark. In the gap between the two strands, at the x where both have work, grey 13 px words:
     `both in identity` (`identity` underlined).
   - starting there: the other's strand begins with an open ring and its title line reads `starting in identity`.
   Median 1 to 3 meeting parts for one person, p90 5 to 10 (m): two to six rows, rarely more than one screen.
5. **What waits for you** and sessions that ask you, first among these rows, with the black bar, as today.
6. **The fold**, one row, at the same pitch as a session row:
   - title (day form): `58 more sessions` and its line `in 22 parts: checkout 6, billing 5, ledger 4, search 4,
     catalog 3, and 17 more` with every part name underlined; meta, grey: `Open all`;
   - its strand: one grey hair (`who: null`) across today with a bell wherever any of the 58 worked, weighted by how
     much, so the day's shape is there without a row each. Grey because it is many people; colour still means one.
   - a session that changed more than 10 parts today is not counted in any part: `and dana's session across the code
     (41 parts)` ends the line.
7. **Before today**, as now (rule 31).

First screen: header 150, sentence 70, axis 40, three session rows 312, fold 104: about 680 px, so the fold is above the
line at 900 in the median case. 64 sessions take 1.4 screens closed (today 9.7).

**Open all** (pressed in the fold's meta; `Close` takes its place):

- First, three grey lines under a short black rule, only those that are true:
  `Two sessions changed one same file today: limits.rs (bob, eli).`
  `Across the code: dana's session, 41 parts.`
  `Three or more people today in identity, checkout, ledger.`
- Then the 58 sessions grouped by part, parts **in alphabetical order** (so "it is under ledger" holds on every
  screen; nearness to you decides only what is above the fold, never the order inside it). Each group: the part's name
  in 18 px 600 as a heading word standing on the axis' left edge, a grey line `3 sessions: bob, eli, fay`, then its
  sessions at the Team's twenty-person pitch (rows thinner where closer, as the braid rule says). A session in several
  parts stands under the part where it changed most files; in the others one grey line, `also eli's ledger-limits`.
- Last group: `Across the code`, the sessions of more than 10 parts.

**At 400:** the sentence first (up to four lines), then your session and the meeting ones in today's 400 layout
(title, line, strand under, as big/project-400.png), the stitch words under the lower strand, `both in identity` on
its own grey line between the two rows. The fold: `58 more sessions` (600), the grey hair with bells at full width,
then the part names wrapping to at most three lines and `and 17 more`, then `Open all`. People and repositories are
the two underlined words on one line under the tabs. Today: 17.2 screens; closed: about 2.

### 6.2 A part's own page

Reached by pressing a part's name anywhere it is written (the sentence, `both in identity`, the fold, a session's
part rows, the find field's answers, the New session row when the folder chosen is in a part). The Project tab stays
marked; there is no new tab. Escape or `Project` goes back to where you were, at the same scroll.

**At 1440, top to bottom:**

1. Headline, 40 px, weight 500: `identity`. Under it, grey 15 px, one line:
   `acme/identity: services/identity and tests/identity, 212 files. Seen by the 20 people of payments-api.`
   (Who sees it, so nobody mistakes a part for a room with a door.)
2. **Who is there and who was lately**, as the Team draws people, on the Team's clock (13 days, gap, today), but cut
   down on purpose:
   - each person who edited in this part in the last 14 days has one row;
   - **today**: their strand with bells where they edited here, a full band if it is your session, an open ring at the
     start for a session `starting in identity`;
   - **before today**: one pill, on the most recent day they edited here, and nothing else. No row of 13 pills: a
     part page must not become a record of who was where how often (section 9, choice 6);
   - at the right, the name and one true phrase: `bob edits token.rs now`, `eli, yesterday`, `carol, 11 Dec`;
   - same file in two of today's sessions: the stitch between their rows;
   - a session here that waits for you: the black bar, as everywhere.
   Order: today's people by when they last edited here, newest first; then the rest, newest first. Never by amount.
3. **What changed**, under the people, on the same clock: one row per folder of the part (one per file when it
   changed 12 or fewer files in the 14 days), label at the left like today's file rows (`.../identity/tokens/` over
   `9 files`), a small tick in the person's colour on the day and hour each change landed. Pressing a row opens its
   files in place. Files in common ground are not listed here.
4. **The right column** (where the Session page puts its words), three short blocks of words, no boxes:
   - `Ask about identity` : `bob is here now.` `Write to bob` (collab: a message to a person) and, when bob's session
     is live, `Ask bob to look` (collab's knock). If nobody is here today: `Last here: eli, yesterday. Write to eli`.
   - `In the code` : what this computer's checkout says, only if it exists: `services/identity/CLAUDE.md, changed 3
     Dec by carol`, `CODEOWNERS: @acme/identity`. Pressed, the file opens in the File view. If this computer has no
     checkout of the repository: `Not checked out on this computer.`
   - `Start a session here` (outlined pill): the New session row with the folder set to `services/identity`.
5. **Decided, from your own sessions**: decisions written with `/decide` in sessions you were in that changed files
   here (collab, "Decisions"), at most three, each with `Put it in CLAUDE.md`, which fills your own agent's prompt
   with `Add to services/identity/CLAUDE.md: <the decision>` for you to send or not. Nothing from sessions you were
   not in.

**What is NOT in a part, and why**

| Not there | Because |
|---|---|
| messages to a part, a chat, a thread | a message goes to a person (collab rule 1); a room nobody is in hears nothing and nobody knows who read it |
| followers, subscriptions, notifications | only what is for you interrupts; those who follow everything turn it all off |
| members, owners, a team list | a part is not a wall; who sees it is the project. CODEOWNERS is shown as the repository says it |
| a description, a renamed name, settings | someone must look after them, and after three months they are wrong and blamed on Huddle |
| a store of decisions | knowledge that lasts goes in the repository, reviewed as code; a second store differs between computers (14 days, offline) |
| hours, counts per person, a ranking, "most active" | a part must not become a measure of people (section 9, choice 6) |
| what someone read, viewed or searched | reading places nobody; viewing is never watched (collab: "Not watched") |
| a teammate's prompts, commands, output, drivers | the privacy line (c: "The privacy line"); only what the activity log carries |
| anything to an agent | nothing reaches an agent unless its person passes it in (collab rule 2) |

**At 400:** the headline at 28 px; the grey line wraps; people as rows under each other (name, phrase, then their
short strand for today and the one pill); `What changed` as folder rows, ticks on a clock that fits 400; the right
column's three blocks follow under the drawing, `Ask about identity` first.

### 6.3 The session of 480 files

Today (big/session-1440.png): one row per file, "431 more files", four screens; the rows say `.../src/queue/` and a
file name, with no sense of where the work was.

When a session changed more than 12 files, its rows are **parts**, not files:

- Above the rows, one sentence, 15 px ink, with underlined words:
  `480 files in 23 parts. Most in identity (212), checkout (98), billing (61).`
  and, grey, `Look first: token.rs, which carol changed too today. 9 parts with one file each: config, ci, ...`
  (`Look first` lists at most three things, in this order: files another session also changed; parts with one file;
  parts where a tool failed. Each pressed scrolls to its row and opens it.)
- Each part row: the name at the left (600) with `212 files, +3,400 -1,210` under it in grey; on the session's clock,
  the existing small bar at every turn that changed files there, in the driver's colour (as the file rows do today).
- Order: by the turn that first changed the part, so the rows read as the story of the session from the top.
- Pressed, a part row opens into its file rows (today's file rows, unchanged). One part open at a time; opening
  another closes the first, so the page never grows back to four screens.
- Parts with one file stand last under the grey words `One file in each`.
- Measured shape (m): 14 to 51 parts for 200 to 700 files, the three largest holding 44 to 94 %. So 23 rows: about one
  and a half screens at 1440 instead of four, and the first screen shows the three largest.
- A sweep (the same file name in more than five parts, hass's `config_flow.py`) is one row:
  `config_flow.py in 36 parts`, opening into its parts.

**At 400**: the sentence, then the part rows with the name and its counts on one line and the bars under it.

### 6.4 The turn of 45 files

Today (big/turn-1440.png): 45 file rows, each saying `That turn is not kept here.`

- `That turn's changed lines are not kept here.` once, under the turn's prompt, when true.
- When the turn changed more than 12 files, its rows are grouped by part: a part heading row (name, `19 files`), its
  files under it, open by default while the turn has at most 4 parts, folded beyond that. Measured (m): median 5 to 8
  parts for 30 to 60 files, the largest with about half.
- **The odd one out**: parts with one file in this turn stand last, under the grey words
  `Only one file in each of these parts`. They are what the eye should check: 2 or 3 per turn (m).
- A sweep as in 6.3: `config_flow.py in 36 parts`.

### 6.5 Finding by typing

- **Where**: the underlined word `Find` at the right end of the tabs line, and the `/` key on any page. It opens a
  field in the header, as wide as the tabs, with the placeholder `A part, a file, a person or a session`.
- **What it searches**: part names (also with spaces for camel and underscores: `issue details` finds
  `issueDetails`); file names in the activity log's 14 days and in this person's own history's 30 days; people;
  session names and the live title line of sessions running now (`doing`, already shown to these people). Never
  prompts, commands or output of sessions the person was not in.
- **Answers**, as you type, under the field, grouped in this order: parts, files, sessions, people. A file answer
  reads `token_handler.py in identity, changed yesterday 15:10 in bob's identity-claude, and 11 Dec in carol's`; each
  name in it opens its page. Measured (m): a typed word is in median 2 to 4 file names and 1 to 5 changes; at p90, 25
  to 42 files. More than 8 files: they are grouped by part, `14 files in checkout`.
- **What it knows, said every time**, grey, last line: `Searched what this computer has heard since 9 Dec. eli's
  computer has been off since Friday 18:02.` (REASON's row on search; rule 36.)
- Enter opens the first answer; arrows move; Escape closes and gives focus back.

### 6.6 In the agent, not on the page (collab)

collab/DESIGN.md's band line 1 already reads `bob and carol in web · bob edits retry.py, carol client.py`. With
parts, only when the project is above the size of section 5 and only for meetings: `bob in identity with you ·
carol edits token.rs too`. The status line and the Codex footer take the same words. Nothing of it reaches the model.

### 6.7 The phone

There is no phone. Huddle's page is served by each person's own computer on 127.0.0.1, by its first rule (no public
server). Section 6.1 and 6.2 at 400 are for a narrow window beside an editor. The question a phone would ask ("does
anything wait for me, is anyone near me") is the sentence of 6.1, so if the owner ever lets a phone reach a computer
over the person's own VPN (DECISIONS 40 mentions Tailscale), the 400 page is already that screen. Nothing is built
for it here.

### 6.8 What two friends see

Exactly today's screens. Their project has two people, so no part words, no sentence about parts, no fold, no part
page, no find by part (section 5). The two changes they might notice are fixes that hold at every size: the Turn says
"not kept here" once instead of per file, and a turn or session of more than 12 files lists its files by folder.

---

## 7. What lasts, and where

| What | Where | How long |
|---|---|---|
| the rule | Huddle's code; the same for every computer | until Huddle changes it, openly (a changed rule renames parts for everyone at once) |
| a part's key and name for each edit | the activity log of each computer that may see the event | 14 days (`activity.keep_days`) |
| what a part page shows | worked out when the page opens, from the log, the person's own history and the checkout | never stored |
| "since you were last here" | the time this person last had the project day in front of them, in `history.db` on their own computer | as history (30 days) |
| decisions | the session record on each member's computer (collab), and the repository's own files when someone puts them there | record: history days; repository: as code |
| ownership, conventions, "ask X about Y" | CODEOWNERS, OWNERS, CLAUDE.md, AGENTS.md, READMEs, in the repository | as code |

A computer that was off holds less; the part page says what it knows (6.5). Someone new holds 14 days of others'
events at most (c: pulls within `keep_days`), so their part pages begin at their first pull; the right column's `In
the code` is the part of a part that someone new can trust from day one.

---

## 8. The seven questions, at each size

Sizes: **two friends** (2 people, one small repository); **five** (5 people, one monorepo of the size of sentry);
**twenty** (20 people, 24 repositories, 64 sessions today); **one folder** (5 people in a repository like Huddle's,
parts are file names).

### Q1 Is anyone near what I am doing now, who, and is it one same file?

| Size | Screen, words, steps |
|---|---|
| two friends | As today: in the agent's band `bob in web · bob edits retry.py too`; on the project day a stitch `retry.py, changed in both`. 0 steps. |
| five | Band: `bob in seer with you · carol edits autofix.py too`. Page: the sentence `bob is in seer with you, and carol changed autofix.py too.`; bob's row under yours with `both in seer`, carol's with the stitch. 0 steps (page open) or 1 (open it). |
| twenty | The same sentence; the 1 to 3 meeting rows (p90 up to 10) under your band; the 58 others in one fold row. 0 or 1 step. A session that only started: `dana is starting in identity` with an open ring. |
| one folder | Parts are files there: `bob is in team with you` means team.js or team.rs. Usually the same file anyway, so the stitch carries it: `team.js, changed in both`. 0 or 1 step. |

"Now" means a live session that edited in the part in the last 120 minutes (Huddle's overlap window); "lately" is
14 days. A same file always draws; a same part never interrupts.

### Q2 I am about to work in identity: who is there or was lately, what is open, whom do I ask?

| Size | Screen, words, steps |
|---|---|
| two friends | No parts. The Team and the project day already show the one other person and their session. 0 steps. |
| five | Press `seer` anywhere, or `/` then `seer`, Enter: the part page. Headline `seer`; rows `bob edits autofix.py now`, `carol, yesterday`, `eli, 14 Dec`; under them the folders that changed; right column `Ask about seer: bob is here now. Write to bob`, `In the code: src/sentry/seer/CLAUDE.md, changed 3 Dec by carol`. 2 steps. |
| twenty | The same, reached from the New session row as well: choosing the folder `services/identity` there shows, before Start, `bob is in identity now, since 13:10. Starting here puts you beside him.` with `identity` underlined. 1 to 2 steps. |
| one folder | `/` then `team`: the part `team` (team.js, teamdraw.js, team.rs), its people and files on one page. 2 steps. |

"Open" is what Huddle can know: live sessions changing files there now, and your own unfinished sessions there. Not
branches, not reviews: Huddle does not know them, and the page does not pretend to.

### Q3 Where is the session that changed the token handler yesterday?

| Size | Screen, words, steps |
|---|---|
| two friends | Find exists only above the size of section 5; for two friends `Before today`, `Yesterday` and the day view (sum.js) show both sessions with their files. 2 steps. |
| five | `/`, type `token`: `token_handler.py in identity, changed yesterday 15:10 in bob's identity-claude`. Enter opens that session: your own in full; bob's as its strand and files only (the privacy line). 3 steps (`/`, a word, Enter). |
| twenty | The same. If the word is in many files: `14 files in checkout, 3 in identity` grouped; the newest first in each. If bob's computer was off since then: the grey line says so, and the session is still found if this computer heard of it before. 3 to 4 steps. |
| one folder | `/`, `token`: the part and the file are the same thing (`token`), one answer. 3 steps. |

### Q4 This session touched 480 files: what did it do, where should I look first?

At every size (the grouping depends on the session, not on the team): open the session; the sentence `480 files in
23 parts. Most in identity (212), checkout (98), billing (61).`, then `Look first: token.rs, which carol changed too
today. 9 parts with one file each: config, ci, ...`; 23 part rows in the order the session reached them. 1 step to
read the shape, 1 more per part opened. Two friends get the same list, by folder, for their own large sessions.

### Q5 This turn touched 45 files: which parts, and the odd one out?

At every size: open Turn; `That turn's changed lines are not kept here.` once if true; 5 to 8 part headings (m) with
their files; last, `Only one file in each of these parts` with the 2 or 3 odd ones (m). A sweep reads `config_flow.py
in 36 parts`. 0 steps after opening the turn. In the one-folder repository the parts are files, so the grouping is by
folder instead (`src/web`, `src/daemon`, `tests/e2e`).

### Q6 I lead: what is going on that I should know, without reading 64 rows?

There is no lead role in Huddle; this is what anyone sees who opens the fold.

| Size | Screen, words, steps |
|---|---|
| two friends | The project day as today: two strands. 0 steps. |
| five | Usually no fold: 5 to 35 changes a day fit. When there is one: `Open all`, then the grey lines `Two sessions changed one same file today: autofix.py (bob, eli).` and the parts in alphabetical order. 1 step. |
| twenty | The fold row says the day in one line: `58 more sessions in 22 parts: checkout 6, billing 5, ...`. `Open all`: three lines that are true today (same files, across the code, parts with three or more people), then the parts. 1 step; reading three lines, not 64 rows. What waits for you leaves the fold by itself. |
| one folder | As five. |

**An uncomfortable truth here.** A stuck session that nobody says is stuck cannot be found: Huddle sees busy and
idle, files and times, not trouble. This design does not guess it from idle time (that becomes "bob was idle for two
hours", a measure of a person). The junior who hides it is seen only if they knock (collab, "Ask someone in"), and the
knock then leaves every fold for the person it is addressed to. If that is not enough, the answer is a person
asking, not a screen.

### Q7 I was away three days: what changed near my work?

| Size | Screen, words, steps |
|---|---|
| two friends | `Before today` with its day rows, as today (rule 31). 0 steps. |
| five | The sentence on return names files first: `Since Friday 17:40: bob changed token.rs and session.rs, which you changed last week. 12 changes in identity and checkout by 3 people.` with `Show them` underlined, which opens a list grouped by your parts, newest first. 0 steps to know, 1 to see. |
| twenty | The same. Measured (m): your own files changed by others median 1 to 18 (p90 9 to 51); more than 8 are grouped by part (`14 of your files in identity`). Changes in your parts can be 200 (posthog): they are a count in the sentence, never a list on the page. |
| one folder | Parts and files are close to one thing: `bob changed team.js and draw.js, which you changed last week.` |

"Your work" is the files and parts you changed in the 14 days before you left (the log only keeps 14 days, so after
two weeks away it is honest only from your last 14 days: the sentence then says `Huddle keeps 14 days; before 9 Dec
is not here.`).

---

## 9. Each choice, followed three steps, and what would show it wrong

1. **Parts from the file list only, never from the work.**
   Two computers agree (95 to 100 % on checkouts sixty days apart, m) -> "I am in identity" means one thing on both
   screens, so people start saying part names in chat and in the band -> when code moves, the name moves with it:
   for up to 14 days the log holds the old name and the new one, and the fold may list both; nobody is told, because
   nothing broke -> a heavily worked small folder stays one part (ruff: half of all changes in one), and there the
   part says nothing and the stitch on the file does the work.
   *Wrong if*: asked to name the part of 20 random files of their own code, people of a real team give the rule's name
   (or a word that finds it) for fewer than 7 in 10; or, in a project where one part holds more than 30 % of changes,
   people press part words less than file stitches.
2. **No renaming, no merging, no list to look after.**
   Nobody owns a list -> nothing rots and nothing differs between computers -> some names stay folder words (`cm`,
   `resource`, `services` in posthog) forever -> people learn them, or type the file instead (which is what they do
   anyway: a typed word names a part median 0 times, m).
   *Wrong if*: people ask for renaming within the first month in more than one team of three; then a rename belongs in
   the repository (a line in a file the rule reads), never in Huddle's state.
3. **The part travels with the event, named by the computer that made the edit.**
   No receiver needs the checkout -> the lead with none of 24 repositories sees the same names -> but a sender on a
   checkout two months old names its edits by the old tree -> a session may sit in a part that no longer exists for a
   week. Bounded by the measured 0 to 5 % (ruff 20 %, a real move).
   *Wrong if*: in a lab of two daemons on checkouts a month apart, more than 5 % of a day's edits show under different
   parts on the two pages.
4. **The page opens on the sessions that meet yours; the rest is one fold.**
   Short for everyone (1 to 3 meeting parts, p90 up to 10, m) -> two people see two different tops, so "the third
   from the top" fails on a call -> the sentence names people and parts, and inside the fold the order is
   alphabetical and the same for all -> people who never open the fold never see the rest of the team; the Team page
   and `Open all` are one press away, and the fold's line names its parts with numbers.
   *Wrong if*: people open `Open all` in more than half of their visits (the default is wrong for them), or a lead
   misses a same-file meeting between two others that the three grey lines would have named.
5. **A same part is words, never a mark or an interruption; a same file is the stitch.**
   Near is the normal state (51 to 77 % of a twenty-team's changes have a teammate in the part within a day, m) -> a
   mark would be on all day and be ignored, and then the stitch too -> words in grey in the gap are seen by whoever
   looks and bother nobody -> the warning for a same file comes as it does today (the stitch, the hook line, the
   overlap), and the two-in-one-part words are only context.
   *Wrong if*: collisions in one file happen that were preceded by `both in X` on both pages for an hour or more and
   neither person looked (ask them); or people ask for the part meeting to be louder.
6. **A part page shows the last day per person, never a row of days, never amounts.**
   "carol was in billing 9 of 14 days" cannot be read off -> the part cannot rank people or count their hours ->
   "whom to ask" is answered by recency, which picks someone who only renamed a file there -> a session of more than
   10 parts that day is "across the code" and does not count as being in each, so sweeps do not make experts.
   *Wrong if*: newcomers who write to the first name on a part page hear "I do not know this code" more than one time
   in three; then `In the code` (CODEOWNERS, CLAUDE.md) moves above the people.
7. **Common ground makes no meeting.**
   The top of a repository, CI, translations and generated files are in 7 to 24 % of changes (m) -> without this,
   everyone meets everyone in "the top of grafana" every day -> with it, two people who both bump `package.json`
   meet only if the very file is the same, which the stitch shows -> but a real conflict in a lock file still shows
   only as that stitch, never in the sentence.
   *Wrong if*: teams report real trouble from a common-ground file that the page did not lead with.
8. **Find searches names and metadata, says what it knows, never prompts.**
   Words in a teammate's finished session are not searchable (only its title while it is live) -> "the session about
   the token handler" is found by its files, which works when the file names say it (m: median 2 to 4 files per word)
   -> people learn to name sessions or files well, or ask -> a computer that was off holds less, and the answer says
   so.
   *Wrong if*: in a week of real use more than one search in four ends with nothing found for a session the person
   knows exists.
9. **Sessions and turns list parts when they changed more than 12 files.**
   480 files become 23 rows (m: 14 to 51) -> the shape of the work is visible before any file -> one part open at a
   time keeps the page short -> but someone hunting one file must open its part first; the find field and the File
   view reach it directly.
   *Wrong if*: people open every part row of a large session one after another (then the grouping hides more than it
   shows).
10. **Nothing of it below three people.**
    Two friends see today's screens -> the first time a third person edits, the sentence and the fold appear the next
    day without a word of explanation -> the words are plain enough to need none (`bob is in identity with you`).
    *Wrong if*: the third friend's arrival confuses the other two (ask them).
11. **No store of decisions; `Put it in CLAUDE.md` passes a line to your own agent.**
    Decisions live where agents and reviews already read -> they are reviewed as code and dated by git -> a decision
    only you saw stays in your record until someone puts it in the repository; teammates do not see it on the part
    page. That is the price of not having a second store.
    *Wrong if*: teams keep decisions that matter only in session records and lose them after 30 days; then the fix is a
    nudge at the session's end, not a store.

## 10. Weakest points

- **Very large repositories get coarse parts with generic names** (posthog: `services`, `api`, `test`, `src`, `lib`;
  3 % of 77,342 files is 2,320). A cap made names and stability worse (m). Unsolved.
- **One part can hold half the work** (ruff `ty_python_semantic`, 48 %; Huddle `page`, 47 %). There the part words
  are true and useless; the design leans on the file stitch, which is right there 31 % of the time (m).
- **Repositories with everything in one folder** need the file-name rule, which is cleverer than the rest; on
  Huddle's 237 files it gives names people say, but it has been run on one such repository only.
- **"Now" was not measured.** Every number about meetings uses merged changes over a day or two; live sessions last
  hours. The real "near now" is rarer than the tables say. Measure on Huddle's own activity log once a team uses it.
- **Nobody has used it.** The names were judged by me, not by the people of those projects.

## 11. What the daemon has and what is missing

| Needed | Today | Missing |
|---|---|---|
| file list of the checkout | the daemon finds the repository root for targets (c) | running `git ls-files` per repository and the rule (port of `rule.py`), cached per HEAD |
| part on each edit | events carry targets, kind, class (c) | two optional strings `part`, `part_name` on `WireEvent`, checked by `tidy`, ignored by older readers (new fields are added the way `activity-v1` was announced) |
| starting folder | presence carries the working folder's last component (c) | matching it to a part name of the repository |
| meetings | overlaps of one file within 120 min (c) | grouping the day's sessions by part on the page (`page.js`), from the view's `files` plus the new fields |
| part page | the view's sessions, files, overlaps; history for own sessions (c) | one read: events of one part in 14 days, by person, last day per person (no counts sent to the page) |
| find | nothing on the page; `huddle watch` filters by project and person (c) | a search over part names, event targets, session names and live titles, with "heard since" per computer |
| since you were last here | nothing | the time the project day was last in front of this person, kept in `history.db` |
| CODEOWNERS, CLAUDE.md | the File view reads the checkout for own sessions (c) | reading those files for the part page from the local checkout |
