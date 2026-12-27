# MAP: working together, what the program does today and where each step goes

Written 27 Dec from claude/p10-map at c2cd13f (the same commit as the old Huddle the brief names). Marks: **[ran]** seen
on running Huddles; **[read]** only read in the code. The lab: alice (mbp), bob (xps), carol (fw), each with a HOME and
HUDDLE_HOME of their own on this computer, the debug build of c2cd13f, page files from the worktree, Chromium 1440x900
light, the real Claude Code 2.1.358 (haiku) in my own tmux server for alice and bob, carol's Codex played by
`huddle hook codex ...` (session `web-codex`). Scripts kept: `map/lab/up.py`, `x.py`, `lab_grant.py`,
`map/probe/probe.py`; times in `map/lab/timeline.log`; pictures in `map/lab/shots/` and `map/proto-shots/` (the
prototype, moments 1, 4, 5, 10). No product code was changed or committed (see 3). Not run: Codex itself,
Antigravity, the desktop app, 720 width and dark, a real network.

## 1. The ten moments, today against the design

| # | What works today | Other form, keep | Missing | Contradicts the design, must go |
|---|---|---|---|---|
| 1 come and look | Giving watch from the page: Team, person, "Give alice more", Give, window [ran]; the right reaches alice's daemon in 0.01 to 0.9 s and her project day in 0.3 to 5 s (section 3) [ran]. The guest's "Ask to join" message (`MsgPlace.ask`, proto.rs:891) [read; story e2e]. The black line for what waits (`told.js` pill, `daemon::foryou::Thing`) [ran: "carol's Codex wrote to you, 16:12"] | The black pill and tab count are the knock's black line; "Ask to join" is the knock in the other direction | Host-side knock (`Ask someone in`, `/knock`, `huddle knock`/`look`, none exist [ran: `huddle --help`]); the right travelling with the knock; "expected" ring and "Asked alice ... Take it back" on bob's side (proto m1 at 14 s) | On the Team screen the receiver is never told a right came: bob on Team saw nothing for 60 s while his daemon held it [ran] |
| 2 follow, point | Join from the day, guest sees from the start, "Before you joined, from bob's computer" [ran]; status line `alice joined` in bob's terminal for a session hosted in place [ran] | Watch-full content stream (`watchfull.rs`), live items | Words as written (no `--include-partial-messages`, no `Event::Piece`, no `turn.step` [read: grep finds none]); `/point`, clicking a line; "follows" on both sides | - |
| 3 writing together | - | - | Writing marks, `/together`, Show the words [read: none] | Drafts are written to disk: `src/daemon/web/drafts.rs` (`drafts.json`, mode 600) breaks "drafts live in memory only, never kept" [read] |
| 4 suggesting | Guest suggests; host has `Send alice's suggestion to Claude` and `Not now`; alice reads "bob set it aside at 16:14. Nothing of it reached Claude." [ran] (04c is fixed) | Guest receipts `queued/released/refused/dropped/ignored/failed` (`Wire::GuestReceipt`) carry the endings | Take into my prompt, Answer, the why line, "changed" ending, the 2-minute "has not looked yet" | A suggestion to bob's terminal session hosted in place failed with "The connection to bob's computer is gone: nothing was sent" while bob's page and status line said alice had joined [ran; cause not found] |
| 5 the wheel | `Let drive` / `Let alice drive`, window per handover, Take back (`drive.rs` `pass`, `take`) [ran: buttons; story e2e] | Halt on take-back for a terminal session (`hook.rs` HALT_TAIL, `drive_halt`) | Ask to drive (guest had only Suggest and Leave [ran]), offer, window once per person per session (q3), counted turns, `/back send`, halt lifted by host's Enter | Window at every handover (confirm.rs counts every pass in MAX_PER_10_MIN = 3) [read] |
| 6 stuck | `ask_user` to one's own person (`daemon/ask.rs`) [read] | ask.rs is the shape for `ask_person` | `ask_person` | - |
| 7 messages | `huddle send alice` reaches alice's page ("on alice's Huddle page") [ran]; agents may write to a person by name (send_message doc) [ran]; page "Write to alice" [ran] | Stages kept in `sent_receipts`/`mail_kept` and `Wire::Fate` | Status line and footer saying "1 from bob" (alice's line stayed `huddle: on` with two letters waiting [ran]); `1 yes 2 later 3 no` answers | **Mail to an agent starts a model turn at once**: bob's `huddle send alice/web-claude` became a prompt in alice's Claude Code within 8 s, and carol's Codex to `bob/web-claude-2` started a turn in bob's (a send_message permission prompt to answer carol) [ran]. Owner-first (q2) is not built |
| 8 approving | Gate, approver window, approval record (`gate.rs`, `approvals.rs`, `approver.rs`, `record.rs`) [read; story e2e] | All of it | Plain way ("tell bob it is fine"), Codex's reason, approver named in both bands | - |
| 9 leave, back, end | Leave, "left" after the page goes (PAGE_GRACE_MS 30 s, web.rs:101) [read] | History keeps joined sessions | Goodbye on page close, away/left for Claude Code, "Since you left", `/decide`, record view | Joining a second session silently ends the first, and the first then says "The link to bob's computer was lost. ... Join again" [ran]: untrue |
| 10 three, no page | Status line in Claude Code `huddle: on | alice joined | you drive` [ran]; agents cannot write to groups ("agents message one session, not a group") and a terminal needs `--from you/terminal` for `repo:web` [ran] | The group refusal already keeps carol's heads-up out of two turns | Band, footer, look-in-place from the band | Session rows on the day take their title from the first prompt, so a delivered message shows as `<huddle-message from="bob" id="01MAW...">...` (markup and an id on the page) [ran, shots m7-mail-alice] |

