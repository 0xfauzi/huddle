# What the page asks Huddle

Every call the page makes to Huddle on this computer goes through `src/web/api.js`, one function per action. This file
lists each one: the route, what is sent, what comes back. Every route **exists**: the daemon on this branch serves it
(`src/daemon/web.rs` and `src/daemon/web/*.rs`: phase 9 with claude/phase-9-data merged), with the exact shape it has
there, and `tests/e2e/page_story.py` drives the page against real daemons through most of them. The only exception:

- **relay**: waiting for claude/phase-9-relay. That branch (at 95560b3) serves the relay choice; this one does not
  yet. Its shapes, which `api.js` already sends and reads:
  - `GET /api/team` adds `relay_choices: ["here", "own", "none"]`, `relay_address` (an address of this computer
    teammates may reach it at, or null), and `team.relay`: `{kind: "here", address, port, url}`,
    `{kind: "own", url}` or `{kind: "none"}`.
  - `POST /api/team/start` takes `relay`: `{kind: "here", address}`, `{kind: "own", url}` or `{kind: "none"}`
    (without it that daemon refuses, saying what to choose from).
  - `POST /api/relay` takes `{relay, url, end_live}` with `relay` as above, and answers `{confirm}`; once confirmed
    Huddle restarts.
  - `POST /api/relay/test` takes `{url}` and answers `{ok, said, url, key}`. It changes nothing, so no window.

  Until then the page asks no relay question: it shows the relay step and the Network block on This computer only
  when `GET /api/team` lists `relay_choices`, and starts a team without a `relay` field (this daemon refuses unknown
  fields). There is no public relay to fall back to in either case: the choices are one of the team's computers, a
  server of its own, or none yet.

Where a route is missing (an older daemon answers 404), the page says what it cannot show and draws nothing in its
place (`maybe()` in `api.js`). `tests/web/stub.js` answers every route here with these shapes, the relay ones too, so
the page can be driven end to end without a daemon.

## Rules every route keeps

- Same origin only, `X-Huddle-Token` on every request but `/claim` and `/resume`, an exact `Origin` and
  `Content-Type: application/json` on every `POST` (see `web.rs`). A failed check is an empty 403; the page then says
  it lost Huddle (`onLost`).
- An answer is JSON. `{error}` is a refusal in plain words, shown as it is. With it may come
  `refusal: {kind, ...}` (a join refused, told apart by `invite::refusal`), `live: [names]` (the restart this asks for
  would end these live sessions; sending the same request with `end_live: true` goes ahead).
- Any other answer may hold `said` (one sentence for the person), `confirm: {code, ticket}` (Huddle opened its window;
  the page shows the code and asks `/api/confirm` until the window is answered), or `restart: {code, id, answer}` (Huddle
  starts again; see Restart).
- Anything that gives someone rights over this computer, or lets in a computer as this person, or makes a rule looser,
  goes through Huddle's window. Anything that takes rights away, or makes a rule stricter, happens at once.
- Nothing the page sends is read as HTML anywhere, and nothing it gets back is: names, paths, commands and text go into
  the page as text.

## Restart

Starting, joining or leaving a team, a new relay and a folder change restart Huddle. The reply carries
`restart: {code, id, answer}`; other open pages get `{k: "restart", code, id, answer}` on their event stream. The page shows
that Huddle is starting again, then asks `alive()` every second and sends the code once Huddle answers:

| Function | Route | Sends | Gets |
|---|---|---|---|
| `resume(bye)` | `POST /resume` | first `{id}` (no token), which answers `{answer}`: the page goes on only if it is the `answer` the restart gave; then `{code}` | `{token, answer, me, machine}` |
| `alive()` | `GET /api/team` | | `true` if it answers, `'refused'` on 403, `false` with no answer |
| `events()` | `GET /events` | | ndjson: `hello`, `live`, `gone`, `view`, `ping`, `restart` |

After 60 s with no answer the page says Huddle did not come back and what is true about starting it again on this
computer (from `os`, `service` and `app`, below).

## This computer and the team

