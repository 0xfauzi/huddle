READY 2026-12-22 23:28 UTC

# This computer and its checks: the way, with stations

This is the final version. The first designer's version is in `first-version/`, judged in JUDGED.md, and is not to be built.
The prototype is `proto/index.html` (open it from disk; `?s=STATE` picks a state, `&dark=1` for dark, `&clean=1` hides the
bar of states). The pictures are in `final/`, named `r-checks-<state>-<width>[-dark].png`.

## The idea in one paragraph
This computer is drawn as the way work goes. Each agent is a fibre that knots at Huddle (the knot, in your colour). One
strand, in your colour, leaves the computer. Teammates' computers branch off it, those reached directly before the relay
ring, those reached through the relay after it. All well, that line is the screen, with one small line of words at the top
right: `Checked 14:21.  Check again  Copy the report`. When something is broken, a black cut sits at the place on the line
where work stops (a fibre, the knot, the strand, the ring). A block hangs from that place on a hair: what it means in plain
words and the one press that mends it. Every setting is a word at its place on the line. Press the place and it opens under
the line on the same hair, with Huddle's own checks of that place at its foot.

## The places (word on the line → what opens)
| Place | Word on the line | Opens (one at a time) |
|---|---|---|
| Each agent | its name, and under it one fact: `4 sessions today`, `nothing since 11:02`, `connected on 16 Dec` | its 14 days as beads (same as Team), "sessions started without Huddle are shown/not shown" (Claude Code only), its checks, "Not found here: …", `Take Huddle out of <agent>` |
| Huddle | `Huddle` under the knot; under it `starts when you log in` / `does not start when you log in` (black) / `cannot open its window here` | version and since when; the keeping drawing (three threads back from today, each to its limit); keep days for what sessions did and for turns; `Delete the turns now`; `The record of approvals`; `More` (most events, overlap minutes, debug log, menu bar); its checks; `Take Huddle off this computer` |
| What leaves | the caption above the strand: `Teammates see the last folder and the branch` (or `the full path of each session`); each kept folder is a stub off the strand, ending flat: `~/personal stays here` | full path or last folder and branch (more needs the window code); what sessions do shown or not; folders that stay (pick one seen, or type one); its checks |
| The relay | the ring on the strand; under it `relay.acme.dev` (mono) / `where acme meets`; with none: `no relay yet` / `where acme would meet` | the team's relay (Change it: three ways, One of our computers / Our own server / None yet, then Test it, then Use it with a code, then Huddle restarts); looks on the local network or not; port; its checks |
| Teammates | the rows: person once, then each computer; away computers are an open ring with a short grey hair that does not join the strand; under the last row `Their agents' messages are held for you` | delivered / held for you / refused, per person exceptions; longest access in hours; the away person and `Try to reach dana now`; its checks; `Leave acme` |

## Breaks (black, with one press)
Only the first break gets the filled button; others are outlined. The status line at the top counts them: `One thing waits
for you, under the line.`

| Break | Mark on the line | Title, then body | Press |
|---|---|---|---|
| hooks gone | black bar across that agent's fibre halfway to the knot; after it the fibre is grey hair; the fact says `nothing since 11:02` | `Claude Code has not reached Huddle since 11:02.` What rewrote the file, who does not see its sessions (names), that the rules do not hold | `Put them back` (window, code K7QM, then `I typed it`). Refused: says when the window opens again (14:29) and that nothing changed |
| rules gone | black ring on the fibre near the knot | `In payments-api, the rules before Claude Code acts do not hold here.` | `Put the rules back` |
| login item off | black ring around the knot; the Huddle caption in black | `Huddle does not start by itself when you log in.` | `Start Huddle when I log in` |
| no network | cut right after Huddle's words; everything after it is hair; all rows become rings | `alice-laptop has no network now.` | none: Huddle retries by itself |
| relay down | ring black, cut right after it; relayed rows hair and rings, `not reached now` | `relay.acme.dev does not answer.` Who it cuts off, who still reaches you, who can see why | `Test it again`, and `Copy a note for whoever runs it` |
| no relay, some cannot be reached | black open ring `no relay yet`; those rows hair, `needs a relay` | `acme has no relay yet.` | `Choose one` (opens the three ways in place) |
| soft notes (grey rule, no press) | Codex unfinished: open ring at the agent, hair fibre; no window: words under Huddle | `No Codex session has reached Huddle since you connected it on 16 Dec.` / `Huddle cannot open its window on this computer.` | buttons that need the window are greyed and say `Needs Huddle's window` |

Mended: the block turns into a `--p0` rule with what changed for whom (`Its sessions from 11:02 to 14:22 did not reach
eli, bob and carol. From now on they do.`) and `Check again`; on the line the fibre draws in again from the cut to the knot
and the cut fades.

