# Huddle in a remote developer workspace

A remote workspace is a computer you code on through an editor or a browser, that you did not set up by hand and that
may be thrown away: GitHub Codespaces, a dev container, Coder, DevPod, Eclipse Che, Ona, Google Cloud Workstations, or a
Linux server you reach over SSH. Huddle runs there as it does on a laptop, with four differences:

1. **It is started by the workspace**, not by a login service: the start hook runs `huddle up`.
2. **Its state must be kept** across a rebuild, in a folder the product keeps.
3. **Its page is opened from your own computer's browser**, through a forwarded port or the product's own address.
4. **There is no screen** to confirm what raises trust (verifying a person, granting, allowing an approval). That is
   done on a computer of yours that has a screen and Huddle.

What was checked, and how: `tests/e2e/workspace.py` acts as a workspace on one Linux computer (no screen, no service
manager, only the home folder or only another folder kept between two starts, the page behind an imitated provider
proxy that keeps Host and Origin, and through a forwarded port), with a teammate on a normal computer, from nothing to a
shared live session. No real Codespaces, Coder, Che, Ona, Google or DevPod installation was used. "Should work" below
means: built for, not tried there.

| Product | In the first release | State kept in | Page |
|---|---|---|---|
| Dev container (VS Code, the `devcontainer` CLI) | yes, not yet tried in a real build | the feature's volume `/var/lib/huddle` | forwarded port |
| GitHub Codespaces | yes, not yet tried in a real codespace | `/workspaces/.huddle` | forwarded port, or the codespace's port address |
| Linux over SSH | yes | `~/.huddle` | `ssh -L` |
| Coder | yes, not yet tried in a real deployment | `~/.huddle` (the template must keep the home) | the module's app, or `coder port-forward` |
| DevPod, Eclipse Che, Ona, Google Cloud Workstations | should work, not tested | see below | forwarded port |
| Daytona | not promised | | |

## Start it

Every product does the same thing at each start: `huddle up`. It
- finds where state is kept (from `--state`, or the product, else `~/.huddle`), makes `~/.huddle` a link to it, sets it
  to your user only (mode 700) and puts a `.gitignore` with `*` in it;
- refuses a state folder inside a Git checkout, where `git add -A` would stage your machine's key;
- writes the page's port (and address, if given) and your name and machine name into Huddle's settings;
- adds Huddle's hooks and tools to the agents it finds (`huddle setup --no-service`), every time: a rebuild or an agent's
  own setup can rewrite their settings;
- starts Huddle in the background and prints one line;
- always exits 0, so a problem in Huddle never stops your workspace from starting.

It never starts or joins a team, and makes no identity. Join once, by hand: on Huddle's page, opened as below (paste
the team link, give your name), or in the workspace's terminal:

```
huddle join <team link> --as <your name>
```

`--as` is needed in a workspace, because `$USER` there is the same for everybody (`vscode`, `coder`). `huddle up --name
<your name>` sets it once instead. Never put the team link in a template parameter, a secret, an environment variable or
a dotfiles repository: every program in the workspace, agents included, can read those.

`huddle up` options: `--state DIR` (a folder the product keeps), `--origin https://...` (the product's address for the
page), `--port N` (default 7317), `--name NAME`, `--machine NAME`.

### Never make the identity at build time

An image, a prebuild, a snapshot or a copied disk with `~/.huddle/machine.key` in it gives every copy the same machine.
Huddle makes the key only at `init` or `join` (and when `huddle endpoint` or `huddle relay key` is asked for it), never
in `huddle up`. Join after the workspace is created, not in its image.

### When state was not kept

If the workspace was rebuilt and its state folder was not kept, `huddle up` says "with no Huddle identity here" and
`huddle team` says so too. Huddle does not make a new identity in silence. Join again with your team link; the
machine the workspace had stays in the team (offline) until someone takes it out, on the Team page or with
`huddle remove`, at a computer with a screen: it is confirmed in Huddle's window.

## Open the page

`huddle page` in the workspace's terminal prints a link like `http://localhost:7317/#c=CODE`, and the code on its own.
Open the link in your own computer's browser through a port forward (SSH, VS Code, JetBrains, `gh codespace ports
forward`, `coder port-forward`, DevPod): any local port works, and no setting is needed. A code works once, for 5
minutes. If a sign-in page comes first and the page then shows a box, paste the code into it.

With the product's own address for the port (Coder's app, a codespace's port address), tell Huddle the address once:
`huddle up --origin https://...`. A Huddle that runs already starts again to serve there (a page open at the old
address then asks for a new code). `huddle page` then prints that link too. Huddle answers only to that one address and
to `localhost`; any other address gets a page that names the address and this setting.

How a request is checked: Host must be `127.0.0.1`, `localhost` or `[::1]` (any port), or exactly the configured
address. Every request but the launch page must say it came from the page itself (`Sec-Fetch-Site: same-origin`), and
a form or action must carry the page's own origin. The launch page holds no secret. After that a page token in memory
is needed for everything, as on a laptop (docs/page.md).

