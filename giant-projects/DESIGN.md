# Giant projects: the design to build

Decided 23 Dec 2026 from REASON.md, design-a.md, design-b.md, the two attacks, Huddle's code and DESIGN.md
(/home/user/huddle-p9-page, read only), the theme files in p9/par and collab/DESIGN.md. I wrote neither design.
**(m)** = measured by me (scripts and outputs in `parts/d/`; run `python3 -I load.py <repo>` in that folder first, it
writes the history caches the scripts read); **(m-A)**, **(m-B)**, **(m-1)**, **(m-2)** = measured by design A, design
B, the first attack (`crit6/`) and the second attack (`parts/c/`); **(c)** = read in the product's code or DESIGN.md.
Everywhere: one merged change stands in for one session and its author time for when the edits were made. A real
session edits before it merges, so every "shown before" number is soft in the same direction for every rule compared.
"Shown" means on the page, not seen by a person.

## The decision in one paragraph

**Parts, as things Huddle names, do not earn their place, and this design has none.** Every way of naming them that
was tried either disagrees between computers (A's count threshold flips: grafana's panel folder switched between one name and per-panel names six
times from August to November, and parts in use were renamed in 14 of 28 weeks, m-1; an older Huddle names 34 to 73 % of edits differently, m-2) or depends on history one computer has and
another lacks (REASON's cut: 59 to 98 % agreement, m-A). What the owner wanted from a part, "a place for each part of the
code", is kept, and it is better kept by the code's own folders: a folder's path is the same on every screen without
anyone agreeing, at any version, and every folder gets its own page. The rule in `rule.js` decides only how much of a path
to say and which folder rows to open in one view, never what a place is called. The project day shows, besides your own
and what waits for you, only the sessions that **changed a file you changed in the last 14 days, or a file in a folder
your own sessions changed today** (round 2: at twenty, the past alone hid 39 to 64 % of the pairs who go on to meet, section 2).
Measured on teams of twenty, that shows one or two more rows than the past alone on the median day and shows 49 to 71 %
of the people you meet in one same file within 3 days, against 36 to 61 %. No rule shows them all: most of the rest
meet you on a later day, in files neither of you had touched yet. The fold says its rule in one grey line, so what it
hides is never a surprise. Everything else lies in one folded row that says who and where. A same file stays the only mark. Whom to ask
comes from git in your own checkout before it comes from Huddle's 14 days. Nothing of this reaches an agent. Two friends
see today's screens, except a long turn lists folders instead of 45 rows.

---

## Round 3: what the lead decided (LEAD3.md), as built in the prototype. This section wins over anything below it.

1. **One meaning of near**, everywhere (day, folder page, Session, Turn, the fold), in this order, the strongest shown in one
   short line under the row's meta: (a) **the same file**, changed by you now or today ("Same file as your seer-content:
   index.tsx and 1 more"); (b) **both working in one folder right now**: both sessions live, and the deepest folder holding a
   file each of them changed, by its whole path, never joined by a last name ("In .../views/dashboards/ with your modals-2
   now"), and not a folder that holds more than a quarter of what changed lately or is one or two levels deep; (c) **a file
   you changed lately** (14 days) ("Also in monitorForm.tsx, yours Mon 14 Dec"). Common ground and files changed by three or
   more people in 14 days make nobody near. Built in `proto/src/daemon9.js` (`nearOf`, `counted`) and `where.js` (`common`,
   `wide`, `setCommon`); section 3's rule 3 is replaced by this.
2. **A turn of over 40 files makes nothing near**, on either side. Its files appear in the fold's sentence as "which you
   touched only in a change of over 40 files", and on a folder page as "Also through here, in changes of over 40 files (not
   near)".
3. **Fold only a long day**: nothing folds while the day fits about 1.5 screens at 1440 x 900; never fewer than 3 rows fold,
   never the whole day. Folded rows are only those with no near reason; the fold says so ("None of them changed a file of
   yours or works in a folder with you now"). A lead who changed nothing today sees the day ordered by what waits for
   somebody, then same-file pairs, with no fold.
4. **A title stands beside its strand**: a late title ends just left of the strand's start at its height; one that would
   touch something first wraps narrower (520, 400, 300 px); only then it stands just above the strand, still ending (or,
   for a strand in the left 30 %, starting) at the strand's start. The header is one line; people away fold into "and 11
   away". At 1440 x 900 the twenty day shows 7 rows on the first screen.
5. **The clock starts where today's work starts** (a session that began yesterday and ended in today's first hour goes to
   Earlier).
6. **No ranking by amount, no hours per person.** "Who knows it" on a folder page: teammates first, the latest first, each
   with what and when and a Write link; git regulars only when no teammate is known.
7. **"I was away"**: one sentence on the day and on the folder page: since when, who changed which of your files, a way in.
8. **Two friends**: one line when the other's live session is changing a file you changed.
9. **Session and Turn say "Look first"** from the same rule (teammates' sessions of today sharing one of these files, turns
   of 40 files or fewer on both sides), or say plainly that there is none, or that a turn of over 40 files is near nobody.
   The turn that did most of a session's work always keeps its words in the header.
10. **Counts agree or say what they count**: a Session's sentence ("508 files in 59 folders, 402 in folders named seer")
    adds up with its folder rows, a home folder the sentence names is a row of its own, and Find says a session's file
    count ("48 files changed", "4 of its 508 files match"). File names are never cut so that two look the same; made-up
    asks name a folder, not a file.
11. **Marks only from draw.js**; your own session is a full band everywhere; the folded strip is one hairline per session in
    its owner's colour, never a pill that looks like a past day.
12. **The worlds have waits, messages and gates** (made up, see proto/REAL.md), and the twenty day is as busy as measured.
13. **Desktop only**: pictures at 1440 (light, dark) and 720.

`parts/agree3.js` opens the prototype for every person in every world and fails when screens contradict each other on
these points (see its head).

---

## 1. Where REASON.md is wrong, and where the attacks are

### REASON.md

1. **"No free text", "the prompt's words stay on their computer."** False today. Presence carries `doing`, Claude
   Code's title written from the first prompt and the task in progress, up to 120 characters (c: `src/doing.rs`
   `MAX_LEN`), to every computer of the project; the MCP tool `list_team` hands it to any agent that calls it (c:
   `src/mcp.rs` line 225, "what each is doing"). That breaks collab rule 2 already. This design adds nothing that carries
   words, and asks for `doing` to be taken out of `list_team` (section 9).
2. **"Only one same file interrupts, as today."** Nothing interrupts a Claude Code person about a same file today:
   "Claude Code sessions are not told, because their hooks print nothing" (c: DESIGN.md line 1237). After collab, the
   same file is band line 1 (quiet) and the stitch on the page. That is right by collab rule 5 (nobody is interrupted by
   default); the design says "is seen where you are", not "interrupts".
3. **Measure 3 ("73 to 89 % keep their part a month later") is mislabelled.** In `m2.py`, `act` counts every loaded
   change (up to 5,000, up to 1,511 days for django) and `fold = under(split(act, .02))` is a cut of that whole history,
   which also holds the edits being tested; it is compared with a cut of 28 days. It is not "a month later". The number
   that answers the real question, two computers at one moment, is 59 to 98 % (m-A). REASON also left out the 4 %
   version's hass 6 % and cal 27 % (o.hass, o.cal) and posthog's 1 %.
4. **Measure 2 ("good parts ... match owners 0.91 to 1.0") is not evidence of parts.** The plain folder a file is in
   scores 0.95 to 1.00, a single file 1.00 (m-B): the score rewards any cut fine enough. It says folders match owners.
5. **"Kept 14 days."** Half of it. Teammates' events share one `max_events` of 50,000, split fairly by machine and cut
   from the busiest first (c: `store.rs` `activity_prune`, `fair_shares`); 19 teammate machines keep 2,631 each, about
   12 agent-hours at the 226 tool events an hour measured here (m-2; those agents are shell-heavy reviewers, so the real
   mix differs, the size of the problem does not). And only the origin serves its events (c: DESIGN.md "Replication"),
   so a newcomer or a returner gets history only from computers that are on.
6. **"Nothing new needs sharing to place people."** Only edits made by file tools carry a path. A shell call's target
   is a command kind (c: "Redaction"), so `sed -i`, formatters, codemods, generators and `git mv` place nobody, and
   REASON's "a change that touches 300 files is in every part" is mostly "in no part". Section 9 sends the paths a turn
   changed by any means (owner's decision 2).
7. **"Never totals, ranks or hours per person"** is already broken by an agreed screen: `/api/team/days` gives every
   teammate's session start and end for 14 days and Team draws them (c: docs/page.md 320). Owner's decision 3.
8. **Principle 4, "how finely it is cut may depend on the work; what a name means may not"**, does not hold together:
   if the cut depends on the work, which part holds a file depends on the work (m-A). It holds only if the name is the
   path itself and the cut is just how much of it one view says. That is this design.
9. **"17.2 screens on a phone."** There is no phone: the page is served on 127.0.0.1 (c), collab: "On a phone:
   nothing". 400 px is a narrow window beside an editor.
10. **The effects row "a cut changes at most overnight, never while you look"** was not kept by A (rerun at each pull,
    regrouping 0.38 to 0.67 times a person-day, m-1). Here there is no cut to change.
11. **"The page should get quieter per person as the project grows, never longer."** Not in the densest team: posthog's
    twenty most alike people would see a median 6 near sessions, 17 at p90 (m, section 2). "Far shorter than the day" is
    what can be promised.

12. **Round 2, REASON again: "near" was treated as memory only** (REASON's own measures are of where a person worked,
    never of where they are now). The question people ask (Q1) is about now. Measured (`e/now.py`, section 2), the past
    alone shows 35 to 74 % of the pairs who meet, and adding the folders you work in today adds 10 to 19 points for one
    or two rows. One folder up floods (hass: 91 rows at p90, 11 % of them meet). So both REASON and round 1 of this
    design were wrong to say "nothing else makes it near".

### Where round 1 of this design was wrong (the judges' questions)

- **Q1** was answered from the past alone, so the page said "none near yours" about people working in your folder at
  that moment, and the band and status line had no words at all (the answer lived only on the page). Cause: the rule,
  not the drawing. Fixed in 3.3 and 5.7.
- **Q2** answered "what is open" with a clock of all day squeezed to the left and people in git's spelling, newest
  first, so a passer-by of yesterday stood before the person who changed it thirty times. Cause: the folder page's order
  and missing "open now" sentence. Fixed in 5.2.
- **Q5** named the folder twice, said "itself", and called rows "odd ones out" that sat inside the main part under
  another parent (`components/seer` and `views/seer`). Cause: rows were joined by path only; a session's sentence now
  names the part by its folder name across trees (5.4).
- **Q6** gave a lead (no own files) the line "in no file you changed lately", which is true and useless, and `?held=1`
  showed nothing because the stub ignored it. Cause: the lead state had no content of its own. Fixed in 5.1.
- **Q7** was a list of files, not a shape in time, and counted people wrong (it kept the last person per file). Fixed
  in 5.6.
- The world itself was wrong: one merge was one session, so carol had four sessions at once at midnight and seven-minute
  sessions stood apart from their own continuation; stitches were drawn between one person's own sessions; "Before
  today" was stub text. `worlds.js` now joins one person's merges within 60 minutes, keeps at most two open at once, cuts
  what ended more than 14 days ago, never stitches a person to themself, and pours real labels and files into Before
  today (REAL.md).

### The attacks

Right, and taken: A's foundation fails three ways; B's `find_work` breaks collab rule 2; the store; "nobody" where
Huddle cannot know; the size switches flap; common ground; B's small-folder rule (Huddle's `src/daemon` is "small" on 58
days of 60); own wide changes flood the author's page; `/clear` multiplies sessions; A's "Seen by the 20 people" is not
`may_see`; A's ticks and grey hair break the theme; recency names a passer-by.

Overstated, with evidence:
- **"Agents increasingly write by shell; 81 % of tool calls."** Measured on this workflow's reviewer agents, which write
  their files by heredoc (m-2 says so). Claude Code's coding sessions edit with Edit and Write. The case for sending
  command-changed paths rests on codemods, formatters, generators and moves (one file name in 10 or more folders in 17 to
  88 % of changes over 100 files, m-B), and holds without the 81 %.
- **"Interruptions concentrate"** is true of any rule that names people who know the code. With git's regulars (section
  3.8) the top two of a repository get 16 % of answers for 8 to 10 % of its changes (hass 34 % for 25 %) (m,
  `ask2.out`): a little more than recency's 11 to 12 % (hass 31 %). The design accepts it and limits what a name invites (mail, never
  a knock; section 7, row 11).