Compared with the prototype [ran, proto opened in Chromium]: the session screen (braid, right column, "Your
suggestion", "bob hosts and drives", the set-aside line) is already close (shots m4-setaside-alice vs proto m4/m5).
Missing from it: the knock box in the session's right column and "alice expected" ring (m1), "follows"/"drives" words
with live marks, "You drive when this turn ends" (m5), every terminal surface (band, pane, `>`).

## 2. The 12 steps of "The order to build it in"

1. **Stop saying what is not true.** Done [ran]: 04c set aside told; Write to alice works. Still untrue [ran]:
   `<huddle-message ...>` as session title (title from first prompt: `history.rs` / `sessions.rs::name_from_title`,
   strip the envelope); "link was lost" after joining another session (`joined.rs::join_ended_with`,
   `follow.js` line ~341); "connection ... gone" on a hosted-in-place suggestion (`joined.rs::guest_send`,
   `take_guest_send`); status line test shows `bo[31mb` (escape removed, its tail kept: `statusline.rs:135`).
   Not checked: diff indentation, request box after answer, Codex guest view, Antigravity "forwarded".
2. **Person to person, words out of agents.** Mailbox takes mail for `alice` [ran]. Stages exist
   (`sent_receipts.stage`, `Wire::Fate` stages `handed_to_agent`, `held`, `accepted`, `rejected`; `mail.rs::fate`,
   `seen_mine`, `read_by_person`) [read]. Missing: owner-first for agent mail (today `mail.rs::deliver` pushes to the
   Claude Code channel at once, [ran]); peek for status line (`daemon/statusline.rs` reads only live info);
   `refreshInterval: 5` still (setup.rs:552) [read].
3. **The knock.** Missing whole (CLI, page, statusline). The 23.5 s: not reproduced (section 3).
4. **The mod.** Missing: nothing under `integrations/` but `hermes`; `setup.rs` writes hooks, MCP and statusLine only
   [ran: settings.json].
5. **Words as written.** Missing (no partial flag in `live_claude.rs`, no delta handling kept in `live_codex.rs`, no
   piece event in `live.rs::Event`: Info TurnStarted Text Tool ToolDone Ask Answered Gate GateSettled TurnEnded Waiting
   Passing PassDone Notice Ended) [read].
6. **Sharing in place.** Exists as "Host it" on the page for a terminal session (`web/follow.rs`, `joined.rs::host`,
   window, guest joins, status line shows it) [ran]; suggestions wait for `! huddle turn CODE` (forward mode) [read].
   Keep; add band, `>`, endings.
7. **The wheel.** `drive.rs` pass/take/resume/halt exist; ask/offer/both-yes/counted turns missing.
8. **Following and pointing.** Missing; `Person.connected` in live Info is the only presence [read].
9. **Approvals.** Handed way exists (gate); plain way missing.
10. **Leaving, record.** Left after 30 s; history keeps joined sessions; no "Since you left", no `/decide`, no record.
11. **Writing.** Missing; and drafts.rs must move to memory.
12. **ask_person.** Missing; `ask.rs` is the model.

## 3. The 23.5 s right: measured, not reproduced

Measured as: window answered (or Give pressed and window answered) -> grantee's `huddle grants` lists it (daemon) ->
grantee's page shows "<giver> ... lets you watch" on the people line. [ran, timeline.log]

| Series | Tries | Daemon (s) | Page (s) |
|---|---|---|---|
| CLI grant, later, alternating directions | 8 + 1 early | 0.01 to 0.13 | 1.04, 3.0, 5.05, 3.01, 5.05, 3.0, 5.06, 3.02; early 4.78 |
| CLI grant just after both daemons restarted (1.4 s before) | 5 (3 bob->alice, 2 alice->bob) | 0.01, 0.70, 0.94, 0.93, 0.69 | 2.7, 2.14, 2.71, 2.27, (0.02 stale) |
| Page Give, grantee on project day | 1 | 0.13 | 1.78 |
| Page Give during a live Claude turn | 1 | 0.13 | 0.34 |
| Page Give, grantee with the project panel open (as in 01b) | 4 | 0.13 to 0.14 | 0.34, 2.51, 0.34, 3.55 |
| Page Give, grantee on the Team screen | 3 | 0.13 | never in 60 s (Team shows no such line) |

Cause of today's 0 to 5 s [read]: the daemon carries the grant at once (`grants.rs::send_grant` ->
`net.rs::send_grant_frames`; a link not yet announced gets it from `grant_sync_for` on its first presence), but the
page hears of it only from the event stream's view-hash poll every `VIEW_CHECK_SECS = 5` (web.rs:109, 1828-1849),
then `refetch` 250 ms. 23.5 s would need a lost grant frame waiting for the next link; I could not make one in 23 runs.
The old run's predicate is not kept (`wait(..., callable)` logged "sees 'it'"), so what it waited for is unknown.
Fix to build with the knock (no commit now, nothing slow found): `take_grant` already calls `foryou_poke()` for a
grant to this person; make the event stream also reset `view_at` on that poke (the `told` branch, web.rs:1772-1777,
already does `view_at = now - VIEW_CHECK_SECS` when foryou has news), and draw "lets you watch" on Team too.

