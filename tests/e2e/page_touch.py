"""A team of five with long names, long project and session titles, used with a finger at 400 px and in dark mode
(lane "messages", round of use). Builds the world the way page_r_team.py builds "five" (agents' hooks, `huddle send`
from a session's shell, Huddle's window for every right, a live session started from the page), on the world's own
clock, and keeps it running so that a person can use every screen of the page on it by touch.

    python3 tests/e2e/page_touch.py up        builds the world in /tmp/rt-touch and keeps it running (touch stop)

What the world holds at its end (14:20 on the world's clock):
- alexandra-montgomery-whitfield hosts retry-timeouts-of-gateway-client, a live session in the project
  payments-gateway-reconciliation; bartholomew-okonkwo-lindqvist joined at 09:40 and drove twice; carolina-
  fitzgerald-nakamura may watch it in full but has not joined: carolina joins, by touch, from the page of carolina’s own computer.
- danielle-van-der-berghe-osei's Codex wrote to the live session; the host holds that message (it waits for the host);
  danielle went away at 11:41.
- elijah-santiago-castellanos works alone and wrote too; that one was passed on.
- 12 days before today, by hooks.
"""
import json, os, random, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_r_team as R  # noqa: E402
from page_r_team import TeamWorld, Solo, Live, init, join, verify, checkout, hold, go  # noqa: E402
from page_story import Step, until  # noqa: E402

NAMES = {"alice": "alexandra-montgomery-whitfield", "bob": "bartholomew-okonkwo-lindqvist",
         "carol": "carolina-fitzgerald-nakamura", "dana": "danielle-van-der-berghe-osei",
         "eli": "elijah-santiago-castellanos"}
MACHINES = {"alice": "alexandras-macbook-pro-16", "bob": "bartholomew-thinkpad-x1-carbon",
            "carol": "carolina-linux-workstation", "dana": "danielle-desktop-tower", "eli": "elijah-framework-13"}
PROJECT, REPO = "payments-gateway-reconciliation", "payments-gateway"


class LongWorld(TeamWorld):
    def __init__(self, name, people):
        super().__init__(name, people)
        self.person = dict(NAMES)


class LongLive(Live):
    def grant(self, who, right, minutes):
        pg = self.W.page(self.host)
        r = pg.post("/api/grant", {"to": self.W.person[who], "right": right, "project": PROJECT, "minutes": minutes})
        out = pg.window(r)
        if (out or {}).get("state") != "confirmed":
            raise Step(f"{self.host} could not give {who} {right}: {r} {out}")