- **B's lead in early warning** (68 to 93 %) is real but costs twice the rows. Without its folder rule the warning keeps
  most of the lead and loses most of the rows (section 2).

---

## 2. What I measured

**Near by file, replayed** (`d/near.py`, outputs `near40.out`, `near-posthog.out`; 56 days; changes of 100 files or
fewer; teams of 5 or 20 chosen as the attacks chose them, 12 seeds each, the same teams for every rule). A teammate's
session is open on your page when it changed a file you changed in the 14 days before. `near.py` applies
`rule.js`'s `shared` and `memory` in Python, with the same lists (lock files, vendor and snapshots are already left out
by `load.py`). "This design" leaves common ground
(section 3.1) out of your memory and leaves out your own changes of more than 40 files (30 for posthog's slower run). A
collision is x changing a file, then y changing it within 3 days; "shown before" means some change of x was open on y's
page before y's change. B's numbers come from the same script running B's rule as written (it reproduces the first attack's figures for B within
2 points); A's are the first attack's replay on the same teams (m-1).

| team of 20 | open rows, median / p90 | added after your first session | open rows with no same file in 3 days | collisions in code, shown before | all collisions, shown before |
|---|---|---|---|---|---|
| k8s | this 0/3, A 0/3, B 0/4 | 0/1 (B 0/2) | 31 % (B 47 %) | 63 % (B 68 %) | 59 % (A 30 %, B 68 %) |
| grafana | this 1/3, A 1/4, B 3/8 | 0/2 (B 1/5) | 46 % (B 57 %) | 55 % (B 70 %) | 44 % (A 28 %, B 73 %) |
| sentry | this 2/6, A 3/10, B 6/13 | 1/4 (B 3/10) | 42 % (B 57 %) | 67 % (B 82 %) | 63 % (A 49 %, B 82 %) |
| hass | this 0/3, A 0/2, B 4/15 | 0/2 (B 2/11) | 37 % (B 43 %) | 68 % (B 91 %) | 33 % (A 22 %, B 77 %) |
| posthog | this 6/17, A 7/21, B 15/31 | 4/13 (B 9/24) | 25 % (B 34 %) | 85 % (B 93 %) | 83 % (A 72 %, B 93 %) |

Teams of 5: open rows median 0 to 3, p90 1 to 8; collisions in code shown before 62 to 95 % (k8s 74, grafana 74, sentry
78, hass 62, posthog 85, ruff 95). In 0 to 19 % of collisions the second person had changed nothing in the 14 days
before (hass 13 to 19 %): no memory rule can warn them. Collisions in common-ground files are 3 to 62 % of all (hass
62 %, grafana 38 %); this design gives them no early warning, only the stitch (section 7, row 3). Set iteration in the
script makes the collision counts move by about 2 % between runs.

