# Notification choices per project (issue 23)

Code: branch `claude/new-notify`, commit f8fd81e. Pictures: `shots/`, taken by `tests/e2e/page_notify.py` on the real
program, two Huddles (alice on mbp, bob on xps), at 1440x900, 1280x640 and 720x900, light and dark.

## What was built

In each project's panel, under "Before an agent acts", a part "On this computer's screen" (`src/web/notice.js`):

- "What waits for you here, a request to answer or a message held for you, **shows**." Default: shows.
- "A session of yours that finishes its turn **does not show**." Default: does not show.
- "Someone who asks you to look at a session, or to join one, **shows**." Default: shows.
- "Quiet every day from 22:00 to 08:00." Local time, can run over midnight; the same time twice means no quiet.
- "Mute api", and when muted "Nothing of api shows on this computer's screen. Show it again".
- One grey note: these are yours, on this computer only; what does not show still waits on the page; finished turns are
  in What happened today; requests, their deadlines and Huddle's window do not change.

Stored in this computer's config.toml, `[notify.projects.<name>]`, written key by key through the existing
`POST /api/settings`. Nothing is sent to teammates. No window is needed, as no choice gives anyone more.

The decision is one function, `gate` in `src/daemon/foryou.rs`, asked only before the desktop notification. The
page, Now, the tab count, approvals, rights and deadlines never read it. `cat_of` there names the kind of each thing,
and is the one place where task events can join later.

Also in this change:
- **No words on the screen by default.** The screen now shows who and what, not the text of a message, note,
  suggestion or command. The words are a choice on This computer ("with who and what, and the words").
- **No repeat when a teammate's link drops and returns.** A session one may join is not told again while its host's
  computer is away and back. A guest who joins again within 30 minutes is not told as new.
- **Nothing of a project one has left.** A thing whose projects are all projects this computer is no longer in is not
  shown.
- **Quiet hours end with one notification**, "While it was quiet", of what came meanwhile and still waits.
- The writer of a message to someone muted or quiet reads "it waits on their page", never that it showed.

Scope item 3 (read afterwards what was silenced): built nothing new. What waits stays on the page (Now, the header,
the tab count) whatever is chosen, and finished turns are already in What happened today with a link to the session.
`bob's quiet hours keep the knock off his screen while his page shows it` is checked in the e2e script; the knock is
visible at the top of `shots/notify-quiet-720-dark.png`.

## Two places where the default changed (decide whether that is wanted)

1. **A knock now reaches the screen by default.** Before, a knock showed only on the page (and on the screen only
   when it also brought a new right to join). "Someone asks me to look or review" is one of the three asked-for
   choices, so it is on by default. This makes Huddle louder for people who get knocks. To keep the old behaviour,
   set the default of `asks` to false in `ProjectNotify` (`src/config.rs`) and in `api.js`.
2. **No words on the screen by default** (above). Quieter, not louder, but different from before. Two older e2e
   scripts that look for words on the screen now choose the words first (`P.shows_words`).

## What was seen working (page_notify.py, 21 of 21 checks, 119 s)

- bob's screen says alice lets him watch her session; alice's knock reaches it, without her note.
- alice's computer stopped for 12 s (SIGSTOP): bob's Huddle sees it away and back, and tells bob nothing again.
- bob's link dropped and he joined again (alice's daemon.log has two joins); alice was told once that he came in.
  The code path was read too: a lost link removes the guest (`joined.rs`, remove_guest), so without the new 30-minute
  check the second join would have been told.
- A message held for alice reaches her screen as "A message from bob is held for you", without the words.
- A finished turn is not shown by default; alice chooses it on her page; only her config.toml changes (bob's has no
  notify section); the next finished turn shows; after Mute, the next does not.
- bob's quiet hours keep alice's knock off his screen while his page shows it; when the hours end, "While it was
  quiet" names it, without her words.
- No script errors on either page.

## Other checks

- cargo fmt, clippy `-D warnings`: clean. cargo test: 1005 + 5 passed, including two new unit tests and page coverage
  (every new config key has a row in `docs/page-coverage.md`).
- node --check on every file in `src/web`: clean.
- tests/e2e/web.py: 137 of 137. tests/e2e/page_feed.py: passed. No `target/lock-order.log`.
- `page_back_live.py pressacts` (10 of 10) and `page_messages.py shown` (12 of 12), the two older scripts that now
  choose words first: passed.
- Not run here: the rest of `tests/e2e/runs.txt`.

## Pictures

- `notify-panel-*`: alice's project panel, finished turns just turned on ("Saved." under it).
- `notify-muted-*`: the same project muted.
- `notify-quiet-*`: bob's panel during his quiet hours, alice's knock at the top of his page.

Looked at each at 200%. Fixed: the note sat against "Mute api" with no gap. Left as is: the "Saved." line is the
same block style as on This computer, and the quiet-hour fields show 22:00 and 08:00 as grey placeholders with
"None yet." beside them while no hours are set.

## Left (also in docs/follow-ups.md)

- The writer's "waits on their page" shows when any of the person's projects is muted or quiet, not only the
  message's project. It says less, not more.
- A finished turn of a session in no project never reaches the screen.
- Quiet hours take 24-hour times only.
- The theme's own check script (`theme/check.js`) was not available in this container; the panel was checked by eye.
- macOS and Windows notifications were not tried on real machines (as before).
