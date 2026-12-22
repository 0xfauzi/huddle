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
  - `POST /api/relay/test` takes `{url}` and answers `{ok, answered, serves, said, url, key}`: `answered` false only when
    nothing answered at that address; `serves` true or false for Huddle's own relay (whether it lets the team in), null
    for another relay. `key` is the team's key, this computer's before a team exists. It changes nothing, so no window.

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
- No `said`, `message` or `error` sent to the page names a command or sends a person to a terminal: the daemon's
  sentences that do (shared with the command line) are said in the page's words on their way out
  (`src/daemon/web/words.rs`, through `reply_json`), as are the health checks, the agents' problems and a record's
  check. A test there reads the daemon's sources and fails on a new sentence that names a command and that nobody
  decided for the page. Installing Huddle and running a relay server are the only things the page may send a person
  to a terminal for.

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
| `state()` | `GET /api/team`, then `GET /api/people` in a team, and `GET /api/agents` | | `{me, machine, suggest, team: {name, people, computers, others, relay, since} or null, people: [names], mine: [machine names], os, app, version, relay, relays (`relay_choices` **relay**, else null), relayAddress (`relay_address` **relay**), relayAddresses (`relay_addresses`: `[{address, kind: network, vpn, public or name, interface}]`, this computer's own, read from its interfaces, before a team too), window: {ok, why}, service}` |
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
| `relayTest(url)` | `POST /api/relay/test` **relay** | `{url}` | `{ok, answered, serves, said, url, key}`: it changes nothing, so no window |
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

## What a day or a week came to

`sum(scope, from, to)`: `GET /api/sum?from=&to=` with one of `project=NAME`, `person=NAME` or `all=1` (`scope` is a
project's name, `{person}` or `{all: 1}`). Who: anyone in the team, for the projects they are in (and, for a person,
the projects both share); everything comes from what this computer keeps, so it answers while every other computer
is off. When: any period of up to 32 days, `from` before `to`, in ms; the page's own days (its clock, its time zone).
Until when it is true: as of `now`; what a computer that is off did after `heard_until` reaches this one when it is
back, so a period that holds it can grow when asked again.

```
{scope: {kind: "project"|"person"|"all", project, person},
 from, to, now, step (ms of a beat), quiet (ms between two stretches),
 kept_from,           // nothing before this is kept here (keep_days ago): a period before it is unknown, not empty
 keep_days, overlap_minutes,
 cut: null,           // the period is read whole: nothing is left out at a number of events
 known: {max_events, capture_here, messages_kept, record_here},
 people: [{person, me, computers: [{machine, here, online, last_seen, heard_until, known_from, log_full}]}],
 projects: {NAME: BLOCK},
 ...BLOCK, project    // with project=: that project's block is also at the top
}
BLOCK = {repos,
 sessions: [{id, person, machine, here, label, agent, repo,
   text,              // what it was first asked: only for sessions this computer's history keeps (kept_here), else null
   kept_here, first, last, started, ended,
   next,              // its first event after `to` (looked for up to a week after), else null
   busy_ms, stretches: [[from, to]], prompts, tools, by_class: {class: n}, commands: {word: n},
   edited: [[file, n]], changes: [[at, person, file]], beats: [[at, n]],
   with: [{person, from, to, drove}]}],   // who was in a live session with its host, from this computer's marks
 files: [{file, repo, by: {person: n}, total, at: [[at, person]]}], files_changed,
 overlaps: [{file, repo, at, a: {person, label, machine, at}, b: {person, label, machine, at}}],
 asked: [record rows of the project's repositories in the period: {id, at, person, where, repo, tool, summary,
         asked_here, answer: "allowed"|"refused"|"timeout"|..., by, note}],
 messages: [{id, at, dir, from: {person, label, session, address}, to: {...}, reply_to, stage, held, body, cut,
             answer: {id, at, person, body} | null}]}
```

What this computer cannot know is said, not drawn as nothing: before `kept_from` nothing is kept; after a computer's
`heard_until` its sessions may not be here yet; a computer whose log filled (`log_full`) is known only from its
`known_from`; `text` and `with` are only known for sessions this computer's history keeps; `messages` are only those
to or from this person's sessions (kept while `messages_kept`); `asked` only what this computer's own record holds.

Refusals (`{error}`): "A summary covers a day, a week or up to 32 days, from its start to its end.", "This computer
is in no team yet.", "There is no project called NAME in your team.", "You are not in NAME: only its people see what
it came to.", "There is nobody called NAME in your team.", "You and NAME share no project, so this computer holds
nothing of what NAME did." A missing or doubled scope, or a `from` or `to` that is not a number, is an empty 400.