**Reading:** against A, this shows as many rows or fewer on the median day (at p90 one more in hass) and warns earlier
everywhere. Against B, it keeps 75 to 93 % of B's warnings in code with at most 40 % of B's rows on the median day
(20 to 75 % at p90).

**Round 2: near by where you are now** (`e/now.py`, outputs `e/o.sentry`, `e/o.grafana`, `e/o.ruff`, `e/o.posthog`,
`e/o.hass`, `e/o.sentry.busy`; the same teams, 56 days). A pair meets when both change one same file (not common
ground) within that day and the 3 after. PAST is round 1's rule. NOWD: the teammate changed a file in a folder (the
file's own folder) that you change that day. NOWD- counts only your changes merged before theirs, which is all a live
session can know: the truth lies between P+D- and P+D. One merge stands in for one session, so "that day" is coarser
than a session; P+D is an upper bound.

| team of 20 | rule | rows median / p90 | meeting pairs shown | shown pairs that meet |
|---|---|---|---|---|
| sentry | PAST | 2 / 6 | 44 % | 48 % |
| sentry | P+D (this design) | 3 / 8 | 60 % (P+D- 53 %) | 48 % |
| grafana | PAST | 0 / 3 | 39 % | 36 % |
| grafana | P+D | 1 / 4 | 58 % (P+D- 49 %) | 42 % |
| posthog | PAST | 7 / 16 | 61 % | 65 % |
| posthog | P+D | 9 / 20 | 71 % (P+D- 67 %) | 63 % |
| hass | PAST | 0 / 3 | 36 % | 39 % |
| hass | P+D | 0 / 5 | 49 % | 39 % |
| hass | one folder up (P+DD) | 19 / 91 | | 11 % |
| sentry, the 20 busiest | PAST 40 %, P+D 52 % | | | |

Teams of 5: PAST 35 to 74 %, P+D 51 to 84 % (ruff 74 and 84, sentry 54 and 71, grafana 56 and 69, posthog 65 and 76,
hass 35 and 51). A same file today alone (NOWF) shows only 25 to 45 %. **The uncomfortable part:** even P+D leaves 29 to 51 % of meeting pairs folded at
twenty, and 37 to 61 % of the rows it opens never meet. The rest meet on a later day in files neither had yet: no rule
can see that today. What prevents it is the stitch (within 2 hours of the second edit) and the band's same-file words.

**Folder rows from `rule.js`** (`d/run-rule.js`, `rule.out`; last 180 days):

| | sessions over 100 files | turns of 30 to 60 files |
|---|---|---|
| rows | 12 (of at most 12) | 7 to 8 (of at most 8) |
| largest row | 31 to 71 % of files | 31 to 68 % (django: one such turn) |
| three largest | 68 to 92 % | 74 to 89 % |
| rows of one file (the odd ones out) | median 1 to 3, p90 3 to 8 | median 1 to 2, p90 3 to 6 |
| one file name in 10+ folders, said as one row | 0 to 67 % (hass 67, k8s 48) | 2 to 78 % (hass 78) |
| a folder too wide to open whole ("23 more folders in ...") | 48 to 80 % | 18 to 48 % |

Common ground is in 10 to 24 % of changes and the whole of 1 to 6 % (Huddle's own repository: 34 %, its top-level
DESIGN.md and Cargo.toml). A folder word typed into Find (40 drawn per project, searched over 14 days of paths) answers
with one folder in 43 to 93 % of cases, p90 1 to 5 folders.

**Whom to ask** (`d/ask.py`, `ask.out`; a person changes a folder they had not changed in 14 days):

| | recency (newest other in 14 days) names someone | ... a passer-by (at most 1 change there in 90 days) | git regulars (2+ changes in 90 days) name someone | recency names nobody, regulars name someone |
|---|---|---|---|---|
| django | 49 % | 72 % | 41 % | 26 % of those |
| ruff | 53 % | 27 % | 60 % | 23 % |
| k8s | 58 % | 46 % | 66 % | 30 % |
| grafana | 68 % | 47 % | 68 % | 31 % |
| sentry | 70 % | 31 % | 76 % | 35 % |
| hass | 63 % | 39 % | 79 % | 54 % |

One folder up, regulars name someone in 81 to 97 %. Regulars never name a passer-by, by construction, and need no Huddle
history: they work for someone new on day one, for someone back from leave, and when the store was cut.

**The store, arithmetic on measured rates** (m-2: 226 tool events an agent-hour, 81 % shell, 17 % read, about 2 % edit
and write): today 2,631 events per teammate machine at twenty people is about 12 agent-hours. Section 9 keeps edits and
writes whole and turns everything else older than 24 hours into one row per session, class and 10 minutes: about 18
rows an agent-hour plus the edits (about 23 in all). Compaction alone is not enough, because the last 24 hours stay
whole: a person who runs two agents six hours a day fills about 2,700 rows in that day, more than today's share. So each
teammate machine also gets a floor of 10,000 rows: a day whole plus about 300 compacted agent-hours, against the 156
that person makes in the other 13 days. About 2 MB a machine at 200 bytes a row. Not measured on real coding sessions;
build step 1 measures it first.

---

## 3. The rule, in words (runnable as `parts/rule.js`)

Plain JavaScript, no imports, no DOM, no clock; `window.HUD.where` in the page (`HUD.nav.place` already names screens),
`module.exports` in node. Nothing it computes is stored or sent.

1. **Common ground** (`shared`). A file at the top of a repository; a file under `.github`, `.gitlab`, `.circleci`,
   `.buildkite`, `locale`, `locales`, `i18n`, `translations`, `generated`, `__generated__`, `vendor`, `node_modules`,
   `__snapshots__`; a manifest or lock file (`package.json`, `pyproject.toml`, `setup.cfg`, `Cargo.toml`, `go.mod`, their
   locks, `CHANGELOG*`, `CODEOWNERS`, `OWNERS`) anywhere; a `.snap` file. Common ground makes nobody near anybody and is
   listed last in any list of files as "shared files". A same file there is still a stitch.
2. **Your files** (`memory`). The files your own turns changed in the last 14 days, from your history and your own
   events (both on your computer), without common ground, and without any turn that changed more than 40 files (a sweep).