## 4. An old Huddle and an unknown frame [ran, probe.py]

Old build (fin/main-c2cd13f) for alice; bob the same code plus one extra frame on each link (a throwaway build, not
committed). `{"t":"knock",...}`: alice logs `disconnected: unknown variant knock` and drops the link; bob redials
within about 1 s and is dropped again: **8 drops in 20 s, alice's `huddle team` shows bob "offline", bob's mail
"queued ... none of alice's computers is connected"**. An unknown **field** in a known frame (`ack` with `knock`):
ignored, link stays, mail delivered ("on alice's Huddle page"). Code [read]: `net.rs:1925-1938`, serde tag `t` with no
`#[serde(other)]`. Rule for builders: a new frame goes only on a link whose presence announced a feature
(`note_feature`, as `FATE_FEATURE`), or rides as an optional field of an existing frame; the page can tell "too old"
from `Presence.features` (already kept per peer, `net.rs` `Remote.presence`).

## 5. Protocol and storage that exist, and where the new things fit

- **People's mail**: `proto::Message` (to, via, reply_to, place, files, notify) on `Wire::Msg`/`Ack`; stored
  `messages`, `outbox`, `sent_receipts(stage)`, `mail_kept(stage)` (store.rs:97-258); later stages `Wire::Fate`
  (FATE_FEATURE). Person address resolved in `directory.rs::resolve` [ran: `send alice`].
