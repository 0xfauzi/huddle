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
    for another relay. `key` is the team's key, this computer's before a team exists. A failed test also carries `why`:
    `address` (not an address), `name` (no computer has that name), `nothing` (nothing listens there), `slow` (no
    answer in time), `cert` (a certificate this computer does not trust), `tls` (it answered, not over https),
    `not-relay` (a server answered, and it is not a Huddle relay) or `other`; the page says each in its own words and
    never shows `said` for these. It changes nothing, so no window.

  Until then the page asks no relay question: it shows the relay step and the Network block on This computer only
  when `GET /api/team` lists `relay_choices`, and starts a team without a `relay` field (this daemon refuses unknown
  fields). There is no public relay to fall back to in either case: the choices are one of the team's computers, a
  server of its own, or none yet. On the page "We use a VPN, such as Tailscale" is `{"kind": "none"}` too: over a VPN
  the computers connect directly. The page reads `relay_addresses` (`kind: "vpn"`) to say whether this computer is on one,
  and `POST /api/team/read` says `vpn: true` for a link made without a relay by a computer with an address of
  Tailscale's ranges, so that whoever joins is told before trying.

Where a route is missing (an older daemon answers 404), the page says what it cannot show and draws nothing in its
place (`maybe()` in `api.js`).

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

Leaving a team, going from one team to another, a new relay and a folder change restart Huddle. Starting or joining a team does not,
if this Huddle has been in no team since it started. The reply carries
`restart: {code, id, answer}`; other open pages get `{k: "restart", code, id, answer}` on their event stream. The page shows
that Huddle is starting again, then asks `alive()` every second and sends the code once Huddle answers. Each page holds
that same code from the start (`back: {code, id, answer}` in the boot data and in each `/resume` answer), so a page that
missed the line, or one left open across `huddle stop` and a later start, comes back with it when `alive()` says
`'refused'`; the server keeps its port across runs when it is free:

| Function | Route | Sends | Gets |
|---|---|---|---|
| `resume(bye)` | `POST /resume` | first `{id}` (no token), which answers `{answer}`: the page goes on only if it is the `answer` the restart gave; then `{code}` | `{token, answer, me, machine, back}` |
| `alive()` | `GET /api/team` | | `true` if it answers, `'refused'` on 403, `false` with no answer, `'other'` when an answer is not Huddle's (another program took the port) |
| `events()` | `GET /events` | | ndjson: `hello`, `live`, `gone`, `view`, `ping`, `restart`, `confirm` (one of Huddle's windows was answered or closed: the page asks about its own at once) |

After 60 s with no answer the page says Huddle did not come back and what is true about starting it again on this
computer (from `os`, `service` and `app`, below).

What a person typed in a session's box, and did not send, is kept on their own computer, so a crash or a closed page
does not lose it. The page puts it back in the box when the person comes back to the session, and says so under it:

| Function | Route | Sends | Gets |
|---|---|---|---|
| `drafts()` | `GET /api/drafts` | | `{drafts: [{session, text, at}]}` (at most 40, for 7 days at most, in Huddle's memory only: never written to disk, gone when Huddle stops) |
| `keepDraft(session, text)` | `POST /api/drafts` | `{session, text}`; an empty `text` forgets it (the page sends that once the words are sent) | `{}` |

## Reload and a second tab

A page is opened once, by a `POST /claim` with a one-use code (the launch file, or a workspace's launch page at `/`).
Once it has its token the page turns its history entry into a plain `GET /claim` (`history.replaceState`), so that a
reload asks the browser nothing. When the tab unloads, the page writes its `back.code` (the restart code, which lives
only as long as the page's token: 30 s after its last stream closed) with where it was (place, project, session, the
words not yet sent, the scroll) to the tab's `sessionStorage` (`huddle.again`).

`GET /claim` with no query answers a small page with no token in it. Its script reads `huddle.again`: with a code under
30 s old it takes the code out of the store and posts `again=CODE` to `/claim` (same origin, same CSP form rule). The
server finds the page whose restart code that is, drops its token and gives a new one on the same connection, so the
rights to act that page held (a live session it acts in) go on. The new page reads the rest of `huddle.again` and goes
back to where it was. Without a record (a copied address in another tab, a bookmark, a page closed longer than 30 s,
Huddle started again since) the same small page says in words that the address opens no page by itself, to go back to
the tab where the page is open, or to open Huddle again from the applications or with `huddle page`. F5 and Ctrl+R skip
the page's own "leave this page?" question; the browser's reload button still asks it while something is live or
unsent, since the page cannot tell it from closing the tab.

## This computer and the team

| Function | Route | Sends | Gets |
|---|---|---|---|
| `state()` | `GET /api/team`, then `GET /api/people` in a team, and `GET /api/agents` | | `{me, machine, suggest, team: {name, people, computers, others, relay, since} or null, people: [names], mine: [machine names], os, app, version, relay, relays (`relay_choices` **relay**, else null), relayAddress (`relay_address` **relay**), relayAddresses (`relay_addresses`: `[{address, kind: network, vpn, public or name, interface}]`, this computer's own, read from its interfaces, before a team too), window: {ok, why}, service}` |
| `createTeam(team, person, end_live, relay)` | `POST /api/team/start` (+ `relay` **relay**) | `{name, person, end_live}`, and `relay` only when the daemon lists `relay_choices`: relay `{kind: "here", address}`, `{kind: "own", url}` or `{kind: "none"}` | `{team, person, machine, restart}` |
| `readLink(text)` | `POST /api/team/read` | `{link}` | a link: `{kind: "link", team, computers, own_relay, here}`; four words: `{kind: "words", here}` |
| `peekWords(text)` | `POST /api/team/peek` | `{link}` | four words read at the computer that made them, nothing used (up to 12 s): `{team, person, rank}` (`person` when they were made for that person's own computers, `huddle invite --me`; else null; `rank`: that person's place in the order people joined, 0 for the first, as `/api/people` orders them, so the page draws the computer in their colour before it is in; null from an older build; `people`: how many joined before, those who left included, which is a newcomer's place; null from an older build; a team link is asked about for this too), or `{error, refusal: {kind}}` (`used`, `old`, `unanswered`: nobody answered, or a build before this) |
| `joinTeam(text, person, leave, end_live, machine)` | `POST /api/team/join` | `{link, person, machine, leave, end_live}` | `{team, person, machine, left, restart}`, or `{error, refusal: {kind}}`. `machine`: the name this computer goes by in the team, when the person gave it another |
| `leaveTeam(force, end_live)` | `POST /api/team/leave` | `{force, end_live}` | `{said, restart}` |
| `link(renew)` | `POST /api/team/link` | `{new}` | `{team, link, line}` |
| `invitedStart()` | `GET /api/invited/start` | | `{folders: [{path, shown, repo, last_ms}], claude: {found, connected}, reach: {vpn: {name} or null, relay}, team, person, window, why_not}`: what Start a session needs to know about this computer |
| `invitedBegin(folder, may, reach, person)` | `POST /api/invited/start` | `{folder, may: "write" or "watch", reach: "near", "vpn" or {relay: url}, person}` | `ConfirmStarted`; the ticket's steps say how far it got, and its end says `{session, invitation}` or which step stopped and what stays |
| `invitedList(session)` | `GET /api/invited?session=` | | `{invitations: [{id, session, may, made, expires, state, by}]}`, `state` one of waiting, opened, taken_back, ended, late |
| `invitedText(id)` | `GET /api/invited/text?id=` | | `{text, line}`: the whole message to send, and the `hd2-` line alone |
| `invitedMake(session, may)` | `POST /api/invited/make` | `{session, may}` | `ConfirmStarted`: another person into a session that runs |
| `invitedBack(id)` | `POST /api/invited/back` | `{id}` | `{said}`, at once, no window |
| `invitedRead(text)` | `POST /api/invited/read` | `{text}`: the line or a whole message | `{from, machine, project, session, agent, started, may, expires, mine}`; refusals by `kind`: bad, used, late, taken_back, ended, offline, too_old (it answered, with a Huddle from before invitations), other_team. Reading uses nothing |
| `invitedJoin(text, person)` | `POST /api/invited/join` | `{text, person}` | `{session}`: team, project and session in one step |
| `invite(me, hours)` | `POST /api/team/words` | `{me, hours}` | someone new: `{kind, words, link, hours}`; another computer of mine: `{confirm}` |
| `people()` | `GET /api/people` | | `{name, since, people: [{name, me, joined, let_in_by, removed_at, computers: [{name, joined, let_in_by: {person, machine}, online, last_seen, older, removed_at, link, keys, here, compared, compared_at}]}], invites: [{id, by, machine, own, made, until}]}`: `invites` are the invitations nobody has used, newest first, never their words or link; `own`: for another computer of a person's, told to that person only; absent from an older build |
| `takeBack(id)` | `POST /api/team/back` | `{id}` from `invites` | `{said}`, at once, no window: anyone in the team may; `{error}` when it is not open any more |
| `removeFromTeam(person, machine)` | `POST /api/people/remove` | `{who}`: `person` or `person/machine` | `{confirm}`: anyone in the team may; the window names who and which computers go, and only a yes there takes them out |
| `keys(person)` | `GET /api/people/words?person=` | | `{person, words: [12], digest, status, legacy, mine: [{machine, key}], theirs: [{machine, key}]}` |
| `compare(person, digest)` | `POST /api/people/compare` | `{person, digest}` | `{confirm}`: the window shows the same words |
| `forget(person)` | `POST /api/people/forget` | `{person}` | `{said}` |
| `feed(after, since)` | `GET /api/feed?after=&since=` | | `{now, up, next, more, oldest, lines}`: the project day's account (docs/page.md, "Data for the drawings"); null from an older Huddle |
| `days()` | `GET /api/team/days` | | `{now, from, keep_days, cut, sessions: [{id, person, machine, agent, label, start, end, last_at, project, runs: [[from, to]], together: [[from, to]], with?}]}` |

The Team drawing reads `days()` for each person's 13 days before today (a bead per session, cut into days on the
browser's clock, a session across midnight in both days) and the stretches you were in one session together (a line
of your colour under the bead). Today comes from `view()`. Without `days()` the history is left out and the key says
so.

## Rights and checks

Served by `src/daemon/web/rights.rs` (and the give, take and project routes in `actions.rs`); driven against three real
daemons by `tests/e2e/page_rights.py` (alice and bob compared words, carol is in the team and the project with no right
at all). Every refusal below is a sentence for the person, in the page's words: none names a command. Where a program
must tell refusals apart, `why` says which (`e.why` in `api.js`).

| Function | Route | Sends | Gets |
|---|---|---|---|
| `access(person)` | `GET /api/access(?person=)` | | the drawing of what was given and got; below |
| `rights(person)` | `GET /api/rights`, `/api/settings`, `/api/projects`, `/api/view` | | `{gave, got, max_hours, projects, sessions, inbound, inbound_default}`: what the Team panel reads today; `access()` holds all of it and more |
| `grant(to, right, project, minutes, session)` | `POST /api/rights/give` | `{to, right, minutes}` and `session` (its `id` from `access().sessions`), `project`, or both | `{confirm}`; refused: `{error, why}` |
| `grants(to, rights, project, minutes)` | `POST /api/rights/give` | the same with `rights: [..]` in place of `right` | `{confirm}`: one window that names each right not held that long already, and one ordinary grant for each, all or none. Refused where a passkey stands in for the window: give them one at a time |
| `revoke(grant)`, `drop(grant)` | `POST /api/rights/take` | `{grant}` | `{said, taken}` |
| `revokeAll(person)` | `POST /api/rights/take` | `{to}` | `{said, taken}` |
| `revokeEverything()` | `POST /api/rights/take` | `{all: true}` | `{said, taken}`: given and got |
| `inbound(person, policy)` | `POST /api/settings` | `{changes: {"inbound.people.NAME": accept, hold, refuse or null}}`; `null` goes back to the default | `{said}`, or `{confirm}` when it lets more in (refuse to hold, hold to accept, back to a looser default) |
| `reach(person)` | `GET /api/reach?person=` | `bob`, or `bob/laptop` for one computer | below; takes up to about 10 s a computer that does not answer |
| `report()` | `GET /api/report` | | below; the page saves `text` itself, as `file` |
| `approvalsExport(redact)` | `GET /api/record(?redact=1)` | | the bundle `huddle approvals export` writes; with `redact=1` every tool call's input (the commands) is left out, and hashes and seals still hold |
| `approvalsCheck(copy)` | `POST /api/record/check` | `{copy, strict}`: the bundle as read from the file | `{report: {ok, rows, checked_since, failures: [{seq, request, check, detail}], warnings: [...], counts: {requests, allowed, refused, timed_out, no_approver, withdrawn, ran, ran_changed, ran_after_deny, ungated, gate_off_periods, guest_turns, ...}, team, allows, guest_turns}, held_to_this_team, person, machine (short key), machine_name, exported_at, commands_left_out}` |
| `relayKeys()` | `GET /api/keys` | | `{machine, machine_key, team, team_key, serve}` |
| `loosens(project, repo, end)` | `GET /api/projects/loosens?project=&repo=` or `&end=1` | | `{window, lines}` |
| `projectRepo(name, repo, false)`, `projectEnd(name)` | `POST /api/projects/change` | `{project, remove_repos}` or `{project, archive: true}` | `{said}` at once when no rules here are dropped; else `{confirm}`: the window names the rules that go |

### `GET /api/access`

```
{
  now, me, machine, team,
  max_hours,          // the longest a right given here lasts (grants.max_hours, at most max_hours_cap)
  max_hours_cap,      // 168
  live_given, max_live,   // rights given that are on now, and the most there may be (64)
  windows: {ok, why, open, left, free_at},
                      // Huddle's window: whether it can open here (why not), whether one is up now, how many more may
                      // open in these 10 minutes (3 at most; one the person confirmed or cancelled does not count), and
                      // when the next may (ms) when none may now
  inbound_default,    // accept, hold or refuse: what teammates' agents' messages get by default
  grants: [{
    id, right,                // watch-full, drive, approve
    grantor, grantee, given, got,   // given: by me; got: to me
    project,                  // its name
    session, label, machine,  // one session: its activity id, its name (as the window called it), the computer it runs
                              // on; null for every session in the project
    to,                       // the grantee's computers that got it, as "name (short key)"
    issued_at, expires_at,    // ms; expires_at is when it ends (or would have) on this computer
    state, live,              // live, expired, revoked (taken back or dropped), void (the team or project changed)
    ended_at,                 // when it ended here, null while live
    ended_by,                 // who took it back or dropped it; null when it ran out or is void
    mine, watching: [{machine, since}]   // for a live watch-full given: who watches now
  }],                         // live and ended; an ended one stays a day after it would have ended
  people: [{                  // each teammate (not me), by name
    person,
    words,                    // verified, unverified, changed (a computer since the words were compared)
    projects,                 // projects we are both in now
    can_give, why_not: {kind, words},    // whether a right can be given to them now, and why not:
                              // kind words (compare words first), project (no project together), many (too many on), ...
                              // a computer that came after the words were compared is named: "bob's computer pi came
                              // after you compared words, ..."; `rights(person)` gives these words as `why_not`, before any click
    inbound, inbound_own,     // how their agents' messages are handled here, and whether by a choice for them alone
    held, held_since          // how many of their messages wait here now, and since when
  }],
  sessions: [{                // my sessions on this computer in the last 7 days, newest first, 40 at most
    id, label, name, agent, repo, projects, start, end, last_at, live, line
  }]
}
```

`?person=bob` keeps `grants` to those between me and bob and `people` to bob: the person's own panel.

`POST /api/rights/give` refuses before any window, with `why`: `team`, `self`, `person` (no one of that name), `long`
(past `max_hours`; the sentence says the longest), `words`, `project` (no such project, or not both in it), `session`
(not one of mine here, or its repository is not in the project), `which` (the session is in several projects with them:
send `project` too), `many`. The window then says what, to whom, over which session or project, for how long and
until when; once confirmed the grant goes to the grantee's computers at once (their `access()` shows it as `got`).
Giving a right the person has already, over the same sessions, makes no second one: the window says it would last until
the later end instead, and the one there is goes on until then, on both sides, with its id. Asked for no later than
the one there is, nothing would change: no window opens, and the answer is `{error}` saying until when it lasts already.
A refusal from the window itself (one is open, three in 10 minutes, no screen here) comes as `{error}` with no `why`.

`POST /api/rights/take` works at once and answers `said`, one sentence per person and direction ("bob may no longer
drive or watch in full in your sessions.", "You dropped what bob gave you: ..."), and `taken: [{id, right, grantor,
grantee, late, would_have_ended}]`: `late` names the computers that enforce it and have not heard yet (they stop when
they next hear from this computer or the grantee's, at the latest at `would_have_ended`). Nothing matching: `taken: []`
and a `said` that says so.

### `GET /api/longer?session=`

Until when the guests of a live session may be in it (docs/together.md, section 10; `longer.js` reads it every 2 s).

```
// on the host's computer
{guests: [{person, here, until, soon, first,   // the first of their rights to end, and whether that is said yet
           asked}                              // since when they ask to go on, or null
          {person, here, over, back, rights, asked}]}  // it ran out at `over`; `back`: given again, they can join
// on a guest's
{mine: {host, watch: {until, soon, ended}, drive, approve,   // drive and approve as watch
        takes,                                 // yes, old (the host's Huddle cannot be asked), away
        asked, no}}                            // when it was asked, and when the host said not now
```

`POST /api/longer {session, what, person?}`: `ask` (a guest's), `no` (the host's: not now), `on` (the host's: let
`person` go on, `{said, confirm}`: Huddle's window names each right and until when). In `api.js`: `longer(session)`,
`goOn(session, what, person)`.

### `GET /api/reach?person=`

What `huddle doctor --peer` does: dials each computer of that person now and waits for each.

```
{person, asked, at, took_ms,
 machines: [{machine, reached, link,   // direct or relay
             rtt_ms, waited_ms,         // how long it took to answer, or how long was waited
             was_online, last_seen,     // what this computer knew before asking
             said}]}                    // one sentence: "Answered, directly." / "No answer in 10 seconds. ..."
```

Refused in words: no one of that name, my own name (This computer shows those), this computer not on the network.

### `GET /api/report`

The report `huddle doctor --report` writes, exactly as it would be saved: `{at, text, lines, bytes, removed: [{what,
count}], file, holds: [sentences]}`. `removed` says what was taken out before (`home folder`, `account name`, `email
address`, with how many); `holds` says in words what is in it (the checks, the names of the team, its people and their
computers, and the addresses teammates reach this computer at). Nothing of a session (prompts, names, folders under
home) is in it.

### `GET /api/keys`

`machine_key` is this computer's key (what teammates' computers know it by); `team_key` is what a relay server of the
team's own is started with, the same on every computer of the team; `serve` is the line that starts one
(`huddle relay serve --team KEY`). Both keys are public. No team: `team`, `team_key` and `serve` are null.

### Projects: what loosens

`GET /api/projects/loosens?project=api&repo=acme/web` (or `&end=1`) says, before anything is pressed, what taking that
repository out of the project, or ending it, drops of the rules before an agent acts on this computer: `{window: false,
lines: []}` when nothing (no rules here for it, or another project with rules here still lists the repository), else
`{window: true, lines}` with the sentences the window will show ("Take acme/web out of project api. The project's rules
stop counting there: changes and commands waited for bob to say yes. Your sessions in it run their tool calls without
asking anyone."). `POST /api/projects/change` with `remove_repos` or `archive` then answers `{confirm}`, and the change
is made only if the project and its rules are still as the window said. Such a change cannot be sent with additions in
the same request (refused: two steps). Admins, people and computers not in yet (`waiting` in `projects()`, from
`left_out`: computers of a person in the project that were let into the team by someone else) work as listed under
"Projects and the day". Someone who is not an admin is refused in words, before any window.

## This computer

| Function | Route | Sends | Gets |
|---|---|---|---|
| `computer()` | `GET /api/agents`, `/api/settings`, `/api/folders`, `/api/history`, `/api/team`, `/api/people` | | `{machine, team, key, version, service, agents, days_from, settings, folders_seen, folders_ran, history, history_bytes}`; each agent carries `health`: `{last: {event, at, before_start} or null, started_at, connected, since, hooks_only, trusted, program, next}` (`next`: `setup`, `trust`, `restart`, `install`, `prompt`, `prompt-again`, `nothing`), event kinds, times and counts only |
| `connectAgents(ids, service)`, `disconnectAgents(ids)`, `serviceOff()` | `POST /api/agents` | `{connect}`, `{disconnect}`, `{service}` | `{confirm}` to connect; `{said}` to take out |
| `uninstall()` | `POST /api/agents/take-off` | `{}` | `{said, stopping, next}` |
| `historyClear()` | `POST /api/history/clear` | `{}` | `{said, history}` |
| `setting(key, value, end_live)` | `POST /api/settings` | `{changes: {key: value}, end_live}` | `{said}`, `{confirm}` when it gives more away, `{restart}` |
| `inboundRule()` | `GET /api/settings` | | every setting by a short name, among them `guide_seen`: the guide (`guide.js`) has been shown on this computer; written with `setting('guide_seen', true)` when it first comes. An older Huddle that does not know it counts as shown |
| `projectNotify(name)` | `GET /api/settings` | | what of the project `name` shows on this computer's screen: `{waits, finished, asks, answers, mute, quiet_from, quiet_to, show, quiet_until}`, the defaults merged with `notify.projects.<name>.*`; written with `setting('notify.projects.<name>.<field>', value)` |
| `folderOff(path)`, `folderOn(path)` | `POST /api/folders` | `{folder, off}` | `{said, restart}`; on: `{confirm}` |
| `folders()` | `GET /api/folders` | | `{off, sessions_ran_in, odd, ran: [{folder, repo, sessions: [start ms], ends: [last event ms]}], since}` |
| `doctor(peer)` | `GET /api/health(?peer=)` | | `{sections: [{title, checks: [{what, detail, todo, state}]}], repairs}`; the page numbers the checks and draws them as branches with marks (ok, problem, unknown, info) |
| `fix(id)` | `POST /api/health/repair` | `{repairs: [id]}` | `{said}` or `{confirm}` |
| `relay(relay, end_live)` | `POST /api/relay` (+ `relay` **relay**) | `{url, relay, end_live}` | `{confirm}`, then a restart |
| `relayTest(url)` | `POST /api/relay/test` **relay** | `{url}` | `{ok, answered, serves, said, url, key, why}`: it changes nothing, so no window |
| `approvals(days)` | `GET /api/record/rows?days=` | | `{count, since, from, cut, rows: [{id, at, session, person, where, repo, tool, summary, whole, asked_here, answer, by, note, answered_at}]}` |
| `approvalsExport(redact)` | `GET /api/record(?redact=1)` | | the bundle `huddle approvals export` writes; the page saves it as a file |
| `approvalsCheck(copy)` | `POST /api/record/check` | `{copy, strict}` | `{report: {ok, rows, checked_since, failures, warnings, counts, team, allows, guest_turns}, held_to_this_team, person, machine, machine_name, exported_at, commands_left_out}` (see "Rights and checks") |
| `licence()` | `GET /api/licence` | | `{text}` |
| `mailboxes()` | `GET /api/mailboxes` | | `{person, machine, boxes: [{name, last_used, unread, held, from, listening, away, own}], gone: [{name, to, at}]}`: the person's own mailboxes here (`terminal` is `own`); `gone` the names given up, `to` set for one renamed |
| `mailbox(name, act, to, sure)` | `POST /api/mailboxes` | `{name, act: rename, archive, restore or retire, to, sure}` | `{done, said}`: without `sure` nothing changes and `said` is what would happen to its mail (restore is done at once); a refusal is `{error}`. The person's own mailboxes, so no window |

`window: {ok: false, why}` in `GET /api/team` means Huddle cannot open its window here (a server, a developer
workspace). The page then says so once, at the top of the screen, and marks every action that is confirmed only in
that window "Needs Huddle's window", disabled, before the person starts it (`D.winNote()` and `D.win()` in
`draw.js`). A confirm that still comes back with a code reads `unavailable` from `/api/confirm`, and the page shows
the daemon's message.

## Projects and the day

| Function | Route | Sends | Gets |
|---|---|---|---|
| `view(since, session)` | `GET /api/view` | | `{team, view, live, ready, up}` (`up`: a mark of the Huddle that answers, new each time it starts: a page that sees it change ends the live sessions it showed that this one does not list in `live`); each session also has `overlaps: [{file, session, person, at}]` and `intents: [{file, since, until, said, last, branch, turned}]` (what it holds now and who turned to it); a session's `strand` (only in a session this person is in) also has `asks: [{at, by, text}]`, what each driver first asked as they took the wheel (`by` null for the host, `text` one line of at most 160 characters) and `hosted` (it runs live, hosted from its person's Huddle, whether or not this computer is in it: `live` says this computer is in it); each message has `from_session` and `to_session` (activity ids, see below); `gates: [{id, session, text, at, deadline, approvers: [{name, online, since}]}]`, the tool calls of this person's own sessions that wait at the approval gate now: who was asked (`online`), and who holds approve but could not be reached, with when Huddle last heard from them |
| `diff`, `confirm`, `act`, `viewAct`, `goLive`, `bind`, `joinSession` | `GET /api/diff`, `GET /api/confirm`, `POST /api/act`, `POST /api/view-act`, `POST /api/start`, `POST /api/bind`, `POST /api/join` | | unchanged |
| `projects()` | `GET /api/projects`, `GET /api/gate` | | `{projects: [{id, name, owner, mine, admins, people, machines, repos, keys, waiting, gate: {rules, approvers, wait_s}}], gate_here, repos_seen}` |
| `projectCreate(name, repos, people)` | `POST /api/projects/create` | `{name, repos, people}` | `{said, project}` |
| `projectAdd`, `projectLet`, `projectRemove`, `projectAdmin`, `projectRepo`, `projectEnd` | `POST /api/projects/change` | `{project, add | remove | add_admins | remove_admins | add_repos | remove_repos | archive}` | `{confirm}` when it gives; `{said}` when it takes away |
| `gateSet(project, rules, approvers, wait_secs)` | `POST /api/gate/set` | rules from `src/gate.rs`: `["all"]`, `["writes"]`, `["class:shell"]`, `["command:git push"]` | at once when it asks no less (the old rules kept, no new approver); else `{confirm}` |
| `gateClear(project)` | `POST /api/gate/clear` | `{project}` | `{confirm}` |
| `gateHere(on)` | `POST /api/gate/on`, `/api/gate/off` | `{}` | on: `{said}`; off: `{confirm}` |
| `startNew(folder, mode)` | `POST /api/sessions/new` | `{folder, mode}` (`mode`: how Claude Code asks, `plan`, `default`, `acceptEdits` or `auto`; left out, `mode` of `GET /api/agents`: the last one chosen, else the person's own Claude Code setting) | `{confirm}`: the session starts live, and the window names the way it asks |
| `refuse(id, note)` | `POST /api/approvals/refuse` | `{request, note}` | `{said}` |

The new-session folder list is `folders().ran`, kept to folders whose repository the project lists, with each one's
last 14 days. A typed folder is not checked by a route: Huddle checks it when the session starts there. The week is
drawn from `days()`.

## Writing together

In a live Claude Code session where the host and guests write in one queue (DESIGN.md "Writing together"), the
session's state (`info` in each live answer) also has `together` (true for such a session), `writers: [{person,
machine, since}]` (the guests who may write now), `next: [{id, by, text, at}]` (what waits to go in, in the order it
goes; `by` null for the host's own) and `older: [names]` (guests whose Huddle is older: they keep the wheel). Each
guest's role in `people` is `writer` while they may write. `write_waits: [names]` (left out when empty) are the guests
an invitation lets write who do not yet, because a project's rule covers the session and Claude Code's first hook was
not heard; they write once it is.

A guest's live answer has `quiet: true` while the host's computer does not answer and the link is not given up yet
(`lost` comes after it). The stream's message that a session ended carries `ready` for its host: that session's row of
`GET /api/view`'s `ready`, so what can be done next is known with the end.

| Function | Route | Sends | Gets |
|---|---|---|---|
| `act(sid, {act: 'may', person, may})` | `POST /api/act`, or `POST /api/live/may` with `{session, person, may}` | `may`: `write` or `watch` | `{said}`; `{confirm}` for a first Let write when the guest holds no drive right for it |
| `act(sid, {act: 'take_out', id})` | `POST /api/act` | the `id` of an entry of `next` | `{said}`: the host takes out anyone's, a guest only their own |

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
| `suggest(text, role, session)` | `POST /api/guest/suggest` | `{text, role: "suggest" or "drive", session}`: refused when this person is in another session now | `{row}`: the guest's own row, `state: "sent"` |
| `guestLeave()` | `POST /api/guest/leave` | `{}` | `{said}` |

Every time is ms since the epoch. A refusal is `{error, why}`; `why` is one of: `no-team`, `not-yours` (not a session
of this person's on this computer), `live` (it is live: the live view has it), `ended` (its agent stopped: nothing to
host), `hosted` (hosted already), `not-hosted`, `not-joined` (the person named has not joined; or, for a guest, this
computer is in no joined session), `driving` (someone drives: take it back first), `no-halt`, `gone` (Huddle knows of
no process of that session), `unchecked` (Huddle cannot check that the process is still its own, so it does not end
it), `own` (one's own session), `no-grant` (no watch-full grant for it now, or not any more), `window-open` (Huddle's
window is up already), `windows` (three windows in 10 minutes: the words say in how many minutes the next may
open), `no-window` (Huddle's window cannot open on this computer: a server, a developer workspace).
Before an action that opens the window, `windows` in `GET /api/hosting` says whether it can: draw the action as not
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
  leftovers: [{session, label, folder, agent, pid, started_at, checked, why}],   // folder as ~/... under the home folder
  up_since,                         // when this Huddle started (ms; null where the system does not say)
  pages_open,                       // Huddle pages open on this computer now
  windows: {ok, why, open, left, free_at}   // Huddle's window, as in `GET /api/access`: whether it can open here (why
                                            // not), whether one is up now, how many more may open in these 10
                                            // minutes, and when the next may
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
`joined: false` with `why` "the link to alice's machine closed: Huddle joins again by itself once it answers, if alice
still hosts it". Once the host's computer answers again, the guest's Huddle asks once to join again; the host's
machine decides as for any join, so a right taken back or a session no longer hosted ends it for good (`why` says
which), and it is not asked again. Back in, it sends again, once, each input no receipt answered (one sent into the
sleep): the host's machine knows an input by its id, so one it took before is not taken twice (it gives its receipt
again). One that already waited for the host (receipt `queued`) is sent again too: the host's machine drops what
waits from a guest whose link closed, and forgets those ids, so it waits again, checked anew (a right taken back
meanwhile refuses it). An input older than four minutes is not sent again: the guest's rows say it did not reach the
host, or that the host's computer dropped it. Seen end to end in tests/e2e/page_back.py, parts `asleep` (both
computers' sleeps) and `asleep2` (a suggestion that waited before the sleep; the session ended while the guest slept).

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
 began,               // since when this computer can know: when its store was made, or its first activity if older; null if unknown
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
   with: [{person, from, to, drove}],     // who was in a live session with its host, from this computer's marks
   turns: [{at, end, how, source, by, prompt, reply, files: [[path, added, removed]], more_files}] | null}],
                      // its turns in the period (the last 24; prompt and reply cut at 400 characters, 6 files a turn):
                      // only for sessions this computer's history keeps, else null
 files: [{file, repo, by: {person: n}, total, at: [[at, person]]}], files_changed,
 overlaps: [{file, repo, at, a: {person, label, machine, at}, b: {person, label, machine, at}}],
 asked: [record rows of the project's repositories in the period: {id, at, person, where, repo, tool, summary,
         asked_here, answer: "allowed"|"refused"|"timeout"|..., by, note}],
 messages: [{id, at, dir, from: {person, label, session, address}, to: {...}, reply_to, stage, held, body, cut,
             answer: {id, at, person, body} | null}]}
```

What this computer cannot know is said, not drawn as nothing: before `kept_from` nothing is kept; after a computer's
`heard_until` its sessions may not be here yet; a computer whose log filled (`log_full`) is known only from its
`known_from`; `text`, `turns` and `with` are only known for sessions this computer's history keeps; `messages` are only those
to or from this person's sessions (kept while `messages_kept`); `asked` only what this computer's own record holds.

The page (`sum.js`) draws a day of a few people, up to three pieces of work and up to twelve turns close: its clock
runs over the minutes in which something happened (and now, when it is near), and each kept turn's ask, what came of
it and what it changed stand over its moment on the strand; a teammate's session that this computer does not keep the
asks of shows when it changed what. A week whose work was all on one day is drawn as that day, and says so.

Refusals (`{error}`): "A summary covers a day, a week or up to 32 days, from its start to its end.", "This computer
is in no team yet.", "There is no project called NAME in your team.", "You are not in NAME: only its people see what
it came to.", "There is nobody called NAME in your team.", "You and NAME share no project, so this computer holds
nothing of what NAME did." A missing or doubled scope, or a `from` or `to` that is not a number, is an empty 400.

## Finding something again

`GET /api/search?q=&person=&project=&repo=&branch=&file=&session=&kind=&from=&to=&limit=` (IPC `Request::Find`,
`huddle find`). Every parameter is optional; `kind` is `turn`, `change` or `message`; `from` and `to` are ms. Only
what this computer keeps, under the same visibility rules as the day and the activity log, applied at the time of the
search (DESIGN.md, "Finding something again"). A project the person is not in is refused with a sentence.

```
{q, words, searched, now, took_ms, took: {turns, changes, messages},
 kept: {activity_days, history_days, changes_from, turns_from, messages_from},
 recorded: {turns, changes, messages},          // what the narrowing leaves before words: "nothing recorded"
 total, shown, turns_cut, no_branch, branch_unknown,
 facets: {person, kind, repo, branch, project, file: [[value, count]]},
 times: [[at, person, kind]], held: [[hour, person, count]],
 hits: [{kind: "turn", session, id, at, person, repo, branch, field: "prompt"|"reply"|"file", line, cut_before,
         cut_after, files, label, agent, task, rank}
      | {kind: "change", session, at, first, n, by_class, person, machine, repo, file, command, label, agent,
         kept_here, shared_only, task, rank}
      | {kind: "message", at, from, to, other, dir, stage, line, session}]}
```

## Work asked for

Routes in `src/daemon/web/tasks.rs`; the same acts as `huddle task` and the agents' tools (IPC `Request::Task`).

- `GET /api/tasks?project=` the project's tasks, settled ones included: `{tasks: [{id, project, project_name, kind:
  "task"|"handover", title, from, to, to_session, agent, state, line, left, arrived, away, old, news, at, draft, mine,
  repo, branch, unread, last: {kind, by, agent, words, at}, can: [act]}]}`. `unread` is the id of an answer (blocked,
  result, decline) to what this person asked, until they read it, else null. `old`: it did not reach the other person,
  whose Huddle is too old for tasks. `GET /api/tasks?id=` one task whole, with `goal`, `done_when`, `handover`, `task`,
  `elsewhere` and `events`.
- `POST /api/tasks` with `{act: "ask"|"send"|"discard"|"answer"|"read"|"context", ...}`; a body over 24 KB is refused (413).
  An answer is `{act: "answer", id, kind: "take"|"decline"|"progress"|"blocked"|"result"|"cancel", words}`;
  `{act: "read", id, event}` marks the answer `event` read, on this
  person's other computers too.
- The stream sends `{"k": "tasks", "seq": N}` when a task changes, and every 30 s.

## Writing and held messages

Routes in `src/daemon/web/write.rs`; what they do is in `docs/page.md`, "Writing to many, and all held at once".
Times are ms since the epoch. Every route keeps the checks every route has; a body with a field Huddle does not know is
400. Words in `why` and `note` are plain sentences for the person, shown as they are.

**Whom (a choice).** The page never shows or builds an address code. It sends choices: `{kind: "session", session}`
(the `session` key `writeTo()` gave a session; the page passes it back and never shows it), `{kind: "person",
person}` (every agent session they run now), `{kind: "project", project}` (every agent session that works in one of
its repositories now, of the people in it), `{kind: "everyone"}` (every agent session in the team now, this person's
own too), `{kind: "page", person}` (that person's own mailbox, which no agent reads: it shows on their Huddle page,
and waits there while their computer is away; the screens offer it where no agent of theirs runs). At most 100
choices; they reach at most 200 sessions.

**A session**, as these routes give it (`S` below): `{session, person, name, machine, agent, repo, branch, status,
since, doing, mine, activity, via}`. `status`: `busy`, `idle`, `live` (running, activity unknown) or `offline`; `since`:
when `status` last changed (for `offline`, when last seen). `activity`: its activity id on this computer, to place it
on its strand (`null` for a teammate's, which the day draws from `view()`). `via`: the indexes of the choices that reach
it.

| Function | Route | Sends | Gets |
|---|---|---|---|
| `writeTo()` | `GET /api/write/to` | | `{me, machine, sessions: [S], people: [{person, me, sessions, running, computers: [{person, machine, me, online, last_seen}]}], projects: [{project, repos, people, running}], limits: {files, file_bytes, total_bytes, text_bytes, sessions}}` |
| `writeCheck(to, {notify, fyi, files, reply})` | `POST /api/write/check` | `{to: [choice], notify, fyi, files: [{name, bytes}], reply_to}` | `{choices: [{choice, sessions, why}], recipients: [S + {will, why, until}], counts: {will: n}, cut, notify: {ok, why}, files: {ok, why, total_bytes, each: [{name, bytes, ok, why}]}, fyi}` |
| `writeSend(to, body, {notify, fyi, files, reply, place})` | `POST /api/write/send` | `{to: [choice], body, notify, fyi, reply_to, files: [{name, content}], place: {session, turn} or null}` | `{ids, choices, recipients: [S + {at, id, state, note, screen, stage, stage_at}], files: [{name, bytes}]}` |
| `writeSent(ids)` | `GET /api/write/sent?ids=a,b` | at most 100 | `{messages: [{id, to, stage, at, stage_at}]}` |
| `heldList()` | `GET /api/write/held` | | `{held: [{id, at, from, from_person, from_agent, by_person, to, session, text, files, notify, wakes, reply_to, via, until}]}` |
| `held(pass, ids)` | `POST /api/write/held` | `{pass, ids}` (none: all held now) | refuse: `{said, refused, ids}` at once; pass on: `{confirm, count}`, one window listing each |
| `refused(since)` | `GET /api/write/refused?since=` | default: the last 7 days | `{rows: [{id, at, by, from, from_person, to, session, text}]}` |
| `seen(id)` | `POST /api/write/seen` | `{id}` | `{seen, at}` |
| `writeShown(ids)` | `POST /api/write/shown` | `{ids}` (at most 100) | `{told}`: the page drew these messages written to this person; the first time for each, its writer's computer is told `shown` |
| `writeTalk(session, addr)` | `GET /api/write/talk?session=&addr=` | `addr`: a mailbox's `person/name`, for rows written before sessions were kept | `{session, messages: [as the view's]}`: what this computer keeps of the conversation with one session, as far back as kept, with the messages they answer and the answers to them, oldest first |
| `writeBetween(person)` | `GET /api/write/between?person=` | the last 30 days | `{person, me, messages: [{id, dir, at, text, reply_to, from, to, by_person, agent_session, from_session, place, files, stage, stage_at, sent_here, seen_at}]}`: what this person and `person` wrote to each other (to each other's Huddle page, or answering one), oldest first; `stage` of one sent: `queued`, `accepted`, `shown`, `seen`, `replied`, `rejected`; `stage_at` when it got there; `by_my_agent` on what an agent of this person's wrote to `person`, and on `person`'s answers to it; `seen_at` of one received |

- **`will`** (before): `now` (given to the agent now: it wakes, or reads it between tool calls), `pause` (with `fyi`:
  at its next pause, not woken), `inbox` (an agent that reads its inbox when it checks), `held` (that computer holds
  this person's messages until its person passes them on), `waits` (a session that is not running: `until` is when a
  session of this computer's may be dropped, `null` for a teammate's), `offline` (that computer is away: sent when it
  is back, kept until `until`), `refused` (with `why`: "alice does not take messages from you.", "xps runs an older
  Huddle that takes no files.", an address that matches nothing now). A choice that reaches nobody says why in
  `choices[i].why` ("None of alice's agents runs with Huddle now.", "No agent works in api now.", "You are not in
  secret.", "Nobody called zed is in the team."). `notify.ok` is true only for exactly one session that is not refused.
- **`reply_to` with no choices**: an answer to the message `reply_to` this person got; it goes to whoever wrote it
  (one recipient, with `person` and `name`, `agent: "person"` when that is a person's own mailbox, `status:
  "unknown"` when Huddle does not list it). The computer it came from hears that it was answered.
- **`files`** (check): names and sizes the browser knows before reading the files; `ok: false` with `why` for each too
  large, and in all. (send): `{name, content}`, the text the browser read; Huddle holds them to the limits of
  `huddle send --file` (at most 10, 256 KB each, 512 KB in all, text only: a binary file is refused) and makes each name
  a plain one (no folders, `..`, leading dot or dash), which `files` in the answer gives as it was sent. Sending
  refuses the whole message, with `{error}`, if one file fails.
- **`state`** (after, at once): `pushed` (given to the session now), `queued` (waits: its inbox, a session not running,
  a computer away), `held`, `refused`; `note` in words. **`stage`** (then, and from `writeSent`): `queued`, `accepted`
  (that computer took it), `held`, `handed_to_agent`, `replied`, `rejected`, `expired`, and `unknown` once Huddle no
  longer keeps it (7 days); `stage_at` is when it became that. A teammate's computer says when a message it took was
  given to the agent, held, passed on (`accepted`), refused (`rejected`) or answered by its person (a Huddle older
  than this one says only that it took it). **`screen`**, with `notify`: `{shown: true}`, or `{shown: false, why}`
  ("mbp has no desktop to show it on", "mbp had one from bob a moment ago", "it's over 15 minutes old"), or
  `{shown: null}` when that computer has not said; `null` without `notify`.
- **Held** (`heldList`): `from_person`, and `by_person` (true when a person wrote it, from the page or their terminal;
  else `from_agent` names the agent); `session`: the activity id of the session here it was written to; `files`: names;
  `until`: a held message with files goes after a week, `null` otherwise (held until its person decides). The same
  messages are in `view().view.waiting` as `kind: "held"`.
- **Refused** (`refused`): `by` is `this_page`, `other_page` (another page of this computer that a browser showed),
  `page_unseen` (a page's key used by a program that never showed the page: a script), or `program` (through Huddle's
  socket: `huddle reject`, an agent's shell). `text` is `null` once history no longer keeps it; the rest stays 30 days
  whatever history keeps. Refusing one held message from the session's box (`viewAct({act: 'held', pass: false})`) is at
  once too, and answers `{said}`.
- **Which session wrote, which it went to**: each message in `view.messages` has `from_session` and `to_session`, the
  activity ids of the sessions it went between, as `view.sessions` has them. A teammate's session is named only where
  its Huddle told this one of it (a session in a project you share, as its presence gives it) and this computer holds
  its activity: else `null`. `writeTo()`'s sessions carry the same `session` id (`activity`, `label` on the wire). A
  message an agent read with `check_inbox` is `handed_to_agent` on the sender's page too, from whichever of the
  sender's computers sent it; a computer that was offline then is told when it connects again (as is a held message
  refused meanwhile, `rejected`), for a week.
- **Names**: a session renamed with `huddle status --name` (by its person, or by its agent) goes by the new name in
  `view()`, `days()`, `writeTo()` and the messages, here and on teammates' pages, at once.
- **`view()` adds** `view.shown: [{id, why, session, from, from_session, to, text, files, at, reply_to, answers}]`:
  messages for the person themselves, until `seen(id)` or answered. `why`: `screen` (its sender asked for it to be
  shown on this person's screen; it went to `session`'s agent too) or `to_you` (written to this person's own mailbox,
  which no agent reads: an answer to what they wrote on the page or at their terminal). `answers`: `{id, text, at}` of
  this person's message it answers, where the view has it. Each message in `view.messages` also has `files` (names) and
  `notify` where it had them.

## Invitations

A single-use invitation into one live Claude Code session (DESIGN.md, "Invitations"; `src/daemon/web/invited.rs`).
The maker's routes and the invited computer's are the same page's; `tests/e2e/invited.py` sends each of them on two
people's computers that had nothing set up. A refusal of reading or opening one is `{error, refusal: {kind}}`, as the team routes say theirs (with `free` beside
`kind`, a name nobody in the team has, when the name is taken); the other routes' is `{error, kind}`. `kind` is one of `bad` (not a line, cut off,
or unknown on the computer it names), `used` (another computer opened it first), `late`, `taken_back`, `ended` (the
session ended, or the maker's computer is in no team), `offline` (the maker's computer did not answer: nothing was
used, try again), `too_old` (the maker's computer answers, and its Huddle does not know invitations), `other_team` (this computer is in another team with others: nothing was used), `taken` (the name is
someone else's in that team: type another), `name` (no name with letters or digits), `changed` (something the window
agreed to changed: the words say what), `failed` (anything else, in words).

| Function | Route | Sends | Gets |
|---|---|---|---|
| `invitedStart(ticket)` | `GET /api/invited/start[?ticket=]` | | `{folders: [{path, shown, repo or null, last_ms, no_remote}], claude: {found, connected}, reach: {vpn: {name} or null, relay}, team, person, window, why_not, done}`. `folders`: at most 8, newest first, from Claude Code's records, none that is gone; `repo` is null without an origin remote; `no_remote` is then `{git, root, other: {name, url} or null}` (in a git repository or not, where, and its one other remote), else null. `done`, for a start's or a make's ticket once its window was confirmed: `{session, invitation}`, or `{failed: step, why, stays: [steps done before it]}` |
| `confirm(ticket)` | `GET /api/confirm?ticket=` (web.rs) | | for the start's window, beside `{state, message, answered}`: while pending and answered, `steps: [{step: "team", "reach", "claude", "remote" (only when an address is added), "project", "session" or "invitation", state: "waiting", "doing", "done", "failed" or "skipped", said}]` in that order; once confirmed, `session` and `invitation` (ids); when a step failed, `{state: "failed", step, message, stays}`, `stays` one sentence of what was made and stays. A make's window gets `session` and `invitation` too. Other windows' answers do not change |
| `invitedBegin(folder, may, reach, person, remote)` | `POST /api/invited/start` | `{folder, may: "write" or "watch", reach: "near" or "vpn" or {relay: url}, person, remote?}`: `remote` is the address to add as origin to a repository that has none | `{confirm}`: ONE window for every step (a team if none, its way of reaching others, Claude Code connected, a project for the repository, the live session, the invitation). Before a team, `person` must be Huddle's name on this computer (`GET` gives it) |
| `invitations(session)` | `GET /api/invited?session=` | | `{invitations: [{id, session, may, made, expires, state: "waiting", "opened", "taken_back", "ended" or "late", by: {person, machine, at} or null}]}` |
| `invitationText(id)` | `GET /api/invited/text?id=` | | `{text, line}`: the message to send, and the line alone. Only while it waits, and only while Huddle has run since it was made. Never to a page an agent's program opened |
| `invite(session, may)` | `POST /api/invited/make` | `{session, may}` | `{confirm}`; once confirmed, `GET /api/invited/start?ticket=` has `done` |
| `takeBack(id)` | `POST /api/invited/back` | `{id}` | `{said}`, at once, with the rights it gave |
| `readInvitation(text)` | `POST /api/invited/read` | `{text}`: the line or a whole message | `{from, machine, project, session, agent, started, may, expires, mine: name or null}`: asked at the maker's computer, nothing used |
| `openInvitation(text, person)` | `POST /api/invited/join` | `{text, person}` | `{session, host, label, restart}`: `restart` is as other joins' when Huddle starts again as a member, else null. Then `POST /api/join {host, session}` |
