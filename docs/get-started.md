# Get Started

This walkthrough takes two people on separate machines from a fresh install to a shared live Claude Code session. Quoted labels match the buttons in the Huddle web UI. Every step below has been verified on Linux with two local peers ([two-person-test.md](two-person-test.md) tracks what still needs live two-machine testing).

## Prerequisites

- **Network reachability:** On the same LAN (office or home Wi-Fi), Huddle discovers peers automatically. Across different networks, connect both machines to the same VPN (such as [Tailscale](https://tailscale.com)) or deploy a [self-hosted relay](relay-server.md). Huddle uses no public relays or discovery servers.
- **Huddle CLI:** Installed via the script below on macOS, Linux, or Windows (both teammates should run the same version).
- **Browser & dialog helper:** Any modern browser for the Huddle dashboard. On Linux, install `zenity` or `kdialog` for confirmation dialogs.
- **Claude Code:** Installed and signed in on the host's machine. Guests don't need Claude Code installed to join a session.

## 1. Install Huddle (both teammates)

The installer downloads the right archive for your OS/architecture, verifies its SHA-256 checksum, and installs `huddle` into `~/.local/bin` (Windows: `%LOCALAPPDATA%\Programs\huddle`) without requiring admin rights. Inspect the script, then run it:

```sh
curl -fsSLO https://raw.githubusercontent.com/0xfauzi/huddle/main/install.sh
sh install.sh                # latest release; or specify one: sh install.sh v0.1.0
```

```powershell
Invoke-WebRequest https://raw.githubusercontent.com/0xfauzi/huddle/main/install.ps1 -OutFile install.ps1
powershell -ExecutionPolicy Bypass -File install.ps1            # or -Version v0.1.0
```

To build from source instead, you'll need Git and Rust 1.85+ ([rustup.rs](https://rustup.rs); Xcode Command Line Tools on macOS, C++ Build Tools on Windows). Expect ~11 minutes on a 4-core Linux machine:

```sh
git clone https://github.com/0xfauzi/huddle && cd huddle
cargo install --locked --path . && huddle page
```

`cargo install` places `huddle` in `~/.cargo/bin`. If you already have a release archive (`huddle-<target>.tar.gz` + `.sha256`, or a GitHub Actions artifact zip), run `sh install.sh --file huddle-<target>.tar.gz` to verify and install it locally. Release binaries are unsigned—see [two-person-test.md](two-person-test.md#0-install-both) for first-run OS prompts. Note: `install.ps1` is tested in GitHub's Windows CI, though Huddle hasn't been used interactively on a Windows desktop yet.

## 2. Start a session (host)

Run `huddle page` to open the dashboard (the desktop installer opens it automatically). Enter your name and click **Start a session**.

Review the summary—you can customize the repo folder Claude Code will run in (a Git clone with a remote), whether your guest can **prompt Claude too** or **watch only**, and whether you're **on the same network** or connecting remotely (via VPN or a self-hosted relay).

Click **Start and get invite**, then type the confirmation code shown in your browser into Huddle's confirmation dialog. That single confirmation connects Claude Code, creates your team and a project for the repo, launches Claude Code, and generates a single-use invite.

## 3. Share the invite (host)

Under your session header, click **Copy invite** and send it privately to your teammate. Each invite works once, expires after 24 hours, and grants access only to this session—anyone who opens it first gets in, so don't post it in a public channel. Click **Revoke** at any time to invalidate it immediately.

## 4. Join the session (guest)

Your teammate installs Huddle, runs `huddle page`, clicks **Open an invitation**, and pastes the invite. The dashboard shows who invited them, which session they're joining, and what the host will see. Clicking **Join as `<name>`** brings them straight into the session from its first turn—no confirmation code, dialog, or local Claude Code install required.

## 5. Collaborate

Both of you get a prompt input box. Prompts queue in order; **Next** shows queued items, and **Take it out** (the x button) pulls yours back before it runs. Claude Code's tool permission requests appear on the host's screen (**Allow once** / **Deny**).

- The permission band under your teammate's name controls their access: switching to **Watches** stops their active turn and revokes prompt access immediately; switching back to **Prompts Claude** restores it. The third step, **Approves deletes, commits & pushes**, lets that one guest answer those requests instead of you.
- Guests click **Leave** to disconnect while keeping their local copy of what they saw.
- Hosts click **End session** → **End session** to stop Claude Code. To resume solo in a terminal later, run `claude --continue` in the repo folder—all turns are preserved.

## 6. Verify identities before granting broader access

Click **Verify `<name>`** to display the same 12-word verification code on both dashboards. Read the words aloud over voice or in person; if they match, click **Words match**. Key verification is required before granting access to other sessions or letting a teammate approve gated tool calls.

## Scaling up: more teammates and projects

- Click **Invite someone else** to add another guest to the same session.
- For ongoing team collaboration, use **Team** and **Project** in the top navigation to manage team invite links, shared repositories, and approval rules. Sessions are only shared with members of a project that includes their repository.
- Prefer to set up a team first? Click **Start a team without a session** on the welcome screen.
- Want to share an existing Claude Code terminal session? Run `/exit` inside Claude Code, reopen `huddle page`, and click **Go live** on that session.
- Click **Message `<name>`** beside a teammate to send a direct message that appears on their dashboard.

## Coming back the next day

If your machine doesn't run a background login service (`huddle doctor` will tell you), running `huddle page` starts the daemon back up—your team, projects, and session history remain intact. Live sessions end when Huddle stops (`huddle stop` or a reboot), but their turn history is saved and you can click **Go live** to resume.

## Updating

Re-run the install script (or `--file`, or `git pull && cargo install --locked --path .`), then run `huddle stop` so the next command or dashboard visit launches the new binary. `huddle doctor` warns if the running daemon is older than your installed CLI. Huddle never auto-updates.

## Remote developer workspaces

In dev containers, GitHub Codespaces, Coder, or SSH servers, run `huddle up` from your workspace start hook to persist state across rebuilds and run Huddle in the background. Open the dashboard over a forwarded port and use browser passkeys to confirm trust-elevating actions. See [workspaces.md](workspaces.md) for setup guides, the dev container feature (`deploy/devcontainer/huddle`), and the Coder module (`deploy/coder`).

Prefer the terminal? Every web UI action also has a CLI command—see [manual.md](manual.md#from-a-terminal).
