# Get started

Two people, each on their own computer, from nothing to one Claude Code session they both work in. The words in
quotes are the page's buttons. Every step here was walked on Linux, two people on one computer
([two-person-test.md](two-person-test.md) has what is still to try on two).

**What each of you needs**

- **A way for the two computers to reach each other.** On the same network (one office, one home Wi-Fi) nothing more
  is needed. From two places, both of you turn on the same VPN, such as [Tailscale](https://tailscale.com), before
  you start, or the team gets a relay of its own ([How it works](manual.md#how-it-works)). Huddle uses no public relay and no
  public server, so without one of these two computers in two homes do not find each other.
- **The program**, with the install script below: macOS, Linux and Windows. Both of you take the same version.
- **A browser** for the Huddle page, and on Linux zenity or kdialog, which show Huddle's confirmation windows.
- **Claude Code**, installed and signed in, on the computer of whoever runs the session. The other person needs it
  only for sessions of their own.

**1. Install (both).** The script picks the archive for your computer, checks its checksum, and puts
`huddle` in `~/.local/bin` (Windows: `%LOCALAPPDATA%\Programs\huddle`), with no administrator rights. Read it, then
run it:

```sh
curl -fsSLO https://raw.githubusercontent.com/0xfauzi/huddle/main/install.sh
sh install.sh                # the latest release; or name one: sh install.sh v0.1.0
```

```powershell
Invoke-WebRequest https://raw.githubusercontent.com/0xfauzi/huddle/main/install.ps1 -OutFile install.ps1
powershell -ExecutionPolicy Bypass -File install.ps1            # or -Version v0.1.0
```

To build it yourself instead you need git and Rust 1.85 or later (from https://rustup.rs; on a Mac it asks for Apple's
command line tools, on Windows for Microsoft's C++ build tools). The build took about 11 minutes on a 4-core Linux
computer:

```sh
git clone https://github.com/0xfauzi/huddle && cd huddle
cargo install --locked --path . && huddle page
```

`cargo install` puts `huddle` in `~/.cargo/bin`, which rustup put on your PATH. If someone gives you the archive for
your computer (`huddle-<target>.tar.gz` and its `.sha256`, or the zip of a build's artifact from the repository's
Actions page), `sh install.sh --file huddle-<target>.tar.gz` checks it and installs it the same way. Builds are not
signed: docs/two-person-test.md, step 0, says what macOS and Windows may show the first time. install.ps1 is run by
the release build on GitHub's Windows machines; nobody has yet used Huddle on a Windows desktop.

**2. Start the team (you).** `huddle page` opens your Huddle page (on a computer with a desktop the install script
already did). Type your name, press "Start a team", name it, and choose how its computers connect: "We use a VPN,
such as Tailscale", or "None yet" on one network. Press "Connect Claude Code" and type the code the page shows into
the window Huddle opens. Then "Copy the link" (or `huddle link` in a terminal) and send it to your friend privately:
anyone with it can join.

**3. Your friend joins.** They install Huddle, run `huddle page`, type their name, press "Join a team", paste the link
(the whole `huddle join hd1-...` line is fine), and press "Join <team> as <name>". "Connect your agents" connects
their own Claude Code.

**4. A project (you).** Press "Make a project", name it, and type the repository the way its remote names it
(`owner/name`; a GitHub address works too). Press your friend's name under People and confirm in the window. Only
sessions in that repository are shared, and only with the people in the project.

**5. Compare words (both, by voice).** You: "Team", press your friend's name, "Compare words". Your friend: "Compare
words with <you>" on their page. Read the 12 words to each other; if they match, both press "They all match" and type
the code into the window. Nobody can be given a right over a session before this.

**6. Work in one session (you, then your friend).** In the project, press your friend's name at the top and, beside
"Watch your sessions in full", "Allow for 1 hour" (a window). Then "Start a session" (or "Start it" under "New
session"), type the folder of your clone the first time, and press "Start in <folder>" (a window): Huddle starts Claude
Code there, live from the start. To share a Claude Code session you already have open instead, type `/exit` in it,
run `huddle page` again, and press "Go live" on it.

Your friend presses "Open <project>" (if their page still shows the team), "Join" on the session, then "Open". What
they type is a suggestion: it waits on your page with "Send <friend>'s to Claude" and "Not now". "Let drive" (a window)
offers them the wheel, and once they press "Take it" they drive: their prompts then go in by themselves, and Claude
Code's permission requests still come only to you ("Allow once"). "Take back" makes you the driver again at once and
stops their running turn. "Leave" takes them out; "End session", then "End it", stops Claude Code. To go on alone in a
terminal afterwards, run `claude --continue` in that folder: every turn is there.

"Write to ..." beside a person sends them a message that shows on their page.

**The next day.** `huddle page` starts Huddle again where the computer has no login service (`huddle doctor` says),
and the team, projects and sessions are where you left them. A live session ends when Huddle stops (a restart,
`huddle stop`): its turns are kept, and "Go live" on it starts it again.

**Update.** Install again the same way (the script, `--file`, or `git pull` and the same `cargo install` line), then
`huddle stop`: the running Huddle goes on with the earlier copy until it stops, and the next `huddle` command or page
starts the new one. `huddle doctor` says when the running one is the earlier copy. Nothing updates itself.

**In a remote developer workspace** (a dev container, GitHub Codespaces, Coder, a server over SSH), the workspace's
start hook runs `huddle up`, which keeps Huddle's state where the workspace keeps files and starts it in the
background; you open the page through a forwarded port, and confirm trust on a computer of yours with a screen.
[workspaces.md](workspaces.md) has the steps for each product, the dev container feature
(`deploy/devcontainer/huddle`) and the Coder module (`deploy/coder`).

Everything the page does has a command too: [manual.md](manual.md#from-a-terminal).