| Function | Route | Sends | Gets |
|---|---|---|---|
| `state()` | `GET /api/team`, then `GET /api/people` in a team, and `GET /api/agents` | | `{me, machine, suggest, team: {name, people, computers, others, relay, since} or null, people: [names], mine: [machine names], os, app, version, relay, relays (`relay_choices` **relay**, else null), relayAddress (`relay_address` **relay**), window: {ok, why}, service}` |
| `createTeam(team, person, end_live, relay)` | `POST /api/team/start` (+ `relay` **relay**) | `{name, person, end_live}`, and `relay` only when the daemon lists `relay_choices`: relay `{kind: "here", address}`, `{kind: "own", url}` or `{kind: "none"}` | `{team, person, machine, restart}` |
| `readLink(text)` | `POST /api/team/read` | `{link}` | a link: `{kind: "link", team, computers, own_relay, here}`; four words: `{kind: "words", here}` |
| `joinTeam(text, person, leave, end_live)` | `POST /api/team/join` | `{link, person, leave, end_live}` | `{team, person, machine, left, restart}`, or `{error, refusal: {kind}}` |
| `leaveTeam(force, end_live)` | `POST /api/team/leave` | `{force, end_live}` | `{said, restart}` |
| `link(renew)` | `POST /api/team/link` | `{new}` | `{team, link, line}` |
| `invite(me, hours)` | `POST /api/team/words` | `{me, hours}` | someone new: `{kind, words, link, hours}`; another computer of mine: `{confirm}` |
| `people()` | `GET /api/people` | | `{name, since, people: [{name, me, joined, let_in_by, removed_at, computers: [{name, joined, let_in_by: {person, machine}, online, last_seen, removed_at, link, keys, here, compared, compared_at}]}]}` |
| `removeFromTeam(person, machine)` | `POST /api/people/remove` | `{who}`: `person` or `person/machine` | `{said}` |
| `keys(person)` | `GET /api/people/words?person=` | | `{person, words: [12], digest, status, legacy, mine: [{machine, key}], theirs: [{machine, key}]}` |
| `compare(person, digest)` | `POST /api/people/compare` | `{person, digest}` | `{confirm}`: the window shows the same words |
| `forget(person)` | `POST /api/people/forget` | `{person}` | `{said}` |
| `days()` | `GET /api/team/days` | | `{now, from, keep_days, cut, sessions: [{id, person, machine, agent, label, start, end, last_at, project, together: [[from, to]], with?}]}` |

The Team drawing reads `days()` for each person's 13 days before today (a bead per session, cut into days on the
browser's clock, a session across midnight in both days) and the stretches you were in one session together (a line
of your colour under the bead). Today comes from `view()`. Without `days()` the history is left out and the key says
so.

## Rights

| Function | Route | Sends | Gets |
|---|---|---|---|
| `rights(person)` | `GET /api/rights`, `/api/settings`, `/api/projects`, `/api/view` | | `{gave, got, max_hours, projects, sessions, inbound, inbound_default}` |
| `grant(to, right, project, minutes, session)` | `POST /api/rights/give` | `{to, right, project or session, minutes}` | `{confirm}` |
| `revoke(grant)`, `drop(grant)` | `POST /api/rights/take` | `{grant}` | `{said}` |
| `revokeAll(person)` | `POST /api/rights/take` | `{to}` | `{said}` |
| `inbound(person, policy)` | `POST /api/settings` | `{changes: {"inbound.people.NAME" or "inbound.default": accept, hold or refuse}}` | `{said}`, or `{confirm}` for accept |

## This computer

