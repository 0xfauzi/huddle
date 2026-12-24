# This computer, and its checks: design for the builder

Prototype: `proto/index.html?s=<state>` (add `&dark=1`, `&clean=1` hides the state bar). It loads the page's own
`page.css`, `draw.js`, `clock.js` and a copy of `page.js`'s helpers (`lib/core.js`), plus three files to move over:
`way.js` (reads the data into the way), `checks.js` (the screen, `HUD.ck.render`), `checks.css` (append to page.css).
Pictures: `final/`, all at deviceScaleFactor 2. Measures: `work/measure.js` (results in `work/measure.txt`).

## The idea, in three sentences

The screen draws the way this computer's work goes as one line: the agents' fibres come in from the left and knot at
Huddle, one thick strand in your colour runs to the network, and there it opens into a fibre for each teammate's
computer, in that person's colour, straight when reached directly and dipping through the relay ring when not.
When something is broken the line is cut, in black, at the place where work stops, and the words and the one press
that mend it stand in the column under that place; a teammate who is away is an open ring, never a fault.
The settings of this computer sit in the same four columns under the part of the line they change, and Every check
swaps them for Huddle's own checks, each hanging on a hair from the place it is about, ready to copy for a helper.

## Layout and measures

- Header and lead as today: `h1.lede.c` = machine name; `p.lead9` = "This computer, a Mac, in acme as alice. Key
  4F2A 91C0." (key from `/api/computer.key`, shown in two groups of four, mono).
- Check line (`.ck9chk`, 17/26, gap 20): "Checked 14:21." + one of "Everything works." / "Everything else works."
  (only soft notes left) / bold "One thing waits for you, under the line." / bold "3 things wait for you, under the
  line." Then links "Check again", "Every check" (aria-expanded) or "Back to the settings", and in Every check
  "Copy the report".
- Wide (900 px and up): the line box starts 34 px under the check line. Four columns: gap G = 40,
  cw = (W - 3G) / 4, cx[i] = i (cw + G). Places: agent row ends ax = widest agent name + 14 (max 0.55 cw);
  knot kx = cx[1] + 7 (r 7, `--p0`, no halo); strand 5 px `--p0` from kx to sx = cx[2] + 7; teammate ends
  ex = cx[3] - 16, names at cx[3]. Rows pitch P = 26 on both sides, centred on the line; Y = max(58, (rows-1) P / 2 + 30).
  Relay ring r 6 at rx = sx + 0.48 (ex - sx), ry = lowest row + 40, mono label 13 px centred 12 px below. Station
  labels "Huddle" (kx + 14, Y - 32) and "The network" (cx[2] - 120, Y - 32), 14 px `--mid`.
- Fibres: agents 2.5 px `--p0` from a dot (r 4.5) by `D.curve(ax, y, kx, Y, .62)`; teammates 2.5 px in the person's
  colour by `D.curve(sx, Y, ex, y, .5)`, relay route = `D.curve(sx,Y,rx,ry,.6)` then `D.curve(rx,ry,ex,y,.55)`.
  Not working = `--life` 1.5 px hair. Expected or away = `D.ring` in the colour. Cut = black bar 4 x 22, rx 2.
- Columns (`.ck9cols`, 22 px under the line): break block first, then the place's sentences (17/26, 14 px apart).
  Break block = `.tm-wait` (3 px black rule; title 16/22 600; body 15/21 `--mid`; press). The first break with a
  press, in place order, gets the one filled `.k`; the others `.k.o.s`.
- Narrow (under 900): the line runs down a 40 px gutter at the left (strand x 12, ends x 30), the places stack:
  agents rows, "Huddle", "The network, and relay.acme.dev", teammates rows, each followed by its column. Under 520 px
  every link, pick and field has a 44 px hit area (padding 12 / margin -12, so the words do not move), buttons 44 px.

## What is drawn from which data

| Mark | Data |
| --- | --- |
| Agent row, dot, fibre | `/api/computer.agents[]` with `state` connected |
| Cut on an agent fibre | health check Agents "Name: hooks" problem, with the time of the last hook (Sessions seen) |
| Open ring at an agent | connected, `state: unfinished` (Codex not yet trusted), or connected with no hook yet (mid ring) |
| Black ring on an agent fibre | Agents "approval gate" problem (rules do not hold) |
| Knot | Huddle section: daemon running |
| Hair down from knot, cut | "login service" problem ("when you log in"); "helper" problem ("its window") |
| Strand, cut after the knot | Network: no address at all (offline) |
| Teammate row | `HUD.state.people` and Network "person/machine" checks, one row per person, colour `D.col` |
| Fibre straight / through ring | that machine's way, direct or relay; hair when it is not connected |
| "1 of 2 computers", "away since 11:40", "not reached now" | count of a person's connected machines; last seen |
| Relay ring, black ring and cut | `HUD.state.relay` and Network "relay <url>"; problem draws the ring black and cuts after it |
| "no relay yet" | `relay.kind` none while some machine is lost for want of it |
| 8+ people | people with nothing to say fold into one row "15 people reached, on 18 computers"; the away and cut ones stay named |

