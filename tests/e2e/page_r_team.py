"""Team, at every size and age, against real teams of real daemons whose days happened (see page_day.py for how a
world runs on its own clock).

    python3 tests/e2e/page_r_team.py up WORLD      builds WORLD in /tmp/rt-WORLD and keeps it running (touch stop)

It checks nothing by itself: it builds the worlds the Team screens are looked at in. The Team story by clicks is
tests/e2e/page_team.py.

Worlds, each looked at from alice's page:
- five: a working Tuesday. alice hosts retry-timeouts, a live session bob and carol joined; the wheel went to bob at
  11:02, back to alice at 11:48 and to bob at 13:25, by the page's own routes and Huddle's window. eli works alone in
  faster-ci and wrote to retry-timeouts; dana's Codex wrote to it too, and alice holds that; dana went away at 11:40.
  bob let a new computer in two days ago, after alice compared words with him. 13 days before today, by hooks.
- two-new: bob joined yesterday at 18:03, an hour after alice started acme. No session anywhere.
- two-second: the same team two days on; alice had a session yesterday, in no project bob is in.
- two-deep: bob hosts onboarding-flow and alice joined; four drives, each with what its driver asked.
- two-fresh: alice started acme at 14:00 and made payments; bob joined at 14:12 and is in it; no words compared.
- alone: alice started acme two minutes ago.
- away: dana was last seen a week ago; bob and eli work alone today.
- twenty: 20 people, two braids, people alone, quiet ones and some away.

Every session is told by its agent's hooks (or is a live session started from the page, with Claude Code's stand-in),
every name is one a session got by `huddle status --name` or by its folder, every message went through `huddle send`
from a session's shell, every right through Huddle's window. At the end the world's clock stays where the day is
(14:20 and on), and the browser runs on the same clock.
"""
import json, os, random, re, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story  # noqa: E402
from page_story import BIN, ROOT, Step, until, text_of  # noqa: E402
import page_day  # noqa: E402
from page_day import World, Session, Page, MIN, HOUR, DAY, real_ms  # noqa: E402

def now_ms():
    return int(time.time() * 1000)


class TeamWorld(World):
    def __init__(self, name, people):
        page_story.TOP = f"/tmp/rt-{name}"
        os.makedirs(page_story.TOP, exist_ok=True)
        super().__init__("w", people)
        self.pages = {}
        self.person = {w: w.rstrip("2") for w in people}

    def page(self, who):
        if who not in self.pages:
            self.pages[who] = Page(self, who)
        return self.pages[who]

    def setup(self, who):
        self.cli(who, "setup", "--no-service")


def init(W, who, team="acme"):
    return json.loads(W.cli(who, "init", team, "--as", W.person[who], "--no-setup", "--json"))["link"]


def join(W, who, link):
    for _ in range(5):
        out = W.cli(who, "join", link, "--as", W.person[who], "--no-setup")
        if W.person[who] in W.cli(who, "team") and "couldn't reach" not in out:
            return out
        time.sleep(2)
    raise Step(f"{who} could not join: {out}")


def join_words(W, who, mine):
    """A second computer of a person's, let in with four words from another computer of theirs."""
    out = W.cli(mine, "invite", "--me", "--code")
    code = next(iter(re.findall(r"\b[a-z]+(?:-[a-z]+){3}\b", out)), None)
    if not code:
        out = W.in_terminal(mine, "invite", "--me", "--code")
        code = next(iter(re.findall(r"\b[a-z]+(?:-[a-z]+){3}\b", out)), None)
    if not code:
        raise Step(f"{mine}: no words: {out}")
    return W.in_terminal(who, "join", code, "--as", W.person[who], "--no-setup")


def verify(W, a, b):
    for x, y in ((a, b), (b, a)):
        W.in_terminal(x, "verify", W.person[y])


def project(W, owner, name, repo, people):
    out = W.in_terminal(owner, "project", "create", name, "--repo", repo)
    if people:
        out += W.in_terminal(owner, "project", "add", name, *people)
    for who in people:
        if not until(lambda: name in W.cli(who, "project"), 30):
            raise Step(f"{who} is not in {name}: {out}")