| Function | Route | Sends | Gets |
|---|---|---|---|
| `computer()` | `GET /api/agents`, `/api/settings`, `/api/folders`, `/api/history`, `/api/team`, `/api/people` | | `{machine, team, key, version, service, agents, days_from, settings, folders_seen, folders_ran, history, history_bytes}` |
| `connectAgents(ids, service)`, `disconnectAgents(ids)`, `serviceOff()` | `POST /api/agents` | `{connect}`, `{disconnect}`, `{service}` | `{confirm}` to connect; `{said}` to take out |
| `uninstall()` | `POST /api/agents/take-off` | `{}` | `{said, stopping, next}` |
| `historyClear()` | `POST /api/history/clear` | `{}` | `{said, history}` |
| `setting(key, value, end_live)` | `POST /api/settings` | `{changes: {key: value}, end_live}` | `{said}`, `{confirm}` when it gives more away, `{restart}` |
| `folderOff(path)`, `folderOn(path)` | `POST /api/folders` | `{folder, off}` | `{said, restart}`; on: `{confirm}` |
| `folders()` | `GET /api/folders` | | `{off, sessions_ran_in, odd, ran: [{folder, repo, sessions: [start ms]}], since}` |
| `doctor(peer)` | `GET /api/health(?peer=)` | | `{sections: [{title, checks: [{what, detail, todo, state}]}], repairs}`; the page numbers the checks and draws them as branches with marks (ok, problem, unknown, info) |
| `fix(id)` | `POST /api/health/repair` | `{repairs: [id]}` | `{said}` or `{confirm}` |
| `relay(relay, end_live)` | `POST /api/relay` (+ `relay` **relay**) | `{url, relay, end_live}` | `{confirm}`, then a restart |
| `relayTest(url)` | `POST /api/relay/test` **relay** | `{url}` | `{ok, said, url, key}`: it changes nothing, so no window |
| `approvals(days)` | `GET /api/record/rows?days=` | | `{count, since, from, cut, rows: [{id, at, person, where, repo, tool, summary, asked_here, answer, by, note}]}` |
| `approvalsExport(redact)` | `GET /api/record(?redact=1)` | | the bundle `huddle approvals export` writes; the page saves it as a file |
| `approvalsCheck(copy)` | `POST /api/record/check` | `{copy, strict}` | `{report: {ok, rows, checked_since, failures, warnings, counts, team, allows, guest_turns}, held_to_this_team, person, machine}` |
| `licence()` | `GET /api/licence` | | `{text}` |

`window: {ok: false, why}` in `GET /api/team` means Huddle cannot open its window here (a server, a developer
workspace). The page then says so once, at the top of the screen, and marks every action that is confirmed only in
that window "Needs Huddle's window", disabled, before the person starts it (`D.winNote()` and `D.win()` in
`draw.js`). A confirm that still comes back with a code reads `unavailable` from `/api/confirm`, and the page shows
the daemon's message.

## Projects and the day

| Function | Route | Sends | Gets |
|---|---|---|---|
| `view(since, session)` | `GET /api/view` | | `{team, view, live, ready}`; each session also has `overlaps: [{file, session, person, at}]` |
| `diff`, `confirm`, `act`, `viewAct`, `goLive`, `bind`, `joinSession` | `GET /api/diff`, `GET /api/confirm`, `POST /api/act`, `POST /api/view-act`, `POST /api/start`, `POST /api/bind`, `POST /api/join` | | unchanged |
| `projects()` | `GET /api/projects`, `GET /api/gate` | | `{projects: [{id, name, owner, mine, admins, people, machines, repos, keys, waiting, gate: {rules, approvers, wait_s}}], gate_here, repos_seen}` |
| `projectCreate(name, repos, people)` | `POST /api/projects/create` | `{name, repos, people}` | `{said, project}` |
| `projectAdd`, `projectLet`, `projectRemove`, `projectAdmin`, `projectRepo`, `projectEnd` | `POST /api/projects/change` | `{project, add | remove | add_admins | remove_admins | add_repos | remove_repos | archive}` | `{confirm}` when it gives; `{said}` when it takes away |
| `gateSet(project, rules, approvers, wait_secs)` | `POST /api/gate/set` | rules from `src/gate.rs`: `["all"]`, `["writes"]`, `["class:shell"]`, `["command:git push"]` | at once when it asks no less (the old rules kept, no new approver); else `{confirm}` |
| `gateClear(project)` | `POST /api/gate/clear` | `{project}` | `{confirm}` |
| `gateHere(on)` | `POST /api/gate/on`, `/api/gate/off` | `{}` | on: `{said}`; off: `{confirm}` |
| `startNew(folder)` | `POST /api/sessions/new` | `{folder}` | `{confirm}`: the session starts live |
| `refuse(id, note)` | `POST /api/approvals/refuse` | `{request, note}` | `{said}` |

The new-session folder list is `folders().ran`, kept to folders whose repository the project lists, with each one's
last 14 days. A typed folder is not checked by a route: Huddle checks it when the session starts there. The week is
drawn from `days()`.

## Sessions that are not live

A session that runs in its own terminal (any agent) is not live: Huddle does not run it, it only hears its hooks. What
`huddle host`, `turn`, `ignore`, `pass`, `take`, `resume`, `live status` and `watch` do in a terminal, the page does
with these routes (`src/daemon/web/follow.rs`). They belong beside the session they are about: the strand of a
session hosted here, the strand of a teammate's session followed or joined, the halt and the process left over on the
session they hold up. `tests/e2e/page_sessions.py` sends each of them from an opened page, on two people's computers,
with Codex's stand-in and the real Claude Code.