3. **Near** (`near`). A teammate's session of today is near you when it changed one of your files, or a file in a folder
   (the file's own folder, not one up) that your own turns changed today (not common ground, not a turn over 40 files).
   Nothing else makes it near: not a word, a branch or a time. Strength, for ordering and for the band: a same file
   within 2 hours (the stitch) 3, your file 2, your folder of today 1. At most 8 near rows stand open; beyond that the
   weakest fold first (a folder alone gives way first). This rule lives in `proto/src/where.js` and `proto/src/parts.js`
   (`P9.fold`, `nearness`); `parts/rule.js` still holds round 1's memory-only rule and was not brought level (see what is left).
4. **What a folder is called** (`say`). Its path. One or two folders deep, whole (`services/identity/`); deeper, its last
   two after `.../` (`.../token/handler/`); the top is "the top of acme/web". The whole path is in the title (hover) and on
   the folder's page, so the short form never hides which folder it is.
5. **Folder rows** (`rows`), for a session (at most 12 rows), a turn (8) and a list of files (8). Common ground goes to
   its own last row. A file name found in 10 or more folders and a quarter of the files or more is one row ("BUILD.bazel
   in 120 folders"). Then: start with one row, the top; open the row with the most files into its folders (and a row for
   the files lying in it, "pkg/server/ itself"), a folder whose only content is one folder being said by the deepest
   such; stop at the limit. A folder too wide to open whole gives its largest folders a row each and keeps the rest as one
   row, "23 more folders in .../views/". A test folder and one code folder of the same name in one view are one row
   ("zwave_js, with its tests"), never for names that mean nothing alone (`utils`, `web`, `api`, about 35 of them).
   Rows stand in the order the work first reached them, so a growing session adds rows at the end. The sweep row and
   the shared row come on top of the limit.
6. **Find** (`find`). A folder answers when the words of one of its names (camelCase, snake_case and kebab-case split)
   hold the query's words as a run; a file when its name does. Every folder of that name answers, in every repository,
   each with its path; a folder inside another answer is said by the outer one.
7. **Busy** (`busy`). A project folds what is not near you when 3 or more other people (people, not sessions) had a
   session on one day of the last 14; it stops only after 28 days without such a day. Decided at the first look of a day
   on this computer, never while someone looks; the one date it remembers is kept on this computer only.
8. **Whom git names** (`regulars`). From `git log --since=90.days` of the folder in your own checkout: people other than
   you (by your git email) with 2 or more changes there, most changes first, then newest, at most 4, bots left out,
   never a count. A git name whose email is a teammate's is said by their Huddle name.

---

## 4. What appears at which size

| | two friends, one repository | five, one monorepo | twenty, 24 repositories | everything in one folder |
|---|---|---|---|---|
| project day: near rows open, the rest folded | no (not busy) | yes | yes | yes; near is the same file only, as everywhere |
| `Find` and the folder's page | no | yes | yes | yes |
| "While you were away" | no | yes | yes | yes |
| band line 1 names only near people | no, collab's line as designed | yes | yes | yes |
| repositories as one phrase in the header | no | when the names need more than one line | yes ("24 repositories") | no |
| folder rows in a session (over 12 files) and a turn (over 8) | yes | yes | yes | yes |
| "That turn's changed lines are not kept here." said once | yes | yes | yes | yes |
| "This computer holds ... from" where the store or an away computer cuts the 14 days | yes | yes | yes | yes |
| files changed by commands sent as paths (decision 2) | yes | yes | yes | yes |

**What two friends see.** Today's screens. Three things can differ, and only when true: a turn of more than 8 files or a
session of more than 12 lists folders instead of one row per file (today a 45-file turn says "That turn is not kept
here." 45 times, big/turn-1440.png); that sentence is said once; a friend's agent that ran a formatter shows the files it
changed. A third friend who works makes nothing change until there are 3 others on one day; the first busy day says why,
once (5.1).

---

## 5. The screens, every state, with their words

Marks only from draw.js: band, strand with bells, hair, pill, stitch and stitchWords, axis, now, who, title, wait, btn,
lnk, reveal. No new mark, no box, no badge, no tick per person, no colour that is not a person. Dark mode needs nothing
of its own: every mark is draw.js's and every colour a page variable.

### 5.1 The project day, busy project, as alice (20 people, 24 repositories, 64 sessions today)

Today (big/project-1440.png): three lines of repositories, two of people, six of 64 sessions in view, 9.7 screens.

**1440 x 900, top to bottom**
1. Header as today, except the repository names: when they would take more than one line, they are one underlined
   phrase, `24 repositories`; pressed, the list opens in place under it, one press closes it.
2. "While you were away" when it applies (5.6).
3. The axis, as today.
4. The open rows, in today's order rule (waits for you first, then sessions that changed one same file next to each
   other): your own sessions (full band); every session that waits for you, that you are in, or that wrote to you or you
   to it; and the **near** sessions. A near row is today's row with one change, in its meta line:
   `Claude Code on bob's computer, on main, changed .../ledger/limits.rs, which you changed Tue, Write`
   or, with more: `changed .../ledger/limits.rs and 2 more files you changed since Mon 14 Dec`; or, by folder only:
   `changed .../ledger/rules.rs, in a folder your ledger-policy works in now`. A file is always said with its folder
   (5 shared files are never "1 file"). A weekday alone only within six days; older, `Wed 16 Dec`. The meta line wraps
   at 640 px, never runs under the strand. File names are links to the File view.
   Today's stitch, `limits.rs` / `changed in both`, where your session and theirs changed it within 2 hours. One
   stitch per pair of sessions, at the first file, `agentWriteApprovalBlock.tsx` / `and 1 more changed in both` when
   they share more (round 1 drew one per file, and two files found minutes apart printed their names on one spot).
5. **The fold**, one row at the pitch of a session row, only when at least one session is not open:
   - name (D.title, day form), one heading in both states: `31 more sessions today`
   - line: `By carol, dana, eli and 10 others, none near yours.` (alphabetical, the first three, then the true count of
     others: round 1 said "and 1 more" for five people). When two folded sessions changed one same file within 2 hours,
     that comes first: `Two of them changed one same file: limits.go, eli and fay, and 2 more pairs.` When someone's
     only link to you is a file in your own sweep (a turn over 40 files): `rosa changed 3 files that your turns of over
     40 files changed too; a file in such a turn alone is not near.` (round 1 said "in no file you changed lately",
     which was false after a sweep).
   - the rule, grey, one line: `Near: a file you changed in 14 days, or a folder your sessions changed today. Show them`
     (`Show them` and `Fold them` are D.lnk links in ink, not buttons).
   - its drawing: a pill (D.pill, h 6) for each folded session over its hours, in its person's colour, on at most two
     lanes 5 px apart (at 400 `+3 at once` stands under the lanes, at the left, so it is never cut); each lane a hair (D.hair) from its first pill to its last, not across the whole day (a hair across
     the day read as presence all day); where a third would stand at once, `+3 at once` in grey at the lane's end.
     Round 1's version b is gone.
6. "Before today", as today (DECISIONS 31).

First screen: header about 190 px, axis 40, your row and a median of 0 to 2 near rows 104 each, the fold 104: the fold
is above 900 px on the median day in every project measured but posthog (median 6 near rows).

**States**
- `Show them` pressed: the pills grow into strands in place (D.reveal, once; nothing with reduced motion), in the order
  they began, the same on every computer; the name becomes `31 more sessions today, not near yours`, the meta ends in
  `Fold them`. It stays open on this computer until tomorrow.
- A session becomes near during the day (its first change to one of your files): it leaves the fold and is added at the
  end of the open rows, above the fold, with the reveal. Nothing above it moves. Measured: median 0 to 4, p90 1 to 13 a
  day (section 2).
- Nothing near: your rows, then the fold with `none near yours`.
- You changed nothing here in 14 days and nothing today (a lead, someone new, someone back after a long time): the
  fold's line reads `You changed no file in payments-api in the 14 days this computer keeps, so none is near yours.`
  and then what a lead needs from the same sessions: `Today two people changed one same file: limits.go, eli and fay.`
  and `One session changed over 100 files: carol's onboarding-package (108).` (`?lead=1` in the prototype removes
  the viewer's own sessions so this state is real.)
- Every other session is near: no fold row.
- One folded session: `1 more session today, by carol, in no file you changed lately`.
- The first busy day, once, inside the fold row under its heading, in ink: `New today: from this day on, sessions near
  none of your work fold here.` Said where the folding is, not above the axis (round 1 put it above the axis with a
  `Show them` that was not a link). Never said again; nothing is said when the project stops being busy.
- At most 8 near rows stand open (alice in round 1 had 15): the weakest by strength (3.3) fold first, and the fold's
  line still names them.
- A teammate's computer away: as today (D.away on their strand).

**400**: header as today's 400, `24 repositories` on its own line; open rows in today's 400 layout (title, line, meta,
strand under), the meta's `changed limits.rs, which you changed Tue` on its own line; the fold as `31 more sessions
today` (600), `not near yours: carol, dana, eli and 10 others`, the hair with pills at full width, then `Show them`.

### 5.2 A folder's own page (the place for a part of the code)

Reached by pressing a folder's words wherever they stand: a folder row in a session or turn, the folder line of a file
row (`.../src/queue/`), a Find answer, the files of "While you were away". Address `#folder=acme/identity:services/
identity`, or `#folder=word:identity` for a word found in several folders; the state is in the page too. The Project tab
stays marked; Escape or `Project` returns to where you were, at the same scroll. Busy projects only.

**1440**
1. Headline, 40 px, 500: the folder's last name, `identity` (for a word, the word).
2. Under it, 15 px grey, which folders this is, paths in mono, each pressable to narrow the page to it:
   `acme/identity: services/identity/ and tests/identity/. acme/identity-web: src/identity/.`
3. Grey, one line: `Not a room: what shows here shows to everyone who sees acme/identity's work in Huddle.`
4. First, 23 px ink, what is open now and whose: `Open here now: carol (onboarding-package, settings-7) and rosa
   (explore-groupbyselector).` or `Nobody's session is open here now.` (round 1 made the reader find it in a drawing).
5. **Today**, the drawing: the clock from the first session open or ended in the last six hours to now (round 1 drew
   from midnight and crushed the work to the right), open sessions first, each row its name, `Claude Code on carol's
   computer, changed .../components/newWidgetBuilder.tsx and 3 more here`, the strand or band, and at its right end
   `Ask to join` (a teammate's open session), `Open` (yours) or `Ended 00:07`. An older session stands as words without a
   squeezed strand. None: one ink line, `Huddle saw no agent change here today.`
5. The right column (where the project day keeps its right column), words only:
   - **Who knows it** (600): one line a person, at most five, most first by how much each changed here (git's 90 days
     and agents' held days; the count orders, it is never shown), one person once whether git or Huddle saw them
     (round 1 said carol twice, once as git's "Carol Ng"): `carol, agents here today, in git today, Write`;
     `Lena P. Larsen, in git yesterday, not in this team`. Grey under them: `Most first: by how much each changed here,
     in git over 90 days and by agents over the days held.`
     `CODEOWNERS names @acme/identity-team.`
     grey: `This computer holds teammates' work here from Sat 20 Dec; dana's computer is away since Fri 18:02.`
     Without a checkout: `acme/identity is not checked out on this computer, so git and CODEOWNERS are not read.`
   - **In the code**: `services/identity/CLAUDE.md`, `AGENTS.md`, `README.md`, those that exist, as links to the File
     view. No line when none exists.
   - `Start a session here` (D.btn, outlined): the New session row with the folder set (exists: new-session-folder).
6. Not on it: messages to a folder, followers, members, owners Huddle keeps, a description, decisions, counts, hours,
   days per person, what anyone read, a button that knocks.

**States**: nothing in the days held, `Huddle saw no agent change here since Sat 20 Dec.` (never "nobody"); a path not in
this checkout at HEAD (moved or not pulled), grey: `This folder is not in this computer's checkout of acme/identity.`;
a word with no folder answers in Find and opens no page.

The header keeps the project's name and says `Back to the day`, on this page and on a teammate's session page (round 1
left the header empty there).

**400**: headline 28 px; the paths wrap, never cut; Open here now; Today as the project day's 400 rows; then Who knows
it, In the code, Start a session here, in that order.

### 5.3 Find

- `Find`, underlined, at the right end of the tabs line on a busy project; `/` on any page opens it. A field takes the
  tabs' place (as wide as the tabs), placeholder `A folder, a file, a person or a session`.
- From the second letter, answers in the page under the header, from the page's left edge, pushing the day down: no
  card, no shadow, no fill (round 1's card hid the page and was misaligned). The groups stand side by side at 1440, one
  under another at 400. The selected answer is underlined, not filled. Paths are mono. In four groups, `and 12 more`:
  - folders: `identity: services/identity/ and tests/identity/ in acme/identity, src/identity/ in acme/identity-web`
    (opens the page for the word; each path opens its folder);
  - files: `handler.py in .../identity/token/, changed yesterday 15:10 in bob's ledger-policy-21`, newest first; more
    than 8 files are folder rows (`14 files in .../checkout/`);
  - sessions, by name and by the paths they changed, newest first, each with person, day and hours and, when found by a
    path, how many of its files hold the word and one of them said from the folder holding the word:
    `explore-logs, carol, Tue 22 Dec 13:59 to 14:57, 2 files: .../searchSyntax/tokens.tsx and more` (round 1 listed
    no session for "token");
  - people: `bob` opens the person panel.
  - last, grey (first at 400, so it is never under the fold): `Searched paths and session names this computer holds:
    teammates' work from Sat 20 Dec, yours from 23 Nov. dana's computer is away since Fri 18:02.`
- On the project day, while the field holds a query, matching sessions stand forward and the rest step back (Team's
  `tm-miss` look), and a stitch steps back with its rows when neither matches; matching folded sessions come out of
  the fold until the field is cleared.
- Nothing: `Nothing this computer holds changed a path with token and handler since Sat 20 Dec. Huddle sees paths and
  session names, not what anyone wrote.`
- Enter opens the first answer; arrows move; Escape closes and gives focus back.
- **400**: `Find` on its own line under the tabs; the field full width; the answers under it, wrapping.

### 5.4 A session that changed more than 12 files (Q4)

Today (big/session-1440.png): one row per file, "431 more files", four screens.

- Over the rows, 15 px ink. When one folder name holds half the files or more across trees (the first name under the
  repository's generic folders such as `static/app/`, `components/`, `views/`), it is said once:
  `508 files in 59 folders, 82 % in folders named seer: .../views/seer/ (230) and .../components/seer/ (172) and 3 more.`
  (A name is a folder name's first word, so `seerExplorer/` counts as seer.) Else:
  `480 files in 23 folders, most in .../services/ngalert/ (312) and .../features/alerting/ (96).` Grey under it: `Look first: limits.go, which carol's session changed too today. One file each in pkg/setting/,
  docs/ and 3 more.` (`Look first` names at most three things: files another session also changed today, then the rows of
  one file. Each scrolls to its row and opens it.)
- The rows of section 3.5, at most 12, in the order the session reached them; the sweep row (`BUILD.bazel in 120
  folders`); last, `4 shared files: package.json, .github/workflows/ci.yml and 2 more`. Each row is today's file row with
  a folder in place of a file: the folder's words in mono, under them grey `312 files, +3,400 -1,210` (lines for your own
  and joined sessions only), and on the session's clock today's small bar at each turn that changed files there, in the
  driver's colour. Pressed, the row opens into today's file rows under it, the rows below sliding down; one open at a
  time.
- A teammate's session you are not in: the same rows from its paths, no lines, and under the sentence: `Huddle has the
  files bob's agent changed, not their lines.` Its line says the day: `Claude Code on quinn's computer, today 14:10 to
  now.` Your files are said once: `Look first: index.spec.tsx and index.tsx, which you changed Sun 13 Dec.` (round 1 said
  the clause twice and `Back to the day` twice).
- A live session: rows are worked out again at each turn's end, never during a turn; a new folder comes in at the end
  with the reveal.
- **400**: the sentence wraps; each row is its words and count on one line with the bars under it.

### 5.5 A turn that changed more than 8 files (Q5)

- `That turn's changed lines are not kept here.` once, under the prompt, when true.
- `38 files in 8 folders, 100 % in folders named seer: .../views/seer/ (24) and .../views/seerExplorer/ (11) and 2 more.`
  `Outside seer:` names the rows that lie outside the named part, said once; a row inside it is never an odd one out.
  A folder row is its parents grey, its own name bold, `16 files right in it`, and its cell on the turn `305 added, 58
  removed` (the count is on the row already). The turn's mark on the clock keeps the turn's own count of files (round 1
  showed the count of folder rows).
- The rows (at most 8); with 4 rows or fewer every row is open, beyond that each opens when pressed. A sweep is one row,
  `quality_scale.yaml in 50 folders`. The rows of one file are the odd ones out and are named in the sentence.
- **400**: as 5.4.

### 5.6 While you were away (Q7)

- When: the first look of a day on a busy project, when your last session in it ended two or more days before.
- Over the project day, 23 px ink, at most three lines (the Team's sentence form), every person counted (round 1 said
  three names for five people):
  `While you were away, Sun 20 to Wed 23, alice, carol, jo and 2 others changed 10 files you had changed:
  projectInstall/scmCreateProject.tsx (carol, today), onboarding/onboarding.tsx (carol, today) and 8 more. Show them`
  Grey, when true: `6 of them came in alice's and carol's changes of over 100 files.`
  None: `While you were away, Fri 19 to Mon 22, no teammate's agent changed a file you had changed.`
  Grey, when true: `This computer holds teammates' work from Sat 20 Dec; dana's computer was away Fri 18:02 to Sun 09:10,
  so dana's work then is not here.` More than 14 days away: `Huddle keeps 14 days; before Tue 9 Dec is not here.`
- `Show them`: a shape in time, not a table. An axis from `you left Sun 22:37` through each midnight to `now`; a row per
  person, a hair across the time and a pill for each of their sessions that changed your files, over its hours; beside
  it the session's name (a link) and its files in mono (`.../projectInstall/scmCreateProject.tsx`), `(508 files in
  all)` for a sweep, `and 2 more`. "Your files" here are those
  of the 14 days before you left; common ground left out.
- It is worked out at the first look and stays as it is until the day ends; it never grows under the reader when an
  away computer comes back (the grey line keeps saying what was missing, and `Show them` lists what is held now).
  **400**: the sentence first, wrapping, then the same.

### 5.7 In the agent

collab/DESIGN.md's band line 1, the status line and the Codex footer, on a busy project, name only near people, from
the same strength as the page (`P9.band` in the prototype; `e/band.out` prints it for every person of three worlds): a
same file first (only an open session, so "too" is true), then your file, then your folder of today; one per person; at
most two, then `and 3 more near`. Measured words:
`carol edits agentWriteApprovalBlock.tsx too · quinn changed 2 files you changed since Sun 13 Dec` (alice);
`rosa changed metricsVisualize.tsx, which you changed Tue · alice changed 9 files you changed since Tue 15 Dec` (carol);
`pia changed formulas.py, which you changed Tue · carol works in .../app/components/, as you do today` (rosa).
Status line: `2 near: carol, quinn`. Nobody near: nothing (collab's line as designed).
Below the switch, collab's line as designed. No tool gives an agent any of this; nothing reaches a model unless the
person passes it in (collab rule 2). `huddle find` and `find_work` are not built.

### 5.8 Team

Unchanged, but for one grey line at the left of its axis when the store or an away computer cuts a teammate's 14 days:
`This computer holds teammates' work from Sat 20 Dec.` (DECISIONS 36: never say nobody worked where Huddle cannot know.)

---

## 6. The seven questions, at each size

Steps are presses, keys and typed words, from the page being open.

**Q1 Is anyone near what I am doing now, who, and is it one same file?**

| size | answer |
|---|---|
| two friends | As today and collab: band `bob in web · bob edits retry.py too`; on the page both strands and the stitch `retry.py` / `changed in both`. 0 steps. |
| five | Band: `eli changed 2 files you changed since Thu 10 Dec` (alice, five world); status `1 near: eli`. Page: your row, eli's row (meta `changed .../server/server_test.go and 1 more file you changed since Thu 10 Dec`), the stitch when it is one same file within 2 hours, then the fold. 0 steps. |
| twenty | Band: `carol edits agentWriteApprovalBlock.tsx too · quinn changed 2 files you changed since Sun 13 Dec`. Page: median 1 to 3 near rows (posthog 9), by your files and by the folders you work in now (`changed .../modals/x.tsx, in a folder your modals-2 works in now`); the fold names who else and its rule. A same file is a stitch, nothing else is a mark. 0 steps. |
| one folder | Near is by file anyway: `changed team.js, which you changed yesterday`. 0 steps. |

Misses, said plainly: at twenty, 29 to 51 % of the people you go on to meet in one same file within 3 days are folded
at the moment you look (section 2, round 2), because they meet you on a later day in files neither had touched. Those
are seen only at the moment, by the stitch and the band's `edits ... too`. Round 1 said "15 to 45 % of collisions"; that
counted collisions, which repeat for the same pair, and hid how many people it was.

**Q2 I am about to work in identity: who is there or was lately, what is open, whom do I ask?**

| size | answer |
|---|---|
| two friends | No folder page. Team and the project day show the other person and their sessions. 0 steps. |
| five, twenty | `/`, `identity`, Enter: the page for the word, with its folders named. First line: `Open here now: carol (onboarding-package, settings-7) and rosa (explore-groupbyselector).`; under it the sessions of the last hours drawn, each with `Ask to join`; Who knows it, most first, Huddle names where git's address is a teammate's, each with `Write`; CLAUDE.md as a link; `Start a session here`. 3 steps (2 when a folder's words are on screen: press it). |
| one folder | `/`, `team`: the files `team.js`, `teamdraw.js`, `team.rs` answer as files; Enter opens the newest one's session. 3 steps. |

What it cannot answer: an open question or a decision about identity that lives in nobody's files. That is in the
repository (CLAUDE.md, reviewed as code) or with a person.

**Q3 Where is the session that changed the token handler yesterday?**

| size | answer |
|---|---|
| two friends | `Before today`, `Yesterday`, the day's rows name their files. 2 steps. |
| five, twenty | `/`, `token`: sessions newest first with person, day and hours and the file that holds the word (`explore-logs, carol, Tue 22 Dec 13:59 to 14:57, 2 files: .../searchSyntax/tokens.tsx and more`), folders, files. Enter opens the first (a teammate's: its files only, with its day in the header). 3 steps; the grey line says what was searched and which computers were away. |
| one folder | the same, by file name. 3 steps. |

**Q4 This session touched 480 files: what did it do, where should I look first?** At every size: open it; the sentence
(`480 files in 23 folders, most in ...`), `Look first: ...`, 12 folder rows on about one screen instead of four. 0 steps
to read the shape, 1 per folder opened.

**Q5 This turn touched 45 files: which folders, and the odd one out?** At every size: open Turn; `That turn's changed lines
are not kept here.` once if true; 7 or 8 folder rows; the sentence names the part by its folder name across trees and
says `Outside seer:` only for rows that really lie outside it; none when there are none (round 1 called a folder inside
the part the odd one out). 0 steps.

**Q6 I lead: what is going on that I should know, without reading 64 rows?**

| size | answer |
|---|---|
| two friends | Not a question. |
| five, twenty | A lead has no files, so nothing is near: the fold row says so in one line and then what a lead needs: `Today two people changed one same file: limits.go, eli and fay.` and `One session changed over 100 files: carol's onboarding-package (108).`; its strip shows when the 12 sessions ran. What waits for the lead is open anyway. Team is the lead's screen for who is where. `Show them` opens the rest. 0 or 1 step. |
| one folder | As five. |

Huddle does not say who is stuck: it sees busy and idle, not trouble, and an idle measure would become a measure of a
person. The knock (collab moment 1) is how someone stuck is seen.

**Q7 I was away three days: what changed near my work?**

| size | answer |
|---|---|
| two friends | `Before today`, its day rows. 1 to 3 steps. |
| five, twenty | The sentence over the day: `While you were away, Sun 20 to Wed 23, alice, carol, jo and 2 others changed 10 files you had changed: ...`, the grey line on sweeps, and under `Show them` the shape in time: a row per person, a pill per session over its hours from when you left to now, its files beside it. 0 steps to know, 1 to see. |
| one folder | The same, by file. |

---

## 7. Effects: accepted, prevented, and how

| # | If we | then | then | so |
|---|---|---|---|---|
| 1 | open only sessions in your files of 14 days | no more rows than A on the median day, earlier warnings than A (section 2) | 25 to 46 % of open rows meet you in no file within 3 days | accepted: they are quiet strands with one line of why; only a same file draws a mark |
| 2 | drop B's folder rule | 5 to 23 points fewer warnings in code than B | someone new to a folder you share is seen at their first edit of your file, or by the stitch | accepted for at most 40 % of B's rows on the median day |
| 3 | leave common ground out of your files | no early warning for collisions in lock files, translations, root files (38 % of collisions in grafana, 62 % in hass) | those merges are mostly mechanical, but `requirements_all.txt` in hass is not | accepted; the stitch still draws them within 2 hours; wrong if teams report real trouble there |
| 4 | leave your own turns of more than 40 files out of your files | after your 300-file rename you are not shown everyone | everyone whose files you touched is shown your session | prevented the flood (14 against 3 rows a day for a week in grafana, m-1) |
| 5 | depend on 14 days of your own work | someone new, a new team, someone back after 14 days has no files | nothing is near them; 1 to 19 % of collisions had such a second person | accepted; the fold says why; the folder page's git names need no history |
| 6 | fold the rest | the lead sees all of it folded | presses `Show them` daily | it stays open until tomorrow on that computer; Team is the lead's screen |
| 7 | open rows by your files | two people's pages differ | "the third one down" fails on a call | names and paths are links; the fold's names are alphabetical; opened, it is in start order, the same everywhere |
| 8 | add near rows during the day | below what you read; the fold row moves down | median 0 to 4 a day, p90 1 to 13 | accepted, with the reveal, never inserted above |
| 9 | switch by people on a day | holidays of a team of three | the fold comes and goes | prevented: on at 3 others on one day of 14, off only after 28 days |
| 10 | count people, not sessions | `/clear` and parallel agents make more sessions | the switch does not flip for two friends | prevented; the fold says sessions and people |
| 11 | name git's regulars, most first | the people who know a folder are asked more (top two 16 % of answers for 8 to 10 % of changes; hass 34 % for 25 %), and most-first makes it stick to the same two | they tire of it | accepted, and worse than round 1's newest-first rotation (not measured: `ask.py` measured newest first); the page offers mail (`Write`), never a knock; `Ask to join` only on a session open now, which collab already gates by the host |
| 21 | make a folder of today near | your page grows while you work (1 to 2 more rows median) and folds back tomorrow | a row is near because you touched its folder an hour ago | accepted: 37 to 61 % of near rows never meet at twenty; the meta line says which reason, so a reader can discount it; at most 8 open |
| 22 | give the band words from the same rule | the agent's band says a name the person did not ask for | the person reads it while the agent works | as collab: quiet line, never sent to the model; the same strength as the page, so band and page never disagree |
| 12 | show "lately" on a folder's page | opened daily and written down, it rebuilds "carol in billing 9 of 14 days" | a lead tracks people by folder | accepted and said in DESIGN.md's privacy section: no screen shows totals, but sampling can; only the last day per person, no row of days, no ticks. Team already shows more (decision 3) |
| 13 | keep teammates' events within one cap | the busiest lose history first | the folder page and Team name the quiet people | prevented in part: compaction and a floor per machine; never hidden: `This computer holds ... from` |
| 14 | say what Huddle saw, not what happened | `capture = false`, a folder turned off, edits by hand, older peers | "nobody" would be false | prevented: every empty answer says `Huddle saw no agent change here since <date>` |
| 15 | send files changed by commands (decision 2) | formatters, codemods, `git mv` place people and make stitches | a formatter run over your file draws a stitch | accepted: it is a real conflict; its turn is a sweep, so it makes no "your files" |
| 16 | name places by path | a folder moved has two names for 14 days | after a move, your files are lost under the old path | your files are carried through git's renames when HEAD moves (build step 7); Find answers both paths |
| 17 | have no part names | no word for "the payment flow" across three folders | people type file and folder words | accepted; wrong if teams keep asking (section 8) |
| 18 | say a path short | two folders can read alike (`.../api/v1/`) | a wrong press | the whole path in the title and as the folder page's second line |
| 19 | give agents nothing | someone who wants their agent to know passes it in | slower than a tool | prevented a leak to the model provider (collab rule 2); `list_team` loses `doing` |
| 20 | let two friends see folder rows on a big turn | they notice a change | it reads better than 45 identical rows | accepted |

---

## 8. What would prove this wrong once people use it

Counted on a person's own computer (Huddle sends no telemetry) and asked of the first three teams:
- `Show them` is pressed on more than half of the days someone with work of their own opens a busy project.
- More than a third of stitches (one same file within 2 hours) are between sessions that were in each other's fold
  at that moment: the near rule misses what matters.
- Fewer than one in four open near rows ever meets the person in a same file within 3 days, and people say they read
  past them.
- People who write to a name from `In git` hear "I do not know this code" more than one time in three.
- More than one Find in four ends with nothing for a session the person knows exists.
- A team asks more than once a month for a place that is not one folder. Then a part list earns a place, as a file in
  the repository that every computer reads at its commit and people review, never computed by Huddle.
- With command-changed files, stitches double and most are formatter runs: then turns over 40 files make no stitch either.
- At twenty people, `This computer holds ... from` shows a start less than 7 days back on most days after build step 1.

---

## 9. What the daemon has, what is missing

| Needed | Has (c) | Missing |
|---|---|---|
| teammates' edits with paths, today | events with repo, class, path; overlaps of one file within 120 minutes; `may_see` | nothing |
| your files of 14 days | own events (own cap) and history with each turn's files | `memory` in the daemon (Rust, `src/daemon/activity.rs`), `near: [paths]` and the date you last changed each on every teammate session in `GET /api/view`; fixtures shared with `rule.js` so the two never differ |
| files changed by commands | snapshots before and after each turn, `diff-tree` (`src/snapshot.rs`, `src/daemon/history.rs`) | after a turn's snapshot, `diff-tree --name-status -M`; for each changed file not already sent in that turn, one `tool` event, class `write`, tool `turn-files`, target the path (a rename sends both paths, so people who knew the old one are told); at most 500 a turn; not for folders that are off, `capture = false`, or with history off (no snapshot). DESIGN.md's Redaction says it (decision 2) |
| a store that holds 14 days at twenty | `activity_prune`, `fair_shares` (`src/store.rs`) | `activity_compact`: teammates' events older than 24 hours other than `edit` and `write` become one row per session, class and 10 minutes with a count (a new column `n`, so strands keep their swells); a floor of 10,000 rows per teammate machine; `held: {from, away: [{person, since}]}` in `/api/view` |
| folder rows | file rows, `folded()`, `byKind` (`src/web/page.js`) | `rule.js` as `src/web/where.js`; rows by folder in Session and Turn; "not kept here" once |
| the fold and the switch | the view's sessions, the order rule, D.hair, D.pill | the fold row in `page.js`; `busy` with its one date in this computer's kv (`where.last_busy:<project>`) |
| Find | Team's field and `tm-miss` (`team.js`); the log; history | `GET /api/find?q=` (`src/daemon/web/find.rs`) over event paths (14 days), own history's files (30 days), session labels, live titles, people; with `held` |
| the folder's page | the view; New session row with a folder; File view reads the checkout | `GET /api/folder?repo=&dir=`: today's sessions there, last day per person in the log, `git log --since=90.days --format=%an%x00%ae%x00%at -- <dir>` in the local checkout (cached 10 minutes, own email left out), the last CODEOWNERS rule that matches, which of CLAUDE.md, AGENTS.md, README.md exist |
| while you were away | history's last own session | `GET /api/away`: since when, teammates' sessions that changed your files since then, `held` |
| your files after a move | git in the checkout | on a HEAD move, `git diff -M --name-status <old> <new>` carries your files to their new paths |
| collab rule 2 | `list_team` returns `doing` to agents (`src/mcp.rs` 225) | drop `doing` from `list_team` (outside this design, but its rule) |

**Frames**: none new. `WireEvent` is unchanged; command-changed files use its fields with a new tool name, which
`plain_tool` accepts (c: `activity.rs` 139 to 240).

**Older Huddles**: an older sender sends no command-changed files, so its sessions show as today. An older receiver
takes them as writes, draws and overlaps them as today. There is no name to disagree on: a path is a path at every
version, so a mixed team never splits one folder into two places.

---

## 10. The order to build it, each step useful alone

1. **Say what is held.** Count a week of events per agent-hour by class on a real team (a line in `huddle doctor`), then
   compaction and the floor; `held` in the view; `This computer holds ... from` on Team, and never "nobody". True at
   every size, and the base of every answer at twenty.
2. **Folder rows in Session and Turn**, and "not kept here" once. Helps two friends on their one big day.
3. **Files changed by commands** (decision 2). The stitch and the rows see formatters and codemods.
4. **Near and the fold**: `memory` and `near` in the daemon, the fold row, the switch, `24 repositories`, band line 1
   on busy projects.
5. **Find and the folder's page**, with git's regulars and the code's own files.
6. **While you were away.**
7. **Your files through renames.**

---

## 11. Left out, and why

| Left out | Because |
|---|---|
| parts with names Huddle computes (A), keys on events | they disagree between computers, versions and checkouts (section 1); the path does not |
| a headline "bob is in identity with you" | being near is the normal state (51 to 77 % of a twenty-team's changes, m-A); it would be wallpaper over the one mark that matters |
| A's "starting in identity" ring | the working folder's last component rarely names a folder in a monorepo, and a junior reading for hours would read as stuck to twenty people (m-2) |
| A's ticks per person on a folder's page | DECISIONS 32 removed coloured ticks; they would be days per person by colour |
| `Put it in CLAUDE.md`, a store of decisions | Codex reads AGENTS.md, a joined place spans trees, and one press funnels a teammate's words into every agent (m-2); the page links the files that exist |
| B's small-folder rule | doubles the rows; Huddle's `src/daemon` is "small" 58 days of 60 (m-1) |
| B's ask matched at home | needs a stated rule changed (Huddle reads your prompt for a new use), measured only with commit subjects, which do not tell newcomers from regulars (m-2); Find does it on purpose |
| `find_work`, `huddle find` for agents | collab rule 2 |
| B's three-day mark on file rows | answers no question of the seven; marks on 18 to 76 % of days, most rows after a sweep (m-B, m-1) |
| a map of the whole code for a lead | a twelve-row map puts 50 to 94 % in one row (REASON measure 5) |
| renaming, merging, following, messages to a place | someone must look after them; a message goes to a person (collab rule 1) |
| anything for a phone | there is none |

---

## 12. For the owner to decide (my advice with each)

1. **You asked for a place for each part of the code. Should those places be the code's own folders, with no part names
   that Huddle invents?** Every folder then has a page: who is changing it now, whom git names as knowing it, who worked
   there lately, its CLAUDE.md, a way to start there. You give up a name for something that is not one folder ("the
   payment flow") and a map of the whole code. *Advice: yes.* Invented names were shown to differ between two people's
   screens, between versions of Huddle, and week to week; a folder's path never does. If teams later keep asking for
   named places, they belong in a file in the repository that people review, not in Huddle.
2. **When an agent changes files by running a command (a formatter, a codemod, `git mv`, a script), may Huddle send the
   paths of those files to teammates at the end of the turn, as it does for edits?** Today it sends only "ran cargo".
   No content, only which files. Without it, that work is invisible: no stitch, nothing near, and sessions look calmer
   exactly when they are riskiest. It changes a rule written in Huddle's DESIGN.md, and works only where history is on.
   *Advice: yes.*
3. **Team already shows everyone in a project each teammate's sessions, with their hours, for 14 days.** REASON
   promised "never hours per person"; the agreed Team prototype does it. Keep it, or show past days without their
   hours? *Advice: keep Team as agreed, add no per-person history anywhere else (a folder's page shows only each person's
   last day there), and say on Team who sees it: "Everyone in payments-api sees these days."* The uncomfortable part:
   any screen that shows people over time can be read as a record of them, and this one already is.

## 13. Round 5 changes (what the reviewers saw, and what the prototype now does)

- **One line for your own session on the day.** A session whose largest turn changed more than 8 files and at least half
  of all its files reads "Changed 508 files, 431 of them in one turn: <that turn's prompt>"; any other reads "Changed a,
  b and N more", your own work first, a generic name (index.tsx) with its folder. The N is the Session's N; agree3
  checks it.
- **The Session sentence adds up**: "508 files in 59 folders: 402 in folders named seer (...), 82 elsewhere, and 24 files
  many people change." A name with only one folder (pkg/storage/) is not said: the rows say it.
- **Look first follows one rule** for the owner and for a teammate: first another of today's sessions that changes the
  same counted files ("which your storage-server-3 is changing too today"), then your files of the last days. There is
  always a Look first line on a teammate's session page, saying so when there is nothing.
- **The lead's day** opens with one sentence: how many pushes wait for approval and from whom, the first pair of people
  who changed one same file, and the sessions that changed files across the code.
- **Coming back after days**: one sentence, files named as Find names them, a grey "Not counted" line, and "Show them"
  opens the sessions as the Earlier list draws them (title, what it changed of yours, who and when). No second clock,
  no hairs.
- **The folder page never stops silently**: Before today shows 8 sessions, then "and N more sessions, back to <date>.
  Show them"; a session that changed this folder as part of a change of over 40 files says so. "Who knows it" leaves
  such sweeps out and says how many earlier sessions each person had here.
- **Titles beside short strands** on the folder page stand right of the gutter, ending just left of the strand; the
  axis has its hours.
- **At 720** a title stands over its strand's start when 360 px fit from there, else it ends at the right edge, still
  over the strand. Dense strands are thinned so bells never merge into a blob.
- **Turn rows**: a file under an open folder row is named once (path from that folder, then the name, on one line); its
  lines are drawn as a shape with "Whole file" beside it. The sticky band keeps a strip of page under it while the
  Session scrolls, so no line is cut in half.

## Shown to the owner, 23 Dec (after round 5 and the lead's fixes)
Artifact https://claude.ai/artifact/Km28GuMFym1nHLZdcvPqyc (slug 97e9ea52-956e-4b49-b0c2-446728bd8433, version 1798056974-6250), files in site/ (built from proto/, choices passed by the frame's name). Waiting for the owner's word before any of it is built.
Known left: ring and dash on the session band have no words; the turn page's folder rows are numbers with much empty width; uneven row pitch in the five world and on the folder page; a folder page can list only your own sessions under Before today; at half a screen some long paths are cut; Find's number and the session's number for "seer" count two different things (427 and 402).

**DECIDED by the owner, 23 Dec: build it, after the working-together redesign.** Begin without asking again once that redesign is in main. The known faults above are fixed as part of the build. Before building: move the prototype onto the page as the redesign leaves it, since both change the day, Session and Turn.
