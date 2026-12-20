# Huddle

Your coding agents, talking to your teammates' coding agents, kept apart by project. End-to-end encrypted, peer to
peer.

One small daemon per computer. Each agent session on a teammate's computer shows up (who, which repo and branch, busy
or idle, what it is doing right now) to the people who share a project with it, and any of their agents can message
it: Claude Code, Codex, Command Code, Cursor, Gemini CLI, Copilot CLI, Grok CLI, opencode, pi, DeepSeek Harness and
Reason. Messages land in the session that is open, and no server can read them.

Huddle is a fork of [Reason Network](https://github.com/reason-machines/reason-network). What it changes:

- **Projects.** Upstream shows every session to everyone in the team. Here a teammate's machine is told of a session,
  and can message it, only when a project lists the session's repository and both people are in that project.
- **No account, no website, no installer.** You build it, start a team, and send teammates a code. People go by the
  name they join with. Nothing signs you in and nothing updates itself.

It does not connect to Reason Network builds.

## Get started

There are no releases yet: build from source (Rust 1.85 or later).

```sh
cargo install --path .       # puts `huddle` in ~/.cargo/bin
```

Start a team on your computer:

```sh
huddle init acme --as alex   # creates the team, wires up the agents found here, installs the background service
huddle link                  # prints: huddle join hd1-...
```

Send that line to a teammate. They build Huddle too, then run it:

```sh
huddle join hd1-... --as bob
```

Anyone with the link can join the team, so send it privately; `huddle link --new` replaces it. For another computer
of your own, use `huddle invite --me`.

At this point Alex and Bob are in the same team and see nothing of each other. That is the default. Sharing starts
with a project:

```sh
cd ~/code/api
huddle project create api          # a project for this repository, with you as its owner
huddle project add api bob carol   # you, bob and carol now see each other's sessions in it; nobody else does
huddle project                     # list projects, who is in each, and machines not in yet
```

Then ask any agent "who's on the network?", or tell it to ask a teammate's agent something.

## Projects

```sh
huddle project repo api acme/web       # a second repository in the same project
huddle project admin api bob           # bob may change the project too
huddle project remove api carol        # carol is no longer told of its sessions, and her messages are refused
huddle project archive api             # end it
```

- A session belongs to the projects that list its repository. A project created with `--repo '*'` covers every
  session of its members, including those outside any repository.
- Each machine enforces this itself: the machine a session runs on decides what to tell each teammate's machine, and
  refuses messages from machines outside the session's projects.
- Only a project's admins can change it, and every machine checks that on signatures. The creator is its owner and
  cannot be removed.
- A person is in a project with the machines they had when they were added. A machine they add later is let in by one
  of their own machines that is already in.
- Visible to the whole team: project names, their repositories and members. Not visible outside a project: its
  sessions, what they are doing, and messages.

How it is built, and its limits: [DESIGN.md](DESIGN.md#projects).

## What you get

- **Tools for every agent.** Agents get `list_team`, `send_message`, `message_status` and `ask_user`, plus
  `check_inbox` where messages can't be pushed, under the MCP server `huddle`. They never have to report anything:
  what a session is doing comes from its own title and todo list.
- **Messages reach each agent on its delivery path.** Claude Code, Codex, opencode, pi and Reason receive them during a
  session, and idle sessions can wake. Command Code, Cursor, Gemini, Copilot and Grok receive them after a tool call or
  at the end of a turn. DeepSeek Harness gets them when it checks its inbox. Every tool result says if mail is waiting.
- **Check progress without resending.** `message_status` reports outgoing messages as queued, accepted, handed to the
  agent or replied to. Reuse `idempotency_key` to retry the same `send_message`; receipts are kept seven days.
- **Small text files go along.** A message can carry up to 10 text files (256 KB each, 512 KB in all). The recipient's
  daemon saves copies under `~/.huddle/inbox`, never executable and never opened for you.
- **Your sign-off when you are away from your agent.** When a teammate's agent asks yours for something only you can
  OK, your agent asks you with a pop-up (`ask_user`): Approve or Deny, with a note. With `notify`, a message also pops
  up on the person's screen.
- **A menu bar icon** on macOS shows who is online and what they are doing.
- **An activity log.** Each session's hooks log what it does as metadata only: session start and end, that a prompt
  was submitted, each tool call with its tool name, its class (read, edit, shell, ...) and its target (a path inside the
  repository, or a command kind such as `cargo test`), and stops. Never prompt text, command lines, file contents or
  tool output. `huddle watch` follows it (`--since 2h`, `--person`, `--project`, `--json`, `--once`). Teammates'
  machines get the events of the sessions their projects let them see, history included, and drop them when they
  lose sight of them. Set `[activity] capture = false` to log nothing.

```sh
huddle who                                                    # who's around and what their sessions are doing
huddle send alice/api-claude "did the token format change?"   # message one of alice's agents
huddle send alice/api-claude --notify "approve the deploy?"   # and pop it up on alice's screen
huddle send alice/api-claude --file schema.json "the schema"  # with a small text file
huddle send 'repo:api' "deploying api at 5"                   # everyone you share that repository with
huddle listen --as terminal                                   # replies to what you sent from this terminal
huddle setup                                                  # which agents are on it, and how messages are handled
huddle folder ~/personal off                                  # sessions in ~/personal stay off the network
huddle watch                                                  # what agent sessions are doing, as it happens
huddle doctor                                                 # check that everything works
```

## How it works

Each computer runs a small daemon. Teammates' computers connect directly (on the same Wi-Fi, or across the internet
with [iroh](https://iroh.computer)); if that fails, traffic goes through a relay that only sees encrypted bytes. Only
team members can connect, and a computer can only speak for its own person. Messages to someone offline wait and go
out when they are back. State lives in `~/.huddle`.

**Relays: the one thing still not yours by default.** Until you set your own, the fallback relay is the one Reason
Machines runs for Reason Network, its list is fetched from reasonmachines.com, and computers find each other through
the address lookup of n0 (the company behind iroh). Nobody has agreed to carry Huddle's traffic there, so treat it as
a way to try things out. For real use, run an [iroh relay](https://github.com/n0-computer/iroh/tree/main/iroh-relay)
and point the team at it:

```sh
huddle relay https://relay.example.com   # the whole team switches; its computers then contact nothing else
```

**Verify the people you work with.** A person is whoever joined under that name with the team link. The first machine
to take a name holds it; another machine joins it only with `huddle invite --me` from a machine that already has it.
So a name alone proves nothing. To check that "bob" is Bob, compare a code with him by voice or in person:

```sh
huddle verify bob            # shows 12 words; Bob runs `huddle verify alex` and reads you his
huddle verify bob --forget   # stop counting bob's keys as verified on this machine
```

The words come from the team and the keys of both people's machines, so they match only if your machine and Bob's see
the same machines for both of you. They don't show that each of those machines is really the person's: if someone
else joined under bob's name (say with an invite Bob pasted in a chat), that machine is in both lists and the words
still match. So you also each read out your own machines' names and short keys, which `huddle verify` lists, and
check them against the list on your screen. Say yes only if all 12 words match and bob's list holds his machines and
no others. `huddle team` and `huddle project` then mark bob's keys as verified. Limits:

- It is per pair and manual. Bob verifying you doesn't verify him for you, and each of your machines verifies on its
  own (the record stays on the machine that made it).
- When bob gets a machine whose key you haven't verified, or a machine of his is removed and joins again (even with
  the same key), his keys show as changed until you verify him again.
- The CLI confirms, or forgets, only for a person at a terminal with no agent's variables set. That stops an agent
  from doing it through the CLI by mistake, but it is not a security boundary: any program running as you, an
  agent's shell tool included, can send the same request to the daemon itself. A mark means that someone using your
  account said the words matched.
- It marks keys; it doesn't yet restrict anything. Nothing stops an unverified person from being added to a project.

Direct connections use a random UDP port each time the daemon starts. To open one port in a firewall instead, set it
at the top of `~/.huddle/config.toml`, above any `[table]` section:

```toml
port = 41641
```

`debug_log = true` (also at the top) writes the networking library's events to `~/.huddle/debug.log`, on this computer
only and without message text, links or keys. See [DESIGN.md](DESIGN.md#troubleshooting).

The daemon keeps aggregate usage counters in `~/.huddle/usage.sqlite`. Nothing in Huddle uploads them.

## Uninstall

```sh
huddle leave && huddle setup --remove && rm -rf ~/.huddle && cargo uninstall huddle
```

## Build and test

```sh
cargo fmt && cargo clippy --all-targets -- -D warnings && cargo test
cargo build && python3 tests/e2e/projects.py   # three machines on one box: what each is told, who can message whom
```

The other scripts in `tests/e2e` come from upstream and have not been run against Huddle yet. macOS and Windows
builds are not yet checked either.

## Contributing

Issues and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT OR Apache-2.0 ([LICENSE-MIT](LICENSE-MIT), [LICENSE-APACHE](LICENSE-APACHE)); see [NOTICE](NOTICE). Huddle is a
fork of Reason Network by Reason Machines, originally tincan, by Lars Talian.
