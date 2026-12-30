# Contributing

Huddle tries to stay small and to just work: a change that removes code or a step is worth more than a new
option. [DESIGN.md](DESIGN.md) explains how the pieces fit, and [Build and test](#build-and-test) below
says how to try a change.

- One change per pull request, saying what it changes and why. CI runs fmt, clippy and the tests on Linux, macOS and
  Windows.
- Match the code around you: plain names, few comments, and comments that say why.
- Never change the wire identifiers in `src/net.rs`, `src/team.rs` and `src/invite.rs`: every peer speaks them.
- Unless you explicitly state otherwise, any contribution intentionally submitted for inclusion in the work by you,
  as defined in the Apache-2.0 license, shall be dual licensed as MIT OR Apache-2.0, without any additional terms or
  conditions.

Security issues go through private reporting instead: see [SECURITY.md](SECURITY.md).

## Build and test

```sh
cargo fmt && cargo clippy --all-targets -- -D warnings && cargo test
cargo build && python3 tests/e2e/projects.py   # three machines on one box: what each is told, who can message whom
cargo build && python3 tests/e2e/joined.py      # five machines on one box: a hosted session, guests, suggestions
cargo build && python3 tests/e2e/robot.py       # uses a live session as two people, in a new order each time; --seed N repeats one
HUDDLE_OLD=/path/to/older/huddle python3 tests/e2e/mixed_session.py    # two friends, one of whom has not updated yet
cargo build && python3 tests/e2e/doctor.py      # two machines on one box: what doctor says, healthy and not
cargo build && python3 tests/e2e/install.py     # install.sh against a local stand-in release: checksums, gh fallback
cargo build && python3 tests/e2e/hooks.py     # hooks and setup of five agents, the team link kept out of what agents read
cargo build && python3 tests/e2e/names.py     # a session keeps its name and mail across restarts and computers
cargo build && python3 tests/e2e/reconnect.py # a reconnect or a restart never delivers a message twice
cargo build && python3 tests/e2e/open.py        # the app entry, the program's fixed place, the message, take off
cargo build && python3 tests/e2e/web.py         # the page in Chromium (Playwright), as host and guest, and its server
cargo build && python3 tests/e2e/page_story.py  # the whole story in the page: two people, clicks and typing only
cargo build && python3 tests/e2e/page_team.py five   # one part of one area of the page (each page_*.py lists its PARTS)
```

CI runs `hooks.py`, `names.py` and `reconnect.py`. The `page_*.py` scripts use the page as people do, against real
daemons, one area each; docs/page.md, "Checks", lists them. They need Node.js with Playwright and its Chromium
(`NODE_PATH=$(npm root -g)`), and each part opens a browser of its own, so run a few parts at a time.

`web.py` needs Node.js with the `playwright` package and its Chromium installed; `HUDDLE_WEB_SHOTS=DIR` keeps its
screenshots.

When a check in `grants.py` or `joined.py` fails, the script keeps its working folder and prints its path last:
`output.log` holds all it printed, each machine's folder its full `daemon.log`, and the wire taps are beside them.
When every check passes the folder is removed (`HUDDLE_E2E_KEEP=1` keeps it).

The other scripts in `tests/e2e` each check or measure one feature; the top of each says what it needs and how to
run it. macOS and Windows builds are not yet checked.
