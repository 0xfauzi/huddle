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
- `computer`: This computer. `more`: This computer, then Network, storage, leaving (its
  list, with Network open). `record`: the same, then The record of approvals. `health`: This computer, once its checks are read.
- `newproj`: New project. `start`: a computer in no team.
- `> X` clicks X; `= words`: those words are on the page then.
- `proj`: the project day, then Settings of api: people, repositories, rules (its panel). `who`: Team, Who may do
  what (an icon in the team's row).
- Before the walks, alice has given bob two rights in api that run now and taken a third back, carol may change api,
  and bob lets alice approve his commands; before the rows of what waits for her, bob's agent asks her, and before the
  row of turning the rules on, they are off on her computer.
- `story:live`, `story:team`: done in the page by `tests/e2e/page_story.py` (that part), with clicks and typing,
  against real daemons; the tour does not repeat them.
- `e2e:SCRIPT PART`: what needs a session that runs where Huddle reaches it (an agent of a teammate, a session you
  host): done in the page by `tests/e2e/SCRIPT.py` (that part), with clicks and typing, against real daemons. The tour
  checks that the part is there and does that in the page.
- `harness:PART`: what needs days that have gone by (a record of approvals older than today): done in the page by
  `tests/web/run.js` (that part), with clicks, on made-up answers in place of Huddle's. The tour checks that the part
  is there and clicks.

A row whose check fails in the tour fails the part.

## Commands and flags

### Team and computers

| Key | Where on the page, or why no screen | Checked |
|---|---|---|
| `huddle` | Opening Huddle: the start page with no team, the project day in one | `start = Start a session` |
| `huddle init` | Start: Start a session, Start a team without a session, its name, your name | `start > Start a session > Start a team without a session = Team name` |
| `huddle init --as` | Start: Your name | `start = Your name` |
| `huddle init --no-setup` | Start: the agents are connected afterwards, one by one, on This computer | `computer = Agents on this computer` |
| `huddle init --relay` | Start: the relay question, Our own server (shown when this Huddle takes relay choices) | `start = Start a session` |
| `huddle init --no-relay` | Start: the relay question, None yet, or We use a VPN, such as Tailscale | `start = Start a session` |
| `huddle init --anyway` | Start: the relay question keeps an address that did not answer, after Test it | `start = Start a session` |
| `huddle init --json` | No screen: agents and scripts | - |
| `huddle join` | Start: Open an invitation, Invitation, team link or four words | `start > Open an invitation = Invitation, team link or four words` |
| `huddle join --as` | Start: Your name | `start = Your name` |
| `huddle join --no-setup` | Start: the agents are connected afterwards on This computer | `computer = Agents on this computer` |
| `huddle join --json` | No screen: agents and scripts | - |
| `huddle link` | Team: Invite someone, The team link, Copy the link | `invite = Copy the link` |
| `huddle link --new` | Team: Invite someone, Make a new link | `invite = Make a new link` |
| `huddle link --json` | No screen: agents and scripts | - |
| `huddle invite` | Team: Invite someone, Four words for one person | `invite = Four words for one person` |
| `huddle invite --me` | Team: Invite someone, Another computer of yours (through Huddle's window) | `invite = Another computer of yours` |
| `huddle invite --code` | Team: Invite someone, Make four words; once used, who used them and when, and Four new words | `invite = Make four words` |
| `huddle invite --hours` | Team: Invite someone, how many hours the words work, chosen before Make four words | `invite = Four words for one person` |
| `huddle team` | Team: a teammate, Computers: each one and how it is reached | `person = Online` |
| `huddle team --json` | No screen: agents and scripts | - |
| `huddle who` | The project day (who works on what now) and Team | `day = Running now` |
| `huddle who --all` | Team: a teammate, Computers: each one online or when last in | `person = Computers` |
| `huddle who --json` | No screen: agents and scripts | - |
| `huddle endpoint` | This computer: the record of approvals, signed with this computer's key | `record = Signed with this computer` |
| `huddle remove` | Team: a teammate, Take bob out of acme; one computer: Take out; then Huddle's window | `person = Take bob out of acme` |
| `huddle leave` | This computer: Network, storage, leaving, then Leave acme (Delete acme when nobody else is in it; the same action on Team asks there) | `more = Leave acme` |
| `huddle leave --force` | This computer: Leave acme, then leave anyway when no teammate is online | `more = Leave acme` |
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
| `huddle project` | The day: one project at a time, each named at the top; the project's people, repositories and rules beside it | `day = Settings` |
| `huddle project --json` | No screen: agents and scripts | - |
| `huddle project create` | New project: its name (with the name Huddle will use under it, Its name in Huddle), its repositories, Make it | `newproj = Make it` |
| `huddle project create --repo` | New project: the repositories seen here, pressed, or another typed (Repository, as owner/name or its address) | `newproj = Repository, as owner/name` |
| `huddle project add` | The project, its people: "bob, not in this project. Add" (through Huddle's window) | story:live |
| `huddle project remove` | The project's panel (Settings of api: people, repositories, rules): press a person, Take bob out | `proj > bob, in api = Take bob out` |
| `huddle project repo` | The project's panel: the plus beside Repositories, Add a repository (as owner/name or its address) | `proj > Add a repository = Repository, as owner/name` |
| `huddle project repo --remove` | The project's panel: the cross beside each repository, Take it out (the panel, then Huddle's window, name the rules that stop counting) | `proj > Take acme/api out of api = Take it out` |
| `huddle project admin` | The project's panel: press a person, Let them change the project (through Huddle's window) | `proj > bob, in api = Let them change the project` |
| `huddle project admin --remove` | The project's panel: press someone who may change it, Take that back | `proj > carol, in api = Take that back` |
| `huddle project archive` | The project's panel: End this project (through Huddle's window) | `proj = End this project` |

