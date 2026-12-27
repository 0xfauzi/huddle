# Lane reach: report

Branch `claude/p10-reach`. Its last landing on `claude/p10-together` is `bca2ba4`, after four landings. Two helpers
built issues 12 and 14 in worktrees of their own. I built issue 22, merged their work, used all three together in one
build, and landed.

I proved things by using the program: the lab with alice, bob and carol, the real Claude Code 2.1.358 (haiku) for
bob, the daemon logs, and the screenshots beside this file.

## 1. Issue 12: your own mailboxes

### What works
`huddle mailbox` lists each mailbox on this computer, `terminal` first:
- when it was last used;
- how many messages are unread, how many are held, and from whom;
- whether a `huddle listen` waits on it right now.

The changes are `rename OLD NEW`, `archive` (the page says "Put away"), `restore` ("Bring back") and `retire`.

Without `--yes`, each change only prints what happens to the mail in the mailbox and to mail sent to its name later,
then "Nothing has changed yet". `restore` happens at once, since nothing is lost by it. A change is refused:
- from an agent's shell;
- for `terminal`;
- while a listen waits on that mailbox.

What happens to mail after each change:
- **Renamed:** waiting mail moves with the mailbox. Mail to the old name, also mail a teammate's computer queued while
  offline, reaches the same mailbox under its new name. The sender reads "alice renamed the mailbox review to work: it
  waits there as alice/work".
- **Put away:** the mailbox leaves `who`, list_team, the page's lists and what teammates are told. Its mail is kept.
- **Retired:** unread mail is refused, and the senders' computers are told now or when they reconnect. Later mail is
  refused with the reason. No session takes the name again.
- Nothing ever goes to another session.

The receiving computer decides, from what its store holds, so the rules hold after a restart. Teammates' computers
learn the given-up names through an optional presence field, `boxes_gone`. There is no new kind of frame.

On the page, This computer has "Your mailboxes here":
- one sentence per mailbox, with Rename, Put away and Retire as underlined words;
- Huddle's own sentence about the mail, shown before the button.

### How I saw it
- In my lab, alice had two mailboxes, one of them with a waiting listen. bob wrote to them.
- The `huddle mailbox` listing, the rename dry run, the rename itself and bob's later send to the old name all read as
  above.
- The helper's lab covered:
  - a restart of alice's daemon;
  - bob away while alice renamed and retired, then coming back. Bob's receipts read `alice/eps2 handed_to_agent` and
    `alice/zeta rejected`;
  - bob on the Huddle that is in main. The link stayed up, and his sends to the old names were refused on his side,
    never misdelivered.
- `tests/e2e/reach_boxes.py` passed 15/15.
- Screenshots: `boxes-renamed-1440.png`, `boxes-720-dark.png`.

### Not working or not tried
- When queued mail is refused on arrival, the sender's computer records `rejected` but shows the person no reason. The
  reason only reaches the sender's daemon log.
- A person's other computers do not hear of the given-up names.
- I did not look at a teammate's page after a change, and did not run theme/check.js.

## 2. Issue 22: when a message will be read, before you write

### What works
One answer, in `src/daemon/reach.rs`, for `huddle who`, list_team and the page's write boxes. It says one of:
- at once (woken if idle);
- at its next step;
- in its next turn (a live session);
- only when asked or only when read (a mailbox);
- after alice passes it on (held);
- when it runs again;
- when its computer is back;
- refused;
- not on Huddle;
- unknown.

How each part is known:
- Each computer now tells, in presence, how it hands mail to each session now (`SessionInfo.takes`, an optional field).
  It tells again when a push fails and the session falls back to hooks.
- "Held" and "refused" come from the receiver's own rule for the asker.
- A teammate on an older Huddle, which does not tell `takes`, reads **unknown**, never a guess.

What each surface shows:
- **`who`:** a column of short words. It replaces the old push/turn/pull column and its legend.
- **list_team:** the whole sentence per session. For a session hosted live, it also says whether the one asking may join
  it, or that its person has not let them watch it.
- **The page:** the day's "Write to their Claude Code" box and the Write panel rows say the same sentence.

### How I saw it
- bob had a real Claude Code, a shell session and a mailbox with a listen waiting.
  - alice's `who` said "at once", "at its next step" and "only when read".
  - After bob chose "held for you" on his page, everything of bob's said "after bob passes it on", and so did alice's
    page.
  - bob's Claude Code called list_team and printed the same sentences.
- carol ran the build that is in main. alice's `who` and page said "carol's Huddle on fw is older and does not say when
  the shell session reads it". After she sent, carol's older engine itself answered "when it checks its inbox".
- `tests/e2e/reach_when.py` passed 8/8 in 4 s.
- Screenshot: `when-held-1440.png`.

