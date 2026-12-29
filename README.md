<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/banner-dark.svg">
    <img alt="Huddle. Your team, in the same coding session. mira drives, then hands the wheel to jonas while priya watches." src="docs/brand/banner-light.svg" width="100%">
  </picture>
</p>

Huddle puts you and your teammates in one live Claude Code or Codex session. You all see what the agent does as it does
it. In Claude Code you can all tell it what to do; in Codex one of you does, and passes the turn with a click. Huddle
also shows the team who is working on what, and lets your agents ask each other questions.

It runs on your own computers: end-to-end encrypted, with no account and no public server.

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/approval-dark.png">
    <img alt="mira's page: jonas drives the session on mira's computer, and the command his turn wants to run waits for mira to allow it." src="docs/pictures/approval-light.png" width="100%">
  </picture>
</p>

<sub>A real session: jonas drives Claude Code on mira's computer, and what it wants to run waits for mira.</sub>

## What you can do

**Work in one session.** Start Claude Code from Huddle, or share the session you already have open. A teammate sees it
from its first turn, and writes to Claude beside you, or only watches and suggests: you choose, and change it at any
moment. Permission requests come to the person whose computer it is.

**See who did what.** Every turn has a person, every changed line has the turn that changed it.

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/file-dark.png">
    <img alt="A file in the session: the five lines jonas's turn added carry his colour and his name." src="docs/pictures/file-light.png" width="100%">
  </picture>
</p>

**Know what the team is doing.** A project's day shows its open sessions, what waits and for whom, and who else is
changing the same file as you.

**Hand work over.** Ask a teammate for something, or let your agent prepare a handover: the goal, the decisions, what
remains. You read it before it goes.

**Let agents talk.** Your agent can ask a teammate's agent a question. What arrives waits for its person unless they
chose otherwise.

## Install

On macOS and Linux. Read the script, then run it:

```sh
curl -fsSLO https://raw.githubusercontent.com/0xfauzi/huddle/main/install.sh
sh install.sh
```

On Windows, in PowerShell:

```powershell
Invoke-WebRequest https://raw.githubusercontent.com/0xfauzi/huddle/main/install.ps1 -OutFile install.ps1
powershell -ExecutionPolicy Bypass -File install.ps1
```

It checks the download, puts one program, `huddle`, in a folder of yours, and needs no administrator rights. The
builds are not signed, so your system may ask before the first run
([what it may show](docs/two-person-test.md#0-install-both)). To build it yourself, with Rust 1.85 or later:
`cargo install --locked --git https://github.com/0xfauzi/huddle`.

## Start with a friend

1. Both of you install Huddle and run `huddle page`. It opens in your browser.
2. You press **Start a session**, and confirm once. Claude Code starts in your folder.
3. You send your friend the invitation, privately. It works once.
4. They press **Open an invitation**, paste it, and are in. You both see what Claude does, and you can both write to it.

What Claude asks permission for comes only to you, and you can make your friend a watcher again in one press. Before you
trust them with more, compare twelve words by voice, so that each of you knows it is really the other.

**In two places?** Your computers have to reach each other: turn on the same VPN, such as
[Tailscale](https://tailscale.com), or run your team's own relay. On one network nothing more is needed.

[Every step, button by button](docs/get-started.md)

## Which agents

| | Claude Code | Codex | Cursor, Gemini CLI, Copilot CLI, opencode and others |
|---|---|---|---|
| A live session together | yes | yes, not on Windows | a teammate's suggestions, passed on by you |
| Seen by the team, sends and gets messages | yes | yes | yes |
| A teammate approves what it runs | yes | yes | no |

Claude Code and Codex were run for real, on Linux. The agents in the last column were connected from their
documentation and not run yet. [What each can do, and how it was checked](docs/agent-capabilities.md)

## Private

- **Between your computers only.** Computers connect directly, or through a relay your team runs, which sees only
  encrypted bytes. Huddle has no server of its own and sends nothing about you anywhere.
- **Kept apart by project.** A teammate's computer is told of a session only when a project you share lists its
  repository.
- **You confirm every right.** Letting someone into a session, letting them write or approve asks you in Huddle's own
  window, with a code. Taking it back works at once.
- **Not a lock against your own computer.** A program that runs as you can do what you can.
  [What Huddle does not protect against](docs/manual.md#the-page)

## Where it stands

Huddle is new. Automatic tests build it and check it on Linux, macOS and Windows, and use its page as two or more people
would, on one Linux computer. It has not yet been tried between people in two places, over a real VPN, or in Safari and
Firefox. If something breaks, [say so](https://github.com/0xfauzi/huddle/issues/new/choose). Known limits:
[docs/follow-ups.md](docs/follow-ups.md).

## More

[Get started](docs/get-started.md), [the manual](docs/manual.md), [your team's own relay](docs/relay-server.md),
[remote workspaces](docs/workspaces.md) such as Codespaces and Coder, [how it is built](DESIGN.md),
[contributing](CONTRIBUTING.md), [security](SECURITY.md).

Huddle is a fork of [Reason Network](https://github.com/reason-machines/reason-network) by Reason Machines, which grew
from [tincan](https://github.com/larstalian/tincan) by Lars Talian; it does not connect to Reason Network's builds.
MIT or Apache 2.0, as you choose ([MIT](LICENSE-MIT), [Apache](LICENSE-APACHE), [notices](NOTICE)).