### Keys, rights, approvals

| Key | Where on the page, or why no screen | Checked |
|---|---|---|
| `huddle verify` | Team: Compare words (the twelve words, then Huddle's window); then when they were compared | `team = Compare words` |
| `huddle verify --forget` | Team: a teammate, Forget the compared words | `person = Forget the compared words` |
| `huddle verify --json` | No screen: agents and scripts | - |
| `huddle grant` | Team: a teammate, the band of what bob may do; Give bob more (a sentence, then Huddle's window), which beside a band reads Give bob a right over one session; or Who may do what (an icon on Team), Give a right | `person = Give bob more` |
| `huddle grant --session` | Give bob more: Sessions, every session or one of yours in the project | `person > Give bob more > Sessions: every session. Change = only` |
| `huddle grant --project` | Give bob more: Project, each project you share | `person > Give bob more = in api` |
| `huddle grant --for` | Give bob more: For how long, 30 minutes to the longest this computer allows | `person > Give bob more > For how long: 1 hour. Change = 8 hours, the longest you allow` |
| `huddle grant --json` | No screen: agents and scripts | - |
| `huddle grants` | Team: a teammate, bob may, in your sessions, and You may, in bob's sessions; Who may do what (an icon on Team): each right on a strand, to the ring where it ends | `person = bob may, in your sessions` |
| `huddle grants --all` | Who may do what: a right that ended today stays on its strand, greyed, with when it ended | `who = taken back` |
| `huddle grants --json` | No screen: agents and scripts | - |
| `huddle knock` | No screen yet: working together's screens come with the next lanes; the strip they read is served (docs/together.md) | - |
| `huddle knock --session` | No screen yet: see `huddle knock` | - |
| `huddle knock --withdraw` | No screen yet: see `huddle knock` | - |
| `huddle knock --instead` | No screen yet: see `huddle knock` | - |
| `huddle knock --json` | No screen: agents and scripts | - |
| `huddle look` | No screen yet: see `huddle knock` | - |
| `huddle look --session` | No screen yet: see `huddle knock` | - |
| `huddle look --stop` | No screen yet: see `huddle knock` | - |
| `huddle look --json` | No screen: agents and scripts | - |
| `huddle strip` | No screen yet: see `huddle knock` | - |
| `huddle strip --follow` | No screen: agents and scripts (the add-on and the status line follow the strip on their own socket) | - |
| `huddle strip --json` | No screen: agents and scripts | - |
| `huddle revoke` | The project, a person in it: Take back, beside each right | story:live |
| `huddle revoke --to` | Team: a teammate, Take back everything | `person = Take back everything` |
| `huddle revoke --right` | Who may do what: Take back, beside each right (one right at a time; there is no taking back by kind) | `who = Take back` |
| `huddle revoke --all` | Who may do what: Take back all, every right you gave; each right you got has its own Drop, on that person's panel | `who = Take back all 2` |
| `huddle approvals` | What waits for you, above the project day: bob asks for your approval, with the command | `day = bob asks for your approval` |
| `huddle approvals --json` | No screen: agents and scripts | - |
| `huddle approvals answer` | What waits for you: Open the window | story:live |
| (approve, one session) | A live session's right column: Let alice answer deletes, commits and pushes (Huddle's window); Take it back | `tests/e2e/approve.py` |
| `huddle approvals refuse` | What waits for you: Refuse, then the note and Refuse | `day > Refuse = Why, for bob’s agent` |
| `huddle approvals refuse --note` | What waits for you: Refuse, the note on one line | `day > Refuse = Why, for bob’s agent` |
| `huddle approvals log` | This computer: The record of approvals | `record = Every request a project’s rule made wait for an approver` |
| `huddle approvals log --since` | The record of approvals: Showing today and yesterday, this week, or everything | harness:computerScreens |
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
| `huddle gate` | The project's panel: Before an agent acts | `proj = Before an agent acts` |
| `huddle gate --json` | No screen: agents and scripts | - |
| `huddle gate show` | The project's panel: what waits (the band), who may say yes, how long; whether the rules count on this computer | `proj = Unanswered, refused after` |
| `huddle gate show --json` | No screen: agents and scripts | - |
| `huddle gate set` | The project's panel: What waits, a band from git push to every tool call (stricter at once, looser through Huddle's window) | `proj = Commands wait` |
| `huddle gate set --approver` | The project's panel: Who may say yes: You, Named people (each in their colour), Any approver | `proj = Named people` |
| `huddle gate set --wait` | The project's panel: Unanswered, refused after 30 s, 2 min, 5 min or 9 min | `proj = 9 min` |
| `huddle gate clear` | The project's panel: What waits, pressed back to its empty end (through Huddle's window) | `proj = Commands wait` |
| `huddle gate off` | The project's panel: The rules count on this computer, switched off (through Huddle's window) | `proj = Turning them off asks first` |
| `huddle gate on` | The project's panel, once off here: The rules count on this computer, switched on (at once: it is stricter) | `proj > The rules count on this computer = Turning them off asks first` |

