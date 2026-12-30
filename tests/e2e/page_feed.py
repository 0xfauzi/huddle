"""The project day's account and what is true now (issues 30 and 32, `src/web/feed.js`, `src/daemon/web/feed.rs`),
used as two people would, against two real daemons and a browser.

    cargo build && NODE_PATH=$(npm root -g) python3 tests/e2e/page_feed.py

alice and bob, each with a HOME and HUDDLE_HOME of their own, in project web (acme/web). Everything bob's and alice's
agents do is told through their hooks (`huddle hook`), as at work; alice's page is driven by clicks and the wheel in
tests/e2e/page_feed_browser.js, which runs the hooks itself at each step. It checks:
- nothing yet: the account and Now say so; only bob's mailbox: Now says a mailbox tells no work;
- bob's session reaches alice's account and Now, with its source; his prompts, and his session in a repository no
  project of theirs lists, never do;
- alice's own prompt is a line with its words, and the line opens that turn;
- the account follows the newest; scrolled up it holds still and counts what is new; "Go to them" goes there;
- narrowing to one person, a repository, a branch (one not known here is said as not known, never guessed) and a file,
  each offered only where there is more than one; nothing that matches is said as that, and one press shows all again;
- a lost link to Huddle: no line twice, time order, the gap said as a gap;
- bob's computer away: Now says so.
"""
import json, os, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from page_day import World, team, project, keep, finish  # noqa: E402
from page_story import BIN, ROOT, Step  # noqa: E402


def main():
    W = World("feed", {"alice": "mbp", "bob": "xps"})
    failed = False
    try:
        team(W, ["alice", "bob"])
        project(W, "alice", "web", ["acme/web", "acme/docs"], ["bob"])
        dirs = {"alice": W.checkout("alice", "web"), "bob": W.checkout("bob", "web"),
                "bob_other": W.checkout("bob", "other"),
                "alice_docs": W.checkout("alice", "docs")}
        keep(W, wait=False)
        json.dump(dirs, open(os.path.join(W.D, "dirs.json"), "w"))
        env = dict(os.environ, HUDDLE_BIN=BIN,
                   NODE_PATH=subprocess.run(["npm", "root", "-g"], capture_output=True, text=True).stdout.strip())
        out = subprocess.run(["node", os.path.join(ROOT, "tests/e2e/page_feed_browser.js"),
                              os.path.join(W.D, "world.json"), os.path.join(W.D, "dirs.json"), W.D],
                             env=env, capture_output=True, text=True, timeout=300)
        print(out.stdout[-6000:], out.stderr[-3000:], flush=True)
        if out.returncode or "FAIL" in out.stdout:
            raise Step("the browser part failed")
    except Step as e:
        print("STEP FAILED:", e, flush=True)
        failed = True
    finally:
        finish(W)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
