# Running Huddle in Remote Developer Workspaces

A remote workspace is a managed or ephemeral dev environment you access through an editor or browser—GitHub Codespaces, dev containers, Coder, DevPod, Eclipse Che, Ona, Google Cloud Workstations, or an SSH-accessible Linux box. Huddle works there much like on a laptop, with four key differences:

1. **Workspace-managed startup:** Instead of a login service, your workspace's start hook runs `huddle up`.
2. **Persistent state:** State must live in a directory that survives workspace rebuilds.
3. **Browser access over port forwarding:** You open the Huddle web UI in your local browser through a forwarded port or workspace proxy URL.
4. **Passkey confirmations instead of native dialogs:** Because headless workspaces have no local screen—and any agent with shell access shares your user account—trust-elevating actions are confirmed with a passkey in your browser rather than an OS dialog.

**Verification status:** `tests/e2e/workspace.py` simulates a headless Linux workspace (no display, no service manager, persistent volume across rebuilds, reverse proxy preserving `Host`/`Origin`, and port forwarding) paired with a regular teammate machine through a full shared live session. No live Codespaces, Coder, Che, Ona, Google Cloud Workstations, or DevPod environments have been tested yet. "Should work" below means designed for the platform, not yet tested on it.

| Platform | Support status | Persistent state path | Web UI access |
|---|---|---|---|
| Dev containers (VS Code, `devcontainer` CLI) | Supported (not yet tested in a real build) | Feature volume `/var/lib/huddle` | Forwarded port |
| GitHub Codespaces | Supported (not yet tested in a real codespace) | `/workspaces/.huddle` | Forwarded port or codespace port URL |
| Linux over SSH | Supported | `~/.huddle` | `ssh -L` |
| Coder | Supported (not yet tested in a real deployment) | `~/.huddle` (template must persist home) | Coder subdomain app or `coder port-forward` |
| DevPod, Eclipse Che, Ona, Google Cloud Workstations | Should work (untested) | See platform notes below | Forwarded port |
| Daytona | Not supported | — | — |

## Startup with `huddle up`

Every workspace platform runs `huddle up` on start. It:
- Resolves the persistent state directory (from `--state`, platform detection, or `~/.huddle`), symlinks `~/.huddle` to it with mode `700`, and writes a `.gitignore` containing `*`.
- Refuses any state directory inside a Git checkout so `git add -A` can never commit your machine key.
- Writes the web UI port (and `--origin`, if provided), your name, and the machine name to Huddle's config.
- Re-installs Huddle hooks and MCP entries for detected agents (`huddle setup --no-service`) on every start, since rebuilds or agent updates can reset settings.
- Starts the daemon in the background and prints a single status line.
- Always exits `0` so a Huddle issue never blocks workspace startup.

`huddle up` never creates an identity or joins a team. Join manually once—either via the web UI (paste your team link and enter your name) or from the workspace terminal:

```sh
huddle join <team-link> --as <your-name>
```

Pass `--as` in remote workspaces because `$USER` is usually generic (`vscode`, `coder`), or persist it with `huddle up --name <your-name>`. Never store a team link in template parameters, secrets, environment variables, or dotfiles—any process in the workspace (including coding agents) can read them.

Flags: `--state DIR` (persistent folder), `--origin https://...` (workspace proxy URL for the web UI), `--port N` (default `7317`), `--name NAME`, `--machine NAME`.

### Never generate identity at image build time

Baking `~/.huddle/machine.key` into a container image, prebuild, snapshot, or cloned disk gives every workspace created from it the same machine identity. Huddle only generates the key on `init`, `join`, `huddle endpoint`, or `huddle relay key`—never during `huddle up`. Always join after the workspace starts, never during image builds.

### If state wasn't preserved across a rebuild

When a workspace rebuilds without its persisted state folder, `huddle up` and `huddle team` report that there is no Huddle identity here—Huddle never silently mints a new one. Re-join with your team link, then remove the old offline workspace machine from the Team page or with `huddle remove` on a machine with a screen (confirmed via dialog).

## Opening the web UI

Running `huddle page` in the workspace prints a one-time URL (`http://localhost:7317/#c=CODE`) along with the raw code. Open it in your local browser over any port forward (SSH, VS Code, JetBrains, `gh codespace ports forward`, `coder port-forward`, DevPod)—any local port works with no extra config. Codes are single-use and expire after 5 minutes. If a provider SSO login strips the URL fragment and shows a code input box, paste the code there.

To use a workspace's hosted port URL (such as a Coder app or Codespaces port URL), register that origin once with `huddle up --origin https://...`. If Huddle is already running, it restarts to serve that origin (open pages on the old origin will prompt for a fresh code), and `huddle page` includes the URL. Huddle only accepts requests for `localhost` and the configured origin; requests from other hosts get an error naming the expected origin.

