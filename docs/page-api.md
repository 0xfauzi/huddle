# What the page asks Huddle

Every call the page makes to Huddle on this computer goes through `src/web/api.js`, one function per action. This file
lists each one: the route, what is sent, what comes back. Routes marked **exists** are served by the daemon
(`src/daemon/web.rs` and, for a team's life on this computer, `src/daemon/web/lifecycle.rs`, as of the phase 9 daemon
work in "The page before a team, and an open page across a restart") and the page uses their exact shape. Routes marked **proposed** are what the page needs for its new screens;
`tests/web/stub.js` answers them so the page can be driven end to end, and the daemon should serve them as written
here (or this file and `api.js` change together).

## Rules every route keeps

- Same origin only, `X-Huddle-Token` on every request but `/claim` and `/resume`, an exact `Origin` and
  `Content-Type: application/json` on every `POST` (see `web.rs`). A failed check is an empty 403; the page then says
  it lost Huddle (`onLost`).
- An answer is JSON. `{error}` is a refusal in plain words, shown as it is. With it may come
  `refusal: {kind, ...}` (a join refused, told apart by `invite::refusal`), `live: [names]` (the restart this asks for
  would end these live sessions; sending the same request with `end_live: true` goes ahead) or `why` (a proposed
  route's machine-readable reason).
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
| `state()` | `GET /api/team` **exists**, then `GET /api/people` and `GET /api/computer` when in a team | | `{me, machine, suggest (default_name), team: {name, people, computers, others, since} or null, people: [names], mine: [machine names], os, service, app}` |
| `createTeam(team, person, end_live)` | `POST /api/team/start` **exists** | `{name, person, end_live}` | `{team, person, machine, restart}` |
| `readLink(text)` | `POST /api/team/read` **exists** | `{link}` | a link: `{kind: "link", team, computers, own_relay, here}`; four words: `{kind: "words", here}`; `here` is this computer's team or null |
| `joinTeam(text, person, leave, end_live)` | `POST /api/team/join` **exists** | `{link, person, leave, end_live}` | `{team, person, machine, left, restart}`, or `{error, refusal: {kind}}` with kind `bad`, `old`, `used`, `taken`, `theirs` (+`person`), `other`, `offline`, `unanswered`, `name`, `failed` |
| `leaveTeam(force, end_live)` | `POST /api/team/leave` **exists** | `{force, end_live}` | `{said, restart}`; refused when no teammate is online to hear it, until `force` |
| `link(renew)` | `POST /api/team/link` **exists** | `{new}` | `{team, link, line}` |
| `invite(me, hours)` | `POST /api/team/words` **exists** | `{me, hours}` | for someone new `{kind, words, link, hours}`; for another computer of mine `{confirm}`, then the words show in the tree as `pending_me` |
| `people()` | `GET /api/people` **proposed** | | `{name, since, pending_me: {words, hours} or null, people: [{name, me, joined, by, removed, machines: [{name, joined, by, online, since, via, here, compared}]}]}` |
| `removeFromTeam(person, machine)` | `POST /api/people` **proposed** | `{act: "remove", person, machine}` (machine null: the person) | `{said}` |
| `keys(person)` | `GET /api/keys?person=` **proposed** | | `{words: [12], mine: [{machine, key}], theirs: [{machine, key, compared}]}` |
| `compare(person)` | `POST /api/keys` **proposed** | `{act: "compare", person}` | `{confirm}`; the window shows the words and computers again. `{error, why: "no-window"}` when no window can open |
| `forget(person)` | `POST /api/keys` **proposed** | `{act: "forget", person}` | `{said}` |

`compared` is per computer: a computer that joined after the words were compared is not compared, and the ring in the
tree never holds it.

## Rights

| Function | Route | Sends | Gets |
|---|---|---|---|
| `rights(person)` | `GET /api/rights?person=` **proposed** | | `{gave: [grant], got: [grant], max_hours, projects: [shared], sessions: [{id, label, project}], inbound, inbound_default, waiting: [{text}]}`; grant is `{grant, right, project, session, until, pending}` |
| `grant(to, right, project, minutes, session)` | `POST /api/grant` **exists** (`session` **proposed**) | `{to, right, project, minutes, session?}`, right `watch-full`, `drive` or `approve` | `{confirm}`; refused for someone whose words were not compared |
| `revoke(grant)` | `POST /api/view-act` **exists** | `{action: {act: "revoke", grant}}` | `{said}` |
| `drop(grant)` | `POST /api/rights` **proposed** | `{act: "drop", grant}` (one given to me) | `{said}` |
| `revokeAll(person)` | `POST /api/rights` **proposed** | `{act: "revoke-all", person}` | `{said}` |
| `inbound(person, policy)` | `POST /api/settings` **proposed** | `{key: "inbound.people" or "inbound.default", person, value: accept, hold or refuse}` | `{said}`, or `{confirm}` for `accept` |

## This computer

| Function | Route | Sends | Gets |
|---|---|---|---|
| `computer()` | `GET /api/computer` **proposed** | | `{machine, os, app, key, team, service, version, agents: [{id, name, state: connected, unfinished, found or missing, note, files: [{path, what}], days: [14 counts], connected_at}], days_from, settings, folders_seen, history_bytes}` |
| `connectAgents(agents, service)` | `POST /api/computer` **proposed** | `{act: "connect", agents: [ids], service}` | `{confirm}`; the window lists the same files |
| `uninstall()` | `POST /api/computer` **proposed** | `{act: "remove"}` | `{said}` |
| `historyClear()` | `POST /api/computer` **proposed** | `{act: "history-clear"}` | `{said}` |
| `setting(key, value)` | `POST /api/settings` **proposed** | `{key, value, person: null}` | `{said}`, `{confirm}` when it gives more away, `{restart}` for `relay` and `port` |
| `folderOff(path)`, `folderOn(path)` | `POST /api/settings` **proposed** | `{key: "folders.off" or "folders.on", value: path}` | `{said}`; on goes through the window |
| `doctor()` | `GET /api/doctor` **proposed** | | `{at, running, done, total, step, checks: [{id, title, detail, state: ok, problem or unknown, fix, fix_label}]}` |
| `checkAgain()`, `fix(id)`, `reach(person)`, `relayTest()`, `report()` | `POST /api/doctor` **proposed** | `{act: "run"}`, `{act: "fix", id}`, `{act: "peer", person}`, `{act: "relay"}`, `{act: "report"}` | `{said}`; fix: `{confirm}` when putting it back gives rights |
| `approvals(range)` | `GET /api/approvals?range=` **proposed** | | `{count, since, days: [{day, entries: [{at, person, where, cmd, answer, refused}]}]}` |
| `approvalsExport(redact)`, `approvalsCheck(text)` | `POST /api/approvals` **proposed** | `{act: "export", redact}`, `{act: "check", text}` | `{said}`; check: `{ok, checks: [{ok, title, detail}]}`. The file is read on this computer and its text sent here; nothing leaves it |
| `licence()` | `GET /api/licence` **proposed** | | `{text}`: the fonts' licence (`src/web/OFL.txt`) |

`settings` holds `inbound`, `inbound_people`, `share_paths`, `share_unmanaged`, `activity_capture`, `lan`,
`folders_off`, `grants_max_hours`, `activity_keep_days`, `max_events`, `overlap_minutes`, `history_keep_days`, `relay`,
`port`, `debug_log` and `tray` (null off a Mac), as `huddle config` names them.

## Projects and the day

| Function | Route | Sends | Gets |
|---|---|---|---|
| `view(since, session)` | `GET /api/view` **exists** | | `{team, view, live, ready}` |
| `diff(...)`, `confirm(ticket)`, `act(...)`, `viewAct(action)`, `goLive(...)`, `bind(...)`, `joinSession(host, session)` | **exist**, unchanged | | |
| `projects()` | `GET /api/projects` **proposed** | | `{projects: [{name, owner, mine, admins, people, repos, waiting: [{machine, person}], gate: {tools, approvers, wait_s} or null}], gate_here, repos_seen}` |
| `projectCreate(name, repos)` | `POST /api/project` **proposed** | `{act: "create", name, repos}` | `{said}` |
| `projectAdd`, `projectLet`, `projectAdmin(on)`, `projectRepo(on)` | `POST /api/project` **proposed** | `{act: "add", name, person}`, `{act: "let", name, machine}`, `{act: "admin", name, person, on}`, `{act: "repo", name, repo, on}` | `{confirm}` when it gives (add, let in, on); `{said}` when it takes away |
| `projectRemove`, `projectEnd` | `POST /api/project` **proposed** | `{act: "remove", name, person}`, `{act: "archive", name}` | `{said}` |
| `gateSet(project, tools, approvers, wait_s)` | `POST /api/gate` **proposed** | `{act: "set", ...}`; tools `off`, `push`, `commands`, `changes` or `all` | stricter: `{said}` at once; looser: `{confirm}` |
| `gateHere(on)` | `POST /api/gate` **proposed** | `{act: "on"}` or `{act: "off"}` | on: `{said}`; off: `{confirm}` |
| `folders(project)` | `GET /api/folders?project=` **proposed** | | `{folders: [{path, repo, sessions, last, days: [14 counts]}]}`: where this person's sessions of the project ran here |
| `folderCheck(path)` | `POST /api/folders` **proposed** | `{act: "check", path}` | `{ok, repo, in_project, why}` |
| `startNew(agent, folder, project)` | `POST /api/start-new` **proposed** | `{agent, folder, project}` | `{confirm}`; the session starts live, in its own terminal |
| `week(project)` | `GET /api/week?project=` **proposed** | | `{days: [{day, sessions: [{person, from, to}], count, files, top}]}` from what this computer keeps |
| `refuse(id, note)` | `POST /api/view-act` **proposed act** | `{action: {act: "refuse", id, note}}` | `{said}` |
| `askApprover(id, person)` | `POST /api/view-act` **proposed act** | `{action: {act: "ask", id, person}}` | `{said}` |

A request that waits for an approver is a new `waiting` kind in the view (**proposed**): `{kind: "gate", id, session,
from, text, at, approvers: [{name, online, since}], deadline}`.
