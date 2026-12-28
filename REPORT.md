# Finding something again (issue 20): second pictures

All pictures at deviceScaleFactor 2, in `search/`: 1440x900 light and dark, 720 light, 1280x640 light. Numbered by
state: 0 nothing kept yet (a new computer), 1 nothing typed, 2 "login", 3 no match, 4 a command found ("cargo"),
5 "src" with Who opened, 6 narrowed to bob and a file with the way back ("any", "Show everything again"), 7 a message
found. 0 and 7 come from `tests/e2e/find.py` (two daemons); the rest from the three-person served world.

## What changed after the review

1. Results first. Narrowing is one line ("Narrow by who what file when branch"); a word opens its values under it.
   With "login" at 1440x900 five matches are in view unscrolled; at 1280x640 three; at 720 the first.
2. The drawing only stands with nothing typed or no match. With matches the day headings already say when, and
   the strands told too little for their height (compared both ways; this one shows matches about 300 px higher).
   A strand now starts at that person's first kept record; a computer that began keeping after the kept period
   starts says so ("It began keeping on 22 December, so nothing older is here") and draws from there.
3. Drawing details: the start label sat 26 px right (a shared `.st` class added a margin); names are centred on
   their strands; swellings stop before the now line; the field's line, the narrowing and the list share one right
   edge.
4. Rows are named as elsewhere in the page: a session of yours by its first prompt; a teammate's as "bob's Claude
   Code" with no second "bob" in the row. A teammate's session kept here shows its first prompt and their name.
5. "bob's xps shared only that this happened" is said once per teammate's computer, at its first row.
6. With matches the keeping sentence is "Kept since 22 December."; the whole one with nothing typed or no match.
   Zero counts are left out ("17 turns asked and answered and 352 changes agents made").
7. Ranking: a word matches only at the start of a word ("e" is in "edit", not in "acme"; "rs" is in "login.rs").
   Days stay newest first; within a day, matches whose words are in what was asked or answered, a message, a file
   name or a command come before matches only in a session, repository or person name; then newest first.

## Left as is

- A teammate's sessions that reached this computer as metadata have no title here, so two of carol's on one day
  read alike; their times differ.
- Escape from an opened turn climbs to its session first, then back to the results, as everywhere in the page.
