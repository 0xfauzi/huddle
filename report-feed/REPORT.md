# The project day's account: second pictures

Issues 30 and 32, after the review of the first pictures. Branch `claude/new-feed`.

## Layout: two ways tried on the busy world, one chosen

Before: at 1440x900 the account began at y = 876, so nothing of it showed as the page opened.

- A, above the day: between the people line and the hours, one sentence of what is true now ("3 sessions are open;
  1 thing waits for you. All of today, 15 new") over the three newest lines. Costs the day 112 px once; scrolls away.
- B, at the window's foot: the same piece, sticky at the bottom of the window.

Chosen: A. At 1280x640, B covered the bottom 125 px of the day at every scroll position, and with it bob's approval
buttons ("Open the window" was cut in half). A never covers a control, reads in order (now, then the day), and works
with the side panel open. The day keeps its width in both. The sentence gives counts only, never the item the header's
black button names.

Pictures, unscrolled, as the page opens: `platform-1440x900-light.png`, `platform-1440x900-dark.png`,
`platform-1280x640-light.png`, `platform-720-light.png`, `storefront-1440x900-light.png`. Under the day:
`platform-1440-account.png`.

## The other points

2. What one session did in one clock minute is one line: "dan's rate-limit changed limit.rs and config.rs, and ended";
   a start just before the first prompt goes with it: "You started migrations and asked: ...". Busy world, alice's page:
   platform 19 to 15 lines, billing 18 to 12, storefront 19 to 16; 56 to 43 in all. A line that came late is never
   merged, so its "came at" stays true.
3. "3 sessions are open". The session name is the link; "Its row" is gone. The source is said only for late news and
   for a computer that is away. One of "for 6 minutes" (under an hour) or "since 17:28" (past it), never both.
4. Numbers keep their unit on one line. The empty space before "Now" is gone: the account is at most 680 px wide and
   "Now" stands 72 px after it.
5. No mask fade any more: a row cut by the list's top or bottom edge is faded whole.

## States (from `tests/e2e/page_feed.py`, two real daemons, alice's page at 1440x900)

`state-nothing.png`, `state-mailbox.png` (only bob's mailbox), `state-one-session.png`, `state-held.png` (scrolled up,
"3 new lines since you scrolled up. Go to them"), `state-narrowed.png` (bob only), `state-away.png` (bob's xps away),
`state-late.png` (alice's Huddle stopped for 100 s while bob's session changed a file: "came at 18:13, told by bob's
xps"), `state-long.png` (a 150-character prompt and a 90-character file path).

Prompts longer than 140 characters now end on a whole word with an ellipsis. Found while taking these: with many
prompts at once, a prompt line could reach the page before its turn's words were written and stay "asked ...
something" for good (2 of 3 runs). The feed now stops before such a line for up to 10 s and the page asks again; 4 of
4 runs since have every prompt's words, and the test checks it.

Not done: long person and machine names, and a dozen open sessions, are pictured only through the busy world.
