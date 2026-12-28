"""The project day's clock and its room, against real daemons (issues 27 and 28): what the day shows when it is narrowed,
zoomed and moved, and how its words use the width that is there.

    python3 tests/e2e/timeline.py --keep crowd       build the world, print world.json, keep it until <dir>/stop exists
    python3 tests/e2e/timeline.py                    build the sparse world and go through the main path (under a minute
                                                     of browser time)

Worlds, made as page_day.py makes its worlds: people each with a HOME and HUDDLE_HOME of their own, every session told
by its agent's hooks (`huddle hook`) at the world's times (tests/e2e/day_clock.c moves the clock), nothing written into
a store.
- sparse: alice and bob, project web, three sessions: an eight-hour one of bob's, one of a single minute of alice's in
  the afternoon, and one of alice's that runs now.
- crowd: twenty people in project core, twelve sessions today from 07:40 to now, long names and long first prompts,
  one session of a minute beside one of eight hours, a message between two sessions.
"""
import json, os, subprocess, sys, time

# The worlds' sessions run from 08:00 to 16:00 of today, so the people live where it is about 18:00 now: just after
# midnight "today" has no afternoon yet.
_ahead = 18 - time.gmtime().tm_hour
_ahead -= 24 if _ahead > 14 else 0
os.environ["TZ"] = f"Etc/GMT{-_ahead:+d}"
time.tzset()

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_day  # noqa: E402
from page_day import World, Session, team, project, keep, finish  # noqa: E402
from page_story import BIN, ROOT, Step  # noqa: E402

CROWD = ["alice", "bob", "carol", "dan", "eve", "fay", "gus", "hana", "ivan", "jo", "kai", "lena", "mo", "nia",
         "omar", "pia", "quinn", "rosa", "sam", "tariq"]


