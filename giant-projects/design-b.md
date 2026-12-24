# Design B: no parts. What Huddle already has, made to hold at size

Written 23 Dec 2026 against the premise of REASON.md. The position: Huddle gets no part as a thing of its own. No part
page, no list of names somebody keeps, no level between Project and Session. Everything a question needs comes from
six things that exist or nearly exist: folding what is not near you, folders as rows inside a session and a turn, one
field that finds (the same query for the page, the terminal and the agent), the same-file overlap given a memory, the
words of your own ask matched on your own computer, and the repository's own history read by your own agent. Where a
question cannot be answered that way, this file says so; section 7 is the list.

Everything measured here is from the seven histories in `parts/r` and Huddle's own repository, by the scripts in
`parts/b-scripts/` (run `python3 -I load.py <names>` first; outputs in `b-scripts/out.txt`). Authors are hashes. Four
stand-ins, said once and meant everywhere: **a merged change stands in for a session** (a session usually edits before
it merges, and one session can make several changes); **a commit's author time stands in for when the edits were
made** (so "within 2 hours" is rough); **the words of a change's subject stand in for the words of a person's ask or
search** (written afterwards, by someone who knows the code's words, so they hit paths more often than a newcomer's
would); **a team is people whose changes touch similar folders** (as m2.py chose them, so they meet more than an
average team). Where a number depends on one of these, the text says which.

---

## 1. What I measured, in one place

