READY 2026-12-22 22:15 UTC

# Team, gathered: design for the builder

Prototype: `proto/index.html?s=STATE` (`&theme=dark`). It uses the page's own `page.css`, `draw.js`, `clock.js` and `teamdraw.js`, copied unchanged from the newest page. What is new:
- `proto/gather.js`: the drawing. It has the same shape as `HUD.teamdraw.draw(M,o)` and returns `{stage, place, nowX, nameX, Y, ...}`.
- `proto/screen.js`: the words, the waits, the panels and the states. It goes in team.js.
- `proto/team.css`: the rules this design adds to the Team section of page.css.
- `proto/core.js`, `proto/data.js` and `proto/boot.js` are stand-ins: a fixed clock (Tuesday 22 Dec, 14:20) and the sample worlds.

The pictures are in `final/` (deviceScaleFactor 2), and the zoom crops are in `zoom/`.
- `final/r-team-sheet-team*.png` puts each final picture beside the approved picture at the same width.
- What failed, and what was fixed, is in `JUDGED.md`.
- `judge/` holds the first version, for comparison only. Build nothing from it.

## The idea, in three sentences

Each person is one strand on the Team clock: the 13 days before today as beads, then today as a ribbon that swells with their work.
People in one session together are gathered into one braid, centred between their rows. The driver is the thick lane on top, the others are thin lanes under it, and they cross where the wheel changed hands; what each driver asked for hangs over the stretch they drove.
A team's first days are drawn on the team's own clock: each newcomer's strand leaves the strand of the computer that let them in, and the one next step is an open ring where the strands would meet.

In the first second:
- The black sentence names who is with you, and in what.
- The braid shows it.
- The black bar, the black tick, the black-ruled waits and the black ring of the first step are the only black: what waits for you.

## Three ideas, drawn on the same data (the five, `final/idea*-1440.png`)