**Request validation:** `Host` must be `127.0.0.1`, `localhost`, `[::1]` (any port), or the configured `--origin`. Every request after the launch page requires `Sec-Fetch-Site: same-origin`, and mutations require a matching `Origin`. The launch page contains no secrets; after claiming the one-time code, all API calls use an in-memory session token just like on a laptop (`docs/page.md`).

Always keep the forwarded port private (owner-only). A shared or public port exposes the launch page and code prompt and lets others consume connection slots, though it leaks no team data without a valid code. Huddle cannot detect port visibility settings.

Huddle binds only to `127.0.0.1`. Platforms that route traffic only to the workspace's non-loopback network IP (such as Ona's shared port URL or Che without an auth sidecar) currently require editor or SSH port forwarding.

## Confirming trust-elevating actions (passkeys)

Headless workspaces have no local screen, and any agent with shell access runs as your user—meaning it could bypass terminal prompts. Instead of an OS dialog, trust-elevating actions in a workspace are confirmed with a **passkey** via your team relay's confirmation page. The browser verifies the exact action details and prompts for your passkey, and receiving machines verify the signature independently:

| Action in a workspace web UI | Confirmed with | Verified by |
|---|---|---|
| Approve a teammate's gated tool call | Passkey | Teammate's machine (and later by `huddle approvals verify`) |
| Grant a permission (Team → teammate → Grant) | Passkey | Both your machines and the teammate's machines |
| Pass control (let a teammate drive) | Passkey | Local machine (and teammate's machine for new drive grants) |
| Add a member, machine, repo, or admin to a project | Passkey | Every team machine when evaluating project state |
| Change the team's relay (This machine) | Passkey | Every team machine |
| Remove a member or machine from the team | Passkey | Every team machine |
| Generate a one-time code to add another machine of yours | Passkey | Local machine only (see below) |
| Mark a teammate's keys verified after comparing words | Passkey | Local machine only |
| Start a live session, share a running session, or enable page controls | Passkey | Local machine only |
| Deliver held messages, widen sharing settings, or loosen a project rule | Passkey | Local machine only |
| Connect local agents | Machine with a screen | — |

Revoking permissions, removing someone from a project, or denying an approval never requires a passkey. Removing someone from the *team* does require one: without it, a compromised workspace agent could evict teammates. Once passkey enforcement is active for the team, team machines only honor a headless machine's removal request if it carries a valid passkey signature. Leaving the team voluntarily (`huddle leave`) needs no passkey.

One-time codes for adding another machine of yours are verified only locally: the added machine joins under your name, cannot access projects until explicitly added, and isn't trusted as a screened machine until a teammate confirms it—so an agent cannot escalate privileges beyond the workspace itself.

**Setting up a passkey:** Open **This machine** in the workspace's Huddle UI and click **Add passkey**. Your browser creates the passkey on your team relay's confirmation page and displays a six-word verification code (keep the page open). Read those six words aloud to a teammate who has a screened machine within 10 minutes. Their Team page shows your pending request with the same six words; once matched, they click **Bind passkey** and confirm in their native dialog. From that point on, the entire team enforces passkeys.

Only a verified screened machine can bind passkeys—either the laptop that created the team or another laptop confirmed by a teammate. Always create a team that will use workspaces from a laptop rather than a headless workspace (the UI warns if no machine can bind).

Once passkey enforcement is enabled, any laptop that joined earlier via team link must also confirm its screen before its project changes are accepted by teammates: click **Open confirmation dialog** on its Team page and have a teammate confirm in person or by voice.

Removing a passkey (**This machine → Remove passkey**) requires no confirmation. Because a workspace agent could trigger it, both your **This machine** page and teammates' Team panels display a 7-day notice showing which machine removed it and when.

You can still host live sessions from a workspace, invite teammates to watch or drive, and pass control back and forth (re-passing control to the same teammate in a session requires no second confirmation, just like on a laptop).

In a workspace terminal, `huddle live`, `huddle grant`, `huddle verify`, `huddle remove`, `huddle invite --me`, and `huddle approvals answer` (allow) are blocked with a pointer to the web UI. `huddle approvals refuse <id>` still works in the terminal since refusing lowers trust.

If an approval you granted is rejected by the requester's machine (for example, your grant was revoked or your passkey was removed), the UI displays the reason beside the request and returns it to pending. If your approval permission is revoked while a request is waiting, the **Allow** / **Deny** buttons are replaced by a notice and the request clears.

Huddle marks a machine as headless when it detects a workspace platform (Codespaces, Coder, DevPod, Eclipse Che, Daytona, Ona, Google Cloud Workstations, dev containers), when `screen = "no"` is set in `~/.huddle/config.toml`, or when `DISPLAY` has no responsive display server. `huddle doctor` reports your passkey status, any team machines running an older Huddle that doesn't check passkeys, and any local changes teammates haven't accepted yet (with reasons).

**Security boundary:** A passkey doesn't restrict what an agent with shell access can do *inside* the workspace itself—it prevents that agent from elevating trust on teammates' machines. For actions checked only locally, passkeys guard the normal web UI flow, not an agent directly editing Huddle's local files.

## Networking and relays

Remote workspaces usually can't connect directly to laptops or other workspaces. Because Huddle uses no public relay, teams using workspaces need a self-hosted relay on an always-on machine (never inside a workspace, since workspaces sleep and sit behind SSO). See [relay-server.md](relay-server.md).

| Environment | Recommended relay placement |
|---|---|
| Codespaces, Ona cloud | Small internet-reachable server on HTTPS 443 (restricted to team keys) |
| Coder, Che, self-hosted clusters | Inside the same cluster/network, reachable by both laptops and workspaces |
| Google Cloud Workstations, private cloud | Inside the same cloud VPC, reachable from laptops |
| Linux over SSH | On that server itself |
| Local dev containers | Same as laptops (local network or VPN) |

When a workspace sleeps, teammates see it as offline; queued messages wait for it to wake, and Huddle does not prevent sleep.

## Platform guides

### Dev containers

Copy `deploy/devcontainer/huddle` next to your `devcontainer.json` (the feature is not published to a registry yet) and add:

```json
"features": { "./huddle": {} }
```

This installs `huddle` into `/usr/local/bin` (supports `version` and `downloadUrl` options), persists `/var/lib/huddle` in a named volume (`huddle-${devcontainerId}`), and runs `huddle up` on every start. Forward port `7317` (most editors do this automatically) and run `huddle join ...` once. Not yet tested in a live dev container build, including volume ownership when `updateRemoteUserUID` remaps the UID.

### GitHub Codespaces

The dev container feature works here as well. `huddle up` stores state in `/workspaces/.huddle` (which persists across full rebuilds) and detects the codespace port URL (`https://NAME-7317.app.github.dev`). Keep the port private and open the UI via VS Code forwarding or `gh codespace ports forward 7317:7317`. You'll need a public team relay. Untested in a live codespace (`Host`/`Origin` proxy headers, URL fragment preservation across editor rewrites, and outbound UDP still need live verification).

### Linux over SSH

Run `huddle init` or `huddle join` as on a laptop. `huddle setup` installs a `systemd --user` service and enables lingering so Huddle stays running after you disconnect. Forward the UI port with `ssh -L 7317:127.0.0.1:7317 server` and run `huddle page` on the server. Other users on a shared host can reach `127.0.0.1:7317`'s launch page, but cannot access your session without a one-time code.

### Coder

Copy `deploy/coder` next to your template:

```hcl
module "huddle" {
  source      = "./huddle"
  agent_id    = coder_agent.main.id
  agent_name  = "main"
  apps_domain = "apps.example.com" # wildcard access domain without "*."
}
```

The module runs `huddle up` with the app origin, Coder username, and workspace name on every start (skipping Coder's `prebuilds` user), and adds an owner-only "Huddle" subdomain app. If `huddle` isn't preinstalled, it downloads the release archive (verified via `.sha256`) into `~/.local/bin` from GitHub or your mirror (`download_url` + `version_tag`). Set `install = false` if baked into the image. Your template must persist `$HOME` or pass `state_dir`. Path-based Coder apps aren't supported—Huddle requires a dedicated subdomain. Not yet tested in a live Coder deployment (header behavior was verified from Coder's source).

### DevPod, Eclipse Che, Ona, Google Cloud Workstations

Should work (untested). Use the dev container feature where `devcontainer.json` is supported (DevPod, Ona), or invoke `deploy/workspace-start.sh` from your start hook (Che's devfile `postStart`, or a script in `/etc/workstation-startup.d` on Google Cloud Workstations). Point `--state` at a persisted folder (`/projects` or persistent home on Che; `/home` on Google). Access the UI via port forwarding (`gcloud workstations start-tcp-tunnel` or your editor). Che sets `DISPLAY=:0` without a display server; Huddle correctly detects this as headless.

### Daytona

Not supported: Daytona sandboxes boot from snapshots (cloning an already-joined sandbox duplicates its machine identity), and restricted tiers may block your team relay.

## Diagnostics

Run `huddle doctor` and check the **Remote workspace** section—it shows your state path, whether persistence is confirmed or unknown, identity status, display detection, and allowed web UI origins.

## Open verification items

These items still need live testing outside simulated environments:
- **Codespaces:** Proxy `Host`/`Origin` headers, `#c=` fragment preservation across editor link rewrites, outbound UDP, `/workspaces` permissions, and named-volume persistence across rebuilds.
- **Coder:** Subdomain app proxy with live SSO sign-in, script ordering alongside agent modules, and prebuilds.
- **Che, Ona, Google Cloud Workstations:** Proxy `Host`/`Origin` headers, persisted paths, and idle sleep behavior.
- **Dev containers:** Named volume ownership in a real build.
- **Browsers:** Safari and Firefox (only Chromium has been tested so far).
- **Network filesystems:** Running Huddle's SQLite databases, lockfiles, and sockets on NFS/SMB-backed state directories.
