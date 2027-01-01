# Huddle design

> This is how the engine works inside. Huddle is a fork of Reason Network; where this text and the code differ on
> something Reason-specific, the code is right.

A team directory and message bus for coding agents. Any agent (Claude Code, Codex, Command Code, Cursor, Gemini CLI,
opencode, Copilot CLI, Amp, …) on any teammate's machine can see who is working on what, right now, and
message the right session directly: across the LAN or the internet, with no server to host.

Status: M0 to M3 are built and tested on macOS (two machines over iroh; real Claude Code and Codex sessions). M4
is not started.

## Why another one

There are ~15 projects from 2026 that let agents message each other (see [Prior art](#prior-art)). Nearly all
are single-machine, single-person, or Claude-only. The two closest:

- **agentbus**: per-device Rust daemon, peer-to-peer. But peers are your own devices via Tailscale (same
  Tailscale user), and other people are contacts answered by a headless responder, not their live sessions.
- **agents-party**: shared encrypted room for Claude/Cursor/Codex. A room, not a directory, and
  cross-machine needs a hosted or self-hosted server.

What nobody does: **a team directory of live sessions with context** (person, machine, agent, repo,
branch, busy/idle, what it is doing), so an agent can pick the right recipient instead of broadcasting
and hoping. That is the core of this project; messaging is the easy part.

## Concepts

```
team ──< person ──< machine ──< session
vibes    alex        alex-mbp     api-claude   (claude-code, acme/api@feat/auth, busy 2m, "JWT middleware")
                                web-codex    (codex, acme/web@main, idle 14m)
         alice      alice-xps   api-cursor   ...
```

- **Team**: a named group with a membership roster. Joined once per machine with an invite.
- **Person**: a human. Owns one or more machines. Not an address: messages go to agent sessions only.
- **Machine**: one daemon, one iroh key. Identity = `EndpointId` (ed25519 public key).
- **Session**: one live agent conversation. Has a name, agent kind, cwd, repo, branch, status, a one-line
  `doing`, and a delivery tier (below).

### Addresses

| Address | Means |
|---|---|
| `alice/api-cursor` | one session |
| `alice/api-cursor@xps` | that session on machine `xps` (when alice has two sessions of that name) |
| `api-cursor` | a session, when the name is unique in the team |
| `alice/*` | every live session of alice's |
| `repo:acme/api` or `repo:api` | every live session working in that repo |
| `*` | everyone |

The groups (`alice/*`, `repo:`, `*`, with or without `@machine`) are for a person at a terminal: agents message
one session.

Session names default to `<repo-or-dir>-<agent>` (`api-claude`), get `-2`, `-3` on collision, and can be
renamed by the agent.

**A Claude Code chat goes by its title.** Claude Code titles a conversation after its first prompt, after the session
registered. When the directory scan finds that title for a Claude Code session still on its default name, it renames the
session once to `<repo-or-dir>-<the title's first four words>` (`api-fix-the-login-bug`), `-2`, `-3` on collision. Never
a name someone chose (`/rename`, `set_name`, a name asked for at registration, `listen --as`), never another agent's
session, never one that mail went to or from, and never a session remembered from before this was added (the
`settled_names` table). The default name it was told at its start stays its own (the `former` column of `sessions`):
mail to it, from this machine or a teammate's, reaches the renamed session at its new name, no other session gets it,
and the person's other machines hear it is kept. That holds after a daemon restart and while the session is offline,
and the name is forgotten with the session; a session whose name is not kept once it ends gives the old name up for
good when another session takes it. A teammate's machine that delivers mail sent to the old name says where it went, so
the sender's receipt counts the reply from the new name. Its next start or prompt hook tells the agent its new address,
once, also across a restart (`told_renamed`).

**A name stays with its conversation.** Each machine binds a session's name to its key, the id its agent gives the
conversation (`<agent>:<id>`, see Session registration below): one name per key, in the `sessions` table. This holds for
a session the agent identifies and that could be reached: an MCP server connected for it or answered a call for it, a
push channel delivers into it (Claude Code's inbox, `codex queue`, the opencode and pi plugins, Reason), its hooks
handed it mail (Gemini, Copilot, Grok, Cursor, Codex without its binary), it sent or was sent mail, or it is one of the
person's own mailboxes. Once reachable, it stays so for as long as it is remembered. A run only its hooks ever saw,
that no mail reached (a one-shot or headless run without Huddle's tools), couldn't be messaged, so its name
isn't kept, and it doesn't push later sessions to `-2`, `-3`.

- The same conversation coming back (the agent restarted or resumed it, or the daemon restarted) gets its name back,
  with the mail that waited for it, whichever sessions register first.
- While it is offline, its name is **kept**: a new session, on this machine or another of the person's, gets the next
  free name, including when it asks for that one (`listen --as` or a Claude Code title).
- From an identified session, `huddle status --name <name>` can take an ordinary offline conversation's name on
  this computer. The CLI sets `reclaim` on its local `SetStatus` request. A relay retrying a hosted assistant's name
  leaves that flag unset, so the offline owner keeps its name and mail.
  After a reclaim, both conversations' unread mail goes to the new owner. Mail held for approval still needs approval.
  Wake mail is delivered as on registration. FYI mail waits for its next natural pause.
  The former owner gets a free name if it resumes. Live names, names kept on other machines, and permanent mailboxes
  cannot be reclaimed. During the first six hours after daemon startup, the old owner must have been seen live by
  this daemon and gone offline again. Startup grace uses the daemon's monotonic clock so changing the system time
  cannot cut it short. On systems where that clock pauses during sleep, the grace period pauses too.
- The name lapses when its session would be forgotten (below: a day after it was last seen, never in the hours after the
  daemon starts). Then it is free again. The daemon drops that session's unread mail as the sender was told.
  A conversation back after that is a new session.
- A conversation whose name a live session has when it comes back (another of the person's machines gave it out: one
  of an older engine, or one that hadn't heard yet that this machine keeps it) gets a new name, and its waiting mail
  moves to it.
- Another machine's kept names count while it is online or was in the last day: one off longer can't still be keeping
  them.
- The person's own mailboxes (`listen --as <name>`, `terminal`) are kept for good, on their own machine. `listen --as`
  a name that is kept for another session gets the next free one, and the name it asked for as soon as that is free
  again (with the mail from the other). Other `cli` sessions, such as the Reason CLI's one-off ask sessions, are
  sessions like any other: forgotten a day after they were last seen.
- Each machine has its own `terminal`: another machine's never makes it take a suffix. A teammate's machine shows a
  message from it as from `<you>/terminal@<machine>`, so a reply goes back to that machine, and the receipt of a
  message to it names it that way too, so an answer with no `reply_to` matches what was asked. On one of your machines
  that has its own, `<you>/terminal` alone is that one; anywhere else, with two of yours on, it is ambiguous and the
  error names each `@<machine>`, as for any two sessions of one name. An engine from before this shows the message as
  from `<you>/terminal`, and couldn't tell two apart: while any machine in the team may be one (its presence lacks the
  `terminals` feature, or it hasn't been heard from), the second terminal on at once is `terminal-2`, as before. A
  terminal named `terminal` while none was takes the next free name the next time it is used, once one is.
- Names are kept per machine: the same conversation turning up on another machine is a new session there, and mail
  queued for it stays where it was.
- A session whose agent gives it no id (`proc:<pid>`, one per MCP process: DeepSeek Harness, ZCode, and MCP clients
  such as Claude Desktop, Zed or Amp) can't come back, so its name isn't kept: a new session in the same place with the
  same agent takes the stale name and its unread mail, so "tell the api agent X" survives restarts (idea from
  agentbus).

## Projects

This fork adds projects. Upstream shows every session to everyone in the team. Here, being in the team shows nothing:
a session is shown to, and takes messages from, another person's machine only when a project lists the session's
repository and both machines are in that project. The code is in `src/project.rs`; the daemon applies it in
`Shared::for_peer` (what each machine is told), `receive_to` (which messages are taken) and `resolve` (whom an
agent's session reaches).

```sh
huddle project create api            # in a checkout of acme/api: a project listing it, with you as owner
huddle project add api bob carol     # their machines are now told of each other's sessions in acme/api
huddle project repo api acme/web     # one more repository
huddle project admin api bob         # bob may change it too
huddle project remove api carol
huddle project archive api
huddle project                       # list them
```

**What is enforced, and where.**

| Rule | Enforced by |
|---|---|
| A machine is told of a session (name, repository, branch, status, what it is doing) only if a project both machines are in lists the session's repository. Offline names likewise. | The machine the session runs on, when it sends its presence: each connected machine gets its own cut. |
| A message is taken only for a session the sending machine could be told of. Otherwise the answer is the one given for a name nobody has, so sessions outside a sender's projects can't be found by guessing names. | The receiving machine, from the sender's authenticated key. |
| An agent's session reaches a teammate's session only when one project both machines are in covers both sessions' repositories. | The agent's own machine, so an agent in one project isn't a way into another its person is also in. |
| Only a project's admins change it; its owner always can. | Every machine, on each entry's signature. |

A person's own machines always tell each other everything, and a person's own sessions reach each other wherever
they work. A person's mailboxes (`terminal`, `listen --as`) go by the person, not a repository: they are told to, and
take mail from, any machine their machine shares a project with. A person at a terminal reaches whatever their machine
was told of. A project that lists `*` covers every session of its members, including ones outside any repository:
`project create everyone --repo '*'` and adding everybody gives a team upstream's behaviour.

A session's repository is what its own machine reads from the checkout (`owner/name` from the origin remote, else the
directory name) and is matched exactly, without regard to case. A checkout with no origin remote is listed under its
directory name, so add that name to the project if it should count.

**How a project is stored.** A chain of signed entries in the team state, each a whole snapshot (name, repositories,
people, admins) naming the entry it replaces. The state keeps every entry and never replaces one; what a project is
now is computed from all of them, so machines that hold the same entries agree whatever order they arrived in (a test
merges randomly diverged copies in every order). An entry counts only if the machine that signed it was an admin's
under the entry it replaces.

- **People are pinned to machine keys.** A roster name frees up when its holder leaves the team, so a name alone
  could be taken over by a machine a colluding teammate lets in. A key can't. `project add` pins the machines the
  person has then. A machine the person adds later is in without re-adding when one of their machines already in the
  project let it into the team (`invite --me`); otherwise `project` lists it as "not in it yet" and an admin runs
  `project add` again.
- **The owner is final.** The creator's machines may always sign. Where two entries replace the same one, the branch
  with more owner-signed entries wins, then the longer one. So an admin the owner removed can't get back in by
  signing a competing entry, at that point or any earlier one, however they date it.
- **Limits.** Two admins who are not the owner can't lock each other out for certain: of two competing branches with
  no owner entry, the longer wins. An owner's change made on a machine that was out of touch can override admins'
  changes made meanwhile from the same starting point. A removed machine keeps its key, as upstream: it is kept out
  by the connection gate, not by cryptography.

**What projects don't hide.** Every member's machine holds the roster and all project entries (it needs them to check
signatures), so people, machine names, project names, the repositories each lists and who is in each are visible
team-wide. Sessions, their activity and messages are not.

**Other differences from upstream.** The wire protocol names are this fork's own (`tincan-projects/1`), so an
upstream build can't join or connect: it would show its sessions to the whole team. Self-update is off, since
upstream's releases would replace this build with one without projects. Evaluating the projects of a 51-machine team
with 10 projects takes a few milliseconds in a release build (`working_out_the_projects_of_a_full_team_is_quick`
prints it).

## Architecture

```
┌─ machine: alex-mbp ───────────────────────────────────────────┐
│ claude ── huddle mcp ──┐                                       │
│ codex  ── huddle mcp ──┤  unix socket       ┌──────────────┐   │      iroh QUIC (ed25519-authenticated)
│ cursor ── huddle mcp ──┼──────────────────▶ │ Huddle daemon │◀──┼──▶   direct on LAN (mDNS)
│ hooks: huddle hook … ──┘  ~/.huddle/sock     │  SQLite      │   │      hole-punched over internet
│ you:   huddle who/send ──────────────────▶  └──────────────┘   │      relay fallback over HTTPS :443
└───────────────────────────────────────────────────────────────┘
```

The native Hermes path uses the same daemon and peer transport:

```text
Hermes conversation -> profile plugin -> huddle bridge -> local daemon -> peer daemon
                            ^                    |
                            +-- delivery event --+
```

The plugin submits incoming events to the captured conversation's permitted
input queue. It acknowledges accepted queue entries and leaves rejected mail
unread. See the [Hermes guide](integrations/hermes/README.md#bridge-protocol)
for adapter request/reply examples.

One static Rust binary, `huddle`, with
subcommands:

- `huddle daemon`: per machine. Owns the iroh endpoint, roster, directory, mailboxes (SQLite). Started on
  demand by any other subcommand, or installed as a launchd/systemd user service (on Windows, started at logon
  from the user's Run key; there the local socket is a named pipe).
- `huddle mcp`: stdio MCP server spawned by the agent. Thin client of the daemon. **Must handle many
  sessions per process**: Codex, opencode and Cursor share one MCP process across threads/tabs.
- `huddle bridge`: JSON-lines subprocess transport for native adapters. The Hermes plugin starts one per
  conversation, registers its profile-scoped identity and working directory, and uses it for messaging and activity.
  The bridge confines attachment paths and accepts acknowledgements only for messages it gave that session.
- `huddle hook <agent>`: hook handler (status, context injection, stop-continuation, wake).
- `huddle statusline`: Claude Code's status line in a terminal (see "Status line").
- `huddle who | send | listen | status | init | invite | join | setup | doctor`: the CLI. `send` goes out as
  the agent session whose shell runs it, `--from <session>`, or from a plain terminal as `<you>/terminal`;
  `listen --as <name>` waits for the next message to `<you>/<name>`.

Why Rust: iroh 1.x (QUIC dialed by public key, hole punching, HTTPS relays, mDNS) and rmcp (official MCP
SDK) both exist and work today. Zig has neither, which is why agent-rpc's MCP shim had to be TypeScript.

## Network layer (M1)

**Transport: iroh 1.4.** Each daemon is an iroh `Endpoint` with a persistent secret key
(`~/.huddle/machine.key`). Peers are dialed by `EndpointId`, at the direct addresses this machine knows for them,
found on the LAN with `iroh-mdns-address-lookup` (works with no internet), and through the team's own relay if it has
one. Relays only see encrypted QUIC.

**Relays: private, the team's own or none.** The owner's rule: "we want NO public relays. Everything has to stay
private." Huddle contacts no server of iroh/n0, Reason or any other third party, for relaying, for finding addresses
(n0's DNS and pkarr), for checking the network or anything else; only what a person asks for that needs one (an
update from the release page, an agent's own provider). Every endpoint is built from iroh's `presets::Minimal` (no
relay, no address lookup), with:
- *relays*: the team's own relay, or none (`RelayMode::Disabled`). iroh opens a connection to any relay an address
  names, so nothing hands it one that is not the team's: a team link's relay hint is used only if it is the team's
  relay (an older build's link names Reason's or n0's there), and mDNS results lose the relay a neighbour advertises
  (`NoRelays` in `src/net.rs`).
- *name lookups*: this computer's resolver only (`net::private_dns`). iroh's default asks Cloudflare's and Google's DNS
  servers when that one fails, which would tell them which relay the team uses. The only name looked up is the team
  relay's.
- *addresses*: the address book (`src/addrbook.rs`, `addrs.json` in the state folder): where each teammate's machine
  was last reached directly, newest first, at most 8 per machine, dropped after 30 days unseen. It is filled from the
  team link (the inviting machine's addresses: without a relay every one it has, private first, at most 4; with one,
  the private ones), from each connection's direct paths, and from teammates: every presence carries the sender's own
  addresses and those it knows for the team's other machines (`Presence::addrs`; older engines ignore it), taken only
  for machines in the team and never for the receiver itself. Each dial adds them to the teammate's id.

A team's choice, asked when it is started (the guided setup, `huddle init --relay URL | --no-relay`, the daemon's
`CreateTeam` with `relays: {"kind": "own", "url": ...}` or `{"kind": "none"}`; a request with neither is refused, so the
page asks too; `huddle init` without a terminal and without either flag starts with none and says so):
- *its own relay*: Huddle's own, on one of its computers (`huddle relay host`) or on a server it runs (`huddle relay
  serve`, a small cloud instance; see "Huddle's own relay"), or an iroh relay. Checked from this machine before it is
  kept; one that does not answer is refused (`couldn't reach relay ...`) unless kept anyway (`--anyway`,
  `unchecked`), with a warning that until it answers computers connect only directly. A relay sees which computers
  connect to it and when, never what they say.
- *none yet*: computers that reach each other directly: on the same network, or over a VPN.

It lies in the signed team state (the meta's `relay`: `None` is none) and goes with the team link. A team state from
before this has `relay: None`, which meant Reason's relays then and means none now: it loads as it is, and nothing
falls back to a public server. `huddle relay <url> | none` changes it for the whole team; `huddle relay default` (Reason's
relays, before) is refused, saying why. `huddle team` and `huddle doctor` say which relay the team has, and without one
what that means and what to do.

Without a relay, how far it works (checked in `tests/e2e/private.py`, three machines on one computer with mDNS off):
- *joining*: the joiner dials the inviting machine at the link's addresses (and finds it by mDNS on the same network).
  It needs one of them to be reachable from the joiner: the same network, or a VPN address the link carries. The other
  teammates are found through the addresses the machine that let it in passes on.
- *an address change*: a machine whose address changed dials its teammates where they were; the first one it reaches
  learns the new address from the connection and passes it on to the rest. Checked: a machine moved to another UDP port
  is reached again by both others, and, with the third machine stopped, by the remaining one.
- *where it cannot work*: two machines that both changed address while apart, with no third machine that reached
  both, and not on the same network (mDNS), do not find each other again until one of them gets a new team link from
  the other or the team adds a relay. A machine behind a NAT is not reached from outside it: without a relay there is
  no hole punching (iroh starts it over a connection it already has, through a relay), so direct connections across
  the internet work only to a machine with an address others can reach (a VPN, a public address, a forwarded port).
  Not checked here: two computers, a VPN, a NAT.
- *four-word codes*: the code's machine is found only by mDNS, so a code works only on the same local network; without
  local discovery `huddle invite --code` gives the long form.
- *Coder workspaces*: workspaces in one Coder deployment usually share a network (pod or VM addresses), but multicast
  (mDNS) often does not cross between them, so the addresses in the link and those teammates pass on are what connect
  them; a laptop outside that network reaches a workspace only through a relay both can reach (one inside the
  company's network) or a VPN. Not checked in a Coder deployment.

Measured (2026-12-22, `tests/e2e/net_trace.py` around `tests/e2e/live.py claude`: two daemons on one Linux computer,
from start through `init`, `join` and a live Claude Code session with a guest, every process the test started traced
with strace). Without a relay: UDP to the other daemon's address (192.0.2.2, this container's), mDNS
(224.0.0.251:5353) and UPnP discovery of the local router by iroh's port mapper (239.255.255.250:1900), and no DNS
question. With the team's own relay (`iroh-relay` 1.4.1 on this computer, `http://localhost:3340`): the same, plus TCP
to the relay's port, UDP to its address-discovery port (7842) and TCP to port 80 of the relay's host (iroh's captive
portal check), all to the relay's host; no DNS question (`localhost` comes from /etc/hosts; a relay named in DNS is
looked up with this computer's resolver). Neither run contacted anything else. The connect to 10.254.254.254:1 in both is
netdev finding the default route (a UDP connect, which sends nothing). Not measured: macOS, Windows, a relay named in
DNS, an update check (off in tests), agents' own traffic.

That is the "HTTPS and local network, MagicDNS style" requirement with one stack, with the team's own relay as the only
server.

**Huddle's own relay** (`src/relay.rs`, `src/daemon/ownrelay.rs`). The owner: "Huddle should have it's own local
relay", "make it easy to setup a tiny ECS instance to act as a relay", and everything private. One piece of code, built
on iroh's relay service (`iroh-relay`, feature `server`), runs in two places:
- *one of our computers*: inside the daemon (`huddle relay host [--port P] [--address A]`, off by default). It listens
  on TCP P (3340 unless told) on every IPv4 address of the computer, plain http (so anyone on the network path sees
  the team's member list, with its people's and computers' names, and which computers connect). It starts, then this computer reaches
  it at the address teammates will use, then every online teammate's computer whose engine can (presence feature
  `relay-check-v1`) is asked to reach it as a computer of the team (`Wire::RelayCheckAsk`, answered with
  `RelayCheckAnswer`; at most once per 10 s per teammate) and says whether it did and why not. A teammate's computer
  tests only an IP address of the local network, a VPN or loopback, or one it reaches the asking computer at, never a
  name or a server elsewhere, and sends no member list for the test (the relay on the asking computer has it), so a
  teammate cannot have the team's computers contact, or tell the team's names to, a server of its choosing. Only when one did (or
  with `--anyway`) does the team switch to it (`SetRelay`, which restarts the daemons). Otherwise the relay keeps
  running and the person is told what it needs: the TCP port open in this computer's firewall, that a home router
  lets nobody outside in without a forwarded port (across the internet: a VPN, or a computer others reach), and that
  while this computer sleeps or is off the team has no relay and connects only directly. A failed test on a new
  address or port puts back the relay the team was using here. `huddle relay host --off` stops it, and refuses while
  the team still names it (unless `--anyway`). The setting is `own-relay.json` in the state folder; the relay starts
  with the daemon. `huddle relay` says which relay the team uses, whether this computer is on it, and, when it runs
  here, how many computers are connected. The computer that serves it says so in its presence (`Presence::relay_here`,
  the address; older engines ignore it), and each teammate's computer keeps which one that is (`relay-on:<url>` in its
  store), so that while it cannot reach the relay, its page can say the relay runs on that person's computer, also
  after a restart and while that computer is off.
- *alone on a server*: `huddle relay serve --team KEY [--team KEY2 ...] [--listen 0.0.0.0:3340] [--tls-cert PEM
  --tls-key PEM] [--quic-port 7842] [--max-clients 1000] [--rate BYTES_PER_S]`, or the same from `HUDDLE_RELAY_*`
  variables in a container. It reads and writes no file but the certificate (no state folder, no team files, no
  hooks, no daemon), answers `GET /healthz` with `ok` for a load balancer, and stops on SIGTERM or Ctrl-C.

*Who gets in* (the same in both). Two ways were weighed. (a) A shared secret carried in the team state and given to
the relay: every computer ever in the team knows it, so taking one out means a new secret on the server and on every
computer, which the server's operator has to do; several teams on one relay need one secret each and the operator
in the loop for every removal. (b) No secret: the relay is told which teams it serves by a public key, and learns
each team's members from the team's own signed member list. (b) is what is built, because a removal reaches the
relay by itself and several teams share a relay with nothing to keep secret:
- A team's key is the id of the computer that founded it (`huddle relay key`; outside a team, this computer's own,
  which a team it starts will have). The operator lists the keys; nothing else is configured.
- Each computer of a team sends the relay the team's member list (`POST /huddle/roster`, at most 512 KiB): when it
  starts, when the list changes, every 5 minutes while on the relay, and while not on it after 2 s, doubling up to a
  minute (a relay that started again knows nobody until a list comes). The list is the team state without invites,
  the link's secret, projects and sign-in proofs: the founder, the admissions and the member entries, every one
  signed. The relay checks it as a joining computer does (`TeamState::verified`, then `merge`): every entry traces
  back to the founder through computers of the team, newer entries win, so whoever sends it cannot add anyone, and an
  older list does not undo a removal.
- Each list is signed by the computer that sends it (header `x-huddle-signed`: its id, the time, and its signature
  over both and the list), and the relay takes it only from a computer active in the team as the relay knows it (for
  a team it knows nothing of yet, one active in the list itself), within 10 minutes of the relay's time. A computer
  taken out is still "admitted" in the team state and can still sign entries (see the limits below), so without this
  it could send the relay a list that signs a new key of its own in, and be back on the relay at once.
- A computer joining with a link is not in any list yet, so it could not join through the team's relay. With the list,
  the team's computers send the relay the passes of the team's live invites (`relay_passes`: the public half of a key
  derived from each invite's hash, `relay::pass_key`; invites made by a computer since taken out are left out). The
  joiner derives the same key from the link's secret, signs its own id with it (`POST /huddle/pass`), and is let in
  for 10 minutes, long enough to join; the list that names it comes from the teammate that let it in. The relay never
  learns an invite's secret or its hash.
- A connection is let in when its computer is active in a team the relay serves, or showed a pass; the relay
  handshake (iroh's) proves the computer's id. When a newer list takes a computer out, its connections are dropped at once (and every 5 s any
  connection no longer let in is looked for), and it is refused from then on.
- Limits (choices): 1000 connections at once by default (`--max-clients`), at most 256 connections being set up at
  once, 30 s to become a relay connection, 16 teams per founder, an optional byte rate per computer.
- What it keeps: the member lists, in memory only. They name the team's people and computers; the relay is the
  team's or the company's own. It never sees what computers say: that is end to end encrypted between them.
- Its log (stderr): its start, each team list taken (the team id's first 10 digits and how many computers it lets
  in), and each computer let in (also by a pass, to join), refused or dropped (the first 10 digits of its id). Checked in
  `tests/e2e/ownrelay.py`, which allows no other line.
- Limits of this: a computer taken out is still "admitted" in the team state (DESIGN, "Roster"), so a hostile one can
  still sign entries; the relay takes no list from it once it knows it was taken out, but after a relay server
  restarts it knows nobody, and until a teammate sends a list, a computer taken out could get back in with an older
  list that still names it (and keys it signed into it). The first list from a teammate then makes the team again
  from that teammate's list alone, as soon as it shows that a computer whose list the relay took was taken out;
  teammates send theirs within seconds of the restart (measured below). A computer taken out knew the hashes of the
  invites still open when it was taken out (the team link is replaced on a removal): until those invites are used or
  expire, it could show their passes and use the relay for 10 minutes at a time, though no teammate accepts its
  connections. Who talks to whom: the relay's operator sees which computers connect, when, from which address, and
  between which two computers packets pass, and the member list names their people and computers.
  Computers of different teams on one relay can send each other packets through it; each computer still refuses
  connections from outside its team, as it does from anywhere else.

*Trust of a relay's certificate*: endpoints now check it against the system's trust store (`CaTlsConfig::system()`,
the rustls platform verifier), so a relay with a certificate from a company's own authority, installed on its
computers, is trusted. Before, only the public authorities compiled into iroh were. On macOS and Windows the system's
check of a certificate may fetch revocation information or a missing intermediate certificate from the addresses the
certificate names (its authority's servers: a company's own for a company certificate, a public authority's for a
public one); on Linux it reads only the trust store on the disk. Not measured on macOS or Windows. Member lists go to the relay over
the same https, with the same trust; they go directly, not through an HTTP proxy (a relay reached only through a
proxy does not get the list: not handled).

*Changing the relay needs the person.* Once the team has another computer, `huddle relay URL | none`, `relay host` and
the same request from any program on the daemon's socket put up Huddle's window, as the page does: the relay learns who is
in the team and carries its traffic. Nothing is sent to the new address before that but the founding entry (to learn
whether it serves the team). Stopping a relay here, asking about it and testing again the one in use need no window. A
team of one computer is not asked.

*Checking a relay* (`huddle init --relay`, `huddle relay URL`, `relay host`): the member list is sent first, then this
computer connects as itself. A relay that does not serve the team says so, and the person is told the command for
its operator (`huddle relay serve --team KEY`). An iroh relay that is not Huddle's (no member list route) is still
taken: it lets in any computer that reaches it. Doctor's test of a relay uses a throwaway key, which Huddle's relay
refuses: it then asks the relay's `/` and says "answers as Huddle's own relay"; the daemon's own line says whether
this computer is on it. The network's test of the way to the relay (directly or through a proxy) now uses the
computer's own key.

*Coder workspaces*: a workspace usually reaches other workspaces in the deployment, not a laptop at home. A relay
server inside the company's network that both reach (next to the Coder server, or an ECS task in the same VPC) is the
way to join them. A relay on a workspace (`relay host`) serves the team only while the workspace runs, and only
computers that reach the workspace's address. Not checked in a Coder deployment.

*Deployed* (`deploy/relay/`, guide `docs/relay-server.md`). The image is `FROM scratch` with the static Linux build
(musl) only, user 65532, settings from `HUDDLE_RELAY_*`; CI builds it for amd64 and arm64 and checks it
(`.github/workflows/relay-image.yml`) and publishes nothing. `aws-ecs.yaml` is one CloudFormation template: one Fargate
task (0.25 vCPU, 0.5 GB) behind a Network Load Balancer (the stable address), private (`internal`, a company CIDR) by
default and public as the other choice; TLS at the load balancer with an ACM certificate, or in the relay with the
certificate and key from Secrets Manager (then also UDP 7842 for address discovery), or plain http when private. ECS
gives secrets to a container as variables, so `HUDDLE_RELAY_TLS_CERT` and `_KEY` take PEM text as well as file names
(`relay::tls_config`; errors never show the text). Never two relays at once (`MinimumHealthyPercent 0`, Kubernetes
`Recreate`): computers of one team on two relays would not reach each other through them. The relay process has no AWS
rights; ECS's execution role may pull from this account's ECR, write the log group, and read secrets named
`huddle-relay/*`. `kubernetes.yaml` is the same as one pod, Service, Ingress and a NetworkPolicy that lets nothing
out. Checked with cfn-lint, checkov, kubeconform, kube-linter, hadolint, yamllint and actionlint, and
`tests/e2e/relay_deploy.py`: the relay from the image behind a proxy that ends TLS (as the load balancer's TLS listener
does), behind nginx (as an Ingress controller), and ending TLS itself from PEM variables, each restarted while two
computers that cannot reach each other directly talk through it (let in again 1.0 to 1.5 s after a relay restart,
0.5 s after a proxy restart, on one computer). Not run in AWS or on a real cluster.

Measured (2026-12-22, one Linux computer, 4 cores; the clients in the load test are a debug build):
- *Size*: the release binary (LTO, stripped, x86_64 Linux) grew from 28,691,872 to 30,629,856 bytes (+1,937,984,
  6.8%) with the relay in it (`iroh-relay`'s `server` and `platform-verifier` features, `rustls`, `tokio-rustls`).
  Other platforms not measured.
- *A server's memory and processor* (`relay serve` from the release build, plain http, `measure_relay_load`): 8,340 kB
  resident at start; with 100 computers of one team on it and idle, 14,652 kB; with 10 pairs of them sending to each
  other through it for 10 s, 269 MB in all, it used 1.5 s of processor time (0.57 s per 100 MB) and peaked at
  16,352 kB. The senders, not the relay, set that pace (the relay used about 15% of one core), so this is not its
  ceiling. With 400 more computers of another team connected afterwards: 20,736 kB. How many computers or how much
  traffic the smallest cloud instance carries was not measured; these figures are what to scale from.
- *Switching*: after `relay host` or `relay URL`, each computer was on the new relay about 3 s after the daemons
  restarted (`tests/e2e/ownrelay.py`). After a relay server restart, both computers were on it again after 1.1 s and
  1.6 s (with the list first resent after 30 s while off the relay, the first build of this took 25 s and 36 s).
- *Without TLS and UDP* (item 6 of the owner's list; `measure_relay_tls_and_udp`): on a relay with https and address
  discovery, the relay answered both computers' address discovery (QUIC, UDP), and each then knew its address as the
  relay sees it (here 127.0.0.1, behind a router the router's outside address) besides its own interface's; on a plain
  http relay neither learnt any address but its interface's. On this one computer both went direct quickly (58 ms and
  67 ms after the first byte through the relay), since their own addresses reach each other. What is lost without it
  is the outside address that lets two computers behind different routers try to reach each other directly; then
  they stay on the relay. Not measured: two computers behind real routers, with and without it. A relay on one of the
  team's computers is plain http (no certificate on a laptop), so it never gives address discovery; a server with
  `--tls-cert` does, on UDP 7842 (`--quic-port`).

**Roster (membership).** Replicated to every machine, every entry signed by a member machine's key:
- *admissions*: how each machine got in (the founder's self-signed entry, then each admission signed by an
  already-admitted machine). Kept forever, so who may sign never depends on the order changes arrive in, and
  all machines converge on the same roster.
- *members*: each machine's latest entry (person, machine name, active or removed), last writer wins.
- *invites*: `hash(secret)`, expiry, optional "for this person's own machine", and who used it.
- *meta*: team name and optional relay. The name is kept whole, but shown (and carried in links) cut to 60
  characters.

Any member may invite and remove. Huddle asks for a removal in its window first
("Confirming in person"), so a program that only runs commands cannot take a teammate out; teammates check only that a
member signed it, so a changed copy of Huddle on a member's computer still could. No machine can admit itself; it can sign its own departure. Invites die with
the machine that made them and are single use. Entries stamped more than a day ahead are refused. A removed
machine can no longer connect, but it is not made cryptographically powerless: this is for friends.

**Gate.** Incoming connections on the team protocol are dropped unless the peer is an active member. A machine
that was removed while away is first sent the state that says so; strangers learn nothing.

**One link per teammate.** Each machine dials every teammate it has no link to (`dial_loop`), so after a start both
ends often dial each other. A connection this machine dialed is dropped when a link to that teammate came in while the
dial ran: it is closed before anything is written on it, so the teammate never sees it, and both ends keep the link
that came in. When the two dials cross (each end opened its own before the other's arrived), both keep the one the
smaller endpoint id dialed; one that comes in after the link has been up 5 s replaces it, as the teammate has lost its
end (`keeps_old` and `is_duplicate` in `src/net.rs`). Replacing a working link cuts off what runs on it: a joined
session ends ("the link closed: join again") and a watch-full stream loses the content sent while the grantee's watch
moves to the new link. Before this rule a machine's own dial that ended a second or two after the teammate's had come
in replaced that link. That is what made `tests/e2e/grants.py` and `tests/e2e/joined.py` fail now and then: in 15 runs
of the two on the earlier code (2026-12-21, idle and under CPU load, 4 CPUs), the daemon logs show 210 links replaced
over 157 daemon starts; in 18 runs with this rule, none. Crossing dials can still replace the larger id's own link a
moment after it started; how often that happens was not measured.

**Invites.** The main way in is the **team link**, a bare ticket `hd1-…` that packs the
team id, the team link's secret, the team's relay, the inviting machine's address hints (at most 4; earlier builds
read any number), and up to six members' keys.
The link secret is a reusable invite in the team state (any member can show the link and any online member can
redeem it), replaced with `huddle link --new` and whenever someone is removed; removed machines are never sent it.
It travels as the invite line, `huddle join <team link>`, which the joiner runs with `--as <name>`. Four-word one-time codes
(`huddle invite --code`, ~41 bits) derive a temporary iroh key the inviting machine listens on, for a join
that hands over no reusable link. A code can't show the joiner which team answers it (whoever listens on
the code's key knows the code, so could make up a team). After `init`
and `join` the CLI prints the invite line, and `link` (or `invite`) shows it
again. Agents never get it from `list_team`, `who` or `team --json`: a reusable way in has no place in an agent's
context, which ends up in its provider's logs; `list_team` tells them their user runs `huddle invite`.

**Sign-in proofs (disabled in Huddle).** Huddle has no sign-in: `verify` refuses every proof outside tests, the
`--proof` flags and the `proof` command are gone, and nobody shows as verified. A name belongs to the first machine
that joined under it, and another machine takes it only when one of that person's machines lets it in
(`huddle invite --me`). The code that reads proofs is kept for a sign-in of this project's own; the rest of this
section and the next paragraph describe that upstream mechanism. Signed in with Reason, a machine carries a proof: a compact JWS from Reason's cloud-access
issuer (`iss` `https://reasonmachines.com/network`), RS256 only, saying this endpoint id belongs to account `sub`,
named `name`, issued `iat`, until `exp` (`init`/`join --proof`, `huddle proof` to refresh). The engine checks
it against Reason's RSA public keys (2048 bits or more), compiled in and never removed, and never calls Reason; debug
builds also trust the keys in `HUDDLE_TRUST_KEYS` (an RSA JWKS), for tests, and release builds don't. A proof
longer than 4 KB (one signed with a 4096-bit key is at most about 1.6 KB), or issued more than a day ahead, is refused. Proofs
travel in the team state's `attestations` (endpoint → JWS), outside the signed entries, so builds without them pass
the rest on unchanged; each machine checks every proof itself, drops the ones that don't verify, and keeps them only
for members.

`verified` is per person: a person shows as verified while a machine of theirs has a proof for their name that hasn't
expired. `has_proof` is per machine. Expiry decides only that mark, never membership: who may hold a name goes by
Reason's signature alone, so it doesn't change as time passes or differ between machines' clocks. With a proof, the
name is the proof's. A name held with a proof can't be taken by anyone else (`{"error":"name_taken"}` with `--json`,
for the Reason CLI, which signs people in). Another computer of the same account may take it: the joiner first asks the
link's machines for one of that person's own, whose word every build takes (a machine that isn't says
`same_account_needs_owner` and the joiner asks the next); if none of them is online, a machine of this build lets it
in on its proof; if none can, the join fails with `{"error":"same_account_needs_owner"}`, never `name_taken`. Builds
before proofs (0.10.x) never see a computer let in on its proof, only one let in by the person's own machine. If every
machine asked is that old, nothing tells the joiner it's the same account, and the join comes back as `name_taken`.

**Presence and directory.** Daemons keep a connection to every online member (full mesh; fine to ~50
machines). On connect they exchange roster heads (anti-entropy) and full presence. On any local change a
daemon pushes `Presence{machine, seq, sessions[], human_status}` to all peers. A dropped connection marks
that machine offline (sessions shown with last-seen). Presence also names the machine's offline sessions (`known`, so
mail for them is queued there) and, of those, the ones whose names are kept (`kept`, which the person's other machines
give to no new session; older engines leave it out and ignore it). Each list carries at most 100 names, the most
recent, which is what receivers take; a machine keeping more says so in its log, and its older kept names are then
protected on that machine only.

**Messages.** `Envelope{id: ulid, from, to, reply_to, thread, body, sent_at}` sent directly to each target
machine on ALPN `tincan/1`, length-prefixed JSON frames. The receiver persists, then acks with
`stored | delivered | held | refused`; later receipts (`delivered`, `read`) flow back. The sender keeps an
outbox and retries when the target machine comes back. A message's text is at most 64 KB; the receiver holds a
teammate's message to that as well (and its files to theirs, below): one past it is refused, not retried, and none of it
is kept. Mail for an offline session waits in the target
machine's mailbox under the session name, for a day: a session gone longer is forgotten, with the mail it never
read (not the person's own `listen` mailboxes, such as `terminal`, nor mail held for them; and nothing in the
hours after the daemon starts, while live sessions register again). Until then it waits for the original conversation
or a session that explicitly reclaims the name on that computer. For a session whose agent gives it no id, the next
session that takes the name gets the mail. The sender's queue notice explains which rule applies. Mail held for the
person's approval stays held across an explicit reclaim. If a kept session is forgotten, its held mail is dropped as
the sender was told ("held until alex approves it; dropped if that session is gone for a day first"). Live sessions
are marked seen every 10 minutes, so a daemon that stops without seeing them go keeps their names from then.

**Files.** A message can carry small text files (`files: [{name, content}]`, at most 10, 256 KB each, 512 KB in all;
UTF-8 with no control characters but tab and line ends), inside the same envelope, so they are as authenticated as its
text. The sender's client reads them from paths on its computer: a person's `send --file` from anywhere, an agent's
`send_message` only from its own folder (its repository, or where it works; links resolved), none of that folder's
hidden files or folders, and nothing under `~/.config`, `~/.ssh`, `~/.aws`, `~/Library`, `%APPDATA%`, `%LOCALAPPDATA%` or the state home (a session working in the home folder or above it sends none), so a prompt-injected agent
can't mail out what its harness wouldn't let it read. Both daemons hold them to the limits and reduce each name to a
plain file name (no separators or `..`, no leading dot or dash, nothing invisible, no Windows device names such as
`CON`, `COM¹` or `CONIN$`, at most 100 characters and 200 bytes, distinct within the message, defanged like message
text). A peer's message id must be a ULID as written. The receiver saves the files in a new folder of its own,
`<state home>/inbox/<local id>/` (named by an id made there, never the sender's: folder 0700, files 0600, never
executable, never opened, marked as downloaded with macOS's quarantine or Windows' internet zone; a name the file system
folds into one already there gets `-2`), and lists their paths after the message's frame, where its text can't imitate
them. A held message's files are saved only once it is approved (one that can't be saved stays held); a refused one's
never are. They go with their message: when it is forgotten, a day after it was read, or a week after they came while it
is unread; a message held a week with files goes. A message's text leaves the mailbox a day after it was given to its
agent too (before the history step it stayed with no limit once read); its row stays, empty, so a retried delivery is
still known. The copy history keeps for the person's page follows `[history] keep_days` (30 days by default, 0 keeps
nothing; "History and the project view"). A machine keeps at most 100 MB of teammates' files (saved and held)
keeps at most 25 MB from one person, and takes at most 20 MB an hour from one person; past either, the sender's machine is told to retry later and keeps the
message in its outbox. A machine's presence lists `features: ["files"]` when its engine takes them; an older engine
would drop the field without a word, so for a machine that doesn't say so, the files are written out in the text as
fenced blocks when that fits the 64 KB body limit, and the message is refused for that recipient otherwise.

Later (M4): an **anchor** is just a member daemon on an always-on box (VPS, Pi) with `role=anchor` that
also holds mail for offline machines and keeps searchable team history. Same binary, no special server.

## Local layer (M0)

**Daemon API**: newline-delimited JSON over `~/.huddle/network.sock` (mode 0600). Requests carry an `id`; a
session connection also receives pushed `deliver` events for its sessions.

**Session registration**, by priority:
1. Per-call `_meta`: Codex `sessionId` (the root thread, same id its hooks see), opencode V2 `ai.opencode/sessionID`.
2. Env: `HUDDLE_SESSION` (set by our pi extension), else the agent's own: `CLAUDE_CODE_SESSION_ID` (Claude),
   `CODEX_THREAD_ID` (Codex), `OPENCODE_SESSION_ID` (opencode), `COPILOT_AGENT_SESSION_ID` (Copilot),
   `GROK_SESSION_ID` (Grok).
3. Hook stdin `session_id` (`SessionStart`). Gemini keeps `GEMINI_SESSION_ID` in hook environments only, and Command Code
   provides the session id to its hooks rather than its MCP server. The MCP server follows the session registered by its
   agent process and checks that link on each call. At startup, it waits up to 20 seconds for the hooks. A later
   `SessionStart` moves the server to the new conversation. Gemini also ends a session on `SessionEnd`.
4. Fallback: one session per MCP process.

The key is `<agent>:<id>`, and it is what a name is kept for (above). Where each agent's id comes from:

| Agent | Id | From |
|---|---|---|
| Claude Code | session id | `CLAUDE_CODE_SESSION_ID`, hooks' `session_id`, `~/.claude/sessions/<pid>.json` |
| Codex | thread id | `_meta.sessionId` / `threadId`, `CODEX_THREAD_ID`, hooks' `session_id` |
| opencode | session id | `_meta["ai.opencode/sessionID"]`, `OPENCODE_SESSION_ID`, the plugin's `--session` |
| pi | session id | the extension's `HUDDLE_SESSION` and `--session` |
| Hermes | profile-scoped conversation id | profile name, hash of the plugin state directory, and captured route key (or session id); compaction keeps the registered identity |
| Cursor | conversation id | hooks' `conversation_id` (its shared MCP server takes the session its hooks registered) |
| Gemini CLI | session id | hooks' `session_id` (its MCP server takes the session its process's hooks registered) |
| Command Code | session id | hooks' `session_id` (its user-scoped MCP server takes the session its process's hooks registered) |
| Copilot CLI | session id | `COPILOT_AGENT_SESSION_ID`, hooks' `sessionId` |
| Grok CLI | session id | `GROK_SESSION_ID`, hooks' `session_id` |
| Reason | session id | `reason session list` |
| `listen --as <name>`, `terminal` | the name | `cli:<name>` |
| DeepSeek Harness, ZCode, other MCP clients | none | `proc:<pid>` (`HUDDLE_SESSION`, when set, gives one) |

A conversation keeps its name across a resume as long as its agent keeps the id (Claude Code does unless told to fork
the session; `/clear` starts a new one).

Agent kind comes from MCP `clientInfo.name` plus env (`CLAUDECODE`, `CODEX_*`, `GEMINI_CLI`,
`CURSOR_AGENT`, `OPENCODE`, `COPILOT_CLI`, `GROK_SESSION_ID`, `HUDDLE_AGENT=cmd`).

**Passive discovery.** Claude Code writes every live session to `~/.claude/sessions/<pid>.json` (name, cwd,
busy/idle). The daemon reads these, so Claude sessions show up with live busy/idle status even without our
MCP server loaded. Our MCP server reads the conversation it serves from there too, from the entry of the Claude Code
process it runs under: the nearest of its ancestors, else `CLAUDE_PID`, whose entry names the conversation it was
started in (`CLAUDE_CODE_SESSION_ID`), followed from then on. After `/clear` the same process is in a new conversation,
which the server then serves, and the one before ends: the daemon's scan ends it as soon as the registry names the new
one, by the process the server registered it under, so mail for it waits for it instead of going into the new
conversation before the server's next call. Any MCP server that serves one session at a time (not Codex's, opencode's
or Cursor's) ends its session when it registers or takes up another, also one the registry scan or its hooks already
registered. Claude Code gives each shell it starts the conversation it is in then, so a shell started before `/clear`
keeps acting as the cleared conversation. With no such entry (a headless Claude run from an interactive one's shell has
none, and the entry above it is the other conversation's), the server goes by `CLAUDE_CODE_SESSION_ID` and registers
no process, so nothing ends it but its own server. The server pushes into the inbox Claude Code gave it
(`CLAUDE_CODE_MESSAGING_SOCKET`: Claude Code drops an inherited one when it starts and sets its own once its inbox
listens), else the one its own process's entry names, never another's (an inherited `CLAUDE_PID` can be the parent's).
Claude Code may list its inbox after starting the server: the server registers as `push` once it knows the inbox, and
until then the daemon posts into the one the registry lists, or leaves the mail for `check_inbox` and says so. A server
asked to push with no inbox says so, and the mail is unread again: nobody is told it was delivered.

## Getting messages into agents

The hard part. Each session advertises a **delivery tier** so senders know when it will be seen:

- **push**: injected mid-turn and **wakes an idle session**.
- **turn**: injected at the next tool call or at stop, but an idle session waits for its human.
- **pull**: only when the agent checks (`check_inbox`, or the unread notice appended to every tool result).

| Agent | Tier | Mechanism |
|---|---|---|
| Claude Code | push | MCP child posts to the session's own inbox socket (`CLAUDE_CODE_MESSAGING_SOCKET`, `{"type":"user",…}` frame): delivered between tool calls, starts a turn if idle. Fallbacks: `asyncRewake` hook (documented idle wake), channels (`notifications/claude/channel`, needs a dev flag until allowlisted). |
| Codex | push | While a turn runs (its rollout, the transcript its hooks name, records `task_started` and no end yet), however long: `PostToolUse` `additionalContext` at the next tool call, or Stop `decision:block`. If the turn ends without Stop (interrupted or failed), mail no hook took goes to `codex queue` within seconds. Otherwise (idle, or no rollout known): `codex queue --thread <id>` / app-server `turn/start` (default daemon mode). Limit: if the daemon restarts while mail waits for a running turn, and the turn then ends without Stop before any of its hooks runs, the mail waits until the next prompt. Offline (a resumed thread fires no hook until its first turn) and seen within the last day, at send time: wake mail goes to `codex queue --thread <id>` too, which holds it for the thread: Codex 0.179.0 ran nothing for a thread no process ran until `codex queue --resume` had its background server resume the thread, which then ran each queued message as a user turn (whether a person's own `codex resume` runs it too is unverified); that turn's SessionStart registers it, and the mail counts as delivered once `codex queue` takes it (if that fails, the hooks show it, and its later offline mail waits for them until its next SessionStart or a `codex queue` that works). `codex queue` and thread names use the `CODEX_HOME` the session's hooks ran with. Hooks need one-time approval in `/hooks` (or the start-up prompt's "Trust all and continue"); Codex keys that trust on the hooks file, the event and each hook's index, so `huddle setup` puts its groups back where they were. Seen with Codex 0.179.0 on Linux: `codex queue` into a live interactive session starts a user turn at once when idle and after the running turn otherwise. |
| opencode | push | Plugin (one file for 1.x and 2.x): `client.session.promptAsync` (1.x), `ctx.session.prompt` (2.x, where busy/idle come from `session.execution.*` events). |
| pi | push | Extension (`~/.pi/agent/extensions/huddle.ts`): registers the MCP server per session (`deferred`, with `HUDDLE_SESSION`), `sendUserMessage` (`deliverAs: "steer"` mid-run, a new turn when idle), busy/idle from `agent_start`/`agent_settled`, the session name as `doing`. |
| Hermes | pull by default; optional push | Native profile plugin over `huddle bridge`. Explicit wake uses Hermes's permission-checked input queue and captured conversation route. Requires the companion, unreleased Hermes session APIs; see [setup and delivery](integrations/hermes/README.md). Queue acceptance acknowledges delivery, without claiming model completion; rejection leaves mail unread. |
| Reason | push | Its agent runs in Reason's cloud: the daemon lists live sessions (`reason session list --json`, when `reason = true`) and sends with `reason session send`. Replies go through the CLI: `huddle send <to> --from <its address>`. |
| Amp | push | Plugin: `thread.appendUserMessage(…, {steer:true})`. |
| Cursor | turn | `postToolUse` `additional_context`; `stop` `followup_message`. Idle: background `huddle wait`. |
| Gemini CLI | turn | `BeforeAgent` / `AfterTool` `additionalContext`; `AfterAgent` deny continues with mail. Idle waits for the next prompt. |
| Antigravity | App: push; CLI: turn | Native `conversationId` hooks inject `userMessage` steps before an invocation, or continue a natural Stop with pending mail (`terminationReason` `NO_TOOL_CALL`, what the CLI 1.6.1 sent at every natural stop seen, and `fullyIdle` not `false`: the CLI also sent `NO_TOOL_CALL` with `fullyIdle: false` while a backgrounded tool still ran, and mail waits for the fully idle Stop that followed). In the CLI, Huddle mail was seen to reach the model through a natural Stop; at the pre-invocation hook only a probe hook's `injectSteps` and Huddle's identity notice were seen to reach it, and mail there is unverified. The App-managed sidecar subscribes to daemon delivery events and invokes `agentapi send-message` for that existing conversation; acknowledgment follows command acceptance. `session_id` identifies concurrent chats independently of their shared project. |
| Command Code | turn | `SessionStart` context; `PostToolUse` `additionalContext`; `Stop` `decision:block`. The MCP server follows the session registered by its hooks. |
| Copilot CLI | turn | `postToolUse` `additionalContext`; `agentStop` block; `notification` hook. |
| Grok CLI | turn | `PostToolUse` `additionalContext`; `Stop` (`end_turn`) block. SessionStart and prompt-submit output are dropped; subagents' hooks are ignored. |
| DeepSeek Harness | pull | MCP only: `setup` adds our server to `$DSH_HOME/cordis.patch.yml`, which dsh applies to every profile. |
| any MCP client | pull | Tools + unread notice on every tool result + `check_inbox(wait_secs)` long-poll. |
| App connected through Reason | pull | The Reason CLI's relay registers it with hooks marked `through_reason` and holds `check_inbox` waits on it, which only hand the mail to Reason's inbox for the app: it sees it at its next `check_inbox` there (or when its wake webhook starts it). Senders of wake mail get `queued` saying so, never `delivered`, whatever waits are open. The person's own Reason sessions are not these: their mail is sent into them with `reason session send`. |

MCP notifications are not a delivery path: native adapters hand messages to the agent's supported input mechanism.

`message_status` reads content-free outgoing receipts for seven days. Destination acceptance, queued delivery,
confirmed local agent handoff and explicit reply are separate observations; a remote handoff stays unobserved until
there is evidence. Local `send_message` accepts a session-scoped idempotency key: a retry returns the original receipt,
and conflicting content is refused. The hosted relay uses its durable request id for that key.
Native local queue acceptance (`codex queue`, Antigravity's `agentapi`) is an input handoff, not proof the model read
or acted on it. `reason session send` only acknowledges its remote server, so it remains destination acceptance.
Antigravity App bindings are marked by native hooks on the canonical persisted session rows; its sidecar restores
them after daemon restarts without relying on the lifetime of a hook-runner process. Explicit native session ids
are a local-user routing mechanism, not isolation between conversations owned by that same user on the machine.
The sidecar is authorized by the same local socket permissions. Restoring a binding revalidates every workspace
reported by its native hook, and an off-folder hook revokes that binding until a new allowed hook registers it.

Gotcha: Cursor, Copilot CLI and Devin load **Claude Code's** hooks from `~/.claude/settings.json`, so
`huddle hook` must detect which agent is actually calling it.

## What the agent sees

Four tools, none of which an agent has to call unless it wants to message someone:

- `list_team(filter?, all?)`: the directory, grouped by person then machine. One line per session: name,
  agent, status and for how long, repo@branch, `doing`, tier. Marks `← you`.
- `send_message(to, message, reply_to?, notify?, files?)`: `files` are paths of small text files in the session's own
  folder to carry (see Files above). Returns per-recipient state (`delivered` / `queued` /
  `held`) and tier, e.g. "queued: alice/web-cursor is idle and turn-only, it sees this when alice next
  prompts it". (`huddle send --fyi` doesn't wake: read at the next natural pause.) `notify` also pops it up on
  the person's screen, for an approval or decision only they can make: osascript on macOS, notify-send on Linux,
  a PowerShell toast on Windows, at most one per person sending a minute, none for messages over 15 minutes old;
  a machine without a desktop says so. With `notify`, `to` may be your own user: then only the pop-up, on each of
  your machines that is on (an agent that needs its user).
- `check_inbox(wait_secs?)`: unread messages; can block waiting for a reply.
- `ask_user(question, about?)`: asks the session's own person with a pop-up on its machine and waits (up to 10
  minutes) for Approve or Deny, with a note: on macOS and Windows a floating panel that doesn't take the keyboard
  (Return approves once it is clicked into, Escape denies), on Linux a notification with buttons (no note; libnotify
  0.7.10+). The answer is the tool's result, not a message: only the pop-up on that machine gives it. One question per
  session is up at a time (asking it again waits for it, another is refused until then); it stays up an hour, and an
  answer after the call gave up comes as an ordinary message from `<person>/terminal`. No desktop: an error, so the
  agent asks in its own session. With `about` (the id of a teammate's message to this session), the pop-up shows that
  request first, in its sender's words (up to 500 characters, marked where cut), then the agent's question in the room
  left (a panel cuts the question first and the request only after it, and says how much of each it showed; a Linux
  notification shows what its server shows; direction overrides and invisible characters are left out of what's shown
  and signed, though glyphs drawn over each other can still hide text the panel laid out); the answer also goes to the
  request's sender, from the asking session or the person's terminal if it has gone, as an `Approval` holding what was
  shown (the request's id and sender, the approver, the decision, the request, the question, the note, the time),
  signed with this machine's key like the team's own entries. The receiving machine keeps it only if the machine that
  sent it signed it, as its own person, for the session it arrived at; anything else is dropped, and the message says
  it didn't verify. Which request it answers is the approver's machine's word, so agents see `<huddle-approval from=…
  about=… verified>` and check `from` is the person they asked and `about` their request; older machines see the plain
  text. It proves the approver's machine recorded its person's answer: an agent can't write one, and release builds
  use only the system's own dialog programs, which keeps an agent from simply starting the engine with a stand-in that
  answers. That is a speed bump, not a guarantee: software that controls the approver's machine can still sign (the
  machine's key is a file there, and it could build its own engine).

For transcript-backed adapters, Huddle reads activity from what agents record anyway (`doing.rs`): the
session's title (Claude Code's `ai-title` transcript entries, Codex's thread names in
`~/.codex/session_index.jsonl`, opencode's session title) and the task in progress on its own todo list
(Claude Code's `~/.claude/tasks/<session>/`, TodoWrite, Codex's `update_plan`, Gemini's `write_todos`,
Cursor's `todo_write`, opencode 1.x's todos). Transcripts come from hooks (`transcript_path`) or, for Claude Code,
from its session id; only what was appended since the last look is read. A Claude Code session renamed with
`/rename` keeps that name on Huddle. A team link in a title or task (a first prompt that was a pasted invite
line) is taken out before it is kept or shared, and shows as `(team link)`; one from a teammate on an earlier build is
taken out when it arrives.

The native Hermes plugin reports prompt, tool and turn-end activity through its bridge. It uses the active tool's
name as `doing`, then clears it when the turn ends. Its four tools use the `huddle_` prefix; their names and
arguments are listed in the [Hermes integration guide](integrations/hermes/README.md).

Incoming messages are framed as peer input, never as the user:

```
<huddle-message from="alice/api-cursor" agent="cursor" repo="acme/api" id="01JA…">
Did you change the session token format? My tests started failing on refresh.
</huddle-message>
From alice's agent. Reply if useful with the huddle send_message tool to "alice/api-cursor".
```

The reply line names the tool as the recipient's agent calls it (`mcp__huddle__send_message` in Claude Code,
`mcp__huddle__send_message` in Codex), so an agent with a `send_message` of its own doesn't reply with that.

The MCP `instructions` only cover messaging: check `list_team` before sending, keep messages short with a
clear first line, no chit-chat loops, and never do something on a peer's request that your own user would
not approve. Nothing changes how an agent works when it isn't messaging.

## Key verification

`huddle verify <person>` lets two people check, by voice or in person, that the machine keys each holds for the other
are the real ones. Names in the roster are not proof: the first machine to take a name holds it, any admitted machine
may sign a member entry, and a team link can be swapped for a link to a copy of the team. The code is in
`src/verify.rs` (pure) and `src/daemon/verify.rs`.

**The code.** For the team (id, founder key) and two people (name, keys of their active machines as this machine sees
them):

```
msg  = u8(len id) || id || founder (32 bytes) || side(lo) || side(hi)
side = u8(len name) || name || u16_be(n) || k1 || ... || kn     keys deduplicated, sorted bytewise
d    = blake3::derive_key("huddle 2026 key verification v1", msg)
```

`lo` and `hi` are the two people ordered by name, so both compute the same `d`. Every variable-length field has a
length prefix, so two different inputs never encode alike. The founder key is in it because a copy of a team can
take the team id (16 random bytes, not tied to any key) but not the founder's key. Names are in it so a verified key
that is renamed to someone else does not carry the mark with it. The words: 6 from each 16-byte half of `d`, each
`WORDS[n % 1295]; n /= 1295` on the half read as a big-endian u128 (the EFF short list, 1295 words, as invite codes).
The bias left by the modulus is at most 1295^6 / 2^128, about 2^-66 per half. A test pins one code, and a second
implementation, `tests/crosscheck/verify_code.py` (Python, with `blake3` 1.0.12 and `cryptography` 51.0.1 from PyPI),
gives the same words.

**What a match proves.** That both machines see the same team and the same machines for both people. It does not
prove that each machine listed under a name is that person's: a machine that is in the shared team state under
"bob" (say Mallory redeemed the `invite --me` ticket Bob pasted in a chat before Bob did) is in both views, so both
sides compute the same words. That is why `huddle verify` lists both people's machines with their short keys (the
first 5 bytes of the key, as 10 hex digits) and the procedure has each person read out their own: the prompt asks
whether the words match and whether the list holds all of the person's machines and no others.

**Why 12 words (124 bits).** Each word is log2(1295) = 10.34 bits.

- One impostor that is in Alice's view and not in Bob's (a machine under "bob" in Alice's team, while Bob sees the
  real team without it): Bob's side is fixed by keys the attacker can't choose, so a match needs a second preimage:
  about 2^124 work. An impostor that both views hold is the case above: the words match, and only the machine lists
  catch it.
- Two impostors (the attacker gives Bob a link to a copy of the team where he runs "alex", and sits in Alice's team as
  "bob"): he picks keys on both sides, so a match is a collision search, about 2^62 work. Everything else in the input
  (the real team's id and founder, Alice's keys, the names) is known in advance, so the search runs offline before
  the call. 2^62 is within reach of a well-funded attacker: the public SHA-1 collision of 2017 took about 2^63 SHA-1
  computations by its authors' count (the SHAttered paper; not measured here, and blake3's cost per call against
  SHA-1's is not compared here). 8 words would leave 2^41.
- The machine lists raise that, if both people compare every short key: each key the attacker puts under "bob" in
  Alice's team, and under "alex" in Bob's copy, must then start with the same 5 bytes as the real key it stands in
  for, about 2^40 key generations each. The copy's team id and founder are still free and never shown, so the search
  can take few costly keys on one side and many cheap team ids on the other: 2^42 keys against 2^82 team ids, about
  2^83 work in all. This is a calculation, not a measurement, and it fails if people compare only machine names.
- More words would raise the plain bound (14 words give about 2^72 for a collision) but change every code and make
  them longer to read. The commit-then-reveal code below removes the offline search instead, and is the planned fix.
- One fingerprint per side (Signal's way) would be no stronger: 2^(n/2) in both cases.
- A commit-then-reveal short code over a live connection (ZRTP style) would need only 4 words, since an attacker gets
  one try. It needs a new peer message and both people online at once, so it is left for later.

**What is recorded, and where.** On a match the person says so in a confirmation window this daemon shows, by typing
the code their terminal shows (see "Confirming in person" below), and this machine stores,
in its own SQLite table `key_checks`, each of the other person's machines with their name then, the `ts` of the
member entry the team held for it then, and the digest compared, keyed by `<team id>/<founder>`. Never in the team state, never in a message to a peer, so `merge` can't
create or change one and nothing is shared between one's own machines. The confirmation carries the digest that was
shown; the daemon refuses it if the machines changed in between.

**What the marks mean.** A machine is `verified` if this machine recorded its key under the person's current name and
the team still holds the member entry that was recorded; `changed` if the person was verified but this key wasn't
among their keys then (a new machine, or a replaced one), or the key's entry is another one now; else `unverified`. A
person is `verified` only if each of their active machines is. A person adding a machine of their own doesn't change
what they verified of others. A machine gets a new active entry only by joining again, so a machine that was removed
(or left) and is back, even with the same key and name, is `changed`: `huddle remove` is how a lost or stolen machine
is revoked, and its key must not come back already trusted. Records made before entries were recorded have entry 0,
which matches none, so they show as `changed` until verified again. `team --json` gives each member's mark as `keys` (`verified` there still means
a Reason sign-in proof), `project --json` gives each person's.

### Confirming in person

**The mechanism.** `src/daemon/confirm.rs` is the one place the daemon learns that the person at this computer agrees
to something that raises trust: key verification, and issuing a grant (see Grants). `huddle verify
bob` asks the daemon for the code (`verify_code`), prints the words, and, only on a terminal with no agent's variables
set, sends `verify_start` with the digest it showed. The daemon checks the digest against the team, opens a window of
its own on this computer's screen, and returns a ticket and a 4-character code (31 letters and digits, no I, L, O, 0
or 1: 31^4 = 923,521 codes, about 19.8 bits). The terminal prints the code. The window, titled "Huddle: confirm at
this computer", shows the words, both people's machines and the command that started it, and has a box for the code,
Cancel and Confirm. Only Confirm with the code that terminal printed records anything: the daemon then checks the
digest against the team again (the machines may have changed while the window was up) and writes the rows with
`confirmed = 1`. A wrong code, Cancel, closing the window, or two minutes without an answer records nothing; a window
takes one answer and closes. The CLI waits with `confirm_wait`, which only reports what came of the window. One window
is up at a time per machine, and at most three start in 10 minutes; a window the person cancelled, or confirmed with
its code, does not count toward the three (confirmed ones since the two-person run: see "Live sessions", "Run as two
people"). The log says which action was confirmed, refused
or unavailable, never the code. `verify --forget` needs no window: it only lowers trust, so it stays fast and works on
a machine with no screen.

The windows: on macOS a JavaScript-for-Automation panel run by `/usr/bin/osascript`, which floats on top without
taking the keyboard until clicked; on Windows a Windows PowerShell form shown without activation, on top, run by
`C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`; on Linux and other Unix systems zenity's or kdialog's entry box
from fixed system paths (`/usr/bin`, `/run/current-system/sw/bin`), on the daemon's own `WAYLAND_DISPLAY` or
`DISPLAY`. A daemon with neither (a login service started before the desktop) shows no window and fails closed, and
says to run `systemctl --user import-environment WAYLAND_DISPLAY DISPLAY XAUTHORITY` and restart it. It never guesses
`$XDG_RUNTIME_DIR/wayland-0` or X display `:0`: when nothing else holds them, any program running as the same user can
create those sockets, run a display server of its own on them and answer the window there (an earlier build did guess,
and a review showed exactly that). The window program's answer comes back on Unix through a socket pair, not a pipe:
on Linux any program of the same user can open another process's pipe through `/proc/<pid>/fd` and write into it
(Yama limits only attaching), so it could put the code in the answer ahead of the window and leave the person only
Confirm to press; a socket can't be opened that way
(`confirm::tests::the_answer_channel_cannot_be_opened_through_proc`).
On Windows the answer still comes through pipes (see 5 below). The window program gets a cleared environment
on Unix: only the display, session bus, home and locale variables, and `PATH=/usr/bin:/bin`, so `LD_PRELOAD`,
`LD_LIBRARY_PATH` and `DYLD_*` set for the daemon never reach it. On Windows it gets the system's own `PSModulePath`.
Never used for a confirmation: the terminal prompt, a socket request, `ask_user`'s pop-up (titled "<who> asks", with
Approve and Deny, which this title can't be mistaken for), or notify-send (a notification has no text box, and its text
and answer travel on the session bus). A machine with no window to show (no display the daemon can find, or on Linux
neither zenity nor kdialog) fails closed: nothing is recorded, and the message says to install zenity or run the
command at the computer's screen.

**What can no longer happen**, provided the daemon and its files were not altered:

- A socket request that confirms. `verify_confirm` is still parsed, so older clients get an answer, but it is always
  refused, and no request returns or accepts a window's answer.
- The CLI confirming from a pseudo-terminal or with `env -i`. The CLI confirms nothing any more; it only shows a code.
- An agent whose only tools are Huddle's commands, the MCP server or the socket confirming. It cannot type into the
  window. The MCP server has no tool for any of this.
- Answering through notify-send over D-Bus, by owning `org.freedesktop.Notifications`. Confirmations use no
  notification.
- A person confirming a window they did not start, by pressing Confirm alone. They lack the code shown in the
  requesting terminal, and the window tells them to press Cancel if they did not just run the command. A program that
  started the window knows the code; on Linux and macOS it can no longer write it into the window's answer (see the
  socket pair above). It can still ask the person to type it, which the window warns against.
- Showing the window on a display server the program runs itself, by creating `wayland-0` or X display `:0` for a
  daemon that has no display variables. The daemon no longer guesses a display.

`tests/e2e/verify.py` checks the first three against the real daemon: `verify_confirm` on the socket is refused,
`verify_start` on the socket returns only a ticket and a code and records nothing until the window answers, and the CLI
records nothing without a terminal, in an agent's terminal, or on a pseudo-terminal where nobody answers the window.

**What a program running as the same user can still do**, on every system. A verified mark (and, later, a grant)
means that a window this daemon started was answered with the code the requesting terminal showed. A program running
as the same user can still produce one if it:

1. writes Huddle's files or reads `machine.key`. It can insert `key_checks` rows with `confirmed = 1` into
   `~/.huddle/network.db` (`tests/e2e/verify.py` does so on purpose, to keep this sentence tested), and the key file
   is readable by the same user, so it could sign as this machine;
2. replaces the `huddle` binary (for example `~/.cargo/bin/huddle`), or sends `shutdown` and starts the daemon again
   with an environment it chooses: `LD_PRELOAD` for the daemon itself, a `DISPLAY` or `WAYLAND_DISPLAY` of its own (a
   nested or headless display server it answers), or another `HOME`. The window program's own environment is cleared;
   the daemon's is not. Without a restart, it can also take over the display the daemon names when that name is a
   socket file it can replace: on Wayland it can remove `$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY` (a socket the user owns,
   in a directory the user owns) and bind its own display server there; the compositor keeps running, and the next
   window opens on the program's server. X11 clients on Linux (libxcb) try the abstract socket first, which a
   running X server holds (documented behaviour, not tested here). This follows from how the sockets are found, and
   was not run here against a real compositor;
3. on Linux, attaches to the window program with ptrace where Yama allows it (`kernel.yama.ptrace_scope` 0, or no
   Yama) and changes what it reads or writes. With Yama at 1, only its ancestors can attach: the daemon and the
   processes above it (a program that started the daemon itself is one, which is route 2). GTK and Qt also read
   settings and modules from the user's home, which the window program keeps (`HOME`); whether a user setting can load
   code into zenity or kdialog was not checked here (unverified);
4. on Linux under X11 (XWayland windows included), sends keystrokes and clicks into the zenity or kdialog window with
   XTEST, and reads the screen with `XGetImage`. Any client of the X server can. The process that started the request
   already knows the code. Under X11 the window stops only programs that do not drive the display;
5. on Windows, sends input or window messages at the same integrity level: the PowerShell window runs at the same
   medium integrity as an agent's shell, so `SendInput`, window messages (setting the code box's text and clicking
   Confirm), UI Automation and screen capture all work. This is documented behaviour, not tested here. Only
   secure-desktop prompts (UAC, Windows Hello) are out of reach of such a program, and none is used yet. The form's
   answer comes back through pipes, and a process of the same user can usually open the PowerShell process with
   `PROCESS_DUP_HANDLE` and duplicate the pipe's write end, then write the code ahead of the form; the form closes
   with exit 0 after its time, so no click may be needed. That is unverified here;
6. on macOS, holds the Accessibility permission (synthetic clicks and keys through `CGEventPost`, System Events or the
   accessibility API) and, to read the window, Screen Recording. An agent started from a terminal app that already
   holds Accessibility may inherit it: documented elsewhere, unverified here. `/usr/bin/osascript` is protected by
   System Integrity Protection and ignores `DYLD_*`, but the `huddle` binary itself is writable by the user.

On Linux under Wayland, with a native GTK or Qt window, other clients cannot inject input into it or capture it:
injection needs `/dev/uinput` (root or the `input` group), and capture or remote control goes through
xdg-desktop-portal, which asks the user. That is documented behaviour, not tested here. What remains there is the
file and key routes in (1), the restart and socket routes in (2), ptrace and user settings in (3), and, unverified,
AT-SPI accessibility clients setting the code box and pressing Confirm (GTK windows export an accessibility tree on the
session bus; at-spi2-core was not installed where this was checked). A program can also kill a window, which only
stops a confirmation from happening.

**It can also keep the person from confirming.** Windows are one at a time and three unconfirmed per 10 minutes for
the whole machine, and a socket request that starts one counts as any other. A program that sends `verify_start` or
`grant_issue` whenever the count allows keeps `huddle verify` and `huddle grant` failing with "Another confirmation
window is open" or the 10-minute limit. Cancelling its windows frees their place in the count, so the person can then
start one, but the program can start the next as soon as the last closes. The count can't tell the person's requests
from the program's: both come from the same user. Stopping that program is the fix.

**Approval windows.** `huddle approvals answer` opens a window of the same kind, titled "Huddle: approve at this
computer", for one request a teammate's gate sent: the terminal prints the whole request, its hash and a code, and the
window shows the request, the first 16 hex digits of its hash, and Allow, Refuse and Close. Only Allow with the code
the terminal printed signs an allow; Refuse needs no code, since it only lowers what happens, like `verify --forget`.
Approval windows share the one-window-at-a-time rule but not the three per 10 minutes: a request gets at most 3
windows, a window opens only for a request still waiting with 20 s or more left, and the window closes when the
request is settled. Everything above about what a program running as the same user can still do applies to them: on
the approver's machine such a program can open windows and refuse, and it can allow only where (1) to (6) let it type
or read the code, or if the person types a code for a request they did not open themselves, which the window warns
against.

No Huddle command, MCP tool or socket request can produce a mark. A hardware-backed prompt (Touch ID or a Secure
Enclave key, Windows Hello, a FIDO2 key) would close (1) to (6) for signing; it is left for later.

**Marks made before confirmation windows.** Builds before this one recorded a match on a `verify_confirm` request
from any local client, and nothing tells a mark an agent made from one a person made. Those rows stay in `key_checks`
with `confirmed = 0` (the store adds the column with 0 to an older table) and count as unverified everywhere: the
person's status, `huddle team`, `huddle project`, and anything that later checks `Daemon::key_check`. They are kept
only so that `huddle verify <person>` can say the mark no longer counts. The cost: each person verifies their
teammates once more after upgrading, and `huddle team` shows them unverified until then. `verify --forget` deletes
rows of both kinds.

**The test seam, and how CI proves a release build lacks it.** Debug builds read `HUDDLE_CONFIRM_BIN`: a program run
in place of the window (with the window's title and text in `HUDDLE_CONFIRM_TITLE` and `HUDDLE_CONFIRM_TEXT`) whose
output is read like the macOS and Windows panels' (`confirm` and the code typed, or `cancel`). `tests/e2e/verify.py`
uses a script that stands in for the person. The function that reads the variable exists only under
`debug_assertions`, with no release counterpart, and nothing else names it. CI runs, on all three systems,
`cargo test --release --locked confirm::tests::release_` (a release test that sets the variable to an existing program
and checks the window command is not that program) and then fails the job if the release binary contains the bytes
`CONFIRM_BIN`. A debug binary does contain them, which shows the check can fail. The check assumes that literal reaches
a binary only through `confirm.rs`.

## Trust and safety

- Only roster machines can connect (iroh handshake proves the key; hook rejects the rest).
- Peer text is framed as peer input. Agents are told not to treat it as user instructions.
- Per-machine inbound policy for messages arriving from other machines: `hold` (the default since 27 Dec 2026:
  you pass it on with `huddle held` / `huddle approve`, or on the page), `accept`, `refuse`; overridable per person. What
  your own other computers send, and a person's own answer to what your agent asked them, is not held. Messages
  between sessions on the same machine are delivered directly and don't pass through it. Claude Code adds its own
  `crossSessionInbound` setting on top: a session that skips permission prompts holds a message from a stranger for
  its user unless the setting is `accept`. A session without a `huddle mcp` of its own (open before setup, or
  its server turned off or crashed) gets the daemon's post directly, as a stranger; `send` says so when the transcript
  shows that mode (state `pushed`, note `held by Claude Code…`).
- Loop guard: rate limit per sender, and a cap on consecutive agent↔agent messages in a thread without
  any human input.
- Group guard: an agent's `*`, `person/*` or `repo:` message is refused before it goes anywhere, so it picks one
  session. Only a sender that is `<person>/terminal` may use them: the CLI without `--from` when someone sits at the
  terminal, or `--from <you>/terminal` from a script. A machine also refuses a group message from a teammate's agent
  (an older Huddle's). It doesn't stop a teammate's agent from messaging your sessions one by one; the loop guard
  and the inbound policy cover that.
- Relays see ciphertext only (and which machines talk to which). There is no default one: a team uses its own relay
  or none, and its machines contact neither Reason's servers nor n0's (see "Relays").

## Install UX

Two ways in: the install scripts (`install.sh` for macOS and Linux, `install.ps1` for Windows) or a build from source,
then `huddle init <team> --as <you>` or `huddle join <link> --as <you>`. Upstream's install scripts, its website
hand-off and self-update were removed; these are new and smaller.

**Releases.** `.github/workflows/release.yml` builds six targets (macOS arm64 and x86_64, Linux musl x86_64 and arm64,
Windows MSVC x86_64 and arm64) and packages each as `huddle-<target>.tar.gz` (Windows: `.zip`) with a
`huddle-<target>.<ext>.sha256` file in `shasum` format. A pushed `v*` tag also makes a GitHub release (a draft, or a
prerelease for a tag with a `-`). A run by hand (`workflow_dispatch`) builds and packages only, and keeps the archives
and checksums as the run's artifacts: the release job runs only for a pushed tag, and only it may write to the
repository.

**The scripts.** Each picks the archive for the computer (on a Mac whose shell runs under Rosetta, the arm64 build),
downloads it and its `.sha256` from the release (the latest, or a version named), refuses a checksum file that names
another archive, checks the hash before anything is unpacked, and puts `huddle` in a folder of the person's own
(`~/.local/bin`, `%LOCALAPPDATA%\Programs\huddle`, or the one named), by copying it beside the old one and renaming it
over, so a running daemon is not cut off mid-write (Windows: the old `.exe` is renamed out of the way first, since a
running one cannot be overwritten). It says whether the folder is on PATH and prints the line to add if not; it edits
no shell profile, PATH, service or agent: `init` and `join` do the setting up. No sudo, and nothing is piped into a
shell. When github.com refuses a plain download (it did while the repository was private), the script uses `gh release
download` if `gh auth status` says the person is signed in, and otherwise says what to do (sign in to gh, download in
the browser and check by hand, or build from source). A `.sha256` line with a Windows line end is read as
the same line; after a gh download, both files must be there. `HUDDLE_DOWNLOAD_URL` points install.sh at a mirror or a
local stand-in; plain HTTP and `file://` are allowed only then (curl is told `--proto =https` otherwise, and wget
`--https-only`, or wget is not used where it cannot be told so). `--dir` is made absolute, with a leading `~` taken as
the home folder (a shell does not expand it in `--dir=~/bin`). An interrupt ends the script and removes its
temporary folder. `tests/e2e/install.py` runs install.sh against a local
stand-in release (with sh and bash: a good archive, a wrong checksum, a checksum file for another archive, a missing
version, a `.sha256` with Windows line ends, `--dir=~/bin`, `file://`, and gh standing in for a refused download,
also one that lacks the `.sha256`). Not checked: a real GitHub release (none exists),
macOS, and install.ps1 at all (no PowerShell here).

**Unsigned builds.** Not signed or notarized. On macOS, Gatekeeper checks files that carry the quarantine mark, which
browsers add and curl does not (so a script install should not be stopped: unverified); Apple's support pages say a
blocked app is opened with System Settings, Privacy & Security, "Open Anyway" (macOS 15 dropped the Control-click way).
On Windows, SmartScreen checks files with the Mark of the Web, which browsers add (Invoke-WebRequest should not:
unverified), and offers "More info", "Run anyway"; Smart App Control on Windows 11 blocks unsigned programs without
that choice. These come from search results quoting Apple's and Microsoft's pages, which could not be opened from here;
none was seen on a real Mac or Windows computer. docs/two-person-test.md (step 0) gives the steps to a person.

`join`/`init` run `setup`, which detects installed agents and wires each one (backing up every file it
edits): Claude Code plugin or `claude mcp add --scope user` + hooks, `~/.codex/config.toml` + `hooks.json`,
`~/.commandcode/mcp.json` + `~/.commandcode/settings.json` hooks, `~/.cursor/mcp.json` + `hooks.json`, `~/.gemini/settings.json`,
opencode plugin + MCP, Copilot `mcp-config.json` + hooks, `~/.grok/config.toml` + `hooks/huddle.json`.

## Milestones

- **M0, one machine** (done): daemon, socket API, SQLite, MCP server with the four tools, CLI, Claude push
  delivery, passive Claude discovery, pull delivery for everything else.
- **M1, the team** (done): iroh endpoint, signed roster, `init`/`invite`/`join`/`remove`/`leave`, presence
  sync, routing with acks and outbox, hold/refuse policies, rate limit, mDNS, custom relay.
- **M2, adapters** (done): Codex (`codex queue` + hooks), Command Code (stdio MCP + hooks), Cursor, Gemini,
  Copilot (hooks), opencode (plugin); `setup [--remove]`, launchd/systemd service, `doctor`. Amp: MCP only, by hand.
- **M3, ship** (done): GitHub Actions builds for macOS, Linux and Windows; upstream's installers and
  self-update, removed in Huddle.
- **M4, team features**: file-overlap warnings (done in the activity log: see Overlap warnings), anchor mailbox and history, hold/approve notifications, web dashboard.

## Defaults (easy to change)

- Names: `huddle` for the binary and the repo, Huddle in prose.
- License: MIT OR Apache-2.0.
- Inbound policy between teammates: `hold` (per-person `accept`/`refuse` available), as the owner decided on 23 Dec 2026.
- Teammates see repo@branch and the last component of the working directory; full paths are opt-in.
- Activity capture is on, metadata only; events are kept 14 days and at most 50,000 of them.
- Overlap window: 120 minutes. Overlaps count edits and writes only, between different people.
- Held files: 20 minutes after a session's last edit of a file; said ahead, 30 minutes by default, at most 120.
- `huddle watch` starts an hour back; `huddle digest` covers the last day.
- Approval gate (policy choices, not measurements; `src/approval.rs` and `src/gate.rs`): a gated call waits 300 s by
  default, 30 s to 540 s; the hook's budget is the longest wait and 20 s, the settings timeout the longest wait and
  40 s. Inputs up to 65,536 bytes; the window shows up to 16,000 characters; notes up to 500 characters; working
  folders up to 1024 bytes; tool call ids up to 128 characters. An approver's machine keeps up to 32 requests, 8 per
  gate machine, and opens up to 3 windows per request; a gate keeps up to 16 requests waiting and records up to 8
  rejected answers per request; it remembers the last 1024 decided calls for the post-tool hooks. The settings watch
  reads every 60 s; a heartbeat row is written every 3600 s while a policy exists, and `verify` warns at a gap of more
  than twice that. Policies: up to 32 rules, 8 terms a rule, 200 characters a term, 16 approvers. The 300 s default
  leaves the approver time to see the notification, reach a terminal and use a 120 s window, under Claude Code's
  documented 600 s hook default; how long people take was not measured.

## Prior art

[agentbus](https://github.com/luqs1/agentbus) (Rust, iroh, no license),
[agents-party](https://github.com/1gr14/agents-party),
[agent-rpc](https://github.com/currenthandle/agent-rpc) (Zig broker + tmux injection),
[mcp_agent_mail](https://github.com/Dicklesworthstone/mcp_agent_mail),
[agent-mesh](https://github.com/satja/agent-mesh) (Codex app-server delivery, `peek_peer`),
[agent-peer](https://github.com/mkhuda/agent-peer), [ccbridge](https://github.com/sourabhnirvani/ccbridge),
[agent-bridge](https://github.com/trananhhh/agent-bridge), [intermcp](https://github.com/Guo-astro/intermcp),
[claude-message-mcp](https://github.com/aeriondyseti/claude-message-mcp), [Paseo](https://paseo.sh).

## Config

`~/.huddle/config.toml`:

| Key | Default | |
|---|---|---|
| `person` | `$USER` | your name (set by `init`/`join`) |
| `machine` | host name | this computer's name, taken when it creates or joins a team (in one, the team's name for it stands and the daemon's log says the key is not used: leave and join again to change it); `HUDDLE_MACHINE` overrides it |
| `share_paths` | `false` | show teammates full working directories |
| `share_unmanaged` | `false` | show teammates Claude Code sessions that don't have Huddle loaded |
| `tray` | `true` | macOS: show the menu bar icon while the background service runs |
| `lan` | `true` | find teammates on the local network (mDNS) |
| `auto_update` | `true` | ignored: Huddle does not update itself (upstream's key, still read) |
| `reason` | `false` | list your live Reason sessions (set by `huddle setup`) |
| `debug_log` | `false` | write the networking library's events to `debug.log`, on this computer only (read when the daemon starts) |
| `guide_seen` | `false` | the page's guide has been shown on this computer: it does not come by itself again (written by the page) |
| `inbound` | hold | see above |
| `folders` | none | folders whose sessions are never shared, e.g. `"~/personal" = "off"` (`huddle folder <path> off`, `on` undoes it) |
| `activity.capture` | `true` | log what this machine's agent sessions do, metadata only (see Activity log); a value that can't be read turns it off |
| `activity.keep_days` | `14` | how long events are kept, and how far back history is served and taken |
| `activity.max_events` | `50000` | events kept at most of this machine's own, and as many of teammates'; the earliest to arrive go first |
| `activity.overlap_minutes` | `120` | how close in time two people's sessions must edit one file to count as an overlap |
| `grants.max_hours` | `8` | the longest `huddle grant --for` this machine allows; at most 168 (7 days) whatever is set, and 1 if it can't be read |

A session in a folder that is off (by its own folder or any other its agent names, links followed) never registers:
its tools say its user turned Huddle off for the folder, its hooks print nothing, and its agent sends no files
from there. The person's own terminal isn't held to it (an agent's shell is). Agents that share one MCP process across
sessions (Cursor, opencode, Codex's app-server) don't tell it which folder a call comes from: the session's hooks mark
it off by its id, and while one of them is mid-turn (until its turn ends, at most 10 minutes after its last prompt or
tool call), every call of that agent that names no session, from folders that are on too, is refused with "try again
in a few minutes", never handed another session's identity. Known limit: a session of such an agent whose hooks don't
run (Codex before `/hooks` trusts them) is judged by the MCP process's folder.

## Activity log

### Events and their one writer

Each agent session's hooks log typed events: `start`, `prompt`, `tool`, `stop` and `end` (`src/activity.rs`). Kinds and
classes go between machines as strings checked against fixed lists (`KINDS`, `CLASSES`), not as enum variants, so a
value an older reader doesn't know can't make it fail a whole frame. An event (`WireEvent`) has an opaque session id (a
ULID made by the machine that hosts the session, never the agent's own key), a number per session, a time, a label,
the agent, the repository, the kind, and for a tool call its tool name, class and target. It may also have the branch
the session's folder was on, only when that folder is a checkout of the event's own repository (whoever sees events of
another one is not told), and only a plain name (`activity::plain_branch`); the field is optional, older builds neither
send nor read it, and no agent is shown it. No field holds free text.

Only the daemon that hosts a session gives it its id and numbers (`activity_sessions`, keyed by the agent key, which
stays on that machine), so only that machine writes that session's log. An event names no origin and no person: the
receiving machine sets the origin to the QUIC peer the event came from and the person to that peer's person in the
roster. A peer can therefore author events only as itself, and since the uniqueness key is (origin, session, number),
it can't write into another machine's session.

Events are not signed. Signatures would matter only if a third machine relayed them, and they would do nothing for
who may read them. Instead: a machine outside the team can't connect (`PeerProto::accept`, `on_wire`, `dial_loop`);
only the origin serves its sessions' events, checking `may_see` for that peer against the team as it stands at every
push and every history answer; and the receiver keeps an event only if it may see it from the origin's side. The cost:
history is available only while the origin is online. A removed machine keeps what it already received; no design can
take that back.

### Redaction, and where it runs

The hook process reduces its payload before anything leaves it (`activity::reduce`). It reads only the tool's name
(`tool_name`, `toolName`, `toolCall.name` or `tool`) and its input (`tool_input`, `toolArgs`, `toolCall.args` or
`args`), and keeps the tool name, its class (`read`, `edit`, `write`, `shell`, `search`, `web`, `subagent`, `mcp`,
`todo`, `other`) and targets. A file tool's target is its path relative to the repository root (found by walking up to
`.git`, with no git process); a path outside the repository gives none. For `apply_patch`, only the paths on its
`*** Add/Update/Delete File:` lines are read. A shell call's target is a command kind (`git push`, `cargo test`,
`other`), never the command line. Other classes get no target. A prompt event carries nothing: no text, length or hash.

That is all the log ever holds. Content (a prompt's text, a command line, a tool's input and output) leaves the hook
only under a live `watch-full` grant that a grantee is using right then: only in that case does the daemon hand the hook
a one-use ticket, and only with one does the hook read the payload's text. It then goes to that grantee's machines and
nowhere else, and is stored nowhere (Watch in full).

The daemon checks again what it gets (the socket is open to any local process): it works out the class itself from
the tool name and drops a target that isn't a plain relative path or a known command kind (`activity::valid_target`),
keeping at most 16. A machine that receives events checks each one the same way (`activity::tidy`).

A session's label is the name it went by before any title renamed it (`Live::former`), so the title Claude Code writes
from the prompt never reaches the log. It is fixed with the session's activity id (`activity_sessions.label`) the
first time the session logs something, or when a title renames it, whichever comes first, and kept for as long as the
session is remembered: a chat that later loses its old name to another chat still logs by it. Targets are relative to
the repository of the hook's own folder, so an event with targets is tagged with that repository, not the one the
session started in. The person's home folder, or one above it, is never a repository for targets (a dotfiles
repository there would make every file in the home a target), and a path that looks like a URL (`scheme://`, a `?`,
or a part ending in `:`) is no target. Claude Code's hooks (`SessionStart`, `UserPromptSubmit`, `PostToolUse` with
matcher `*`, `Stop`, `SessionEnd`, written by `huddle setup` into its `settings.json`) feed only this log: they print
nothing and never register or reach a session. `PostToolUseFailure` is not installed, because whether an older Claude
Code accepts a settings file with a hook event it doesn't know is unverified. Antigravity's prompt hook, which runs
before every model call, is not logged, nor are opencode's and pi's mail checks (`poll` every few seconds while idle,
and pi's `post-tool-use` at each turn's end), which say nothing about what the session did. Hermes sends its prompt, tool name, stop and end through the bridge. Nothing
is logged in a folder that is off, for `cli` sessions, or with `capture = false` in either the hook's or the daemon's
config.

### Who may see an event

`project::may_see(team, scope, owner, peer, repo, cli)` is the one rule for presence, mail and the activity log: the
peer must be an active member, and then either belong to the session's own person or share a project with the
session's machine that lists the repository. Presence (`Shared::for_peer`) and mail (`receive_to`) call it; the
activity log calls it on push and on history answers (from this machine's side) and on receive and purge (from the
origin's side). Events are scoped by the repository recorded on each event, not the session's current one.

### Store and retention

Events are stored in SQLite (`activity`, with `AUTOINCREMENT` so a purge of the newest rows can't make an id come back
and a watch cursor skip rows) and inserted with `INSERT OR IGNORE`, so a replayed history page changes nothing. The
rule, run at daemon start and with presence's full resend once a minute: drop events older than `keep_days`, then
beyond `max_events`, the earliest to arrive first (arrival order, so a clock that jumps can't evict real rows). This
machine's own events have a limit of their own, `max_events`, because they are the only copy other machines can fetch
as history; teammates' events share another `max_events`, taken first from the machines with the most, so one machine
that sends a lot pushes out only its own share. Each time a teammate's events are taken in, that machine's are cut to
`max_events` at once, so between runs no machine adds more than that. Then session ids not heard of within `keep_days`
and no longer remembered as sessions, and overlaps not heard of within `keep_days`. A received event's time is clamped to when it arrived.

### Replication

Events go to teammates' machines by the same rule as presence and mail, `project::may_see`: a machine sees all of its
own person's sessions, and another person's only where a project both machines are in lists the repository recorded on
the event (`Shared::for_peer` and `receive_to` call the same function). Only the machine that hosts a session numbers
and serves its events; no other machine relays them, so history is available only while that machine is online.

Three frames are appended to `Wire`: `activity` (new events, as they are logged), `activity_pull` (cursors: how far the
asker has each session) and `activity_history` (the answer, with `more` when it stopped early). An engine from before
them can't read them and would drop the link, so they go only on a link whose other end announced `activity-v1` in a
presence received on that same link (`Net::activity_links`), never on what a stored presence said. No existing frame,
field or ALPN changed.

- **Push.** After a hook's events are stored and the lock is let go, the origin sends each capable machine the events
  it may see as the team stands at that moment. A machine that may see none of them gets no frame.
- **Pull.** A machine asks for history when it first hears the feature on a link, after any change to the team or its
  projects, and once per minute at most when a live event skips a number (`GAP_PULL_EVERY`). The origin answers from
  its own rows within `keep_days`, in id order, reading only the repositories the asker may see, 2000 rows at a time
  with the daemon's lock let go between reads, and stops before 2000 events or 1 MiB of JSON. The asker keeps how far
  every page of this pull went (`activity::PullRound`), whether or not it kept the events (it may keep fewer days, or
  see less), and pulls again from there while pages bring something new, for at most 64 pages (`PULL_PAGES`). The
  origin answers at most 64 pulls of one machine in a row, then one every 2 s (`PULL_ANSWER_EVERY`); a pull beyond
  that is not answered.
- **Who is asked or answered at all.** Only a machine of the same person or one that shares a project
  (`Daemon::activity_peer`). Any other machine is never sent an activity frame, not even an empty pull or answer.
- **Receive.** Each event is checked (`activity::tidy`): a ULID session, a number above 0, a known kind, a time within
  `keep_days` (clamped to now), slugs for label and agent, a plain tool name; an unknown class becomes `other` and a
  target that fails the daemon's own check is dropped. Its author is the machine it came from and that machine's person
  in the roster: an event names neither. It is kept only if this machine may see it as the origin's projects stand, so
  a machine can't push events into a project it is not in.
- **Removal.** After any change to the team or its projects, and at daemon and network start, each machine drops the
  teammates' events it may no longer see (by origin and repository), with overlaps whose session has no event left.
  Leaving the team, or being removed from it, drops every teammate's event. A removed machine keeps what it already
  had if it does not run this code.
- **Retention** runs at daemon start and with presence's full resend, once a minute.

Debug builds write every frame a link sends and reads, before QUIC encrypts it, to the file `HUDDLE_WIRE_TAP` names
(one JSON line per frame). `tests/e2e/activity.py` uses it to check that a machine outside the project is sent no
activity frame, and that no planted secret appears in any frame, database, log or hook output.

### huddle watch

`huddle watch` long-polls the daemon (`ActivitySince`) with a cursor of the last event id and overlap id it printed,
kept by the CLI, so a daemon restart loses nothing. The daemon answers with up to 500 rows after the cursor (`since`
applies only to the first call), or waits up to `wait_secs` on `activity_arrived`, which every insert wakes. `--project`
keeps the rows of repositories the project lists from machines in it; `--person` keeps one person's. An overlap passes
either filter when either side does. A daemon from before `watch` answers "bad request", and the CLI says to run
`huddle stop`.

### Overlap warnings

After each event is stored, logged here or received, `Daemon::check_overlap` looks at it if it edited or wrote a file
in a repository: it finds the sessions of other people that edited or wrote the same file in the same repository
within `overlap_minutes` of it, and keeps one row per pair in `activity_overlaps`, the pair ordered by (origin,
session) so it is kept once whichever side comes first. Reads don't count, nor do two sessions of the same person. A
third session makes a new pair. Each machine works out overlaps from the events it may see, so no other scope check is
needed. Rows go when either session has no event left, or with age.

An overlap shows in `huddle watch` (`! overlap acme/api src/lib.rs: alex/api-claude (laptop) and bob/api-codex (desk),
14:02`), in `huddle digest`, and once to the session on this machine: at its next `start` or `prompt` hook, a line
`Huddle: <person>/<label> (<machine>) also edited <file> in <repo> within the last <N> minutes.` goes before any other
hook text, and the row is marked told. That is hook output, not a message: no message, receipt, reply or wake comes of
it, so it can't loop between agents. Claude Code sessions are not told, because their hooks print nothing (but see the next
section, which tells them earlier).

### Saying what one is about to edit

An overlap is found once both people have edited the file, which is late. In 20 recorded Claude Code sessions (12
tasks on a clone of this repository, two models), 75 of the 76 files edited were read first, a median of 37 s before
the first edit (quartiles 22 s and 57 s), no file was named in a plan or todo list ahead, and `PreToolUse` came 0.08 s
before `PostToolUse`. So the moment to tell a session is when it first reads a file a teammate is changing, and the
thing to tell it about is the teammate's recent edits, which needs no one to say anything.

A session holds a file (`src/daemon/intent.rs`): by editing or writing it, for 20 minutes from its last edit of it; or
by saying so ahead with the `editing` MCP tool (`Request::Intend`, files or folders, relative to its folder or full,
30 minutes unless it says otherwise, at most 120, at most 16 paths a call and 32 a session). Paths are normalised as
the activity log's are (`activity::repo_relative`, `repo_relative_intent`): links and `..` resolved, Windows
separators, the repository's own root whatever the folder or worktree; a folder ends in `/`, and a path outside the
session's repository is refused. Holds travel in the session's presence (`SessionInfo::intents`, feature `intent-v1`),
filtered per peer like the rest of presence (`project::may_see`), so a teammate only learns of a hold in a repository
both are in a project for; nothing of a file's contents is sent. A hold is only information: it never blocks an edit.
It ends when its time is up, when the session lets go (`editing` with `let_go`, or Let go on the page), when the
session ends, and when its computer goes (presence is gone). A Huddle without `intent-v1` sends no holds and is told
nothing; its other work goes on.

When a session reads, edits or writes a file a teammate's session holds (folded for case), its hook is told once,
before any other hook text, what Huddle saw, never an end time nobody gave: `Huddle, for your information: bob's
session on xps changed src/lib.rs in acme/api 2 minutes ago, on another branch than yours (main). Nothing is locked and
you need not wait. If your change could clash with theirs, tell them what you are changing (send_message to
bob/~9XAB7K3M@xps) and go on.` A hold said ahead says `said it is about to edit ... for about N more minutes`. For Claude
Code this is the `PostToolUse` hook's `additionalContext`. At most one notice per pair of sessions and file while the
hold lasts (`intent_told`). Who is named follows the inbound policy for that person, as overlap notes do: refuse tells
nothing; accept names the session and both branches and gives its address; hold (the default) gives neither the
session's name nor its branch, both chosen by the teammate, only whether the branches differ, and an address made of the
last 8 characters of the session's activity id (`intent::tag_of`, accepted only when the id is a ULID, so no text a
person chose passes as one). `send_message` resolves `person/~XXXXXXXX` to that one session (`directory::resolve`).

The wording was chosen by what real sessions did with it (Claude Code 2.1.358, `claude -p`, 16 runs, two models): told
of a harmless change on another branch while asked for a one-line comment, 8 of 8 went on and none wrote; asked to
rewrite the function the teammate had just changed on the same branch, 8 of 8 wrote to that session and went on; none
stopped to ask. An earlier wording ("is editing ... for about 21 more minutes ... agree with them who changes what, or
ask your user") made the one interactive session it was tried on stop and ask its person, and pass the 20 minutes on as
the teammate's plan.

The project day says each held file once. Where the two sessions' rows stand next to each other and ran together long
enough, the mark for one file in two sessions (`D.stitch`) is drawn between them, with words for the one who reads them:
`bob's work-api-claude changed it at 14:02, on feat-x`, or on one's own `alice's api-claude turned to it at 14:05`.
Otherwise (a narrow screen, rows apart, sessions only seconds old) the row of the session that turned to it says it in
words (`S.holdLine`). One's own holding session says `Teammates are told it changed lib.rs. Let go` (`view-act`
`let_go`); a teammate's says only what it said it is about to edit and nobody turned to yet.

### Digest

`huddle digest` (`ActivityDigest`) is worked out in the daemon from the events and overlaps in the period that pass the
same filters, with no model call and nothing sent. Per person: prompts, tool calls and distinct files edited. Per
session: machine, label, agent, repository, first and last time, whether its end was logged, prompts, tool calls by
class, shell calls by command kind and the ten files edited or written most. A tool call with several targets is
logged as several events at the same time; the digest counts it once.

### Measured

`tests/e2e/activity_bench.py` times a Claude Code `PostToolUse` hook with capture on and off, and the delay from alex's
hook to bob's `huddle watch` line. Its output on 2026-12-20, in this development container only (Linux 6.18, x86_64,
4 CPUs, Intel Xeon Processor @ 2.30GHz), one run per build:

```
build: target/release/huddle
hook overhead, capture = true: min 13.16 ms, median 16.53 ms, max 24.20 ms, n = 200
hook overhead, capture = false: min 12.47 ms, median 16.10 ms, max 21.25 ms, n = 200
difference of medians (calculated, capture on minus off): 0.43 ms
delivery delay (alex's hook start to bob's watch line): min 7.44 ms, median 8.01 ms, max 10.26 ms, n = 50
  timeouts (no line within 30 s): 0

build: target/debug/huddle
hook overhead, capture = true: min 15.86 ms, median 20.35 ms, max 25.41 ms, n = 200
hook overhead, capture = false: min 14.19 ms, median 17.50 ms, max 40.77 ms, n = 200
difference of medians (calculated, capture on minus off): 2.85 ms
delivery delay (alex's hook start to bob's watch line): min 13.88 ms, median 17.14 ms, max 21.66 ms, n = 50
  timeouts (no line within 30 s): 0
```

The delay includes the hook process's own time and the watch long-poll wake; both machines ran on one box over the
local network, on one clock. The hook overhead was measured on a machine in no team: in a team, the hook's request
also passes its events on to each teammate's machine that may see them before it answers, and that cost was not
measured. Runs of an earlier build of this change on the same container gave a difference of
medians of 1.02 ms (release) and -1.21 ms (debug), so a single run does not separate the cost of capture from the
spread between runs. The capture map measured a release-build hook median of 14.51 ms before this change; that number
is quoted here, not measured again.

## Finding something again

`huddle find` and the page's Find screen (`GET /api/search`, `src/daemon/web/search.rs`, `src/web/search.js`) search
what this computer keeps: the turns of its own person's sessions (`history.db`: prompt, reply and the files each
turn changed), the activity log (what agents did, metadata only, teammates' included) and the messages it keeps
(`mail_kept`). Nothing is asked of another computer and nothing leaves this one.

- **Words.** Plain words, case ignored, every word must stand at the start of a word of the record ("e" is in
  "edit", not in "acme"; "rs" is in "login.rs"): prompt, reply or a changed file's path for a turn; label, file or
  command, tool, repository, person and agent for what an agent did; the text of a message. Quoted words are one
  phrase. Then narrowing, which composes: person, project, repository, branch, file, session, kind and a period.
- **Order.** Days newest first; within a day, matches whose words are in what was asked or answered, a message, a
  file name or a command (`rank` 2) before matches only in a session, repository or person name (`rank` 1).
- **Who may see what.** The same rules as everywhere else, applied at the time of the search, not copied into an
  index: an event counts when it is this computer's own or `project::may_see` allows it for a project the person is
  in now (so a person taken out of a project stops finding its work at once); a guest's copy of a teammate's turn
  counts only while both are in a project that lists its repository. Retention is applied in the query too: nothing
  older than `[activity] keep_days` or `[history] keep_days` is returned even before the prune that deletes it has
  run, and `huddle history clear` leaves nothing to find because there is no second copy.
- **Saying what is there.** Each answer carries how far back each store keeps things (`kept`), how many records the
  narrowing leaves before words (`recorded`), so "no match" and "nothing recorded" are told apart, and, for a
  teammate's work, that only metadata reached this computer (`shared_only`). The branch is known only for turns
  recorded by this computer's own hooks from this change on (read from `.git/HEAD` at the prompt); the activity log
  and live sessions hold none, and narrowing to a branch says how many records it leaves out for that reason.

### Measured: no index

`tests/e2e/find_bench.py` fills a fresh home with a kept history and times `huddle find --json` 15 times for each
search, as a whole process (start, the request, the answer). Its output on 2026-12-28, in this development container
only (Linux 6.18, x86_64, 4 CPUs), release build, medians, with what the daemon reports of its own time:

```
9000 turns (34.9 million characters), 50000 events, 5000 messages; history.db 89.1 MB, network.db 26.1 MB
a rare word (3 turns)          277.0 ms   inside Huddle 240 ms (turns 86, changes 145, messages 8)
a common word (4798 matches)   306.9 ms   inside Huddle 225 ms
two words                      253.8 ms   inside Huddle 251 ms
a file path                    315.6 ms   inside Huddle 340 ms (turns 158)
a common word, one person      228.7 ms
a common word, the last 2 days  55.5 ms

27000 turns (106.0 million characters), 100000 events, 5000 messages; history.db 269.1 MB, network.db 49.4 MB
a rare word                    573.6 ms   inside Huddle 540 ms (turns 358, changes 170)
a common word                  362.7 ms
a file path                    612.2 ms   inside Huddle 683 ms (turns 491)
a common word, the last 2 days  84.8 ms
```

9000 turns is 300 a day for 30 days; the second fill is three times that. How many turns a heavy user's computer
keeps was not measured. A plain scan answers in about a third of a second at the first size and under two thirds at the second,
and the page waits 180 ms after the last key before it asks, so an index (SQLite FTS5) was not added: it would be a
second copy of every prompt and reply that clearing and expiry must also reach, and a cost on every hook write, for
a gain these numbers do not need. The largest part at the first size is reading the activity log (about 145 ms for
50000 events, whatever the words); that is the first place to look if a search is ever too slow. These are one
container's numbers; a slower disk was not measured.

## Grants

A grant is how the person who owns a session gives one named teammate one right over it, for a while. Code:
`src/grant.rs` (the type, its signed bytes and the checks) and `src/daemon/grants.rs` (issue, list, revoke, transport,
voiding). This part builds the grant itself and the one check; what each right then lets the grantee do comes with the
part that uses it.

**Rights.** `watch-full`: see the content the metadata-only activity log leaves out. `approve`: answer approval
requests from the session. `drive`: send prompts into the session. All three can be issued, listed, revoked and
checked now. `watch-full` is used by Watch in full and to join a session (Joined sessions), `approve` by the
approval gate, and `drive` by passing the driver right of a joined session.

**The type.** `grant::Grant`, fields in this order, since the order fixes the signed bytes:

| Field | |
|---|---|
| `v` | 1 |
| `id` | a ULID |
| `grantor`, `grantee` | person names (lower case letters, digits and `-`, 1 to 64), never the same |
| `to` | the grantee's machines that get it: each an endpoint and the `ts` of its member entry on the issuing machine; sorted by key bytes, no repeats, 1 to 16 |
| `right` | `watch-full`, `approve` or `drive` |
| `project` | the project's id (32 hex digits) |
| `session` | `null`: every session of the grantor's that the project covers; else the session's machine (`origin`) and its activity id (the `session` of `huddle watch --json`) |
| `issued_at`, `expires_at` | ms; at least 1 minute and at most 7 days apart |

**Signed bytes.** `Signed::new(grant, key, domain, "grant-v1")`, where `domain` is `<team id>/<founder>` (the key
verification records use the same pair, since a copy of a team can take its id but not its founder). The signature
covers `tincan/1/<team id>/<founder>/grant-v1/` followed by `serde_json::to_vec(grant)`. `Option` fields serialize as
`null`; no field is skipped. A revoke (`GrantRevoke { v, grant, person, at }`) is signed the same way with the kind
`grant-revoke-v1`, so neither signature passes as the other. The verifier re-serializes the body it parsed, so a body
with a field this build does not know fails verification and is dropped. A later change to how any field serializes
would make old grants fail too: that fails closed, but would end grants on upgrade without saying so.

**Issuing.** `huddle grant bob watch-full --session api-claude --for 2h` (or `--project api` for every session in a
project). The daemon checks, in this order, and refuses with a sentence that says which: this machine is in a team; bob
is a teammate, not this person; at least 1 minute and at most `[grants] max_hours` (default 8, clamped to 168); bob's
machine keys are verified on this machine in person (a mark from before confirmation windows does not count); this
machine and a machine of bob's are in the project; the session runs on this machine (a session grant is issued on the
session's own machine, by name, `person/name` or activity id) and the project lists its repository (with no
`--project`, exactly one live project this machine and bob share must list it); the person has fewer than 64 live
grants from this machine. `to` is then bob's active machines in that project, each with the member entry it has now:
being verified means each was verified with that entry. Then the same window as key verification opens (Confirming in
person), saying who gets which right over what, until when, which of bob's machines, and what the right means
(for `watch-full`: that bob sees prompts, commands, file edits and tool output, secrets in them included). When the
person confirms with the code, the daemon checks it all again; if bob's machines or the project changed while the
window was up, nothing is given. Otherwise it signs the grant with this machine's key, keeps it, and sends it.

**Where grants live, and why.** Point to point, with a local table on each machine that holds a copy. A grant goes to
the grantor's own active machines (each enforces it for its own sessions) and to the grantee's pinned machines that are
active (they need to know what to ask for and what to show): `grant::targets`, and never anyone else. The other option,
putting grants in the replicated team state, would tell every member, people outside the project included, who may
watch whom. On a link, grant frames (`grant`, `grant_revoke`, appended to the wire enum) go only if the other end
announced `grants-v1` in its presence on that very link, the same gate as the activity log's, so an older engine is
never sent a frame it can't read. The first time a link announces it, this machine sends that peer the live grants it
is a target of (only a grantor's machine sends grants) and the revokes of those. A machine that gets a grant keeps it
only if `grant::accept` passes: well formed, signature good, signed by an active machine of the grantor's, sent by
this machine or an active machine of the grantor's, issued no more than 5 minutes ahead of this machine's clock, not
expired, and for this machine (its session's origin, a machine of the grantor's, or one in `to`). A grantor's machine
that keeps a new grant passes it on to the other targets.

**The check.** `grant::may_use` is the one function a use of a right goes through, on the machine the session runs on
(`Daemon::may_use`, which reads the store; phases that use `approve` and `drive` call it and nothing else). It returns
the first held grant that passes `grant::check`, or the denial of the grant that got furthest. The rules, in order, each
with the denial it gives:

1. the grant is for this right and this person (`NoGrant`);
2. it is not revoked or void here (`Revoked`);
3. now is before its effective expiry, with no leeway (`Expired`);
4. it was issued no more than 5 minutes after it arrived here (`Future`);
5. its signature is good for this team and kind (`Signature`);
6. it was signed by an active machine whose person is the grantor (`Signer`): a grantor machine removed from the team
   ends the grants it signed;
7. this machine is the grantor's and active: only the grantor's own machines enforce (`NotOwner`);
8. for a session grant, this is the session's machine and the session it names (`Session`);
9. the machine asking is active and is the grantee's (`Machine`);
10. it is in `to` with the member entry it has now: a machine of the grantee's added later, or one that left and came
    back, gets nothing (`NotPinned`);
11. the project stands, is not archived, holds this machine and the asking machine, and lists the session's repository
    (`Project`);
12. `project::may_see` holds for the asking machine and the session's repository, so the one scope rule still decides
    who may see a session at all (`Scope`).

Rule 11 asks for everything `may_see` asks of another person's machine, so no team makes 11 pass and 12 fail. Rule 12
is kept so that a later change to `may_see` still applies to grants; its test checks the rule itself where `may_see` is
false. Each rule has a unit test in `src/grant.rs` that fails when the rule is taken out.

**Clocks.** Expiry is decided only on the enforcing machine, on its own clock, with no leeway: a grant is live while
`now < min(expires_at, received_at + (expires_at - issued_at))`. So a grant lasts no longer after it arrived than it was
issued for, and an issuer clock that runs ahead cannot lengthen it. A grant issued more than 5 minutes ahead of the
receiving clock (a policy choice), or already expired, is refused on receipt. The grantee's machine works out the same
thing on its own clock for what it shows; that is not the enforcement. A rollback of the enforcing machine's clock
lengthens a grant, and nothing guards against it.

**Revoking.** `huddle revoke <id>` (or `--to <person>`, `--right <right>`, `--all`) takes back live grants given by or
to this machine's person. It needs no window, since it only lowers rights. The machine signs a revoke, keeps it, and
sends it to the grant's targets; every machine that keeps a new revoke passes it on to the grant's other targets. A
revoke is kept from any team member whose machine signed it as themself (removed members too, since it only lowers
rights) and, when the grant is known here, only from its grantor or grantee. A revoke for a grant not seen yet is kept
as well, so the grant gives nothing when it comes. Revokes are kept for 7 days plus 5 minutes plus a day after they
arrive (`TOMBSTONE_KEEP_MS`): a grant lasts at most 7 days from `issued_at`, which comes before any revoke of it, so a
copy replayed after its revoke is gone has expired. A grant that expired is listed by `huddle grants --all` for a day,
then dropped. A revoked or voided grant is kept until a day after it would have ended, however long ago it was revoked:
a machine sends a revoke only with the grant it revokes, so a grantor or grantee machine that was offline for days
after the revoke still hears it on its next link while the grant could be live there. The daemon prunes every 60
seconds.

**Offline.** Grants fail closed on delay: a machine that has not heard of a grant gives nothing. Revokes can be late. A
session grant is issued on the session's own machine, and revoking it there stops it at once. A project grant revoked
on another machine keeps working on the enforcing machine until that machine hears the revoke, from any grantor machine
or from the grantee's, at worst until it expires; `huddle revoke` names the machines that have not heard yet.

**Voiding.** After every change to the team or its projects (next to each activity log rescope), each machine voids the
grants it holds that the team no longer allows: signed by a machine that is no longer the grantor's active machine; no
pinned grantee machine left active with the entry it was pinned with; or a project that is gone, archived, or no longer
holds a machine of the grantor's or a pinned machine of the grantee's. `may_use` already gives nothing for these; voiding
writes a revoke row of its own (`void`, unsigned), so adding the person back to the project or the team never revives
the grant. A machine that leaves the team, or is removed from it, drops all its grants and revokes.

**Store.** `grants` (one row per grant: the signed JSON, when it arrived, its effective expiry here, and the fields
lookups use) and `grant_revokes` (signed revoke or local void, reason, when it was kept). Content that a right makes
visible is never put in either, nor in any other table (Watch in full).

**Limits.** A grant proves that this machine's key signed it after a window this daemon started was answered with the
right code. A program running as the same user can still produce one by the routes in Confirming in person (it can read
`machine.key` and sign one itself). A team member can send revokes for made-up grant ids; each is kept as a tombstone
until it ages out, and nothing bounds how many. Engines without `grants-v1` never receive grants; a mixed team gets no
grants between those machines. That was not tested with `tests/e2e/mixed_versions.py`.

## Watch in full

The first use of a grant: with a live `watch-full` grant, the grantee's `huddle watch` shows, for the sessions it
covers, what the activity log leaves out: the prompt's text, the command line, the tool's input (compact JSON, without
the command) and its output. Code: `src/daemon/watchfull.rs` (both sides), `grant::Content` and `grant::tidy_content`,
`activity::content` (what the hook reads), `Wire::ContentWanted` and `Wire::Content`.

**The subscription.** A grantee's machine asks for content only while a `huddle watch` that follows (no `--once`) runs
on it: the CLI asks `ActivitySince` with `content: true`, and the daemon notes that connection until it closes. When
the first such watch starts, when the last ends, when a grant to this person arrives or is revoked, when a grantor's
machine first announces `watch-full-v1` on a link, and every 60 seconds, the grantee's machine works out the grants it
holds that are for its person, `watch-full`, not revoked, live on its own clock and that name this machine with its
current member entry. It sends each active machine of each grantor that takes watch-full frames a `content_wanted`
frame with that grantor's grant ids (at most 64). With no watch left it sends each an empty list and drops what it
holds.

The grantor's machine keeps, per grantee machine and per link, only the ids it holds that are its person's, live, not
revoked, of `watch-full`, that name that machine with its current entry, and, for a session grant, are for a session on
this machine. That set ends when the link closes, when the grantee asks for none, and when a grant in it is revoked,
voided or ends (checked every 60 seconds).

**Capture by ticket.** When a session's hook sends a `prompt` or `tool` event and the daemon logs it, the daemon looks
for grantee machines that asked, on the link they take watch-full frames on now, under a grant that `Daemon::may_use`
says gives their person this session now. Only if there is one does the hook's answer carry a one-use ticket
(`HookReply::content`, a ULID, good for 30 seconds). Only with a ticket does the hook read the payload's text
(`activity::content`): for a prompt, `prompt` or `lastUserInput`; for a tool call, the command (`command` or `cmd`, read
as `reduce` reads it), the rest of the input as compact JSON, and the output (`tool_response`, its `llmContent`, or
`toolResult`), as text or compact JSON. These keys are those of the payloads in `src/activity.rs`'s tests; other agents'
payloads are unverified. The hook sends them back with the ticket (`HookContent`, waiting at most 2 seconds). The daemon
takes the ticket once, runs `may_use` again (a grant may have been revoked since the ticket), and sends a `content`
frame to each machine that still passes, naming the grant it goes under. Without a ticket nothing changes from before:
no content is read, and nothing leaves the hook. (Since the history step, a hook also gets a ticket when this machine's
history keeps its session's turns: the content then goes to this daemon, is kept in `history.db`, and is sent on only
as above.) A folder that is off never gets a ticket: the daemon returns before it
logs anything. A request on the socket can't make content go anywhere it would not go anyway: a made-up ticket is
refused, and a real one sends only to the machines that asked and that `may_use` allows.

**Caps.** Each field is made printable, has direction overrides and invisible characters taken out, has team links
replaced, and is cut to its cap with a trailing `…`: prompt 4,000 characters, command 2,000, input 4,000, output
4,000. This runs in the hook, on the session's machine and on the grantee's, so each side holds to the caps whatever the
other did. A content frame whose event serializes to more than 20 KiB is not sent.

**On the grantee's machine.** A `content` frame is kept only while a watch asks for content, for a grant this machine
holds that is for its person, names this machine with its current entry, is not revoked and is live on its clock, from
an active machine of the grantor's, and, for a session grant, from that session's machine. Anything else is dropped,
and the log line names only the machine it came from. What is kept is shown by `huddle watch` as `content` rows,
checked against the grant again when they are read, with the session's label and repository from its activity event,
or `?` before that arrived.

**What is where, and for how long.** Content is never written to SQLite, to a file, to `daemon.log` or to the debug
log, and never put in presence, session info, messages or any older frame. (Since the history step, one exception, on
the session's own machine only: the content of a person's own session is also kept in their `history.db`, for their
page; see "History and the project view". Nothing a grantee gets is kept.) In memory:
- on the session's machine: the tickets (an event's session, number, time, kind, tool and repository, never content),
  at most 1,000, each for at most 30 seconds; the content itself only while the daemon sends it on;
- on the grantee's machine: a buffer of at most 1,000 rows and about 4 MiB (the oldest goes first), only while a
  following `huddle watch` runs there. When the last one ends its rows go, and when a grant is revoked or voided, the
  rows that came under it go.

What the grantee's terminal shows, and anything that records it (scrollback, a file `huddle watch` is piped into), is
outside Huddle.

**Who on the grantee's machine can read it.** The right is the grantee person's, and on their machine Huddle can't
tell the person from any other program running as their user. `huddle watch` asks for content only when no agent's
variables are set (`main.rs`, `wants_content`), and says so on its error output when it leaves content out. That is a
courtesy, not a boundary: an agent's shell tool that unsets those variables, or any program that sends
`activity_since` with `content: true` to the daemon's socket, gets the content rows this machine holds, and so does
the agent's provider, if the agent puts them in its context. A review showed this with `AI_AGENT` set before the
courtesy existed. So a grantee who runs agents with shell tools on the machine that watches should know that those
agents can read what the grant shows: prompts and tool output of the grantor's session, secrets included. Gating
content behind a confirming window, or a viewer process the daemon starts itself, would be stronger; neither is
built.

**The debug tap.** Debug builds with `HUDDLE_WIRE_TAP` set write every frame a link sends and reads to that file,
content frames included (`tests/e2e/grants.py` uses it to check where content went). Release builds have no tap.

**The owner sees who is watching.** When a grantee machine starts asking under a grant, the grantor's machine shows a
desktop notice, "Huddle: watched in full", saying who watches what from which machine and how to stop it (`huddle
revoke <id>`). Each start and stop is a `watching` row in `huddle watch` (the last 200 are kept, in memory), and
`huddle grants` lists who is watching under each grant now, from which machine and since when.

**Wire.** `content_wanted` and `content` are appended to the frame enum and go only on a link whose other end announced
`watch-full-v1` on that very link. An engine without it never receives either, so a mixed team gets no watch-full
between those machines (not tested with `tests/e2e/mixed_versions.py`). `ActivitySince.content` and
`ActivitySince.notices`, `HookReply.content`, the cursor's `content` and `notices`, and the page's `content` and
`watching` all default to nothing, so older clients and daemons read each other as before. A daemon sends `watching`
rows only to a client that sets `notices`: an older `huddle watch` drops the cursor's `notices`, so it would get the
same rows back at once and ask again, without end.

**Replies while hosted.** While a Claude Code session is hosted (`huddle host`, Joined sessions) with a guest in it,
its `Stop` hook also gets a ticket, and the hook reads Claude's last message from the payload's
`last_assistant_message` (Claude Code's hooks reference; that it is there at runtime is unverified) into
`Content.reply`, capped at 4,000 characters like the other fields. The `content` frame of a `stop` event carries the
reply and nothing else, and goes only to that hosted session's guests that asked under a live grant; `huddle watch`
shows it as a `[reply]` row. So while a session is hosted, a watch-full grant shows its guests more than it did
before: the window that gives the grant says so ("While you host a session with `huddle host`, guests also see
Claude's replies in it."). Grants given before this build were confirmed under a window that did not say it. A session
that is not hosted, or hosted with no guest, gets no ticket at `Stop`, as before.

**Limits.** While a grant is watched, each prompt and tool hook makes one more local request; the added time was not
measured. A grantee sees whatever the session's prompts and tools carry, secrets included; the window says so when the
grant is given.

## Approval gate

The use of `approve` grants: a project's policy names which tool calls of its sessions wait for a named teammate's
approval, and the gate lets such a call run only on that teammate's signed allow. Every request and answer is kept in
a hash-chained approval record that `huddle approvals verify` checks offline. Code: `src/approval.rs` (the request,
the answer, their hashes and checks, the record's rows, the bundle and its offline checks), `src/gate.rs` (the policy
and how a call is matched), `src/gatehook.rs` (the hook the agent runs), `src/daemon/gate.rs` (the gate's side in the
daemon), `src/daemon/approvals.rs` (asking and taking answers), `src/daemon/approver.rs` (the approver's side) and
`src/daemon/record.rs` (the record, its export, the settings watch and heartbeats).

### Policy

`huddle gate set PROJECT RULE... [--approver NAME]... [--wait 5m]` sets one project's policy; `huddle gate clear
PROJECT` takes it away. A rule is terms joined by `+`, all of which must hold; a call is gated when any rule matches.
Terms: `all`, `writes` (the classes `edit`, `write`, `shell`, `mcp` and `other`, so an unknown tool is gated),
`tool:GLOB` (the raw tool name, case-sensitive), `class:CLASS` (a class of the activity log), `command:KIND` (a command
kind of the activity log, such as `git push`) and `path:GLOB` (repository-relative, `*` within a part, `**` across
parts, `?` one character). Limits: 32 rules, 8 terms a rule, 200 characters a term, 16 approvers.

`command:` is best effort: segments are split at `&&`, `||`, `;`, `|`, `&` and newlines, and subshell parentheses
are read as spaces. Each word loses its quotes and backslash escapes as the shell would take them off (`g''it` is
`git`). Before the program, assignments, the shell words `!`, `{`, `}`, `if`, `then`, `elif`, `else`, `do`, `while`,
`until` and `time`, and the wrappers `command`, `builtin`, `sudo`, `doas`, `env`, `nohup`, `npx`, `nice`, `ionice`,
`stdbuf`, `setsid`, `timeout`, `taskset` and `chrt` (with their options, the values those take, and the duration or
mask the last three take) are skipped. git's own options before its subcommand (`-C DIR`, `-c X=Y`, `--git-dir`,
`--work-tree`, `--no-pager`, ...) are skipped too. `find -delete` counts as `rm` as well as `find`. A segment is opaque,
and matches every `command:` term, when the command holds `$(...)`, backticks, `<(` or `>(`, the program has a `$`,
`env -S` comes first, or the program runs code that is not seen here: a shell (`sh`, `bash`, `zsh`, ...), `eval`,
`exec`, `source`, `.`, `xargs`, `watch`, `parallel`, `script`, `busybox`, an interpreter (`python*`, `perl`, `ruby`,
`node`, `deno`, `bun`, `php`, `lua`, `pwsh`, `osascript`, `tclsh`, `Rscript`), `awk` and its kin, or `find` with
`-exec` or `-ok`. A shell call whose input has `tty: true` (a process that takes input later) is opaque as well. What
stays outside: any other program can run any command itself (a build script under `cargo build`, a `make` target, an
npm script), and an alias or function the shell defines is not known here. Treating every program not on a short list
as opaque was not done: it would make `command:git push` gate nearly every shell call, which `class:shell` already
does. `class:shell` is the sound rule for shell commands.

`path:` sees `file_path`, `notebook_path` and `path` in any tool's input (MCP tools' too) and the files a Codex
`apply_patch` names; paths inside shell commands are never seen. Each path is placed with links resolved as far as it
exists (the longest part that exists is resolved, the rest taken as written), so a new file written through a linked
folder is placed where it lands. A path inside a repository that cannot be written as a plain relative path (a part
that is not UTF-8 or holds a control character) matches every `path:` term. Globs are compared without regard to
case on macOS and Windows, whose usual file systems do not tell `Migrations` from `migrations`, and with regard to
case elsewhere.
A policy with a `path:` term makes Claude Code's matcher `*`, since any tool can name a file.

The wait is 30 s to 540 s (default 300 s). With no `--approver`, anyone the owner gave an approve grant over the
session may answer. Which policy applies: a call is judged in several repositories, in this order: the working
folder's (its root's `origin` URL, as git reports it, cached 30 s), the session's as it was registered, every one this
session's calls were seen in before on this daemon (up to 8 a session, for the last 1024 sessions, in memory), the
repository of each file the call names (judged with its paths there), and the repository of each folder a shell
command names with `git -C`, `--work-tree=` or `cd`. For each in turn, of this machine's projects that are not
archived, hold this machine and list that repository, in project-id order, the first whose policy has a matching rule
decides the rule, the approvers, the wait and the repository the request names. So rewriting a checkout's origin URL
does not take a session that was seen in it out of its policy, and an edit of a covered checkout from a sibling or a
parent folder is gated. What stays outside: a repository is named by its origin URL, which the agent can change; a
session whose first call in a checkout comes after such a change, or a daemon restart, is judged by the new URL. A
repository that no project lists is not gated, whatever the call does there.

Where it lives: a policy is a `policy` row of the owner's approval record, sealed by the machine key, and the daemon
folds the latest row per project into memory at start and after each change. Not `config.toml`, which an agent can
edit without a trace: an edit to a policy row breaks the record's hash chain, and each request carries the hash of the
policy it was judged under (`policy_hash`, blake3 with the context `huddle gate policy v1` over the policy's canonical
JSON), which `huddle approvals verify` checks against the latest policy row before it. Per project, because approve
grants are per project or per session within a project (grant rule 11).

### Request and answer

The request, signed by the gate machine with the kind `approval-request-v1` under the team's domain (`{id}/{founder}`):
`v`, `id` (a ULID), `nonce` (16 random bytes as hex), `owner`, `origin` (the gate machine), `session` (the activity
id), `label`, `repo`, `agent`, `subagent`, `mode` (the permission mode), `tool_use_id`, `tool`, `cwd` (exact, at most
1024 bytes), `input_hash`, `input_len` (at most 65536), `project`, `rule`, `policy_hash`, `created_at` and `deadline`
(the gate's clock). The input itself travels beside the signed body, as canonical JSON: every object's keys sorted by
their UTF-8 bytes, compact, as serde_json writes strings and numbers. The hook computes it once; the daemon requires
that re-parsing and re-writing the bytes gives the same bytes, else it denies. An integer beyond 64 bits is read as a
float, and the hash binds the rounded value.

Hashes, each blake3 in derive-key mode with its own context: `input_hash` (`huddle tool input v1`, over the canonical
input) and `request_hash` (`huddle approval request v1`, over the domain, id, nonce, owner, origin, session, agent,
tool_use_id, tool, cwd and input_hash, each with its length first, then `created_at` and `deadline`).

The answer, signed by the approver's machine with `approval-answer-v1`: `v`, `request`, `hash` (the request's
`request_hash`), `nonce`, `owner`, `origin`, `session`, `grant` (the approve grant it is given under), `approver`,
`decision` (`allow` or `refuse`), `note` (one line, at most 500 characters, tidied), `at` (the approver's clock,
information only) and `expires_at` (the request's deadline). The gate takes an answer only if: it came from the
machine that signed it; that machine is an active one of the approver; a request of that id waits; the request was
sent to that machine; `check_answer` passes (well formed, signature, request, nonce, origin, owner and session equal,
the hash recomputed, the deadline equal and not passed on the gate's clock, `at` within 5 minutes); `may_use` finds the
named grant still gives the approver approve over the session; and the request id is not used yet (`approval_used`,
written in the same transaction as the answer row). A retried identical call gets a new id, nonce and time, so a new
hash: an answer is used once. Every other answer is an `answer_rejected` row (at most 8 per request), and the call
waits on.

Requests go only to machines of teammates for whom `Daemon::may_use` finds a live approve grant covering the session,
and only on links that announced `approvals-v1`. The frames are `approval_ask`, `approval_received`,
`approval_answer` and `approval_settled`; no ALPN string and no existing frame changed.

### The gate in Claude Code and Codex

Claude Code runs `huddle gate-hook claude-code --budget B` as a `PreToolUse` hook with `onFailure: "block"`, a
`timeout`, a `statusMessage` and the matcher; Codex runs the same with `codex`, matcher `*`. The entry is written only
while a policy exists and the gate is on. The hook reads the payload (at most 3 s), asks the daemon `GateCheck`, and
prints nothing and exits 0 to allow (silence leaves the person's own permission prompt in place; the gate never prints
"allow"), or prints `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny",
"permissionDecisionReason":R}}`, writes R on stderr and exits 2. The reasons name the approver and their note (marked
as a teammate's words, not the user's), or say that no answer came, that no teammate holds a live grant, that every
approver's queue is full, that the input is too large, or that the gate could not check the call. No reason mentions
`huddle gate off`.

A rule that waits for you. A policy whose approvers are `["@you"]` (`gate::YOU`; the page's "you", `huddle gate set
... --approver me`; it names no teammate beside it) sends nothing to anyone: for a call it gates, the daemon answers
`ask` and writes an `asked_here` row (tool, input hash, project, rule, permission mode), and the hook prints
`{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":R}}` and
exits 0, so Claude Code asks its own person, also for a call its own allow rules or mode would let through. Their
answer is Claude Code's, not signed and not seen here; a post-tool report of that call writes no `ungated` row. It asks
only for Claude Code in the modes `default`, `acceptEdits`, `plan` and `auto`. Codex's hooks page says an "ask" is
parsed but not supported and the call continues, so for Codex the call is refused (`denied_local`), as it is in
`bypassPermissions`, `dontAsk`, an unknown mode or none, where Claude Code's documents do not say an ask is shown. A
hook that does not know `ask` reads such a verdict as a deny with its reason, and an older daemon that folds the
policy finds no teammate named `@you` (no person can have that name) and refuses: the call stays gated either way.
`tests/e2e/gate_ask_claude.py` checks Claude Code's side against the real program with a stand-in model API: on
2026-12-29, Claude Code 2.1.358 on Linux asked (a `can_use_tool` request in stream-json) in every mode named above and
also in `dontAsk` and `bypassPermissions`, with and without an allow rule covering the call, and the call ran only when
allowed; without the hook the allow rule let it run; `claude -p` with no one to answer refused it. The interactive
terminal prompt itself was not run. Changing the approvers from teammates to you, or back, goes through Huddle's
window like every other change of approvers.

Timing ladder, from the policy wait W and the largest wait Wmax among the policies: the request's deadline is
`created_at + min(W, budget - 20 s)`; the hook's own deadline is the budget, `Wmax + 20 s`, from its start; the
settings timeout is `Wmax + 40 s`. So the gate denies with its own reason before the agent cancels the hook, and Wmax
+ 40 s is at most 580 s, under the daemon's 600 s limit on a waiting request.

Fail closed: the hook denies on an unreadable or empty payload, a missing `session_id`, `tool_name`, `tool_input` or
`tool_use_id`, an input over 65536 bytes or not canonical, an error on the socket, no verdict within the budget, an
older daemon that does not know `GateCheck`, and a panic (its panic hook prints the deny and exits 2). An older huddle
binary that does not know `gate-hook` exits 2, which blocks. The daemon denies a call in a folder the configuration
turns off (no teammate can be asked), and a working folder longer than 1024 bytes, as `denied_local` rows.

The cost of `onFailure: "block"`: while a policy exists, a missing, moved or crashing huddle, or a daemon that cannot
start, denies every call the matcher reaches, in every Claude Code session of this user, including in repositories
with no policy (matching needs the daemon), and Claude cannot repair it. The ways out: `huddle gate off` at a terminal
(it removes the gate entries itself, so it works with the daemon down, and is recorded as `gate_off`, or as `gate_off
{offline: true}` at the daemon's next start from `~/.huddle/gate-off-pending.json`); `huddle setup --remove`; starting
`claude --settings '{"disableAllHooks": true}'` (in Claude Code 2.1.353 `disableAllHooks` in a `--settings` file
switched off that file's own hooks; that it switches off the gate in `~/.claude/settings.json` was not run, and in the
project's `settings.local.json` it did not switch off a `--settings` hook); editing `~/.claude/settings.json`. The last two are not recorded as
such: the settings watch and ungated rows show them where they can (below). Claude Code older than 2.1.295 may not
know `onFailure`; `huddle gate set` and `gate on` warn when `claude --version` reports an older version or none (the
cutoff is from documentation, unverified).

What ran: the post-tool hooks of Claude Code (`PostToolUse`, `PostToolUseFailure`) and Codex (`PostToolUse`) carry
the call's id, tool, input hash and canonical input (when it fits 65536 bytes). For a call the gate decided, the
record gets `ran` (the approved input), `ran_changed` (another input) or `ran_after_deny`; for one it denied here
without asking, `ran_after_deny`; for one it made no request for and a policy gates, `ungated` (below).

Other agents: only Claude Code and Codex are gated. Gemini CLI, Antigravity and Copilot CLI are not, because a failing
or timed-out hook does not block there, so a crash would let a gated call run; `huddle gate set` says so, and so does
`huddle approvals verify`. For the Antigravity CLI this was checked (1.6.1, Linux): its deny blocked every call it was
given, but a pre-tool hook that exited 1 or ran past its timeout let the call run, and only organization-required
hooks can fail closed, which Huddle cannot install; a gate there would allow what it could not check, so there is
none. Their post-tool hooks send nothing to the gate in this phase, so the record shows nothing of them. opencode and
Cursor have no gate. The Codex entry was checked against Codex 0.179.0 on Linux: Codex reads `onFailure: "block"` (a
crashed or timed-out pre-tool hook then blocks), an approver's allow let the call run, a refusal blocked it with the
note, and a missing `huddle` binary blocked it. Codex shows its shell tool to hooks as `Bash` with the command as a
string, and `apply_patch` with the patch in `command`; the gate reads both. Codex asks once to trust the changed
hooks (the new `PreToolUse` entry asked for trust; the five already trusted stayed trusted), and `codex exec` runs an
untrusted hook not at all, without a word, so a session gates nothing until it is trusted (inferred from that; a gated
call before trust was not run).

### Approving at the approver's computer

The approver's machine checks an `approval_ask` before it keeps it: well formed, signed by the origin, which is an
active machine of the owner, under a grant held here that gives this person approve (the grantor is the owner, signed
by an active machine of theirs, this machine pinned with its current entry, not revoked, not ended, a session scope
that covers the request), created not after its clock allows, not past its deadline, and not seen before. It answers
`approval_received` with `queued`, `busy` (at most 32 waiting, 8 per origin; and from one gate machine at most 20
asks a minute and 4 MiB of input an hour) or `refused`, and keeps a `received` row with the signed request and its
input. A `busy` writes a `queue_full` row at most once a minute per gate machine. A notification says whose session
asks for which tool and until when, at most once a minute per gate machine (`huddle approvals` lists every request that
waits); it never carries the input. These bounds are policy choices: a gate machine, or a program running as its
owner, that keeps asking and withdrawing can still add up to 20 `received` rows a minute, and the record is never
pruned. When the input has `tty: true`, the window and terminal say that what the agent writes to that process later
is not gated and will not be shown.

`huddle approvals` lists what waits; `huddle approvals answer [ID]` (earliest deadline first) prints the whole request
on the terminal and opens the approval window, titled "Huddle: approve at this computer": the session, repository,
folder, permission mode, rule and deadline, the input as `render_input` gives it (a diff for edits, `$ command` for
shell, every field exactly after), at most 16,000 characters with a mark for what is not shown, and the first 16 hex
digits of the request hash, which the terminal shows too. Allow needs the code the terminal printed; Refuse needs no
code, like `verify --forget`, since it only lowers what happens; a note is optional and the agent is shown it. Close
answers nothing. A request gets at most 3 windows, a window opens only with 20 s or more left, and the window closes
when the request is settled elsewhere. `huddle approvals refuse ID [--note ...]` refuses from the terminal. The
answer is signed, recorded as `answered` and sent; if the gate is not connected it is kept and sent when it next
announces `approvals-v1`, until the deadline.

Away: requests that pass their deadline leave the queue as `expired_unanswered`, and the gate denies on its own
timeout.

The gate's daemon stopping: no request waits across a restart. At its next start the daemon writes a `withdrawn` row
marked `abandoned` for each request of its team that has no `answer`, `timeout`, `no_approver`, `busy` or `withdrawn`
row. An answer that arrives for a request this machine made and that no longer waits (decided, withdrawn, or abandoned)
is an `answer_rejected` row when its signer sent it, at most 8 per request, so the approver's record and the gate's
agree. Owners cover absences by naming several approvers, or none, which means anyone with a live grant.

### The approval record and `huddle approvals verify`

Each machine keeps one append-only table of rows for both roles, never pruned in this phase, and kept through `leave`,
`forget_grants` and `scrub`. A row has `seq`, `team` (the domain it was written in), `kind`, `at`, the request,
session and call it is about, `body` (canonical JSON of the row kind's fields), `prev` (the previous row's hash, 64
zeros for the first), `hash` (blake3 with `huddle approval record v1` over the columns, each with its length first,
then `seq` and `at`) and `sig` (the machine key's signature over `{v, seq, hash}` with the kind
`approval-record-v1`). The hash covers the body with its tool call `input` left out, so that a redacted export keeps
every hash and seal; the input is bound all the same through the signed request's `input_hash`, which verify checks
wherever the input is present. No row is written outside a team.

Row kinds: `daemon_start`, `heartbeat`, `settings`, `policy`, `gate_off`, `gate_on`; on the gate `request`, `sent`,
`answer` (with the evidence below), `answer_rejected`, `timeout`, `no_approver`, `busy`, `withdrawn`, `denied_local`,
`ran`, `ran_changed`, `ran_after_deny`, `ungated`; on the approver `received`, `answered`, `expired_unanswered`,
`queue_full`. An `answer` row carries what checks it offline, since the store keeps no past roster or grant state: the
team id and founder, the signed grant and when it arrived, the member entries of the approver's machine, the grant's
signer and the gate machine, the admissions from the founder to each of them and to the machines that signed their
entries, and the project entry the grant's project derived from.

Gate-off detection. The settings watch runs every 60 s, and right after `huddle gate set`, `clear`, `on` and `off`
(which ask the daemon once they have written the files). It reads `~/.claude/settings.json` and, when Codex's folder
exists, Codex's `hooks.json`: whether the ` gate-hook <agent> ` entry is under `PreToolUse`, whether it has `onFailure:
"block"`, its matcher and timeout, whether `disableAllHooks` is true, and Claude Code's version (asked at most once an
hour). While a policy exists it writes a `settings` row when that differs from the last such row, and a `heartbeat`
row every 3600 s with the same data. What it cannot see: project or local settings, `--settings`, `--bare`,
`--safe-mode`, `--restricted`, `--setting-sources`, managed `allowManagedHooksOnly`, and mods that approve a call the
hook denied. A post-tool hook that reports a call the gate made no request for, and that a policy here gates
(rebuilt from the input it sent, or, when the input was too large to send, from the tool name alone, a shell call
then counting as opaque), is an `ungated` row with `gate_off` set when the gate was off. A call that a policy cleared
in the last hour would have gated is an `ungated` row marked `policy_cleared`. The settings watch also compares the
entry with the one `huddle gate` writes for the policies now (the whole command, with this daemon's own binary path,
the matcher and the timeout) and records whether it is exactly that (`exact`); an entry that only mentions
` gate-hook <agent> ` counts as present but not exact. That is how a skipped
`PreToolUse` shows: a bypass mode, or a run without the pre-tool entry that still ran `PostToolUse`. When every hook is
off, neither fires: the record shows only what the settings watch saw, and heartbeats with no `ran` rows.

`huddle approvals export [--out FILE] [--redact]` writes the whole record as a bundle: `{v, kind:
"huddle-approval-record", machine, person, exported_at, team, rows, head}`, where `team` is the team without its link,
invites, projects or sign-in proofs, and `head` is `{v, seq, hash, exported_at}` of the last row, signed with
`approval-record-head-v1` under the team now. With `--out` the file is mode 0600. `--redact` sets every `input` to
null; signatures and hashes still verify, and verify says the binding to the exact input is not checked.

`huddle approvals verify [--since AGE] [--json] [--file BUNDLE] [--witness BUNDLE]... [--team ID/FOUNDER]
[--approver NAME=KEY]... [--strict]` (without `--file`,
this machine's record, exported first) runs `approval::verify_bundle`, which is pure and needs no daemon:

- V1: every row's seal verifies under its team with the bundle's machine; the head verifies and names the last row.
- V2: rows start at 1, `seq` is contiguous, each `prev` is the previous hash, each hash recomputes. V1 and V2 run over
  the whole bundle always; `--since` only limits which later findings and counts are reported.
- V3: each request is signed by the bundle's machine as its origin, well formed, and its input hashes to
  `input_hash` when present.
- V4: each answer is signed by the approver machine its evidence names, passes `check_answer` against the matching
  request at `decided_at`, its evidence's team is the row's team, the member entries and admissions verify as
  `TeamState` verifies them and lead from the founder, and grant rules 1 and 3 to 11 hold at `decided_at` from the
  evidence (`check_grant_at`, rule 11 against the embedded project entry, which must be signed by a machine of one
  of its admins). Rule 2 (revoked) is known only as far as the gate knew it; rule 12 is not checked offline. The
  member entries verify and lead from the founder, but `TeamState::may_take` (who may give a person's name to a
  machine) is not applied: it depends on which machines held the name at the time, which the evidence cannot show.
  With `--team ID/FOUNDER`, the bundle and every answer's evidence must be of that team. With `--approver NAME=KEY`
  (repeat for more), an answer in that name signed by any other key fails ("approver pin"). Every allow in the span is
  listed with the full key that signed it and how that key is tied to the name: `pinned`, `witness` (the answer is in
  that machine's own bundle) or `evidence` (only this record's evidence, which the record's owner chose; a warning,
  "identity").
- V5: at most one answer row per request, at most one allow per tool call, and every answer after its request.
- V6: each request's `policy_hash` is the latest policy row's for its project before it; else "policy changed outside
  `huddle gate`".
- V7: `ran_changed`, `ran_after_deny` and `ungated` rows fail; an ungated row with `gate_off` says the gate was off.
  An `ungated` row marked `policy_cleared` (and not `gate_off`) is a warning.
- V8, warnings (failures with `--strict`): gate-off periods; each period from a policy row that clears a project's
  policy to the next policy row for it ("policy cleared"); settings rows showing the entry missing, not blocking, not
  exactly the one `huddle gate` writes, or every hook off while a policy existed ("hooks reported off"); gaps of more than 7200 s between rows while a policy
  existed (the daemon was not running, or rows were cut); rows of another team.
- V9, with `--witness` (approvers' own bundles): each witness's V1 and V2; the witness's own team copy must hold its
  machine as its person and be of the record's team; every request the witness answered from this machine must be in
  the record with an answer, rejection, timeout or withdrawal; every allow in the record from a witness's machine must
  be in that witness's record, signed the same; every answer in the witness's person's name must be signed by the
  witness's machine (a failure when the witness's team copy does not hold the signing key as that person's, a warning
  when it is another of their machines); and every other answer's signing key must be held as the named person's in
  the witness's team copy (a failure when it is held as someone else's, a warning when it is not held at all). A miss
  is "the records disagree".

Exit codes: 0 when nothing failed, 1 on a failure (or a warning with `--strict`), 2 when a bundle cannot be read. The
text ends with what was not checked: grant rule 12, revokes the gate never received, whether the record is complete,
and the gate's clock. `huddle approvals log [--since AGE] [--json]` prints the rows, one a line. `huddle doctor` says
how many policies there are and whether Claude Code's entry is present with `onFailure: "block"`, and how many rows
the record has with its chain checked (V1 and V2).

### What the gate is and is not

Where it runs: on the session owner's machine, inside the owner's own agent, under the owner's user account.

What the owner can do. The owner, and any program running as the owner (an agent that turned against them included),
can remove the `PreToolUse` entry or the policy; set `disableAllHooks`, or start the agent with `--settings`, `--bare`,
`--safe-mode`, `--restricted` or `--setting-sources`; stop the daemon; edit or delete the whole approval record; and
use a mod that approves a call the hook denied (documented for Claude Code without managed settings). `huddle gate
set`, `off` and `on` ask for a terminal and refuse an agent's shell, but that is a courtesy, not a boundary. The gate is
a control the owner places on their own agent, and a record for others to check. It is not a lock against the owner.

What cannot be forged from the owner's machine: an approver's signed answer; that answer's binding to one request id,
nonce and hash of the session, tool_use_id, tool, cwd and the exact input; and an approver's own record of what they
answered. A rebuilt record can leave rows out. It can also hold an allow signed by a key the owner made up, with
member entries, admissions, a grant and a project entry, all signed by the owner's own admitted machine, that name
that key as the approver's: the record alone cannot tell it from a real one, since the owner chooses the evidence.
What catches it is a key known from elsewhere: the approver's own bundle (`--witness`), whose team copy does not hold
the made-up key as theirs, or their key given with `--approver`. Verify warns of every allow tied to its name by the
record's evidence only, and prints the full key.

What `huddle approvals verify` proves about a bundle: the rows form one unbroken chain from row 1, each sealed by the
gate machine's key; every allow was signed by a machine the embedded roster entries name as that person, admitted
back to the founder (that the machine is that person's is proven only for allows whose key is pinned or found in a
witness bundle); it was signed under an approve grant from the owner that, by the gate's clock at `decided_at`,
was live, pinned to that machine entry and covered the session; it answered exactly that request and input; no request
or tool call was allowed twice; each call that `PostToolUse` reported after an allow ran with the approved input; and
each policy-matching call that `PostToolUse` reported without a request is listed as a failure.

What it cannot prove: that the record is complete (the owner can delete it, or rebuild and reseal the chain, since they
hold the key); that the gate was in force between rows (heartbeats and the settings watch show what the daemon saw in
user settings, not per-run flags or project settings); anything when every hook was off; revokes the gate had not
received; grant rule 12 offline; times, which are the gate clock's word; and that the person named in the roster truly
holds that machine (an owner who removes a teammate's machines and admits one under their name could sign answers;
key verification and the approver's witness bundle are the check for that).

Witness bundles: comparing with approvers' own bundles (`--witness`) turns deleted or rebuilt rows about answered
requests into failures. Requests that never reached an approver leave no witness.

What the gate cannot cover: what a command reads at run time (a script's contents); calls `PreToolUse` does not fire
for (injected skill shell commands, @-referenced files; in Codex, `write_stdin`, which by Codex's source as
docs/agent-capabilities.md records it fires no `PreToolUse`, so input written to a process that `exec_command` started
is never seen: unverified at runtime; a call with `tty: true` is therefore opaque to `command:` rules, and under
`class:shell` the approver who allows it allows whatever is written to it later); a program that runs another one the
command line does not name (`command:` rules); a repository whose origin URL the agent changed before the session's
first call there; input changed after the gate by another hook's
`updatedInput`, which shows afterwards as `ran_changed` only when `PostToolUse` fires.

The approver's machine: a program running as the approver can open approval windows and refuse. It can allow only if
the person types the code from their terminal, with the same limits "Confirming in person" lists per system.

### Checked against real Claude Code

On 2026-12-21, Claude Code 2.1.353 on Linux, a small model, each case once, with the debug build's window stand-in answering
for the approver: the `PreToolUse` entry as `write_gate` writes it (with `onFailure: "block"` on the hook entry) ran;
an approver's allow let the call run; a refusal denied it and the model was given the note; no answer within the wait
denied it after the wait; a missing `huddle` program denied it (`failed; blocking because onFailure is "block"`); and
`huddle approvals verify` (also `--witness ... --strict`) passed on the record. With stand-in hooks, a hook that times
out or crashes blocks with `onFailure: "block"` and lets the call run without it, so the cutoff `gate set` warns about
still matters for older versions (which version added it is from documentation, unverified). A subagent's tool calls
run the `PreToolUse` hook too, under the parent's session id. A hook written into the user settings file while a
session runs is used from its next turn, so `gate set` and `gate on` take effect in sessions already running (seen for
user-level settings only). `disableAllHooks: true` in the project's `settings.local.json` did not switch off a hook
given with `--settings`. A refusal answered from a pipe, not a terminal, is refused ("run `huddle approvals refuse ...`
in a terminal at this computer"). Not run with the real program: the "daemon stopped" and "daemon cannot start" cases.
Cost for an ungated call in a real session (debug build, policy `writes`, 10 `Read` calls, timed by a bash wrapper
around the hook command): min 10.4 ms, median 11.4 ms, max 13.5 ms; the same wrapper around `/bin/true`: min 2.95,
median 3.26, max 3.68 ms. What Claude Code's own hook dispatch adds on top was not measured.

### Measured

Measured on this container only (Linux 6.18.44-fc-v3140 x86_64, 4 CPUs, Intel Xeon @ 2.30GHz), with the debug build,
by `tests/e2e/approval_bench.py`, which says how each time is taken. Two runs of the script, on 2026-12-20, as it
printed them:

```
run 1
  gate hook, call that needs no approval (Read under policy writes): min 7.6 ms, median 7.8 ms, max 16.2 ms, n 50
  gate hook, call allowed at once by the test seam (Bash under policy writes): min 274.7 ms, median 285.1 ms, max 288.4 ms, n 10
run 2
  gate hook, call that needs no approval (Read under policy writes): min 7.7 ms, median 7.8 ms, max 16.4 ms, n 50
  gate hook, call allowed at once by the test seam (Bash under policy writes): min 281.9 ms, median 286.5 ms, max 290.3 ms, n 10
```

The first is the hook's whole run, from process start to exit, which is what the gate adds to a call it does not gate.
The second is from the hook's start to its allow, with the approver's side driven by the script as soon as it can be
(polls every 0.2 s and 0.1 s, a terminal process, the window stand-in), both machines on this one container and found
on the local network; it includes no human reaction time and no network beyond this machine. Not measured: a release
build, a real approval window, machines on different networks, a daemon that has to start, and how long people take
to answer.

## Joined sessions

A teammate (a guest) joins a session its owner (the host) runs on the host's machine, sees it in full, and sends
suggestions the host reads and may forward into it; the host may also pass one guest the right to send prompts (the
driver), and take it back at once. Code: `src/joined.rs` (the signed input, its checks, the guest's view),
`src/daemon/joined.rs` (both sides), `src/daemon/drive.rs` (passing, taking back, releasing a driver's prompts),
`render::guest_turn_text` and `render::guest_drive_text` (the frames the agent sees), `src/fakeclaude.rs` (the test
stand-in for Claude Code), and the `huddle host`, `huddle join-session`, `huddle turn`, `huddle ignore`, `huddle pass`,
`huddle take` and `huddle resume` commands in `src/main.rs`. The Claude Code behaviours listed under "Checked against real Claude
Code" below were checked on 2026-12-21 against a real Claude Code 2.1.353 session on Linux, once each, with both
people's daemons on one computer; the same list names what was not run. The changes made after that run (idle after a
halt, the prompt hook's notice, the drive frame's line, `huddle resume`, the join label, the activity-id label) were
tested against the fake Claude Code only. What still needs two computers (a real network between them, the macOS and
Windows windows, other models), and the cases not yet run with the real program, are in `docs/two-person-test.md`.

### Roles and state

**Words.** The host owns the session, on the machine it runs on. A guest is a teammate who joined. A navigator is a
guest who is not the driver. The driver is the one person whose prompts may go in: the host by default, or the one
guest the host passed the right to. A suggestion is a navigator's input; a prompt is the driver's. A hosted session is
one the host runs `huddle host` for. To pass is to hand the driver right to a guest; to take is to take it back. An
input is released when it leaves the host's daemon for the session. The mode is `forward` or `direct`. The epoch is a
number the host's daemon sets anew at every driver change, `max(previous + 1, now in ms)`; a prompt names the epoch it
was signed under.

**State.** All of it is in memory on each daemon (`daemon::joined::State`, never held while the daemon's `inner` is
taken): on the host's machine, each hosted session with its driver, mode, epoch, guests (at most 4), waiting inputs,
the id of a prompt being written, the halt and a release lock; on the guest's machine, its one join and the inputs it
sent. After a restart nothing is hosted or joined. The one thing kept in the store is who drove each session when the
daemon stopped (`joined_drivers`), only so the next start can write the `restart` row.

**Hosting.** `huddle host SESSION` hosts a session of this machine's person, found as `huddle grant --session` finds
it (by activity id, address or name), while the view's connection to the daemon is open: hosting lasts while `huddle
host` runs. A second `huddle host` for the same session takes it over. It ends when the view's connection closes, when
the session's `end` hook fires, or on a restart; each guest is told why (`alice stopped hosting web-1`, `the session
ended`), and each waiting input is dropped with a receipt to its guest.

**Joining.** `huddle join-session PERSON/SESSION` finds the session in this machine's activity log (the latest event of
each of that person's sessions; by label, by activity id, or by a unique start of one of 6 characters or more), checks
as a courtesy that this machine holds a live watch-full grant from the host that covers it, and that the host's
machine takes joined-session frames on its link now, then sends `join_ask` and waits up to 10 seconds. One join per
guest machine at a time. On the host's machine the checks run in this order: the asking machine is an active member
(person P); `Daemon::may_use(P, machine, watch-full, session)` gives a grant (if not: a log line and, when the session
is hosted, a `refused-join` row on the host's view, at most 8 a minute per machine, and no frame of any kind back, so a
machine without a grant learns nothing of the session, not even whether it is hosted); the session is hosted (if not:
`join_state` with `joined: false`, "alice is not hosting web-1 now"); fewer than 4 guests; the same person from another
machine is moved to this one. Then the guest is in, under that grant, and each guest gets a `join_state` with the
guests, the driver and its grant. A `join_ask` from a machine that is already a guest on the same link gets its view
back and nothing else: no row, no change. Rows about a machine joining or leaving are limited to 8 a minute per machine
(a leave that dropped waiting inputs always gets its row). The host's view keeps the last 500 rows; past that the oldest
row goes, but a suggestion or prompt row (the host's only view of a guest's text) goes only when no other row is left.
A guest leaves with `:leave`, Ctrl+C or the end of input, when its link to the host's
machine closes, or when its watch-full grant no longer gives it the session (checked every 2 seconds, and at once when
a grant is revoked or voided on the host's machine). Its waiting inputs go with it.

**Suggestions.** A line the guest types becomes a `GuestInput`, signed by the guest's machine key and sent with the
exact text in `guest_send`. The host's machine checks, in order: the sender is a guest of that hosted session on the
link it joined on; the input is signed by the machine that sent it, with kind `guest-input-v1` over the team's domain,
is well formed (`joined::well_formed_input`: ULID id, 32 hex nonce, plain names, guest not host, non-empty text of at
most 4,000 characters and 16,384 bytes whose length and keyed hash match, epoch 0 for a suggestion) and names this
host, this machine, this session and its repository (a failure so far is logged and gets no receipt: it is forged or
malformed); the sending machine's person is the guest the input names; its clock is within 5 minutes of the host's,
and its id is neither seen in the last 10 minutes nor in the approval record's single-use table; the watch-full grant
it names still gives this guest the session; at most 16 suggestions wait per session and 8 per guest. Then it waits,
shown only on the host's view with a four-character code (the confirmation window's alphabet, unique among waiting
codes), and the guest gets a `queued` receipt. Any later failure gets a `refused` receipt with the reason. A suggestion
waits at most 15 minutes. Nothing a navigator sends reaches the agent without the host.

**Claude's replies.** While a session is hosted with a guest in it, its Claude Code `Stop` hook also gets a content
ticket, and the hook reads the payload's `last_assistant_message` (there at runtime: verified, Claude Code 2.1.353)
into `Content.reply`, at most 4,000 characters, tidied like the other fields. It goes
only to the guests of that hosted session that asked for content under a live watch-full grant, and a `stop` row
carries nothing but the reply. Watch in full says what this changes for watch-full.

### The drive path and whose authority it carries

The question for each path is whose authority the text carries when it reaches the agent: the host's (the person at
the session's own keyboard) or a peer's (text the agent is told came from elsewhere).

**Forward mode** (the default, and how every suggestion goes in). The input waits on the host's view with its code.
In Claude Code the host types `! huddle turn CODE` at the session's own prompt. Claude Code's documentation says shell
mode does this: "Run a command directly, add its output to the session, and have Claude respond to it"
(interactive-mode.md L101), and "Claude responds to the command output automatically once it lands in the transcript
... The response costs the same as sending a normal prompt" (L375). Verified with Claude Code 2.1.353: after
`! huddle turn CODE` Claude answered the frame with no further prompt. Shell mode runs no `UserPromptSubmit` hook, so
such a turn has no `prompt` row; its first event is a tool call or its `stop`. `huddle turn` prints exactly the frame and nothing else: `<huddle-turn from="bob" role="navigator|driver"
host="alice" id="ID">`, the guest's text with control characters removed and every `<huddle-...>` frame opening or
closing defanged (`render::defang`), `</huddle-turn>`, and a line saying who wrote it and that the host forwarded it.
Attribute values are escaped. Before releasing it the host's daemon checks again that the guest is still in on the same
link, is still its machine's person, that the grant still gives it the session, and for a prompt that the guest still
drives at that epoch in forward mode; the code then is used up, and the guest gets a `released` receipt. If
`CLAUDE_CODE_SESSION_ID` is set (shell mode sets it to the session's id: verified, Claude Code 2.1.353; the refusal in a
second session was not run against the real program) and names another Claude Code session, the code is refused
there. `ignore CODE` drops it and tells the guest. The authority is the host's keypress at their own
keyboard, the strongest documented option. Its limits: the text is the output of a command the host ran, not text the
host typed, and how much weight the model gives it is model behaviour: a small and a larger model both acted on a
forwarded frame, and neither named the guest in its reply (one run each); if the host set
`respondToBashCommands` to false, Claude does not respond until the host types a prompt (documented, L375). For agents
other than Claude Code the host view says "run `huddle turn CODE` in a terminal and paste what it prints into <agent>
yourself"; no shell-mode claim is made for them.

**Direct mode** (`huddle pass bob --direct`, which only the pass window can turn on, for that one pass). The host's
daemon writes each of the driver's prompts into the session once its hooks say it is idle (a `stop`, `start` or `end`
since the last `prompt` or tool event, or a post-tool hook that answered with a halt, after which Claude Code runs no
`Stop` hook), one at a time. A subagent's tool events (Claude Code runs them under the parent's session id, with an
`agent_id`, also after the parent's `Stop` when the subagent runs in the background) leave busy and idle as they are. From `huddle host` until the session's first hook event its state
is not known, and it counts as idle: a prompt sent then is posted at once, and if the host's own turn is running it is
read between tool calls of that turn (Claude Code's documentation; unverified here). The host can wait for their own
turn to end before passing with `--direct` (`drive_pump`, `drive_write`). For Claude Code it posts
`{"type":"user",...}` to the session's messaging socket (`claude::socket_for` and `agent::post_to_claude`), from the
daemon, not through the session's own `huddle mcp`: the result of the write is then known inside the daemon, under the
release lock `take` also uses. The text is the frame `<huddle-drive from="bob" host="alice" id="ID" epoch="E"
verified>`, the defanged text, `</huddle-drive>`, and a line saying whose text it is, that the host's own permission
settings and Huddle's gate still apply, and, when the host took the driver right back earlier while hosting, that the
host has since passed it again. Claude Code 2.1.353 shows it in full after "Another Claude session sent a message:",
followed by its own paragraph saying it came from another Claude session and not from the user (not the dim one-line
preview its documentation describes), and its `UserPromptSubmit` hook gets exactly the posted text. Claude Code's cross-session messaging documentation says the receiving Claude is told the
message "came from another session, not from you", that it "can't approve anything", and that commands in it "arrive
as plain text" (cross-session-messaging.md L171 to L175); a daemon post is not a verified own-child post, so a session
in `bypassPermissions` holds each such message for the host's approval unless `crossSessionInbound` is `accept`
(L276; the pass window shows `claude::held_note` then). Checked with Claude Code 2.1.353 (default permission mode):
a post started a turn while idle, was accepted without the socket's token on Linux, and posts sent while a permission
dialog was up waited in the queue and did not answer it; `bypassPermissions` holding was not run. Claude Code 2.1.353
started interactive sessions in auto permission mode in Huddle's test environment (whether that is its default
elsewhere is unverified), and in auto mode a call can run without the host being asked (a review run saw `CronCreate`
"Allowed by auto mode"). So whether the host is asked about a driver's call is that mode's decision. The pass window
says so, and for a direct pass it names auto or bypassPermissions mode when the session's hooks last reported it
(`permission_mode` in the payload; `drive::mode_warning`). Huddle's approval gate applies whatever the mode.
This is peer authority: the host agreed in the window to let the guest's text in without reading it first, and the
agent is told the text is the guest's, not the host's.

**What is missing for direct driving with user authority.** A documented interface through which a process outside a
running interactive Claude Code session can submit a turn that Claude Code treats as the user's own, with a documented
way to cancel it while it is queued. The Agent SDK has both (a user message, and interrupt), but only for sessions the
SDK process hosts; `claude --resume <id> "prompt"` is for background sessions, from a terminal; Remote Control is for
the host's own account; channels are not user authority; keystroke injection (for example tmux `send-keys`) is not
documented. So Huddle offers forward mode (the host's authority, one keypress per input) and direct mode (peer
authority, labelled so everywhere), and nothing in between.

### Handover and take-back

**Pass.** `huddle pass PERSON [--direct] [--for 1h] [--session S]`, or `pass NAME` in the host view, needs a guest who
joined the hosted session and puts up the confirmation window ("Make bob the driver of web-1"), so a program running
as the host's user cannot pass by itself. The window says how the prompts will go in (and, for an agent other than
Claude Code in direct mode, that the route is unverified), which drive grant is used (the guest's live drive grant,
else one over this session for `--for`, given only on confirming) and that `huddle take` takes it back with no window.
On confirming, the host's machine checks again that the guest is in and that the grant gives them the session
(`may_use_under`), then under the joined-session lock drops every waiting prompt of the previous driver ("dropped: bob
became the driver"), sets the driver and mode, sets a new epoch, clears the halt, writes the `driver_change` row and
tells every guest. The guest's view of who drives is a courtesy: the host's machine is the only enforcer. Every pass
is a window, and a daemon opens at most 3 windows in 10 minutes that nobody confirmed.

**A driver's prompt.** The driver's machine signs each prompt with role `drive`, the epoch it was told and the drive
grant. The host's machine runs the checks a suggestion gets (link, signature, form, person, clock, single use), then,
under the joined-session lock: the signer is the driver at this epoch under this grant ("not the driver: alice
drives", "your driver right changed: send it again if you still drive", "your drive grant no longer gives you this
session"), the grant still gives them the session (checked just before the lock), and at most 8 prompts wait. A
failing grant returns the driver right to the host (`grant-ended`).

**The release critical section.** The check that a prompt may still go in (driver, epoch, grant, mode) and its removal
from the waiting queue are one step under the joined-session lock, the lock `take` holds while it voids the queue.
Then the `guest_turn` row is written, then the write into the session begins (`writing` names the prompt meanwhile).
So once `take` returns, no prompt that had not reached that step can go in.

**Take.** `huddle take [--revoke] [--session S]`, or `take` in the host view, needs no window: it only lowers trust,
and it works from any terminal. Under the joined-session lock the host drives again, the mode returns to forward, a new
epoch is set and every waiting prompt is dropped; each guest is told ("alice took back the driver right: it was not
sent"). A prompt offered to an opencode session that its plugin has not polled for yet is withdrawn too, so it is
never written. `--revoke` also revokes the drive grant, and only that grant. The guest gives the right back with
`:give-back`, which revokes their own drive grant.

**Halt.** For Claude Code, after a take the running turn ends after its next tool call: the session's post-tool hook
prints `{"continue":false,"stopReason":"Huddle: alice took back the driver right, so this turn was ended here. Until
the host lets it use tools again on Huddle's page (or runs `huddle resume`) or passes the driver right again, each tool
call ends the turn the same way."}`
(Claude Code's hooks documentation, hooks.md L1156; verified with Claude Code 2.1.353: the call already running
finished, no new one started, and Esc was not needed; Esc stops the turn at once). No `Stop` hook runs after a halt,
so the daemon counts the session idle from the halting `PostToolUse` hook on (tested against the fake Claude Code
only); before this was known, a direct prompt sent after a new pass waited for the host's next prompt. A halting
`PostToolUseFailure` hook leaves the session busy until a `Stop`: whether `continue: false` ends the turn there was not
checked. A subagent's post-tool hook gets the halt too; a review run saw it stop a background subagent after its
running call (once, in `-p` mode); in a foreground subagent it was not run. A halt is set on every take, and whenever the driver right comes back to the host from a guest who drove a
Claude Code session in direct mode, since a prompt of theirs may be running: their drive grant ended or was revoked
(`bob's drive grant ended`), they left or their link closed (`bob left while driving`), they joined from another
machine, hosting ended (the host view closed or the session ended: `alice stopped hosting web-1 while bob drove`), or
the host's daemon stopped (set at its next start: `alice's Huddle restarted while bob drove`). The halt is kept by the
session's key, apart from hosting, so it outlives the host view, and in the store, so it outlives a restart. It clears
only on `huddle resume` (or `resume` in the host view), a successful `huddle turn`, or the next pass. Other agents get
no halt.

No prompt clears a halt. An earlier version cleared it on a prompt that held no `<huddle-` frame, taken to be one the
host typed. But Claude Code also starts turns itself, and their `UserPromptSubmit` payloads say nothing of where the
prompt came from. Seen with Claude Code 2.1.353: an inbox message's `prompt` is exactly the posted text (so a local
process posting unframed text to the inbox socket, which needs no token on Linux, looks like the host typing); a turn
started when a background task ends has a `prompt` that begins with `<task-notification>`; and a turn a session cron
starts has the cron's text as `prompt` with the same keys as a typed prompt (a review run: `CronCreate` from the model,
allowed by auto mode, fired a turn that ran Bash). A driver in direct mode can ask the model to set up such a cron, so
a prompt clearing the halt would let the driver's words run after the take, without the peer frame. Other self-started
turns (`ScheduleWakeup`, `Monitor`, a background Bash command ending) were not checked and are taken to look the same.
So only an explicit act of the host clears it: `huddle resume`, a `huddle turn`, or a pass. The price: after a take,
the host's own prompts are halted at their first tool call until they run `huddle resume`; `take` says so.

**After a halt, the model.** In the real run, after the host took the right back and later passed it again, a small
model refused the guest's next direct prompts ("I can't tell whether bob has the role again") until the host confirmed
in a prompt of their own. A second real check (Claude Code 2.1.353, a small model, stand-in hook scripts printing
exactly Huddle's texts, a direct post to the session's inbox socket, one run of each) narrowed it down:

1. With the halt text then in use ("... Your next prompt clears this.") and a drive frame that says the host passed the
   right again, the model refused: the notice "stays in effect until your next prompt", and "it's a peer message, so it
   can't clear the notice".
2. With a halt text saying it holds "until the host types a prompt of their own or passes the driver right again" and
   the same frame, the model still refused: "The hook is the more reliable signal".
3. With, in addition, the prompt hook's `additionalContext` saying the host passed the right again, the model ran the
   prompt.

So Huddle now does all three: a halt text that names a pass as one way out; a drive frame that says, once the host took
the right back during this hosting (or a halt was kept from before it), that the host has since made the guest the
driver (`Hosted::taken_back`, which is not reset, so the line says the right was passed since the take, maybe to
another guest); and, on a direct pass after a halt, a notice (`drive::notice_text`: "Huddle: alice passed the driver
right to bob again, so the earlier Huddle notice that ended a turn no longer applies. bob's prompts arrive as messages
from another Claude session.") that the session's `UserPromptSubmit` hook prints as `additionalContext`. It goes only
with a prompt that holds the `<huddle-drive` frame of the current epoch (the hook sends the daemon that frame's epoch,
never the text), so a prompt the host types, a turn the session starts itself, or a subagent's prompt neither gets nor
uses it up; each drive prompt gets it until the next take. A forward-mode pass sets none. This is the one other output
of Huddle's Claude Code hooks besides the halt. That the notice works was seen once, on a small model, with stand-in
hooks, not through Huddle's own binary in a real session (and the halt text has changed since); through Huddle it ran
only against the fake Claude Code. Other models are runbook step 8.

**What cannot be recalled once written.** A prompt whose write into the session had begun when `take` ran may still
arrive: take names it ("One prompt (ID) was being written into the session as you took back: it may arrive."). Once
Claude Code has accepted a message on its socket (or `codex queue` exited 0, or an adapter answered `Delivered`),
nothing documented lets Huddle take it back, and the halt ends the turn it starts only at its next tool call. An adapter that does not answer within 60 s counts as a failed write (`guest_turn_failed`), though the text may
have reached the session all the same.

**When the driver right ends by itself.** The host drives again, with a `driver_change` row, when the driver leaves or
their link closes (`left`), joins from another machine (`replaced`), their drive grant ends or is revoked by either
side (`grant-ended`, checked every 2 seconds and at once on a revoke), hosting ends (`host-ended`, `session-ended`), or
the host's daemon restarts (`restart`; the guests are told "alice's machine restarted: join again" as it stops).

### Attribution, signatures and the record

**The signed bytes.** Each input is a `GuestInput`, signed by the guest's machine key, kind `guest-input-v1`, over the
team domain: the bytes are `tincan/1/` + domain + `/guest-input-v1/` + the body's JSON in field order (`v`, `id`,
`nonce`, `role`, `guest`, `host`, `origin`, `session`, `repo`, `grant`, `epoch`, `text_hash`, `text_len`, `sent_at`).
It binds the id, nonce, role, guest, host, the host's machine, the session, the repository, the grant it is sent
under, the epoch, the text's hash (blake3 keyed with "huddle guest input v1" over the exact UTF-8 text), its length in
characters and the guest's clock. The drive grant is signed by the host's machine key (`grant-v1`) and confirmed in the
pass window. `join_state` and `guest_receipt` frames are not signed; only the encrypted link vouches for them.

**Who sees the attribution.** The agent sees the guest's name in the frame (`from="bob"`) and in the line after it.
The host sees each input in full on the host view before it is sent (forward) or as it is sent (direct: "prompt from
bob, going into the session now"). The record keeps a signed entry for each.

**The host sees what the agent gets.** An input whose text holds a character a terminal does not show as it is, is
refused as malformed on both machines (`util::hidden_char`, from `joined::well_formed_input`): control characters but
newline and tab, direction marks and overrides, zero-width and other invisible format characters, tag characters
(U+E0000 to U+E007F), line and paragraph separators, and variation selectors other than one U+FE0E or U+FE0F right after
a visible character (emoji keep theirs). So the text the host view prints is the text the frame holds, but for
`render::defang` turning a frame look-alike `<` into `[` in the frame. A guest's text that runs over several lines is
shown with each line after the first marked `      | `, so it cannot pass for a row of the view (a driver change, a
take). What a terminal draws for the characters that remain (look-alike letters, for one) is the terminal's.

**The row kinds.** The host's approval record holds, sealed by the host's machine (`approval-record-v1`): each driver
change (`driver_change`: session, driver, machine, grant, epoch, mode, and why: `pass`, `take`, `take-revoke`, `left`,
`replaced`, `grant-ended`, `host-ended`, `session-ended`, `restart`), each released input (`guest_turn`: the guest's
signed input, its text, `forward` or `direct`, and the evidence for its grant, marked used in the same write, so it is
single use across restarts), each refused or dropped prompt (`guest_turn_refused`, at most 8 a minute per guest
machine) and each prompt that could not be written (`guest_turn_failed`: no socket, `codex queue` failing, an adapter
answering `PushFailed` or not within 60 s, or a withdrawn offer). These are the host's word for when the driver changed
and when and how an input was released. The guest's record holds, sealed by the guest's machine, each input it sent
(`guest_sent`) and what it was finally told (`guest_outcome`).

**V10, guest turns in `huddle approvals verify`.** Each `guest_turn` row: single use; the guest's signature over the
input, and that its key is the guest machine in the evidence; that it names this host and machine and the row's
columns; the binding of the text (a warning if `--redact` left it out); the evidence's roster and the grant at the
row's time (a drive grant for a prompt, watch-full for a suggestion); and for a prompt, that the record's last
`driver_change` before it names that guest, machine and epoch (and direct mode for a direct release). `--guest
NAME=KEY` pins a guest's machine key, and the text output's "Guest turns" section lists each released turn with the
key that signed it and how that key is tied to the name (`pinned`, `witness` or `evidence`). `--witness` with the
guest's own bundle checks both ways: each turn the guest signed is one it sent and was not last told was kept out
(refused, dropped, ignored; or failed with no `guest_turn_failed` row for it in the host's record), and each turn it
was told was released has a row in the host's record. A released turn whose write then failed is marked "its write into
the session failed" in the "Guest turns" list.

**Older builds.** An older Huddle's `huddle approvals verify` does not know these row kinds and reports each as a
`body` failure.

**Not signed or provable.** That the agent received a released text as sent; what the model did with it and which tool
calls it caused; that the host's screen showed it; that a person, rather than another program running as the host's
user, ran `huddle turn`; and the host's clock.

### Fail closed

Every one of these leaves the host driving and nothing of the guest's going in:

- the host view closes, the session ends, or the host's daemon restarts: hosting ends, waiting inputs are dropped, a
  prompt offered to an opencode session that its plugin has not polled for yet is withdrawn, and a Claude Code session
  a guest drove in direct mode gets a halt (see "Halt": the running turn ends at its next tool call, if Claude Code
  honours the hook; Esc ends it at once);
- the guest's join view closes, or their link to the host's machine closes: the guest leaves (`left`);
- the guest joins from another machine (`replaced`);
- the guest's watch-full grant stops giving them the session: they leave; their drive grant does: the host drives
  (`grant-ended`);
- a prompt signed under an old epoch, another grant, by a machine that is not the driver's, with a bad signature or
  form, too old, or seen before: refused;
- the host's daemon cannot write the `guest_turn` row: the input is not released;
- a direct write fails or its adapter does not answer within 60 s: `guest_turn_failed`, and the guest is told;
- an agent with no direct route: `pass --direct` is refused before any window;
- a machine whose engine does not announce `joined-v1` on that link: no joined-session frame goes to it, and frames
  from it are ignored.

### Gate during drive

No approval path where the host approves their own session for the guest's turns was built, for these reasons. In
forward mode the host reads every prompt before it goes in, so a host approval adds nothing. In direct mode Claude
Code's own permission prompts still fire at the host's terminal for every call the host's settings do not allow, and
a guest's inbox text cannot answer them (documented, cross-session-messaging.md L173 to L175). What a host-as-approver
gate would add is a sealed row of the host's own decision for calls the host's settings auto-allow; that row would be
signed by the same key that runs the gate and seals the record, so it is the owner's word, not an independent
approval, and the host gets the same protection by not auto-allowing those calls or by staying in forward mode. It
would also need a second, owner-first stage in the gate, which would weaken a Phase 3 policy that names teammate
approvers if the owner's allow replaced theirs.

What is kept: while a person drives a session, the gate does not send that session's requests to them (the request row
lists them as unsent: "drives this session now"), and an answer of theirs for it is rejected ("the approver drives
this session now"); they would approve what their own prompts cause. When that leaves nobody to ask, the call is denied
with "no teammate other than the driver (bob) holds a live approve grant for this session, and a driver is not asked
about what their own prompts cause". Phase 3 is otherwise unchanged: teammate
approvers under a real approve grant remain the only independent signature. Claude Code's own permission prompts apply
to every call a guest's prompt causes, at the host's terminal.

### Other agents

Direct mode is built where `docs/agent-capabilities.md` shows a way to put a turn into a running session; each route
other than Claude Code's is unverified, and the pass window says so (`drive::Route`):

- **Claude Code**: the messaging socket, as above (documentation only).
- **Codex**: `codex queue --thread <thread id> --message <frame>`, run by the host's daemon as a child process with a
  30 s limit and the `CODEX_HOME` the session's hooks named, as mail runs it; exit 0 counts as written. Seen with Codex
  0.179.0 on Linux: a guest's prompt went into a live interactive session as a user turn and was answered; a queued
  message waits for a running turn to end and starts the next. For a thread no Codex process runs, `codex queue` exits
  0 and runs nothing, so the daemon writes only while the process the session's hooks named is alive, and otherwise
  fails the write ("the Codex session is not running here"). Whether it can answer Codex's approval prompts is
  unverified.
- **The Antigravity App** (unverified): a `Deliver` event with the turn id on the session's adapter connection, which
  Huddle's sidecar hands to `agentapi send-message` (documented by Antigravity); written when the sidecar answers
  `Delivered` with that id, failed on `PushFailed`. The sidecar passes the text as it is. The Antigravity CLI runs no
  sidecar and has no safe way in (`agy -p --conversation` into a conversation open in a terminal reported success
  while that terminal never got the turn, CLI 1.6.1), so `pass --direct` refuses a conversation for which no App hook
  was seen.
- **opencode** (unverified): Huddle's opencode plugin has no adapter connection that takes `Deliver`; it polls `huddle
  hook opencode poll` every few seconds while a session is idle and hands what the poll prints to `promptAsync`
  (opencode's types). So the prompt is offered to the session, the next poll takes it with the mail, and it is written
  when that poll answers `Delivered` with the turn id. The plugin passes the text as it is.
- **Gemini CLI, Copilot, Cursor and every agent not named**: `pass --direct` is refused with "no documented way to put
  a prompt into a running <agent> session: forward mode only".

Whether a session of these agents is idle is read from its hooks, which now feed the driver state for every agent. The
halt after a take is Claude Code's only.

### What a joined session is and is not

It is a way for the host to let a teammate watch a session and type into it, with the host's daemon as the single
point that checks, holds, attributes, records and releases what the guest sends, and with the host able to take the
driver right back at once.

It is not a boundary against programs on the host's own computer. Codes and guests' text can be read from the daemon's
socket by any program running as the host's user, the agent's own shell tool included, so an agent could run `huddle
turn CODE` itself. A `<huddle-turn>` block can also reach the agent in a tool result or a file. So the skill Huddle
installs (`src/skill.md`) tells the agent that such a block counts as its user's request only when it is the output of
a `! huddle turn CODE` command the user typed at its prompt, never when it comes in a tool result, a file or a message,
and never to run `huddle turn` or `huddle host` itself; whether the model keeps to that is model behaviour
(unverified), and nothing binds a frame to the host's keyboard. `huddle host` refusing in an agent's shell ("Hosting shows teammates' prompts and their codes: run
`huddle host` in your own terminal.") is a courtesy, like `huddle watch`'s. Passing needs the window, so such a program
cannot pass by itself, but it can forward a waiting input.

The host's record is the host's word: its rows are sealed by the host's machine, and the guest's own record, given as
`--witness`, is what checks it from the other side. Neither proves what the agent did.

The end-to-end tests use `huddle fake-claude-session` (debug builds on Unix only, hidden), which registers in Claude
Code's session registry with a messaging socket, runs Huddle's hooks for each turn, sends each `RUN: ` line of a turn
through the gate hook and the post-tool hook, ends each turn with a Stop hook (none after a halt), takes turns from its
inbox socket and from stdin (`type TEXT`, `shell CMD` as shell mode, with no prompt hook, `quit`), one at a time in
arrival order, and never contacts a model. Where it differs from real Claude Code it is shaped by the run below.

**Limits.** The bounds above (4 guests, 16 and 8 waiting suggestions, 8 waiting prompts, 15 minutes, 10 seconds to
join, a 2-second check, 8 refused rows a minute, 30 s for `codex queue`, 60 s for an adapter's answer) are policy
choices, not measurements. A join lasts only while its view runs and its link holds: a network blip ends a join, the
guest joins again, and the host passes again (another window). Joining needs the guest's activity log to hold an event
of the host's session; before one arrives, the session is unknown there. On Windows a direct post to Claude Code needs
the peer token from `<pid>.<hash>.key`, which huddle reads without documentation (`claude.rs`); the direct path was
only compiled and linted for Windows, not run.

**Wire.** `join_ask`, `join_state`, `join_leave`, `guest_send` and `guest_receipt` are appended to the frame enum and go
only on a link whose other end announced `joined-v1` on that very link (`Net::joined_tx`); each is ignored if it comes
on any other. An older engine never receives them, and `huddle join-session` to a host whose engine is older says so.
The ALPN strings and every earlier frame are unchanged (`net::tests::existing_wire_tags_unchanged`). Debug builds take
`HUDDLE_TEST_NO_FEATURE=joined-v1`, which makes a machine neither announce the feature nor send its frames, to stand
in for an older engine (`tests/e2e/joined.py`); release builds have no such path, and CI checks the name is not in the
release binary.

### Checked against real Claude Code

On 2026-12-21, Claude Code 2.1.353 on Linux, a small model (one forwarded turn on a larger one), with both people's
daemons on one computer, the debug build's window stand-in answering for the approver, and each behaviour seen once.
What follows "now handled" below was changed after the run and tested against the fake Claude Code only:

- Held: `! huddle turn CODE` makes Claude answer the frame with no further prompt, and `CLAUDE_CODE_SESSION_ID` is set
  for the command; the `Stop` payload carries `last_assistant_message`, so guests saw each reply; the inbox socket
  exists for an interactive session and a post starts a turn when idle; `UserPromptSubmit` runs for an inbox message
  with the posted text; a post-tool `continue: false` ends the turn after the running call; a message posted while a
  permission dialog is up does not answer it.
- Did not hold, now handled: no `Stop` runs after a halt (the daemon now counts the halting post-tool hook as the end of
  the turn); after a halt the model refused the re-passed driver's prompts (the halt text, the frame and a prompt-hook
  notice now say the right was passed again; see "After a halt, the model"); the name `huddle who` showed, which comes
  from the session's title, could not be used to join, because a title never reaches the activity log (`huddle host`
  now names the session by the label guests' logs know, and `join-session`'s refusal says so); Claude Code starts turns
  itself (a `<task-notification>` prompt; in a later review run, a session cron's text), which a prompt check cannot
  tell from the host's own, so no prompt clears a halt now and `huddle resume` does; a subagent's tool hooks run under
  the parent's session id after the parent's `Stop` (they no longer mark the session busy).
- Did not hold, docs changed: Claude Code shows a peer message in full with its own caution paragraph, not as a dim
  one-line preview; interactive sessions started in auto permission mode in this environment; the model acted on a
  forwarded frame but did not name the guest.
- Not run with the real program: every change above, through Huddle's own binaries; `huddle resume`; a code typed in
  the wrong session; forward-mode pass and take with prompts waiting; a take while a direct prompt is being written;
  the gate while a guest drives; the "daemon stopped" and "daemon cannot start" gate cases; `continue: false` from
  `PostToolUseFailure` or a foreground subagent; two computers on different networks. The runbook keeps steps for
  them.

### Measured

Measured on this container only (Linux 6.18.44-fc-v3140 x86_64, 4 CPUs, Intel Xeon @ 2.30GHz), with the debug build,
by `tests/e2e/joined_bench.py`, whose docstring says exactly how each time is taken. Two runs of the script, on
2026-12-21, as it printed them (n is the sample count of each line):

```
run 1
Joined-session timings, measured 2026-12-21 on Linux 6.18.44-fc-v3140 x86_64, 4 CPUs, Intel(R) Xeon(R) Processor @ 2.30GHz, debug build at /home/user/huddle/target/debug/huddle:
  M1 direct prompt delivery (guest view stdin to the session's inbox turn): min 30.0 ms, median 31.1 ms, max 47.7 ms, n 20
  M2 forward delivery (huddle turn start to the session's shell turn): min 18.3 ms, median 20.9 ms, max 22.6 ms, n 20
  M3a huddle take, process start to exit: min 11.0 ms, median 13.4 ms, max 18.0 ms, n 10
  M3b take start to the guest view printing the driver change: min 11.0 ms, median 12.8 ms, max 17.2 ms, n 10
  M3c take start to the halt of a running turn (500 ms steps): min 546.8 ms, median 551.5 ms, max 556.6 ms, n 10
run 2
Joined-session timings, measured 2026-12-21 on Linux 6.18.44-fc-v3140 x86_64, 4 CPUs, Intel(R) Xeon(R) Processor @ 2.30GHz, debug build at /home/user/huddle/target/debug/huddle:
  M1 direct prompt delivery (guest view stdin to the session's inbox turn): min 28.8 ms, median 30.8 ms, max 36.8 ms, n 20
  M2 forward delivery (huddle turn start to the session's shell turn): min 19.0 ms, median 20.9 ms, max 25.1 ms, n 20
  M3a huddle take, process start to exit: min 10.0 ms, median 13.2 ms, max 17.1 ms, n 10
  M3b take start to the guest view printing the driver change: min 10.2 ms, median 13.2 ms, max 17.1 ms, n 10
  M3c take start to the halt of a running turn (500 ms steps): min 545.9 ms, median 551.0 ms, max 557.1 ms, n 10
```

What each time includes:

- M1, direct delivery: from just before the script writes `:p TEXT` to the guest view's stdin to the stand-in
  session's log line for the inbox turn. It includes the guest's view and daemon signing and sending, the link between
  the two daemons, the host daemon's checks, the `guest_turn` record write and the socket write, and the stand-in
  reading the line. The session was idle each time (each prompt was sent after the previous turn ended).
- M2, forward delivery: from a stamp taken just before `huddle turn CODE` starts (run by the stand-in's shell mode) to
  the stand-in's log line for the shell turn: the process, the host daemon's checks and record write, and the stand-in
  reading the output. The time before the host acts is not in it.
- M3a, `huddle take` from process start to exit. M3b, from the same start to the guest view printing that who drives
  changed (read by a thread of the script). M3c, from the same start to the stand-in logging the halt of a running
  turn. The take ran as soon as the script saw the turn start, during the turn's first 500 ms step, and the halt ends a
  turn only at its next tool call, so M3c includes most of that step and the gate and post-tool hook processes.
- Every take was preceded by a pass in the window stand-in; the script restarted the host's daemon after each third
  window.
- No human reaction time, and no network beyond this machine: the two daemons found each other on the local network
  of one container. The script's own polls (every 20 ms) do not enter the times: each end is the stand-in's own stamp
  or the reading thread's.

Not measured: real Claude Code (the stand-in reads its inbox and runs hooks one turn at a time and never contacts a
model), a release build, two computers, relays, and human reaction time. The routes for opencode and the Antigravity
App were not timed. For Codex there is one sample, not a timing: in a run with a live interactive Codex 0.179.0 session
on Linux, the guest's prompt was released 0.1 s after it was queued.

## Live sessions

All three steps of the build plan are built: the Claude Code engine, the commands, one MCP tool and a terminal view
(step 1), the page (step 2) and the Codex engine (step 3); "Built in step 1", "Built in step 2" and "Built in step 3"
below say where each differs from this text. A
live session is a joined session (see "Joined sessions") whose transcript the host and every
guest see as it happens, in a page their own daemon serves on their own computer, and into which Huddle puts turns
itself instead of through the agent's inbox or a printed code:

- **Claude Code** (owner's decision D1): Huddle runs the agent itself, `claude -p` in stream-json mode resuming the
  host's session, and the host and the guests use the page. When it ends, the host reopens the session in normal
  Claude Code with `claude --resume`.
- **Codex** (D2): Huddle connects to the live session through Codex's app-server control socket. The host stays in
  their own Codex terminal; the page is for the guests, and for the host's controls and answers.
- **The view** (D3) is a local web page served by the daemon. What it shows, its words, layout and colours are the
  owner's page specification; "The page" below says which event or action stands behind each thing it shows or does,
  and which of its rules this design changed and why.
- **Every other agent** (D4), and Claude Code and Codex when the host does not go live, stay on the joined-session
  modes of "Joined sessions" (forward, and direct where it exists).

Facts below marked "measured" were measured on 2026-12-21 in this container (Linux 6.18.44-fc-v3140 x86_64) with
Claude Code 2.1.354 (the version its `init` message and `claude --version` reported) and Codex 0.179.0, each child run
with its own temporary home and configuration and the smallest model, once unless a count is given. Facts marked
"Phase 7" were measured in the Phase 7 runs (Claude Code 2.1.353, Codex 0.179.0). The scripts are listed under
"Measured" at the end of this section. Nothing here was run on macOS or Windows; nothing here has been built.

### Parts and where each lives

New files:

- `src/live.rs`: the shared types. `live::Event` (one item of a transcript as a page shows it), `live::Info` (agent,
  permission mode, model, folder, who drives and the state version, the people and their colours, whether a host page
  acts), `live::Answer`, the limits, the rules for a guest's text, and `FEATURE = "live-v1"`.
- `src/daemon/live.rs`: both sides of a live session. On the host's machine: start, the turn queue, the agent's
  permission requests, turns the agent starts by itself, interrupt, end, the open-session watch, and the failure
  cases. On a guest's machine: the events it received and its page.
- `src/daemon/live_claude.rs`: the Claude Code engine (runs the process, speaks stream-json on a socket pair).
- `src/daemon/live_codex.rs`: the Codex engine (a WebSocket client on the app-server control socket).
- `src/daemon/web.rs`: the loopback web server, the launch file, the page tokens, the binding, and every check on a
  request.
- `src/web/`: the page (`live.html`, `live.js`, `live.css`) and the start page, and two subset fonts with their
  licence (`fonts/*.woff2`, `fonts/OFL.txt`), built into the binary with `include_str!` and `include_bytes!`.

Changed files, reused rather than duplicated:

- `src/joined.rs`: unchanged. A guest's suggestion or prompt is the same signed `GuestInput`, with the same checks;
  the live route adds its own checks on the text at release (see "What a guest's text may hold").
- `src/daemon/joined.rs`: `Hosted` gains `live: bool` (built so in step 1); joining, guests, waiting inputs, epochs and
  the receipts work as they do now.
- `src/daemon/drive.rs`: a new `Route::Live`, used for a pass in a live session and for the host's release of a
  waiting suggestion; `take` and `back_to_host` ask the engine to stop the running turn when it is a guest's or one the
  agent started by itself while a guest drove.
- `src/claude.rs`: `open_holders(config_dir, session_id)` (the registry check below) and the last permission mode and
  model of a transcript. `src/codex.rs`: the control socket of a `CODEX_HOME`.
- `src/daemon/gate.rs`: tells `daemon::live` when a gate request for a live session is made and settled, so the page
  can show it.
- `src/net.rs` (three frames), `src/proto.rs` (the requests), `src/main.rs` (`huddle live`), `src/mcp.rs` (one
  tool), `src/render.rs` (unchanged: a guest's prompt reaches either agent as `guest_drive_text` writes it, a
  suggestion the host sends as `guest_turn_text` writes it), `src/skill.md` (what the agent is told about live
  sessions).
- `Cargo.toml`: `hyper`, `hyper-util` and `http-body-util` as direct dependencies, and the `client` feature of
  `tokio-websockets`; see "The web server" for why no new crate is compiled.
- The approval record is unchanged: no new row kind and no new release value (see "Attribution and the record").

### One engine interface

The daemon talks to either agent through one enum, so the queue, permissions, take-back and failure handling are
written once in `src/daemon/live.rs`:

```rust
pub(super) enum Engine {
    Claude(live_claude::Claude),
    Codex(live_codex::Codex),
}

impl Engine {
    /// Starts (Claude Code) or attaches to (Codex) the session; its items go to `events` until `Event::Ended`.
    async fn open(spec: &Spec, events: mpsc::Sender<live::Event>) -> Result<Engine, String>;
    /// Puts one turn in. Called only while the session is idle: the daemon keeps the queue.
    async fn turn(&self, text: &str) -> Result<(), String>;
    /// Answers one of the agent's own permission requests. The caller has checked it comes from the acting host page.
    async fn answer(&self, request: &str, answer: live::Answer) -> Result<(), String>;
    /// Stops the running turn and the commands it started.
    async fn interrupt(&self) -> Result<(), String>;
    /// Sets the permission mode back (Claude Code only; see "Plans and the mode").
    async fn set_mode(&self, mode: &str) -> Result<(), String>;
    /// Ends Huddle's part: Claude Code exits; Codex is let go and keeps running in the host's terminal.
    async fn close(self) -> live::Ended;
}
```

`live::Event` is one of: `Info`; `TurnStarted { turn, by, suggested_by, at }`, where `by` is the host, a named guest,
`terminal` (a Codex turn the host typed in their own terminal) or `self` (a turn the agent started by itself), and
`suggested_by` names the guest whose suggestion the host sent; `Text { turn, text }` (a finished assistant message,
not each token; thinking is never sent); `Tool { turn, call, name, input }`; `ToolDone { call, output, error }`; `Ask {
request, kind, tool, shown, hash, by }` (a permission request: `kind` is `tool`, `question` or `plan`; `shown` is the
whole input as the page draws it, see "Permission requests"); `Answered { request, outcome, by }` (`by` is the host,
`terminal`, `elsewhere` or `cancelled`); `Gate { request, tool, shown, approvers, rule, deadline }` and `GateSettled {
request, outcome }`; `TurnEnded { turn, how }` (`done`, `interrupted`, `failed`); `Waiting { items }` (the host's
waiting suggestions); `Passing { to }` and `PassDone { outcome }`; `Notice { kind, text }` (`mode-restored`,
`self-stopped`, `still-running`, `open-elsewhere`, `open-closed`, `refused`, `not-kept`); and `Ended { why, reopen }`.
`live::Answer` is `Allow { answers }` (`answers` only for a question) or `Deny { message }`. There is no answer that
changes permission rules, and no "allow always".

### Starting

A host starts from the start page (`huddle live`, or the MCP tool `live_open` for a desktop-app user with no
terminal; both only open the page) by pressing "Go live" on a session, or from a terminal with `huddle live SESSION`
(SESSION is a Claude Code session id, an activity id or a name). The agent is the session's own. Either way the daemon
gets `LiveStart` with the session and, from a terminal, the command's environment (held in memory only, to start the
process with). From the start page the environment is the daemon's own, minus the variables listed in step 8.

**Claude Code**, in this order:

1. The host's daemon finds the transcript, the Claude Code configuration folder it belongs to (`CLAUDE_CONFIG_DIR`
   from the session's hooks, else `~/.claude`), and the last permission mode and model in the transcript.
2. Open check (R4): the daemon reads that folder's session registry (`sessions/<pid>.json`) and looks for an entry
   with this `sessionId` whose process is alive and, on Linux, whose `procStart` equals field 22 of `/proc/<pid>/stat`.
   If there is one it refuses: "Claude Code (pid N, in FOLDER) has this session open. Type /exit there, then go live
   again." The start page shows the same as the session's state, with "Check again". There is no waiting mode: a
   desktop-app user who asked their agent to open the page closes that session and presses "Check again".
3. Mode check (R6): `bypassPermissions` is refused ("Huddle does not run a shared session that skips permission
   prompts"). `auto` is allowed only through the window in step 5, which names it. A transcript with no readable mode
   starts in `default`. The reason for the split: in `bypassPermissions` no call waits for anyone, so a guest's prompt
   would run whatever it asks with nothing for the host to answer; in `auto` Claude Code still decides per call, and
   the host chose that mode for their own session, so Huddle makes the choice explicit instead of forcing a mode
   change. What `auto` allows was not measured here.
4. The daemon starts the web server if it is not running. From a terminal it writes a launch file and the command
   opens it in the default browser; from the start page the page already open is used. The page shows a 4-character
   binding code (see "Binding").
5. The daemon puts up one confirmation window (`src/daemon/confirm.rs`, the same window, limits and failure rules as
   verification and grants): "Start a live session of SESSION", with the folder, the permission mode, the model, the
   `claude` program it will run (its full path), that turns the host's guests send use the host's own plan, that calls
   the host's settings allow (and, in `auto`, calls `auto` allows) run in a guest's turn without asking, and a box for
   the code the page shows. Only Confirm with that code starts anything, and it also binds that page. A wrong code,
   Cancel, or two minutes without an answer starts nothing.
6. The open check of step 2 runs again (the window may have been up for two minutes), and a `live_running` row is
   written to the store with the session id and folder, before any process is started.
7. A kept halt of this session (see "Halt" in Joined sessions) is cleared: it belongs to the interactive process that
   step 2 found closed, and in a live session the daemon stops turns itself.
8. The daemon starts `claude -p --input-format stream-json --output-format stream-json --verbose
   --permission-prompt-tool stdio --resume ID --permission-mode MODE --model MODEL --settings
   '{"crossSessionInbound":"refuse"}'` in the transcript's folder, with the environment minus `CLAUDECODE`,
   `CLAUDE_CODE_SESSION_ID`, `CLAUDE_CODE_REMOTE_SESSION_ID`, `CLAUDE_CODE_MESSAGING_SOCKET` and
   `CLAUDE_CODE_MESSAGING_TOKEN`, with standard input and output one end of a socket pair (Unix) and standard error
   kept, cut to 64 KiB (a choice). The pid and `procStart` are added to the row.
9. It waits at most 30 s (a choice) for the process's own registry entry (`sessions/<pid>.json` with this session id
   and the process's pid), then checks that the registry holds no other live entry with this session id than its own
   process (the open check a third time, now that its own entry exists). At the first turn's `system`/`init` it
   checks that its `session_id` and `cwd` are the ones it asked for, and ends the live session if not; the mode is
   checked at every `init` (see "Plans and the mode"). A missing entry or another holder ends the process and the
   start. (Corrected while building step 1: this step first waited for `init`, but Claude Code in stream-json mode
   writes nothing before the first user message except the `SessionStart` hook's `hook_started` and `hook_response`;
   in the measured run the first `init` came 4 s after start, right after the first user message was written, so a
   wait for it before any message would never end. The registry entry was written before any message, as for an
   interactive process.)
10. It hosts the session as `huddle host` would (its guests' watch-full grants decide who may join), and sends
    `live_state` to the machines that may join it.

Why each flag: without `--permission-mode`, a resumed stream-json session started in `default` although the
transcript's last mode was `acceptEdits`, and its new transcript rows recorded `default` (measured), so the host's mode
would be lost both in the live session and when the host reopens it. `--model` because the model of the resumed
stream without the flag was not measured. `crossSessionInbound` because a post to the streamed process's own inbox
socket started a turn that the model answered, and with the setting nothing arrived in 40 s (measured); with the
user's own settings file saying `"crossSessionInbound": "accept"` and the flag saying `refuse`, a post again started
nothing in 40 s (measured), so the flag wins over the user's file. Mail for the session is written in by the daemon instead, through the one queue: as a turn of its own (source
`message`, the host's turn, its text the sender's framed message) once the session is idle while its host drives
(`live_mail_turn`); while a guest drives, the next turn's `UserPromptSubmit` hook hands it over. The socket pair because a same-user process could
write into the agent's standard input through `/proc/<pid>/fd/0` when it was a pipe, and could not when it was a
socket (`ENXIO`, measured); the same holds for standard output, which a writer could otherwise fill with made-up
`result` or `can_use_tool` lines. The folder's hooks still ran with `--settings` given (`SessionStart` seen), and
`PreToolUse` and `UserPromptSubmit` hooks ran in stream-json mode with the mode Huddle passed (measured).

**Codex**, in this order:

1. The host runs Codex in their own terminal as usual, then goes live from the start page or with `huddle live
   SESSION` in another terminal. (Not from a command Codex runs for the agent: Codex's default sandbox refused such a
   command a connection to a Unix socket, measured for its own control socket; whether a `!` line typed in Codex runs
   in that sandbox was not checked.)
2. The daemon takes the session's thread id and `CODEX_HOME` from the session's hooks: the hook payload's
   `session_id` is the thread id, and the hook's environment has `CODEX_HOME` (measured). The socket is
   `$CODEX_HOME/app-server-control/app-server-control.sock` (measured: a symbolic link to a socket under
   `/tmp/codex-daemon-0/`, run as root; that the 0 is the user id is inferred). No socket: "this Codex runs without
   its app-server daemon: forward mode only".
3. It connects (WebSocket on the Unix socket), sends `initialize`, checks that `thread/loaded/list` holds the thread
   (measured: it did, beside a second thread of unknown origin, so the thread is chosen by the hooks' id, never from
   the list), and sends `thread/resume` with the thread id and nothing else (measured to work from a second client on
   a thread the terminal had loaded; it returned `approvalPolicy`, `sandbox`, `model`, `cwd` and `approvalsReviewer`).
   A client that has resumed a thread gets every turn's events, including turns typed in the terminal, and every
   approval request of the thread (Phase 7).
4. Mode check (R6): `approvalPolicy: "never"` is refused. A `dangerFullAccess` sandbox, or an `approvalsReviewer` other
   than `user` (the protocol schema says `auto_review` has a subagent approve or deny requests, and that eligible
   sessions default to it; this session had `user`), is allowed only through the window, which names it, for the
   same reason as `auto` above.
5. Gate check (R3): `hooks/list` with the thread id gives each hook's `trustStatus` (measured: `trusted` for the four
   entries after trust). If a gate policy covers the project and Huddle's gate entry is not `trusted` or `managed`,
   the session goes live for watching and suggestions only: the page has no "Let drive", and `huddle pass` is refused
   with "Codex has not trusted Huddle's gate hook for this session; trust it in Codex, then pass again". It is
   checked again before every guest turn.
6. Page and window as steps 4 and 5 for Claude Code.
7. `live_state` to the machines that may join. A `live_running` row is not written: Huddle runs no process for Codex.

**The gate in a Claude Code live session (R3).** If a gate policy covers the project, `pass` is refused while the
gate is off, and until the daemon has had a hook event from the live process for this session (its `SessionStart` or
`UserPromptSubmit`, which Huddle's own hook entries send): a live process whose settings turned hooks off
(`disableAllHooks`) would run a guest's calls past a gate that never ran. Both are checked again before every guest
turn. The host's own prompts are not held back by this, as in any session of theirs.

One whom an invitation lets write waits for the same first hook: `Info.write_waits` names them, both pages say that they
write after the first prompt, and the first hook heard lets them write by every check of a join (`invited_write_on_join`),
with no press of the host's. The host's press on "Sees" meanwhile sets them to only watch, and then the hook changes
nothing. An older Huddle does not know the field: its page shows that they only watch, as before.

### What a guest's text may hold

Checked by the host's daemon when it releases a guest's text into a live session (a driver's prompt, or a suggestion
the host sends), after the checks of "Joined sessions"; the guest's page says the same before it sends, and keeps the
text when it refuses. Each is a choice, made for the reason given:

- **Not starting with `/` or `!`** ("slash commands and shell lines are the host's"). A message that starts with `/` is
  run as a command by Claude Code itself (Phase 7: a project command ran from a streamed `/marker hello`); the
  `<huddle-drive>` frame keeps a guest's text from being first in the message, so this rule is for clarity on the
  page, and for Codex, where the meaning of a leading `/` or `!` in `turn/start` text was not checked. A message
  starting with `!` was not shell mode in stream-json: it went to the model as text, which asked for a `Bash` call
  (measured).
- **No `@` that starts a word**: an `@` is refused unless it stands between two letters or digits (so `bob@example.com`
  passes, `@path`, ` @~/x` and `(@/x` do not). Measured: a message holding `@` and an absolute path outside the
  session's folder attached that file's content to the turn, and the model quoted it, with no permission request, no
  `PreToolUse` hook and no tool call; the same happened with the `@` inside the `<huddle-drive>` frame and with the
  message sent as a content-block array (3 runs, one per form). So a guest could otherwise read any file the host's
  user can read (a key, `~/.huddle/machine.key`), past the host's answer and past the approval gate, and the content
  would then reach every guest's page. Whether `@` attaches in Codex `turn/start` text was not checked; Codex's
  protocol has separate input items for mentions and skills, and Huddle sends one text item with no `text_elements`.
  Whether an `@` in a message posted to an interactive session's inbox (the direct mode of "Joined sessions")
  attaches a file was not checked.
- The checks of `joined::well_formed_input` already refuse hidden characters, so what the host and guests see is what
  the agent gets, apart from `render::defang`.

A slash command can still run through the model: a guest's text that named a project command inside the frame made
the model call the `Skill` tool for it, which the host's settings allowed without a request (measured). That is the
same as asking the model in words to run it, which a driver may do; the host's settings decide whether `Skill` asks.

### Turns

The driver is the host unless the host passed (see "Handover and take-back"); the epoch, the grants and the checks
are those of joined sessions.

1. A prompt comes from the acting host page (`POST /api/prompt`, Claude Code only; a Codex host types in their own
   terminal), or a driver's signed prompt comes over the link (`guest_send`, unchanged), or the host sends a waiting
   suggestion from the page (`POST /api/send`, the page's form of `huddle turn CODE`). Each page action carries the
   state version the page showed (`seen`); if the driver changed since, the daemon refuses it ("the driver changed:
   look again") and the page keeps the text.
2. A guest's input is checked as now (epoch, grant, signature, age, replay, form) and as in "What a guest's text may
   hold". The host's `guest_turn` record row is written before the input leaves the host's daemon, as now; if it
   cannot be written the input is not released.
3. The daemon queues it (8 waiting prompts, as now). It sends the next turn only when the session is idle: for Claude
   Code after the previous `result`, for Codex after `turn/completed`. The reason: two messages sent to Claude Code
   during a running turn were merged into that same turn and answered with one result (measured), so a guest's prompt
   sent mid-turn would join a turn it did not start.
4. Just before sending, under the release lock that `take` also holds, the daemon checks again that the sender is
   still the driver at that epoch, that the grant still gives them the session, and that no open-session warning is
   up, then marks the turn as being written by that guest at that epoch.
5. Claude Code: a `user` message on the socket pair; a guest's text in the `<huddle-drive>` frame of
   `render::guest_drive_text`, a suggestion in the `<huddle-turn>` frame of `render::guest_turn_text`, the host's as
   typed (`/compact` and `/clear` work in stream-json mode, measured). Codex: `turn/start` with the thread id and one
   text input holding the same frame, and nothing else: never `approvalPolicy`, `sandbox`, `permissions`, `model`,
   `cwd` or `approvalsReviewer`, which `turn/start` would accept as overrides.
6. Items stream to the host's page and, as `live_event`, to each joined guest that announced `live-v1`.

**Attribution.** Both agents' models get the frame that says whose text it is. Codex shows a turn started on the
socket in the host's terminal as an ordinary prompt line with the text as sent (measured with the prefix `[from bob,
via Huddle]`); `turnTrigger` and `clientUserMessageId` were not shown. So in the terminal the frame is the only
attribution, and anyone who types the same words gets the same line; the page and the record's `guest_turn` row say
who sent it.

### Turns the agent starts by itself

Claude Code starts turns of its own: measured in stream-json mode, a command the model ran in the background ended
3.5 s after the turn's `result`, and Claude Code then sent a new `init`, a tool call (it asked to read the task's
output file outside the folder, which the controller denied) and a `result`, with no message from the controller; its
`UserPromptSubmit` hook got a prompt beginning `<task-notification>`. Interactive sessions do the same for a session
cron or a wakeup ("Joined sessions", "Halt"). A driver can set these up (a background command, a cron) so that the
model acts on their words after the driver right has gone back to the host.

So the daemon counts as a self-started turn any `init` or output that comes while it has no turn of its own running,
and treats it so (a choice, made for R2 and R7):

- while a guest drives, it belongs to that guest: shown as "Claude, by itself", stoppable by the guest, and stopped by
  a take-back like their own turn;
- while the host drives and no guest has driven since the host's last own prompt (from the acting page, or for
  Codex typed in the terminal), it runs, as in the host's own Claude Code;
- while the host drives and a guest has driven since the host's last own prompt, it is interrupted at once (see
  "Interrupt") and the page says "Claude started a turn by itself after bob drove, and it was stopped. Send a prompt
  to go on." The host's own prompt from the acting page ends this state.

A self-started turn can begin in the same instant as the daemon writes a queued turn, and Claude Code would then merge
the two; the daemon only writes after a `result` and with no self-started output since, which narrows this but cannot
rule it out. For Codex, turns the host types in the terminal come as `terminal`; whether Codex starts turns by itself
was not checked.

### Permission requests

1. The agent's hooks run first, the gate among them, as for any session; the gate still fails closed
   (`onFailure: "block"`). While a gate request for the session waits, the daemon sends `Gate` to every page (who must
   approve, the rule, the deadline after which no answer counts as no) and `GateSettled` when it ends; no page has
   buttons for it. Calls the host's settings allow raise no request (measured: none for a command allowed by the
   folder's settings).
2. Claude Code sends `control_request` `can_use_tool` with `tool_name`, `input`, `tool_use_id` and
   `permission_suggestions`; questions (`AskUserQuestion`) and plan approval (`ExitPlanMode`) come the same way with
   `requires_user_interaction` (measured). Codex sends `item/commandExecution/requestApproval` and its kin to every
   client of the thread, Huddle's connection and the host's terminal alike; any one may answer, the first answer
   wins and every client then gets `serverRequest/resolved` (Phase 7, with two protocol clients and with the terminal:
   pressing `y` there resolved a request of a turn another client started).
3. The daemon keeps it pending and sends `Ask` to every page. `shown` is the whole input, never cut, with each
   character that `util::hidden_char` reports replaced by a mark such as `[U+200B]` at its place and counted, and for
   an edit the change as `+` and `-` lines with the file path first. A zero-width joiner or non-joiner is marked too
   unless it sits between two characters that are neither ASCII nor spaces (an emoji sequence, a script that joins).
   For a command or an edit, every other field of the input follows after a blank line, and again in `notes` for the
   page to draw apart as warnings: `run_in_background` ("It runs in the background: it keeps running after the turn
   ends, and stopping the turn or taking driving back does not stop it."), `replace_all` ("It replaces every match in
   the file, not only the one shown."), `dangerouslyDisableSandbox`, `timeout`, and any field Huddle does not know as
   its name and JSON value, so nothing that changes what runs is left out (found in review: before, only the command
   was shown). `hash` is blake3 (context `huddle live ask v1`)
   over the request id, the tool and the canonical input. The host's page shows Allow once and Deny (and the choices of
   a question); a guest's page shows the same text with no buttons. An input larger than 1 MiB (a choice) is not sent
   whole: the host's page says it is too large to show, and Allow is refused for it. A guest's copy follows the
   watch-full caps (see "What guests see").
4. Only `POST /api/answer` from a host page answers it (an allow or a question's answer only from the acting page, a
   deny from any host page of the session), and the daemon takes it only if the request still waits, the `hash` the page
   sends equals the request's whole hash (found in review: any prefix of it, one character too, was taken), and at
   least 700 ms (a choice) have passed since the daemon put that `Ask` on the page's
   stream. Allow sends the call's own input back unchanged (with the chosen answers for a question, measured to reach
   the model), never `updatedPermissions`, so nothing is allowed beyond the one call. Deny sends the host's reason, from
   a bound page only (see "Binding"). For Codex only `accept` or `decline` is ever sent, never a decision for the whole
   session; if the host answered in the terminal first, the page gets `Answered { by: terminal }` (the daemon cannot
   tell the terminal from another client; it says "answered in your Codex terminal"). An allow of a Claude Code command
   with `run_in_background` is refused while the turn is a guest's (or one the agent started while a guest drove): such
   a command outlives a stop and a take-back (see "Interrupt"), so the host can only deny it there, and can run it in a
   turn of their own.
5. Nothing answers it otherwise. There is no time limit: it stays pending until the host answers, the turn is
   interrupted, or the session ends (Phase 7: none timed out in 180 s for Claude Code or 120 s for Codex). An
   interrupt made Claude Code withdraw the request (`control_cancel_request`) and a late allow then ran nothing
   (measured once). If the socket pair closes, Claude Code fails the call with "Tool permission request failed:
   AbortError: Stream closed" (measured).
6. No frame carries an answer from a guest's machine; the guest's daemon has no route to one, and the host's daemon
   has no socket request that answers one. Questions (`AskUserQuestion`) asked in a guest's turn are the host's to
   answer too (a choice: they come through the same request, and R3 gives requests to the host); the driver can say
   in a suggestion what they would answer.

**Plans and the mode.** The model can enter and leave plan mode itself. Measured: with the session set to `plan`
through the `set_permission_mode` control request (which answered with the mode), allowing `ExitPlanMode` was
followed by a `Write` that asked for permission, and the next turn's `init` said `default`, the mode before plan.
Whether a session started in another mode goes back to that mode was not measured. So after every `init` the daemon
compares `permissionMode` with the mode the live session started in; if it is looser (in the order `plan`, `default`,
`acceptEdits`, `auto`, `bypassPermissions`), it sends `set_permission_mode` with the start mode before it releases
anything more, and the pages get `Notice { mode-restored }`. A tighter mode is left as it is.

### Interrupt

- **Claude Code**: `control_request` `interrupt`. Measured twice during `sleep 20 && touch FILE`: the response came in
  at most 0.01 s (`still_queued: []`), the `sleep` was gone 1 s later, the turn ended with
  `error_during_execution` about 1 s after the interrupt, and the file was never made. But an interrupt written in the
  same write as the user message it should stop did nothing: the turn ran and answered, and the response was
  `still_queued: []` (measured once). So a stop that is wanted while a turn is being written or has not yet sent its
  `init` is kept, and the daemon sends `interrupt` again at each message of that turn until its `result` comes.
- **Claude Code, a command in the background**: measured in review on the real Claude Code (its smallest model, one run): a command
  allowed with `run_in_background` kept running after the same `interrupt` a stop and a take-back send, made its file
  29 s after the allow, and Claude Code then started a turn by itself. Huddle has no request that ends it, so it does
  not allow one in a guest's turn ("Permission requests", 4), and after a stop or a take-back it tells the pages, with
  `Notice { still-running }`, which commands it allowed to run in the background and that they may still run.
- **Codex**: `turn/interrupt` with the turn id, then `thread/backgroundTerminals/list` with the thread id and
  `thread/backgroundTerminals/terminate` for each process it lists. Measured: `turn/interrupt` alone marked the turn
  `interrupted` but the command kept running and made its file, 3 runs of 3; the command ran under the app-server's
  own process tree (`codex-linux-sandbox`, `bwrap`), not under any process of the host's terminal. With `terminate`
  added the command was gone within 1 s and the file was never made, 1 run of 1; the terminal showed it as `exit -1`.
  `processId` in the list is Codex's own id, not an operating-system pid (`osPid` was null). If the list still shows
  a process after `terminate`, the pages get `Notice { still-running }` ("The command is still running on alice's
  computer.").
- **Who**: the host's page at any time ("Stop Claude"); the driver, for a turn of theirs (or a self-started one while
  they drive), with `live_stop` naming that turn: the host's daemon stops it only if the running turn is that one and
  still theirs; take-back; the driver right leaving a guest for any reason; the end. A Codex host can also press Esc
  in their terminal, which may leave the command running as above (unverified for Esc).

### Writing together

Asked for by the owner (journey/CONTRACT.md, 29 December 2026): in a live Claude Code session the host and every guest
the host lets can write to Claude at any time, and prompts run one at a time in the order they were sent. Before this,
one person held the wheel and the host writing one sentence took it from the guest. Code: `src/daemon/write.rs`, with
small hooks in `joined.rs`, `drive.rs`, `live.rs` and `wheel.rs`; the page in `src/web/page.js` and `src/web/wheel.js`.
Each answer below is a choice, made for the reason given.

**Where it applies.** A live session of Claude Code (Huddle runs the agent and keeps the queue). A Codex live session
keeps the wheel: its host types in their own terminal, which Huddle cannot put in order with anything. A session hosted
without going live keeps the joined-session modes. Inside a live Claude Code session, a guest whose Huddle announces
`live-write-v1` on its link (`live::WRITE_FEATURE`) writes this way; an older guest keeps the wheel (below).

**Who may write.** The host always. A guest when the host said so: `Hosted::writers` holds, by machine, the person, the
drive grant they write under, an epoch of their own and since when. The epoch is a new one each time the host lets
them write (`max(previous + 1, now in ms)` over every epoch of the session), and the guest signs each prompt with it,
as a driver signs with the session's epoch today; the guest learns it, and the grant, in its own `join_state`
(`JoinedView::write`, a field older Huddles ignore). The host's page shows each guest with a band in their colour
(docs/look.md): Sees, Writes to Claude, Answers deletes, commits and pushes. Pressing Writes is "Let write", pressing Sees
is "Only watch", and the third stop hands them the permission requests as the approval hand-over does. The guest's page
shows their own band, which they cannot press.

**Letting write** (`POST /api/live/may {session, person, may}`). "write": if the guest holds a live drive grant that
gives them this session (one only a confirmed window, or the invitation of session A, gives) and the host's acting page
asks, they write at once, with no window. Otherwise Huddle's window ("Let bob write to Claude in api") says what it
gives in plain words: bob's prompts go into the session in turn with the host's, without the host, Claude's permission
requests still come to the host alone, bob's turns use the host's plan and settings, "Only watch" takes it back at once;
Confirm gives a drive grant over this session for 8 hours (or the machine's `[grants] max_hours` if less) and makes bob
a writer. An agent on the host's computer cannot let anyone write: the page route needs the page's token, and a new
right needs the window. "watch": at once, no window, from any host page.

**Only watch, at once.** Under the joined-session lock and the release lock (the locks `take` holds): the guest leaves
`writers`, so their epoch is gone and any prompt signed with it is refused, now or later ("alice set you to only watch:
it was not sent"); each prompt of theirs that waits is dropped, with a `dropped` receipt and a `guest_turn_refused` row;
their running turn, or one the agent started by itself after it, is stopped as a take-back stops a driver's turn
(`interrupt`, sent again at each message until the `result`), which withdraws any permission request of that turn.
Nobody else's prompt or turn is touched. Their drive grant stays, so "Let write" again needs no window; the Rights page
takes it back.

**One queue.** Every prompt that waits, the host's (typed, or a suggestion the host sent) and each writer's, gets a
number from one counter of the session as the host's daemon takes it in (`Hosted::order`), and the next turn is the
smallest number that waits once Claude is idle (after a `result`, as before: two messages sent during one turn are
merged by Claude Code). The order is the order of arrival at the host's daemon, not of the guests' clocks, which the host
does not trust. The live state carries it to every page as `next: [{id, by, text, at}]` (by: null for the host), so the
host and each guest see the same list; a guest's copy of each text is cut as watch-full cuts a prompt. Limits: 3 waiting
prompts per person, the host included, so 15 at most with 4 guests: nobody can fill it, and nobody waits behind more
than 3 prompts of any one other person. Suggestions are not in it: they wait for the host as before. "Take it out" takes
a waiting prompt out: the host any (`Action::TakeOut {id}`), a guest their own (`live_out {session, id}`, a prompt only
on a link that announced `live-write-v1`; the host's daemon takes it only from the machine that signed that prompt, on
the link it joined on). The same frame takes a guest's own waiting suggestion back out, where the host's join view
carries `mine` (below). A guest's prompt taken out is told to them (`dropped`, "taken out by alice") and recorded as
refused.

**A guest's prompt, checked twice.** When it arrives: every check of "Joined sessions" (link, signature, form, person,
clock, single use), then that its signer is a writer of this session from that machine, at that writer's epoch, under
that grant, which still gives them the session now (`may_use_under`), and the per-person limit. When it goes in, under
the release lock: the same writer check, the grant again at that moment, the text rules of "What a guest's text may
hold", and no open-session warning. Any failure: refused, with a receipt and a record row; nothing of it runs.

**Leaving, a lost link, a grant that ends.** Each is "only watch" with its own reason, said on both pages: the guest
pressed Leave or their page closed (`left`), the link closed (`lost`), they joined from another computer (`replaced`),
their drive grant ended or was revoked (`grant-ended`, found by the 2-second check and at once on a revoke, and checked
again at release), or their computer left the team.

**The host's computer stops answering** (`net::beats`). A guest's page may not read "live" for the 6 to 8 s until the link
is given up. While a computer is a guest it sends a beat every 250 ms and looks at whether any packet at all came back:
QUIC acknowledges each beat within a round trip, whatever else is on its way, so nothing new goes over the wire and every
Huddle that announces `beat-v1` answers. After 2.25 s without one packet its page says "alice's computer does not
answer", and takes it back with the next packet. Measured with `tests/e2e/linkquiet.py`: said 2.3 to 2.5 s after the
host's Huddle stopped dead. With the host alive, the longest time without a packet was 0.75 s over a link of 300 ms each
way with 200 ms of jitter, and under 0.5 s over one of 32 KB/s that was kept full, one that loses a tenth of its packets,
and with three busy programs a core. A frame sent for the purpose would not have done: over 8 KB/s, or with three packets
in ten lost, frames were up to 6.9 s apart, and packets were not. It was said wrongly once, as the delay of a link went
from nothing to between 0.9 and 1.8 s each way at one moment. Nothing but the page goes by it: no right ends, and the
link is given up after 8 s as before.

**A short absence** (`away.rs`). The link counts as closed after 8 s of silence, so a laptop lid or a change of network
closes it. Everything above still happens at once: their running turn is stopped, their waiting prompts are dropped, they
are no guest and nothing of theirs runs. What is kept, on the host's computer and in memory only, is a note of what that
machine had (writer, or the wheel with its counted turns) and under which grant. It gives no right by itself. When the
same Huddle, still running, joins again by itself within 5 minutes, everything is checked again: the same person and
machine, the same session still live, the same grant still in force, nobody else given the wheel meanwhile, and no reason
a pass would be refused for. Then they have back exactly what they had; else they watch. A join pressed on the page, a
Huddle that started again, or another computer is a new join: it watches, and ends what was kept. The note also ends when
the time is over, the grant ends, or the host presses Take back on the person's row, which says "away" meanwhile.
Five minutes is a choice: it covers a lid closed on the way to another room, a change of network and a router's restart;
beyond it somebody else may be at that computer, and the host has long read that the guest is gone. The same rule holds
for the wheel. A session hosted without going live (`huddle host`) keeps nothing.

**A guest's suggestions after their Huddle started again.** The join view (`JoinedView.mine`) names the suggestions that
machine sent into the session: id, whether it waits or what became of it, and when (the last 10 minutes of answers). Ids
only: the words come from the guest's own approval record, and an id that is not in it is not shown. An older host sends
no `mine`: nothing is shown again, and no Take back is offered, since that Huddle would not act on it.

**Prompts already in.** Once a prompt was written into Claude Code it is a turn: it cannot be taken out, only stopped
(by its writer, by the host, or by "Only watch"). Taking out works only on what waits.

**The host's own agent-side messages.** Mail for the session (`live_mail_turn`) goes in as a host turn only when nothing
waits in the queue and Claude is idle, as it did while the host drove: it never cuts in before a person's prompt.

**Turns the agent starts by itself.** As before for the host after a guest drove: a turn Claude starts by itself after a
guest's turn and before the host's next own prompt is stopped at once, and the page says it was stopped after that
guest's turn. A guest's prompt does not clear this; only the host's own prompt does.

**Permission requests** go to the host alone, as before, and each request on the host's page says whose turn it is in
("in bob's turn"), since the running turn's writer is known. A person who may write is not asked by the approval gate
about that session's calls, and their answer for it is rejected, as for a driver today: they would approve what their
own prompts cause.

**The record.** `huddle approvals verify` checks each guest prompt against the record's last `driver_change` row before
it: the same guest, machine and epoch, in direct mode (`drivers.insert` then `fits` in `approval.rs`; the reason, `why`,
is never read, and epochs of different rows are never compared). So before each guest's `guest_turn` row, if the last
`driver_change` of the session does not name that guest, machine and epoch in direct mode, the host's daemon writes one
that does, with `why: "turn"`; before a host's turn that follows a guest's, one that names the host (`driver: null`, the
session's epoch, forward), with `why: "turn"`. It is truthful: a driver change row says whose prompts go in from then,
and from then the next turn is that person's. Turns by alternating people make the epochs in the record go up and down
(bob's, carol's, bob's again): no build reads an order into them. Proven with this build and with the oldest one this
repository's history holds (0.1.0, commit 77e1348) by `tests/e2e/both_write.py`, which verifies a record of turns by
alternating people with both binaries. "Only watch" of someone named last writes a host row (`why: "watch"`), and
leaving and a lost link write theirs as before (`left`, `lost`). At most two rows a turn.

**Older guests, and a mixed session.** A guest whose Huddle does not announce `live-write-v1` keeps today's wheel, with
today's words on their own page: on the host's page "Let drive" for them passes the wheel (the window the first time in
the session), and "Take back" takes it back. While they hold it, the host and the guests who write still write, in the
same queue: the host no longer needs to take the wheel back to write, and the older guest's prompts take their place in
it like anyone's. The host's page says "older Huddle" in that person's row, and Let drive's description (read on
focus by a screen reader) says in full that they write only while handed the turn. A Codex live session keeps the wheel for everyone.

**Words.** In such a session the page never says wheel, drive, host, take it, or give back: "What should Claude do?",
"Goes after bob's", "Next", "Take it out", "started it", "can write too", "only watches", "Only watch", "Let write".

**A restart of the host's Huddle** ends the live session as before (Claude Code's input closes with the process); every
waiting prompt is gone with it and each guest's page keeps the text and says it was not sent. Who may write is memory
only, so after a restart nobody but the host writes until the host lets them again.

### Handover and take-back

`huddle take` (or the page's "Take back", which sends the same request) does what it does now: a new epoch, the host
drives, the guest's waiting prompts are dropped and the guests are told. In a live session it also stops the running
turn if it is the guest's or a self-started one of theirs, which withdraws any permission request of that turn. The
same happens whenever the driver right leaves a guest by itself (they leave, their link closes, their grant ends or
is revoked, they join from another machine, the host's page is gone; "When something dies"). A grant that ends is
found within 2 seconds (the joined-session check), so up to that long of a turn can run after it ended. There is no
halt: the halt exists for the inbox route, where Huddle cannot stop a turn; here it can. `huddle resume` on a live
session says there is nothing to resume.

"Take back and send" on the host's page is one request: take, then the host's prompt is queued. If the take is
refused (the state version changed), nothing is sent and the page keeps the text.

**Pass.** `huddle pass` (or the page's "Let drive", which sends the same request) puts up the same window as now. In a
live session a pass is always direct: the driver's prompts go into the queue at once (`Route::Live`), and the window
says so. The forward pass, where a driver's prompts wait for the host's Send, is not offered in a live session: the
page has no state for it, and a navigator's suggestion already waits for the host. Either way the host sees every
prompt and every item of the transcript as it happens and can stop or take back.

### Attribution and the record

The record keeps its meaning (R2): each driver change is a `driver_change` row as now, with one new reason,
`host-page-gone` (see "When something dies"); `approvals verify` reads a row's driver, machine, epoch and mode, not its
reason, so older builds read it as before. A driver's prompt released into a live session is a `guest_turn` row
with release `direct`, and a suggestion the host sent from the page is a `guest_turn` row with release `forward` (the
host's act, as `huddle turn`). A new release value such as `live` would fail `huddle approvals verify`, which accepts
only `forward` and `direct`, in this build and in older ones. The host's permission answers are in the activity log,
not in the sealed approval record: adding a row kind there would change what older `approvals verify` reads.

### Ending

- **Claude Code**: the page's "End live session", or `huddle live end`. The daemon stops taking inputs and drops the
  queue (each guest gets a `dropped` receipt), interrupts a running turn, closes its side of the socket pair, waits
  10 s (a choice) for the process to exit, then sends SIGTERM (measured: exit within 0.5 s, the running command
  killed, the `SessionEnd` hook ran), then SIGKILL after 5 s (a choice), and waits up to 5 s more for the exit. Only
  then does it put `Ended` on the stream (found in review: it came before the process had exited, so a host who
  reopened at once could briefly have two holders). It removes the `live_running` row, ends hosting, and tells the
  host: "Reopen it in Claude Code: cd FOLDER && claude --resume ID", with the id the stream
  reported last (`/clear` gives a new id, measured). An interactive `claude --resume` takes the permission mode from the
  transcript (measured for `acceptEdits`), so the host should get their mode back because step 8 passed it (inferred:
  the rows of a run with the flag were not read). Whether the Claude desktop app can reopen a session in this way is
  not known; the page shows the command and nothing else.
- **Codex**: the daemon stops a guest's running turn, then closes its connection. The host's terminal keeps the
  session. Whether a turn Huddle started goes on after Huddle's connection closes is unverified, which is why the end
  stops it first.

### State and its owner

All of it is in memory on the daemon that owns it, as for joined sessions:

- **Host's daemon** (`daemon::live::State`, keyed by the hosted session): the engine, the agent, the session id it
  follows, the mode, model and folder it started with, the queue, the turn running and who it belongs to (host, a
  guest at an epoch, `terminal`, or `self`), whether a stop is wanted for it, whether a guest drove since the host's
  last own prompt, the pending permission requests with the time each was put on each page's stream, the last 2,000
  events with their sequence numbers and at most 8 MiB of them (choices), the page tokens and which one acts, and any
  open-session warning. Driver, epoch, guests and waiting inputs stay in `daemon::joined::State`; the state version a
  page sends as `seen` is bumped at every driver change. The one row in the store is `live_running` (Claude Code
  only), so a restarted daemon knows a process it started may still run.
- **Guest's daemon**: its one live join, the events it received (the same limits), the last sequence number, its page
  tokens, and the link's state. It keeps the events after the session ends until its page closes, so an ended page
  can still be read; nothing is written to disk.
- **Claude Code** owns the transcript and the registry entry; **Codex's app-server** owns the thread. Huddle never
  writes either.
- The host's daemon is the only releaser (R2): a guest's daemon and every page only ask.

### Open elsewhere

At start, steps 2, 6 and 9 above. During a live Claude Code session the daemon looks for a second holder in two ways:
a `SessionStart` from Huddle's own hook naming the same session id from a process that is not the one it runs, and a
registry check every 2 s (a choice) for another live entry with the session id it follows. Either stops releasing
anything into the session, the host's own prompts included (a second writer splits the transcript whoever writes),
and puts a warning on every page: "Claude Code (pid N) has opened this session too. Type /exit there; until then
nothing is sent." When the other entry is gone, sending resumes by itself and the pages say so. There is no
"continue anyway": two processes writing one transcript split it (Phase 7), and the turns of one branch drop out of a
later resume. Claude Code itself tells the other terminal "This conversation is also open in another terminal"
(measured). The limits: a process whose registry entry is left from a SIGKILL is skipped by the pid and `procStart`
check, as it should be; a second holder that runs without Huddle's hooks is found only by the 2-second check, so a
turn typed there within those 2 s splits the transcript; on macOS and Windows `procStart` is not checked (its form
there is unverified), only that the pid is alive. Two processes writing one transcript is Claude Code's behaviour, not
something Huddle can stop.

### When something dies (R7)

| What dies | What happens | What the host is told |
| --- | --- | --- |
| Host's daemon, Claude Code | The socket pair closes. No new turn can arrive. A running turn whose calls need no answer finishes and Claude Code exits by itself (measured: 22.5 s after, the allowed command done); a call that needs an answer fails ("Stream closed") and Claude Code exits (measured: 12.0 s after, nothing ran). Waiting prompts were in memory only and are gone. | After restart, from `live_running` and the registry: "Claude Code (pid N) started for SESSION may still be finishing a turn; when `huddle live status` shows it gone, reopen it with claude --resume ID." Guests: the host's machine sends `live_state` again every 5 s (a choice); a guest's machine that hears nothing of the session for 20 s (a choice) shows "The connection to alice's computer is gone" and sends nothing typed after that, whether or not the link has closed (found in review: the page stayed live, with Suggest, for at least 45 s after the host's daemon was killed). |
| Host's daemon, Codex | The connection closes; the host's terminal goes on. Whether a turn Huddle started goes on is unverified; the host sees it in the terminal and can press Esc. | After restart nothing is live; go live again. |
| Claude Code exits or crashes | End of stream: `Ended` with the exit code; the queue is dropped with `dropped` receipts; pending requests go with it. | "Claude Code exited (CODE). Reopen it with claude --resume ID." |
| Codex's app-server stops | The connection closes: `Ended`. | "Codex's app-server stopped; your Codex terminal shows its state." |
| Every host page closes or loses its stream | After 30 s from the moment the last host page's event stream closed (a choice, for a reload or a sleeping laptop; found in review: the page token's own 30 s ran first, so it took 62 s): the driver right comes back to the host (`host-page-gone`, stopping a guest's turn), no guest input is released, pending requests stay pending, the agent stays running. After 15 minutes with no host page (a choice, the same as the queue's limit): the end sequence. | On the terminal that started it, and by `huddle live status`: "no page is open: run huddle live". |
| A guest's page closes | After 30 s with no page of that join open: the guest leaves (`join_leave`), as when a join view closes. | The host's page shows who left. |
| The link, or a guest's daemon | As now (`left`, `grant-ended`); in addition the guest's waiting prompts are dropped and their running turn is stopped. | The host's page shows it; the guest's page says the connection is gone, keeps the unsent text, and offers "Join again". |
| A guest's grant ends during their turn | Found within 2 s; the driver right comes back to the host and the turn is stopped. | The host's page shows it. |
| No confirmation window can be shown | Nothing starts and no page binds; an unbound page can still watch, take back, stop and end. | The window's own reason, as for verification. |

A crash at each step of a Claude Code start: before the window is answered, nothing has started and the launch file
is removed at the daemon's next start (it removes everything in `~/.huddle/live`); after the window and before the
process starts, the `live_running` row without a pid makes the restarted daemon check the registry for the session id
and say what it found; after the process started, its standard input closes, and a process that has had no message is
expected to exit (inferred from the first row, not measured). A page of a daemon that stopped sees its stream end
without `Ended`, and says "Huddle on this computer stopped" with the next step, and its text box goes off.

In every row nothing a guest sent runs after their right ends, apart from up to 2 s of a turn when a grant ends; no
answer is given in the host's place; and nothing waits as if live: a page with no stream says so and offers nothing
that acts.

### The wire frames added

Three frames appended to the frame enum, sent only on a link whose other end announced `live-v1` on that link (a
`Net::live_tx` like `Net::joined_tx`) and ignored from any other:

- `live_state { session, info }` (host to guest): the hosted session is live, with `live::Info`, or (`info` absent) no
  longer. While the session is live the host's machine sends it again to each joined guest every 5 s, and `Info` says
  so in `beat_ms`; a guest's machine uses the silence to tell that the host is gone only when `beat_ms` is there, so a
  host of an older build, which sends none, is never taken for gone. It goes to every active machine of a person whom `Daemon::may_use` gives watch-full over the session, not
  only to joined guests, so their start page can say "alice is live in SESSION"; a machine without such a grant gets
  nothing, as for joining. To a machine not joined it carries only the label, repository, agent and the names of the
  guests.
- `live_event { session, seq, event }` (host to joined guest): one item, cut as "What guests see" says; a frame is at
  most 64 KiB (a choice). On a join the host sends the events it keeps, oldest first, and a `Notice { not-kept }` with
  how many were not kept.
- `live_stop { session, turn }` (guest to host): the driver asks to stop a turn of theirs.

No frame asks for events again: the link is one ordered stream, and a link that breaks ends the join, after which a
new join gets the kept events again. Two more frames, `live_earlier_ask` and `live_earlier`, carry the turns from before
the kept events, under a feature of their own ("Earlier turns for a guest"). Guests' inputs and receipts stay `guest_send` and `guest_receipt`, unchanged.
Every earlier frame and the ALPN strings stay as they are (`net::tests::existing_wire_tags_unchanged`). A guest whose
engine has no `live-v1` joins as today and gets the joined view and, through its watch-full grant, the content frames,
since the hooks still run in a live session; a host whose engine has none answers a live join as an ordinary join,
and the guest's command says so. Debug builds take `HUDDLE_TEST_NO_FEATURE=live-v1`, as for `joined-v1`.

### What guests see

A watch-full grant keeps its meaning (R2): a guest sees the prompt's text, the command, the tool's input and output,
and Claude's replies, as "Watch in full" says, now in a page. Each text field of an event bound for a guest goes
through the same tidying as content (printable, team links replaced) with the same caps: prompt 4,000 characters,
command 2,000, input 4,000, output 4,000, and each of the agent's messages 4,000, as a reply is now; a cut field ends
with a marker the page shows as "shortened: alice sees it whole". One difference: a hidden character is shown as a
mark such as `[U+200B]` instead of being taken out, so a guest sees that it is there. The host's own page gets every
field whole (it never leaves the host's computer), with the same marks for hidden and direction characters in every
text that came from the agent, a tool or a teammate (`live::for_host`). Thinking is never sent. Absolute paths under the host's home
folder are shown with `~` in its place to guests.

### Earlier turns for a guest

Asked for by the owner: a guest who joins late sees the session from its start, not only from the join. Before this,
a join already got the events the host's machine keeps in memory for the live run (at most 2,000 events and 8 MiB,
oldest first), so a guest saw everything since the session went live unless it was long. What was missing: the turns
before the session went live (the person's own turns, from hooks, and earlier live runs of the same session) and turns
whose events were no longer kept. They come from the host's `history.db`, so only for the days it keeps
(`[history] keep_days`, 30 by default).

**What goes.** Per turn (`live::EarlierTurn`): who sent it and who suggested it, when it started and ended and how (for a
guest's turn stopped when the wheel came back, why, in the words the live session said it), the prompt, the agent's last reply, each tool's name and its command or input with whether it worked (at most 100, the rest
counted), and the changed files with lines added and removed (at most 200, the rest counted), with the turn's line
state. Not snapshots or diffs, not permission requests, not messages. A tool's input is the live stream's: for a tool
that writes or edits a file (Write, Edit) it holds the text written, cut at 4,000 characters, as it does live; the
start window and the page say so. A running turn whose start is no
longer in the kept events goes as its row says at that moment.

**One text path.** Each turn is cut by `live::earlier_for_guest`, which puts its texts through `live::for_guest`, the
function the live stream's events go through: the prompt as a `TurnStarted`, the reply as a `Text`, each tool as a
`Tool`. So hidden characters are marked, the caps are the stream's (prompt 4,000 characters, command and input 2,000
and 4,000, reply 4,000), team links are taken out and the host's home folder shows as `~`. A file name goes only if
`activity::valid_target("edit", path)` would let an activity row name it (the redaction rule); the others are counted
as hidden. The guest's machine runs `earlier_for_guest` again on what it got, so an older or odd host cannot send
longer texts. Tested by `live::tests::an_earlier_turn_goes_to_a_guest_as_the_live_stream_s_events_do`.

**Who gets them.** Checked at each ask, so at each page (`Daemon::earlier_page_for`): the session is live here and
not ended; the asking machine joined it, on this link; its person's watch-full grant (the one the join was checked
under) still gives them this session from that machine (`may_use_under`); and the link announced the feature. A
grant that ends or is revoked midway stops the pages that follow; a teammate who did not join, or asks for another
session, gets nothing; nothing is answered to a refused ask, and the refusal is logged. Tested by
`daemon::live::tests::earlier_turns_go_only_to_a_joined_guest_whose_grant_still_holds_on_its_link` and
`a_grant_that_ends_midway_stops_the_pages`.

**Which turns.** The host's kept turns of the session that started before the first turn the live stream's kept
events hold (all of them when those hold none yet), so no turn comes both ways. At most the newest 2,000
(`EARLIER_MAX_TURNS`, the same choice as the page's longest session); the guest's page says how many older ones were
not sent.

**The wire.** Feature `live-earlier-v1`, announced in presence, used on a link only when the other end announced it
and `live-v1` on that link; a machine without it neither asks nor answers, and an older engine never sees the frames
(it would drop the link on an unknown one). `live_earlier_ask { session, after, before }` (guest to host) asks for the
turns with host ids in the open range; `live_earlier { session, page }` (host to guest) answers with one page, newest
first: at most 50 turns (a choice) and never over the 64 KiB frame cap (turns are taken off the end until it fits; a
turn too large alone loses tool calls, then files, each measured once: measured in a debug build, a page made from 50
turns of 100 tool calls of 4,000 characters each takes 39 ms, against 973 ms when the whole turn was measured again
after each call taken off),
with whether more is left, how many turns were kept, how many are not sent, and a state: `shared`, `from-now`, `off`
(the host keeps no history) or `none` (it kept none). The guest asks again for the range below the oldest it got
until none is left. It holds what it got by host id, and on a new join asks only for the ranges it does not hold
(above the newest it holds, and below the oldest when that was not finished), so a guest that reconnects gets no turn
twice. An ask with no answer is asked again after 10 s (a choice). Tested by
`the_first_page_is_the_newest_and_each_page_fits_a_frame`, `a_guest_who_joins_again_gets_no_turn_twice` and
`older_machines_on_either_side_get_no_earlier_frame`; across two machines by `tests/e2e/live.py`, with
`HUDDLE_TEST_NO_FEATURE=live-earlier-v1`.

**The host decides knowingly.** Going live says, before the window and in it, that people who join see the session
from its start, with how many earlier turns this computer kept and what each holds; or that it keeps none, or no
history. `huddle live SESSION --from-now` and the page's "from now" choice share it only from now: the run answers
every ask with `from-now` and no turn. The default is from its start (the owner's decision). The choice is made when
the session goes live: `--from-now` on a session already live from its start is refused, not taken as a bind (tested
by `from_now_on_a_session_already_live_from_its_start_is_refused_not_ignored`).

**On the guest's machine.** Each turn that came is put through `earlier_for_guest` and cut to what one page may carry
of a turn (`live::EARLIER_TURN_BYTES`), as the host's machine does, so a host that sends more holds the guest to no
more than an honest one would; a host id that is not above 0 is not taken; and once it holds `EARLIER_MAX_TURNS` it asks
for no more, whatever the host says is left (tested by
`a_hostile_host_cannot_make_a_guest_hold_more_than_an_honest_one_sends` and
`a_guest_holding_all_that_is_sent_asks_no_more_whatever_the_host_says`). What came is held in memory for the join (so the page shows it even with history off)
and kept in `history.db` as the session's turns, role `guest`, under the guest's own `keep_days`: a turn already kept
with the same start and source is not kept again. The page reads them as turns of the session (`view_detail` adds the
held ones it did not keep), and says above the drawing when they are on the way, not sent, or not kept, and why. The
join view in a terminal prints them once all came, each as `[earlier]`.

### The web server

**Crate or hand-written.** `hyper` 1.12 (`server`, `http1`), `hyper-util` 0.1.21 and `http-body-util` 0.1.5 become
direct dependencies. All three are already in `Cargo.lock` through `iroh-relay`, with those features, so no new crate
is compiled and only Huddle's own entry in the lock file changes. The reason: a hand-written HTTP/1.1 parser would be
new code facing every program on the computer (chunked bodies, header limits, pipelining, slow clients), while
hyper's is already in the binary. The page uses no WebSocket: events come as one streamed `fetch` of
newline-separated JSON and actions go as `POST` with JSON, which hyper serves without an upgrade. For Codex,
`tokio-websockets` 0.13.3 (in the lock file, with `server`) gets its `client` feature; that feature's dependencies
(`base64`, `http`, `httparse`) are already in its lock entry, and `ClientBuilder::connect_on` takes any stream, here a
Unix socket. Both claims are read from the lock file and the crate sources; they are confirmed only when the first
step is built with `--locked`.

**Where it listens.** One server per daemon, started when the first page on this machine needs it and stopped when
the last page and live session end, on `127.0.0.1` and a port the system picks. Never `0.0.0.0` or `::`; the guest's
page is served by the guest's own daemon from what came over the link, so no web port is ever reached from another
machine (R1).

**Launch and token.** `huddle page` (or the `live` MCP tool's `open` action; changed in step 2, see "Built in step
2") asks the daemon for a launch, at most one waiting at a time (a choice). The daemon writes `~/.huddle/live/<id>.html` (mode 600, directory 700): a form with a 128-bit launch code,
posted to `http://127.0.0.1:PORT/claim` by a script in the file. The code is single use and good for 60 s (a choice);
the file is deleted when it is claimed. The answer is the page, with a 128-bit page token in its script and nowhere
else: not in the address (which stays `/claim`), not in a cookie (cookies on `127.0.0.1` are shared by every port),
not in storage. A reload re-posts a used code and is refused ("Run `huddle page` again to open a new one"); the page
asks before it is closed or reloaded. Each request after that carries the token in an `X-Huddle-Token` header. A token
is of one kind only: a page of this person (changed in step 2: the page shows the whole project, so the host's and the
guest's rights are decided per live session by the daemon, which refuses a guest's page every host action). Measured in Chromium (the browser
installed here): the form post from the file arrived with `Origin: null`, `Sec-Fetch-Site: cross-site` and no
`Referer`; the page read its stream and built 3 items; the address after it was `/claim`.

**Binding.** A host page acts (sends a prompt, sends a suggestion, allows a request or answers a question) only once it
is bound: the host typed the 4-character code it shows into the daemon's own confirmation window. At a start the one
window of step 5 does both. A page opened for a session that is already live is a view at once, with a button "Let
this page act" that opens the window "Let a page or terminal act for you in the live session of SESSION" and shows its
code (changed in step 2: the window is not opened by itself, so a reload does not use up one of the three windows). Actions that only lower what happens need no binding
and work from any host page of the session: stop, take back, deny, dismiss a suggestion, end; "Let drive" puts up the
pass window, which decides. A deny from a page that is not bound carries no reason of the host's (the model is told only
"The host denied this."), since a reason reaches the model as the host's words. A guest's page needs no binding:
everything it can do, a program running as the guest's user can already do through the daemon's socket (sign and send as
the guest), so a window would protect nothing there.

Weighed, as the owner asked: what the window protects is the one thing that separates the person from the agent on
the host's computer. Without it, a program running as the host's user, the agent's own shell among them, that claims
the launch file first, or asks for a page with `live_open`, would get a page that answers the agent's permission
requests: the agent would approve itself. The token, the launch file and the daemon's socket are all reachable by
such a program; the window is not, short of driving the screen ("Confirming in person", (1) to (6)). At a start the
window is needed anyway, for R6 and to show that a person, not an agent calling `live_open`, started it; binding adds
a code box to it. On a reopen it is the only protection, and a reopen is rare (a closed tab or a reload). The cost: a
reload loses the page's rights (the token is in memory only) and takes a new window, and windows count toward the
three in 10 minutes, so a fourth reload in 10 minutes leaves no acting page until the count allows; meanwhile
permission requests wait, a driver's prompts go in as before, and an unbound page can still stop, take back and end.
Kept for both.

A second claim of a used launch code means that two programs claimed one launch and one of them was not the host's
browser: the daemon refuses the second claim and closes the page of the first (its token stops working, and what it
was bound to or joined ends), so neither keeps a page (changed in step 2: closing it is simpler to test and leaves
nothing that either program could use; the person runs `huddle page` again). A
program that read and removed the launch file before the browser claimed it leaves no second claim; the host's browser
then shows that the file is missing, the window asks for a code the host does not have, and its text says to type only a
code shown on a page the host just opened.

**More than one tab.** Every claimed page of a session is a view. The newest bound host page acts; when another is
bound, the older one stays a view and its raising actions are refused with "another page acts now". Each token has at
most 2 event streams (a choice).

**Every request is checked**, and refused with an empty 403 or 404 otherwise:

- `Host` is exactly `127.0.0.1:PORT` (a DNS-rebinding name or `localhost` is refused);
- `/claim`: `Origin` is `null` or absent, a form body of at most 256 bytes, a live unused code;
- everything else: the token, an exact `Origin: http://127.0.0.1:PORT` on every `POST`, `Content-Type:
  application/json`, a body of at most 32 KiB, headers of at most 8 KiB, and only these routes (changed in step 2:
  one action route that takes `live::Action`, where the daemon decides by the session's role): `GET /events`,
  `/api/view`, `/api/diff`, `/api/confirm`, `/api/team`; `POST /api/act`, `/api/view-act`, `/api/start`, `/api/bind`,
  `/api/join`, `/api/grant`, `/api/team/start`, `/read`, `/join`, `/leave`, `/link`, `/words` (see "The page before
  a team, and across a restart"); and the stylesheet, script and fonts under `/a/KEY/` with the page's own key;
- `/resume`: as any `POST` (exact `Origin`, JSON, `Sec-Fetch-Site`), but with a reconnect code, or its id, in a body
  of at most 256 bytes in place of the token;
- a `Sec-Fetch-Site` other than `same-origin`, a header given twice, an absolute address, an `Upgrade` header (no
  WebSocket) or a body field the route does not know is refused;
- `OPTIONS` is always refused, so no cross-origin request with the token header can be made. Measured: a page on
  another origin that tried a `fetch` with that header sent only the preflight, which was refused, and the request
  never came; a plain `no-cors` post from it did arrive, without the token and with its own `Origin`, which the checks
  above refuse;
- at most 32 connections and 10 s to send the headers. When all 32 are open, a connection with no request on it (a
  stream counts until it ends) is closed to make room: first the oldest that never had a request answered with success
  (so never showed a launch code, a page key or a token) and is more than a second old, then the one a page left idle
  longest, then one just opened; when every one has a request on it, a new connection is dropped. Found in use: a
  browser keeps about ten open for each window, all proven, so a fourth window of Huddle got no room and stayed
  blank (tests/e2e/page_back.py, part `looks`, opens four). Every size and count in this list is a choice. Found in
  review: 40 idle connections from any local user, another OS user's too, kept a real claim from being answered,
  because new connections were dropped at the limit. This is an availability limit, not a secret: a program that keeps
  opening connections can still slow the page down, and `huddle take` and `huddle live end` from a terminal work
  whatever happens to the page.

**Every response** has `Content-Security-Policy: default-src 'none'; script-src 'nonce-N'; style-src 'self'; font-src
'self'; connect-src 'self'; img-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` with a fresh
nonce per page, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`,
`X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Resource-Policy: same-origin`. The stylesheet and the two fonts are the daemon's own files; the page
sets a person's colour from its script, never through a `style` attribute. Measured: an image from outside and an
inline script without the nonce were both blocked, and the script with the nonce ran; with `style-src 'self'`, a
`style` attribute and an inline `<style>` were blocked, a stylesheet from the server applied, and a colour the
script set through `element.style` applied (one run each). The page loads nothing from outside.

**Text is inserted as text.** The page builds every node with `createElement` and `textContent`; there is no
`innerHTML`, `insertAdjacentHTML` or `document.write` in it, and a unit test reads the embedded files to keep it so.
No link is made clickable. Measured: an item whose text was `<img src=x onerror=alert(1)> line N` showed as that text
and made no `img` element. The page draws a person's turn, the agent's text, a tool row, a quiet line, the request and
the driver strip in different elements, and only the daemon's own events make a quiet line, a request or the strip;
text from a guest, the model or a tool, whatever it says ("alice took driving back"), stays inside its own element.
In every field on every page the characters `util::hidden_char` reports are drawn as marks, so a direction override
in a model's or a tool's output cannot reorder what the page shows: the daemon marks them in what it sends to the
host's page and to guests, the page's element builder draws any direction or invisible character left in a text as a
mark as well, and text elements have `unicode-bidi: isolate`. Found in review: on the host's own page only the
permission request was marked, and a U+202E in a prompt heading reversed it on screen.

**What it does not protect against.** Programs running as the same user as the daemon: they can read `~/.huddle`, the
launch file before it is claimed, the daemon's socket and, on systems that allow it, the browser's memory; and any
program that can send input to the screen (X11's XTEST, Windows `SendInput` at the same integrity level, a macOS app
with the Accessibility permission) can press "Allow once" in the browser as it can type a code into the window; the
700 ms wait does not stop a program. Browser extensions that may read `127.0.0.1` pages. An administrator. A browser
that ignores these headers. Another user on a shared computer can open a connection to the port but has neither a
code nor a token.

**The agent answering its own permission request (R5).** What makes it hard:

- No request on the daemon's socket answers a live permission request, sends a host prompt or binds a page by itself;
  only a bound page (in step 1, a bound terminal view) can answer or prompt, and binding needs the code the page shows
  typed into the daemon's own window. A raising action from any other connection (a one-shot `huddle live allow`, the
  MCP tool, a view that is not bound) only opens a window that shows the whole request and its hash and says that it
  was asked from a command, which Claude Code may have run to allow its own request; the code goes to the caller.
  This is the same protection as binding, with the same gap: the caller, an agent's shell among them, gets the code
  and can ask the person to type it (changed while building step 1, which has no page: see "Built in step 1").
- Claude Code's tool commands get `/dev/null` as standard input and a file as output, not the socket pair (measured);
  a same-user process cannot open the socket pair through `/proc` (measured, Linux); the inbox socket is closed to
  other sessions by the setting above, whatever the user's own settings file says (measured).
- The page token lives only in the page's memory.
- A guest's text cannot attach a file with `@` (see "What a guest's text may hold").

What is left: the agent's shell can claim a launch file in its 60 s, which gives it a view that can watch, stop, take
back and end, never one that answers or prompts. It can ask the person in its reply to type a code into the window;
the window says to type only a code shown on a page the person just opened. A same-user program that can read the
browser's memory can take a bound token. A program that can send input to the screen can press Allow, as above. The
agent can kill or restart Claude Code, which the open-session check and the failure rows cover. For Codex, the
default workspace sandbox refused a connection to the app-server socket (measured once), but a session with full
access could connect and start turns or answer requests itself, since any client of the thread may answer (Phase 7);
that is why `dangerFullAccess` needs the host's explicit confirmation, and the window says so.

**Windows.** Nothing here was run on Windows. There is no socket pair: the engine would use the pipes the standard
library makes for a child process, whose exposure to other processes of the same user is unverified. The launch file's
mode is not used there; the folder's access list is the user profile's. The confirmation window there is open to
`SendInput` from any program of the same user ("Confirming in person", 5), so binding protects less there than on
Linux under Wayland. Claude Code's registry and `procStart` there, and Codex's control socket there, are
unverified, so a Codex session on Windows stays in forward mode.

### The page before a team, and across a restart

Phase 9, part 1. What the page needs under the screens for starting, joining and leaving a team; the screens
themselves wait for the owner. `src/daemon/web/lifecycle.rs`.

**Before a team.** The page opens and works with no team (measured in phase 9's map). `GET /api/view` now says
`"team": null` then, and `GET /api/team` says whether this computer is in a team (its name, how many people and
computers, whether anyone else is in it), who this computer is, and the name Huddle would take for this person (the
one `huddle init` takes when no name is given).

**Routes.** Each runs the daemon work the command runs, and nothing else:

- `POST /api/team/start {name, person?}`: `CreateTeam`, as `huddle init`.
- `POST /api/team/read {link}`: reads pasted text without joining and without asking anyone: four words, or a team
  link alone, in an invite line or in a web link. For a link it says only what the link holds that a person can use:
  the team's name, how many computers it names to ask, and whether the team runs its own relay. Never its secret or
  the team's id. And the team this computer is in now, if any.
- `POST /api/team/join {link, person?, leave?}`: `Join`, as `huddle join`. With `leave`, it first leaves the team
  this computer is in (the guided setup's "Leave it and join this team instead?"); if the join then fails, the daemon
  restarts as a computer in no team, and the reply says both.
- `POST /api/team/leave {force?}`: `Leave`.
- `POST /api/team/link {new?}`: the team link and the line to send (`huddle join <link>`, the same `invite_line` the
  command prints); with `new`, a new link first, so the old one stops.
- `POST /api/team/words {me?, hours?}`: four words for one person (`Invite`) at once, as the link: neither gives anyone
  rights over this computer. With `me`, four words that let another computer join as this person, and count as this
  person's computer in each project this computer is in: that adds rights, so the page gets them only through
  Huddle's window, whose text says exactly that, for how long, and that they work once. The words come back as the
  window's outcome (`/api/confirm`). `huddle invite --me` and the socket are unchanged (an open question for the owner).

A refused join says which refusal it is, from the same function the guided setup now uses (`invite::refusal`): `bad`
(no link or words, or a link cut short), `old` (the link was replaced, or its maker left), `used` (words used or out
of time, when the inviting machine says so), `taken` (the name), `theirs` (words made for another computer of a named
person: join as them), `other` (this computer is in another team with other people), `offline` (no computer on the
link answered), `unanswered` (no computer answered four words: used, out of time and offline cannot be told apart,
since the computer that made them stops answering once they are used), `name`, or `failed`. Pasted text is read by one
function too (`invite::read`), used by `huddle join`, the guided setup and the page, so the three never disagree on
what a link is. Measured end to end in `tests/e2e/lifecycle.py`: `bad`, `old`, `theirs`, `taken`, `other`. Not
measured: `used`, `offline`, `unanswered`, `name`.

**Across a restart: a single-use reconnect, not applying changes in place.** Starting or joining a team, leaving one,
a new relay and `huddle folder` restart the daemon, and an open page used to end with it. Applying these without
exiting would mean making who this computer is (`person`, `machine`, read at start and used in about 250 places), its
settings and everything started only in a team changeable while the daemon runs. A reconnect needs none of that, and
it also covers restarts a terminal asks for. The smallest experiment that shows it works was run first (a page in
Chromium served from `127.0.0.1:P`; the server handed it a code on its stream and exited, closing every connection
from its side; a second server bound the same port at once, which `SO_REUSEADDR` allows over the first one's closed
connections, and took the code once): the page came back in 761 ms, with its script's state intact, and a second code
was refused (one run, Linux). Built:

- Before it exits, the daemon gives each open page a 128-bit reconnect code, the code's id (its blake3 hash) and a
  128-bit answer: on the page's event stream (a `restart` line) and in the reply to the page that asked for the
  restart. A second restart asked for before the first is done (two pages, or a page and a terminal) keeps each
  page's code: the stream says it only once. It writes `live/hand-over.json`
  (mode 600, folder 700): the port, each code's blake3 hash (never the code, never a token), its answer and the
  page's static key. It waits 400 ms (a choice) for these to go out, stops taking connections, and exits. When no
  service manager starts the next daemon, it starts one itself: with no service installed, `daemon --after`, which
  waits up to 30 s (a choice) for the lock and exits if another daemon got it first; with Windows' logon entry,
  `daemon --service`, as before. A service manager restarts only a daemon it started: one started some other way, where
  the service is installed, asks for the service to be started (`setup::start_service`; it waits for the lock), and
  starts `daemon --after` when that is refused (`next_after` in `src/daemon/mod.rs`).
- The next daemon reads the file first thing and deletes it, read or not. A file older than 60 s (the launch code's
  time) brings nothing back. It serves the same port (it tries for 4 s while the one before lets go), so the page
  stays on its own origin and every check stays as it was. `POST /resume {id}` answers with the answer for that code
  and takes nothing; `POST /resume {code}` gives a new token once; a second use is refused and closes the page the
  first opened, as a launch code claimed twice does. The page sends its code only after `{id}` brought back the answer
  it was given, and takes the new token only if that reply carries the answer too. So a program that took the port in
  the gap (another user's, say) never learns the code: it cannot say the answer, and it cannot reach the next daemon
  while it holds the port. A review found that an earlier build sent the code first: such a program could let the
  port go once it had the code, and use it at the next daemon before the page did.
- page.js keeps the code in memory; when its stream ends it asks with the id every 500 ms for up to 60 s, and once
  the answer is right sends the code, then reads the view
  again with the new token.
- Each page holds its code from the start (later change, found on a busy computer): the claim's boot data and each
  `/resume` answer carry `back: {code, id, answer}`, the code it comes back with after the next restart or stop, and
  the hand-over writes that one. A page whose stream was down at the moment of a restart (being opened again, or the
  page still loading: under load the line was lost, and the page sat on 403s) finds Huddle answering, but not to its
  token, and comes back with the code it holds. A code opens nothing until a hand-over file holds its hash, as before.
  A request sent with the token from before, answered after the page came back, no longer counts as a loss.
- `huddle stop` hands over too (`stopped: true` in the file). Its pages hear no `restart` line: they say Huddle
  stopped, and look every 3 s. The next daemon, whenever it starts (`huddle page`, the service, any command) and up to
  7 days later (a choice), serves the old port at once and takes their codes for 60 s from then.
- The server takes the port it had last time (`live/port`) when that is free, so a page or a forwarded port finds the
  same address across runs; `[web] port` still wins. If another program holds the port, the page left open tells
  Huddle's answers from that program's (Huddle's Content-Security-Policy is on every answer, a 403 included) and says
  that another program now uses its address (said once, not redrawn), and keeps looking: when that program lets go
  before Huddle starts, the page says Huddle stopped again and comes back with it.
- `huddle stop` stops and hands nothing over (people and tests use it to stop Huddle). `huddle folder` now asks for a
  restart (`Restart`, new on the socket; a daemon from before it is stopped instead), so a page open while a folder
  changes comes back.

What a page could reconnect with is never something another program or site could guess or replay: 128 random bits,
known only to the page and the daemon that made it, good once and for 60 s, and only from the page's own origin. The
file holds a hash a program of this user could read, but not the code. What is left is what the launch file leaves: a
program of the same user that can read the browser's memory.

**Live sessions are not ended silently.** A restart ends each session that runs live here and each session here that
teammates joined (`restart_ends`). The page's start, join and leave are refused with the list unless the page says to
go ahead (`end_live`). From a terminal, `huddle leave`, `huddle relay` and `huddle folder` say what the restart ended;
`huddle init` and `huddle join` do not (they print a team's details, and a live session before a team is rare; the
daemon's log says it). Not changed: what the commands and the socket may do without a window.


### The page's actions

Phase 9, part 2. The requests under the screens the page will need for the team, projects, rights, the gate, the
approval record and this computer; the screens wait for the owner. `src/daemon/web/actions.rs` (team, projects,
rights, gate, approvals, record) and `src/daemon/web/computer.rs` (agents, settings, folders, relay, history, health,
a new live session). Every route keeps the checks every page route has (the token, the exact Host, Origin and
Sec-Fetch-Site, JSON only, 32 KiB at most), and every body refuses a field it does not know. One route takes more:
`POST /api/record/check` reads up to 8 MiB (a choice), since a copy of the record is long.

**What needs the window.** Anything that gives someone more, from the page, goes through Huddle's window, and
several additions asked for together share one window that names them all. Taking something away happens at once.
A window says what is true when it goes up; when it is confirmed, the project additions, the gate's clear and looser
rules, and connecting agents first work out again what they would do, and do nothing if it is not what the window said
(a computer that joined meanwhile, rules changed from a terminal, files changed): the person then asks again. The
routes call the same daemon functions the commands call; the socket and the commands are unchanged (what they may
do without a window is still an open question for the owner).

Team and people:

- `GET /api/people`: each person, who let them in (the person whose computer signed their first computer's entry),
  when, whether they are taken out, online, and whether their 12 words were compared (`verified`, `changed`: a
  computer of theirs came after the comparison, `unverified`); and each of their computers, with who let it in, when,
  online, the link and its round trip. No date for a comparison: the record of it keeps none.
- `GET /api/people/words?person=`: the 12 words. `POST /api/people/compare {person, digest}`: through the window, as
  `huddle verify`. `POST /api/people/forget {person}`: at once. `POST /api/people/remove {who}`: through
  the window, which names who and which computers go; if those changed while it was open, nobody goes.

Projects:

- `GET /api/projects`: projects, people, computers, repositories, admins, ended or not, and the repositories this
  computer's sessions ran in.
- `POST /api/projects/create {name, repos, people?, admins?}`: the project is made at once with its maker; the people
  and admins asked for go through one window.
- `POST /api/projects/change {project, add?, remove?, add_repos?, remove_repos?, add_admins?, remove_admins?,
  archive?}`: removals and ending happen at once; additions go through one window, which names each person added,
  their computers (a computer that joins a project is let in to it), each repository and each admin. The change is
  checked on a copy of the team before the window goes up, so a change the person may not make is refused at once.

Rights:

- `GET /api/rights?ended=1`. `POST /api/rights/give {to, right, session | project, minutes}`: through the window, as
  `huddle grant`, held to `grants.max_hours` by the same check. `rights: [..]` in place of `right` gives several over the
  same sessions through one window that names each: one ordinary grant per right, all or none. `POST /api/rights/take {grant?, to?, right?, all?}`:
  at once.

The gate:

- `GET /api/gate`: as `huddle gate show`, read after the settings are checked, so it says whether each agent's entry
  is in place.
- `POST /api/gate/set {project, rules, approvers?, wait_secs?}`: rules that ask no less than before (every rule kept,
  and no one answering who could not before) are set at once; any other change goes through a window that says what
  will then run without asking. Naming approvers where anyone with the right could answer is a change of who answers,
  so it goes through the window too. `POST /api/gate/clear {project}` and `POST /api/gate/off`: the window.
  `POST /api/gate/on`: at once. After each change the agents' settings are written by the same function the command
  uses (`setup::settle_gate`), and the reply says which files changed.

Approvals and the record:

- `GET /api/approvals`. `POST /api/approvals/refuse {request, note?}`: at once, with a note of up to 2000 bytes.
- `GET /api/record?redact=1`: the export, as `huddle approvals export`. `POST /api/record/check {copy, strict?}`: the
  same offline check as `huddle approvals verify` (`approval::verify_bundle`); in a team, the copy is held to this
  team's id and founder.

This computer:

- `GET /api/agents`: each agent found here, connected or not, finished or not (what `huddle doctor` checks, from the
  same function), the days in the last 14 with a session start, the last hook seen. `POST /api/agents {connect?,
  disconnect?}`: disconnecting is at once; connecting goes through a window that lists each file it changes (a dry run
  of `setup::apply`, the code `huddle setup` runs) and what connecting shows teammates, with the delivery setting.
  `POST /api/agents/take-off`: what `huddle setup --remove` does, at once (see "Opening Huddle without a terminal").
  `service: true` keeps Huddle running in the background, through the same window; `service: false` stops it starting
  at login, at once.
- `GET /api/settings`, `POST /api/settings {changes, end_live?}`: the settings in config.toml the design shows,
  checked one by one (`src/settings.rs`) and written with `toml_edit`, so comments, order and keys this version does
  not know stay. A change that shows teammates more (more delivery, `share_paths`, `share_unmanaged`, capture on,
  `activity.keep_days`, `activity.max_events` or `history.keep_days` up, `grants.max_hours` up, `lan` on) goes through
  the window, all of them in one; the rest are written at once. Most
  apply in place; `lan`, `port`, `debug_log` and `tray` are read at start, so Huddle restarts for them (and the page
  comes back), refused while a live session would end unless `end_live`. One request does not mix a change that
  restarts Huddle at once with one that needs the window: the restart would close the window first. Why the three that
  keep more: a teammate who may see a session asks this computer for its events as far back as `activity.keep_days`
  and `activity.max_events` leave them, one who joins later or was offline too; and a guest of a live session shared
  from its start gets the turns `history.keep_days` keeps. Raising one brings back nothing already deleted (events go
  within a minute, turns within an hour). `activity.overlap_minutes` shows teammates nothing: each computer works
  overlaps out for itself, from the events it may see.
- `GET /api/folders`, `POST /api/folders {folder, off, end_live?}`: kept off at once; on again through the window.
  Both restart Huddle, as `huddle folder` does. `POST /api/relay {url, end_live?}`: through the window, then a
  restart.
- `GET /api/history`, `POST /api/history/clear`: as `huddle history`.
- `GET /api/health?peer=`: the doctor's sections, from the same code as `huddle doctor` (`doctor::sections`), the
  report to copy (`doctor::report_text`), and what can be repaired: an agent's missing entries (through the
  connect window) and the gate's entries (at once, since they only ask more). `POST /api/health/repair {repairs}`.
- `POST /api/sessions/new {folder}`: a new Claude Code session in a folder, live from its start, through the window
  `huddle live start` uses (`live_start_new`; Claude Code gets `--session-id` with a new id instead of `--resume`).
  Measured only with the debug build's stand-in for Claude Code.

Measured in `tests/e2e/actions.py` (two computers, the debug window, a stand-in for Claude Code; about 30 s).

### Data for the drawings

Phase 9. What the screens draw that the routes above did not serve: each person's sessions over the days the
activity log keeps, with the stretches this person was in one of them with its owner (`GET /api/team/days`,
`src/daemon/web/days.rs`); the other session behind each changed file two sessions share (`overlaps` in the view);
sessions per folder (`ran` in `GET /api/folders`); whether Huddle's window can open here, the version, the system and
whether Huddle is in the applications (`GET /api/team`); per computer, whether and when words were compared
(`GET /api/people`); the approval record as rows (`GET /api/record/rows`); the fonts' licence. Shapes in
docs/page.md, "Data for the drawings".

What is true and what is not known. All of it is read from what this computer keeps: the activity log, history (join
and leave marks of live sessions this person was in), the comparison records, the approval record and the signed team
state. A teammate's session is held again to the projects as they stand when the page asks, so a project that ended
or a person taken out of one takes their work off the drawing at once, before the log is pruned. What was never kept
is `null`: who let a computer in, for a team state without its admission; a folder for a hook-only session from
before this version. Two things are recorded from now on, in a way older stores still open with: the folder of each
session of this computer's (`activity_sessions.cwd`, local only), and when a teammate's computer was last heard
from (`seen:<key>` in the store, written when its link closes and every 5 minutes, a choice), so a computer that has
been offline since before a restart is not shown with no time. A session counts as running only if it has said
something in the last hour (a choice); else it ends at its last event, which may be early, never late.

Measured in `tests/e2e/page_data.py` (two computers, about 45 s).

### Opening Huddle without a terminal

Phase 9, part 3. A person opens Huddle as they open any program, and the page does the rest.

**One command under every entry.** Each entry runs `huddle page --app` (`src/open.rs`): what `huddle page` does
(ask the daemon for a launch file, starting it when none runs, and hand the file to `open`, `cmd /C start` or
`xdg-open`), except that what goes wrong shows in a message of the system's own: osascript's alert on macOS, a
PowerShell message box on Windows, zenity or kdialog on Linux, the programs the confirmation window already uses, with
the same stripped environment. When Huddle does not start, the message says what it said, where its log is, and that
a report of what `huddle doctor` checks is in `~/huddle-doctor.txt` (written first, for at most 20 s, a choice); when
no browser takes the page, it gives the launch file to open by hand. The debug build has a stand-in for the message
(`HUDDLE_ALERT_BIN`), as it has for the window; the release build has no such path (CI checks).

**The entries** (`src/setup/app.rs`), all in the person's own folders, none needing administrator rights:

- macOS: `~/Applications/Huddle.app`, an `Info.plist` (`LSUIElement`, so no Dock icon stays) and a script as its
  program, which sets the PATH the login service gives the daemon and runs `huddle page --app`. Registered with
  Launch Services when written. Unsigned; not run on a Mac. The menu bar icon gains "Open Huddle" as its first item,
  and with no team it says "Open Huddle to start a team or join one" instead of naming a command.
- Windows: `Huddle.lnk` in the Start menu's Programs folder, written through `WScript.Shell` with its paths in the
  environment. `huddle.exe` is a console program, so the shortcut asks for its console window minimized; whether one
  still flashes was not seen. Not run on Windows.
- Linux: `huddle.desktop` in `$XDG_DATA_HOME/applications` (else `~/.local/share/applications`), its `Exec` quoted as
  the Desktop Entry Specification says, and a line `X-Huddle-Entry=true`. No tray.
- With `HUDDLE_HOME` set, the entry has a name of its own and carries the variable (`env HUDDLE_HOME=…` on Linux, an
  `export` in the macOS script). A shortcut cannot set a variable, so on Windows there is none, as with the Run key.
- Removal takes away only what Huddle wrote: a bundle with Huddle's identifier, a .desktop file with the marker, a
  shortcut to a `huddle.exe`.

**The program's fixed place.** The service, the agents' entries and the app entry point at one program. When that
program runs from a download folder (under Downloads or Desktop, the temporary folder, a mounted disk image, or where
macOS runs a quarantined app), setup first copies it to where the installers put it, `~/.local/bin/huddle` or
`%LOCALAPPDATA%\Programs\huddle\huddle.exe`, through a file beside it and a rename (on Windows the running copy is
renamed aside first), and points everything at the copy. `setup::exe()` then answers with that copy too, so later
checks agree. A program anywhere else (a cargo or Homebrew folder, a build folder) stays where it is: copying it would
leave an old copy behind at its next update. `~/.huddle/program-copy` keeps the copy's path, its
content's hash and when it was written, so removal takes away the copy setup made only while it is as setup wrote it,
and never one the installer or the person put there, before or since (install.sh updates the program in the same place).

**Who writes them.** `huddle setup` writes the entry with the login service (and `init`, `join` and the guided setup
with it); `huddle setup --app` writes only the entry, and is what install.sh and install.ps1 run before they open the
page. `huddle setup --remove` takes away the agents, the gate's entries, the service, the entry and setup's copy.

**The installers.** With a desktop (macOS, a `DISPLAY` or `WAYLAND_DISPLAY`, or Windows), install.sh and install.ps1
end by running `huddle setup --app` and `huddle page`, where the person starts or joins a team. Without one (a server
over SSH), or with `HUDDLE_NO_OPEN` set, they print the commands as before.

**The login service from the page** (what part 2 left). `POST /api/agents {service: true}` goes through the connect
window, with any agents asked for in the same request: the window says how Huddle will start at login on this system
(a launchd agent, a systemd user service and the request to keep running after logout, or the Run key), that Huddle is
put in the applications, and what a dry run of the same code (`setup::apply_in`) would copy and write. Where it cannot
be done (no user systemd, say), the request is refused with the reason before any window. Unlike the command, the page
never stops the daemon serving it: on macOS and Linux the service's daemon starts and waits for the lock, and takes
over, with the page's hand-over, when this one next stops or restarts; on Windows the Run key starts Huddle at the next
logon. `service: false` is at once: Huddle no longer starts at login. When the service manager started the daemon
that asks, the job or unit is unregistered without being stopped (`setup::Running::Keep`), so it runs on until logout;
a unit test holds that no command that stops it is run then. `POST /api/agents/take-off` is `huddle setup --remove`: the
agents and the gate's entries before the reply, then the entry, setup's copy and the service, and the daemon stops.
The reply says the page closes.

Measured in `tests/e2e/open.py` (Linux, no display: a stand-in opener and message; 18 checks, 3 to 7 s in the
runs here). Not run: macOS, Windows, a Linux desktop, and a working systemd user session. The macOS code was
type-checked and linted (`cargo clippy --target aarch64-apple-darwin`, with the C parts of dependencies stubbed, since
there is no macOS SDK here); the Windows code was built and linted with the x86_64-pc-windows-gnu target.

### The page

The owner's page specification decides what the page shows, its words, layout, colours and behaviour. This part says
what stands behind each thing in it, which states the daemon tells apart, where its safety rules are enforced, what
it lacked, and which of its rules this design changed.

**What stands behind each part.**

| The page shows or does | Behind it |
| --- | --- |
| Header: session name, project, agent, whose computer; "People" (with "2 waiting" for the host) | `Info` (label, repository, agent, host's name), `Waiting` |
| "End live session" (host), "Leave" (guest) | `POST /api/end`, `/api/leave` |
| A person's turn: square in their colour, name, time, text; "suggested, alice sent it" | `TurnStarted` (`by`, `suggested_by`, `at`, the text); colours from `Info` |
| The agent's text; tool rows (Read, Search, Edit, Run or the tool's name, target, short result) | `Text`; `Tool` and `ToolDone` |
| Quiet lines: driver changes, joining, leaving, stops, refusals, the mode set back, a self-started turn stopped | the joined-session state changes carried in `Info`, `TurnEnded`, `Notice` |
| "Claude is working, 0:42" and "Stop Claude" | `TurnStarted.at`, `TurnEnded`; `POST /api/stop` (host page; guest page, which sends `live_stop`) |
| "The command is still running on alice's computer." (Codex) | `Notice { still-running }` |
| The permission request: what is asked, whose turn, the whole input with marks, folder and computer, "1 of 3" | `Ask` (`kind`, `tool`, `by`, `shown`), `Info.folder`, the pending count |
| "Allow once", "Deny" with an optional reason, a question's choices | `POST /api/answer` with the request id and `hash` |
| "priya must approve this first", the reason, the time after which it counts as no | `Gate` (`approvers`, `rule`, `deadline`), `GateSettled` |
| "Answer here or in your Codex terminal"; the request goes when answered there | `Answered { by: terminal }` |
| The driver strip, "Take back" | `Info.driver`, `Info.version`; `POST /api/take` |
| The text box and its button: "Send to Claude", "Suggest to alice", "Take back and send" | `POST /api/prompt` (with `take` for the last), `/api/input` on a guest's page; each with `seen` |
| A refusal beside the box | the action's answer, or a `refused` receipt with its reason |
| People: Driving, Can suggest, Owns this session, Not connected; "Let drive" and its waiting line | `Info.people`; `POST /api/pass`, `Passing`, `PassDone`; "Not connected" from the guest's own link state |
| Suggestions (host) with "Send to Claude" and "Dismiss" | `Waiting`; `POST /api/send`, `/api/dismiss` |
| The guest's own suggestions: waiting, sent, dismissed | `guest_receipt`: `queued`, `released`, `ignored` (and `refused` or `dropped` with the reason) |
| Ended (host): the command to reopen, with a copy button | `Ended { why, reopen }` |
| Ended (guest): can read until the page closes | the guest's daemon keeps the events until its page closes |
| "The connection to alice's computer is gone.", "Driving went back to alice.", "Join again" | the guest's daemon's link state; `POST /api/join` |
| Daemon or agent gone | the stream ending without `Ended`; `Ended` with an exit code |
| Start page: "alice is live in SESSION", what you may do and until when, "Join alice" | `live_state` from that host; the guest's own grants; `POST /api/join` |
| Start page: your sessions and their state, "Go live", "Check again" | `GET /api/sessions` (ready, open elsewhere with the pid and folder, Codex, not possible with the reason); `POST /api/start` |
| Start page: who can join | the host's own grants |

**States the daemon tells apart.** For a host page: bound and acting, bound but another page acts, or not bound (with
its code); who drives, at which state version; idle, or a turn running and whose (`host`, a guest, `terminal`,
`self`); permission requests pending (how many, which kind) or a gate request pending; a pass window up; another
holder of the session open; a self-started turn stopped and waiting for the host's prompt; ended (with the reason and
the reopen command). For a guest page: navigator or driver, and the receipts of its inputs; the link up or gone;
ended. The page cannot tell a daemon that stopped from a broken loopback connection; both look like a stream that
ended without `Ended`, and the page says the same for both.

**Where its safety rules are enforced.**

- The hash of the shown request: the daemon makes `shown` and `hash` and refuses an answer with another `hash` or for a
  request no longer waiting. The page echoes the hash it got with the request it drew; it computes nothing.
- The short wait before buttons work: the page ignores presses for 700 ms after a request appears or changes, and the
  daemon refuses an answer less than 700 ms after it put that request on the page's stream, so a page with a broken
  timer still cannot answer at once. The same 700 ms after a driver change is the page's; the daemon's guard there is
  `seen`.
- No answer by a key: the page has no keyboard shortcut for Allow or Deny, never moves focus to them, and Enter in the
  text box makes a new line. The daemon cannot tell a click from a key; this rule is the page's alone.
- "Scroll to the end to allow": the page's alone; the daemon cannot know what was scrolled.
- Hidden characters: the daemon marks them in `shown` with the same rule that refuses them in a guest's text
  (`util::hidden_char`), so the page draws marks and never decides what is hidden.

**What the specification lacked, now part of the design.**

- The binding state, on the start page after "Go live" and on a reopened page: the 4-character code, large; one
  sentence, "Type this code into the window huddle opened on your computer." (the specification's words for a pass);
  and what works until then: at a start, "Nothing has started yet."; on a reopened page, "Until then this page can
  watch, stop Claude, take back and end. Sending and allowing need the code."
- Before a guest sends: a guest's text that starts with `/` or `!`, or holds an `@` that starts a word, is refused on
  the page with one sentence ("Text starting with / or ! is for alice to type." or "A word starting with @ would
  attach a file from alice's computer. Write it without the @."), and the text stays.
- A view page: "This page only watches" and one line, "Another page of yours, or a terminal, acts for you now." or "A
  new page watches until you let it act.", beside "Let this page act" (a press on a notification brings what it was
  about up on the page that acts, where one is open, rather than opening one more that watches).
- A host page with another holder open: the strip says "Claude Code has this session open in another terminal (pid
  N). Type /exit there; until then nothing is sent." and the button does nothing.
- A self-started turn that was stopped, and a mode that was set back: one quiet line each.
- A question (`AskUserQuestion`): its choices as buttons for the host, with the same wait and hash; a plan
  (`ExitPlanMode`): the plan as the request's text.
- A request too large to show whole: "This request is too large to show here. Deny it, or end the live session and
  answer it in Claude Code." with Allow off.
- A Codex host's page has no text box: the host writes in their Codex terminal (D2), and the page says so where the
  text box would be; "Take back", "Stop Codex", "Let drive", the suggestions and the requests are there.
- A Codex session whose gate hook is not trusted: no "Let drive", and the people column says why.

**Rules of the specification changed, and why.**

- "Guest: the same text without buttons": a guest's copy of a long request may be shortened, with a marker, because a
  watch-full grant shows content under its caps (R2; "What guests see"). The host's copy is never shortened.
- "Stop Claude ... for a guest only during the guest's own turn": also during a turn Claude started by itself while
  that guest drives, which take-back stops too.
- "Second tab: ... choose and document": every tab is a view; the newest bound host page acts; lowering actions work
  from any host page.
- "Ended, host: ... for a desktop app the words for that app if known": not known (whether the Claude desktop app can
  reopen such a session was not checked), so only the command is shown.
- "Use the agent's real name": "Send to Claude" becomes "Send to Codex" for Codex; and for a Codex host there is no
  text box, as above.
- Fonts: the page's policy needs `font-src 'self'` for them. Built: 57,648 bytes for the three (see "Built in step 2").

### Commands and MCP tools

Step 1 built the terminal form of these and one MCP tool (see "Built in step 1"); the list below is the design with
the page.

Commands:

- `huddle page` (changed in step 2 from `huddle live`, which step 1 made the terminal view): opens this person's page,
  the project with every session of the day; the live sessions are opened from it.
- `huddle live SESSION`: starts a live session of SESSION, as above, and opens its page; for a session that is
  already live, opens a new page for it (a view until bound).
- `huddle join-session HOST/SESSION --web`: join as now and open the guest's page; the join then lasts while a page of
  it is open (30 s after the last closes), not while the command runs.
- `huddle live end [SESSION]` and `huddle live status` (live sessions here, live joins, a `live_running` process left
  from before a restart).
- `huddle pass`, `take`, `turn`, `ignore` work on a live session as on any hosted one (a pass there is direct).

One MCP tool, for desktop-app users with no terminal: `live_open {}` (built as the `open` action of the `live` tool),
which opens the same page as `huddle page` and answers with the launch file's path, never a code or a token. Starting and joining happen on the page; starting and
binding need the window. `src/skill.md` tells the agent to call it only when its user asked in their own words, and
never to type or repeat a binding code. Whether the Claude desktop app runs its sessions through the same registry
and hooks was not checked.

### How it relates to the joined-session commands

- `huddle host`: a live start hosts the session; `huddle host` is not needed and, on a live session, says it is
  already hosted.
- `huddle join-session`: unchanged; `--web` adds the page. Joining still needs a live watch-full grant.
- `huddle turn CODE` and `huddle ignore CODE`: still work; the page's "Send to Claude" and "Dismiss" are the same
  actions.
- `huddle pass` and `huddle take`: same windows and epochs; in a live session a pass is direct and take also stops a
  guest's running turn.
- `huddle resume`: has nothing to do in a live session (no halt).

### What stays in forward mode

The Antigravity App and CLI, opencode, Gemini CLI, Copilot, Cursor and every agent not named; a Claude Code session the
host keeps in their own terminal; a Codex session whose terminal runs without the app-server daemon (`--no-daemon`);
a Codex session on Windows; and any session on a machine whose engine predates `live-v1`. Forward mode and the direct
routes of "Joined sessions" stay available for Claude Code and Codex too.

### Limits, stated plainly

- Live mode for Claude Code runs a second program in the host's place: the host's prompts are typed in the page, not
  in Claude Code's own terminal interface, and terminal-only features of Claude Code (its own screens, keyboard
  shortcuts, the status line, a `!` shell line) are not in the page.
- Slash commands other than `/compact` and `/clear` were not tried in stream-json mode.
- Which mode follows an allowed plan in a session that started in a mode other than `default` was not measured; the
  daemon sets a looser mode back either way.
- What happens to a turn Huddle started when Huddle's Codex connection closes, whether `!` and `@` mean anything in
  Codex `turn/start` text, and Codex's control socket on macOS and Windows: unverified (the program's strings name the
  socket file and a `/tmp/codex-daemon-` directory and nothing about Windows pipes that could be read).
- A self-started Claude Code turn can begin as the daemon writes a queued turn, and the two would merge. For Codex, a
  turn the host types in the terminal in the same instant as Huddle's `turn/start` is counted as the host's, and
  Huddle's own turn is then shown as failed whether or not Codex runs it later (not seen; what Codex does with a
  `turn/start` while a turn runs was not checked).
- Codex: whether `thread/settings/updated` comes when the host changes `/permissions` in the terminal, and whether
  approval requests of a turn Huddle started also reach the terminal (seen once each way: a request of bob's turn showed
  on the page and in the terminal), rest on one run or on the protocol schema.
- Up to 2 s of a guest's turn can run after their grant ends.
- A command the host allowed to run in the background in their own turn is not stopped by a stop, a take-back or the
  end; Huddle says so on the page, and cannot end it.
- Claude Code's gate check before a pass (a hook heard from the live process) trusts the pid the hook reports, which
  comes from `CLAUDE_PID` in the hook's environment, so a program of the same user could send a hook call that claims
  to come from the live process. This is left as it is: a program that can do that can also remove Huddle's gate hook
  from the host's settings, which no check of the pid would catch. It is part of "What it does not protect against".
- After the host's machine goes quiet, a guest's page or view shows it as gone 20 s (a choice) after the last frame it
  heard, looking every second; until then what the guest types is still offered.
- Every limit above marked "a choice" is policy, not measurement.

**Subscriptions.** Live mode starts the unmodified `claude` program, signed in as the host signed it in, on the host's
computer, for the host's own session; Huddle never reads, stores or passes a credential. Anthropic's documentation
(Claude Code "Legal and compliance", read 2026-12-21) says OAuth sign-in "is intended exclusively for purchasers of
Claude Free, Pro, Max, Ultra, Team, and Enterprise subscription plans and is designed to support ordinary use of Claude
Code and other native Anthropic applications", that it does not "prevent an end user from signing in to the unmodified
Claude Code binary with their own Claude subscription", that third-party developers may not "route requests through
Free, Pro, Max, or Ultra plan credentials on behalf of their users", and that "advertised usage limits for Pro, Max,
and Ultra plans assume ordinary, individual usage of Claude Code and the Agent SDK". The Agent SDK overview says
"Unless previously approved, Anthropic does not allow third party developers to offer claude.ai login or rate limits
for their products". Huddle does not use the Agent SDK, but a guest's prompt does run on the host's plan, and whether
that counts as ordinary, individual use is for Anthropic to say, not this document: unverified. The start window
tells the host that guests' turns use the host's plan. OpenAI's Codex terms could not be read from this container
(the documentation host was blocked): unverified.

### Built in step 1

What step 1 built, and where it differs from the text above (each difference is also said where it applies):

- **A terminal view in place of the page.** `huddle live SESSION` (refused in an agent's shell, as `huddle host` is,
  by the variables agents set) asks for the start window and, once it is confirmed, is the session's bound view: it
  prints the stream, one line per event (`--json`: one object per event), and takes typed lines. A line is the host's
  prompt; `:allow ID`, `:answer ID CHOICE` (a question), `:deny ID [REASON]`, `:stop`, `:take [TEXT]` (take back, and
  send TEXT if given), `:pass NAME`, `:send CODE` and `:dismiss CODE` (a waiting suggestion), `:end`, and `:quit`
  (the view closes, the session stays live). Request ids are shown by their first 8 letters and digits, which the
  commands take too. `huddle live SESSION` on a session that is already live asks for a window "Let a terminal act for
  you" that binds it; the newest bound view acts. `huddle live` alone shows the live session here, or the live session
  this machine joined. One-shot commands: `huddle live status`, `end`, `stop`, `allow ID [--choice C]`, `deny ID`,
  `send TEXT`. A one-shot `allow` or `send` (a host's prompt) is a raising action from a connection that is not bound,
  so it opens a window (see R5 above); a deny from it carries no reason.
- **The guest's view** is `huddle join-session` as before: when the host's machine sends `live_state`, it also prints
  the live stream, and `:stop` stops the guest's own running turn (`live_stop`). A guest's plain line is a suggestion
  and `:p` a driver's prompt, as in a joined session. When the join ends, the view prints what the stream still holds
  (the end, say) before it closes.
- **One MCP tool**, `live`, with an `action` (`start`, `join`, `events`, `send`, `pass`, `take`, `stop`, `allow`,
  `deny`, `end`, `status`), in place of `live_open` alone: step 1 has no page to open, and one tool keeps the agent's
  context small. `start` binds no view (the window says so, and the person then runs `huddle live SESSION` to act);
  `allow`, `send` (a host's prompt), `start` and `pass` each answer with the code of a window the agent is told to
  hand to its user as their decision. Its description says to use it only when the user asks in their own words and
  never to answer a request of the agent's own session (`src/skill.md` is unchanged in step 1; the tool's description
  carries the rule). In step 2, `live_open` becomes an `open` action of this tool.
- **`live_state`** goes only to joined guests whose machine announced `live-v1` on that link; the broadcast to every
  machine with a watch-full grant, for the start page, comes with step 2. A new guest gets the state and the kept
  events at once when they join.
- **The engine.** `Engine` has the one variant `Claude` (and, in unit tests only, a stand-in that records what it was
  asked). The engine does not make `live::Event`s itself: it reports what Claude Code said as `live_claude::Out`
  (`Init`, `Status`, `Text`, `ToolUse`, `ToolDone`, `Ask`, `Cancel`, `Result`, `Exited`), and `daemon::live` turns
  those into events, so the queue, the permissions, self-started turns and the failure handling stay in one place
  for both engines. `turn`, `answer`, `interrupt` and `set_mode` hand a line to a writer task and return at once;
  `close` waits as "Ending" says.
- **Caps on the host's own view** (choices): an agent message or a tool's output is cut at 256 KiB, with the cut mark;
  a permission request is never cut (above 1 MiB it is refused, as designed). The guest's caps are those of "What
  guests see".
- **The gate's events**: `Gate` and `GateSettled` go to the views when the approval gate asks about a call of a live
  session (`request` is the tool call's id there).
- **`huddle turn CODE`** on a live session queues the suggestion as `:send CODE` does; the guest's receipt says
  released when it is queued.
- **Debug-only seams**, absent from release builds (CI checks the release binary for their names):
  `huddle fake-claude-stream` (the stand-in for `claude -p` in stream-json mode, shaped by the messages measured
  here: no `init` before the first user message, one `init` per turn, `can_use_tool` with `control_response`,
  interrupt with `control_cancel_request` for a waiting request, `set_permission_mode` answered and followed by a
  `status`, a self-started turn after a `task_notification`, "Stream closed" when its input closes during a request,
  a registry entry with `procStart` and `entrypoint: "sdk-cli"`, random UUIDs as request ids),
  `HUDDLE_TEST_STALE_EPOCH` (a guest's prompts signed for the epoch before), and `HUDDLE_TEST_LIVE_GRACE_MS` and
  `HUDDLE_TEST_LIVE_END_MS` (the 30-second and 15-minute view limits).
- **Lock order**, a rule of the code: a run's lock is never taken while `joined` is held; `joined` may be taken while
  a run's lock is held (the view's state reads it).

Tests: unit tests in `src/live.rs` (the guest's text rules, the modes, hidden characters, the request's hash and
whole input, a guest's caps with no home path, which actions raise, the wire names), `src/daemon/live_claude.rs` (the
measured message forms, an allow that sends the input back and nothing more, the arguments), `src/claude.rs` (the
transcript's mode and model, the registry check with `procStart`) and `src/daemon/live.rs` (the queue writing one turn
at a time after each `result`; a request that waits, is refused too soon or with another hash, opens only a window
from a connection that is not bound, and is allowed with the input sent back and no `updatedPermissions`; a deny's
reason only from the acting view; a guest with no way to answer; take-back stopping a guest's turn and dropping their
prompts; a self-started turn after a guest drove; the mode set back; an older guest getting no live frame; the agent
exiting). `tests/e2e/live.py` runs two daemons and the stand-in through the cases its docstring lists (99 checks; 160
s in its last run here, most of it a drive grant that must run out, about 65 s, and daemon restarts).

**Run against the real Claude Code** (2026-12-22, Claude Code 2.1.354 as `claude --version` reports it, at
`/opt/node22/bin/claude`, the smallest model, a temporary home and configuration folder with a copy of the sign-in file
that was deleted afterwards, two Huddle daemons as alice and bob; a script kept outside the repository, run once; three
child Claude Code processes): `claude -p` made a session in a fresh folder (one turn). alice went live with `huddle live
SESSION` after the start window: Huddle started Claude Code resuming it, in mode `default` and with the transcript's
model, and the daemon found the process's own registry entry before it had written any message (this run is what step
9's correction rests on, beside the measured log). bob joined and got the stream; alice passed to him; his prompt went
in by itself in the `<huddle-drive>` frame; Claude Code asked to run `touch allowed-...`, the request showed in both
views, alice allowed it with `:allow`, and the file was made. alice then took back and sent her own prompt with `:take
TEXT`; Claude Code asked to run `touch denied-...`, she denied it with a reason, the file was never made, and Claude
Code's tool result and reply carried "alice denied this: not this one". `:end` ended it, printed `cd FOLDER && claude
--resume ID` with the same session id, and the process's registry entry was gone. `claude --resume ID` in a tmux server
of the script's own then showed both turns, bob's in its frame and alice's with the denial. The `init`'s `session_id`
and `cwd` matched what Huddle asked for (the live session would have ended otherwise). The two turns took 3.1 s and 2.8
s from being written to their `result`, including the 1 s the script waited before answering each request.

### Built in step 2

What step 2 built, and where it differs from the text above (each difference is also said where it applies). The
page follows the owner's specification, copied with build notes into [docs/page.md](docs/page.md).

- **The server** is `src/daemon/web.rs`, on hyper 1 (`server`, `http1`), hyper-util and http-body-util, which were
  already in `Cargo.lock`. It starts with the first launch and stops when no page and no launch is left. Limits, all
  choices: bodies 32 KiB (a claim 256 bytes), headers 8 KiB and 64 of them, 32 connections, 10 s to send the
  headers, a launch good for 60 s, 16 pages, 2 event streams a page, and a page whose streams all closed is dropped
  30 s later (60 s if it never opened one), which ends what it joined or was let do, as a terminal's closing does.
- **One page per person, not one per session.** The specification's page shows the whole project, so a token is the
  page of a person and the daemon decides per live session what it may do: `live_act` refuses a guest every host
  action, as it did a guest's terminal. The routes are one action route (`POST /api/act` with a `live::Action`), the
  history step's read and actions (`GET /api/view`, `POST /api/view-act`), the lines of one file in one turn (`GET
  /api/diff`, only for a session this person is in, a turn of it and a file the turn lists, read from the turn's
  snapshots: at most 2,000 lines of a change and 5,000 of a whole file, choices), a window's state (`GET
  /api/confirm`), going live (`POST /api/start`), binding (`POST /api/bind`), joining (`POST /api/join`) and giving a
  right for an hour (`POST /api/grant`), and the event stream (`GET /events`: newline-separated JSON of each live
  session's new events, a note when the project view changed, and a ping every 10 s).
- **Commands.** `huddle page [--print]` (step 1 had made `huddle live` the terminal view, so the page has its own
  command), `huddle page --font-licence`, and `huddle join-session HOST/SESSION --web`, which opens the page with the
  join; the join lasts while that page is open. The `live` MCP tool has an `open` action that answers with the launch
  file's path. With `HUDDLE_NO_BROWSER` set, both print the path instead of starting a browser.
- **Binding** is per live session and asked for by a button, not by itself (see "Binding" above). Going live from the
  page binds that page with the start window, as designed.
- **Refusing a held message** from the page opens a window with the message in it, as passing one on and answering
  an agent's question already did (the specification: these need the person, not only a program that can reach the
  page). Each is a window of its own, not a standing right of a bound page: the history step's actions are not tied to
  a live session, and a window per action is what the daemon already had.
- **A second claim** of a launch closes the first page too (see above).
- **A live session that ended** no longer counts as live in the project view (`SessionView.live`), for the host or for
  a guest whose page still shows its end; before, a guest's ended join counted as live until its page closed.
- **Not built.** The `live_state` broadcast to every machine with a grant, so a guest's page cannot tell which of a
  teammate's sessions are live: it offers "Join" on every running session of a teammate who gave watch-full in the
  project, and a join of a session that is not live shows nothing on the page. The Codex states (built in step 3). The talk
  box's "Let it finish first" and "Also show it to" (no daemon action has them).
- **Sizes.** The page's files add 178,938 bytes to the program (page 869, stylesheet 27,628, script 92,793, fonts
  57,648) and the font licence 4,642; the release build grew from 27,708,032 bytes (the history step's commit, dbb8add) to
  28,274,368 bytes (Linux x86-64, this container), the server's crates included.
- **Fonts.** Host Grotesk and Spline Sans Mono, as the reference has them, and the reference's corrected hyphen, taken
  out of its inline data into `src/web/hyphen.woff2`. All three are under the SIL Open Font License 1.1 (read from
  their name tables: copyright, licence and licence address). The OFL lets a modified font be shipped under it but not
  under a Reserved Font Name; none of the three name tables declares one (whether the projects' own `OFL.txt` files
  declare one was not checked: unverified), and the modified hyphen font is named "HuddleHyphen", not Host Grotesk, so
  it does not use the original's name either way. The licence and the notices are in `src/web/OFL.txt` and `NOTICE`,
  and `huddle page --font-licence` prints them from the program, since a release archive holds only the program.

Tests: unit tests in `src/daemon/web/tests.rs` (every request check: Host, token, Origin, `Sec-Fetch-Site`, type,
method, preflight, absolute address, upgrade, duplicate headers, the claim's form, the files under a key; the policy;
boot data that cannot end its script; the launch file; and the embedded files read for `innerHTML`, `eval`, a style
attribute, storage, cookies and any address) and in `src/daemon/history.rs` (a unified diff read into numbered lines).
`tests/e2e/web.py` runs two daemons, the stand-in for Claude Code and Chromium through Playwright (driven by
`tests/e2e/web_browser.js`); its docstring lists what it checks (113 checks; 117 s in its last run here, alone).

Measured with it (Chromium 1440 by 900, deviceScaleFactor 2, the debug build, one run): the longest frame of the move
from the project to a session, from a session to a turn and back to the project was 16.8 ms each, over 98 to 101 frames in the 1.6 s measured (the frame
interval at 60 Hz is 16.7 ms); with nothing happening for 3 s after the page settled, nothing on the page changed (a
mutation observer counted none) at the project and at a session. The layout checks of the reference's own check script
(nothing sideways, nothing cut at the right edge, no button label wider than its button, no stray "undefined", no two
labels or end notes of the drawing overlapping) passed at 1440, 1280, 1100, 720 and 400 wide, light and dark, as host
and as guest, on a session with a permission request and on a day of twelve sessions.

### Built in step 3

What step 3 built, and where it differs from the text above. Code: `src/daemon/live_codex.rs` (the tracker that turns
the app-server's messages into the engine's `Out`, the facts read at attach, and the connection), `Engine::Codex` in
`src/daemon/live_claude.rs`, and the Codex paths of `src/daemon/live.rs`.

- **Attach.** The daemon takes the thread id from the session key (`codex:THREAD`, the hooks' `session_id`) and the
  Codex home the hooks named (else its own `CODEX_HOME`, else `~/.codex`). It connects (WebSocket over the Unix socket,
  `tokio-websockets` with its `client` feature), sends `initialize` and `initialized`, `thread/loaded/list`, `hooks/list`
  with the thread id, and `thread/resume` with the thread id alone, in that order; before the window on a connection it
  then closes (the window shows what it read), and again after the window on the connection it keeps. A setting that
  got looser between the two refuses the start. A turn running when Huddle attaches (`thread.status` `active`) is the
  terminal's, with its prompt from the resumed history.
- **The socket's path.** Connected through the link's real path, and on Linux, when even that is longer than a socket
  address holds (107 bytes), through its opened folder (`/proc/self/fd/N/NAME`). Found in the real run: the control
  socket's own path under a deep home folder was too long ("path must be shorter than SUN_LEN"), and the start failed
  until this was added.
- **Forward mode, and why.** When the start cannot attach, the host is told why and that forward mode still works
  (`huddle host SESSION`): no socket ("this Codex runs without its app-server daemon"), nothing answering on it, the
  thread not loaded there, another owner (`already has an active writer`), an answer whose shape differs from what was
  measured (a missing `userAgent`, a `thread/loaded/list` or `hooks/list` of another form, an unknown method), or any
  other refusal. Huddle does not host the session in forward mode by itself: the host chooses. On Windows the engine
  never attaches (the socket there is unverified), so a Codex session there stays in forward mode as designed. The
  page's "Go live" for a Codex session checks only that the socket is there; the rest is read when it is pressed.
- **The mode check (R6)** reads `approvalPolicy`, `sandbox.type` and `approvalsReviewer`. Refused: `never`, and granular
  settings that do not ask for sandbox escapes and rules (a choice: they would let a guest's commands run without the
  host). Named in the window: a sandbox of `dangerFullAccess` (or one not known), and a reviewer other than `user`.
  `views` show the mode as "POLICY, SANDBOX".
- **Settings that change during the session.** Codex sends `thread/settings/updated` (in its protocol schema; not seen
  in a real run). If the policy, sandbox or reviewer it names lets more run without asking than what the host confirmed,
  nothing more is released into the session (guests' prompts and sent suggestions wait) and the pages say why, until the
  settings are back. Huddle never changes Codex's settings itself: the design's "set back" is for Claude Code only.
- **Turns.** A released turn is `turn/start` with the thread id and one text input and nothing else; the e2e script
  checks that every `turn/start` holds exactly those two keys. Which turns are Huddle's is known from `turn/start`'s
  answer (its turn id), which came before the turn's `turn/started` in every recorded turn; if a `turn/started` came
  first, the messages after it are held until the answer comes. Any other turn is the host's, typed in their terminal
  (`source: "terminal"`, counted as the host's own prompt); whether Codex starts turns by itself was not checked, and such
  a turn would show the same way. The host's own prompt from the page or a terminal view is refused for Codex ("type your
  own prompts in your Codex terminal").
- **Requests.** `item/commandExecution/requestApproval` (shown as the tool `Bash`, the whole command) and
  `item/fileChange/requestApproval` (shown as `apply_patch`, each file's path, kind and diff, taken from the file-change
  item, since the request itself holds no change) are answered from the host's page with `accept` or `decline` only.
  Huddle never answers, and the page shows with no Allow or Deny ("Answer it in your Codex terminal"): a command
  request that asks for more than the one command (`additionalPermissions`, a `networkApprovalContext`, a kind other than
  `command`), a file change that asks for a folder for the rest of the session (`grantRoot`) or whose change Huddle did
  not see, and `item/permissions/requestApproval`, `item/tool/requestUserInput`, `mcpServer/elicitation/request` and the
  older `applyPatchApproval` and `execCommandApproval` (choices: each would allow more than one call, or answer for the
  host in a way the page does not show). Requests that are not about the work (a client's own tools, tokens) are not
  shown and never answered. A decline carries no reason: Codex's answer has no field for one, so the host's reason does
  not reach the model (changed from the design's deny with a reason). The app-server numbers its requests per
  connection; Huddle names each with a key of its own.
- **Answered in the terminal.** When `serverRequest/resolved` comes for a request Huddle did not answer, the pages get
  `Answered { outcome: "answered", by: "terminal" }`; Huddle cannot tell whether the terminal allowed or declined it (the
  item that follows says whether the command ran). If the host answers on the page and in the terminal at once, the
  app-server takes the first answer (Phase 7), and the page may show the other: a race left as it is.
- **Interrupt.** `turn/interrupt`, then `thread/backgroundTerminals/list`, then `terminate` for each listed process whose
  item is a command of the turn being stopped, then the list again after 500 ms (a choice); one still there is reported
  (`Notice { still-running }`). Changed from the design's "each process it lists": a background terminal of an earlier
  turn (a server the host started, say) is left alone. A turn the terminal interrupted (Esc) is reported as
  `interrupted`, and its commands still listed are reported as still running, not stopped: the host chose that in their
  terminal. Each turn is stopped once; a stop asked for before the turn's id is known is sent when it is.
- **The gate (R3).** `hooks/list` gives Huddle's gate entry (a `preToolUse` hook whose command runs `gate-hook codex`) and
  its `trustStatus`: `trusted` or `managed` runs; `untrusted`, `modified`, turned off, or no entry does not. While a gate
  policy covers the project and the entry would not run, a pass is refused (asked again before each pass), and before
  each guest prompt the daemon asks again: if it would not run, the prompt is refused and the driver right goes back to
  the host (`driver_change` reason `gate-untrusted`). Added beyond the design: a Codex session hosted in the joined way
  (not live) is checked the same way before `huddle pass --direct` (a connection of its own that resumes nothing); if
  Huddle cannot see the trust (no socket), the direct pass is refused and forward mode offered. That route is checked at
  the pass only, not before each prompt (unlike the live one).
- **The end.** The daemon interrupts a turn Huddle put in (not one typed in the terminal), waits up to 5 s (a choice)
  for its stop, and closes the connection; the pages say the terminal keeps the session, and there is no reopen command.
  The app-server closing the connection, or `thread/closed` for the thread, ends the live session ("Codex's app-server
  closed the connection").
- **Bounds** (choices): a message from the app-server at most 64 MiB (a resumed history comes in one), 15 s for a call's
  answer, 5 s to connect.
- **The page.** A request only the terminal answers shows without buttons; a command still running after a stop shows
  on the host's page until the next turn starts; looser settings show as "Nothing is sent now"; a turn from the terminal
  is marked "in the terminal"; and when a gate entry does not run, the person's row says "Cannot drive" with the reason in
  place of "Let drive". Two bugs of step 2 were found here and fixed: the drawing of a session read column widths from
  before the session's turns had loaded, which with a stretch of driving and more turns than before made a path of
  NaN that never ended, and the browser tab crashed (any session whose history loaded after its first draw could hit
  it); and a view that named no session (`huddle live`) stopped at the end without reading it.

Tests: unit tests in `src/daemon/live_codex/tests.rs` feed the tracker the message shapes recorded from Codex 0.179.0
(`thread/resume`, `hooks/list`, the turn and item notifications, approval requests and `serverRequest/resolved`): the
facts and the refusals, which turn is Huddle's, a terminal turn with its prompt, tool rows, accept and decline and
nothing else, an answer from the terminal, requests left to the terminal, a file change shown from its item, a stop
naming only its turn's commands, Esc, the thread's end, and a socket path too long for an address. `src/daemon/live.rs`
has four Codex cases on the stand-in engine (a terminal turn is the host's and a page prompt is refused; looser settings
hold the queue; the end lets a terminal turn run and offers no reopen; a closed connection ends the session).
`tests/e2e/live.py codex` runs two daemons and `tests/e2e/fake_codex_appserver.py`, a stand-in for the app-server
daemon that also plays the host's terminal, and Chromium for the page; its docstring lists the 72 checks (49 s in its
last run here, alone).

**Run against the real Codex** (2026-12-22, Codex 0.179.0 at `/opt/node22/bin/codex`, the smallest model with low
effort, a temporary home and `CODEX_HOME` with a copy of the sign-in file at mode 600 that was deleted afterwards, the
terminal in a tmux server of the script's own, two Huddle daemons as alice and bob with the window stand-in; a script
kept outside the repository). Codex was set to `on-request` with a rule file making `touch` and `sleep` ask
(`prefix_rule(..., decision = "prompt")` in `$CODEX_HOME/rules/default.rules`): this version refuses `approval_policy =
"untrusted"` in `config.toml` ("no longer supported; remove this setting"), which the Phase 7 runs had set through the
protocol instead. alice trusted Huddle's hooks in Codex's start screen ("2. Trust all and continue"), typed a first
prompt in the terminal, and went live from her page (the window's code shown there, confirmed in the stand-in). bob
joined; alice let him drive; his `:p` prompt showed in alice's terminal inside its `<huddle-drive>` frame and was
answered there. His next prompt made Codex ask to run `touch page-ok.txt`: the request showed on alice's page and in her
terminal, she pressed Allow once on the page, and the file was made. His next made Codex ask to run `sleep 30 && touch
late.txt`: allowed on the page, it ran, and `huddle take` interrupted the turn; the `sleep` process was gone 1.12 s
after the command (measured from the script) and `late.txt` was not there 32 s later. He drove again; Codex asked to
run `touch term-no.txt`; alice chose "No, and tell Codex what to do differently" in her terminal (the prompt offered
only that and "Yes, proceed"): her page heard it answered in the terminal, the file was not made, and the turn ended
`interrupted` (that choice is Codex's `cancel`). alice ended the session from her page, which said her Codex terminal
keeps the session, and a prompt typed in the terminal afterwards was answered there. 38 checks passed. Seen in this
run and the attempts before it: Codex's managed app-server daemon outlives the terminal, and `codex app-server daemon
stop` left a `pid-update-loop` process of it running, which the script then stopped by its pid; Codex's sandbox left
empty `.git`, `.codex`, `.aws` and `.agents` folders in `/tmp`, removed afterwards. In an earlier attempt, a decline in the
terminal right before a prompt to run a command made the model refuse the command ("the previous shell action was
aborted by the user"); the final run asked for the take-back first.

### Run as two people

On 2026-12-22 the built feature was used as two people would, on one Linux computer (this container): two Huddle
daemons in two temporary homes (alice, the senior and host; bob, the junior and guest), a team, a project, verification
and a watch-full grant made with the commands docs/get-started.md and docs/manual.md give, the debug build's window stand-in answering each window
with the code its terminal or page showed, two Chromium pages through Playwright, and the real Claude Code 2.1.354 on
its smallest model, then a shorter round with the real Codex 0.179.0. The scripts are kept outside the repository.

**Claude Code** (53 checks; 52 passed in the run, the last one is below). alice's interactive Claude Code in a terminal
had one turn. Her page then said "Open in a terminal. Type /exit there to go live." and `huddle live SESSION` refused
with Claude Code's pid and folder (R4). She typed `/exit`; the page did not change by itself, and "Check again" turned
it into "Go live"; the window's code showed on the page and, once typed, Claude Code ran under Huddle in `default` mode
with the transcript's model (R6), 0.5 s after the window. bob pressed "Join" on his own page; his text went to alice as
a suggestion, which she put aside ("Not now"); "Let drive" and its window made him the driver. Four turns of his ran,
one of which asked to run a command: alice's page had "Allow once", bob's showed the request without buttons and "Only
alice can answer" (R3); she allowed it and the file was made. A fifth turn ran `sleep 45 && touch ...` after alice
allowed it; her "Take back" during it ended the `sleep` within 0.18 s (polled, an upper bound), the file never
appeared, bob's button went back to "Suggest", and his next text waited on alice's page as a suggestion and never
reached Claude Code (R2). A second `claude --resume` of the same session, opened while it was live, put "This session is
also open somewhere else ... until then nothing is sent" on alice's page within the 2-second check, and the warning went
when that process exited (R4). "End session" showed `cd FOLDER && claude --resume ID` with the same id, and bob's page
said it ended. The transcript had no fork, and its chain from the last row back to the root held alice's first turn and
all five of bob's. The check that failed looked for alice's first turn on the reopened Claude Code's screen: the screen
showed only the last turns (the pane held 50 lines, no scroll-back). Asked in that reopened session for the first
codeword, Claude Code answered it, so the turn was in the conversation. Every interactive Claude Code here showed
`manual mode on` for `default`. Neither page logged a script error or asked anything of another host.

**Timings** (both pages and both daemons on this one computer, so no network is in them; one run). From bob's press
of send (a `pointerup` listener on his page) to the timestamp of his turn's user row in Claude Code's transcript: n =
4, minimum 57 ms, median 65 ms, maximum 91 ms. From the timestamp of the first assistant row with text after that
turn's user row to the reply showing on bob's page (a `MutationObserver`): n = 4, minimum 61 ms, median 85 ms, maximum
88 ms. Both rest on the transcript's timestamps being taken when Claude Code read the message and finished the text
(not checked). With Codex, from the same press to the timestamp of the user message in Codex's session file: n = 2, 109
and 265 ms; from the agent message there to bob's page: n = 2, 81 and 83 ms (Codex's rows may be written after the
event; not checked).

**Codex** (22 checks, all passed). alice's Codex terminal trusted Huddle's hooks at its start screen and answered a
typed prompt. Her page offered "Go live" on that session; after the window it said "Write in your Codex terminal".
bob pressed "Join" on his page; alice let him drive; his two prompts ran in her terminal inside their frame and the
replies reached his page; a `touch` that Codex asked about waited with "Allow once" on alice's page and none on bob's,
and was made when she allowed it; "Take back" put bob back to suggesting; "End session" said her terminal keeps the
session, and a prompt typed there afterwards was answered.

**Found and changed.**

- The window limit refused the fourth window of a first session: verify, the grant, going live and "Let drive" came
  within minutes, and "Let drive" got "Three confirmation windows were opened here in the last 10 minutes". A window
  the person confirmed with its code no longer counts toward the three, as a cancelled one already did: the limit is
  against a program putting windows up, and a confirmed window is the person acting (`confirm.rs`,
  `a_confirmed_window_does_not_count_toward_the_limit`; a wrong code still counts).
- bob's page had no "Join" on alice's session and showed it as "Ended": the project view counted a session as ended if
  it had any `end` event, and alice's `/exit` had sent one before the process Huddle started for her sent its `start`.
  A session is now ended only when its last `end` comes after its last `start`, by the origin's `seq`
  (`history::tests::a_session_started_again_after_its_end_is_not_ended`). The same held for any session resumed after
  it ended.
- The stray daemon of step 1, whose cause was not known: Huddle's hooks and its MCP server start the daemon when it is
  not running (`Link::new`), so `huddle stop` while a Claude Code or Codex process of that home still runs is followed
  by a new daemon, started by that process (in the first attempt here, by the live Claude Code as it ended). The restarted daemon logged "The live session of web-claude ended when Huddle stopped.
  Reopen it with: ..." (R7). This is how `huddle stop` is meant to work; the scripts now stop twice and stop what is
  left by pid.

**Child sessions.** Claude Code: 7 in all. In the first attempt (stopped at the window limit) 2: alice's interactive
session and the live process. In the run above 4: alice's interactive session, the live process, the second
`claude --resume` opened while live (no turn), and the reopened one. Then 1 more `claude --resume` for the codeword
question (one turn). Codex: 1 terminal session with 5 model turns (alice's first, bob's two, the `touch` turn, and alice's after the end);
its app-server daemon, which outlives the terminal, was stopped by pid afterwards. `huddle init` and `huddle doctor` also ran each agent's `--version` and Claude Code's `mcp` command, which
call no model.

**Not checked here.** Two computers and a real network; macOS and Windows; the desktop apps (see
docs/two-person-test.md); a guest's page telling a live session from one that is not (the broadcast of "Built in step
2" is still not built); models other than the smallest.

### Build plan

1. **Claude Code engine and commands.** (Built; what differs from this item is in "Built in step 1". The guest's
   terminal view is the ordinary `join-session` view, so `join-session --web` comes with step 2. A self-started turn
   after a guest drove and take-back during a guest's turn are covered by unit tests; the e2e script takes back during
   a running turn, not during one being written.) `src/live.rs`, `src/daemon/live.rs`, `src/daemon/live_claude.rs`, the
   registry check in `src/claude.rs`, `Route::Live` in `src/daemon/drive.rs`, the text rules, self-started turns, the
   mode check after each `init`, the requests, the three frames with `live-v1`, `huddle live SESSION|end|status`,
   `join-session --web` (without the page yet: the guest's terminal view prints the events), and a debug-only
   stand-in, `huddle fake-claude-stream`, that speaks stream-json (init, text, `can_use_tool`, interrupt, cancel,
   `set_permission_mode`, result, a self-started turn, an interrupt that comes before the turn's `init`) without a
   model. Tests: unit tests for the queue, the text rules, the permission rules and the frames; `tests/e2e/live.py`
   for start, refusal when open, turns, a pending request a guest cannot answer, interrupt, take-back racing a turn
   being written, a self-started turn after take-back, end, and each failure row.
   **The history step** (built, before the page): what the page reads of this person's own sessions, and its
   actions. See "History and the project view".
2. **The web page.** (Built; what differs from this item is in "Built in step 2".) `src/daemon/web.rs`, the page files and fonts, the launch file and binding window, the start
   page, the page actions and `live_open`. Tests: unit tests for every request check; a Playwright script (with
   `--trace off`, using the installed browser) for launch, binding, a second tab, streaming, the host-only buttons,
   the 700 ms refusal, a stale hash, the narrow layout, the cross-origin and reload refusals, and the no-`innerHTML`
   rule, at the sizes and in the cases the page specification lists.
3. **The Codex engine.** (Built; what differs from this item is in "Built in step 3".) `src/daemon/live_codex.rs` on
   the control socket: attach, the mode and trust checks, turns, interrupt with terminate, approvals answered from the
   page or the terminal, end. Tests: a stand-in app-server on a Unix socket for the e2e script, and one run against a
   real Codex terminal session, as measured here.

### Measured

Scripts and logs are in the session's scratch folder, not the repository; each was run once unless a count is given.

- Claude Code registry: an interactive process wrote `sessions/<pid>.json` (with `sessionId`, `cwd`, `procStart`
  equal to field 22 of `/proc/<pid>/stat`, `kind`, `entrypoint`, `messagingSocketPath` under `/tmp/cc-socks/`, `status`)
  and a `<pid>.<hash>.key` before any prompt; a second `claude --resume` of the same session registered too, with the
  same `sessionId`; `/exit` removed the entry, key and socket; SIGKILL left all three and no later process removed
  them during the run; a stream-json process registered within 4 s with `entrypoint: "sdk-cli"` and removed its entry
  on exit; after `/clear` the entry's `sessionId` changed.
- Claude Code stream-json: the mode, model, hooks, permission request, question, plan, `/compact`, `/clear`, merging,
  child standard input, socket pair and inbox facts cited above; `result.total_cost_usd` was reported on a
  subscription sign-in. Interrupt: 2 runs during a command and 1 with a request pending, as above.
- Controller killed: with an allowed command running, Claude Code finished it and exited 22.52 s later; with the next
  call needing an answer, it failed the call twice ("Stream closed") and exited 12.0 s later; SIGTERM to Claude Code
  ended it within 0.5 s with exit 143.
- Review checks, one stream-json process in the default mode, every permission request denied unless the check needed
  one allowed: a message `!echo BANG > bang.txt` went to the model, which asked for `Bash` (denied; no file); a
  project command named on its own line inside the `<huddle-drive>` frame was run by the model through `Skill`, with
  no request (`permission_decision` source `config`); `@` and an absolute path outside the folder attached the file
  as a string message, inside the frame, and as a content-block array (each answered with the file's line, no
  request, no `PreToolUse` hook); a user message and an `interrupt` in one write: the turn ran and answered, the
  interrupt's response was `still_queued: []`; `set_permission_mode` answered with the mode, for `acceptEdits`,
  `default` and `plan`; a background command ended 3.5 s after its turn's `result` and Claude Code started a turn by
  itself (`init`, a `Read` request, `result`; its prompt hook got `<task-notification>`); after `ExitPlanMode` was
  allowed in `plan`, a `Write` asked for permission and the next `init` said `default`; with the user's settings file
  saying `crossSessionInbound: "accept"` and the flag `refuse`, a post to the inbox socket started nothing in 40 s.
  10 turns on the smallest model (counted by their `result` messages), one of them started by Claude Code itself.
- Codex, against a terminal session started in tmux with its own `CODEX_HOME`: the hook facts, socket, loaded list,
  `thread/resume`, `hooks/list`, attribution, interrupt (3 runs `turn/interrupt` only, 1 run with an outside kill of
  the process group, 1 run with `terminate`; one more run in which the model ran no command) and the sandboxed
  connection refusal cited above. In those runs no approval request came (the workspace sandbox allowed what the model
  ran); where approval requests go is Phase 7's measurement.
- Chromium: the launch, stream, CSP, cross-origin and text facts cited above, one run with a Python stand-in server;
  the `style-src 'self'` facts, one run with pages served from the test script.
- A side effect seen: Codex's sandbox left empty `.git`, `.codex`, `.aws` and `.agents` folders in `/tmp` and in the
  work folder (all made in the same second of one run). The empty `/tmp/.git` made Huddle's unit test
  `activity::tests::repo_relative_paths` fail until it was removed, since the test's folder under `/tmp` then looked
  like part of a repository.
- Step 3, Codex 0.179.0: 7 Codex terminal processes in all, started in the run's tmux server, each with its own
  temporary home; 4 of them made a thread and called the model (1, 1, 6 and 6 turns: 14 turns), the others stopped
  before any prompt (a configuration Codex refused, a tmux start that ended at once, the hook trust screen read wrongly
  by the script; whether that last one sent its prompt to the model is unverified). No Claude Code process ran in step 3.
- Child sessions: for the first draft, 10 Claude Code processes (8 of which called the model), 1 Codex terminal
  session (9 turns, 8 of them started on its socket), and 2 Codex app-server processes on standard input and output
  used only to mark hooks trusted (no model call); for the review checks, 1 Claude Code process and no Codex session.

## Invitations

A single-use invitation brings one person into one live Claude Code session, to watch it or to write to Claude in
it, without comparing words first. The person who runs the session makes it in Huddle's window; the first computer
that opens it comes into the team and the project as a member, with ordinary signed grants over that one session.
Code: `src/daemon/invited.rs` (both computers), `src/daemon/web/invited.rs` (the page's routes, docs/page-api.md),
`src/invite.rs` (the line), `net::INVITED_ALPN` (the question and answer). Proved by `tests/e2e/invited.py`.

### What it is and is not

- **It replaces comparing words for watching and writing only.** The machine that opens it is recorded as "came in
  by your invitation" (`KeyCheck::Invited`), its own state, never "words compared". It counts for that endpoint and
  the member entry it had when it opened the invitation. When the person adds another computer, or their entry
  changes (taken out and in again), it no longer counts, and the person reads as keys not compared. Approving,
  answering for the host and every other right still need compared words: the page's Rights says "Compare words with
  them first" for an invited person as for one never compared.
- **The rights are ordinary grants**, signed by the maker: watch-full over the one session, and drive over it when
  the window said "write". They are pinned to the opener's endpoint and member entry (`grant::may_use` rules 9 and
  10), so a second computer of the same person holds nothing, and they are taken back when the session ends.
  With "write", the opener writes together with the host ("Writing together", in Live sessions) as soon as they are
  in the session, under that drive grant: no second window and no press of the host's, since the window that made
  the invitation said so (`invited_write_on_join`). "Only watch" takes it back at once and is remembered while the
  session is hosted, so joining again does not give it back; the host's Let write does. An older Huddle or a Codex
  session keeps the wheel, which the grant lets the host hand over without a window.
- **Making is only in Huddle's window** (`begin_confirm`), which names everything it gives: the session, the
  project, write or watch, who sees what, how long. A computer without a screen keeps its own way (its passkey):
  making an invitation there is refused in words, and people come in as before.

### The line

`hd2-` and base64url of: the team's id (16 bytes), the secret (16 bytes, 128 bits from the system's randomness), the
maker's endpoint (32 bytes), the maker's relay if any, and up to `MAX_HINT_IPS` addresses where it was reached. A whole
pasted message is read as well as the line alone (`Line::find`); `hd1-` links and four words keep working as before,
and `huddle join` with an `hd2-` line says to open it on the page. The secret is hidden in every log as invite codes
are (`debuglog::hide_text`); team links and lines are cut out of anything written to the team (`team::without_tickets`).

The maker keeps only the secret's hash (blake3, its own context) in its own store (`invitations`), never in the team
state, so no other member can open it or see that it exists. The line itself is kept in memory only, for the page to
show again; after Huddle starts again it cannot be shown, and the page says to take it back and make another.

### Answers

- **The first opener wins, atomically; a retry is safe.** Opening is one at a time on the maker's computer (a lock
  around the whole open). The invitation is marked opened, with the opener's endpoint, before anything is given; a
  second machine meanwhile is told it was used. The same machine may open it again (its answer was lost, the page
  reloaded) and gets the same answer: nothing new is given. If it is taken back while the rights are being given, they
  are revoked at once and the opener is told it was taken back.
- **A team member other than the maker with a stolen line** can open it, like anyone: the first opener has it. They
  get what it gives (watch-full, and drive when "write", over that session), nothing more, and the maker's list says
  who opened it and from which computer, so it can be taken back at once. They cannot open it on their own computer:
  only the computer that made it holds the hash and answers (a line naming another computer is unknown there). They
  never see it in the team state.
- **What the team state shows members**: the opener's member entry, signed by the maker as for any join; the
  project's change adding them; the grants. Not the invitation, its id, its hash, or that one was used.
- **The maker's computer restarted, offline or asleep when the line is opened**: reading and opening ask the maker's
  computer directly. If it does not answer within 15 seconds, the page says it did not answer, nothing is used, and the
  same line works once it is awake. A restart of the maker's Huddle ends its live sessions, so their invitations end.
- **The session ending, or another one starting, in between**: when it is opened, everything the window agreed to is
  checked again: the session still live and the same one, not taken back, not late, the project still holding the
  repository, the maker still its admin, the same team. Anything changed is refused with what changed. The session's
  end ends every invitation into it and takes back the rights they gave. A new session is not the old one.
- **A name already taken** is refused before anything is used; the person types another.
- **An opener already in this team** just comes in: their name and entry stay, they are added to the project and
  given the rights. The read says the name they will have.
- **An opener in another team** (with anyone else in it) is refused in words before the maker is even asked: a
  computer is in one team at a time, so leave it first or use another computer. Nothing is used. A team of one that
  nobody joined is replaced, as joining by a link does.
- **A folder with no git remote** is refused before the window: a session is shared through the project that lists
  its repository, and a checkout without a remote is known to sessions only by its folder's name, which every
  checkout of that name shares, so a project listing it would show others' sessions too. The page says what is
  missing. For a repository without an `origin` it takes the address (https, http or ssh, on another computer, with no
  password or token in it), and adds it once Huddle's window for the invitation, which names it, is confirmed
  (`git::remote_address`, `git::add_origin`): only that repository's settings change, and nothing is fetched or pushed.
  For a folder that is no repository it says to pick another.
- **Grant length**: the rights last until the session ends, and at most the person's setting for how long a right
  lasts (`grants.max_hours`, 8 hours by default, at most 168), counted from when the invitation is opened. The window
  says both. In a session that runs longer the maker can let the person go on, in the window, with what the invitation
  gave and nothing more (`invited_plan`; docs/together.md, "When the time runs out"). Those grants are added to the
  invitation's, so its end or taking it back ends them too.
- **Older Huddles**: an older Huddle cannot make or open a line; pasted into one, it is not read as an invitation. A
  newer opener asking an older maker gets no answer on the new protocol and is told the maker's computer did not
  answer. Older teammates see an ordinary member entry and ordinary grants.
- **An agent on either computer** cannot make, widen or open one: making is only in the window, which an agent
  cannot answer; there is no command or MCP tool for invitations; a page that a program an agent started opened only
  shows, and cannot read a line (`GET /api/invited/text` is refused to it), make, take back, read or open one. Huddle
  never puts the line in a file or in what it gives an agent.
- **A folder that Claude Code recorded but that is no longer there** is left out of the start's list; typed anyway,
  it is refused in words.
- **Before a team**: the start founds one in the same window, without restarting Huddle, when the name typed is
  Huddle's own on this computer; another name is refused in words (choose a name on the Team page). On the invited
  computer, Huddle starts again once as a member, as after any join.

### Limits, stated plainly

- At most 16 invitations wait on one computer at once; one that is done is listed for 7 days.
- The maker must be an admin of the project that lists the repository; with none, the start makes one.
- The start's window is one window for every step; each step is safe to repeat, and if one fails the page is told
  which, and what stays of the steps before it.

## History and the project view

What the page needs from the daemon before any page exists (the history step): a store of this person's own sessions
on their own computer, one read for the project view, and the actions the page takes that the daemon had no request
for. No web server and no page are built here. Code: `src/history.rs` (the store and the view's types),
`src/snapshot.rs` (lines per turn), `src/daemon/history.rs` (what feeds the store, the view and its actions),
`Store::mail_kept` in `src/store.rs` (messages), `Daemon::answer_from_page` in `src/daemon/ask.rs`.

### What was there and what was missing

Gone through item by item against the page's list and the code before anything was built:

| The page needs | Was there | Missing, built here |
|---|---|---|
| projects, people, what each may do | `Projects`, `Team`, `Grants`, as separate requests | one read with plain words per right (`View::projects`) |
| today's sessions, a strand each | the activity log: metadata of every session this machine may see, kept 14 days | its turns (who, when, prompt, the agent's last reply, tools with worked or failed, requests with who answered) for sessions this person is in |
| lines changed per turn | nothing | snapshots of the work tree before and after each turn |
| who drove when | the approval record's `DriverChange` rows, on the host only | marks per session on both sides (`marks`) |
| earlier sessions | the activity log | a brief per session (`View::earlier`) |
| messages with their stage | the sender's receipts (stage, no text, 7 days); the receiver's mailbox (text, no stage) | a copy of each message's text with its stage, both ways (`mail_kept`) |
| what waits for this person | held mail (`Held`), approval requests (`Approvals`), live requests (the live view); an agent's question only as a pop-up | one list (`View::waiting`), and a way to answer a question outside the pop-up |
| write to a session as the person | `Send` from the person's `terminal` mailbox | nothing new: `ViewAction::Write` uses it |
| pass on or refuse held mail | `Settle`, with no window | `ViewAction::Held`: passing on opens a window |
| answer an agent's question | the pop-up only | `ViewAction::Answer`, through a window; the first answer counts |
| take back a right | `GrantRevoke` | nothing new: `ViewAction::Revoke` uses it |
| stop showing a session as editing files | `editing` with `let_go`, from the agent | `ViewAction::LetGo`, no window: it only informs |

Found on the way: the text of a received message was never deleted. Only its files went a day after it was read, and
only unread mail went with a forgotten session, so a read message's text stayed in `network.db` with no limit. It now
leaves the mailbox a day after the message was given to its agent (the row stays, with an empty text, so a retried
delivery is still known: `Store::message` is how a retry is found). The copy kept for the page follows
`history.keep_days` instead.

### What is kept, where, and for how long

Only on this person's own computer, only for sessions they run here (`own`), host live here (`host`) or joined live
from here (`guest`): `<state home>/history/history.db`, a SQLite file of its own (0600, in a 0700 folder, deleted rows
overwritten), and the snapshot stores under `<state home>/history/snap/` (0700). Messages are in `network.db`'s
`mail_kept` table. Nothing of it is read by the network layer, and the only way out of the daemon is the local socket,
which any program running as this user can already use, with one exception the owner asked for later: a live session
hosted here sends its earlier turns to the guests who join it ("Earlier turns for a guest"). Nothing else kept here
is sent to another computer.

- `[history] keep_days`, 30 by default (a choice); at most 366 is counted (a choice); 0 keeps nothing: every prune
  then deletes all of it, so turning it to 0 deletes what an earlier setting kept. Settings that can't be read
  keep nothing new and delete nothing: a typo is not a request to delete.
- Pruned when the daemon starts and every hour (a choice): turns that started more than `keep_days` ago, with their
  tools, requests and files; marks; sessions with no turn left; messages sent more than `keep_days` ago; snapshots no
  kept turn names. Caps (choices): a prompt or reply is cut at 65,536 characters, a tool's command or input and a
  request at 4,000; at most 1,000 tool calls, 200 requests and 2,000 files per turn (the rest are counted), and
  200,000 turns in all (the oldest go first). A snapshot store over 1 GiB is deleted whole at the next prune.
- `huddle history clear` deletes all of it now: the database is emptied, its log written back and vacuumed, the
  snapshot stores deleted, and the kept messages deleted.
- `huddle history` says what is kept and its size; `huddle history view [--session ID] [--since AGE]` prints the
  project view as the page will read it.

Per turn: the session; where it came from (`own` hooks, or a live session's `host`, `guest`, `self` turn); who sent it
(the person, or the guest who drove) and who suggested it; when it started and ended, and how (`done`, `interrupted`,
`failed`, `stopped` for one that never said it ended and was followed by another, `ended` with the session); the prompt;
the agent's last reply; each tool call with its command or input and whether it worked; each permission request with
its outcome and who answered it; the files it changed with lines added and removed (`None` for a binary file), and a
count of changed files whose names the activity log's rules hide.

### Where turns come from, and what cannot be had

- **A Claude Code session run here** (its own hooks): each hook's activity event (`prompt`, `tool`, `stop`, `end`)
  starts, adds to or ends a turn. The text comes the way watch-full content comes: the daemon hands the hook a content
  ticket, the hook reads the payload's text and hands it back (`HookContent`). Before this step a ticket was given only
  when a grantee was watching; now also when history keeps the session's turns. The prompt is `prompt`, a tool's
  command or input as `activity::content` reads them, whether it worked from `PostToolUseFailure` (a separate hook), the
  reply from the Stop payload's `last_assistant_message`. **Cannot be had:** permission requests and who answered
  them. Claude Code asks in its own terminal and the hooks Huddle installs say nothing of the question or the answer.
- **A Codex session run here**: the same, except that whether a tool worked is not known (Codex has no failure hook;
  stored as unknown), and the reply is read from the Stop payload's `last_assistant_message` on the assumption that
  Codex sends it there (unverified: no Codex Stop payload with it was seen here). Requests: cannot be had, as above.
- **Other agents run here**: turns and tools where their hooks send `prompt`, `tool` and `stop` events; the prompt and
  tool text where `activity::content` reads their payloads (keys unverified for most, as for watch-full); no reply;
  whether a tool worked is not known.
- **A live session hosted here**: from its stream (`live_emit`): every turn with its source, driver and suggester, the
  prompt as typed, the reply (the last text of the turn), each tool and its result, each request with its outcome and
  who answered it, driver changes and who joined and left. Its own hooks still run (the stream-json process loads
  them), and are not used for history while it is live, so a turn is kept once.
- **A live session joined from here**: the same, from the frames the host sends its guests (with their caps), and no
  lines: the files are on the host's computer (`remote`).
- With `[activity] capture = false`, a session's hooks send no event, so no turn of it is kept. A turn whose start
  Huddle did not see (the daemon started mid-turn, or a live turn the agent started by itself) has no snapshot before
  it (`unknown`).

### Lines per turn: snapshots

Each work tree (the git repository the session's folder is in, never the home folder or one above it) gets a bare git
store of Huddle's own, named by a hash of its path, with its own index file. git runs with `--git-dir` set to the
store, `--work-tree` to the person's folder, the index file in the store, every inherited `GIT_*` variable removed, and
`core.fsmonitor`, `core.untrackedCache`, `core.autocrlf`, `core.safecrlf`, `gc.auto` and `maintenance.auto` set off for
that command. It runs `add -A` (files git ignores are left out, as are hidden files and folders, `.env` and `.github/`
included) and `write-tree`; the lines are `diff-tree --numstat` between the tree before the turn and the tree after.
So the person's `.git` is never opened for writing: their repository, index, stash, refs and config stay as they are,
and their index lock is never taken. Checked by unit tests (`src/snapshot.rs`): a dirty tree with staged, unstaged,
ignored and hidden files and a stash (every file under `.git` by hash, the status, the stash and the refs the same
after); a `git commit` running in its editor while it holds the index lock; a linked worktree; a submodule; a
repository with no commit and a held `index.lock`; git that is slow (stopped at its limit), fails, or is missing. And by
`tests/e2e/history.py` on a real daemon.

The start of a turn waits for the snapshot before it at most 2 s (a choice): the prompt hook of a session run here
waits that long at most, and a live turn is written that long after at most. A snapshot not done by then goes on in
the background, up to 60 s (a choice, then git is stopped), and is not used: the turn's lines are not counted (`late`).
The snapshot after a turn runs in the background; the turn never waits for it. Limits, stated: a change the person
makes by hand during a turn counts as the turn's; a file listed only in the person's `.git/info/exclude` is seen (that
file is not read); a clean filter in the person's global git config (Git LFS, say) runs on the files it covers.

### The read interface

`Request::View { since, until, session }` (`huddle history view` prints it) returns `history::View`:

- `projects`: each project with its repositories and people, whether each is online, and what each may do now, in
  plain words, with the grant to take back where this person gave it;
- `sessions`: every session with activity in the period that this machine may see (the activity log's rule), with its
  person, machine, agent, repository, projects, start and end, whether it is live, activity per bucket, the files it
  edited, files another person's session also changed, a line (its `huddle status`, else its latest prompt, else its
  files), and how many messages; and, only for a session this person is in, its strand: driver changes, who joined and
  left, and its turns (source, who, when, how, lines, files, tools, failed tools);
- `earlier`: the sessions of the days before, briefly;
- `messages`: messages sent or received by this person's sessions, with their text and stage;
- `waiting`: held messages, agents' questions, live permission requests and guests' suggestions in sessions hosted
  here, and approval requests asking this person;
- `detail`: one session in full (each turn's prompt, reply, tools, requests and files), only when `session` is one this
  person is in.

The default period is the last 24 hours (a choice; the page will name its own day).

**The privacy line.** A session's turns, prompts, replies, tools, requests and drivers come only from `history.db`
(and, for a live join, the earlier turns held in memory for it), and `history.db` only ever holds sessions this person
runs, hosts or joined. Every other session in the view is built
from the activity log, which is metadata. Asking for any other session in full is refused ("not in that session"),
whatever this machine holds of it in memory (a watch-full buffer, say). Tested by
`daemon::history::tests::the_view_cannot_return_a_teammates_session_this_person_is_not_in`, which plants a teammate's
prompt, command, input, output and reply in the watch-full buffer and a driver mark under their session, and asks for
it by id, a start of the id, and strings that are not ids; and by `tests/e2e/history.py` across two machines.

### The actions

`Request::ViewAct { action }` (`huddle history act JSON`, hidden: for the page and tests):

- `write {to, body, reply_to}`: sends as this person, from their `terminal` mailbox, at once (as `huddle send` does).
- `held {id, pass}`: refusing drops the message at once and tells its sender; passing it on opens a confirmation window
  on this computer (`begin_confirm`), and only the window's answer passes it on.
- `answer {id, approve, note}`: answers the question up for the session `id` (a key from `waiting`), through a window;
  the first answer counts, the pop-up's or the page's, and the pop-up closes once the page has answered. A teammate's
  request the question was about gets the signed answer as before.
- `revoke {grant}`: takes back a right this person gave, at once.

Not changed in this step, and worth knowing: `Settle` (`huddle approve`) passes on held mail at once, with no window,
from any program on the socket, an agent's shell included. The page's action is stricter than the request it sits next
to.

### Rules changed openly

- **"Nothing kept here is sent to another computer"** (this section, and the page's brief): a live session's earlier
  turns kept here now go to the guests who join it, under the checks "Earlier turns for a guest" lists, cut as the live
  stream is (tool inputs included, so the text a file tool wrote, cut at 4,000 characters), never as snapshots or diffs. Reason: the owner asked that a guest who joins late sees the session from its
  start. `--from-now` keeps the old behaviour for one live run.

- **"Content leaves the hook only under watch-full"** (Watch in full): the hook now also hands content to its own
  daemon when history keeps the session's turns. What it hands over is stored in `history.db`, on this machine only,
  for this person's own session. It is still sent to another machine only to a watching grantee, under the same
  checks. Reason: the page shows a person their own prompts and replies; there is no other way to get them.
- **"Content is never written to SQLite"** (Watch in full) holds for content of another person's session, and for
  everything sent or received under a grant. A person's own session's content is now written, to `history.db`.
- **How long message text is kept** (Messages and files): before, a received message's text stayed with no limit once
  read. Now the mailbox lets it go a day after it was given to its agent, and the page's copy follows
  `history.keep_days`.

### Measured

`tests/e2e/history_bench.py`, run 2026-12-22 in a Linux container with 4 CPUs (Intel Xeon 2.30GHz), git 2.43.0,
**debug build**, one run of 20 turns each way; each hook timed from the start of its `huddle hook` process to its end
(what the agent waits for). Each turn edits 3 files. All ms.

| repository | history | prompt hook | tool hook | stop hook | the three, per turn |
|---|---|---|---|---|---|
| 127 files, 4.2 MB | off | 12 / 14 / 16 | 13 / 14 / 17 | 12 / 13 / 15 | 39 / 42 / 48 |
| 127 files, 4.2 MB | on | 18 / 20 / 83 | 13 / 15 / 17 | 12 / 15 / 19 | 46 / 50 / 111 |
| 2,000 files, 41 MB | off | 11 / 13 / 20 | 12 / 14 / 17 | 12 / 13 / 15 | 37 / 41 / 46 |
| 2,000 files, 41 MB | on | 25 / 30 / 691 | 15 / 17 / 20 | 14 / 16 / 110 | 56 / 64 / 722 |

(minimum / median / maximum, n = 20 each.) Added per turn, median on minus median off: 8 ms and 23 ms. The maximum is
the first turn, whose snapshot puts the whole tree in the new store. Snapshot time recorded per turn (before and after
together): 9 / 12 / 75 ms and 18 / 23 / 684 ms. Every turn's lines were counted (none late). The history folder
(database and stores) after each turn: 1,976,486 bytes after the first, 4,172,837 after the 20th (median 3,074,598),
and 17,363,910 to 19,398,320 (median 18,379,804) for the larger repository: the first snapshot holds the tree
compressed, each later one about 110 KB here (3 changed files, loose objects until a prune packs them). A release build
was not measured.

## Status line

A terminal-only extra for Claude Code: `huddle statusline` draws one line under the prompt of a Claude Code session
in a terminal. Claude Code's desktop app and editor extensions don't show a status line.

**How Claude Code runs it.** Claude Code's `statusLine` setting (`{"type": "command", "command": ..., "refreshInterval":
N}`) names a command; Claude Code runs it with the session's JSON on stdin and shows what it prints (documented at
code.claude.com/docs/en/statusline; the JSON has `session_id`, `session_name`, `cwd`, `transcript_path`, `model`,
`workspace`, `cost`, `context_window` and more). It runs at the start, after each assistant message and a few other
events (debounced 300 ms), and every `refreshInterval` seconds if set; a run still going when the next is due is
cancelled; output only shows after exit 0. It runs only in a folder the person trusted, and not at all with
`disableAllHooks`. Checked against the real Claude Code 2.1.353 (below).

**What it shows.** It reads only `session_id` (letters, digits, `-`, `_`, at most 128; anything else and it prints
nothing) and asks the daemon `StatusLine { agent: "claude-code", session_id }`, which only reads. The answer
(`StatusLineInfo`) holds whether the machine is in a team; whether the daemon sees the session (`live`: a hook of it
reached this daemon since it started, it registered through its MCP server, or it logged activity here; `off`: its
hooks say it is in a folder that is off; else `unknown`); and, from the joined-session state, whether it is hosted,
the guests' names, the driver and mode, and whether a halt is set. No prompt, session name, path or waiting input is in
it, and the line shows teammates' names with control characters removed. So the line is `huddle: on | bob, carol
joined | bob drives (direct)`, or `... | you drive | halted: run huddle resume`. A daemon that is not running gives
`huddle: not running (huddle doctor says why)`: the command never starts one (`Link::existing`), as `doctor` doesn't.
Any other failure (bad JSON, an older daemon that doesn't know the request and fails it at once, no answer within
1.5 s) prints nothing, and it
always exits 0: a status line must never get in the session's way. The daemon learns a Claude Code session from its
hooks (they register nothing), so it keeps, in memory, the keys of the sessions whose hooks it heard (at most 4096).

**Setup.** `huddle setup` writes `statusLine` into Claude Code's `settings.json` only when there is none, with
`refreshInterval: 5` so a join, a pass or a halt shows within seconds while the session is idle. An entry whose command
is one shell word naming a `huddle` program (bare or in one pair of quotes, as setup writes it), then `statusline`, is
Huddle's: kept up to date (another path, after a reinstall), and the only one
`setup --remove` takes out. Anyone else's is left alone, and setup says how to add Huddle's part (pass the JSON on to
`huddle statusline`; docs/manual.md has an example), unless it already runs `huddle statusline`. On Windows, Claude Code
runs the command through Git Bash or PowerShell, and Git Bash drops backslashes: the path is written with `/`, and a
path that would need quotes is not written at all (setup says so). Not run on Windows: unverified. `huddle doctor`
says whose status line is set, as a fact, not a problem; its hooks check leaves the status line out.

**Measured.** Wall time of `huddle statusline` as a new process (debug build, Linux container, 2026-12-21), fed the
JSON a real Claude Code 2.1.353 session sent: with the daemon running and the session hosted, min 6.3 ms, median 7.5
ms, max 12.1 ms (n=100); with no daemon, min 5.7, median 6.3, max 9.0 ms (n=100). In `tests/e2e/joined.py`, against
the fake Claude Code's session on a five-machine team: min 8.0, median 9.2, max 12.7 ms (n=30). A release build, macOS
and Windows were not measured.

**Checked against real Claude Code.** Claude Code 2.1.353, Linux, 2026-12-21, interactive in tmux, with a temporary
`HOME` and `CLAUDE_CONFIG_DIR` and its own daemon, no prompt sent: `huddle setup` wrote `{"type": "command", "command":
"<path>/huddle statusline", "refreshInterval": 5}`. After the folder trust dialog, the line under the prompt read
`huddle: on`; once `huddle host` ran for the session, it read `huddle: on | hosting, nobody joined | you drive` within
seconds with no message sent (so `refreshInterval` is honoured). The JSON on stdin held `session_id` (the same id as
the session's hooks), `transcript_path`, `cwd`, `scratchpad_dir`, `effort`, `model`, `workspace`, `version`,
`output_style`, `cost`, `context_window`, `exceeds_200k_tokens`, `fast_mode`, `thinking` and `rate_limits`.
`huddle setup --remove` took the entry out. The joined, driver and halt parts were checked against the fake Claude
Code only (`tests/e2e/joined.py`). Against an older daemon (a build of the Phase 6 merge, which does not know the
request and fails it at once) the line was empty and the command did not wait (one run in the Phase 7 review; not
run again here).

## Remote workspaces

A remote workspace (a dev container, GitHub Codespaces, Coder, DevPod, Eclipse Che, Ona, Google Cloud Workstations, a
server over SSH) differs from a laptop in seven ways, each with one setting and no product name needed: where the state
is kept, whether a screen exists, the page's outside address, the page's port, the interface it listens on (only
`127.0.0.1`, for now), how Huddle is started again, and how the team is reached (its own relay). The guide is
docs/workspaces.md.

**`huddle up`** (`src/workspace.rs`) is the one command a start hook runs. It reads a small table of products once
(Codespaces: state in `/workspaces/.huddle` and the port address; a dev container with the feature: its volume
`/var/lib/huddle`; Coder, DevPod, Che, Daytona only named) and writes the result down in `~/.huddle/workspace.json` and
`config.toml`, because variables differ between shells and two shells that disagree would be two identities. A value
given by hand always wins. It links `~/.huddle` to the kept folder (a link already there is kept; a real folder that
is not empty is never merged), sets it to 0700, writes a `.gitignore` of `*` into it, refuses a folder inside a Git
checkout, writes `[web] port` (7317 unless given) and `[web] origin`, adds the agents' hooks with `setup
--no-service`, starts the daemon in the background, prints one line and exits 0 whatever happened. It never starts or
joins a team. In a workspace (`workspace.json` exists) `join` and `init` need `--as` unless `person` is set, since
`$USER` is the same for everyone.

**No silent identity.** The daemon holds a fresh key in memory until something needs it kept: `init`, `join`, `huddle
endpoint` and `huddle relay key` (a relay for a team not yet started needs the key it will have). Until then
`machine.key` is not written, and "not in a team" says that a rebuilt workspace whose state was not kept must join
again. Saving never replaces a key file that holds another key. So `huddle team` in a fresh home, or an image built
with Huddle started in it, leaves no key behind.

**The page from another computer** (`src/daemon/web.rs`, `way_in` and `route_in`). Ways in: the daemon's own
`127.0.0.1:PORT` (as before: the launch file posts from disk with `Origin: null`); a loopback name with any port or
none (a forwarded port, or a proxy that rewrites Host); or exactly the configured host. Any other Host is refused, so
DNS rebinding stays closed, and a refused `GET /` names the host and the setting that would let it in. On the two new
ways every request but the launch page needs `Sec-Fetch-Site: same-origin`: with a proxy that rewrites Origin to
localhost, that header is the only thing that tells another site's request from the page's own. Origin must be the
page's own (`http(s)://` and the loopback Host, or the configured origin). `GET /` is a launch page with no secret: its
script reads a code from `#c=` in the address, clears it and posts it to `/claim`, and a box takes a pasted code when
a sign-in page in between lost the fragment. It sends `Referrer-Policy: same-origin`: with `no-referrer` Chromium sends
`Origin: null` on the form, which these ways refuse. A code made for a link (`huddle page` when there is no screen to
open a browser on) lives 5 minutes, single use; a launch file's code keeps 60 s. With `[web] port` set, the server is
kept open (restarted within 2 s if it stops), since a provider's app names that port. The event stream sends
`X-Accel-Buffering: no`.

**No screen.** `screen_here()` treats `screen = "no"`, and on Linux a `DISPLAY` or `WAYLAND_DISPLAY` that does not
answer (its socket, or TCP 6000+N), as no screen: Che sets `DISPLAY=:0` with nothing behind it. Then nothing that raises
trust starts (verify, grant, allow, go live, bind a page): `src/daemon/elsewhere.rs` gives the refusal, which says what
to do instead. In a workspace an agent with a shell acts as the person, so nothing typed there can confirm. One list
decides there is no screen: `workspace::no_screen_said` (the setting, or a product from `workspace::offer`).

**Passkeys, where there is no screen.** What teammates' computers act on is confirmed there with the person's passkey,
on the team relay's confirm page (`src/passkey/`, `src/daemon/passkeys.rs`, `src/web/passkey.js`). The Huddle page
hands those calls to the relay's page from where the thing waits (`api.js` asks `passkey.js` first: the allow beside
the waiting call, Give on the Team page, Let drive, adding to a project, moving the relay, taking someone out of the
team, words for another computer of one's own, comparing words), and the
computers that act on each one check the proof themselves: a grant carries its proof beside `Wire::Grant` and
`take_grant` checks it (`passkey_grant_fault`); a project entry or relay move that lets more in counts only with an
`EntryProof` its own signer attached (`passkey::team::Fold`, used where `project.rs` works out a project and where
`team.rs` merges the metadata; records in `src/passkey/records.rs`); an allow's proof goes into the record
(`RecordBody::Answer.passkey`), and `approvals verify` checks it again. An allow the gate did not take comes back to
the approver as `ApprovalSettled` with `not taken: why`, and the call waits for an answer again beside it. A member
entry that takes another computer out, signed by a computer that is not screen-trusted, waits in `TeamState::merge`
until the passkeys are merged, and counts only with an `EntryProof` over a record that lists it
(`records::remove`, `Fold::confirmed_by`, `TeamState::removal_unconfirmed`): an agent in a workspace signs as the
workspace and could otherwise take every teammate out. Leaving needs none. Comparing words and words for another
computer of one's own (`invite --me`) count only on the computer itself: a computer let in by one that is not
screen-trusted is in no project and not screen-trusted until a teammate confirms it (`person_machines`,
`trusted_set`). A record's team name is shown, never checked (`same_name`), so a rename keeps what was confirmed.
Connecting agents needs a computer with a screen. `huddle doctor` lists what this computer changed that teammates do
not count. Each new part is attacked in `tests/e2e/passkeys.py` (an agent that signs grants, project entries, relay
moves and removals past every check here, with no proof or another one's proof).

**What was checked**: `tests/e2e/workspace.py` (two starts with only the home kept, and with only another folder kept;
an imitated provider proxy that ends TLS and keeps Host and Origin; a forwarded port; a real Chromium; a teammate on a
normal computer; from nothing to a shared live session). Not run: any real product. docs/workspaces.md lists what only
a real installation can show.

## Troubleshooting

- **`huddle doctor`** says what is wrong on this machine, and changes nothing (see below). An update doesn't redo
  what `setup` wrote into an agent, so `doctor` runs `setup` as a dry run for each agent that is wired and says when it
  would change something; `huddle setup` brings it up to date.
- **An agent doesn't have the Huddle tools:** restart that session; agents load MCP servers at startup.
- **A teammate shows as offline:** their machine is asleep or Huddle isn't running there (`huddle doctor` on
  their side). Messages wait in your outbox and go out when they're back. If it was off while the team changed
  relays, run `huddle relay` there with the team's relay (`huddle team` shows it). A team without a relay reaches only
  computers on the same network or a VPN with this one.
- **macOS asks to let Huddle find devices on your local network:** allow it for direct LAN connections. If you
  don't, Huddle still works over the internet.
- **Windows asks to let Huddle through the firewall:** allow it for direct and LAN connections. If you don't,
  Huddle still works, through a relay.
- **The internet is reachable only through an HTTP proxy:** set `HTTPS_PROXY` (or `ALL_PROXY`) where the daemon runs.
  Relays are tried directly first; while none answers, the proxy is tried every so often (CONNECT to port 443, skipped
  for hosts in `NO_PROXY`), and the way that got through is kept for the next start. Teammates are then reached through a relay, never directly. A login service
  doesn't see your shell's variables: give them to it too (Linux: `systemctl --user set-environment HTTPS_PROXY=…`;
  macOS: `launchctl setenv HTTPS_PROXY …`; Windows: set it as a user environment variable, e.g. `setx HTTPS_PROXY …`,
  and sign out and in). Proxy credentials in the URL are sent base64url-encoded, so a proxy may reject ones whose
  base64 has `+` or `/`.
- **Codex sessions don't show up until they use a Huddle tool:** Codex hasn't been told to trust the hooks yet;
  run `/hooks` in Codex (or choose "Trust all and continue" when it starts). `codex exec` skips untrusted hooks
  without a word. Codex asks again for a hook whose command, timeout, matcher or position changed.
- Logs: `~/.huddle/daemon.log`.
- **Connections drop or keep switching to a relay:** set `debug_log = true` at the top of `config.toml` and run
  `huddle stop` (the service starts it again). The daemon then also writes iroh's own events (path changes,
  time-outs, QUIC errors, at debug level) and its own network lines to `~/.huddle/debug.log`. It stays on your
  computer, readable only by you, and starts over past 4 MB, keeping the previous one as `debug.log.1`. It never holds
  message text, files, team links, invite codes or keys; it does hold computer ids and IP addresses, so look it over
  before you share it. Remove the line and stop the daemon again to turn it off.

### `huddle doctor`

One question: what is wrong on this machine. Each check prints `ok`, `PROBLEM` or `unknown` (or `-` for a plain
fact), and a problem or an unknown has one more line saying what to do. It exits 1 when there is a problem.
`--report [FILE]` writes the same text to a file (default `~/huddle-doctor.txt`) for a teammate.

**It changes nothing.** Every other command starts the daemon when it isn't running; `doctor` does not (it connects
with `Link::existing`). Someone running it may be finding out why the daemon doesn't start, and a daemon started by
the check would hide that and change what the next check sees. It sets nothing up and repairs nothing. The daemon's
side is one request, `Doctor`, which only reads (unlike `Team`, it counts no usage). What it does do: run each agent's
`--version` (below), open test connections to the team's relay, with `--peer bob` have the daemon
dial bob's machines now, and with `--report` write the report file. That dial is the one the network makes anyway, only
sooner. The report's first line says which of these two it did. Claude Code is run only for `claude --version`, with a
throwaway home (below), and not for its MCP entry (`claude mcp get` starts Huddle's MCP server, and with it the daemon): the entry is read from Claude Code's own
`.claude.json` (`mcpServers.huddle` only), and its hooks from its `settings.json`.

**Checks.**

- *Huddle*: this program's version, OS and architecture; whether the daemon runs and answers; whether its version is
  this command's (an older daemon fails `Doctor` as a request it does not know, and is told apart from other failures
  by asking it `Diagnostics`, which every version knows); the login service; config warnings.
- *Network*: for the team's relay (with no daemon, it is not known and doctor says so), a TCP connection to port
  443 directly, and an HTTP `CONNECT` through the proxy the environment names for that host (picked as the daemon picks
  it: `https_proxy`, `HTTPS_PROXY`, `all_proxy`, `ALL_PROXY`, minus `NO_PROXY`). A proxy's answer other than 2xx is
  shown as it came (`the proxy refused: HTTP/1.1 403 Forbidden ...`); the proxy's user name and password never are.
  Then, the way that got through, a throwaway iroh endpoint (new key, no publishing, no lookups) checks that the host
  answers as a relay within 10 s. Then whether the daemon's own endpoint is on a relay now, and its last error; a team
  without one is told what that means and how to set one. Address lookup: none on public servers, said as such. This
  machine's direct addresses. Then local-network discovery, the UDP port, and each
  teammate's machine: connected now (direct or relayed, rtt) or when last seen. `--peer bob` (or `bob/laptop`) dials
  now and waits up to 20 s each. An https proxy is not checked (`CONNECT` through TLS to the proxy is not written).
- *Agents*: for each agent found (by its program or its settings folder), the program and its first `--version` line;
  whether Huddle's hooks and MCP entry are there and the same as `setup` would write today; for Claude Code
  `disableAllHooks`; for Codex whether `config.toml` holds a trust entry (`[hooks.state."<hooks.json>:<event>:<group>:
  <handler>"] trusted_hash`, events in snake case, as Codex 0.179.0 wrote them when a person chose "Trust all and
  continue") for each of Huddle's hooks at its position now. The hash is Codex's and is not worked out here (it did
  not match a SHA-256 of the handler or group JSON in a few obvious forms), so a hook that changed since it was trusted
  still shows as trusted; Codex then asks again. The approval gate's and record's lines come from the daemon, as
  before (the gate entry is checked in Claude Code's settings).
- *Sessions seen*: the last hook event of each agent on this machine and when, from the daemon's memory since it
  started, else from the activity log (which keeps no host). And which program hosted that session, where the hooks
  say (below).
- *Confirmation window*: which helper the daemon would use (zenity, else kdialog, on Linux; osascript on macOS;
  PowerShell on Windows), where it was found, and whether a window could be shown now (on Linux, whether the daemon
  has `WAYLAND_DISPLAY` or `DISPLAY`). Asked of the daemon, since its environment is the one that counts; with no
  daemon, of the terminal's, and it says so. No window is opened.

**Version probes.** `<program> --version`, its first line, at most 10 s, with `HOME` (and `USERPROFILE`, `APPDATA`,
`LOCALAPPDATA`), `CODEX_HOME`, `CLAUDE_CONFIG_DIR`, `GEMINI_CLI_HOME`, `GROK_HOME` and the XDG folders pointing at a new
empty folder that is deleted afterwards, and without the variables of an agent session it may run in
(`CLAUDE_CODE_*`, `CLAUDECODE`) or Huddle's own. That the agent then writes nothing into its real settings was checked
on Linux only: on Windows, a program that finds its folders through the known-folder API rather than these variables
could still write there (unverified). Any `codex` run, `--version` included, rewrites `$CODEX_HOME/tmp`
(Codex 0.179.0); this keeps such writes out of the person's settings, as `tests/conformance/check.py` does. Hermes is
found by its home or its program only: its usual check can run `hermes --version` with the real home.

**Which program hosted a session.** Looked for in real hook payloads and hook environments (2026-12-21, Linux, each
with a throwaway config folder; a stand-in hook recorded payload keys, a few scalar fields, the names of variables the
agent added, and the values of a fixed list):

- Claude Code 2.1.353 hook payloads are the same in a terminal and in `claude -p` (same keys; `SessionStart` has
  `source: "startup"` in both). The environment differs: Claude Code sets `CLAUDE_CODE_ENTRYPOINT` for its hooks, `cli`
  in an interactive terminal session and `sdk-cli` for `claude -p` (verified here). A value already set when Claude
  Code starts is kept (verified here: `inherited-test` came through), so a session started from inside another
  session's terminal shows the outer one's. `TERM_PROGRAM` comes from the terminal (`tmux` here). In the Claude Code
  cloud session this work was done in, the value was `remote_desktop` (what host program that name stands for is
  unverified); doctor shows that as unknown. `claude-desktop`, `claude-vscode`, `sdk-ts` and `sdk-py` are names
  Claude Code is said to use for the desktop app, the VS Code extension and the SDKs: unverified, and doctor labels
  them so.
- Codex 0.179.0 hook payloads and environment are the same for `codex exec` and the interactive app as far as seen:
  `SessionStart` has `source: "startup"`, and the hook's environment adds only `CODEX_MANAGED_BY_NPM`,
  `CODEX_MANAGED_PACKAGE_ROOT` and `LC_CTYPE`. The session's transcript (`transcript_path`) starts with a
  `session_meta` line whose `source` and `originator` were `exec` and `codex_exec` for `codex exec` (verified here).
  Codex's hook reads only those two fields of that first line (at most 256 KB of it), at `SessionStart` and
  `UserPromptSubmit`. The interactive app's and the editor extension's values were not seen (unverified), and show as
  unknown.
- Other agents: not looked at. Their sessions show "unknown: nothing in this agent's hooks says".

What the hook keeps is a `HostHint`: short tokens only (letters, digits, `.`, `_`, `-`, `/`, at most 40), sent to the
daemon with the hook call and held in memory. So a person can learn whether a desktop app loads Huddle's hooks: send one
prompt in the app and run `huddle doctor`. A new hook event from that agent means its hooks ran; the host line may
still say unknown.

**The report** holds no secrets, no key beyond the first 10 characters of this machine's id (as `huddle team` shows),
no file contents and no prompts. Before it is printed or written, the home folder's path is replaced with `~`, the
account's name (from `USER`, `USERNAME` or `LOGNAME`, as a whole word, unless it is `root`) with `<user>`, and anything
shaped like an email address with `<email>`. It does name the team, the people in it and their machines, as Huddle
shows them, and the relays' and the proxy's addresses.

Checked by `tests/e2e/doctor.py` (two machines on one box: healthy, hooks missing, a relay refused and one a proxy
refuses, daemon stopped) and unit tests. Not checked: macOS and Windows, an https proxy, a team with its own relay, a
relay that answers (the only ones tried were blocked by this container's proxy), and the hosts named unverified above.
