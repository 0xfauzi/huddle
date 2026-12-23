# What the page does of the program, line by line

The page is to replace the terminal ("I should be able to use it instead of the CLI"). This file has one row for each
command and flag of the program (the clap definition in `src/main.rs`), each setting of `config.toml` (the config types
in `src/config.rs`), each question of the guided setup (`src/wizard.rs`) and each screen and state the page needs (the
map of phase 9). Each row says where on the page it is done, or why it needs no screen. Only three reasons count for
no screen: **agents and scripts** (what an agent, a hook or a script runs), **installing** (putting Huddle on a
computer, or a new version of it), and **server** (a computer that serves a relay or a workspace and has no page).

`src/page_coverage.rs` reads the commands, flags and settings from the code and fails when one has no row here, or when
a row names one that is gone. `src/daemon/web/words.rs` does the same for each sentence of the daemon's that names a
command: it is said in the page's words, or it never reaches the page.

## How each row was checked

The last column is a walk through the page, and `tests/e2e/page_cover.py` (part `tour`) takes it, on real daemons
(three people, a team, a project and a week of real hook events; a fourth computer in no team for the start page):

- `day`: the project day, as the page opens; its Before today leads to what a day or a week came to.
- `team`; `invite`: the Team page, then Invite someone; `person`: the Team page, then a teammate (bob).
- `computer`: This computer. `more`: This computer, then Network, storage. `record`: This computer, then The record
  of approvals. `health`: This computer, once its checks are read.
- `newproj`: New project. `start`: a computer in no team.
- `> X` clicks X; `= words`: those words are on the page then.
- `story:live`, `story:team`: done in the page by `tests/e2e/page_story.py` (that part), with clicks and typing,
  against real daemons; the tour does not repeat them.
- **lane X**: being built at the time of writing, in that lane (sessions: `follow.js`, hosted and not live sessions;
  messages: `write.js`, writing to many, held; rights: `rights.js`, rights, checks and projects; cover: `sum.js`, what a
  day or a week came to). The last workflow closes them.

A row whose check fails in the tour fails the part. Rows of a lane are not walked until that lane lands.

## Commands and flags

### Team and computers

