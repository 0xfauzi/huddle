# Timeline lane: the project day's clock and the room for its words (issues 27 and 28)

Branch `claude/p10-timeline`, landed on `claude/p10-together` (last at f084440). Code: `src/web/zoom.js` (new), small hooks in
`src/web/page.js` (`project()`, `small()`, `row9()`), styles at the end of `src/web/page.css` under "timeline", one new
field in the daemon's view (`minutes`, `src/history.rs`, `src/daemon/history.rs`), `tests/e2e/timeline.py` and
`timeline_browser.js`, docs/page.md and docs/page-coverage.md.

## What still held on the running program before I changed anything

Checked on page_day.py's busy world (5 people, 18 sessions, all made through hooks) at 1440 and 720:
- The clock always showed the whole day so far. A session of a few minutes was a bead of a few px beside an eight-hour
  strand. There was no range, zoom, pan or way back to now (27: held in full).
- A row's words beside a strand that starts in the left third were boxed to 330 px: in the 20-person world
  `billing-export-csv-for-the-finance-team` broke over two lines and its meta line ran within 6 px of the next row's
  name (28: held).
- What a session does was cut at two lines with no way to read the rest except a screen reader's label (28: held).
- A row whose name stands above its strand put the room for its waits above the name, leaving 150 px of nothing under
  the clock (found when zooming made every row such a row).

## What works now, and how I saw it

All of it seen in Chromium on real daemons, worlds made only by hooks and `huddle send` (no store written): the busy
world of page_day.py, and two of my own in tests/e2e/timeline.py: **sparse** (alice and bob, 3 rows: an eight-hour
Codex session, a one-minute Claude Code session, one running now) and **crowd** (20 people, 12 rows, 6 agents, long
names, a one-minute session beside an eight-hour one, a message).

1. **Quick ranges**: `Last 15 minutes`, `Last hour`, `Today` stand in the clock's own row, right of now, in the clock's
   13 px type; the one shown is ink and underlined, as the page's tabs are. Where a panel or a half screen leaves no
   room right of now they stand right-aligned above the hours. Radio group, arrows move between them.
2. **Zoom and pan**: pinch or Ctrl/Cmd and the wheel over the drawing zooms at the pointer; the wheel alone over the
   hours zooms; a sideways wheel or a drag on the drawing moves the window (the press that ends a drag opens nothing).
   The hours take the focus: plus and minus zoom, the arrows move a quarter, Home goes to the start, End or N to now, 0
   to the whole day. Least window: 5 minutes. Seen: `PASS keys: minus then ArrowLeft: 17:00 17:05 17:10 17:15 17:20`.
3. **Never jumps to now while someone reads the past**: a window ending before now is kept in absolute time. The e2e
   waits 65 s with the page receiving events and redrawing: the hours did not move. Its end time stands grey where now
   was, the now line goes, and `Back to now` comes first among the words.
4. **Kept across a session**: the window is kept per project for the tab (sessionStorage). Opened `typo`, Escape, the
   same hours came back (e2e, and by hand on the busy world: `Last 15 minutes` still chosen after Escape).
5. **Short sessions**: every session's target is at least 28 px around its true span (measured: smallest 28 px). Its
   drawn length is true when zoomed: the one-minute session is 170 px wide in a five-minute window, its strand from
   14:41 to 14:42 exactly. This needed the daemon: activity came in buckets of a 96th of the day (654 311 ms in the
   sparse world), so a bell of a one-minute session was placed up to 5 minutes past its end. Huddle now also counts per
   minute (`minutes`); the page groups the minutes into 96 bells per shown window (so the whole day looks as before)
   and keeps every bell inside its session's span. Team and follow.js still read `activity`, unchanged. A Huddle
   without the field gives the day's buckets, clamped into the span.
6. **Threads stay aligned**: threads, stitches and strands use the same X; where they run past an edge they fade over
   26 px through one SVG mask (THEME 1: nothing cut square). Seen with dan's message to alice's migrations session at
   15 minutes and at the hour.
7. **Sessions outside the window** leave the drawing, except one that waits for you, and are named once under it: `9
   sessions today before this time: typo, a11y-forms, hotfix-null and 6 more. Show the whole day`; each name brings the
   window to its session. While a hand drags or wheels, the rows stay as they were and are counted again 420 ms after
   it lets go (nothing jumps under the pointer).