## Every check, for whoever helps from afar
Every check Huddle makes belongs to one place and is listed at the foot of that place when it is open: a mark (works: dot
in your colour; fact: small grey dot; not checked: grey ring; does not work: black bar and bold), a plain name and a plain
answer (`Huddle's hooks in its settings  there`). `Huddle's own words` swaps in the daemon's exact text under each line,
in mono, for the helper. `Copy the report` at the top copies all of them, in Huddle's own words, grouped by place, with
the time; it never includes anything a session said. The checks are never the screen.

## Layout (wide, ≥ 820 px of content)
- Content width Wd = scroll width − 56. Agent labels at x 0 (width LW = the longest agent name or fact, at most 16% of Wd);
  agent dots at ax = LW + 22; knot kx = ax + clamp(96, 19% of the span, 230); ring rx at 72% from kx to the row ends (80% with
  no relayed rows); row ends ex = Wd − NW − 18, where NW is the widest row's words (190 to 27% of Wd).
- The strand's height Y leaves room above for the direct rows (62% of a row pitch, then a pitch each) and the agents (pitch
  96). Row pitch 80; 46 when more than 9 rows are shown.
- Direct rows leave the strand before the ring, outer first, 44 apart (closer if the caption needs room). Relayed rows
  leave after it, inner first. Each branch bends within 150 px, then runs straight to its end. A person with both kinds of
  computers sits innermost so their two rows are adjacent and the name is written once.
- More than 9 computers: the reached ones fold into two grey rows, `10 more, directly` above and `9 more, on 11
  computers, through the relay` below, each with `Show them`. Away and broken rows always stay named.
- Blocks (breaks, notes, an open place) hang in one band under the drawing: all start at the same height, the first height
  that is free under each of them (no word and no fibre in their way). Each sits under its place, or up to 75% of its
  width to the left of it, 340 to 460 px wide, 36 apart. A hair (1.5 px `--bar`; `--p0` when mended) drops from the place
  and bends into the block's left rule. Hairs pass under fibres.

## Layout (narrow, < 820 px of content: 720 and 400)
The same way, top to bottom, down a rail 12 px from the left: agents on top (each a short fibre into the rail), the knot
with `Huddle`, the caption and folder stubs, direct rows, the ring, relayed rows, away rows, the teammates caption. Blocks
sit inline right after their place, indented with the text. At 400 every target is 44 px tall.

## Motion (none with reduced motion; nothing moves while idle)
- A place opens: its hair draws in (`D.drawIn`), the block rises 8 px and fades in (0.36 s).
- Check again: the drawing goes to `--life` grey while checking (the status words say what is being checked), then inks
  back left to right, each fibre delayed by its x (up to 0.52 s).
- Mended: the fibre draws in from the cut to the knot; the cut fades (0.5 s after 0.25 s).
- A setting saved: its caption on the line crossfades (`Saved.` and `Undo` next to the sentence); a new kept folder's stub
  draws in.
- An agent connected: its fibre draws into the knot.
- Leave acme / Take Huddle off: while the question is open, the line after the knot fades to hair (a preview of what goes).
- Relay change: Huddle restarts; the page shows a cut that waits, with a ring that breathes until the page is back.

## Words
No emoji, no em dashes, they/them, no model names. The page never sends anyone to a terminal. More rights go through
Huddle's window with a code; taking back works at once. More than 3 windows in 10 minutes are refused, and the page says
until when. No public relay: one of our computers, our own server, or none yet.

## What to move over
`proto/checks.js` (the renderer, HUD.ck), `proto/checks.css` (append to page.css), `proto/way.js` (HUD.way: reads the
daemon's answers into places, rows, breaks, notes and plain checks; W.report builds the copied report). They use only
`HUD.core`, `HUD.draw` and page.css classes (`.tm-wait`, `.sent2`, `.lead9`, `.did9`, `.wc`, `.sure`, `.pick`, `.opts9`,
`.k`, `.lnk`). `proto/data.js` is sample data shaped like the daemon's answers.

## What the daemon must give (now matched by text in way.js)
- for each agent: the time of its last hook (to place the cut and say `nothing since`)
- for each teammate computer: how it is reached (direct / relay), online, last seen, and whether it is lost for want of a
  relay
- for each check: a place and a stable id, so the page does not match words
- the time the window refusal ends

## Proof
WHY.md (three sentences, ideas compared), JUDGED.md (the first version and this one, point by point), `final/` (every state
at 1440, the main ones at 720 and 400, light and dark), `final/r-checks-sheet-*.png` (beside the approved pictures at the
same width), `final/r-checks-zoom-*.png` (200%), `final/r-checks-motion-*.png`, `work/measure.txt` (by script, every state
at three widths, light and dark).