| Key | Where on the page, or why no screen | Checked |
|---|---|---|
| `huddle` | Opening Huddle: the start page with no team, the project day in one | `start = Start a team` |
| `huddle init` | Start: Start a team, its name, your name | `start > Start a team = Team name` |
| `huddle init --as` | Start: Your name | `start = Your name` |
| `huddle init --no-setup` | Start: the agents are connected afterwards, one by one, on This computer | `computer = Agents on this computer` |
| `huddle init --relay` | Start: the relay question, Our own server (shown when this Huddle takes relay choices) | `start = Start a team` |
| `huddle init --no-relay` | Start: the relay question, None yet, or We use a VPN, such as Tailscale | `start = Start a team` |
| `huddle init --anyway` | Start: the relay question keeps an address that did not answer, after Test it | `start = Start a team` |
| `huddle init --json` | No screen: agents and scripts | - |
| `huddle join` | Start: Join a team, Team link or four words | `start > Join a team = Team link or four words` |
| `huddle join --as` | Start: Your name | `start = Your name` |
| `huddle join --no-setup` | Start: the agents are connected afterwards on This computer | `computer = Agents on this computer` |
| `huddle join --json` | No screen: agents and scripts | - |
| `huddle link` | Team: Invite someone, The team link, Copy the link | `invite = Copy the link` |
| `huddle link --new` | Team: Invite someone, Make a new link | `invite = Make a new link` |
| `huddle link --json` | No screen: agents and scripts | - |
| `huddle invite` | Team: Invite someone, Four words for one person | `invite = Four words for one person` |
| `huddle invite --me` | Team: Invite someone, Another computer of yours (through Huddle's window) | `invite = Another computer of yours` |
| `huddle invite --code` | Team: Invite someone, Make four words | `invite = Make four words` |
| `huddle invite --hours` | Team: Invite someone, how many hours the words work, chosen before Make four words | `invite = Four words for one person` |
| `huddle team` | Team: each person, their computers, how each is reached | `team = On xps.` |
| `huddle team --json` | No screen: agents and scripts | - |
| `huddle who` | The project day (who works on what now) and Team | `day = Running now` |
| `huddle who --all` | Team: a teammate, Computers: each one online or when last in | `person = Computers` |
| `huddle who --json` | No screen: agents and scripts | - |
| `huddle endpoint` | This computer: Key | `computer = Key ` |
| `huddle remove` | Team: a teammate, Take bob out of acme; one computer: Take out; then Huddle's window | `person = Take bob out of acme` |
| `huddle leave` | This computer: Less often, Leave acme | `computer = Leave acme` |
| `huddle leave --force` | This computer: Leave acme, then leave anyway when no teammate is online | `computer = Leave acme` |
| `huddle relay` | This computer: Network, the team's relay, Change (through Huddle's window) | `more = cannot reach each other directly` |
| `huddle relay --anyway` | This computer: Network, Change keeps an address that did not answer | `more = cannot reach each other directly` |
| `huddle relay host` | This computer: Network, Change, One of our computers | `more = cannot reach each other directly` |
| `huddle relay host --port` | This computer: Network, Change, One of our computers, its port | `more = cannot reach each other directly` |
| `huddle relay host --address` | This computer: Network, Change, One of our computers, the address teammates reach it at | `more = cannot reach each other directly` |
| `huddle relay host --off` | This computer: Network, Change, to another relay or none | `more = cannot reach each other directly` |
| `huddle relay host --anyway` | This computer: Network, Change keeps it even before a teammate reached it | `more = cannot reach each other directly` |
| `huddle relay key` | No screen: server (a relay server takes the team by this key) | - |
| `huddle relay serve` | No screen: server (docs/relay-server.md) | - |
| `huddle relay serve --listen` | No screen: server | - |
| `huddle relay serve --team` | No screen: server | - |
| `huddle relay serve --tls-cert` | No screen: server | - |
| `huddle relay serve --tls-key` | No screen: server | - |
| `huddle relay serve --quic-port` | No screen: server | - |
| `huddle relay serve --max-clients` | No screen: server | - |
| `huddle relay serve --rate` | No screen: server | - |
| `huddle up` | No screen: server (a remote workspace's start hook runs it, before any page; docs/workspaces.md) | - |
| `huddle up --state` | No screen: server | - |
| `huddle up --origin` | No screen: server | - |
| `huddle up --port` | No screen: server | - |
| `huddle up --name` | No screen: server | - |
| `huddle up --machine` | No screen: server | - |

### Projects

| Key | Where on the page, or why no screen | Checked |
|---|---|---|
| `huddle project` | The day: one project at a time, each named at the top; the project's people, repositories and rules beside it | `day = acme/api` |
| `huddle project --json` | No screen: agents and scripts | - |
| `huddle project create` | New project: its repositories, Make it | `newproj = Make it` |
| `huddle project create --repo` | New project: Its repositories | `newproj = Its repositories` |
| `huddle project add` | The project, its people: "bob, not in this project. Add" (through Huddle's window) | story:live |
| `huddle project remove` | The project, its people: take someone out: lane rights | lane rights |
| `huddle project repo` | The project, its repositories: lane rights | lane rights |
| `huddle project repo --remove` | The project, its repositories: lane rights | lane rights |
| `huddle project admin` | The project, who may change it: lane rights | lane rights |
| `huddle project admin --remove` | The project, who may change it: lane rights | lane rights |
| `huddle project archive` | The project: end it: lane rights | lane rights |

### Keys, rights, approvals

| Key | Where on the page, or why no screen | Checked |
|---|---|---|
| `huddle verify` | Team: Compare words (the twelve words, then Huddle's window) | `team = Compare words` |
| `huddle verify --forget` | Team: a teammate, Forget the compared words | `person = Forget the compared words` |
| `huddle verify --json` | No screen: agents and scripts | - |
| `huddle grant` | Team: a teammate, Give bob a right (through Huddle's window) | `person = Give bob a right` |
| `huddle grant --session` | Giving one session only: lane rights | lane rights |
| `huddle grant --project` | Giving a whole project: lane rights | lane rights |
| `huddle grant --for` | How long a right lasts: lane rights | lane rights |
| `huddle grant --json` | No screen: agents and scripts | - |
| `huddle grants` | Team: a teammate, Rights today | `person = Rights today` |
| `huddle grants --all` | Rights that ended today: lane rights | lane rights |
| `huddle grants --json` | No screen: agents and scripts | - |
| `huddle revoke` | The project, a person in it: Take back, beside each right | story:live |
| `huddle revoke --to` | Take back all of one person's: lane rights | lane rights |
| `huddle revoke --right` | Take back one kind: lane rights | lane rights |
| `huddle revoke --all` | Take back everything: lane rights | lane rights |
| `huddle approvals` | What waits for you, at the top of every place; your sessions' own requests: lane rights | lane rights |
| `huddle approvals --json` | No screen: agents and scripts | - |
| `huddle approvals answer` | What waits for you: Open the window | story:live |
| `huddle approvals refuse` | Refuse with a note: lane rights | lane rights |
| `huddle approvals refuse --note` | Refuse with a note: lane rights | lane rights |
| `huddle approvals log` | This computer: The record of approvals | `record = Every request asked and answered on this computer` |
| `huddle approvals log --since` | The record of approvals: today and yesterday, then earlier days | `record = Showing today and yesterday.` |
| `huddle approvals log --json` | No screen: agents and scripts | - |
| `huddle approvals export` | The record of approvals: Save a copy | `record = Save a copy` |
| `huddle approvals export --out` | The record of approvals: Save a copy (the browser's downloads) | `record = Save a copy` |
| `huddle approvals export --redact` | The record of approvals: Save a copy without commands and paths | `record = Save a copy without commands and paths` |
| `huddle approvals verify` | The record of approvals: Check a copy someone sent you | `record = Check a copy someone sent you` |
| `huddle approvals verify --file` | Check a copy someone sent you: the file chosen | `record = Check a copy someone sent you` |
| `huddle approvals verify --since` | No screen: agents and scripts (an auditor's script; the page checks a copy whole) | - |
| `huddle approvals verify --json` | No screen: agents and scripts | - |
| `huddle approvals verify --witness` | No screen: agents and scripts (an auditor comparing copies of several computers) | - |
| `huddle approvals verify --strict` | No screen: agents and scripts (the page reports warnings beside failures) | - |
| `huddle approvals verify --team` | No screen: the page holds a copy to this computer's team by itself | - |
| `huddle approvals verify --approver` | No screen: agents and scripts (an auditor's keys learnt elsewhere) | - |
| `huddle approvals verify --guest` | No screen: agents and scripts (an auditor's keys learnt elsewhere) | - |
| `huddle gate` | Each project's rules: lane rights | lane rights |
| `huddle gate --json` | No screen: agents and scripts | - |
| `huddle gate show` | Each project's rules: lane rights | lane rights |
| `huddle gate show --json` | No screen: agents and scripts | - |
| `huddle gate set` | Each project's rules: lane rights | lane rights |
| `huddle gate set --approver` | Each project's rules, who approves: lane rights | lane rights |
| `huddle gate set --wait` | Each project's rules, how long a call waits: lane rights | lane rights |
| `huddle gate clear` | Each project's rules: lane rights | lane rights |
| `huddle gate off` | The gate on this computer: lane rights | lane rights |
| `huddle gate on` | The gate on this computer: lane rights | lane rights |

### Messages

| Key | Where on the page, or why no screen | Checked |
|---|---|---|
| `huddle send` | A session: write to its agent | story:live |
| `huddle send --purpose` | No screen: agents and scripts (an agent's own category) | - |
| `huddle send --reply-to` | A message: reply | story:live |
| `huddle send --fyi` | Write without waking it: lane messages | lane messages |
| `huddle send --notify` | Write and show it on the person's screen: lane messages | lane messages |
| `huddle send --from` | No screen: agents and scripts (sending as one agent session of this computer) | - |
| `huddle send --file` | Write with files: lane messages | lane messages |
| `huddle held` | What waits for you: messages held for you | story:live |
| `huddle approve` | What waits for you: pass a held message on (through Huddle's window) | story:live |
| `huddle approve --all` | Pass every held message on: lane messages | lane messages |
| `huddle reject` | What waits for you: drop a held message | story:live |
| `huddle reject --all` | Drop every held message: lane messages | lane messages |
| `huddle listen` | No screen: agents and scripts (an agent without Huddle's tools waits for a message) | - |
| `huddle listen --as` | No screen: agents and scripts | - |
| `huddle listen --wait` | No screen: agents and scripts | - |
| `huddle status` | No screen: agents and scripts (an agent says what it is doing; the day shows it) | - |
| `huddle status --name` | No screen: agents and scripts | - |

### Sessions, joining, live

| Key | Where on the page, or why no screen | Checked |
|---|---|---|
| `huddle watch` | The project day: each session as it runs, what it changed | `day = Running now` |
| `huddle watch --project` | The project day: one project at a time | `day = acme/api` |
| `huddle watch --person` | Team: a teammate, The days since the team began, in your projects | `person = The days since the team began, in your projects` |
| `huddle watch --since` | The day; This week; Earlier | `day = Earlier` |
| `huddle watch --json` | No screen: agents and scripts | - |
| `huddle watch --once` | No screen: agents and scripts | - |
| `huddle digest` | What a day or a week came to (`sum.js`, from `GET /api/sum`): the project day, Before today, Last week or Yesterday or a day of the last eight; Team, Last week | `day > Last week = What changed most` |
| `huddle digest --since` | What it came to: Which days (Today, Yesterday, This week, Last week), the day or week before and after, a day of the week, All of the week | `day > Last week > The week before = The week after` |
| `huddle digest --project` | What it came to: Of what (each project, all projects, each person) | `day > Last week = in api` |
| `huddle digest --person` | What it came to for one person across the projects you share: Team, a teammate, their last week; or Of what, a person | `person > bob’s last week = for bob` |
| `huddle digest --json` | No screen: agents and scripts | - |
| `huddle host` | Host a session that is not live: lane sessions | lane sessions |
| `huddle host --json` | No screen: agents and scripts | - |
| `huddle join-session` | A teammate's live session: Join | story:live |
| `huddle join-session --web` | A teammate's live session: Join (the page is the web join) | story:live |
| `huddle join-session --json` | No screen: agents and scripts | - |
| `huddle turn` | A guest's waiting suggestion in a session that is not live: lane sessions | lane sessions |
| `huddle ignore` | Drop a guest's suggestion in a session that is not live: lane sessions | lane sessions |
| `huddle pass` | A live session: Let drive (through Huddle's window) | story:live |
| `huddle pass --direct` | Driving a session that is not live: lane sessions | lane sessions |
| `huddle pass --for` | How long a guest drives: lane sessions | lane sessions |
| `huddle pass --session` | A live session's own Let drive | story:live |
| `huddle pass --json` | No screen: agents and scripts | - |
| `huddle take` | A live session: take the wheel back | story:live |
| `huddle take --revoke` | A live session: take the wheel and the rights back | story:live |
| `huddle take --session` | A live session's own take back | story:live |
| `huddle resume` | Clear the halt after a take-back, in a session that is not live: lane sessions | lane sessions |
| `huddle resume --session` | lane sessions | lane sessions |
| `huddle live` | One of your sessions that ended or closed: Go live; a new one: New session, Start it | `day = Start it` |
| `huddle live --json` | No screen: agents and scripts | - |
| `huddle live --from-now` | Go live: whether people who join see it from its start (New session: Live from the start) | `day = Live from the start` |
| `huddle live status` | The day: each live session; processes a restart left: lane sessions | lane sessions |
| `huddle live end` | A live session: end it | story:live |
| `huddle live stop` | A live session: stop the turn | story:live |
| `huddle live allow` | A live session: allow what it asks (bound page) | story:live |
| `huddle live allow --choice` | A live session: each choice it offers | story:live |
| `huddle live allow --session` | A live session's own question | story:live |
| `huddle live deny` | A live session: deny | story:live |
| `huddle live deny --session` | A live session's own question | story:live |
| `huddle live send` | A live session: write the next prompt | story:live |
| `huddle live send --session` | A live session's own prompt box | story:live |
| `huddle page` | The page itself (the app entry opens it) | `day = New session` |
| `huddle page --print` | No screen: agents and scripts (and a server whose page is opened from elsewhere) | - |
| `huddle page --font-licence` | This computer: Network, storage, Read the licence | `more = Read the licence` |
| `huddle page --app` | No screen: installing (what the app entry runs) | - |
| `huddle history` | This computer: Network, storage, What this computer keeps | `more = What this computer keeps` |
| `huddle history --json` | No screen: agents and scripts | - |
| `huddle history clear` | This computer: Network, storage, Delete them now | `more = Delete them now` |
| `huddle history view` | No screen: what the page itself reads (agents and scripts) | - |
| `huddle history view --session` | No screen: agents and scripts | - |
| `huddle history view --since` | No screen: agents and scripts | - |
| `huddle history act` | No screen: what the page itself does (agents and scripts) | - |

### This computer: setup, problems

| Key | Where on the page, or why no screen | Checked |
|---|---|---|
| `huddle setup` | This computer: Agents on this computer, Connect (through Huddle's window) | `computer = Connect` |
| `huddle setup --dry-run` | Connect: Huddle's window lists each file it changes before anything changes | story:team |
| `huddle setup --remove` | This computer: Take Huddle off this computer | `computer = Take Huddle off this computer` |
| `huddle setup --no-service` | This computer: whether Huddle starts by itself when you log in | `computer = Huddle does not start by itself when you log in.` |
| `huddle setup --app` | No screen: installing (puts the app entry in place) | - |
| `huddle folder` | This computer: Keep a folder off; a folder kept off: let it on again (through Huddle's window) | `computer = Keep a folder off` |
| `huddle doctor` | This computer: Health; See every check | `health = Checked ` |
| `huddle doctor --report` | Health: See every check, Save the report | `health > See every check = Save the report` |
| `huddle doctor --peer` | Health: See every check, Try to reach a teammate's computers | `health > See every check = Try to reach` |
| `huddle doctor --relay` | This computer: Network, Change, Test it | `more = cannot reach each other directly` |
| `huddle stop` | No screen: installing (a new version starts when Huddle starts again); when Huddle stops, the page says so and starts it again from its own button | - |
| `huddle daemon` | No screen: agents and scripts (the background service runs it) | - |
| `huddle daemon --service` | No screen: installing (the service manager runs it) | - |
| `huddle daemon --after` | No screen: installing (a restart hands over to the next daemon) | - |
| `huddle statusline` | No screen: agents and scripts (Claude Code's status line) | - |
| `huddle mcp` | No screen: agents and scripts | - |
| `huddle bridge` | No screen: agents and scripts | - |
| `huddle hook` | No screen: agents and scripts | - |
| `huddle hook --session` | No screen: agents and scripts | - |
| `huddle hook --state` | No screen: agents and scripts | - |
| `huddle hook --doing` | No screen: agents and scripts | - |
| `huddle gate-hook` | No screen: agents and scripts | - |
| `huddle gate-hook --budget` | No screen: agents and scripts | - |
| `huddle antigravity-sidecar` | No screen: agents and scripts | - |
| `huddle tray` | No screen: installing (the menu bar icon the background service starts on macOS) | - |
| `huddle fake-claude-session` | No screen: agents and scripts (debug builds, for tests) | - |
| `huddle fake-claude-session --session-id` | No screen: agents and scripts (debug builds) | - |
| `huddle fake-claude-session --cwd` | No screen: agents and scripts (debug builds) | - |
| `huddle fake-claude-session --log` | No screen: agents and scripts (debug builds) | - |
| `huddle fake-claude-session --step-ms` | No screen: agents and scripts (debug builds) | - |
| `huddle fake-claude-stream` | No screen: agents and scripts (debug builds, for tests) | - |

## Settings (config.toml)

| Key | Where on the page, or why no screen | Checked |
|---|---|---|
| `config: person` | Start: Your name | `start = Your name` |
| `config: machine` | This computer: its name, at the top; taken when it starts or joins a team | `computer = This computer, a Linux computer` |
| `config: share_paths` | This computer: Teammates see the last folder (or the whole path) | `computer = Teammates see the last folder` |
| `config: share_unmanaged` | Network, storage: What teammates see, sessions started without Huddle | `more = sessions started without Huddle` |
| `config: lan` | Network, storage: What teammates see, looks for teammates on this local network | `more = Huddle looks for teammates on this local network.` |
| `config: tray` | This computer: the menu bar icon (macOS only, shown there) | `computer = Agents on this computer` |
| `config: reason` | No screen: agents and scripts (Reason's own sessions, listed to agents) | - |
| `config: auto_update` | No screen: installing (new versions) | - |
| `config: port` | Network, storage: Teammates reach this computer on any free port, Choose a port | `more = Choose a port` |
| `config: debug_log` | Network, storage: A debug log is not written | `more = A debug log is not written.` |
| `config: inbound.default` | This computer: Messages from teammates' agents to yours are delivered | `computer = Messages from teammates` |
| `config: inbound.people.NAME` | Team: a teammate, Messages from bob's agents | `person = Messages from bob` |
| `config: folders.PATH` | This computer: Keep a folder off | `computer = Keep a folder off` |
| `config: activity.capture` | Network, storage: What your sessions do is shown to people who may see the session | `more = What your sessions do` |
| `config: activity.keep_days` | Network, storage: What sessions did, days | `more = What sessions did:` |
| `config: activity.max_events` | Network, storage: What sessions did, at most events | `more = events.` |
| `config: activity.overlap_minutes` | Network, storage: Two sessions are changing the same file when they touch it within minutes | `more = Two sessions are changing the same file` |
| `config: grants.max_hours` | This computer: Access you give lasts at most hours | `computer = Access you give lasts at most` |
| `config: history.keep_days` | Network, storage: The turns of sessions you were in, days | `more = The turns of sessions you were in:` |
| `config: web.origin` | No screen: server (a workspace's address, set by `huddle up`) | - |
| `config: web.port` | No screen: server (a workspace's forwarded port, set by `huddle up`) | - |
| `config: screen` | No screen: server (a computer with no screen confirms nothing; the page then says so at the top) | - |

## The guided setup, question by question

| Question | Where on the page | Checked |
|---|---|---|
| Start a new team, or join one? | Start: Start a team, Join a team | `start = Join a team` |
| What should teammates call you? | Start: Your name | `start = Your name` |
| Name your team | Start: Team name | `start > Start a team = Team name` |
| Paste the team link (and its check) | Start: Join a team, Team link or four words, Read it | `start > Join a team = Team link or four words` |
| Already in another team: leave it and join this one? | Start: A computer is in one team at a time, Join a team instead | story:team |
| Name taken: pick another | Start: That name cannot be used | story:team |
| Which agents should be on Huddle? | This computer: Agents on this computer, Connect | `computer = Connect` |
| Keep Huddle running in the background? | This computer: Huddle starts by itself when you log in, or not | `computer = when you log in` |
| When a teammate's agent messages one of yours: deliver or hold | This computer: Messages from teammates' agents | `computer = Messages from teammates` |
| Show teammates your full working directories? | This computer: Teammates see the last folder | `computer = Teammates see the last folder` |
| Show Huddle in the menu bar? (macOS) | This computer: the menu bar icon, on a Mac | `computer = Agents on this computer` |
| Invite: friends (a link) or another machine of mine (words) | Team: Invite someone | `invite = Another computer of yours` |
| The link put on the clipboard | Team: Invite someone, Copy the link | `invite = Copy the link` |

## Screens and states the page needs (the map of phase 9)

| Screen or state | Where on the page | Checked |
|---|---|---|
| Start, empty: Start a team or Join a team; your name | Start | `start = Start a team` |
| Start a team: name; working; done, then invite | Start: Start the team | story:team |
| Join: a link or four words; the team it names; working; refused; done | Start: Join a team | story:team |
| Huddle restarting after start or join: waiting; back; could not come back | Start: Huddle is starting again; Huddle did not come back | story:team |
| Invite: team link with Copy; replace the link | Team: Invite someone | `invite = Make a new link` |
| Invite: four words for a friend, with hours | Team: Invite someone, Make four words | `invite = Make four words` |
| Invite: words for another computer of yours (window, then words, hours) | Team: Invite someone, Another computer of yours | `invite = Make the words` |
| Team: people, machines, online, how reached, offline since, keys compared or not | Team; a teammate, Computers | `person = Online, directly. Words compared.` |
| Team: remove a person or machine (are you sure, then Huddle's window); leave (are you sure); back to Start | Team: a teammate; This computer: Leave acme | `person = Take bob out of acme` |
| Keys: the 12 words, both people's machines, window code, compared, changed since, forget | Team: Compare words; a teammate | story:team |
| Projects: list; empty | The day: one project at a time; New project | `day = New project` |
| Projects: create, with repositories seen here, typed, or every session | New project | `newproj = Its repositories` |
| One project: members, admins, repositories, machines not in yet; changes; archive | The project beside its day: lane rights | lane rights |
| Rights: given and got, give with length and scope, take back, drop, ended today | Team: a teammate, bob may: lane rights | lane rights |
| Approvals: waiting for you; your sessions' requests; refuse with a note | What waits for you: lane rights | lane rights |
| Gate per project; gate on this computer | Each project's rules: lane rights | lane rights |
| The record: log, export (download) | This computer: The record of approvals | `record = Save a copy` |
| Agents: found and wired, found and not, not found; changes; apply; done with notes | This computer: Agents on this computer | `computer = Not found here` |
| Background service: on or off | This computer: when you log in | `computer = when you log in` |
| Remove Huddle from this computer (are you sure) | This computer: Take Huddle off this computer | `computer = Take Huddle off this computer` |
| Settings: delivery, default and per person | This computer; Team, a teammate | `person = Messages from bob` |
| Settings: sharing (paths, sessions without Huddle, local network, activity, folders) | This computer; Network, storage | `more = What teammates see` |
| Settings: keeping (activity days and events, overlap minutes, history days, delete now) | Network, storage: What this computer keeps | `more = Delete them now` |
| Settings: rights, longest grant | This computer: Access you give lasts at most | `computer = Access you give lasts at most` |
| Settings: network (relay, port, debug log; menu bar icon) | Network, storage: Network | `more = Choose a port` |
| Settings: each change saved; window code; Huddle restarting | This computer | story:team |
| Sessions: start a new Claude Code session in a folder | The day: New session, Start it | `day = Start it` |
| Sessions: resume after a take-back | lane sessions | lane sessions |
| Sessions: host a session that is not live; a waiting suggestion with Copy and Drop | lane sessions | lane sessions |
| Sessions: send to several, pop-up on the person's screen, don't wake it | lane messages | lane messages |
| Sessions: processes a restart left | lane sessions | lane sessions |
| Sessions: a day or week summary (digest) | What it came to: the loom of a day or a week, reached from the project day's Before today | `day > Last week = What changed most` |
| Doctor: each check with ok, problem, unknown and what to do | This computer: Health, See every check | `health > See every check = Every check` |
| Doctor: dial a person now; test a relay; save the report | Health: Try to reach; Network: Test it; Save the report | `health > See every check = Save the report` |
| The page cannot open (Huddle will not start) | No screen: installing (the app entry says so, not the page) | - |
| Huddle on this computer has stopped, with a way back that is not a terminal | Every place: the stopped page starts Huddle again | story:team |
| The window cannot be shown here: say why and what to do | Every place: a line at the top, and each action that needs the window marked | story:team |
| About: version, the fonts' licence | Network, storage: Huddle 0.1.0, Read the licence | `more = Read the licence` |