8. **Width (28)**: a row's name, line (two lines) and meta are measured in the page's type; if they do not fit left of
   the strand they stand above it, where the drawing's width is theirs (the long name is now one line). A late label
   may be up to 560 px wide where the room is there (was 330). The line cut at two lines opens whole when the keyboard
   or the pointer is on the name (focus-within, on paper, over what is under it). Measured on the crowd and sparse
   worlds at 1440 and 720: no text box over another, `scrollWidth == innerWidth`.
9. **Motion**: words and keys slide the window over 320 ms (ease-out). Measured during a slide on the busy day: median
   frame 16.7 ms, worst 66.6 ms (the machine was building at the time). Reduced motion: no slide (`still` is checked).
10. **Dark**: same marks, page variables; the fade is a luminance mask, theme-free.
11. **e2e** (`python3 tests/e2e/timeline.py`, about 3 minutes with the world): 8 checks, all PASS on my branch and again
   on the merged program after landing (ranges, keys, a window that stays a minute in the past, the one-minute session
   170 px for 170 px of time with a 170 px target, kept across a session, back to now, 720 without overlap or sideways
   scroll).

## The two drawings and why A

`timeline-sheet-drawings.png`:
- **A, kept**: the three words in the clock's own row, right of now; the hours are the handle.
- **B**: "the day in small": a hair over the clock with every session as a pill and the window marked by the line
  under it.

A wins against THEME: B draws a second clock of pills that read as strands, gives the under-line (which means "time
together") a second meaning (rule 2, few marks each meaning one thing), costs 44 px above the drawing on every screen,
and with 64 sessions it is noise. A adds no mark: three words in the clock's own type, in the place the agreed
prototype leaves empty (right of now at the clock's height; `timeline-sheet-day.png` puts the prototype above the built
page). It is not a toolbar: no buttons, no box, the words label the clock.

## What does not work or was not tried

- **Touch** was tried only with Chromium's emulated touch events (CDP `Input.dispatchTouchEvent`, context with touch),
  not on a touch device: one finger dragged right on a strand moved the last hour to 16:40-17:30 and `Back to now`
  came; two fingers apart zoomed it to 17:05-17:24; a vertical swipe still scrolled the page (0 to 10 px). A finger
  that starts on a row's words is left to the words (text, links), so a pinch with one finger there only moves.
- **Keyboard** on the hours, the three words and the outside names: tried. **A screen reader**: not tried; the hours say the window in
  their label and it is updated after each key.
- The theme checker named in THEME.md (`par/theme/check.js`) is not on this machine; contrast and 200% joints were
  looked at by eye on the screenshots, not measured by script.
- With the side panel open, the right column (waits, Join) still goes away as before; I did not move it.
- `New session` (day.js) with 20 people lists all 19 names in a narrow right-aligned paragraph (3 lines): not my
  file; a "everyone in core" wording would fix it.
- The rows of names above their strands keep the agreed tall rows (up to 150 px with few rows), so a zoomed view
  of three rows has air between a row's meta and its strand.
- Widths 1280, 900 and 390 from issue 28: only 1440 and 720 were looked at, as the task asked.
- `bin/land` reads FETCH_HEAD from the wrong worktree, so it never merged what other machines landed; I fast-forwarded
  /home/user/huddle-p10 myself before each land. Landing took several rounds because other lanes landed meanwhile.

## Pictures (1440 unless named)

- `timeline-sheet-drawings.png`: A and B on the busy world.
- `timeline-sheet-day.png`: the agreed prototype above the built crowd day, last hour.
- `timeline-two-day-1440.png`, `timeline-two-typo-1440.png`, `timeline-two-typo-720.png`,
  `timeline-two-typo-1440-dark.png`: two friends: the day, then the one-minute session brought into view.
- `crowd3-1440.png`, `crowd3-hour.png`, `crowd3-1440-dark.png`, `crowd2-1440-b.png` (long names above their strands),
  `crowd2-1440-side.png` (the words above the clock beside the write panel).
- `z-plat-pan.png`: the busy day dragged into the past, `Back to now`.
