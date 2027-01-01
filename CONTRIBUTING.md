# Contributing

Huddle aims to stay small and reliable: a change that removes code or eliminates a manual step is usually better than adding a new option. See [DESIGN.md](DESIGN.md) for the architecture overview and [Build and test](#build-and-test) below to run checks locally.

- Keep pull requests focused on one change, with a clear description of what changed and why. CI runs `fmt`, `clippy`, and the test suite on Linux, macOS, and Windows.
- Match the surrounding codebase: plain names, minimal comments, and comments that explain *why* rather than *what*.
- Never change the wire identifiers in `src/net.rs`, `src/team.rs`, or `src/invite.rs`—all peers depend on them.
- Unless you explicitly state otherwise, any contribution intentionally submitted for inclusion in this work (as defined in the Apache-2.0 license) is dual-licensed as MIT OR Apache-2.0, without any additional terms or conditions.

To report a security issue, use private disclosure instead—see [SECURITY.md](SECURITY.md).

## Build and test

```sh
cargo fmt && cargo clippy --all-targets -- -D warnings && cargo test
cargo build && python3 tests/e2e/projects.py    # 3 local peers: project scoping and message filtering
cargo build && python3 tests/e2e/joined.py      # 5 local peers: hosted session, guests, and suggestions
cargo build && python3 tests/e2e/robot.py       # randomized two-person live session (--seed N to replay)
HUDDLE_OLD=/path/to/older/huddle python3 tests/e2e/mixed_session.py  # mixed-version compatibility
cargo build && python3 tests/e2e/doctor.py      # healthy and unhealthy `huddle doctor` checks
cargo build && python3 tests/e2e/install.py     # install.sh against a local mock release (checksums, gh fallback)
cargo build && python3 tests/e2e/hooks.py       # hook setup across five agents and team-link isolation
cargo build && python3 tests/e2e/names.py       # session naming and mail persistence across restarts/machines
cargo build && python3 tests/e2e/reconnect.py   # no duplicate message delivery across reconnects/restarts
cargo build && python3 tests/e2e/open.py        # desktop app entry, binary placement, notifications, uninstall
cargo build && python3 tests/e2e/web.py         # web dashboard in Chromium (Playwright) as host and guest
cargo build && python3 tests/e2e/page_story.py  # end-to-end two-person flow via browser clicks and typing only
cargo build && python3 tests/e2e/page_team.py five  # run a single sub-test (each page_*.py lists its PARTS)
```

On every push CI runs `hooks.py`, `names.py`, `reconnect.py`, `press.py`, `robot.py`, `page_story.py`, `page_start.py first`, `page_truth.py alone` and `page_screens.py`; on `main` it runs every script in `tests/e2e/runs.txt`. The `page_*.py` suites exercise individual areas of the web UI against real daemons (see `docs/page.md` under "Checks"). They require Node.js with Playwright and Chromium (`NODE_PATH=$(npm root -g)`). Each part launches its own browser, so run only a few parts at once.

`web.py` also requires Node.js, `playwright`, and Chromium; set `HUDDLE_WEB_SHOTS=DIR` to save screenshots.

When a test in `grants.py` or `joined.py` fails, it preserves its temporary working directory and prints the path at the end: `output.log` contains full output, each machine directory contains its `daemon.log`, and wire taps sit alongside them. Passing runs clean up automatically (set `HUDDLE_E2E_KEEP=1` to keep the directory).

The remaining scripts in `tests/e2e` test or benchmark individual features; see the header comment in each script for prerequisites and usage. Full macOS and Windows e2e coverage is not yet in place.
