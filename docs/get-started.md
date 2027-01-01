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

**2. Start a session (you).** `huddle page` opens your Huddle page (on a computer with a desktop the install script
already did). Type your name and press "Start a session". One sentence says what will happen, and each part of it can
be changed: the folder Claude Code works in (a git repository; the page asks for its address where it has none),
whether the person you invite can "write to Claude too" or "only watch", and whether they are "on my network" or
somewhere else (then: over your VPN or your own relay). Press "Start, and get the invitation", and type the code the
page shows into the window Huddle opens. That one window covers everything: it connects Claude Code, makes a team and
a project for the folder's repository, starts Claude Code there, and lets one person in.

**3. Send the invitation (you).** Under your line in the session, press "Copy the invitation" and send it to your friend
privately. It works once, for a day, and only into this session. Whoever opens it first is the one who comes in, so
send it where only your friend reads. "Take it back" ends it at once.

**4. Come in (your friend).** They install Huddle, run `huddle page`, press "Open an invitation" and paste what you sent.
The page says who invites them, into what, and what you will see of them. "Join as <name>" brings them into the
session, from its first turn. They need no code, no window, and no Claude Code of their own.

**5. Work.** Both of you have a box to write in. What you send goes to Claude in the order it was sent; "Next" shows
what waits, and "Take it out" takes yours out again. Claude Code's permission requests come only to you ("Allow
once"). The band under your friend's name says how far they reach: "Sees" stops their writing and their running turn
at once, and "Writes to Claude" gives it back. "Leave" takes them out and keeps what they saw; "End session", then
"End it", stops Claude Code. To go on alone in a terminal afterwards, run `claude --continue` in that folder: every
turn is there.

**6. Check that it is really them, before you trust them with more.** Press "Check that this is <name>": the same twelve
words open on both pages. Read them to each other by voice; if they match, press "They all match". Only after this can
someone be let into other sessions, or allow what an agent asks to do in your place.

**More people, more projects.** "Invite someone else" makes another invitation into the same session. For a team that
works together every day, "Team" and "Project" at the top hold the rest: a link that lets people into the team, which
repositories a project shares and with whom, and what waits for whom. Only sessions in a project's repositories are
shared, only with its people. "Start a team without a session" on the first page starts there instead. To share a Claude
Code session you already have open, type `/exit` in it, run `huddle page` again, and press "Go live" on it.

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
