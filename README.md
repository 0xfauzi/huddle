<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/banner-dark.svg">
    <img alt="Huddle — multiplayer coding agent sessions. Mira drives, then hands the wheel to Jonas while Priya watches." src="docs/brand/banner-light.svg" width="100%">
  </picture>
</p>

Huddle brings your team into the same live Claude Code or Codex session. Everyone sees what the agent is doing in real time. In Claude Code, everyone can prompt the agent together; in Codex, one person drives and passes control with a click. Huddle also shows who's working on what across your repos and lets your agents message each other directly.

Everything runs peer-to-peer on your own machines—end-to-end encrypted, with no accounts and no public servers.

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/approval-dark.png">
    <img alt="Mira's Huddle dashboard: Jonas is driving Claude Code on Mira's machine, and the command his turn wants to run is waiting for Mira's approval." src="docs/pictures/approval-light.png" width="100%">
  </picture>
</p>

<sub>A live session: Jonas drives Claude Code on Mira's machine, while tool approvals stay with Mira.</sub>

## What you can do

**Pair inside one live session.** Launch Claude Code from Huddle or share an existing session. Teammates see the session from its first turn and can prompt Claude alongside you—or watch and send suggestions. You control access and can revoke it at any moment, and tool permission prompts come to the host unless the host lets one guest approve deletes, commits and pushes.

**Track attribution per turn.** Every turn is tied to a teammate, and every changed line links back to the turn that introduced it.

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/file-dark.png">
    <img alt="A file diff in Huddle: the five lines added in Jonas's turn are highlighted with his color and name." src="docs/pictures/file-light.png" width="100%">
  </picture>
</p>

**Stay aware of team activity.** Each project's daily timeline shows active sessions, pending approvals, and file-edit overlaps when two teammates touch the same file.

**Hand off work cleanly.** Request a task from a teammate or have your agent draft a structured handoff—goal, key decisions, and next steps—that you review before sending.

**Let agents collaborate.** Your coding agent can ask a teammate's agent a question over MCP. By default, incoming agent messages wait for your approval before reaching your session.

## Install

On macOS and Linux (inspect the script before running):

```sh
curl -fsSLO https://raw.githubusercontent.com/0xfauzi/huddle/main/install.sh
sh install.sh
```

On Windows (PowerShell):

```powershell
Invoke-WebRequest https://raw.githubusercontent.com/0xfauzi/huddle/main/install.ps1 -OutFile install.ps1
powershell -ExecutionPolicy Bypass -File install.ps1
```

The installer verifies the SHA-256 checksum and installs a single `huddle` binary into your user bin directory—no admin/root rights required. Release binaries are currently unsigned, so macOS or Windows may prompt on first launch ([details](docs/two-person-test.md#0-install-both)). To build from source with Rust 1.85+:

```sh
cargo install --locked --git https://github.com/0xfauzi/huddle
```

## Quick start with a teammate

1. Both of you install Huddle and run `huddle page` to open the dashboard in your browser.
2. Click **Start a session** and confirm in the dialog. Huddle launches Claude Code in your chosen repo folder.
3. Copy the single-use invite and send it privately to your teammate.
4. They click **Open an invitation**, paste the invite, and join—you both see Claude's output in real time and can prompt it together.

Permission prompts come to you, the host, unless you let one guest approve deletes, commits and pushes in that session (confirmed in the dialog, revocable at once). You can switch a teammate back to watch-only with one click. Before granting broader permissions (like driving other sessions or approving commands), verify each other's identity by comparing a 12-word code over voice.

**Working remotely?** Your machines need a network path between them: connect to the same VPN (such as [Tailscale](https://tailscale.com)) or deploy your team's [self-hosted relay](docs/relay-server.md). On the same LAN, nothing extra is required.

[Full step-by-step guide →](docs/get-started.md)

## Supported agents

| Capability | Claude Code | Codex | Cursor, Gemini CLI, Copilot CLI, opencode, and others |
|---|---|---|---|
| Multiplayer live session | Yes | Yes (macOS/Linux) | Watch & send suggestions (host forwards) |
| Team presence & agent messaging | Yes | Yes | Yes |
| Teammate tool-approval gate | Yes | Yes | No |

Claude Code and Codex have been tested end-to-end on Linux. Integrations in the last column were built from official agent docs and haven't been live-tested yet. [See the full capability matrix →](docs/agent-capabilities.md)

## Privacy and security

- **Peer-to-peer by default.** Machines connect directly or through a relay your team hosts—which only sees encrypted bytes. Huddle runs no public servers and collects no telemetry.
- **Project-scoped visibility.** Teammates only see sessions in repositories explicitly shared within a project you both belong to.
- **Explicit human confirmation.** Inviting someone into a session, granting permissions, or first passing control to someone in a session opens a native confirmation dialog with a one-time code (or a passkey check in headless workspaces). Revoking access takes effect immediately.
- **Honest local boundary.** Huddle doesn't sandbox your local OS user—any process running as you has the same permissions you do. [Read about the web UI security model →](docs/manual.md#the-web-ui)

## Project status

Huddle is early-stage. Automated CI builds and tests it across Linux, macOS, and Windows, including multi-user browser tests on Linux. It has not yet been field-tested across two separate networks over a live VPN, or in Safari and Firefox. Found a bug? [Open an issue](https://github.com/0xfauzi/huddle/issues/new/choose). See known limitations in [docs/follow-ups.md](docs/follow-ups.md).

## Documentation

- [Get started](docs/get-started.md) — walkthrough from install to your first shared session
- [Manual](docs/manual.md) — complete CLI, permissions, approvals, and configuration reference
- [Self-hosted relay](docs/relay-server.md) — AWS ECS Fargate & Kubernetes deployment
- [Remote workspaces](docs/workspaces.md) — Codespaces, dev containers, Coder, and SSH setups
- [Architecture](DESIGN.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

Huddle is a fork of [Reason Network](https://github.com/reason-machines/reason-network) by Reason Machines (originally derived from [tincan](https://github.com/larstalian/tincan) by Lars Talian) and does not interoperate with Reason Network builds. Dual-licensed under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE) ([notices](NOTICE)).