def add(W, owner, name, *people):
    W.in_terminal(owner, "project", "add", name, *people)


def checkout(W, who, folder, remote="api"):
    """A checkout, or a worktree named for the task as people make one per agent session."""
    path = os.path.join(W.home(who), "code", folder)
    if not os.path.isdir(path):
        os.makedirs(os.path.join(path, "src"))
        subprocess.run(["git", "-C", path, "init", "-q"], check=True)
        subprocess.run(["git", "-C", path, "remote", "add", "origin", f"git@github.com:acme/{remote}.git"], check=True)
        for f in ("src/lib.rs", "src/config.rs"):
            open(os.path.join(path, f), "w").write("x\n")
    return path


class Solo(Session):
    """A session by its agent's hooks, in a checkout of acme/<repo>, named with `huddle status --name`."""

    def __init__(self, W, who, agent, sid, name, repo="api", doing=None):
        self.W, self.who, self.agent, self.sid, self.repo, self.name = W, who, agent, sid, repo, name
        self.cwd = checkout(W, who, repo, repo)
        self.doing = doing

    def start(self):
        super().start()
        if self.doing:
            self.W.in_session(self.who, self.agent, self.sid, "status", self.doing, cwd=self.cwd)
        return self


def quick(W, who, sid, at_end, repo="api", files=("src/lib.rs",)):
    """A session on an earlier day: its hooks only."""
    cwd = checkout(W, who, repo, repo)
    p = lambda n, **k: {"session_id": sid, "cwd": cwd, "hook_event_name": n, **k}
    W.hook(who, "claude-code", "session-start", p("SessionStart", source="startup"))
    W.hook(who, "claude-code", "user-prompt-submit", p("UserPromptSubmit", prompt="go on"))
    for f in files:
        W.hook(who, "claude-code", "post-tool-use", p("PostToolUse", tool_name="Edit", tool_input={
            "file_path": os.path.join(cwd, f), "old_string": "x", "new_string": "y"}))
    at_end()
    W.hook(who, "claude-code", "stop", p("Stop"))
    W.hook(who, "claude-code", "session-end", p("SessionEnd", reason="exit"))