Keep the port private (owner only). A shared or public port shows the launch page and a box for codes, and lets anyone
open connections up to the limit; it gives no team data without a code. Huddle cannot see which level was chosen.

Huddle listens only on `127.0.0.1`. Products that reach a program only at the workspace's network address (Ona's shared
port address, Che without its sign-in sidecar) need an editor or SSH forward for now.

## Confirming what raises trust

A workspace has no screen, and in a workspace an agent with a shell acts as you: anything it can type, it can confirm.
So no window opens there. What Huddle would ask in it you confirm instead with a passkey, on your Huddle page in the
workspace; the page opens your team relay's confirm page, which names exactly what you confirm, and your
browser asks for the passkey there. The computers that act on it check the passkey themselves:

| On the Huddle page in a workspace | Confirmed with | Checked by |
|---|---|---|
| Allow a teammate's call that waits for you (where it waits, beside the session) | your passkey | the teammate's computer, and `huddle approvals verify` again later from the record |
| Give a right (Team page, a teammate, Give) | your passkey | each computer of the teammate, and of yours |
| Let a teammate drive (the session) | your passkey | this computer, and the teammate's when it makes a new drive grant |
| Let a person, a computer, a repository or an admin into a project | your passkey | every computer of the team, each time it works out the project |
| Move the team to another relay (Computer page) | your passkey | every computer of the team |
| Take a person, or one computer, out of the team (Team page, their name) | your passkey | every computer of the team |
| Make words for another computer of yours (Team page, Invite someone) | your passkey | this computer only (see below) |
| Mark a teammate's computers verified after comparing words | your passkey | this computer only |
| Start a live session, or go live with one that runs; let the page act in one | your passkey | this computer only |
| Pass on messages held for your agents; share more in Settings; loosen a project's rule | your passkey | this computer only |
| Connect agents | a computer of yours with a screen | |

Taking anything back (a grant, a person out of a project, refusing a call) needs no passkey. Taking someone out of the
team does, although it takes away: an agent in the workspace signs as the workspace, and could otherwise take every
teammate out. Once the team checks passkeys, every computer of the team counts a removal signed by a computer without a
screen only with its person's passkey over that removal; a computer that takes itself out (`huddle leave`) needs
none.

Words for another computer of yours are checked only on the workspace: the computer that joins with them counts as
yours in the team, but it is in a project only once it is let in there, and it counts as a computer with a screen only
once a teammate confirms it. So an agent that made such words could bring in nothing that can do more than the
workspace itself.

To have a passkey: on the Computer page of the workspace's Huddle page, press Add a passkey. Your browser makes it on
the relay's page, which shows six words and stays open until you close it. Read them to a teammate whose computer has
a screen, within 10 minutes; their Team page shows your request with six words, and when they match, they press Bind it
and confirm in Huddle's window there. Until then the Computer page says that your passkey waits, and until when. From
then on the whole team checks passkeys.

Only a computer known to have a screen binds: the laptop that made the team, and others once a teammate's such
computer confirms them. So make a team that has workspaces on a laptop, not in a workspace; the Computer page says so
when nobody can bind.

Once the team checks, a laptop counts as one with a screen only when its person showed it in Huddle's window and a
teammate confirmed it. A laptop that joined by a link before that has not: what its person changes in projects does not
count on teammates' computers. Its Team page says so and offers Open the window; then a teammate presses Confirm it on
their Team page, after being told in person or by voice.

Taking a passkey away (Computer page, Take it away) needs nothing. For a week, the Computer page and the person's panel
on teammates' Team pages say that one was taken away, by which computer and when: an agent in the workspace could do it.

So you can host from a workspace: start a session on your Huddle page there, let a teammate watch or drive it, and they
join from their own computer. Handing the same teammate the wheel again in that session asks for nothing more, as with
Huddle's window on a computer with a screen.

In the terminal of a workspace, `huddle live`, `huddle grant`, `huddle verify`, `huddle remove`, `huddle invite --me` and allowing an
approval are refused with where to do them instead. `huddle approvals refuse <id>` works there: refusing lowers trust.

If the call you allowed did not count at its owner's computer (the grant you answered under was taken back, the
passkey was removed), the page says so beside the call, with why, and the call waits for an answer again. If your right
to answer is taken back while a call waits, the call says so in place of Allow and Refuse, and ends by itself.

Huddle decides a computer has no screen from one list of workspace products (Codespaces, Coder, DevPod, Eclipse Che,
Daytona, Ona, Cloud Workstations, a dev container) or `screen = "no"` in `~/.huddle/config.toml`. A display that does
not answer is no screen too (some products set `DISPLAY=:0` with nothing behind it). `huddle doctor` says what the
workspace's passkey is like, which computers of the team run a Huddle that does not check passkeys, and what this
computer changed that its teammates' computers do not count (a project change, a removal, a relay move), with why.