### Not working or not tried
- The "what you may do" part (join, drive) is in list_team and `who` only. The page already offers Join on the day, and
  I did not repeat it in the write box.
- I did not see the fall-back after a failed push live, only in the code: the push failure needs a broken Claude Code
  socket.

## 3. Issue 14: each agent's health in one place

### What works
`huddle doctor` has one section per agent program, with these lines:
- **found:** the program and its version;
- **set up:** hooks, MCP entry, status line and Claude Code's add-on (the add-on landed from another lane; I moved it
  into this section);
- **folder trusted:** inferred from a hook having run, else unknown;
- **last event:** with its time, and whether it came before Huddle last started;
- **hosted by;**
- **connected:** sessions with Huddle's MCP server now;
- **next:** one step.

Unknown is kept apart from PROBLEM. PROBLEM is only "hooks arrive but no MCP server is connected", which is the case the
issue describes.

This computer says the same in sentences under each agent, with one next step and "Look again". Nothing new goes to
teammates, and `--report` still shortens home paths.

### How I saw it
- The doctor output for three states (set up with no events, active, just after a restart) is in doctor-1/2/3 beside this file.
  Screenshots: `health-active-1440.png`, `health-restarted-1440.png`.
- I fixed one fault there: a shell session's event after the restart was called "before Huddle last started", because
  the check looked at whether a host was kept, not at the time.
- `tests/e2e/reach_health.py` passed 13/13.

### Not working or not tried
- "Hooks but no MCP server" is proved by a unit test only.
- Codex and Gemini were not run.
- The page still opens with the older words "Connected at 17:34" before "Nothing has come from it yet". I left that, but
  it reads oddly.

## 4. Dependabot updates (branch claude/updates)
`claude/updates` is at e479ad2, made from origin/main. It has one commit per update. I did not land it, and I did not
touch the pull requests.

CI is green on ubuntu, macos, windows and e2e: run https://github.com/0xfauzi/huddle/actions/runs/52144776590, attempt
2. The relay image build also passes.

On attempt 1, the macOS job and an image job were cancelled while queued or building, by something other than this
lane. Many claude/p10-* runs were cancelled at the same time. Those jobs were re-run.

| PR | Commit | Verdict | What breaks between the versions, and whether it reaches our code |
|---|---|---|---|
| #1 actions | 8086f74 | safe | action-gh-release 3.1.0 now fails a step on duplicate asset names or an upload it cannot confirm. Our `release.yml` uploads distinct names per target. That job runs only on a `v*` tag, so CI did not exercise it. |
| #40 cargo group (19) | 5fcdbea | safe with a code change | iroh-relay 1.7 deprecates `RELAY_PATH`, which clippy `-D warnings` rejects. `src/relay.rs` now matches `RELAY_RELATIVE_PATH`, still exactly `/relay`. Relay protocol v3 stays off: our relay sets no relay URLs. rmcp, tokio, hyper-util and futures-lite: nothing used. |
| #4 rusqlite 0.44 | dcd45c1 | safe | The `ToSql` refactor, empty SQL refused, virtual-table and PRAGMA changes, column iterators: none used. The bundled SQLite moves to 3.55.0. |
| #3 windows-sys 0.101 | d01bb49 | safe | Every item we use is identical. Clippy for the Windows target passes locally (the cross target and mingw were installed here), and MSVC passes in CI. |
| #5 tray-icon 0.29 | e479ad2 | safe | The `activation_token` field, the `show_menu` signature and muda's `set_event_handler` changed: none used. Only CI's macOS job can prove it, and it passed. |

## Tests and CI
- My lane's unit tests (agent_health, doctor, boxes, render, words, page_coverage and the rest): 56 passed.
- I ran them with one compile error of another lane patched in my working copy only. That error is in
  `src/daemon/web/tests.rs:420`: `name == "api.js"` stopped compiling when the script list became a slice.
- CI on `claude/p10-reach` (and on `claude/p10-together`) fails at clippy, from code of other lanes only:
  - `src/daemon/wheel.rs`: unused `wheel_asked`, `wheel_withdrawn`, `wheel_driver`, and a collapsible `if`;
  - the `tests.rs` line above.
- Two guard tests fail for other lanes' additions:
  - `page_coverage` has no row for `huddle answer` and `huddle setup --without-claude-addon`;
  - `words.rs` does not list a line of `src/setup/claude_addon.rs`.
- I did not fix these, so as not to collide with the lanes that own them.

## For the kit
`land` runs `git fetch` in the lane's worktree and then `merge FETCH_HEAD` in /home/user/huddle-p10, whose FETCH_HEAD
does not exist. So it never takes in what other machines landed, and the push is then refused. I fetched and
fast-forwarded /home/user/huddle-p10 myself before each `land`.