1. **Rows and a braid** (`idea1`, the approved 07 language, drawn by today's teamdraw.js): each person keeps their own row, and two drivers braid across the full pitch between their rows.
   - It reads as two loud loops.
   - carol, who is in the session, stays a separate thin row.
   - At 20 the loops cross other people's rows.
2. **Gathered braid** (`idea2`, carried through): the strands leave their rows and lie together in a braid centred in their band, with real gaps between lanes.
   - Who drove when is in the crossings, in the times under them, and (for small teams) in the asks over them.
   - The first version of this idea drew the rope as a flat slab, like a progress bar. It is now a lens: it swells where the session is busy, and the driver lane is on top.
3. **Knots, now only** (`idea3`): no clock. Each name runs into the session it is in now.
   - It is the clearest "who is with whom".
   - It loses who drove when, the 13 days, where dana left and when a message came. Rejected.

## States, pictures, words

Every state is measured at 1440, 720 and 400, light and dark (see Measures).

| State | Picture(s) | What it shows |
|---|---|---|
| A working day, 5 people | `five-1440/720/400`, `five-1440-dark`, `five-400-dark`, sheet `r-team-sheet-team` | braid retry-timeouts centred between the rows of You, bob and carol, with the driver lane on top. Handovers: "bob 11:02, You 11:48, bob 13:25". eli works alone in faster-ci, with a message line into the braid. dana's refund-emails ends in an open ring at 11:40. A src/config.rs stitch. dana's held message is a black bar on the braid |
| Two people, first day | `two-new-1440/720/400`, `two-new-1440-dark`, `two-new-400-dark`, sheet `r-team-sheet-team-first-day` | the clock runs from Yesterday (from 17:00, when the team began) to today 08:00 and on to now, with a fine line in the night. bob's strand leaves yours at 18:03, labelled "bob-xps, let in by alice-laptop". After now both strands lean into one black open ring, with [Make a project with bob] Use one you have beside it. At 400 the step stands under the drawing |
| Two people, second day | `two-second-1440/720/400` | the same over three days; your session yesterday is a bead on your strand; the lede says why bob saw none of it |
| Two people deep in one session | `two-deep-1440/720/400`, `two-deep-1440-dark`, `two-deep-400-dark`, sheet `r-team-sheet-team-two` | braid onboarding-flow, "A trial with no card, and a card only when it ends."; four drives; over each one, in two tiers, who, when and what they asked ("bob 08:41 Let a new customer sign up without a card.") |
| Only you | `alone-1440/720/400`, sheet `r-team-sheet-team-alone` | today from 08:00; your strand is a stub from 14:18; a grey hair leaves it at now to an open ring; [Copy the team link] Four words for one person |
| 20 people | `twenty-1440/720/400`, `twenty-1440-dark`, `twenty-400-dark`, sheets `r-team-sheet-team-20`, `-20-400` | two braids. People alone sit under the braid they write to. Colours never repeat within two rows; farid, olive beside olive, carries the broken centre line. Then two sentences of quiet names |
| 50 people | `fifty-1440/720/400`, `fifty-1440-dark`, sheet `r-team-sheet-team-50` | the same. A row alone is 0.62 of the pitch; done for the day is 0.5, with no phrase |
| Someone away a week | `away-1440/720/400`, `away-open-person-dana-1440`, sheet `r-team-sheet-team-away` | dana's strand ends in a ring on 15 Dec among the beads; a life-grey hair runs to now; "Last seen 15 Dec, 17:05." |
| A new computer to compare | `five-open-compare-bob-1440`, `...click-They-all-match-1440`, `compared-open-compare-bob-done-1-1440`, `compared-1440`, sheet `r-team-sheet-team-compare` | a black tick on bob's row on the day bob-studio came, and the wait [Compare again]. Then the words, the code for Huddle's window, and done ("Forget the compared words" undoes it). Then the tick and the wait are gone |
| Held message | `five-open-held-1440/400`, `passed-1440`, `motion-pass-on` | a black bar across the braid where dana's line arrives. The panel offers Pass it on or Refuse. Once passed, the bar becomes a dot of dana's colour |
| A person | `five-open-person-bob-1440/720/400`, `-dark`, sheet `r-team-sheet-team-person` | the drawing steps back except bob's strand. Panel: the 13-day strip, the computers ("Let in on 20 Dec, by bob-mbp."; names never broken), and rights, each with Take back |
| Take someone out | `...click-Take-bob-out-of-acme-1440`, `removed-1440`, `motion-take-out` | asked in place. carol's lane in the braid is cut at 14:19, and her name turns grey: "taken out 14:19" |
| Someone joins | `joined-1440`, `motion-join`, sheet `r-team-sheet-team-joined` | eli's strand rises from its row into the braid and unrolls left to right; then the name arrives |
| The wheel changes hands | `drive-1440`, `motion-drive` | your lane crosses over bob's, edged with paper, and unrolls |
| Invite | `five-open-invite-1440` | the link, Copy the link, Make a new link, Four words for one person |
| Find a person (8+ people) | `twenty-find-gr-1440` | everyone who does not match steps back to 0.3 |
| No window | `?nowin` | the page's own `D.winNote()` above the drawing |

### Exact words (from `lede()`, `say()`, `waits()` in screen.js)

- Lede, black: "bob and carol are in retry-timeouts with you."
  - Grey after it, in this order: "grace, farid and hiro are in checkout-tax." / "eli works alone in faster-ci." or "Three more work alone in your projects." / "dana has been away since 11:40." / "dana has been away for a week."
  - Names are never capitalised. A session's name never breaks at its hyphen (`.nob`).
- First day: "bob joined acme yesterday at 18:03." + " Neither of you has a session in Huddle yet."
  - Beside the ring, and no block of words: [Make a project with bob] Use one you have (aria-label "Add bob to a project you have").
  - On the strand, where bob's strand leaves yours: "**bob-xps**, let in by alice-laptop".
  - Under You: "No session has reached Huddle yet." Once you have worked alone: "Nothing in a project with anyone yet."
- Second day: "bob joined acme on Sunday at 18:03. Your session yesterday was in no project bob is in, so bob saw none of it."
- Alone: "Only you are in acme. The people you invite show here, one strand each." Beside the open ring at the end of the grey hair: [Copy the team link] Four words for one person.
- Beside a name (one phrase):
  - in a rope: "host, bob drives" / "hosts" / "drives since 13:25" / "watches since 10:12" / "in it since …"
  - otherwise: "alone since 11:50" / "here, deploy-checks ended 11:23" / "away since 11:40" / "away since 15 Dec" / "taken out 14:19"
  - in a team of more than 8, someone alone or done for the day has no phrase: the label on the strand says it. The aria-label keeps it ("lena, alone in search-index since 09:05")
- Under a name (at most one line, never at 50):
  - "May drive until 17:00."
  - "Words not compared. Compare words"
  - "dana-desktop is offline."
  - "Last seen 15 Dec, 17:05."
  - "carol's computers no longer reach yours."
- Waits:
  - "dana's Codex wrote to retry-timeouts at 10:05. It is held for you." [Read it]
  - "bob-studio is new since you compared words with bob." [Compare again]
  - "Your Claude Code in retry-timeouts asks to push to main. It has waited since 13:58." [Look at it]
- Quiet sentences:
  - "Here, with nothing in your projects today (5): ines, quinn, …."
  - "Away (4): kemal since Sunday, …."
- Under each handover: "bob 11:02". With three rows or fewer, over each stretch a driver drove, what they asked for: "**bob** 08:41 / Let a new customer sign up without a card." (the first prompt of that stretch, from `turns`). On a file stitch: "src/config.rs changed in both". (The page said "changed by both" even for three people; the verdict failed that.)
- Take out: "Take carol out of acme?" "carol's computers stop reaching yours and carol leaves every project. To come back carol needs the team link, so make a new one if carol has it." [Take carol out] [Keep carol]


## Measures (1440 unless said)

- Names column: max(300, min(380, 0.27·W)). At narrow: min(210, 0.3·W). At 400: min(132, 0.34·W).
- 13 days: min(360, 0.24·W), then a 30px gap. When the asks are shown it is min(240, 0.16·W), and while the team is young it is hidden.
- Young clock (`G.young`):
  - Segments: the first day starts at the team's first hour, or at 08:00 that day for a team under two hours old. Each later day runs from 08:00 (earlier if someone worked earlier) to midnight. Today runs to now.
  - There is a 26px gap (16 at 400) with a fine line in each night. Day words go at each segment start ("Yesterday", "Sunday", "Today"), and the hours fill in where there is room.
- Fan after now: 72px (48 narrow, 40 at 400), and 1.6 times that for a young team with no braid.
- Row pitch P: 82 (58, 50). Rope pitch RP: 46 (40, and 44 at 400 for the 44px targets).
  - A small team with room below grows rows up to 1.7 times (three rows or fewer), 1.5 times otherwise, or 1.9 times while young.
  - In a team over 8: alone 0.72·P (0.62 over 20), and done or quiet 0.6·P (0.5 over 20).
- Braid:
  - It is centred in its people's band. Base = the middle of the group's rows minus half the lane span.
  - Lane gap: G1 = driver/2 + thin/2 + 5, then thin + 5 (4 at 720, 3 at 400).
  - Thin lane 3.8 (3.2, 2.6). Driver 14 (11, 8), times min(1.3, √K).
  - A strand comes into the braid over 42px (30, 22), ending AT the join moment, with an open ring of its colour there.
- Asks (only for 3 rows or fewer, not narrow, no panel open):
  - Two tiers, 15/20, with the who and the time at 14/18 mid. The width runs to the ask after next: min(300, xe−x−22), min 118.
  - Tier 1 sits above tier 0, and the braid label moves above both.
  - Handover times skip any stretch that has an ask.
- Handover times: 13/16, under the bottom lane, or left out if they would touch anything.
- Colour: the page's 8 colours by join order. Then a pass swaps rows of the same tier so that no colour is within two rows of itself. Whatever remains gets `D.LOOK[name].pat`, the page's broken centre line.
- Young labels: the computer label sits 28px over the strand start ("**bob-xps**, let in by alice-laptop"). It is pulled left so it ends 8px before now.
- First step: under the words of the upper name and above the lower name's, 14px clear of each. The ring sits at x = now + 0.62 of the fan, at the button's middle.
- Targets: names get at least 30×28, and 44×44 at 400. Buttons are 44 high at 400.
- `measure.js` (sideways scroll, text over text, text over strand, contrast 4.5:1, targets, main action above the fold at 1440x900): **57 light and 24 dark pictures at 1440/720/400, 0 problems.**

## What is drawn from which data

- A young team (its first three days): each person's `joined` and `by` (who let them in), and their first computer with `by_machine`.
- Strands, beads and your colour under a bead: `/api/team/days` (`days`, `together/with`). This is as in team.js `model()`.
- Today's ribbon and its bumps: `/api/view` sessions per person (`start`, `end`, `activity`).
- Braid: a live session with more than one person. Members come from strand marks (`joined`/`left`), the host from the session, drivers from `drivers` (from, who), turns from `turns`, and "May drive until" from the grant's end.
  - **A rope where several sessions overlap (an `overlaps` group) is not a rope: only one session joined by several people is.**
- Session names: the session's `label`, and as text its `line.text`.
  - **Open: the label falls back to "Claude Code kzgq" (agent + 4 characters) when nobody named the session. The verdict rejects this.**
  - The daemon should name a session from its first prompt, or from `huddle status`, before anything is drawn. A new field is needed, for example `topic`: a short slug plus one sentence. The page must never show the fallback. With no topic, show only the agent's name and the folder.
- Held message: `/api/view` messages with `held`. The black bar sits on the receiving rope at the time it came.
- File stitch: overlapping changed files between two of today's sessions.
- Away and ring: `/api/people` computers `online` and `last_seen`.
- New computer tick: `compared`, `compared_at`, `by_machine`.
- Taken out: the removal time. **A field is needed if the daemon keeps none.**


## Keyboard and screen reader

- Order:
  - the lede `h1` (tabindex -1; it gets focus after a panel closes)
  - the waits (region "Waits for you", each button in order)
  - Find a person, Invite someone, This computer
  - the rope labels, then the solo labels, left to right (buttons; aria-label "retry-timeouts: Make 409 final, …")
  - the names top to bottom (buttons; aria-label "bob, drives since 13:25"; aria-expanded when their panel is open)
  - the quiet names
- The SVG is aria-hidden. Everything it says is also in the lede, the names' phrases and the waits.
- A panel opens with focus on its h2. Escape and Close return focus to the name that opened it.
- Announcements through `say()`: "carol joined retry-timeouts.", "You drive retry-timeouts now.", "Passed on.", "carol is taken out.", "The team link is copied."
- Find a person filters as you type and announces "2 people match".
- The prototype does not run the announcements, Escape or the focus return. They are the spec for team.js.


## Motion (`final/motion-*.png` are frame strips; none while idle, none with reduced motion)

- join: the stretch from the person's row into the rope unrolls left to right in 0.9s. The fan after now follows at 0.6s, and the name arrives at 0.7s.
- drive: the incoming driver's crossing unrolls in 0.9s.
- take out: the cut grows from the strand in 0.35s, and the name greys.
- pass on: the black bar is gone and a dot of the sender's colour pops in at 0.6s.
- compared: the wait and the black tick go. The done line uses the page's own `D.done`.


## 200% zoom checks (`zoom/`), and what was corrected

- braid-handovers: the flat slab of v1 is now a lens with a gap between lanes. The handover times sit under the lowest lane and clear of every line.
- fan-now: the wedge where the fan met the slab is gone. The fan is 72px and every lane leaves at its own height.
- let-in-hair: bob's strand leaves alice-laptop's strand at the moment bob came, and the label names both computers. There is no dot alone at x=0.
- ring-step: the step covered You's second line, and its link touched "bob". It is now placed between the two names' words and the ring follows it.
- first-day-400: no room beside the ring, so the step stands under the drawing.
- two-deep-asks: the lower half of two-deep was empty. What each driver asked now hangs over their stretch, in two tiers that never touch.
- pattern-cue: farid and hiro shared olive in a braid. farid now carries the broken centre line, in light and dark.
- quiet-rows: six rows said "here". They now carry only a name, at half pitch.
- panel-computer-name: "bob-mbp" broke at its hyphen, and later vanished (a class clash with the page's `.nw`). It is now `span.tg-keep`, inline and unbroken.
- held-bar, stitch-label, rope-400: unchanged from the first version and checked again.

## Rejected, and why

- **Rows and a braid** (approved 07): it reads as two loops, not as "together". Watchers stay outside the session, and in big teams the braids cross rows.
- **A flat rope** (the first version of this idea): it reads as a progress bar, the rows it leaves stay empty, and the fan after now is steep.
- **Knots, now only**: it loses who drove when, the 13 days, and where someone left.
- **A block of explanation between the strands** on the first day (the first version): it is the onboarding form in disguise. Now there is only the ring and the one step.
- **A clock with the whole night drawn** for a young team: 21 empty hours. Nights are now a line.
- **Hiding people with nothing today**: a team of 50 must still show who is here. They become a sentence of names.

## Open

- The daemon must name a session by what it is about (`topic`: a slug and one sentence) before anything is drawn. Today it falls back to "Claude Code kzgq", which must never show.
- The asks need the first prompt of each drive stretch, from `turns`. If prompts are private to their writer, show only "bob 08:41" and the asks collapse to the handover times.
- The daemon must keep a removal time for "taken out 14:19".
- Find a person dims rows and strands, but not the session labels of people who do not match.
- The three-line legend under the drawing repeats what a first look gives. A builder could drop it after the first week of a team.