What a passkey does not do: an agent with a shell in the workspace can still do on that computer whatever you can do
there. The passkey keeps it from giving itself more on your teammates' computers. For what only this computer checks, the
passkey stops the ordinary way (asking Huddle's page), not an agent that changes Huddle's own files there.

## Reaching your team

Workspaces often cannot reach each other or your laptop directly. Huddle uses no public relay: a team that uses
workspaces needs its own relay, on a small machine that is always on (not inside a workspace: workspaces sleep, and
their addresses need a sign-in). See docs/relay-server.md.

| Team uses | Put the relay |
|---|---|
| Codespaces, Ona's cloud | a small server with a public name, https on 443, limited to the team's machines |
| Coder, Che, other clusters | in the same cluster or network, at one name both laptops and workspaces reach |
| Google Workstations, your own cloud | in the same cloud network, reachable by laptops too |
| A Linux server | that server |
| Local dev containers | as for laptops |

Workspaces may sleep. A teammate then sees you offline; messages wait, and Huddle does not keep the workspace awake.

## Each product

### Dev containers

Add the feature in `deploy/devcontainer/huddle` (not published yet: copy the folder next to your `devcontainer.json`):

```json
"features": { "./huddle": {} }
```

It installs the binary into `/usr/local/bin` (options `version`, and `downloadUrl` for your own mirror), keeps
`/var/lib/huddle` in a named volume `huddle-${devcontainerId}` that survives a rebuild, and runs `huddle up` at each
start. Then forward port 7317 (the editor usually does) and run `huddle join ...` once. Not tried in a real build;
nor whether the volume keeps its owner when the tool changes the user's number (`updateRemoteUserUID`).

### GitHub Codespaces

The dev container feature works there too; `huddle up` keeps state in `/workspaces/.huddle`, which a full rebuild keeps,
and offers the codespace's port address (`https://NAME-7317.app.github.dev`) as the page's address. Keep the port
private. Open the page through VS Code's forward or `gh codespace ports forward 7317:7317`. Your team needs its own
relay at an address the internet reaches. Only a real codespace can show what Host and Origin its proxy sends to the
workspace, whether the `#c=` part of a link survives the editor's rewrite, and whether UDP gets out.

### Linux over SSH

Run `huddle init` or `huddle join` as on a laptop; `huddle setup` installs a systemd user service where systemd runs, and
turns on lingering so it keeps running after you log out. Open the page with `ssh -L 7317:127.0.0.1:7317 server`,
then `huddle page` there. Other users of a shared server can reach its 127.0.0.1 ports: they reach the launch page,
never the page without a code.

### Coder

Use the module in `deploy/coder` (copy the folder next to your template):

```hcl
module "huddle" {
  source      = "./huddle"
  agent_id    = coder_agent.main.id
  agent_name  = "main"
  apps_domain = "apps.example.com" # your wildcard access URL, without "*."
}
```

It runs `huddle up` with the app's address, the owner's Coder name and the workspace's name at each start (and does
nothing while the owner is Coder's `prebuilds` user), and adds a "Huddle" subdomain app shared with the owner only. It
installs Huddle into `~/.local/bin` if the image does not have it: the release archive, checked against its `.sha256`,
from GitHub's release page, or from your own mirror with `download_url` (then nothing is fetched from GitHub; name a
`version_tag`). Set `install = false` if the image has Huddle already. The template must keep the home folder, or pass
`state_dir`. Path-based apps cannot work: the page needs its own host name. Not tried in a real deployment: the app
proxy's headers were read from Coder's source, which keeps Host and Origin as the browser sent them.

### DevPod, Eclipse Che, Ona, Google Cloud Workstations

Should work, not tested. Use the dev container feature where the product reads `devcontainer.json` (DevPod, Ona), or
`deploy/workspace-start.sh` from the product's start hook (Che's devfile `postStart`, a script in Google's
`/etc/workstation-startup.d`). Give `--state` a folder the product keeps: Che keeps `/projects` and, unless storage is
ephemeral, the home; Google keeps `/home`. Open the page through a forward (`gcloud workstations start-tcp-tunnel`,
the editor). Che sets `DISPLAY=:0` with no display: Huddle counts that as no screen.

### Daytona

Not promised: its sandboxes start from snapshots (a snapshot of a joined sandbox copies its identity), and on its
restricted tiers the team's relay may not be reachable.

## Checking

`huddle doctor` has a "Remote workspace" part: where state is kept and whether it survives a rebuild (set by you, known
from the product, or unknown), whether there is an identity, whether there is a screen, and at which addresses the page
answers.

## What only a real installation can show

- Codespaces: the Host and Origin its proxy sends; whether a printed `localhost` link keeps its `#` part; UDP;
  permissions in `/workspaces`; whether named volumes survive an ordinary rebuild.
- Coder: the app proxy in front of the page, with the real sign-in; script order next to the agent modules; prebuilds.
- Che, Ona, Google: Host and Origin behind their proxies; which folders are kept; whether an idle Huddle keeps them awake.
- A real dev container build: the feature's volume and its owner.
- Safari and Firefox: only Chromium was run against the page.
- A network file system as the kept folder: Huddle's databases, lock and socket there were not tried.
