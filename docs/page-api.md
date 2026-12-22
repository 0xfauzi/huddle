# What the page asks Huddle

Every call the page makes to Huddle on this computer goes through `src/web/api.js`, one function per action. This file
lists each one: the route, what is sent, what comes back. Every route is one the daemon serves (`src/daemon/web.rs`
and `src/daemon/web/*.rs`, phase 9 at 50d1b22), with the exact shape it has there, except those marked:

- **data**: added on claude/phase-9-data (`docs/page.md` there, "What the screens read"): `GET /api/team/days`,
  `overlaps` in the view, `ran` in `/api/folders`, `window`, `version`, `app` and `os` in `/api/team`, `compared` and
  `compared_at` in `/api/people`, `GET /api/record/rows`, `GET /api/licence`.
- **relay**: not served yet. The relay choice (`relay` in `POST /api/team/start` and `POST /api/relay`, `team.relay`
  in `GET /api/team`, `POST /api/relay/test`) follows claude/phase-9-relay, which has no page route yet. Until a
  daemon accepts the field, it refuses the request (its bodies deny unknown fields) and the page shows that refusal
  as it is: it never drops the choice and starts a team some other way.

Where a **data** route is missing (an older daemon answers 404), the page says what it cannot show and draws nothing
in its place (`maybe()` in `api.js`). `tests/web/stub.js` answers every route here with these shapes, so the page can
be driven end to end.

## Rules every route keeps

- Same origin only, `X-Huddle-Token` on every request but `/claim` and `/resume`, an exact `Origin` and
  `Content-Type: application/json` on every `POST` (see `web.rs`). A failed check is an empty 403; the page then says
  it lost Huddle (`onLost`).
- An answer is JSON. `{error}` is a refusal in plain words, shown as it is. With it may come
  `refusal: {kind, ...}` (a join refused, told apart by `invite::refusal`), `live: [names]` (the restart this asks for
  would end these live sessions; sending the same request with `end_live: true` goes ahead).
- Any other answer may hold `said` (one sentence for the person), `confirm: {code, ticket}` (Huddle opened its window;
  the page shows the code and asks `/api/confirm` until the window is answered), or `restart: {code, answer}` (Huddle
  starts again; see Restart).
- Anything that gives someone rights over this computer, or lets in a computer as this person, or makes a rule looser,
  goes through Huddle's window. Anything that takes rights away, or makes a rule stricter, happens at once.
- Nothing the page sends is read as HTML anywhere, and nothing it gets back is: names, paths, commands and text go into
  the page as text.

## Restart

Starting, joining or leaving a team, a new relay and a folder change restart Huddle (**exists**). The reply carries
`restart: {code, answer}`; other open pages get `{k: "restart", code, answer}` on their event stream. The page shows
that Huddle is starting again, then asks `alive()` every second and sends the code once Huddle answers:

| Function | Route | Sends | Gets |
|---|---|---|---|
| `resume(bye)` | `POST /resume` **exists** | `{code}` (no token) | `{token, answer, me, machine}`: taken only if `answer` is the one the restart gave |
| `alive()` | `GET /api/team` **exists** | | `true` if it answers, `'refused'` on 403, `false` with no answer |
| `events()` | `GET /events` **exists** | | ndjson: `hello`, `live`, `gone`, `view`, `ping`, `restart` |

After 60 s with no answer the page says Huddle did not come back and what is true about starting it again on this
computer (from `os`, `service` and `app`, below).

## This computer and the team