| Function | Route | Sends | Gets |
|---|---|---|---|
| `hosting(after, wait)` | `GET /api/hosting?after=&wait=` | | the whole state below; waits up to `wait` s (at most 20) for a row after `after` |
| `host(session)` | `POST /api/host` | `{session}` (activity id) | `{confirm}`; once confirmed it is hosted |
| `hostEnd(session)` | `POST /api/host/end` | `{session}` | `{said}`, at once |
| `hostCopy(code)` | `POST /api/host/copy` | `{code}` of a waiting input | `{text, session, label}`: the text to paste into the agent, the input framed as its sender's. The input is gone from `waiting`; its sender's receipt says `released` |
| `hostDrop(code)` | `POST /api/host/drop` | `{code}` | `{said}`; its sender's receipt says `ignored` |
| `hostPass(session, person, minutes)` | `POST /api/host/pass` | `{session, person, minutes}` (1 to 1440) | `{confirm}`; once confirmed `person` drives until `driver.until` |
| `hostTake(session, revoke)` | `POST /api/host/take` | `{session, revoke}` | `{said}`, at once; with `revoke` the drive grant goes too |
| `letToolsRun(session)` | `POST /api/resume` | `{session}` | `{confirm}`; once confirmed the halt is gone |
| `leftoverEnd(session)` | `POST /api/leftover/end` | `{session}` | `{said}` |
| `follow(person, session, cursor, wait)` | `GET /api/follow?person=&session=&events=&content=&wait=` | | see Following |
| `followStop()` | `POST /api/follow/stop` | `{}` | `{said}` |
| `joinSession(host, session)` | `POST /api/join` (web.rs) | `{host, session}` | `{joined: JoinedView}`; the join lasts while this page's connection does |
| `suggest(text, role)` | `POST /api/guest/suggest` | `{text, role: "suggest" or "drive"}` | `{row}`: the guest's own row, `state: "sent"` |
| `guestLeave()` | `POST /api/guest/leave` | `{}` | `{said}` |

Every time is ms since the epoch. A refusal is `{error, why}`; `why` is one of: `no-team`, `not-yours` (not a session
of this person's on this computer), `live` (it is live: the live view has it), `ended` (its agent stopped: nothing to
host), `hosted` (hosted already), `not-hosted`, `not-joined` (the person named has not joined; or, for a guest, this
computer is in no joined session), `driving` (someone drives: take it back first), `no-halt`, `gone` (Huddle knows of
no process of that session), `unchecked` (Huddle cannot check that the process is still its own, so it does not end
it), `own` (one's own session), `no-grant` (no watch-full grant for it now, or not any more), `window-open` (Huddle's
window is up already), `windows` (three windows in 10 minutes: the words say in how many minutes the next may open).
Before an action that opens the window, `window` in `GET /api/hosting` says whether it can: draw the action as not
possible now, with the reason, rather than let it fail.

### `GET /api/hosting`

```
{
  cursor, rows: [JoinRow],          // the joined rows after `after`, only of sessions below (proto.rs JoinRow)
  hosted: [{                        // sessions hosted here that are not live, oldest first
    session, label, repo, agent, agent_name,
    since,                          // when hosting began
    held_by: "page" | "terminal",   // a terminal's `huddle host` holds it, or Huddle for the page
    ends: {page_closed_ms: 30000, pages_open} | null,   // page-held: ends once no Huddle page has been open here that long
    mode: "forward",                // each prompt of a driver waits to be copied in (the page passes in forward mode only)
    driver: null | {person, machine, since, until, grant},   // until: when the drive grant ends
    guests: [{person, machine, role: "navigator" | "driver", since, until}],   // until: when their watch-full grant ends
    waiting: [{code, id, person, role: "suggestion" | "prompt", text, at, expires_at}],   // dropped by itself at expires_at
    may_join: [{person, until, machines}],   // teammates whose watch-full grant covers it now, joined or not
    may_drive: [{person, why}],     // guests who do not drive; why: null, or the words why not now
    halt: null | {why, at},
  }],
  hostable: [{session, label, agent, agent_name, since, ok, why, said, may_join}],   // this person's sessions running here
                                                                                   // not hosted; newest first
  joined: null | {                  // this computer's join of a teammate's session that is not live
    session, label, repo, agent, host, origin, joined, why, you: "navigator" | "driver", driver, mode, epoch, guests,
    watch_grant, drive_grant, replies,
    host_machine, host_online,      // whether a link to the host's computer is up now
    until,                          // when this person's watch-full grant for it ends
  },
  halts: [{key, session, label, agent, why, at, running}],   // at: null for a halt kept from before a restart;
                                                             // running: the session's agent still runs
  leftovers: [{session, label, folder, agent, pid, started_at, checked, why}],
  pages_open,                       // Huddle pages open on this computer now
  window: {open, left, next_in_ms}  // Huddle's window: up now; how many more may open in these 10 minutes; when the next may
}
```