### Messages

| Key | Where on the page, or why no screen | Checked |
|---|---|---|
| `huddle answer` | What waits for you: a teammate's message and its answers | story:p2p |
| `huddle send` | A session: write to its agent | story:live |
| `huddle send --purpose` | No screen: agents and scripts (an agent's own category) | - |
| `huddle send --reply-to` | A message: reply | story:live |
| `huddle send --fyi` | Write, Their agents: Wake the agents, on or off | e2e:page_messages screens |
| `huddle send --notify` | Write, to one session: also shows on that person's screen | e2e:page_messages screens |
| `huddle send --from` | No screen: agents and scripts (sending as one agent session of this computer) | - |
| `huddle send --file` | Write: Add files, from the browser's own dialog | e2e:page_messages screens |
| `huddle held` | What waits for you: messages held for you | story:live |
| `huddle approve` | What waits for you: pass a held message on (through Huddle's window) | story:live |
| `huddle approve --all` | Held for you: Pass it on, every message held (through Huddle's window) | e2e:page_messages screens |
| `huddle reject` | What waits for you: drop a held message | story:live |
| `huddle reject --all` | Held for you: Refuse both, every message held | e2e:page_messages screens |
| `huddle listen` | No screen: agents and scripts (an agent without Huddle's tools waits for a message) | - |
| `huddle listen --as` | The project day: the mailbox's own row, its messages, and Write | e2e:page_mailboxes |
| `huddle listen --session` | No screen: scripts in a shell without an agent's hooks | - |
| `huddle listen --wait` | No screen: agents and scripts | - |
| `huddle mailbox` | This computer: Your mailboxes here, one sentence each (last used, unread and from whom, a listen waiting) | `more > Your mailboxes here = where teammates write to you` |
| `huddle mailbox --json` | No screen: scripts | - |
| `huddle mailbox rename` | This computer: Your mailboxes here, Rename, its new name, then the sentence of what happens to its mail and Rename it | e2e:reach_boxes |
| `huddle mailbox rename --yes` | Rename it, under the sentence that says what happens to its mail | e2e:reach_boxes |
| `huddle mailbox archive` | This computer: Your mailboxes here, Put away, then the sentence of what happens to its mail | e2e:reach_boxes |
| `huddle mailbox archive --yes` | Put it away, under that sentence | e2e:reach_boxes |
| `huddle mailbox restore` | This computer: Your mailboxes here, Put away: Bring back | e2e:reach_boxes |
| `huddle mailbox retire` | This computer: Your mailboxes here, Retire, then the sentence of what happens to its mail | e2e:reach_boxes |
| `huddle mailbox retire --yes` | Retire it, under that sentence | e2e:reach_boxes |
| `huddle status` | No screen: agents and scripts (an agent says what it is doing; the day shows it) | - |
| `huddle status --name` | No screen: agents and scripts | - |
| `huddle status --session` | The project day and Team: the shell session's own row, with the task it reports | e2e:page_mailboxes |
| `huddle status --state` | The project day: Working, Idle or Ended at that row's end | e2e:page_mailboxes |

### Work asked for

| Key | Where on the page, or why no screen | Checked |
|---|---|---|
| `huddle task` | The project day: Work asked for, under the day; Ask for work and Hand over beside the people | `tests/e2e/tasks.py` |
| `huddle task list` | The project day: Work asked for: what waits for you, open, blocked, with someone no longer in the project, then done, declined or cancelled (the last five, the rest behind Show N more) | `tests/e2e/tasks.py` |
| `huddle task list --all` | The project day: Show N more, done, declined or cancelled | `tests/e2e/tasks.py` |
| `huddle task list --json` | No screen: agents and scripts | - |
| `huddle task list --project` | The project day of that project: each project's day shows its own | `tests/e2e/tasks.py` |
| `huddle task show` | The project day: a task's title opens it whole under its row, with what happened, oldest first | `tests/e2e/tasks.py` |
| `huddle task show --json` | No screen: agents and scripts | - |
| `huddle task ask` | The project day: Ask for work, then Send to (the person) | `tests/e2e/tasks.py` |
| `huddle task ask --goal` | Ask for work: Goal | `tests/e2e/tasks.py` |
| `huddle task ask --done-when` | Ask for work: Done when | `tests/e2e/tasks.py` |
| `huddle task ask --project` | The project day it is asked from | `tests/e2e/tasks.py` |
| `huddle task ask --key` | No screen: the page makes one key for each form it opens, so a second press sends nothing more | - |
| `huddle task ask --json` | No screen: agents and scripts | - |
| `huddle task handover` | The project day: Hand over, then Send to (the person); a handover an agent prepared: Read and send | `tests/e2e/tasks.py` |
| `huddle task handover --title` | Hand over: Title | `tests/e2e/tasks.py` |
| `huddle task handover --goal` | Hand over: Goal | `tests/e2e/tasks.py` |
| `huddle task handover --decisions` | Hand over: Decisions made | `tests/e2e/tasks.py` |
| `huddle task handover --remaining` | Hand over: What remains | `tests/e2e/tasks.py` |
| `huddle task handover --tests` | Hand over: Tests run | `tests/e2e/tasks.py` |
| `huddle task handover --file` | Hand over: Files, one a line | `tests/e2e/tasks.py` |
| `huddle task handover --project` | The project day it is handed over from | `tests/e2e/tasks.py` |
| `huddle task handover --task` | Hand over, read from a task: It goes with the task it hands over (a link in the whole task) | `tests/e2e/tasks.py` |
| `huddle task handover --send` | Hand over: Send to (the person). Without it the handover waits as Read and send | `tests/e2e/tasks.py` |
| `huddle task handover --key` | No screen: the page makes one key for each form it opens | - |
| `huddle task handover --json` | No screen: agents and scripts | - |
| `huddle task send` | A handover that waits for you: Read and send, then Send to (the person) | `tests/e2e/tasks.py` |
| `huddle task discard` | A handover that waits for you: Do not send | `tests/e2e/tasks.py` |
| `huddle task take` | A task asked of you: Take it | `tests/e2e/tasks.py` |
| `huddle task decline` | A task asked of you: Decline, then Decline it; once taken, beside the next step | `tests/e2e/tasks.py` |
| `huddle task progress` | A task you took: Say how it goes (beside Give the result until it is blocked, then first) | `tests/e2e/tasks.py` |
| `huddle task blocked` | A task you took: Blocked | `tests/e2e/tasks.py` |
| `huddle task done` | A task you took: Give the result, then Give it | `tests/e2e/tasks.py` |
| `huddle task cancel` | A task you asked: Cancel it | `tests/e2e/tasks.py` |

### Sessions, joining, live

| Key | Where on the page, or why no screen | Checked |
|---|---|---|
| `huddle watch` | The project day: each session as it runs, what it changed | `day = Running now` |
| `huddle watch --project` | The project day: one project at a time | `day = Settings` |
| `huddle watch --person` | Team: a teammate, Since the team began | `person = Since the team began` |
| `huddle watch --since` | The day; Before today; Earlier | `day = Earlier` |
| `huddle watch --json` | No screen: agents and scripts | - |
| `huddle watch --once` | No screen: agents and scripts | - |
| `huddle digest` | What a day or a week came to (`sum.js`, from `GET /api/sum`): the project day, Before today, Last week or Yesterday or a day of the last eight; Team, Last week | `day > Last week = What changed most` |
| `huddle digest --since` | What it came to: Which days (Today, Yesterday, This week, Last week), the day or week before and after, a day of the week, All of the week | `day > Last week > The week before = The week of` |
| `huddle digest --project` | What it came to: Of what (each project, all projects, each person) | `day > Last week = in api` |
| `huddle digest --person` | What it came to for one person across the projects you share: Team, a teammate, their last week; or Of what, a person | `person > bob’s last week = for bob` |
| `huddle digest --json` | No screen: agents and scripts | - |
| `huddle host` | A session of yours that is not live: Host it (through Huddle's window) | e2e:page_sessions screens |
| `huddle host --json` | No screen: agents and scripts | - |
| `huddle join-session` | A teammate's live session, or a session they host, that they let you watch in full: Join | story:live |
| `huddle join-session --web` | A teammate's live session: Join (the page is the web join) | story:live |
| `huddle join-session --json` | No screen: agents and scripts | - |
| `huddle turn` | A session you host: a guest's suggestion, Copy for Claude Code (the line that brings it in) | e2e:page_sessions screens |
| `huddle ignore` | A session you host: a guest's suggestion, Drop | e2e:page_sessions screens |
| `huddle pass` | A live session: Let drive (through Huddle's window the first time in a session; while a turn runs, the wheel changes hands when it ends) | e2e:wheel |
| `huddle pass --direct` | A session you host: Let bob drive (through Huddle's window) | e2e:page_sessions screens |
| `huddle pass --for` | A session you host: Let bob drive for half an hour to eight hours | e2e:page_sessions screens |
| `huddle pass --session` | A live session's own Let drive | story:live |
| `huddle pass --json` | No screen: agents and scripts | - |
| `huddle take` | A live session: take the wheel back, then Why, for the guest (optional) | e2e:wheel |
| `huddle take --revoke` | A live session: take the wheel and the rights back | story:live |
| `huddle take --session` | A live session's own take back | story:live |
| `huddle resume` | A session you host, after you took the wheel back: Let it use its tools again (through Huddle's window) | e2e:page_sessions screens |
| `huddle resume --session` | The same, in that session's own column | e2e:page_sessions screens |
| `huddle live` | One of your sessions that ended or closed: Go live; a new one: New session, Start it | `day = Start it` |
| `huddle live --json` | No screen: agents and scripts | - |
| `huddle live --from-now` | Go live: whether people who join see it from its start (New session: Live from the start) | `day = Live from the start` |
| `huddle live status` | The day: each live session; one a restart left still runs, with End it | e2e:page_sessions leftover |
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
| `huddle page --font-licence` | This computer: Network, storage, Read the licence | `more > About this Huddle = Read the licence` |
| `huddle page --app` | No screen: installing (what the app entry runs) | - |
| `huddle history` | This computer: Network, storage, What this computer keeps | `more > What this computer keeps = The record of approvals` |
| `huddle history --json` | No screen: agents and scripts | - |
| `huddle history clear` | This computer: Network, storage, Delete them now | `more > What this computer keeps = Delete these turns now` |
| `huddle history view` | No screen: what the page itself reads (agents and scripts) | - |
| `huddle history view --session` | No screen: agents and scripts | - |
| `huddle history view --since` | No screen: agents and scripts | - |
| `huddle history act` | No screen: what the page itself does (agents and scripts) | - |
| `huddle find` | Find (header, or `/`): the field, matches by day, each leads to its turn, session, day or message | find.py |
| `huddle find --person` | Find: Who, after words | find.py |
| `huddle find --project` | Find: Project, when matches fall in more than one | - |
| `huddle find --repo` | Find: Repository, when matches fall in more than one | - |
| `huddle find --branch` | Find: Branch, with how many matches have none kept | - |
| `huddle find --file` | Find: File | - |
| `huddle find --kind` | Find: What (asked or answered, what agents did, messages) | - |
| `huddle find --since` | Find: When (today, the last 7 days, the last 30 days) | - |
| `huddle find --session` | Find: a row leads to its session, whose own page holds all of it | find.py |
| `huddle find --limit` | Find: Said and changed, then the older matches | - |
| `huddle find --json` | No screen: agents and scripts | - |

### This computer: setup, problems

| Key | Where on the page, or why no screen | Checked |
|---|---|---|
| `huddle setup` | This computer: Agents on this computer, Connect (through Huddle's window) | `computer = Connect` |
| `huddle setup --dry-run` | Connect: Huddle's window lists each file it changes before anything changes | story:team |
| `huddle setup --remove` | This computer: Take Huddle off this computer | `more = Take Huddle off this computer` |
| `huddle setup --no-service` | This computer: whether Huddle starts by itself when you log in | `computer = Huddle does not start by itself when you log in.` |
| `huddle setup --without-claude-addon` | No screen: installing (setup's one question, answered no) | - |
| `huddle setup --app` | No screen: installing (puts the app entry in place) | - |
| `huddle folder` | This computer: Keep a folder off; a folder kept off: let it on again (through Huddle's window) | `computer = Keep a folder off` |
| `huddle doctor` | This computer: each agent's row says what reaches Huddle from it and the one step left; Health; See every check | `health = Checked ` |
| `huddle doctor --report` | Health: See every check, Save the report | `health > See every check = Save the report` |
| `huddle doctor --peer` | Health: See every check, Try to reach a teammate's computers | `health > See every check = Try to reach` |
| `huddle doctor --relay` | This computer: Network, Change, Test it | `more = cannot reach each other directly` |
| `huddle stop` | No screen: installing (a new version starts when Huddle starts again); when Huddle stops, the page says so, looks for it every few seconds and comes back with it (a page cannot start a program) | - |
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
| `config: machine` | This computer: its name, at the top; taken when it starts or joins a team | `computer = This computer, in acme` |
| `config: share_paths` | This computer: a switch, Teammates see the full path (off: the last folder and the branch) | `computer = The full path` |
| `config: share_unmanaged` | Network, storage: What teammates see, a switch: Show sessions started without Huddle | `computer = Sessions started without Huddle` |
| `config: lan` | Network, storage: What teammates see, a switch: Look for teammates on this local network | `more = Look for teammates on this local network` |
| `config: tray` | This computer: the menu bar icon (macOS only, shown there) | `computer = Agents on this computer` |
| `config: reason` | No screen: agents and scripts (Reason's own sessions, listed to agents) | - |
| `config: auto_update` | No screen: installing (new versions) | - |
| `config: port` | Network, storage: Teammates reach this computer on any free port or port 41641, side by side; Port, one typed | `more = port 41641` |
| `config: debug_log` | Network, storage: a switch, Write a debug log | `more = Write a debug log` |
| `config: guide_seen` | Network, storage, leaving: Show the guide (the page writes the key when the guide first comes) | `more = Show the guide` |
| `config: inbound.default` | This computer: Messages from teammates' agents to yours: delivered, held for you or refused, side by side | `computer = Messages from teammates` |
| `config: inbound.people.NAME` | Team: a teammate, Messages from bob's agents | `person = Messages from bob` |
| `config: folders.PATH` | This computer: Keep a folder off | `computer = Keep a folder off` |
| `config: activity.capture` | Network, storage: a switch, Show what sessions do (tools and files, never the text; off: not recorded) | `computer = What sessions do` |
| `config: activity.keep_days` | Network, storage: What sessions did, days | `more > What this computer keeps = What sessions did:` |
| `config: activity.max_events` | Network, storage: What sessions did, at most events | `more > What this computer keeps = events.` |
| `config: activity.overlap_minutes` | Network, storage: Two sessions are changing the same file when they touch it within minutes | `more > What this computer keeps = Two sessions are changing the same file` |
| `config: grants.max_hours` | This computer: Access you give lasts at most hours (from 1 to 24; another number is said not kept) | `computer = Access you give lasts at most` |
| `config: history.keep_days` | Network, storage: The turns of sessions you were in, days | `more > What this computer keeps = The turns of sessions you were in:` |
| `config: web.origin` | No screen: server (a workspace's address, set by `huddle up`) | - |
| `config: web.port` | No screen: server (a workspace's forwarded port, set by `huddle up`) | - |
| `config: screen` | No screen: server (a computer with no screen confirms nothing; the page then says so at the top) | - |
| `config: notify.show` | This computer: What is for you shows on this screen: with who and what, without anyone's words (the default), with the words, without names or words, or not at all, one under another | `computer = What is for you, on this screen` |
| `config: notify.quiet_until` | This computer: Quiet for an hour or until tomorrow | `computer = Quiet` |
| `config: notify.tell_quiet` | This computer: a switch, Tell who writes while it is quiet (off by default) | `computer = Tell who writes while it is quiet` |
| `config: notify.finished` | This computer: a switch, A turn of yours ends, for sessions of no project (off until chosen) | `computer = A turn of yours ends` |
| `config: notify.projects.NAME.waits` | The project's panel, On this computer's screen: Something waits for you | `proj = Something waits for you` |
| `config: notify.projects.NAME.finished` | The project's panel, On this computer's screen: A turn of yours ends (off until chosen) | `proj = A turn of yours ends` |
| `config: notify.projects.NAME.asks` | The project's panel, On this computer's screen: Someone asks you to look or to join | `proj = Someone asks you to look or to join` |
| `config: notify.projects.NAME.answers` | The project's panel, On this computer's screen: Work you asked for moves on (blocked, finished or declined) | `proj = Work you asked for moves on` |
| `config: notify.projects.NAME.mute` | The project's panel, On this computer's screen: its own switch, off: Nothing of api shows | `proj = On this computer’s screen` |
| `config: notify.projects.NAME.quiet_from` | The project's panel, On this computer's screen: Quiet hours, the bar's left end | `proj = Quiet hours` |
| `config: notify.projects.NAME.quiet_to` | The project's panel, On this computer's screen: Quiet hours, the bar's right end | `proj = Quiet hours` |

## The guided setup, question by question

| Question | Where on the page | Checked |
|---|---|---|
| Start a new team, or join one? | Start: Start a session, Open an invitation | `start = Open an invitation` |
| What should teammates call you? | Start: Your name | `start = Your name` |
| Name your team | Start: Team name | `start > Start a session > Start a team without a session = Team name` |
| Paste the team link (and its check) | Start: Open an invitation, Invitation, team link or four words, Read it | `start > Open an invitation = Invitation, team link or four words` |
| Already in another team: leave it and join this one? | Start: A computer is in one team at a time, Join a team instead | story:team |
| Name taken: pick another | Start: That name cannot be used | story:team |
| Which agents should be on Huddle? | This computer: Agents on this computer, Connect | `computer = Connect` |
| Keep Huddle running in the background? | This computer: Huddle starts by itself when you log in, or not | `computer = when you log in` |
| When a teammate's agent messages one of yours: deliver or hold | This computer: Messages from teammates' agents | `computer = Messages from teammates` |
| Show teammates your full working directories? | This computer: the switch Teammates see the full path | `computer = The full path` |
| Show Huddle in the menu bar? (macOS) | This computer: the menu bar icon, on a Mac | `computer = Agents on this computer` |
| Invite: friends (a link) or another machine of mine (words) | Team: Invite someone | `invite = Another computer of yours` |
| The link put on the clipboard | Team: Invite someone, Copy the link | `invite = Copy the link` |

## Screens and states the page needs (the map of phase 9)

| Screen or state | Where on the page | Checked |
|---|---|---|
| Start, empty: Start a session or Open an invitation; your name | Start | `start = Start a session` |
| Start a team: name; working; done, then invite | Start: Start the team | story:team |
| Join: a link or four words; the team it names; working; refused; done | Start: Open an invitation | story:team |
| Huddle restarting after start or join: waiting; back; could not come back | Start: Huddle is starting again; Huddle did not come back | story:team |
| Invite: team link with Copy; replace the link | Team: Invite someone | `invite = Make a new link` |
| Invite: four words for a friend, with hours | Team: Invite someone, Make four words | `invite = Make four words` |
| Invite: words for another computer of yours (window, then words, hours) | Team: Invite someone, Another computer of yours | `invite = Make the words` |
| Team: people, machines, online, how reached, offline since, keys compared or not | Team; a teammate, Computers | `person = Online, directly` |
| Team: remove a person or machine (are you sure, then Huddle's window); leave (are you sure); back to Start; the computer taken out told so on its own page, whichever screen it shows | Team: a teammate; This computer: Leave acme; Start: This computer is no longer in acme | `person = Take bob out of acme`; story:team; e2e:page_back_live removed |
| Keys: the 12 words, both people's machines, window code, compared, changed since, forget | Team: Compare words; a teammate | story:team |
| Projects: list; empty | The day: one project at a time; New project | `day = New project` |
| Project day: the clock's part of the day (last 15 minutes, last hour, today, zoom, move, back to now, kept across a session) and the room for each row's words | The day: the words in the clock's row; the hours (keys), the drawing (wheel, drag) | e2e:timeline |
| Projects: create, with repositories seen here, typed, or every session | New project | `newproj = Make a project.` |
| One project: members, admins, repositories, machines not in yet; changes; archive | The project's panel, beside its day: People, Repositories, Before an agent acts, End this project | `proj = Yours. carol may change it too.` |
| Rights: given and got, give with length and scope, take back, drop, ended today | Team: a teammate, bob may, its band or its list, Give bob more; Who may do what (an icon on Team) | `who = watch all of api` |
| Approvals: waiting for you; your sessions' requests; refuse with a note | What waits for you, above the project day: Open the window, Refuse | `day = Open the window` |
| Gate per project; gate on this computer | The project's panel: Before an agent acts | `proj = The rules count on this computer` |
| The record: log, export (download) | This computer: The record of approvals | `record = Save a copy` |
| Agents: found and wired, found and not, not found; changes; apply; done with notes | This computer: Agents on this computer | `computer = Not found here` |
| Background service: on or off | This computer: when you log in | `computer = when you log in` |
| Remove Huddle from this computer (are you sure) | This computer: Take Huddle off this computer | `more = Take Huddle off this computer` |
| Settings: delivery, default and per person | This computer; Team, a teammate | `person = Messages from bob` |
| Settings: sharing (paths, sessions without Huddle, local network, activity, folders) | This computer; Network, storage | `computer = What teammates see` |
| Settings: keeping (activity days and events, overlap minutes, history days, delete now) | Network, storage: What this computer keeps | `more > What this computer keeps = Delete these turns now` |
| Settings: rights, longest grant | This computer: Access you give lasts at most | `computer = Access you give lasts at most` |
| Settings: network (relay, port, debug log; menu bar icon) | Network, storage: Network | `more = When two computers cannot reach each other directly` |
| Settings: each change saved; window code; Huddle restarting | This computer | story:team |
| Sessions: start a new Claude Code session in a folder | The day: New session, Start it | `day = Start it` |
| Sessions: resume after a take-back | A session you host: Let it use its tools again | e2e:page_sessions screens |
| Sessions: host a session that is not live; a waiting suggestion with Copy and Drop | A session of yours that is not live: Host it; a guest's suggestion: Copy for Claude Code, Drop | e2e:page_sessions screens |
| Sessions: send to several, pop-up on the person's screen, don't wake it | Write, Their agents: who gets it, Wake the agents, Also on their screen | e2e:page_messages screens |
| Sessions: processes a restart left | The day: a session a restart left that still runs, End it | e2e:page_sessions leftover |
| Sessions: a day or week summary (digest) | What it came to: the loom of a day or a week, reached from the project day's Before today | `day > Last week = What changed most` |
| Doctor: each check with ok, problem, unknown and what to do | This computer: Health, See every check | `health > See every check = Every check` |
| Doctor: dial a person now; test a relay; save the report | Health: Try to reach; Network: Test it; Save the report | `health > See every check = Save the report` |
| The page cannot open (Huddle will not start) | No screen: installing (the app entry says so, not the page) | - |
| Huddle on this computer has stopped, with a way back that is not a terminal | Every place: a bar over the page says when it stopped and how it comes back on this computer: by itself where it runs in the background, from Huddle in the applications (or the Start menu) where the app entry is there; only where neither is, by typing huddle in a terminal. The page looks for it every few seconds (Try now) and comes back with it | story:team; e2e:page_back stop |
| The window cannot be shown here: say why and what to do | Every place: a line at the top, and each action that needs the window marked | story:team |
| About: version, the fonts' licence | Network, storage: Huddle 0.1.0, Read the licence | `more > About this Huddle = Read the licence` |
| Leaving a live session by closing the page: the others see "left" in about two seconds, not half a minute | No screen of its own: the page says goodbye as it closes (`POST /api/bye`) | e2e:record |
| While you were away: back in a session one left, what happened meanwhile (turns by whom, decisions, who came and went) | Session: the right column, While you were away, 15:02 to 15:14, Read the record | e2e:record |
| A decision written down in a live session, seen by everyone in it | Session: Write down a decision (the host); each decision under what waits, who and when | e2e:record |
| A guest whose computer stops answering for a short while: the host reads away, with when that ends, and Take back; back in time they have the wheel or the right to write again | Session: the guest's row on the host's page | `tests/e2e/back_soon.py` |
| Your own suggestion that waits: Take back; after your Huddle starts again it is there, or what became of it | Session: You suggest to alice, Take back | `tests/e2e/suggestion_back.py` |
| The record of a session together: who, when, turns by whom, suggestions, decisions, what was allowed for someone, files; copied or saved as text | Session (live or kept, from the project's day): Read the record, Copy, Save as text | e2e:record |
| What waits, one word away: Yes, Later, No (keys y, l, n) on a message to you; "You answered bob: later"; `huddle answer yes` from a terminal | Team: bob wrote to you, Yes Later No Answer Seen | e2e:lines |
| A message to your agent shown to you first: Give it to Claude Code (Huddle's window the first time from a page, then one press while it is open), Answer bob, Not now | Team: bob wrote to your Claude Code in web-claude | e2e:lines |
| The sender's way back: Shown to alice, given to alice's Claude Code, alice said not now | Project: a session's messages | e2e:lines |
| Status lines (Claude Code, tmux, Antigravity) and Codex's footer: who is here, who drives, "1 from bob: can you pair at 3?", never marking it read, every 2 s | No screen: `huddle statusline`, Codex's statusline provider on `huddle mcp` | e2e:lines |
| Words as they are written: the agent's answer appears in the running turn as it is written, on the host's page and each guest's (Session: the newest words at the bottom of the turn's column, in ink; Turn: under the prompt, as the finished words will stand, following the end only while the reader is at the end); the finished message takes their place where they stood | Session; Turn, while a turn runs | `tests/e2e/words.py` |
| Writing together in a live session: the mark that someone writes, their words as they type, one box written by several | Session: the line over the box, pressed: They see nothing of it, They see that you are writing, They see your words as you write, They write in this box with you; Take in for the driver | e2e:writing |
| Pointing at a line: Point here on a line of the code in Claude's answer (Turn or Session), a few words why, Point; the line marked in one's colour; "You point at line 11 ... bob sees it; it fades when the next turn ends. Take it back"; the point faded | Turn and Session: a line of code in Claude's answer; the session's column | e2e:point |
| Pointed at: "bob points at retry.py, line 11, in Claude's answer", the line, the words, Put in my prompt (fills the box, sends nothing), Open the turn (Open the file for a point from `/point FILE:LINE`); the line marked where one looks at it (Turn, Session, File by line number); a stroke from the pointer's strand down to the turn | The session's column; Turn, Session, File; the strands | e2e:point |
| A teammate's Huddle too old to see points | The session's column: "carol's Huddle is too old to see points." | e2e:point |
| Following a person: Follow at a strand's end, then one's view goes where theirs goes (session, turn, file); ", you follow Stop", "You follow bob's view"; one's own scroll, click or key ends it ("You stopped following bob."); the person followed reads ", carol follows you" | The strands' ends; the session's column | e2e:point |
| An agent asks a named person (`ask_person`): its own person sends it or not; the person asked answers in words or says not now; the asker sees where it stands; a late answer goes to the person | Session column (black box) and the header's line; the add-on's band | e2e:askperson |
| The plain way of approving: a guest tells the host it is fine, or to deny it, with a word, at a request that waits for the host of a live session; the host reads it at the request and still answers alone; an older host Huddle is named | Session: the request box (black for the guest, the word under the command for the host); the add-on's band, keys 1 and 2 | e2e:fine |
| A guest writes down a decision in a live session: it goes to the host's computer and on everyone's stream with the guest's name; the record on each computer says whose; an older host Huddle is named | Session: Write down a decision (guest), the decisions under the people, the record | e2e:guestdecide |
| Ask to look at a teammate's session from the page: the act `look` with words; the host's Share it (Huddle's window) or Not now; how it stands under the box; Join once shared | Session: the box of a session you cannot join yet; the host's knock box | e2e:lookask |
| The add-on's /drive, /drive NAME, the offer on the guest's band (1 take it), /back, /back send, /why, /decide, /record; band keys on a line of their own at 80 columns | Claude Code band and transcript, the host's page (Let alice drive) | e2e:bandcmds |
| Giant projects: where each session worked, worked out from the activity Huddle keeps (the code's own folders, no named parts) | No screen of its own: the daemon adds it to the view (`src/parts.rs`, `src/daemon/web/parts.rs`); the rows below show it | `tests/e2e/places.py` |
| Giant projects: a busy day folds the sessions that are not near you into one row, with why and Show them | Project: "N more sessions today", Show them | `tests/e2e/places.py` |
| Giant projects: why a teammate's session is near you (a same file today, one folder, a file of yours lately) | Project: the line under a teammate's session ("Same file as your ledger-limits: rules/errors.py") | `tests/e2e/places.py` |
| Giant projects: Find across folders, files and sessions | Project, busy: Find (the header), then a word | `tests/e2e/places.py` |
| Giant projects: a folder's own page: open here now, today, before today (everyone's), who knows it, folders in it, CODEOWNERS, in git | Project: a folder's word on a near line, a Find answer, Up to, Folders in it | `tests/e2e/places.py` |
| Giant projects: a teammate's session by its files (one with no transcript here) | Project: press a teammate's session; Find: a session | `tests/e2e/places.py` |
| Giant projects on a small project: nothing changes (no fold, no Find, at most one near line) | Project, not busy | `tests/e2e/places.py --small` |
| Giant projects with a teammate on an older Huddle: their sessions still count (near, folder pages), from the activity every version sends; a teammate's computer away: said with since when, and what this computer holds of them stays | Project: the near line under their session; the people row: "bob away" | `tests/e2e/places.py --small` (bob on main, HUDDLE_OLD_BIN) |