| What | Script | Result (range over the histories) |
|---|---|---|
| Does a plain folder match owners as well as REASON's cut? | owners.py | "One owner a group": the folder a file is in 0.95 to 1.00, REASON's 2% cut 0.92 to 1.00, **each file alone 1.00**. "Whole": folder 0.32 to 0.78, cut 0.36 to 0.80. The cut has 1.3 to 3.4 times fewer groups (grafana 565 against 1,915; sentry 528 against 1,712) |
| How often the existing overlap (same file, 2 hours) sees a same-file meeting of 3 days | overlap.py | 6 to 30% within 2 hours (k8s 6, ruff 11, grafana 15, sentry 15, posthog 17, hass 30); 41 to 63% within 24 hours. Author times, not edit times |
| A 3-day memory of the same file, per person and working day | overlap.py | files another person changed in the 3 days before: median 0 to 3, p90 1 to 22; days with at least one 18 to 76% (Huddle's own repository 71%, median 2, p90 22) |
| Folding a person's day: teammates' sessions that day | fold.py | team of 5: median 1 to 8 (p90 7 to 32); team of 20: median 11 to 43 (p90 21 to 88) |
| ... left open by "same file you changed in 14 days, or same folder you changed if it holds at most 30 files" | fold.py | team of 5: median 0 to 4 (p90 2 to 12); team of 20: median 0 to 7 (p90 3 to 19) |
| ... same-file meetings of the next 3 days that this fold hides | fold.py | 5 to 33% (k8s 31 to 33, sentry 17 to 20, grafana 11 to 16, posthog 13 to 16, hass 6 to 7, ruff 5) |
| ... of what it leaves open, how much meets in a same file within 3 days | fold.py | 29 to 46%; counting meetings in the 14 days before as well, 63 to 87% |
| A session of up to 30 files said by one folder | wide.py, inline | a folder (not the root) holds 80% of its files in 39 to 94% (hass 39, sentry 53, posthog 80, grafana 81, k8s 82, ruff 94); hass rises to 70% when code and tests of one name are joined |
| A turn of 30 to 100 files | wide.py | 16 to 44 folders (median); 8 rows opened to fit: the largest holds 49 to 76% (hass 100%: one folder with hundreds of children); no folder but the root holds 80% in 1 to 45%; one to three files outside the folder that holds 80%: 0 to 30% of such turns, of those files 15 to 57% config, docs or CI, 4 to 28% the tests of the same name |
| A session of over 100 files | wide.py | 12 rows: the largest holds 52 to 100%; one file name in 10 or more folders 17 to 88%; 80% added or deleted 0 to 67% (k8s) |
| A word of the change's own subject is in one of its paths | find.py | 59 to 94% (django 59, ruff 65, k8s 78, hass 87, grafana 89, sentry 91, posthog 94) |
| ... and how many sessions of 14 days that word finds | find.py | the rarest such word: median 1 to 14, p90 3 to 102; two words together: median 1 to 4, p90 2 to 27 |
| Q2: someone else in the folder's name in the 14 days before | lately2.py | nobody: team of 5 12 to 69%, team of 20 12 to 53%; of those, the longer git history knows someone in 35 to 73% (where it reaches back); when someone: people median 2 to 6, p90 4 to 18 |
| Q7: back after three days, teammates' sessions in those days | lately2.py | team of 20: all median 24 to 109; in your files median 1 to 8 (p90 5 to 36); in your folders median 2 to 21 (p90 7 to 64) |
| Your ask's words against paths teammates changed in the last 24 hours | ask.py | names median 0 to 4 teammates (p90 1 to 8); of those named, 22 to 71% meet in a same file within 3 days; of such meetings, 15 to 73% named, before any edit. Same folder at the first edit names 14 to 57% |

---

## 2. Where REASON.md is wrong or overstated

1. **"Good parts can be found without asking ... match human owners 0.91 to 1.0" is not evidence of parts.** On that
   score the plain folder a file is in gets 0.95 to 1.00 and a single file 1.00 (owners.py). The score rewards any
   grouping that is fine enough, and CODEOWNERS is written by folder, so any folder grouping inherits it. What the cut
   adds is in the other score ("whole"): +0.02 (hass, ruff) to +0.10 (sentry), +0.41 in posthog, whose CODEOWNERS
   covers only 41 folders here; and 1.3 to 3.4 times fewer groups. So
   measure 2 says "folders, a little coarser, match owners". That is the case for design B, not against it: the folder
   already is the part, and the people who look after it are already written in the repository.
2. **"Overlap ... exists already" and "only one same file interrupts, as today."** Today nothing interrupts a Claude Code
   person about a same file: its hooks print nothing (DESIGN.md, "Overlap warnings": "Claude Code sessions are not
   told"), and "being told" (docs/page.md) has no kind for it. Other agents are told by hook text, which goes into the
   agent, against rule 2 of collab/DESIGN.md. And the 2-hour window sees 6 to 30% of the same-file meetings of three
   days (overlap.py). "As today" is not a baseline that works.
3. **"Nothing new needs sharing to place people."** True only for edits made by file tools. A shell call's target is a
   command kind, never its paths (DESIGN.md, "Redaction"). Codemods, generators, `sed -i`, formatters, `git mv` place
   nobody. The wide changes REASON wants to draw "across the code" have that signature: one file name in 10 or more
   folders in 17 to 88% of changes over 100 files, 80% added or deleted in up to 67% (wide.py). Teammates' Huddles mostly
   will not see them at all; only the session's own history (snapshots) does. The row "a change that touches 300 files
   ... it is in every part" will mostly be "it is in no part".
4. **"It is kept 14 days by default."** It is also capped: `activity.max_events` 50,000 for all teammates' events
   together, "taken first from the machines with the most" (DESIGN.md, "Store and retention"). Every read is an event,
   and a call with several targets is several. Not measured here (no real busy sessions on this machine); the arithmetic:
   19 teammates at 300 events a working day each fill it in 8.8 days, at 1,000 in 2.6 days. Q2 and Q7 at twenty people
   break in the store before they break on the screen, and the busiest people, the ones most likely to have been in
   identity, lose their history first. Any design, A or B, needs this fixed (section 4.6).
5. **"The page should get quieter per person as the project grows."** Mostly true under a fold (twenty people: median
   0 to 7 sessions left open), but not everywhere: posthog's twenty leave 7 open on the median day and 19 at p90. "Never
   longer" cannot be promised; "far shorter than the day" can.
6. **Q6 assumes a lead needs a view by component.** REASON's own numbers say no such view says anything: a twelve-row map
   puts 50 to 94% in one row (measure 5), and parts at twenty people are 26 to 70 a day, more than the changes (measure 4).
   Neither parts nor folders give a lead a map. Q6 is a question about exceptions (section 6, Q6).
7. **"Someone thinking, reading or planning is nowhere."** Not on their own computer: the hook already hands the daemon
   the ask's text when history keeps turns (DESIGN.md, "Where turns come from"). Matched there against paths teammates
   changed, it names someone before any edit in 15 to 73% of the meetings that come (ask.py), without the ask leaving the
   computer and without the person saying where they will work.
8. **Measure 3 drops posthog silently** (1% "a month later", because 18 days hold no month). Harmless, but it should say
   so.
9. **"Huddle itself is nearly" a repository with everything in one folder.** Its history cannot stand for two people
   working at once: its two main authors worked on 5 and 16 days and never on the same one (fold.py, Huddle). What it does show: 43% of its changes touch `src/` itself, and on 71% of working days a
   file was changed by the other person in the three days before (overlap.py). There, folders say nothing and the file
   is the only unit.

---

## 3. The rule that switches everything on, and what two friends see

**One switch per project, decided at most once a day:** a project is *busy* when, on some day of the last 14, the
sessions of other people in it were more than 6 (what one screen of today's project day shows at 1440, big/project-1440.png).
It is worked out when the page opens and at the first open after midnight, never while someone looks.

| Size | Busy? | What changes for them |
|---|---|---|
| Two friends, one small repository | never | nothing at all; the page is today's |
| Five in one monorepo | most days (teammates' sessions on a day: median 1 to 8, p90 7 to 32) | the fold, the field, folder rows, the band's near line |
| Twenty in 24 repositories | always (median 11 to 43) | the same |
| Everything in one folder | as its people | the same, but "same folder" never counts there (the folder holds more than 30 files), so near means the same file |

Folder rows in a session and a turn do not wait for the switch: they appear whenever a session changed more than 12
files or a turn more than 8, as today's file rows already fold above 8 files (`folded()` in page.js). Two friends meet
them only on the rare day one of them changes 45 files, and then they help.

When a project first becomes busy, the project day says once, in grey under the headline: "From today the sessions far
from yours are folded at the end of the day. Show all opens them." It is never said again.

---

## 4. The six pieces

### 4.1 Folding what is not near you

**The rule, in words that must hold on every screen.** A session of today stands open on your project day if
(a) it is yours, or you are in it; (b) something in it waits for you; (c) it wrote to you or you to it; (d) it changed
a file you changed in the last 14 days; (e) it changed a file in a folder you changed in the last 14 days, where this
computer has seen at most 30 different files changed in that folder; or (f) a path it changed holds a word of one of
your asks of today (4.5). Every other session of today lies in one fold at the end of the day. A session that becomes
near during the day (its first edit in your file) is added at the end of the open ones, with the reveal, never sorted
in. The open ones keep today's order rule (waits first; sessions that changed the same file next to each other).

(e) differs a little from what I measured (the folder's size in the repository's tree, which only your own checkout
has); the page only has the files it has seen changed. That makes it slightly looser.

**The drawing (1440).** The fold is one row of the day, like a session's, at the same pitch: one hair across the clock
(D.hair) with a pill for each folded session in its person's colour over its real hours (D.pill, height 6), the earlier
drivers as pills on a hair, as the phone's folded rope already does (DECISIONS 8). Where pills of one hour crowd, they
stand on up to three hair-lanes 5 px apart, never on top of each other. Its words stand where a session's name stands
(D.title, day form):

> **31 more sessions today**
> not near yours: carol, dana, eli, fay and 9 others
> in acme/ledger, acme/search and 7 more repositories · Show them

"Show them" is an underlined word (D.lnk). Pressed, the pills grow into strands in place (motion as a session joining,
once), ordered by when they began, the same order on every computer, so "the third after the fold" works on a call.
It stays open on this computer until tomorrow. A wait for you never sits in the fold (rule b). A session over 100 files
in the fold says so on its own pill line: "eli changed 312 files across acme/ledger" in grey; it makes no meeting.

**At 400.** The fold is one line under the open sessions: "31 more today, not near yours. Show them", with the hair and
pills under it at the phone's width.

**A person with nothing of their own in 14 days** (a lead, someone new, someone back from three weeks): rules (d) and (e)
find nothing, so the fold says it: "You changed nothing in acme/ledger in the 14 days this computer keeps, so nothing
here is near yours." Rule (f) works from their first ask.

**Measured (fold.py, rule d+e).** Left open per person and working day: five people median 0 to 4 (p90 2 to 12), twenty
median 0 to 7 (p90 3 to 19), out of 1 to 8 and 11 to 43. It hides 5 to 33% of the same-file meetings of the next three
days: in k8s a third, in ruff 5%. The hidden ones are by definition in files the person had not touched in two weeks and
not in a small folder of theirs: new ground, where only (f), the overlap at the first edit (4.4) or a knock can help.
Of what it leaves open, 29 to 46% meets in a same file within three days and 63 to 87% has met or will (the rest is
near without touching: kept quietly, a strand, nothing more).

### 4.2 Folders as rows in a session, a turn, and a teammate's file list

**Rule.** When a session changed more than 12 files, or a turn more than 8, its rows are folders. They are found by
opening the folder that holds most until 12 rows (8 in a turn) are used; a folder with too many children to open
whole opens its largest and says the rest: "and 112 more folders, 1 to 3 files each". Within one session or turn,
the code and the tests of one name are one row when both are there ("zwave_js, with its tests"). Files outside the
folder that holds 80% stand apart in the last row, "Outside the rest", and a config, docs or CI file says so in grey
("config", "CI"). Nothing of this is kept: it is worked out from the turn's files each time.

**The drawing.** Each row is a hair (D.strand, the session's colour) with a bell at each turn that changed that folder,
weighted by how many files; the label stands at the left as file rows do today: the folder's last two parts in mono,
the count in grey ("…/services/ngalert/ · 312 files"). Pressing a row opens its files under it as thin rows, the rows
below sliding down. File view works by file as today.

**Words over the rows** (only facts Huddle has):

> 480 files in 23 folders: 312 in pkg/services/ngalert, 96 in public/app/features/alerting.
> The same file name in 120 folders: BUILD.bazel. Outside the rest: .github/CODEOWNERS, pkg/setting/setting.go.
> Most lines changed: ngalert/api/api.go, +412 and -80. (own and joined sessions only: lines come from snapshots)

For a teammate's session you are not in, Huddle has only the file names its file tools named, no lines, and nothing a
command changed: the words end "Huddle sees only files bob's Claude Code edited itself; what commands changed is not
known here."

**Measured (wide.py).** Turns of 30 to 100 files: 8 rows put 49 to 76% in the largest (hass 100%, which the partial
opening is for); a clear odd one out (one to three files outside a folder holding 80%) in 0 to 30% of turns, a third
to a half of them config, docs or CI, 4 to 28% tests of the same name, which the joining removes; no folder but the root
holds 80% in 1 to 45% (ruff 1, hass 14, sentry 23, k8s and django 43, grafana 45), and the words say "spread over 16 folders" instead of naming an odd one. Sessions over 100 files: the
largest of 12 rows holds 52 to 100%; the repeated name is the most telling single fact (17 to 88%).

### 4.3 One field that finds, one tool that finds

**Where.** On a busy project, in the header line of the project day, right of the project names: an underlined field,
the one Team already has ("Find a person", team.js), now "Find a person, a session or a file". At 400 it stands on
its own line under the names, full width. The same query is `huddle find <words>` and the MCP tool `find_work`.

**What it searches, on this computer only:** people's names; session names and status lines; paths changed in the
project's repositories by every session this computer may see, over what it keeps; the words of your own asks (your
history); repository names. Never a teammate's ask or reply: those are not on this computer.

**What it shows.** As you type, the project day keeps only the sessions that match standing forward, the others step
back (the Team find's `tm-miss`, the same look); matching sessions in the fold come out of it; earlier days that match
are marked in "Before today". Under the field, one sentence with names and places, at most three of each:

> identity: carol now (identity-fix, since 11:02), dana yesterday, eli 6 days ago.
> 7 sessions in 14 days, in acme/identity and acme/identity-web. CODEOWNERS in acme/identity names ivan and noor.

Names are links (a person opens Write to carol; a session opens it). Enter opens the first match. The CODEOWNERS line is
read from your own checkout, if you have one, and says it is the repository's word, not Huddle's.

**When nothing matches:** "Nothing this computer has seen since 9 Dec changed a path with token and handler. Teammates'
asks stay on their computers, so only paths, session names and your own asks are searched. Claude can read the
repository's history: ask it." When a teammate's computer was off: "dana's computer has been away since 19 Dec, so dana's
sessions after that are not here."

**Results are places and sessions, never counts per person**: no "carol: 14 sessions, 31 hours". The tool answers the
same way (4.7).

**Measured (find.py).** A word of the change's own subject is in one of its paths in 59 to 94%. The rarest such word
finds a median of 1 to 14 sessions in 14 days (p90 3 to 102); two words together 1 to 4 (p90 2 to 27). The stand-in
flatters: a newcomer's words will hit less.

### 4.4 The same file, with a memory

Today's overlap stays as it is (same file, two people, 2 hours, the grey stitch on the day). Two things are added.

- **The band says it.** In Claude Code (collab/DESIGN.md's band line 1, the status line, Codex's footer), the people of
  the project are named only when near you, at most two, nearest first: "bob edits retry.py too (since 14:02) · carol
  in identity/token/ today". "/huddle near" lists all. Not black, no pop-up, no sound: it is not something that waits
  for you. Hook text into other agents (today's overlap notice) goes; it was against collab rule 2.
- **A file remembers three days, quietly.** On your session's and turn's rows, a file another person changed in the
  three days before you changed it carries one grey line: "bob changed this yesterday, in ledger-policy-21". It is a
  mark on a row, never told. Measured (overlap.py): such files exist on 18 to 76% of working days, median 0 to 3, p90
  up to 22. Told as alerts that would be noise; as marks on rows they are the truth.

### 4.5 Your ask, matched at home

When you send an ask in a session of a busy project, your own Huddle matches its words (four letters or more, a list of
common words left out) against the paths teammates' sessions changed in the last 24 hours, on this computer. If a word
names something, your band's second line says it, grey, once, for that turn:

> Your ask names identity: carol changed identity/token/refresh.py at 11:02 (identity-fix). /knock carol

At most two people, the rarest word first. Nothing is sent: carol is not told that your ask said identity; the ask's
text is matched in memory and kept only where history already keeps it. It never goes into an agent. The project page
shows the same line over your session.

**Measured (ask.py, with the subject as the ask).** It names a median of 0 to 4 teammates (p90 1 to 8); 22 to 71% of
those named meet you in a same file within three days; it names 15 to 73% of the meetings that come, before any edit.
The folder of the first edit names 14 to 57%, after the work has begun.

### 4.6 A store that holds 14 days at twenty people

Teammates' read events are kept 24 hours, then only their count per session and five minutes stays (what the strand's
swells need). Reads place nobody (REASON) and never make an overlap (DESIGN.md), so nothing on any screen changes;
`max_events` then counts edits, writes, shells and prompts. To be measured with real sessions before it is believed:
events per person per working day, by class.

### 4.7 The agent

`find_work {words, since}` (MCP) and `huddle find` answer exactly what the field answers: sessions and places, people
with their last time there, what this computer keeps and from when, which computers were away. Never totals per person.
The skill gains two lines: use it when your user asks who works or worked somewhere, or before a change in a folder
your user has not worked in, and say its answer as Huddle's; for anything older than Huddle keeps, read `git log` and
CODEOWNERS.

Today an agent can already run `huddle digest --json` in its shell (main.rs refuses content to an agent's shell, not
metadata): every session of the period with its top ten files and, per person, prompts, tool calls and files. At twenty
people over 14 days that is about 140 to 580 sessions (14 to 58 changes a working day, REASON measure 4, over ten
working days), at about 1 KB each 140 to 580 KB of JSON:
too long for a turn, and a per-person count of work. `find_work` is shorter and says less about people.

---

## 5. What each size sees, in one look

- **Two friends.** Today's page, unchanged. A turn of 45 files gets folder rows. Their Claude can answer "who changed
  retry.py lately" with `find_work` or `git log`.
- **Five, one monorepo.** The project day: their sessions, waits, the near ones (median 0 to 4), then the fold. The
  field in the header. The band names who is near, at most two.
- **Twenty, 24 repositories.** The same; the header's three lines of repositories become one word, "24 repositories",
  that opens the list (they are what the field finds). Team is the lead's screen (Q6).
- **One folder.** As five; near is the same file only.

---

## 6. The questions, at each size

Steps are presses, keys and typed lines. "Band" is collab/DESIGN.md's line above the prompt in Claude Code (the status
line or Codex's footer say the same without the mod). Examples use the big world: alice is you, acme repositories.

### Q1 Is anyone near what I am doing now, who, and is it one same file?

| Size | Screen and words | Steps |
|---|---|---|
| Two | Nothing new: the band as collab/DESIGN.md has it, `bob in web · bob edits retry.py too`. Page as today: both strands, the grey stitch, `retry.py` / `changed in both` | 0 |
| Five | Band: `bob edits retry.py too (since 14:02) · carol in src/billing/ today`. Page: your session first, near ones beside it, the stitch on the same file. Before your first edit, from your ask: `Your ask names billing: carol changed src/billing/invoice.py at 11:02` | 0 |
| Twenty | The same band. Page: your sessions, then median 0 to 7 open (p90 3 to 19), then `31 more sessions today, not near yours`. "Is it one same file?": a stitch means yes; `in identity/token/` in words means the same folder, not the file | 0 |
| One folder | As two: near is the same file only (the folder holds more than 30 files) | 0 |

Misses, said plainly: 5 to 33% of the same-file meetings of the next three days are in files you had not touched (the
fold hides them); the ask catches 15 to 73% of meetings early; the three-day mark catches the rest only when you edit.

### Q2 I am about to work in identity: who is there or was lately, what is open, whom do I ask?

| Size | Screen and words | Steps |
|---|---|---|
| Two | No field (not busy). Ask Claude "who worked in identity lately?": `find_work identity` and `git log`; answer as Huddle's and git's: `bob, yesterday, src/identity.rs, in web-bob` | 1 typed line |
| Five, twenty | Type `identity` in the field. The day keeps the matching sessions forward; under the field: `identity: carol now (identity-fix, since 11:02), dana yesterday, eli 6 days ago. 7 sessions in 14 days, in acme/identity and acme/identity-web. CODEOWNERS in acme/identity names ivan and noor.` Press carol: Write to carol, or `/knock carol` in the band | 1, then 1 |
| ... nobody in 14 days (12 to 69% of starts) | `Nobody in this project changed identity in the 14 days this computer keeps. Claude can read the repository's history: ask it who changed acme/identity last.` git knows someone in 35 to 73% of those | 1, then 1 typed line |
| One folder | `identity` finds `src/identity.rs` by its name; the same sentence | 1 |

"What is open" means only sessions running now that changed identity. An open question someone asked last week about
identity, a decision about it, an open pull request: not in B (section 7).

### Q3 Where is the session that changed the token handler yesterday?

| Size | Screen and words | Steps |
|---|---|---|
| Two | "Before today", Yesterday, Open the day: two or three sessions; the one whose files say token. Or ask Claude | 2 presses |
| Five, twenty | Type `token handler`. Sessions whose paths hold both words stand forward, newest first; under the field: `token handler: ledger-policy-21, bob, yesterday 14:02 to 15:10, identity/token/handler.py`. Enter opens it: your own or joined in full; bob's as its strand and files with Write to bob | 1 typed line, Enter |
| No match (6 to 41% of changes have no subject word in a path) | `Nothing this computer has seen since 9 Dec changed a path with token and handler. Teammates' asks stay on their computers ...` | 1, then ask bob |
| One folder | The same; file names carry the words | 1 |

### Q4 This session touched 480 files: what did it do, where should I look first?

| Size | Screen and words | Steps |
|---|---|---|
| Any | Session view: 12 folder rows, each a hair with bells at its turns. Over them: `480 files in 23 folders: 312 in pkg/services/ngalert, 96 in public/app/features/alerting. The same file name in 120 folders: BUILD.bazel. Outside the rest: .github/CODEOWNERS, pkg/setting/setting.go. Most lines changed: ngalert/api/api.go, +412 and -80.` One screen instead of four | 0 to read; 1 to open a row |
| Teammate's session, not joined | The same rows from file names; no lines; `Huddle sees only files bob's Claude Code edited itself; what commands changed is not known here.` | 0 |
| 400 | Rows full width, the folder over its hair; the words over the rows wrap, never cut | 0 |

"Where to look first": Huddle cannot know what matters. It says what stands apart (outside the rest, the repeated
name, the most lines in your own session). Measured: the largest of 12 rows holds 52 to 100% of such a session, so the
eleven small rows are the candidates.

### Q5 This turn touched 45 files: which folders, and the odd one out?

| Size | Screen and words | Steps |
|---|---|---|
| Any | Turn view: 8 folder rows with counts and lines. `45 files in 9 folders. Outside the rest: config/flags.yaml (config)` as the last row, apart; tests joined to their code row | 0 |
| Spread (no folder but the root holds 80%: 1 to 45% of such turns) | `45 files spread over 16 folders; the most in public/app/features (12).` No odd one is named | 0 |

### Q6 I lead: what is going on that I should know, without reading 64 rows?

| Size | Screen and words | Steps |
|---|---|---|
| Two | Not a question | |
| Five | Team (five rows of people, today and 13 days). The project day is folded around the lead's own work; if the lead changed nothing: `You changed nothing here in 14 days, so nothing here is near yours. Show them` | 0, or 1 |
| Twenty | Team, the twenty rows that exist. Its grey sentence gains at most three facts Huddle has, of others: `bob and dana both changed ledger/policy.go today. eli's session changed 312 files across acme/ledger.` Black only for what waits for the lead | 0 |
| "Where is the work going this week?" | No screen. Ask Claude: `find_work` over 7 days and `git log`; the answer is Claude's, labelled so | 1 typed line |

B does not say who is stuck: Huddle cannot see a Claude Code permission dialog or an agent spinning, and idle is not
stuck. The knock is how someone stuck is seen (collab/DESIGN.md, moment 1).

### Q7 I was away three days: what changed near my work?

| Size | Screen and words | Steps |
|---|---|---|
| Two | "Before today": the three days' rows, Open the day | 1 to 3 |
| Five, twenty | When you had no session for two days or more, one sentence over the day: `While you were away (Fri 19 to Mon 22): 6 sessions changed files you had changed: ledger/policy.go (bob, Fri and Sat), ledger/rules.go (dana, Mon). 14 more in your folders. Show them`. Show them marks them in the week's rows | 0, then 1 |
| ... when the store is short | `This computer has teammates' work from Sat 20 on; dana's computer was away, so dana's sessions after Thu 18 are missing.` | 0 |
| One folder | The same, by file only | 0 |

Measured (twenty): in your files median 1 to 8 (p90 5 to 36); in your folders median 2 to 21 (p90 7 to 64). By file
the list is short; by folder it is long in a busy monorepo, so the sentence names files and counts folders.

---

## 7. Where B cannot answer without a part as a thing

1. **A place for what is open about a piece of code.** "What is open in identity" beyond running sessions: a question
   bob asked about identity last Tuesday, a decision reached in a session there, "do not change the token format before
   the migration". In B these are messages to people (gone from view when read) or lines a person writes into the
   repository (identity/AGENTS.md, reviewed as code). If the owner wants Huddle to hold them by place, that is a part as
   a thing, with a store, a name and rights, and REASON's own principle 5 argues against it. B leaves the gap open and
   says so on the field's answer ("Decisions live in the repository's files; Huddle keeps none").
2. **A concept with no word in any path.** "The payment flow" spread over gateway/stripe, ledger/charge and web/pay is
   not found by a field over paths (6 to 41% of changes miss even with their own subject's words). A part named by a
   person would find it, and would be a list someone keeps. No cut from folders would find it either.
3. **A lead's map of where the work goes, at a glance.** B draws none. It is not clear any design can: REASON measured
   a twelve-row map with one row of 50 to 94%, and more parts a day than changes. If the owner wants this screen, it
   needs parts as things, and the numbers say it will be mostly one row.
4. **A message to whoever will work in identity later.** B can write to the people the field finds now ("Write to these
   4"), not to an address that reaches the next person there. That address would be a part.
5. **"Whom do I ask" beyond 14 days and beyond Huddle.** B hands it to the repository (CODEOWNERS, git log) through the
   person's own agent. That is not a part; it is admitting that the lasting answer is not Huddle's.

Questions 1, 3, 4, 5 and 7 need no part. Question 2 needs one only for "what is open" in the sense of item 1. Question 6
needs one only for a map that the measurements say would be empty.

---

## 8. Effects of each choice, followed

| Choice | then | then | then | so |
|---|---|---|---|---|
| Fold by your own last 14 days | a lead, someone new, someone back sees all folded | they press Show them every morning | the fold is a step, not help; they stop trusting "not near" | the fold says why it is empty; asks (4.5) count from the first one; Team is the lead's screen; measure Show-them presses |
| Fold at all | two people's days differ | "the third one down" fails on a call | people stop referring to positions | open order is by start time inside the fold, the same everywhere; names are links |
| Fold hides 5 to 33% of coming meetings | two start in the same new file unseen | the stitch comes at the second edit, within 2 hours only 6 to 30% of the time | they meet at merge | the three-day mark on the row; the ask's words; still a miss, measured as "overlaps whose pair was folded for both" |
| Near by same small folder | 29 to 46% of open sessions meet in a file | the rest are strands nobody needs | they are quiet, so they cost a row each | accepted; if the open list passes 8 at 1440, the oldest near-by-folder go back into the fold first |
| Folder rows in sessions and turns | a 480-file session fits one screen | the per-turn marks on a row merge | a row marked in every turn says nothing | bells weighted by files, not ticks |
| Odd one out | config and CI are a third to a half of the odd ones | "odd" means "boring" half the time | people ignore the last row | config, docs and CI are said as such; tests are joined; "spread" is said when no folder holds 80% |
| One field | people type names of people | it becomes a record of a person | a lead reads people's lists | a person result opens the person (what Team already shows), never totals or hours |
| Field searches this computer only | a computer that was off makes "nothing" untrue | trust falls | people stop searching | every empty answer says from when and which computers were away |
| Field over paths | teammates' asks are not searched | "token handler" misses when the path says jwt | people conclude nobody did it | the empty answer says why, and points to the person or the agent |
| The ask matched at home | Huddle reads your prompt for a new use | a rule changes ("content leaves the hook only ...") | trust in "Huddle never reads my prompt" | said openly in DESIGN.md's "Rules changed openly"; off when history keeps nothing; never sent, never kept beyond history |
| The ask matched at home | carol is not told that bob is coming | asymmetric: only the one starting knows | bob knocks, or does not | that is the point: the knock is the one step (collab moment 1); carol's band shows "bob is in identity/ now" from bob's first edit |
| The band names who is near | at 20 people the band has one line | the nearest two take it | the third, maybe the one that matters, is "and 2 more" | same file before same folder; `/huddle near` lists all |
| Three-day file mark | marks on 18 to 76% of working days | people see who touched what | "carol's file" becomes a territory | the mark names a session and a time, not an owner; no counts |
| The agent reads teammates' work | names, paths, times go into a model call | they leave the team's computers to the model provider | a teammate's work is summarized by someone else's agent, unasked | possible today with `huddle digest`; B narrows it to `find_work` by place and makes the page say "Your Claude can read what this page shows you"; the owner decides (decision 2) |
| Agents use find_work before editing | agents warn their people | agents message agents to coordinate | traffic between agents grows | collab rule 2 holds: agents' messages wait for their people |
| Teammates' reads kept 24 hours | the store holds 14 days at 20 people | Q2 and Q7 work as written | the busiest people's history stops vanishing first | measure events per person per day first; the strand's swells keep their counts |
| No part at all | nothing to name, keep, move or rename | a folder renamed is simply a new path | finds by the old name fail after a rename | the field matches old paths too while the 14 days hold them; git knows the rest |
| No part at all | "I am in billing" means the folder on both screens | when billing is not one folder, words differ | people use paths in talk | accepted: folder names are what people already say (REASON principle 4) |

---

## 9. What would show that B is wrong, once people use it

- Show them is pressed on more than half of the days a person opens the project: the fold is in the way.
- Overlaps (a same file within 2 hours) where both sessions were in the other's fold at the time, more than a third of
  overlaps: the fold hides what matters.
- Fields that end with nothing found, followed within ten minutes by "Write to everyone" asking who works on it: the
  field does not find work by people's words.
- The ask's line is followed by a knock or a message to the named person in under 1 in 20 cases: it is noise.
- People write the same "do not change X" message to the same folder's people more than once a month: the gap of
  section 7.1 is real, and a place for it earns its keep.

---

## 10. What exists, what is missing, the order to build

| Piece | Exists | Missing |
|---|---|---|
| Fold | the view's sessions with their files (`GET /api/view`), the order rule, D.hair and D.pill | the rule in page.js; this person's 14 days of files (history and own events, both on this computer); the busy switch |
| Folder rows | file rows, `folded()`, byKind order, snapshots with lines | rows by folder, partial opening, the code-and-tests join, the words over the rows |
| Field and tool | Team's find field and `tm-miss`; the activity log; history's prompts | `Request::Find {words, since}`, `GET /api/find`, `huddle find`, MCP `find_work`; CODEOWNERS read from the person's own checkout; an older daemon answers "bad request" and the field says Huddle here is older |
| Same file with memory | overlap rows, the stitch | the band's near line (the mod's band, collab step 4), the three-day mark on rows (the page, from the view over 3 days); hook text to agents removed |
| The ask at home | the prompt hook hands the text to the daemon when history keeps turns | the match against 24 hours of teammates' paths, the band line; nothing on the wire |
| Store | `max_events`, prune | teammates' reads kept 24 hours, counts kept |

No new frame between computers. Older Huddles on the other side change nothing: they send events as today.

Order, each step useful alone:
1. The store (4.6), after measuring events per person per day. Without it every answer at twenty people is short.
2. Folder rows in session and turn (4.2): helps two friends on a big day too.
3. The fold and the busy switch (4.1), with "Show them" and the empty-fold words.
4. The field, `huddle find` and `find_work` (4.3, 4.7), with the empty answers.
5. The band's near line and the three-day mark (4.4), with the mod.
6. The ask at home (4.5), after the owner's decision 1.

---

## 11. For the owner to decide

1. **May your own Huddle read the words of your ask, on your computer, to tell you who changed something those words
   name?** Nothing is sent or kept beyond what history keeps; the teammate is not told. Advice: yes, for busy projects;
   it is the only early warning that needs no part and no extra step.
2. **May your agent read what your page shows of teammates' work (sessions, paths, times), knowing that this then goes
   to the agent's model provider?** It already can, through `huddle digest`. Advice: yes through `find_work` only, by
   place, never per-person totals; take the per-person counts out of `huddle digest`; say it on the page.
3. **Should Huddle stay without parts even though you asked for them?** Advice: yes. The folder already is the part
   (owners.py), what lasts already lives in the repository, and the two things only a part could hold (what is open
   about a piece of code, a map for a lead) are either a store REASON argues against or a map the numbers say would be
   one row. Revisit if the signal in section 9's last line appears.