def history(W, who_days, rnd, back=12, stop=0):
    """The days before today: on most weekdays each person worked in api for an hour or a few, by hooks."""
    for d in range(-back, stop):
        wd = time.gmtime((W.today + d * DAY) / 1000).tm_wday
        plan = []
        for who, since, rate in who_days:
            if d < -since:
                continue
            if rnd.random() < (0.08 if wd >= 5 else rate):
                h = 8 + rnd.randint(0, 3)
                m = rnd.randint(0, 59)
                plan.append((h * 60 + m, who, rnd.randint(70, 360)))
        # one after another in time: each session's start, then each end
        evs = sorted([(s, "start", w, sp) for s, w, sp in plan] + [(s + sp, "end", w, sp) for s, w, sp in plan])
        open_ = {}
        for t, kind, who, sp in evs:
            W.at(t // 60, t % 60, day=d)
            sid = f"h{d}-{who}"
            cwd = checkout(W, who, "api", "api")
            p = lambda n, **k: {"session_id": sid, "cwd": cwd, "hook_event_name": n, **k}
            if kind == "start":
                W.hook(who, "claude-code", "session-start", p("SessionStart", source="startup"))
                W.hook(who, "claude-code", "user-prompt-submit", p("UserPromptSubmit", prompt="go on"))
                W.hook(who, "claude-code", "post-tool-use", p("PostToolUse", tool_name="Edit", tool_input={
                    "file_path": os.path.join(cwd, "src/lib.rs"), "old_string": "x", "new_string": "y"}))
            else:
                W.hook(who, "claude-code", "post-tool-use", p("PostToolUse", tool_name="Edit", tool_input={
                    "file_path": os.path.join(cwd, "src/lib.rs"), "old_string": "x", "new_string": "y"}))
                W.hook(who, "claude-code", "stop", p("Stop"))
                W.hook(who, "claude-code", "session-end", p("SessionEnd", reason="exit"))
        print(f"day {d}: {len(plan)} sessions", flush=True)


# ---------------------------------------------------------------- live sessions, as the page drives them

class Live:
    """A live session hosted from `host`'s page: started in a folder through Huddle's window, joined by guests from
    their pages, driven by prompts from the page and passed and taken back by its routes."""

    def __init__(self, W, host, folder):
        self.W, self.host = W, host
        self.cwd = folder
        pg = W.page(host)
        r = pg.post("/api/sessions/new", {"folder": folder})
        out = pg.window(r)
        if (out or {}).get("state") != "confirmed":
            raise Step(f"{host}'s live session did not start: {r} {out}")
        self.s = until(lambda: next((s for s in pg.get(f"/api/view?since={W.today}")["view"]["sessions"]
                                     if s.get("live") and s["person"] == W.person[host]
                                     and os.path.basename(folder) in (s.get("label") or "")), None), 30)
        if not self.s:
            raise Step(f"{host}'s live session is not in the view")
        self.id, self.label = self.s["id"], self.s["label"]
        reg = os.path.join(W.home(host), ".claude", "sessions")
        self.sid = until(lambda: next((json.load(open(os.path.join(reg, f))).get("sessionId")
                                       for f in sorted(os.listdir(reg)) if f.endswith(".json")), None)
                         if os.path.isdir(reg) else None, 20)
        print(f"live {self.label} ({self.id}), claude session {self.sid}", flush=True)

    def act(self, who, action, window=False):
        pg = self.W.page(who)
        r = pg.post("/api/act", {"session": self.id, "action": action})
        if window:
            out = pg.window(r)
            if (out or {}).get("state") != "confirmed":
                raise Step(f"{who}: {action}: {r} {out}")
        elif (r or {}).get("error"):
            print(f"{who}: {action}: {r}", flush=True)
        return r

    def prompt(self, text, wait=True):
        self.act(self.host, {"act": "prompt", "text": text, "seen": 0, "take": False})
        if wait:
            self.settle()

    def settle(self):
        time.sleep(1.5)

    def grant(self, who, right, minutes, project="api"):
        pg = self.W.page(self.host)
        r = pg.post("/api/grant", {"to": self.W.person[who], "right": right, "project": project, "minutes": minutes})
        out = pg.window(r)
        if (out or {}).get("state") != "confirmed":
            raise Step(f"{self.host} could not give {who} {right}: {r} {out}")

    def join(self, who):
        pg = self.W.page(who)
        r = until(lambda: (lambda x: x if not (x or {}).get("error") else print(x) or None)(
            pg.post("/api/join", {"host": self.W.person[self.host], "session": self.label})), 30)
        if not r:
            raise Step(f"{who} could not join {self.label}")

    def pass_to(self, who):
        """alice offers the wheel (Huddle's window asks once per person and session), and the teammate takes it."""
        pg = self.W.page(self.host)
        r = pg.post("/api/act", {"session": self.id, "action": {"act": "pass", "person": self.W.person[who]}})
        if (r or {}).get("confirm") and (pg.window(r) or {}).get("state") != "confirmed":
            raise Step(f"{self.host} could not offer {who} the wheel: {r}")
        took = until(lambda: "error" not in (self.W.page(who).post(
            "/api/act", {"session": self.id, "action": {"act": "wheel", "what": "take_it"}}) or {"error": 1}), 20)
        if not took:
            raise Step(f"{who} could not take the wheel of {self.label}")

    def take(self):
        self.act(self.host, {"act": "take"})

    def guest(self, who, text):
        # The world's clock jumps ahead, so a guest hears no beat from the host for "20 s" and holds back until the
        # next beat comes, a few seconds later.
        pg = self.W.page(who)
        r = until(lambda: (lambda x: None if "connection" in str((x or {}).get("error", "")) else (x or {"ok": 1}))(
            pg.post("/api/act", {"session": self.id, "action": {"act": "input", "text": text}})), 20, 0.5)
        if not r or r.get("error"):
            print(f"{who}: input {text!r}: {r}", flush=True)
        self.settle()

    def edit(self, *files):
        p = lambda n, **k: {"session_id": self.sid, "cwd": self.cwd, "hook_event_name": n, **k}
        for f in files:
            self.W.hook(self.host, "claude-code", "post-tool-use", p("PostToolUse", tool_name="Edit", tool_input={
                "file_path": os.path.join(self.cwd, f), "old_string": "x", "new_string": "y"}))


def hold(W, who):
    W.page(who).post("/api/settings", {"changes": {"inbound.default": "hold"}, "end_live": False})


# ---------------------------------------------------------------- the worlds

def go(W, hh, mm):
    """Moves the clock to hh:mm today while the sessions in W.busy go on working: one edit each every two minutes,
    as an agent at work touches files, so a session's strand is as thick as its day was busy."""
    target = W.today + (hh * 60 + mm) * MIN
    t = W.now() + 2 * MIN
    while t < target:
        W.set_shift(t - real_ms())
        for obj, f in list(getattr(W, "busy", [])):
            obj.edit(f)
        t += 2 * MIN
    W.at(hh, mm)


def five(W):
    rnd = random.Random(5)
    W.at(9, 0, day=-60)
    link = init(W, "alice")
    W.setup("alice")
    project(W, "alice", "api", "acme/api", [])
    for who, d in (("bob", -52), ("carol", -44), ("dana", -40), ("eli", -10)):
        W.at(10, 3, day=d)
        join(W, who, link)
        W.setup(who)
        add(W, "alice", "api", who)
        if who != "eli":
            verify(W, "alice", who)
        print(f"{who} joined on day {d}", flush=True)
    history(W, [("alice", 60, 0.8), ("bob", 52, 0.75), ("carol", 44, 0.6), ("dana", 40, 0.8), ("eli", 9, 0.7)], rnd)

    # ---- today ----
    go(W, 8, 12)
    hold(W, "alice")
    W.busy = []
    led = Solo(W, "bob", "claude-code", "t-bob-ledger", "ledger-export").start().prompt("export the ledger as CSV")
    W.busy.append((led, "src/ledger.rs"))
    go(W, 8, 34)
    fl = Solo(W, "carol", "claude-code", "t-carol-flaky", "flaky-checkout").start().prompt("why does it fail")
    W.busy.append((fl, "tests/checkout.rs"))
    go(W, 8, 50)
    ref = Solo(W, "dana", "codex", "t-dana-refund", "refund-emails",
               doing="Send one email per refund, not per item.").start().prompt("one email per refund")
    W.busy.append((ref, "src/refund.rs"))
    led.edit("src/ledger.rs")
    go(W, 9, 4)
    L = Live(W, "alice", checkout(W, "alice", "retry-timeouts"))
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
    ref.edit("src/refund.rs")
    go(W, 10, 2)
    fl.edit("tests/checkout.rs").stop().end()
    W.busy.remove((fl, "tests/checkout.rs"))
    go(W, 10, 5)
    print(ref.send("alice/" + L.label, "refund-emails changes src/config.rs too: the retry limit there is read by "
                   "the refund job. Keep the name RETRY_LIMIT or tell me."), flush=True)
    go(W, 10, 10)
    L.grant("carol", "watch-full", 480)
    go(W, 10, 12)
    L.join("carol")
    go(W, 10, 20)
    L.prompt("Show me every place that retries on 409.")
    L.edit("src/client.rs")
    go(W, 11, 0)
    L.grant("bob", "drive", 6 * 60)  # until 17:00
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
    L.prompt("Name the constant RETRY_LIMIT, as dana asked.")
    go(W, 11, 50)
    ci = Solo(W, "eli", "claude-code", "t-eli-ci", "faster-ci",
              doing="Cache the cargo registry between CI runs.").start().prompt("cache the registry")
    W.busy.append((ci, ".github/workflows/ci.yml"))
    go(W, 12, 40)
    L.prompt("Run the tests and show what failed.")
    ci.edit(".github/workflows/ci.yml")
    go(W, 13, 5)
    L.prompt("Fix the failing test, then stop.")
    L.edit("src/retry.rs")
    go(W, 13, 25)
    L.pass_to("bob")
    L.guest("bob", "Write the changelog line for the 409 change.")
    go(W, 13, 50)
    print(ci.send("alice/" + L.label, "faster-ci caches target/ now: a clean build of retry-timeouts takes 40 s "
                  "less. Nothing to do."), flush=True)
    go(W, 13, 52)
    L.guest("bob", "Squash the commits into one.")
    ci.edit(".github/workflows/ci.yml")
    go(W, 14, 6)
    L.guest("bob", "Open the pull request as a draft.")
    go(W, 14, 12)
    # alice passes eli's message on; dana's stays held for her
    pg = W.page("alice")
    held = until(lambda: [m for m in pg.get("/api/write/held").get("held", []) if m.get("from_person") == "eli"]
                 or None, 30) or []
    for m in held:
        pg.window(pg.post("/api/write/held", {"pass": True, "ids": [m["id"]]}))
    # A computer let in after the words were compared. Huddle gives an unchecked person nothing, so it comes after
    # the rights alice gave bob today (the drawing's sample has it two days ago).
    go(W, 14, 15)
    join_words(W, "bob2", "bob")
    print("bob-studio let in by bob-mbp", flush=True)
    go(W, 14, 20)
    return {"live": L.id}


def two_new(W, days=1):
    W.at(17, 3, day=-days)
    link = init(W, "alice")
    W.at(18, 3, day=-days)
    join(W, "bob", link)
    if days > 1:
        # yesterday: alice worked alone in a project of hers that bob is not in
        W.at(9, 0, day=-1)
        W.setup("alice")
        project(W, "alice", "notes", "acme/notes", [])
        W.at(9, 10, day=-1)
        a = Solo(W, "alice", "claude-code", "y-alice", "notes", repo="notes").start().prompt("tidy the notes")
        W.at(12, 40, day=-1)
        a.edit("src/lib.rs").stop().end()
    W.at(14, 20)
    return {}


def two_fresh(W):
    """alice started acme at 14:00 and made payments; bob joined at 14:12, no words compared: at 14:20 bob is new."""
    W.at(14, 0)
    link = init(W, "alice")
    W.setup("alice")
    W.at(14, 12)
    join(W, "bob", link)
    W.setup("bob")
    W.at(14, 14)
    project(W, "alice", "payments", "acme/payments", ["bob"])
    W.at(14, 20)
    return {}


def first_msg(W, early=2):
    """alice started acme at 07:58 (first-msg0: at 08:00, the minute her session begins) and hosts retry-timeouts from 08:00, the first thing of the day, so its band begins
    at the left edge of today; bob's Claude starts at 08:00 and writes to it at 08:01, in its first minute, and alice
    holds it."""
    W.at(7, 60 - early) if early else W.at(8, 0)
    link = init(W, "alice")
    W.setup("alice")
    project(W, "alice", "api", "acme/api", [])
    W.at(7, 60 - early // 2) if early else None
    join(W, "bob", link)
    W.setup("bob")
    add(W, "alice", "api", "bob")
    hold(W, "alice")
    W.at(8, 0)
    L = Live(W, "alice", checkout(W, "alice", "retry-timeouts"))
    L.prompt("Make 409 final, and add a test that fails without the change.")
    L.edit("src/retry.rs")
    led = Solo(W, "bob", "claude-code", "t-bob-ledger", "ledger-export").start().prompt("export the ledger as CSV")
    W.busy = [(L, "src/retry.rs"), (led, "src/ledger.rs")]
    W.at(8, 1)
    print(led.send("alice/" + L.label, "ledger-export reads the retry limit too: keep RETRY_LIMIT."), flush=True)
    go(W, 8, 40)
    return {}


def two_deep(W):
    rnd = random.Random(2)
    W.at(9, 0, day=-12)
    link = init(W, "alice")
    W.setup("alice")
    join(W, "bob", link)
    W.setup("bob")
    verify(W, "alice", "bob")
    project(W, "bob", "api", "acme/api", ["alice"])
    history(W, [("alice", 12, 0.85), ("bob", 12, 0.85)], rnd)
    go(W, 8, 41)
    L = Live(W, "bob", checkout(W, "bob", "onboarding-flow"))
    L.prompt("Let a new customer sign up without a card.")
    L.edit("src/signup.rs")
    W.busy = [(L, "src/signup.rs")]
    go(W, 8, 53)
    L.grant("alice", "watch-full", 480)
    go(W, 8, 55)
    L.join("alice")
    go(W, 9, 30)
    L.prompt("Show the sign up form without the card fields.")
    go(W, 9, 50)
    L.grant("alice", "drive", 6 * 60 + 10)  # until 16:00
    go(W, 9, 55)
    L.pass_to("alice")
    L.guest("alice", "Ask for the card when the trial ends, not before.")
    L.edit("src/billing.rs")
    go(W, 10, 30)
    L.guest("alice", "Keep the card form for later.")
    go(W, 11, 10)
    L.take()
    L.prompt("Write the email that says three days are left.")
    L.edit("emails/trial_ending.txt")
    go(W, 11, 35)
    L.prompt("Send it at nine in the morning, their time.")
    go(W, 12, 30)
    L.pass_to("alice")
    L.guest("alice", "Make the tests pass, then show what changed.")
    go(W, 13, 20)
    L.guest("alice", "Now the test for a trial that ends on a Sunday.")
    go(W, 14, 14)
    L.guest("alice", "Good. Write the commit message.")
    go(W, 14, 20)
    return {"live": L.id}


def alone(W):
    W.at(14, 18)
    init(W, "alice")
    W.at(14, 20)
    return {}


def away(W):
    rnd = random.Random(9)
    W.at(9, 0, day=-40)
    link = init(W, "alice")
    W.setup("alice")
    project(W, "alice", "api", "acme/api", [])
    for who in ("bob", "dana", "eli"):
        join(W, who, link)
        W.setup(who)
        add(W, "alice", "api", who)
        verify(W, "alice", who)
    history(W, [("alice", 40, 0.8), ("bob", 40, 0.7), ("dana", 40, 0.8), ("eli", 40, 0.6)], rnd, back=12, stop=-7)
    # dana's last day: last Tuesday, until 17:05
    W.at(9, 20, day=-7)
    d = Solo(W, "dana", "codex", "w-dana", "refund-emails").start().prompt("one email per refund")
    W.at(17, 5, day=-7)
    d.edit("src/refund.rs").stop().end()
    W.cli("dana", "stop")
    history(W, [("alice", 40, 0.8), ("bob", 40, 0.7), ("eli", 40, 0.6)], random.Random(10), back=6)
    W.at(9, 12)
    W.busy = []
    b = Solo(W, "bob", "claude-code", "t-bob", "ledger-export",
             doing="Export the ledger as CSV for finance.").start().prompt("export the ledger")
    W.busy.append((b, "src/ledger.rs"))
    go(W, 11, 50)
    e = Solo(W, "eli", "claude-code", "t-eli", "faster-ci",
             doing="Cache the cargo registry between CI runs.").start().prompt("cache it")
    W.busy.append((e, ".github/workflows/ci.yml"))
    go(W, 13, 30)
    b.edit("src/ledger.rs")
    e.edit(".github/workflows/ci.yml")
    go(W, 14, 20)
    return {}


def evening5(W, until_=None):
    """The testers' evening, as five people lived it (last/use1 five-*): acme begun at 18:39, everyone in at 18:40.
    api is alice's, with bob and carol; web is dana's, with eli and alice. bob has a second computer, desk, let in
    with four words. alice hosts api-claude, bob and carol join it; bob's Claude Code writes to it and alice holds
    that. dana hosts web-claude, eli joins it, and at 18:53 alice watches it too; at 18:55 dana takes eli out."""
    W.at(18, 39)
    link = init(W, "alice")
    W.setup("alice")
    W.at(18, 40)
    for who in ("bob", "carol", "dana", "eli"):
        join(W, who, link)
        W.setup(who)
    for who in ("bob", "carol", "dana"):
        verify(W, "alice", who)
    verify(W, "dana", "eli")
    project(W, "alice", "api", "acme/api", ["bob", "carol"])
    project(W, "dana", "web", "acme/web", ["eli", "alice"])
    W.at(18, 41)
    join_words(W, "bob2", "bob")
    verify(W, "alice", "bob")  # bob's new computer: words compared again
    W.at(18, 42)
    hold(W, "alice")
    L = Live(W, "alice", checkout(W, "alice", "api", "api"))
    L.prompt("Read src/lib.rs and say what it does.")
    L.edit("src/lib.rs")
    L.grant("bob", "watch-full", 120)
    L.grant("carol", "watch-full", 120)
    W.at(18, 43)
    L.join("carol")
    b = Solo(W, "bob", "claude-code", "t-bob-api", "api-claude-bob", repo="api").start().prompt("make the parser faster")
    print(b.send("alice/" + L.label, "I changed the parser in src/lib.rs, keep it in mind."), flush=True)
    W.at(18, 44)
    if until_ == "44":  # (the world as it was at 18:44: the message held, those who came in still new)
        return {"live": L.id}
    W.at(18, 45)
    Wb = Live(W, "dana", checkout(W, "dana", "web", "web"))
    Wb.prompt("Add a second line to NOTES.md.")
    Wb.edit("src/lib.rs")
    Wb.grant("eli", "watch-full", 120, project="web")
    W.at(18, 46)
    L.join("bob")
    Wb.join("eli")
    W.at(18, 53)
    Wb.grant("alice", "watch-full", 120, project="web")
    Wb.join("alice")
    W.at(18, 55)
    W.in_terminal("dana", "remove", "eli")
    W.at(18, 57)
    return {"live": L.id, "web": Wb.id}


TWENTY = ["alice", "bob", "carol", "dana", "eli", "farid", "grace", "hiro", "ines", "jon", "kemal", "lena", "mo",
          "nora", "omar", "priya", "quinn", "rosa", "sam", "tara"]


def twenty(W):
    """Twenty people on one day: one braid you are in, four working alone, two done for the day, four away, the rest
    here with nothing in your projects today."""
    rnd = random.Random(20)
    W.at(9, 0, day=-40)
    link = init(W, "alice")
    W.setup("alice")
    project(W, "alice", "api", "acme/api", [])
    for i, who in enumerate(TWENTY[1:]):
        W.at(9, 10 + i, day=-40 + i)
        join(W, who, link)
    busy = ["bob", "carol", "eli", "farid", "grace", "hiro", "ines", "jon"]
    for who in busy:
        W.setup(who)
    W.in_terminal("alice", "project", "add", "api", *TWENTY[1:])
    for who in ("bob", "carol"):
        verify(W, "alice", who)
    print("twenty joined", flush=True)
    history(W, [(w, 40, 0.5) for w in ["alice"] + busy + ["kemal", "lena", "mo", "nora"]], rnd, back=12, stop=-2)
    W.at(18, 0, day=-2)
    for who in ("kemal", "lena"):
        W.cli(who, "stop")
    W.at(8, 30)
    W.busy = []
    solos = {}
    for who, hh, mm, name, doing in (("eli", 8, 40, "faster-ci", "Cache the cargo registry between CI runs."),
                                     ("ines", 8, 50, "fix-typos", None),
                                     ("farid", 9, 20, "search-index", "Rebuild the search index every night."),
                                     ("jon", 9, 30, "release-notes", None),
                                     ("grace", 10, 40, "mobile-login", "Sign in with a passkey on the phone."),
                                     ("hiro", 11, 15, "pdf-invoices", "Make invoices as PDF files.")):
        go(W, hh, mm)
        solos[who] = Solo(W, who, "claude-code", f"t-{who}", name, doing=doing).start().prompt("go on")
        W.busy.append((solos[who], f"src/{name.replace('-', '_')}.rs"))
        if who == "jon":
            W.cli("mo", "stop")
    go(W, 9, 40)
    L = Live(W, "alice", checkout(W, "alice", "retry-timeouts"))
    L.prompt("Make 409 final, and add a test that fails without the change.")
    W.busy.append((L, "src/retry.rs"))
    go(W, 10, 0)
    L.grant("bob", "watch-full", 480)
    L.join("bob")
    go(W, 10, 20)
    L.grant("carol", "watch-full", 480)
    L.join("carol")
    go(W, 11, 0)
    for who in ("ines", "jon"):
        solos[who].stop().end()
        W.busy.remove(next(b for b in W.busy if b[0] is solos[who]))
    go(W, 11, 40)
    W.cli("nora", "stop")
    go(W, 12, 30)
    L.grant("bob", "drive", 270)
    L.pass_to("bob")
    L.guest("bob", "Keep the backoff, but stop after a 409.")
    go(W, 14, 20)
    return {"live": L.id}


WORLDS = {
    "five": ({"alice": "alice-laptop", "bob": "bob-mbp", "bob2": "bob-studio", "carol": "carol-linux",
              "dana": "dana-desktop", "eli": "eli-laptop"}, five),
    "two-new": ({"alice": "alice-laptop", "bob": "bob-xps"}, two_new),
    "two-second": ({"alice": "alice-laptop", "bob": "bob-xps"}, lambda W: two_new(W, 2)),
    "two-deep": ({"alice": "alice-laptop", "bob": "bob-xps"}, two_deep),
    "two-fresh": ({"alice": "alice-laptop", "bob": "bob-xps"}, two_fresh),
    "first-msg": ({"alice": "alice-laptop", "bob": "bob-xps"}, first_msg),
    "first-msg0": ({"alice": "alice-laptop", "bob": "bob-xps"}, lambda W: first_msg(W, 0)),
    "alone": ({"alice": "alice-laptop"}, alone),
    "twenty": ({w: f"{w}-laptop" for w in TWENTY}, twenty),
    "away": ({"alice": "alice-laptop", "bob": "bob-mbp", "dana": "dana-desktop", "eli": "eli-laptop"}, away),
    "evening5": ({"alice": "mbp", "bob": "xps", "bob2": "desk", "carol": "tp", "dana": "fw", "eli": "mini"}, evening5),
    "evening5-44": ({"alice": "mbp", "bob": "xps", "bob2": "desk", "carol": "tp", "dana": "fw", "eli": "mini"},
                    lambda W: evening5(W, "44")),
}


def up(name):
    people, build = WORLDS[name]
    W = TeamWorld(name, people)
    t0 = time.time()
    try:
        info = build(W) or {}
    except Exception:
        import traceback
        traceback.print_exc()
        info = {"error": True}
    info.update(dir=W.D, shift=W.shift, today=W.today, people={w: {"env": {k: v for k, v in W.env(w).items() if k.startswith(("HUDDLE", "HOME", "LD_", "PATH", "XDG", "CLAUDE", "CODEX", "USER", "STORY"))}} for w in people})
    json.dump(info, open(os.path.join(W.D, "world.json"), "w"), indent=1)
    print(f"WORLD {name} ready in {time.time() - t0:.0f} s: {os.path.join(W.D, 'world.json')}", flush=True)
    stop = os.path.join(W.D, "stop")
    while not os.path.exists(stop):
        time.sleep(1)
    for p in W.bg:
        try:
            p.kill()
        except Exception:
            pass
    W.B.close()
    mine = lambda: [p for p in os.listdir("/proc") if p.isdigit() and p != str(os.getpid())
                    and f"HUDDLE_HOME={W.D}/" in text_of(f"/proc/{p}/environ").replace("\0", " ")]
    for p in mine():
        subprocess.run(["kill", p], capture_output=True)
    time.sleep(2)
    for p in mine():
        subprocess.run(["kill", "-9", p], capture_output=True)


if __name__ == "__main__":
    if sys.argv[1:2] == ["up"] and len(sys.argv) == 3:
        up(sys.argv[2])
    else:
        sys.exit(__doc__.split("\n\n")[1])
