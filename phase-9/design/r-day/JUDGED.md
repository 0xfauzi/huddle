# JUDGED: the project day, against the twelve points of DESIGN-BAR.md

Judged beside the approved pictures at the same width (design3/full/final: 07-team, x-team-720, x-team-400, x-team-dark, 11-project-people) and zoomed to 200%. Sheets: final/r-day-sheet-day-1440.png, -1440-dark, -720, -400, r-day-sheet-project-1440.png. The first version is kept in work/first/ only so this page can point at it.

## 1. The first version (r-day, other designer): fails

| Point | Verdict | What fails |
|---|---|---|
| 1 stack instead of shape | FAIL | Right column of wait cards, each a heading, a sentence and two to four outlined pills (Refuse, Answer, Say no, Read it): a form next to a drawing. |
| 2 new panel | FAIL | The waits and the write box live in their own column, cut off from the strand they belong to; a grey hook "leader" tries to join them back. |
| 3 rows that look alike | FAIL | Every strand is the same wavy noise, not the agent's turns; ended and running work look the same. |
| 4 browser defaults | pass | |
| 5 empty space | FAIL | new-folders-1440: nothing of the folders above the fold; large blank left half on a quiet day. |
| 6 same treatment | FAIL | Several filled buttons on busy-1440; finished work as large as running work. |
| 7 raw text, said twice | FAIL | A "\|" glyph as separator in the header; the session name said on the strand and again on the card. |
| 8 states forgotten | FAIL | Refused, expired, answered by someone else, held for the writer: missing. |
| 9 alignment | FAIL | Labels drift off their strands; a stitch label sits on another stitch; hour gridlines under everything. |
| 10 narrow | FAIL | 720 and 400 are a list of cards with tiny strands; no common clock; stitches become lines of text. |
| 11 dark | pass | |
| 12 motion | FAIL | Nothing moves when a wait is answered or a session ends. |

Also: yesterday and last week were an invented bar chart, not the cover's entry, so the two screens did not read as one family.

## 2. The real page (/home/user/huddle-p9-page, busy world), used for ten minutes: what it taught

Pictures in work/real/. Three filled buttons on one screen (Open the window, Pass it on, Approve). A question is offered Approve and Deny. The approval reads "Bash: $ git push origin deploy-fix". Write opens a right side panel. Rows 220 px apart with nothing in between. New session is a dotted line and a boxed folder row. At 400 a stack of cards and strands without one clock. Every one of these is answered in this design.

## 3. My first pass and what I corrected (rounds, measured by work/measure.js)

| Round | Found (picture or script) | Correction |
|---|---|---|
| 1 | Words measured outside the page laid out at the wrong width: wait blocks overlapped the next row (busy-1440). | Measure in a hidden sandbox inside #p9 at the act column's width. |
| 1 | Lede capitalised names ("Bob"). | Names never capitalised; clauses joined with a semicolon. |
| 1 | Lines from what ended reached up across the whole drawing into running rows. | Lines between running and ended work show only while one of them is followed (hover, wide only). |
| 2 | 200%: ".github/workflows/ci.yml" cut by its own stitch; "flaky-test" cut by its strand. | Label widths measured in the page's fonts, not guessed; each stitch registers both its legs and its middle; ended names go after the end, or before the start, or not at all. |
| 2 | 400: "faster-ci eli" under "config.rs"; names of guests on lanes cut by the strand above. | Every placed label is a box later labels avoid; at narrow the guests are named in the session's name ("you, bob, carol") instead of on 10 px lanes. |
| 2 | 400: ended names one lane below their strands; 44 px targets overlapping. | Ended band at 400 has a 44 px pitch, two sessions per lane at most, names placed by the same rule. |
| 3 | Script: rows too tall, only two running rows above the fold at 1440x900. | Wait words shortened (deadline on one line, "since" in the head, the intent hidden while something waits); row gap 28. |
| 3 | Script: lane label "bob" over the host's strand. | Lanes 16 px apart at wide; lane names only left of where the guest joined. |
| 3 | Script: targets under 24 px (ended names, The week before) and under 44 at 400 (names, picks, the answer field). | 24 px rows; at 400 names, picks, links and fields 44 px. |
| 4 | Script: opened session words at 400 crossed by stitches passing through. | Lines that would pass through opened words step aside while they are open. |
| 4 | Script: a 59-character name at 720/400 had no free place. | Long names wrap to two lines in 62% of the width and the row gives them room; if still crowded, the lines that cross the name step aside. |
| 4 | Motion frames: the page jumped to the top after every action. | The scroll position is kept across a redraw; FLIP then moves only what moved. |
| 5 | 200%: folder hairs 20 px below their folder names; the chosen folder did not reach the ring. | Hairs level with the names; the chosen hair bends up into the open ring at now. |
| 5 | Calm day had a filled Start it although sessions run. | Start it is filled only when nothing runs and nothing waits. |

## 4. My version now, against the twelve points

| Point | Verdict | Evidence |
|---|---|---|
| 1 | pass | Waits are the end of their strand (busy-1440): a black wall at now, the words on the strand's line. No column of cards. |
| 2 | pass | Write, read a held message, answer, open a stitch, start a session: all at the end of the strand they belong to (write-1440, held-read-1440, stitch-1440, new-folders-1440). |
| 3 | pass | Strand width is the agent's turns; running 2.6 to 14 px, ended 1.3 to 5.5 px; away ends in an open ring and a grey hair. |
| 4 | pass | Field is the page's .f9; folder choice is the page's .pick and a list of 44 px rows; no selects. |
| 5 | pass | Quiet, one, none and fresh each have their own sentence and keep the new-session ring at now; the clock shortens to the day's work. |
| 6 | pass | Script: at most one filled button in every state; the approval (it has a deadline) leads; finished work small. |
| 7 | pass | Command in mono once; window code K7QM; the session name once per row. |
| 8 | pass | 32 states, below. |
| 9 | pass | Words start at one x (now + 26); names after ends; script: no text over text or strand in any state at 1440, 720, 400, light and dark. |
| 10 | pass | 400 is redrawn: waits first, each with its strand's end and wall, then one clock with names above strands (x-team-400 rule), tap opens the words in place. |
| 11 | pass | Dark: person colours are the page's dark pair; walls are ink (white on dark); halos are --bg. |
| 12 | pass | motion-*.png: yes, passed on, ends, joined, started. 340 ms FLIP, 260 ms fades, drawIn for hairs; none while idle or with reduced motion. |

Measured (work/measure.js, 32 states x 1440, 720, 400, 1440 dark, 400 dark = 160 pictures): 0 text over text, 0 text over strand, 0 sideways scroll, every text at least 4.5:1, targets 24 px (44 px at 400), at most one filled button, the main action above the fold at 1440x900 on every first-sight state. Result: "problems 0".

## 5. What still does not fully satisfy me (in DESIGN.md "Open")

At 1440x900 on the busy day, three of five running rows are above the fold; faster-ci and refund-emails are named in the sentence but drawn below it. The folder hair for ~/code/payments carries twelve sessions and reads as texture rather than sessions.