`GET /api/view`'s `waiting` also holds what of this waits for the person, each on its session: `hosted` (a guest's
input; `id` is its code, `from` the guest), `halt` (`id` and `session` the session, `text` why) and `leftover` (`id`
and `session` the session, `text` names the process).

**A guest's inputs.** A guest's `rows` hold each input it sent (`kind: "suggestion"` or `"prompt"`, `code` its id,
`state: "sent"`), then its receipts (`kind: "receipt"`, the same `code`): `queued` (it reached the host's computer and
waits there), `released` (copied in), `ignored` (dropped), `dropped` (it waited too long, hosting ended, or the
grant ended) or `refused`. An input that has no `queued` receipt never reached the host's computer; when the join ends,
it never will.

**Who holds hosting, and what ends it.** Hosting from the page is held by Huddle, not by the page that asked: a reload
or a second tab does not end it. It ends when the person stops it, when the session's agent stops, when no Huddle page
has been open on this computer for half a minute (`ends.page_closed_ms`; seen ending 32 s after the last page closed),
and when Huddle stops or starts again. Hosting held by a terminal's `huddle host` ends when that command ends, and the
page can stop it too. When the host's computer sleeps, Huddle sleeps with it and hosting goes on at wake; guests' links
to it break: for about half a minute a guest's `joined` still says `joined: true` and `host_online: true`, then
`joined: false` with `why` "the link to alice's machine closed: join again", and an input sent meanwhile stays `sent`.
Once the host's computer answers again (`host_online: true`), the guest joins again with `joinSession`.

**Passing.** Only a guest who has joined can be let drive, for a chosen time, through the window, in forward mode: each
of their prompts waits in `waiting` (`role: "prompt"`) to be copied in or dropped. Taking back is at once; it drops
their waiting prompts. For Claude Code, a take-back leaves a halt: the running turn ends after its next tool call, and
each tool call after it ends its turn (Claude Code says so in its own terminal) until the person lets it use tools
again (`letToolsRun`, through the window). The halt outlives hosting and a restart.

**Processes left over.** A live session's Claude Code that was still running when Huddle stopped is listed once Huddle
is back, only while it is still the very process Huddle started: its pid holds the session in Claude Code's registry,
and on Linux it started when Huddle recorded (`checked: true`). Elsewhere it is listed with `checked: false`,
`why: "unchecked"`, and Huddle will not end it.

### Following

`GET /api/follow` answers a teammate's session as it happens, in full, while this person holds a watch-full grant for
it. The first call (no `events`, `content`) gives the last hour's events; each next call sends the `cursor` it got and
waits up to `wait` s (at most 20) for more.

```
{
  person, session, from,            // from: where the events start
  host: {label, repo, machine, online} | null,
  until,                            // when the grant ends
  events: [ActivityRow],            // proto.rs: kind start | prompt | tool | stop | end ..., tool, class, target
  content: [ContentRow],            // proto.rs: the same events in full, from when this page began to follow:
                                    // prompt, command, input, output; reply (a guest of a hosted session only)
  cursor: {events, overlaps, content, notices}
}
```

While a page follows, Huddle asks the session's computer for content; `followStop()` (or the page going) stops that.
Content is never stored: what happened before the page began to follow has events but no content. A guest of a hosted
session follows it the same way, and then also gets the agent's replies. The real Claude Code's command reached the
follower 2 s after the prompt was sent, before the turn ended (`page_sessions.py`, part `claude`).