def history(W, rnd):
    """The days before today, by hooks, in checkouts of the repository (page_r_team's history, in this repository)."""
    for d in range(-12, 0):
        wd = time.gmtime((W.today + d * R.DAY) / 1000).tm_wday
        plan = []
        for who, rate in (("alice", .8), ("bob", .75), ("carol", .6), ("dana", .8), ("eli", .7)):
            if rnd.random() < (0.08 if wd >= 5 else rate):
                plan.append(((8 + rnd.randint(0, 3)) * 60 + rnd.randint(0, 59), who, rnd.randint(70, 360)))
        evs = sorted([(s, "start", w) for s, w, sp in plan] + [(s + sp, "end", w) for s, w, sp in plan])
        for t, kind, who in evs:
            W.at(t // 60, t % 60, day=d)
            sid = f"h{d}-{who}"
            cwd = checkout(W, who, REPO, REPO)
            p = lambda n, **k: {"session_id": sid, "cwd": cwd, "hook_event_name": n, **k}
            if kind == "start":
                W.hook(who, "claude-code", "session-start", p("SessionStart", source="startup"))
                W.hook(who, "claude-code", "user-prompt-submit", p("UserPromptSubmit", prompt="go on"))
            W.hook(who, "claude-code", "post-tool-use", p("PostToolUse", tool_name="Edit", tool_input={
                "file_path": os.path.join(cwd, "src/lib.rs"), "old_string": "x", "new_string": "y"}))
            if kind == "end":
                W.hook(who, "claude-code", "stop", p("Stop"))
                W.hook(who, "claude-code", "session-end", p("SessionEnd", reason="exit"))
        print(f"day {d}: {len(plan)} sessions", flush=True)


def long5(W):
    rnd = random.Random(7)
    W.at(9, 0, day=-30)
    link = init(W, "alice")
    W.setup("alice")
    W.in_terminal("alice", "project", "create", PROJECT, "--repo", f"acme/{REPO}")
    for who, d in (("bob", -28), ("carol", -25), ("dana", -20), ("eli", -10)):
        W.at(10, 3, day=d)
        join(W, who, link)
        W.setup(who)
        W.in_terminal("alice", "project", "add", PROJECT, W.person[who])
        if not until(lambda: PROJECT in W.cli(who, "project"), 30):
            raise Step(f"{who} is not in {PROJECT}")
        if who != "eli":
            verify(W, "alice", who)
        print(f"{who} joined on day {d}", flush=True)
    history(W, rnd)

    go(W, 8, 12)
    hold(W, "alice")
    W.busy = []
    S = lambda who, agent, sid, name, doing=None: Solo(W, who, agent, sid, name, REPO, doing)
    led = S("bob", "claude-code", "t-bob-ledger", "export-the-quarterly-ledger-as-csv-for-finance").start().prompt(
        "Export the quarterly ledger as CSV, one row per settled payment, with the currency and the fee in their "
        "own columns, so that finance can open it in a spreadsheet without cleaning it first.")
    W.busy.append((led, "src/ledger.rs"))
    go(W, 8, 34)
    fl = S("carol", "claude-code", "t-carol-flaky", "why-the-checkout-integration-test-fails-on-mondays").start()
    fl.prompt("why does it fail")
    W.busy.append((fl, "tests/checkout.rs"))
    go(W, 8, 50)
    ref = S("dana", "codex", "t-dana-refund", "one-refund-email-per-refund-not-per-line-item",
            doing="Send one email per refund, not per item.").start().prompt("one email per refund")
    W.busy.append((ref, "src/refund.rs"))
    go(W, 9, 4)
    L = LongLive(W, "alice", checkout(W, "alice", "retry-timeouts-of-gateway-client", REPO))
    L.prompt("Make 409 final, and add a test that fails without the change.")
    L.edit("src/retry.rs")
    W.busy.append((L, "src/retry.rs"))
    go(W, 9, 31)
    led.edit("src/csv.rs").stop().end()
    W.busy.remove((led, "src/ledger.rs"))
    go(W, 9, 38)
    L.grant("bob", "watch-full", 480)
    go(W, 9, 40)
    L.join("bob")
    go(W, 10, 2)
    fl.edit("tests/checkout.rs").stop().end()
    W.busy.remove((fl, "tests/checkout.rs"))
    go(W, 10, 5)
    print(ref.send(W.person["alice"] + "/" + L.label, "refund-emails changes src/config.rs too: the retry limit there "
                   "is read by the refund job. Keep the name RETRY_LIMIT or tell me."), flush=True)
    go(W, 10, 10)
    L.grant("carol", "watch-full", 480)
    go(W, 10, 20)
    L.prompt("Show me every place that retries on 409.")
    L.edit("src/client.rs")
    go(W, 11, 0)
    L.grant("bob", "drive", 6 * 60)
    go(W, 11, 2)
    L.pass_to("bob")
    L.guest("bob", "Keep the backoff, but stop after a 409.")
    go(W, 11, 5)
    ref.edit("src/config.rs")
    L.edit("src/config.rs")
    go(W, 11, 30)
    L.guest("bob", "Add the test for the second retry.")
    go(W, 11, 40)
    ref.edit("src/refund.rs").stop().end()
    W.busy.remove((ref, "src/refund.rs"))
    go(W, 11, 41)
    W.cli("dana", "stop")
    go(W, 11, 48)
    L.take()
    L.prompt("Name the constant RETRY_LIMIT, as danielle asked.")
    go(W, 11, 50)
    ci = S("eli", "claude-code", "t-eli-ci", "cache-the-cargo-registry-between-ci-runs",
           doing="Cache the cargo registry between CI runs.").start().prompt("cache the registry")
    W.busy.append((ci, ".github/workflows/ci.yml"))
    go(W, 12, 40)
    L.prompt("Run the tests and show what failed.")
    go(W, 13, 5)
    L.prompt("Fix the failing test, then stop.")
    L.edit("src/retry.rs")
    go(W, 13, 25)
    L.pass_to("bob")
    L.guest("bob", "Write the changelog line for the 409 change.")
    go(W, 13, 50)
    print(ci.send(W.person["alice"] + "/" + L.label, "faster-ci caches target/ now: a clean build of retry-timeouts "
                  "takes 40 s less. Nothing to do."), flush=True)
    go(W, 13, 52)
    L.guest("bob", "Squash the commits into one.")
    go(W, 14, 6)
    L.take()
    pg = W.page("alice")
    held = until(lambda: [m for m in pg.get("/api/write/held").get("held", [])
                          if m.get("from_person") == W.person["eli"]] or None, 30) or []
    for m in held:
        pg.window(pg.post("/api/write/held", {"pass": True, "ids": [m["id"]]}))
    go(W, 14, 20)
    return {"live": L.id, "label": L.label, "names": NAMES, "project": PROJECT}


R.TeamWorld = LongWorld
R.WORLDS["touch"] = ({w: MACHINES[w] for w in NAMES}, long5)

if __name__ == "__main__":
    if sys.argv[1:2] == ["up"]:
        R.up(sys.argv[2] if len(sys.argv) > 2 else "touch")