| Function | Route | Sends | Gets |
|---|---|---|---|
| `state()` | `GET /api/team`, then `GET /api/people` in a team, and `GET /api/agents` | | `{me, machine, suggest, team: {name, people, computers, others, relay, since} or null, people: [names], mine: [machine names], os, app, version, relay, window: {ok, why}, service}` |
| `createTeam(team, person, end_live, relay)` | `POST /api/team/start` (+ `relay` **relay**) | `{name, person, end_live, relay}`; relay `{kind: "here", address}`, `{kind: "own", url}` or `{kind: "none"}` | `{team, person, machine, restart}` |
| `readLink(text)` | `POST /api/team/read` | `{link}` | a link: `{kind: "link", team, computers, own_relay, here}`; four words: `{kind: "words", here}` |
| `joinTeam(text, person, leave, end_live)` | `POST /api/team/join` | `{link, person, leave, end_live}` | `{team, person, machine, left, restart}`, or `{error, refusal: {kind}}` |
| `leaveTeam(force, end_live)` | `POST /api/team/leave` | `{force, end_live}` | `{said, restart}` |
| `link(renew)` | `POST /api/team/link` | `{new}` | `{team, link, line}` |
| `invite(me, hours)` | `POST /api/team/words` | `{me, hours}` | someone new: `{kind, words, link, hours}`; another computer of mine: `{confirm}` |
| `people()` | `GET /api/people` | | `{name, since, people: [{name, me, joined, let_in_by, removed_at, computers: [{name, joined, let_in_by: {person, machine}, online, last_seen, removed_at, link, keys, here, compared, compared_at}]}]}`; `compared` and `compared_at` **data** |
| `removeFromTeam(person, machine)` | `POST /api/people/remove` | `{who}`: `person` or `person/machine` | `{said}` |
| `keys(person)` | `GET /api/people/words?person=` | | `{person, words: [12], digest, status, legacy, mine: [{machine, key}], theirs: [{machine, key}]}` |
| `compare(person, digest)` | `POST /api/people/compare` | `{person, digest}` | `{confirm}`: the window shows the same words |
| `forget(person)` | `POST /api/people/forget` | `{person}` | `{said}` |
| `days()` | `GET /api/team/days` **data** | | `{now, from, keep_days, cut, sessions: [{id, person, machine, agent, label, start, end, last_at, project, together: [[from, to]], with?}]}` |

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
| `folders()` | `GET /api/folders` | | `{off, sessions_ran_in, odd, ran: [{folder, repo, sessions: [start ms]}] **data**, since **data**}` |
| `doctor(peer)` | `GET /api/health(?peer=)` | | `{sections: [{title, checks: [{what, detail, todo, state}]}], repairs}`; the page numbers the checks and draws them as branches with marks (ok, problem, unknown, info) |
| `fix(id)` | `POST /api/health/repair` | `{repairs: [id]}` | `{said}` or `{confirm}` |
| `relay(relay, end_live)` | `POST /api/relay` (+ `relay` **relay**) | `{url, relay, end_live}` | `{confirm}`, then a restart |
| `relayTest(url)` | `POST /api/relay/test` **relay** | `{url}` | `{ok, ms, said}`: it changes nothing, so no window |
| `approvals(days)` | `GET /api/record/rows?days=` **data** | | `{count, since, from, cut, rows: [{id, at, person, where, repo, tool, summary, asked_here, answer, by, note}]}` |
| `approvalsExport(redact)` | `GET /api/record(?redact=1)` | | the bundle `huddle approvals export` writes; the page saves it as a file |
| `approvalsCheck(copy)` | `POST /api/record/check` | `{copy, strict}` | `{report: {ok, rows, checked_since, failures, warnings, counts, team, allows, guest_turns}, held_to_this_team, person, machine}` |
| `licence()` | `GET /api/licence` **data** | | `{text}` |

`window: {ok: false, why}` in `GET /api/team` means Huddle cannot open its window here (a server, a developer
workspace). The page then says so once, at the top of the screen, and marks every action that is confirmed only in
that window "Needs Huddle's window", disabled, before the person starts it (`D.winNote()` and `D.win()` in
`draw.js`). A confirm that still comes back with a code reads `unavailable` from `/api/confirm`, and the page shows
the daemon's message.

## Projects and the day

| Function | Route | Sends | Gets |
|---|---|---|---|
| `view(since, session)` | `GET /api/view` | | `{team, view, live, ready}`; each session also has `overlaps: [{file, session, person, at}]` **data** |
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
