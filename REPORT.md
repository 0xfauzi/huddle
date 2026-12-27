# First day: a stranger installs Huddle and uses it with a friend

Branch with the fixes: `claude/first-day` (based on main, with `claude/fix-five` merged). Nothing here is on main
until the owner merges it. No tag and no release were made.

## What the owner types

There is no release yet, so a friend without Rust cannot use the one-line install today. Two ways exist; the
second needs the owner's decision.

**A. Today, on a computer with git and Rust 1.85 or later** (https://rustup.rs; a Mac asks for Apple's command line
tools, Windows for Microsoft's C++ build tools). Measured: 11 min 04 s for the build on a 4-core Linux computer.

```sh
git clone -b claude/first-day https://github.com/0xfauzi/huddle && cd huddle
cargo install --locked --path . && huddle page
```

(`-b claude/first-day` gets the fixes in this report; after a merge, leave it out.)

On the page: type your name, "Start a team", name it, choose "We use a VPN, such as Tailscale" (or "None yet" if
both computers are on one network), "Connect Claude Code" and type the code into the window, then "Copy the link".

**B. For a friend without Rust: publish a release** (owner's decision, not done):

```sh
git tag v0.1.0 && git push origin v0.1.0
```

The release workflow builds six archives and makes a draft release; the owner presses "Publish release" on GitHub.
After that, the install is:

```sh
curl -fsSLO https://raw.githubusercontent.com/0xfauzi/huddle/main/install.sh
sh install.sh
```

Before a release, a friend can also install a build artifact: on the repository's Actions page, a run of
"release" (it can be started by hand on a branch) has one artifact per computer; a signed-in GitHub user downloads
the zip, and `sh install.sh --file huddle-<target>.zip` (from this branch) checks its checksum and installs it. Walk
2 installed this way, from a local archive of the same layout.

## The words to send a friend

> Huddle lets us work in one Claude Code session together. Both of us need to be on the same network or turn on
> Tailscale first (Huddle uses no public server, so two homes need it).
>
> 1. Install Huddle: [the two lines from A above, or after a release the two curl/sh lines].
> 2. On Linux, install zenity (`sudo apt install zenity`): Huddle asks you to confirm things in a small window.
> 3. Run `huddle page`, type your name, press "Join a team", paste this, and press "Join friends as <your name>":
>    `huddle join hd1-...` (the link from "Copy the link"; keep it private: anyone with it can join).
> 4. When I call, press "Compare words with <me>" and we read the 12 words to each other.
> 5. When I start a session, press "Join" on it, then "Open". What you type is a suggestion I send on, until I
>    press "Let drive".

Every step of this was done in walk 2, on one Linux computer with two separate homes (two people, two daemons,
talking over iroh on the local network).

## What was done

1. Walk 1, as a stranger, reading only README.md on main, word by word. 15 problems (R1 to R15 below).
2. Fixes, worst first (commits on `claude/first-day`):
   - README "Get started" rewritten as one path for two people: what each computer needs (a VPN or relay for two
     places, the program, a browser plus zenity, Claude Code), install, start, join, project, compare words, one
     live session, the next day, update, uninstall. Every button name is what the page shows.
   - The start page now says plainly that computers in two places connect only through a VPN or the team's own
     relay (it said "Most computers reach each other directly").
   - `install.sh --file` installs an archive at hand (a `.tar.gz` with its `.sha256`, or an artifact zip),
     checksum checked; it says when it replaced a running copy; the source build line uses `--locked`. tests/e2e/install.py: 31/31.
   - `huddle doctor` says when the daemon still runs the copy from before an update ("run `huddle stop`"), and no
     longer asks for a login service where none can be installed (it went round in a loop with `huddle setup`).
   - docs/two-person-test.md: step 1 had no team name; a false claim about a gh fallback removed; a section on
     installing an artifact without a release.
   - The tests that `claude/fix-five` broke by making "hold" the default for what teammates write (17 unit tests
     on all three systems and 9 checks of tests/e2e/reconnect.py) now state the rule they assume. 934 unit tests
     and reconnect.py 42/42 pass here.
3. Walk 2, from nothing, as two people, with the new README and a program installed by `sh install.sh --file`,
   looking at every screen: 17:41 to 17:50 from install to uninstall. Every step passed (below).
4. The release workflow was started by hand on this branch (run 52145423975): Linux x86_64 and aarch64 (musl) and
   Windows x86_64 and aarch64 and macOS aarch64 built. macOS x86_64 never got a runner from GitHub ("not acquired
   by Runner ... even after multiple attempts"), so it is unproven, not broken.
5. CI on 00c00c2 (run 52149244620): test on Ubuntu and Windows and the e2e job passed. The macOS test job was still
   running at 18:32 UTC; the earlier macOS run failed only on the 17 tests that commit fixes.

## What works, and how it was seen (walk 2)

- Team start with the VPN choice; "Copy the link" puts just `hd1-...` on the clipboard; the friend joined 10 s after
  pasting; both connected Claude Code (a window with a 4-character code each time).
- Project, adding the friend, "Compare words" on both pages, "They all match".
- "Allow for 1 hour" on the friend's chip (the first click did not register; the second opened the window).
- "Start a session", folder typed once, "Start in ~/code/demo": Claude Code runs live from the start (shot 2).
- Friend "Join", "Open": the host's prompt and the reply showed on both pages. The friend's suggestion waited with
  "Send to Claude"; Claude Code's permission request showed to the friend as "Only alice can answer" (shot 3);
  "Allow once" on the host; calc.py changed and both pages showed it.
- "Let drive": the friend's prompts went in by themselves. A background command in the friend's turn was refused
  by Huddle with a plain reason. "Take back" stopped the friend's turn at once (shot 4).
- "Write to" each way; "Leave"; "End session" (shot 5); `claude --continue` in the folder remembered the first
  prompt.
- The next day: `huddle stop` on both, then `huddle page`: reconnected at once, team and project as left.
- Update with a newer archive: doctor said PROBLEM (old copy running), `huddle stop`, doctor ok.
- Uninstall (`huddle leave && huddle setup --remove && huddle stop && rm -rf ~/.huddle`, then remove the binary):
  no daemon left, nothing of Huddle left in Claude Code's settings, ~/.huddle gone.

## What does not work yet (not fixed)

- R8: in walk 1 (older forward-mode hosting), the host's own page said "No file changed" after an edit that the
  guest's page showed. Not seen in live mode in walk 2.
- R9: an open page did not show "Go live" for a session after `/exit` until the page was opened again.
- R10: in walk 1, after going live on an open session, turn 2 was attributed "alice (no prompt kept)" instead of the
  guest. In walk 2 (live from the start) attribution was right.
- R11: a guest's page after "Leave" on a live session shows forward-mode words ("copies into Claude Code what alice
  wants", src/web/follow.js around lines 359 and 365).
- The start page heading is "How <team> connects.": with a team called "friends" it reads "How friends connects."
  (shot 1).
- Smaller: "What Claude said" shows only a reply's first line; "Compare words" moves to the Team page; "Time limit:
  120000 ms" is shown raw; "service: removed the login service" is printed when none was installed; the friend's
  leaving the team asks no confirmation; the confirmation window is wider than a 1600 px screen without a window
  manager; the first run of the daemon made Claude Code write ~/.claude/policy-limits.json.
- Two ways to share a session remain (host with `! huddle turn` and live); the README now teaches only live.

## What was not tried

- Two real computers, two networks, Tailscale or a team relay. Both walks were one Linux computer, two homes.
- macOS and Windows at all. install.ps1 has never been run. Unsigned builds: what Gatekeeper and SmartScreen show
  is only described, not seen.
- Installing Rust with rustup (the proxy here refuses sh.rustup.rs); the 11-minute build used Rust already present.
- Downloading a real artifact zip from GitHub (its storage host is refused here); `--file` was tested with a zip of
  the same layout.
- A published release and `sh install.sh` without arguments against it.

## Times measured (walk 1, main README)

install.sh 0.5 s (says there is no release); clone 1.5 s; release build 11 min 04 s (4 CPUs); team start about
1 min; join 10 s after pasting; project about 1 min; compare words about 1 min; first read to uninstall about 32 min.
Walk 2 with the new README and an archive: 9 min from install to uninstall.

## Screenshots

In `shots/`, 1400 px wide (the walks ran at 1400 by 900, not 1440; there was no time to take them again):
1 the start page's connection choice, 2 a live session started, 3 the guest seeing the permission request only the
host can answer, 4 the host after taking back, 5 the ended session.
