# Finding something again (issue 20): first pictures

Screens are in `search/`: 1440 light (nothing typed, "login", no match), 1440 dark ("login", no match), 720 light ("login", the many matches of "e"). Taken on the three-person served world (alice's computer).

## Two ideas

1. A plain list like "Earlier": the field, then matches grouped by day. Simple, but it can only say in sentences how far back this computer keeps things, or tell "no match" from "nothing recorded".
2. The same list under one drawing of the kept period: a strand per person from where keeping starts to now, standing up where something is recorded and swelling where matches fall. A faint line marks where what agents did stops being kept (14 days) while what was said goes back further (30 days).

Chosen: 2. The drawing itself says how far back this computer keeps things, and shows nothing recorded (no strand) apart from no match (a strand with no swelling). It uses the strands the product already draws; no cards, no tiles.

## What a person does

"Find" in the header (or "/") opens the screen; the headline is the field. Plain words first; narrowing after, by person, kind, file, period and branch, as underlined words with counts. Enter or a click goes to the turn, session, day or message; Escape comes back to the same results. A teammate's change that reached this computer only as "it happened" says so on its row. `huddle find` gives the same in a terminal.

Known in these pictures and fixed since: a command ("cargo test") listed under File.

Still to do: the two-daemon test (cleared history and removal from a project must vanish from results), timings on a large kept history, docs.