- **Joined sessions**: `Wire::JoinAsk/JoinState/JoinLeave/GuestSend/GuestReceipt`, feature `joined-v1`;
  `daemon/joined.rs` (host, take_join_ask, take_guest_send, turn, ignore), forward/direct in `drive.rs`.
- **Live sessions**: `Wire::LiveState/LiveEvent/LiveStop/LiveEarlierAsk/LiveEarlier`, `live-v1`,
  `live-earlier-v1`; items `live::Event` (above), `Info{driver, people[{name, role, colour, connected}], running,
  pending}`.
- **Watch-full rights**: `Wire::Grant/GrantRevoke` (`grants-v1`), `ContentWanted/Content` (watch feature); tables
  `grants`, `grant_revokes`; check `grants.rs::may_use`. Windows: `confirm.rs` MAX_PER_10_MIN = 3 counts every window
  started (approvals do not, per DESIGN.md) [read].
- **Presence**: `net::Presence` (sessions, known, boxes, features, inbound, addrs); online from links.
- **For you**: `daemon/foryou.rs::Thing` kinds came, wheel, fate, held, message, join, approval, suggestion, asks;
  pushed to pages as `k:"foryou"`, desktop via `notify.rs`.
- **Suggestions' endings**: GuestReceipt states; foryou `fate`.
- **Status line**: `statusline.rs` render: on/off/not seen + joined + drives + halted; daemon side
  `daemon/statusline.rs`.

Least new machinery:
- **Knock**: a `Message` to the person with `place: MsgPlace{session, ask:false}` plus a new optional field
  `look: true` (old engines drop the field: a plain message, said plainly); the right sent beside it as today's
  `Wire::Grant`; shown as a foryou `Thing` kind `knock`. No new frame.
- **Mark (someone writes)**: a new optional field on `live::Info.people[]` (`writing: bool`) sent with
  `LiveState`, or a `live::Event::Notice{kind:"writing"}` that is never kept; both ride live-v1 links, fields only.
- **Point**: `GuestSend` with a new input kind `point` (file, line, note) in `joined::GuestInput`, answered by
  `GuestReceipt`; host side a foryou `Thing`. Needs a feature string since the signed input's kind is checked.
- **Wheel request**: the same `GuestSend` path, kind `drive`; host answers with existing `pass` (window) or
  `ignore`.

## 6. Lanes (files do not overlap)

1. **True words and mail** (steps 1, 2): `daemon/mail.rs`, `daemon/sessions.rs`, `hook.rs`, `statusline.rs`,
   `daemon/statusline.rs`, `daemon/history.rs` (titles), `daemon/web/write.rs`, `src/web/write.js`.
2. **Knock and the wire** (step 3, frame fields for 7, 8): `net.rs`, `proto.rs`, `joined.rs` (GuestInput kinds),
   `daemon/grants.rs`, `daemon/foryou.rs`, `daemon/web/foryou.rs`, `main.rs` (knock, look), `src/web/told.js`,
   `src/web/team.js`.
3. **Claude Code mod** (steps 4, 6 terminal): new `integrations/claude-code/`, `setup.rs` (also refreshInterval 2),
   `doctor.rs`, new `daemon/band.rs` (the mod's socket requests), `daemon/joined.rs` is lane 2's: band calls its
   functions only.
4. **Live engine and wheel** (steps 5, 7): `daemon/live_claude.rs`, `daemon/live_codex.rs`, `live.rs`,
   `daemon/live.rs`, `daemon/drive.rs`, `daemon/confirm.rs` (window once per person per session).
5. **The page room** (steps 8, 10, 11 on the page): `src/web/page.js`, `follow.js`, `draw.js`, `page.css`,
   `daemon/web.rs` (event stream), `daemon/web/follow.rs`, `daemon/web/drafts.rs` (to memory), `docs/page.md`,
   `docs/page-coverage.md`, `page_coverage.rs`, `daemon/web/words.rs`.
6. **Approvals, record, ask_person** (steps 9, 10 record, 12): `daemon/approvals.rs`, `approver.rs`, `gate.rs`,
   `record.rs`, `daemon/web/record.rs`, `daemon/ask.rs`, `mcp.rs`.

Each lane adds its own e2e script under `tests/e2e/`. Lock-order log: none found after my runs [ran: find].