Every check: `way.js` `place()` gives each doctor check its place and a plain name ("Huddle's hooks", "Starts when you
log in", "Addresses teammates reach", ...); Huddle's own detail stays under it in mono, untouched. Marks on the hair:
works = dot (agent blue, or the person's colour), a fact = small grey dot, could not check = grey ring, does not work =
black bar. A teammate's computer that does not answer is drawn as "could not check", not as a fault.

## States (pictures in final/, prefix r-checks-)

Arrival and checking
- well (well-1440, -dark, -720, -400): the quiet line; under it only sentences and settings.
- checking (checking-1440, motion-check-*): "Checking…" (status); the ink goes grey and comes back from left to right
  as each place answers (animation-delay by x, 900 ms across).
- first (first-1440): Claude Code connected, no session yet: open grey ring, "Connected. No session has reached Huddle
  yet: send one prompt there."; teammates side: "Nobody else yet" ring, "Nobody else is in acme yet. Invite someone".

Breaks (each: where, plain words, one press)
- hooks (hooks-1440, -dark, -720, -400): cut on Claude Code's fibre. "Claude Code has not reached Huddle since 11:02."
  / "Huddle's hooks are gone from ~/.claude/settings.json: something rewrote it. Until they are back, teammates do not
  see Claude Code's sessions, and the rules before it acts do not hold." / [Put them back] (window).
- hooks-code (hooks-code-1440, -400): the code K7QM inside the block; "Type this code into the window Huddle opened.
  Putting them back writes Huddle's two hooks into ~/.claude/settings.json again. Hide the code" + "I typed it".
- hooks-done (hooks-done-1440, motion-mend-*): the hair inks blue from the agent to the knot (drawIn), the cut fades;
  block turns to a blue rule: "Claude Code reaches Huddle again. Its sessions from 11:02 to 14:22 did not reach
  teammates; from now on they do." + Check again.
- nowindow-hooks: the same press disabled with "Needs Huddle's window", and the window block under Huddle.
- codex (codex-1440): soft, no black: open ring; "Codex has not reached Huddle since it was connected on 16 Dec." /
  "If you have run Codex since, type /hooks there and trust Huddle's two entries."
- rules, rules-done: black ring on the fibre; "In payments-api, the rules before Claude Code acts do not hold here."
  / [Put the rules back] (no window: it takes nothing away) / "The rules hold again: ...".
- login (login-1440): hair under the knot cut, "when you log in"; "Huddle does not start by itself when you log in."
  / "It runs now. After a restart, teammates stop reaching this computer until Huddle is opened again." /
  [Start Huddle when I log in].
- nowindow (nowindow-1440): hair "its window" cut; "Huddle cannot open its window here." / why, and what waits.
- offline (offline-1440, -dark, -720): strand cut just after the knot, every teammate a ring, no words on the right;
  "alice-laptop reaches no one." / "This computer has no network connection now. Your sessions go on here, and
  teammates see them again when it is back. Huddle tries again by itself." No press: there is nothing to press.
- relay, relay-copied (relay-1440, -400): ring black and cut after it, the relayed fibres turn to hair;
  "relay.acme.dev does not answer." / "bob-studio and carol-linux reach this computer only through it, so they cannot
  now. bob-mbp and eli-laptop still connect directly. It is acme's own server: whoever runs it can see why." /
  [Test it again] + "Copy a note for whoever runs it" (then "Copied").
- none, none-ways: black ring "no relay yet"; "acme has no relay yet." / [Choose one] opens the three ways in place.
- port: no break; the sentence says "Teammates reach this computer on port 41642: 41641 was taken."
- many (many-1440, -dark, -720, -400): three breaks, each under its own place; the counter says 3.
- twenty (twenty-1440, -dark, -720): 19 teammates; the fine ones fold into one row, the four away stay named.

Every check
- every, every-hooks (every-hooks-1440, -dark, -720, -400): hairs drop from the four places; each list is a `ul`
  with an aria-label ("Checks of the agents", ...); the break block stays on top of its column.
- every-copied: "Copied"; the help line becomes "The report is copied: paste it to whoever helps you. It names this
  computer, its agents and teammates' computers, and the addresses they reach it at; nothing of what your sessions said."

Settings in place (each saves at once; anything that gives more rights asks for the window code)
- pick-inbound, held-saved, undone, undo-code: "Messages from teammates' agents to yours are [held for you]."
  Lowering saves at once: "Saved. Undo"; Undo that would raise again asks for the code; "Back as it was."
- paths-code: "the full path" raises, so the code 4R2X shows under the sentence.
- folders, folder-saved: "Sessions in ~/personal stay on this computer. Change" opens the folders sessions ran in
  as `.opts9`, a path field, [Keep it here]; then "Saved: sessions in ~/code/storefront stay here. Undo".
- keep, turns-sure: "More" opens max events, overlap minutes, debug log, menu bar, "Delete the turns now" with a sure.
- relay-change, relay-test, relay-code, relay-restart: the relay name is a pick; it opens three ways (One of our
  computers / Our own server / None yet) drawn as a small fork; Test it ("Reached relay2.acme.dev in 41 ms. It
  answers as Huddle's relay."), then [Use it] in the window with code 4R2X, then "Huddle is starting again on this
  computer, to use relay2.acme.dev. This page comes back by itself."
- gemini, gemini-code: "Gemini CLI is here too. Connect it" opens the file it changes, [Connect Gemini CLI] (window),
  code P6JR, then a third agent row joins the knot.
- peer-trying, peer-none: "Try to reach dana now" / "Trying dana-desktop…" / "dana-desktop did not answer in 10 s."
- leave, remove: the sure sits at the foot; the line above is redrawn as it would be (network grey for Leave;
  everything grey for Take Huddle off), so the person sees what goes before saying yes.
- hooks-refused (hooks-refused-1440): more than 3 windows in 10 minutes; in place of the code: "Huddle has opened its
  window 3 times in the last 10 minutes, so it does not open it again until 14:29. Nothing was changed: Put them back
  works again then." (status). The press stays hidden until 14:29.

## Keyboard and screen reader

- Tab order follows the page: Check again, Every check, the filled press, then each column top to bottom, left to right.
- The line is one `role="img"` with a sentence, for example: "Codex reaches Huddle on alice-laptop. Claude Code has
  not reached Huddle since 11:02. alice-laptop reaches eli, bob, carol, some through relay.acme.dev."
- Each check is read as "does not work: Huddle's hooks. not in ~/.claude/settings.json" (state word is visually hidden).
- Status changes (Checking, Saved, Copied, the code, Trying, the refusal) are `role="status"`. What opens takes the
  focus: the press moves it to the code; I typed it to the result; Change to the first way; Every check to the first
  list; Leave and Take Huddle off to the safe choice (Stay, Keep it).

## Motion

- Check again: ink to grey and back, by place, left to right (1.4 s per fibre, 900 ms spread).
- Mend: the fibre draws in over the hair (`D.drawIn`), the cut fades (0.5 s after 0.25 s).
- Every check: the four columns rise 8 px and fade in, 50 ms apart. All of it off with prefers-reduced-motion;
  nothing moves while idle.

## Proof

- `work/measure.js` over 43 states x 1440, 720, 400 x light, dark (258): no text over a strand or over other text,
  no sideways scroll, contrast at least 4.5:1, targets 24 px (44 at 400), one filled button, the main action above
  the fold at 1440 x 900 (exempt only where the person opened the relay change themselves, which moves focus there).
- 200% look: corrected the knot's background halo (read as a gap between strand and knot), the label of a person with
  two computers (it dropped onto the next row), the aggregate row's black end dot (black is only for what waits),
  the narrow cut that sat between two agents' fibres, and the line label that counted a cut agent as reaching.
- Sheets beside the approved pictures: r-checks-sheet-well, -problems, -dark, -400.

## What I rejected, and why

- The day (rows on the clock) and the map (latency rings): see WHY.md; both answer the wrong first question.
- A list of problems above "Checked, N other checks": the real page today; three equal black items, one of them a
  teammate whose laptop is shut, and the same fact twice.
- Peeling the cut agent's fibre out of the bundle (my first draw of A): it moved the agent's name away from its own
  line; a straight fibre with a bar on it is shorter to read.
- A health panel or a settings panel: the settings already have a place on the way.
- Morphing paths with CSS `d`: Chromium only; drawIn works everywhere and says "it flows again".