def sparse(W):
    team(W, ["alice", "bob"])
    project(W, "alice", "web", ["acme/web"], ["bob"])
    W.at(8, 2)
    b = Session(W, "bob", "codex", "t-bob-long", "web").start().prompt("move the image pipeline to the new queue")
    for hh in range(8, 16):
        W.at(hh, 30)
        b.edit(f"src/queue/step{hh}.ts").stop()
        if hh == 14:
            W.at(14, 41)
            a = Session(W, "alice", "claude-code", "t-alice-min", "web", "typo").start().prompt(
                "fix the typo in the footer")
            a.edit("src/footer.tsx")
            W.at(14, 42)
            a.stop().end()
    W.at(16, 10)
    b.edit("src/queue/done.ts").stop().end()
    now = page_day.real_ms() - W.today
    hh, mm = divmod(now // 60000 - 25, 60)
    W.at(hh, mm)
    c = Session(W, "alice", "claude-code", "t-alice-now", "web", "checkout").start().prompt(
        "the checkout button stays grey after the card is accepted")
    c.edit("src/checkout/button.tsx").stop()
    W.real_time()
    c.prompt("and the spinner too").edit("src/checkout/spinner.tsx")
    return {}


def crowd(W):
    team(W, CROWD)
    project(W, "alice", "core", ["acme/core"], CROWD[1:])
    plan = [  # who, agent, start, end (None: runs on), name, first prompt, files
        ("bob", "codex", (7, 40), (15, 50), "ingest-rewrite",
         "rewrite the ingest workers so that a slow partition never holds back the others, and keep the metrics names",
         ["src/ingest/worker.rs", "src/ingest/partition.rs", "src/metrics/names.rs"]),
        ("carol", "claude-code", (8, 15), (9, 5), "flaky-login-test", "find why the login test fails one run in ten",
         ["tests/login.spec.ts"]),
        ("dan", "gemini", (9, 0), (9, 1), "bump", "bump the lockfile", ["Cargo.lock"]),
        ("eve", "opencode", (9, 30), (12, 10), "billing-export-csv-for-the-finance-team-quarterly-close",
         "the finance team needs the quarterly export as CSV with one row per invoice line and the tax split out",
         ["src/billing/export.rs", "src/billing/tax.rs"]),
        ("fay", "claude-code", (10, 5), (11, 40), "docs-onboarding", "write the onboarding guide for new contributors",
         ["docs/onboarding.md", "README.md"]),
        ("gus", "cursor", (11, 0), (13, 20), "search-ranking", "rank exact title matches above body matches",
         ["src/search/rank.rs"]),
        ("hana", "codex", (12, 30), (12, 31), "hotfix-null", "null check in the invoice view", ["src/billing/view.rs"]),
        ("ivan", "claude-code", (13, 0), None, "migrate-postgres-16",
         "plan and run the move to Postgres 16 on staging, one table group at a time, and stop at the first error",
         ["migrations/0042_pg16.sql", "ops/staging.toml"]),
        ("jo", "copilot", (14, 10), (15, 0), "a11y-forms", "every form field gets a label a screen reader reads",
         ["src/ui/form.tsx"]),
        ("kai", "gemini", (15, 20), None, "rate-limits", "per-team rate limits on the public API",
         ["src/api/limits.rs", "src/ingest/partition.rs"]),
        ("lena", "opencode", (16, 0), (16, 1), "typo", "typo in the 404 page", ["src/ui/404.tsx"]),
        ("alice", "claude-code", None, None, "review-queue", "review what changed in the ingest workers today",
         ["src/ingest/worker.rs"]),
    ]
    now = page_day.real_ms() - W.today
    rows = sorted(plan, key=lambda r: (r[2] or divmod(now // 60000 - 20, 60)))
    live = {}
    events = []
    for who, agent, start, end, name, prompt, files in rows:
        st = start or divmod(now // 60000 - 20, 60)
        events.append((st, "start", (who, agent, name, prompt, files)))
        if end:
            events.append((end, "end", name))
        # work at a few moments between start and end
        e = end or divmod(now // 60000 - 2, 60)
        a, b = st[0] * 60 + st[1], e[0] * 60 + e[1]
        for k in range(1, 4):
            t = a + (b - a) * k // 4
            if a < t < b:
                events.append((divmod(t, 60), "work", name))
    events.sort(key=lambda x: (x[0], {"start": 0, "work": 1, "end": 2}[x[1]]))
    for (hh, mm), kind, arg in events:
        W.at(hh, mm)
        if kind == "start":
            who, agent, name, prompt, files = arg
            s = Session(W, who, agent, f"t-{name}", "core", name).start().prompt(prompt)
            s.edit(files[0]).stop()
            live[name] = (s, files)
        elif kind == "work":
            s, files = live[arg]
            s.prompt("go on").edit(*files[1:] or files).stop()
        else:
            s, files = live[arg]
            s.stop().end()
    W.real_time()
    ivan = live["migrate-postgres-16"][0]
    ivan.send("kai", "the limits table moves to its own schema at 17:00, hold your migration until then")
    return {}


if __name__ == "__main__":
    args = sys.argv[1:]
    if args and args[0] == "--keep":
        name = args[1]
        W = World(name, {"crowd": {p: f"pc-{p}" for p in CROWD}}.get(name, {"alice": "mbp", "bob": "xps"}))
        try:
            {"crowd": crowd, "sparse": sparse}[name](W)
            keep(W)
        except Step as e:
            print("STEP FAILED:", e, flush=True)
            keep(W)
        finally:
            finish(W)
    else:
        W = World("sparse", {"alice": "mbp", "bob": "xps"})
        failed = False
        try:
            sparse(W)
            keep(W, wait=False)
            env = dict(os.environ, HUDDLE_BIN=BIN,
                       NODE_PATH=subprocess.run(["npm", "root", "-g"], capture_output=True, text=True).stdout.strip())
            out = subprocess.run(["node", os.path.join(ROOT, "tests/e2e/timeline_browser.js"),
                                  os.path.join(W.D, "world.json"), "alice", W.D], env=env, capture_output=True,
                                 text=True, timeout=240)
            print(out.stdout[-3000:], out.stderr[-2000:], flush=True)
            if out.returncode:
                raise Step("the browser part failed")
        except Step as e:
            print("STEP FAILED:", e, flush=True)
            failed = True
        finally:
            finish(W)
        sys.exit(1 if failed else 0)
