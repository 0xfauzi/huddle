"""The project day against real daemons, on days that happened: a busy working day of a team, and the quiet ones.

    cargo build && python3 tests/e2e/page_day.py [world ...]        the checks, each world side by side
    python3 tests/e2e/page_day.py --keep busy                        build a world, print how to open it, keep it

Each world is people, each on a computer of their own (a HOME and a HUDDLE_HOME of their own on this computer, found
on the local network), and everything in it is made the way it is made at work: agents' hooks (`huddle hook`) for
every session, `huddle send` from a session for a message, Huddle's MCP server for an agent's question, the approval
gate's hook for a call that waits for approval, a live session started from the page and joined from teammates'
computers. Nothing is written into a store and nothing of the page's data is made up.

The times are real too: every program of a world is started with tests/e2e/day_clock.c preloaded, which moves the
wall clock by a number this script holds. The script moves it from a day last week to this morning and through the
day, does what happened at each time, and moves it to zero before the page opens; from then on the world runs on the
real clock. So the activity log, the history and the messages hold the times of that day, kept by Huddle.

Worlds:
- busy: 5 people (alice, the one whose page is looked at, bob, carol, dan, eve), 3 repositories, 3 projects alice is
  in, 18 sessions today of 6 agents from 08:05 to now, some still going; two people changing the same file twice; a
  live session of alice's that bob and carol joined; a message dan's agent wrote that alice holds, and behind it, in
  the same session, a question her agent asks her; bob's git push waiting for alice's approval; messages between
  sessions; three sessions yesterday and two last week.
- none: a project where nothing ran today (yesterday did).
- one: a project with one session that started a few minutes ago.
"""
import http.client, json, os, re, shutil, struct, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story  # noqa: E402
from page_story import BIN, ROOT, Part, Step, text_of, until  # noqa: E402

MIN, HOUR, DAY = 60_000, 3_600_000, 86_400_000
SHOTS = os.environ.get("HUDDLE_DAY_SHOTS") or os.path.join(page_story.TOP, "shots")


def real_ms():
    return int(time.time() * 1000)


def midnight(ms):
    t = time.localtime(ms / 1000)
    return int(time.mktime((t.tm_year, t.tm_mon, t.tm_mday, 0, 0, 0, 0, 0, -1)) * 1000)


class World(Part):
    """A Part whose programs run on the world's clock."""

    def __init__(self, name, people):
        super().__init__(name, people)
        self.so = os.path.join(self.D, "day_clock.so")
        subprocess.run(["gcc", "-shared", "-fPIC", "-O2", "-o", self.so,
                        os.path.join(ROOT, "tests", "e2e", "day_clock.c"), "-ldl"], check=True)
        self.clock = os.path.join(self.D, "clock")
        with open(self.clock, "wb") as f:
            f.write(struct.pack("<q", 0))
        self.shift, self.begun = 0, False
        self.bg = []
        self.today = midnight(real_ms())
        # notify-send: a question's pop-up (`--wait`) stays up until it is answered elsewhere
        with open(os.path.join(self.fake, "notify-send"), "w") as f:
            f.write('#!/bin/sh\ncase "$*" in *--wait*) exec sleep 3600;; esac\nexit 0\n')
        # Huddle's window stand-in waits long: an agent's question stays up until answered.
        self.pages = {}

    def env(self, who):
        e = super().env(who)
        # a bus that is not there: notify-send (the stand-in) is asked anyway, as on a desktop
        e.update(LD_PRELOAD=self.so, HUDDLE_DAY_CLOCK=self.clock, DBUS_SESSION_BUS_ADDRESS="unix:path=/nonexistent")
        return e

    # ---- the clock ----
    def now(self):
        return real_ms() + self.shift

    def at(self, hh, mm=0, day=0):
        """Moves the world's clock to hh:mm of today (day 0), yesterday (-1), ... Never backwards."""
        target = self.today + day * DAY + (hh * 60 + mm) * MIN
        # Never backwards, once the world has begun: past it already, the world goes on from where it is.
        if not self.begun or target > self.now():
            self.begun = True
            self.set_shift(target - real_ms())

    def set_shift(self, s):
        self.shift = min(0, s)
        fd = os.open(self.clock, os.O_WRONLY)
        os.pwrite(fd, struct.pack("<q", self.shift), 0)
        os.close(fd)

    def real_time(self):
        self.set_shift(0)

    # ---- agents ----
    def checkout(self, who, repo, files=("src/lib.rs",)):
        path = os.path.join(self.home(who), "code", repo)
        if not os.path.isdir(path):
            os.makedirs(path)
            subprocess.run(["git", "-C", path, "init", "-q"], check=True)
            subprocess.run(["git", "-C", path, "remote", "add", "origin", f"git@github.com:acme/{repo}.git"],
                           check=True)
        for f in files:
            p = os.path.join(path, f)
            os.makedirs(os.path.dirname(p), exist_ok=True)
            if not os.path.exists(p):
                open(p, "w").write("x\n")
        return path

    def hook(self, who, agent, event, payload, wait=True):
        e = self.env(who)
        p = subprocess.Popen([BIN, "hook", agent, event], env=e, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
                             stderr=subprocess.DEVNULL, cwd=payload.get("cwd") or None)
        p.stdin.write(json.dumps(payload).encode())
        p.stdin.close()
        if wait:
            p.wait(60)
        return p

    def in_session(self, who, agent, sid, *args, cwd=None, stdin=None, timeout=120):
        """A command in the agent's shell: it knows its session as the agent gives it."""
        e = self.env(who)
        e.update(HUDDLE_AGENT=agent, HUDDLE_SESSION=sid)
        r = subprocess.run([BIN, *args], env=e, capture_output=True, text=True, timeout=timeout, cwd=cwd,
                           input=stdin)
        return (r.stdout + r.stderr).strip()


# What each agent calls an edit and a command, as its hooks send them.
EDIT = {"claude-code": ("Edit", "file_path"), "codex": ("apply_patch", None), "gemini": ("replace", "file_path"),
        "opencode": ("edit", "filePath"), "cursor": ("edit_file", "target_file"), "copilot": ("str_replace", "path")}
SHELL = {"claude-code": "Bash", "codex": "exec_command", "gemini": "run_shell_command", "opencode": "bash",
         "cursor": "run_terminal_cmd", "copilot": "bash"}


class Session:
    """One agent session, told through its agent's hooks at the world's times."""

    def __init__(self, W, who, agent, sid, repo, name=None):
        self.W, self.who, self.agent, self.sid, self.repo, self.name = W, who, agent, sid, repo, name
        self.cwd = W.checkout(who, repo)

    def _p(self, name, **kw):
        return {"session_id": self.sid, "cwd": self.cwd, "hook_event_name": name, **kw}

    def start(self):
        self.W.hook(self.who, self.agent, "session-start", self._p("SessionStart", source="startup"))
        if self.agent == "claude-code":
            self.mcp = mcp(self.W, self.who, self.sid, self.cwd)
        if self.name:
            # a session is known once its hook (or the MCP server beside Claude Code) registered it
            out = until(lambda: (lambda o: o if "You are" in o else None)(self.W.in_session(
                self.who, self.agent, self.sid, "status", "--name", self.name, cwd=self.cwd)), 10, 0.2) or "not named"
            if "You are" not in out:
                print(f"{self.who}/{self.name}: {out}", flush=True)
        return self

    def prompt(self, text="go on"):
        self.W.hook(self.who, self.agent, "user-prompt-submit", self._p("UserPromptSubmit", prompt=text))
        return self

    def edit(self, *files):
        tool, key = EDIT[self.agent]
        for f in files:
            full = os.path.join(self.cwd, f)
            os.makedirs(os.path.dirname(full), exist_ok=True)
            open(full, "a").write("y\n")
            if key:
                inp = {key: full, "old_string": "x", "new_string": "y"}
            else:
                inp = {"input": f"*** Begin Patch\n*** Update File: {f}\n@@\n-x\n+y\n*** End Patch\n"}
            self.W.hook(self.who, self.agent, "post-tool-use", self._p("PostToolUse", tool_name=tool, tool_input=inp))
        return self

    def run(self, command):
        self.W.hook(self.who, self.agent, "post-tool-use",
                    self._p("PostToolUse", tool_name=SHELL[self.agent], tool_input={"command": command}))
        return self

    def stop(self):
        self.W.hook(self.who, self.agent, "stop", self._p("Stop"))
        return self

    def end(self):
        self.W.hook(self.who, self.agent, "session-end", self._p("SessionEnd", reason="exit"))
        if getattr(self, "mcp", None):
            self.mcp.stdin.close()
            self.mcp.wait(10)
            self.mcp = None
        return self

    def send(self, to, text):
        return self.W.in_session(self.who, self.agent, self.sid, "send", to, text, cwd=self.cwd)


class Mcp(subprocess.Popen):
    def call(self, i, method, params=None):
        self.stdin.write(json.dumps({"jsonrpc": "2.0", "id": i, "method": method, **({"params": params} if params else {})}) + "\n")
        self.stdin.flush()

    def note(self, method):
        self.stdin.write(json.dumps({"jsonrpc": "2.0", "method": method}) + "\n")
        self.stdin.flush()


def mcp(W, who, sid, cwd):
    """Huddle's MCP server beside a Claude Code session, as Claude Code runs the servers it lists."""
    p = Mcp([BIN, "mcp"], env={**W.env(who), "CLAUDECODE": "1", "CLAUDE_CODE_SESSION_ID": sid}, cwd=cwd,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    W.bg.append(p)
    p.call(1, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {},
                             "clientInfo": {"name": "claude-code", "version": "2.1.200"}})
    p.stdout.readline()
    p.note("notifications/initialized")
    return p


class Page:
    """A person's page, driven by raw HTTP as page.js drives it, for what the world needs done in the page."""

    def __init__(self, W, who):
        self.W, self.who = W, who
        out = W.cli(who, "page", "--print").splitlines()[-1].strip()
        t = text_of(out)
        self.port = int(re.search(r"http://127\.0\.0\.1:(\d+)/claim", t).group(1))
        code = re.search(r'name="code" value="([0-9a-f]+)"', t).group(1)
        s, b = self.req("POST", "/claim", {"Origin": "null", "Content-Type": "application/x-www-form-urlencoded"},
                        f"code={code}".encode())
        self.token = re.search(rb'"token":"([0-9a-f]{32})"', b).group(1).decode()
        threading.Thread(target=self.stream, daemon=True).start()

    def stream(self):
        """The page's event stream, held open as an open page holds it: a live session's host has a view."""
        while True:
            c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=600)
            try:
                c.request("GET", "/events", headers={"Host": f"127.0.0.1:{self.port}", "X-Huddle-Token": self.token,
                                                     "Sec-Fetch-Site": "same-origin"})
                r = c.getresponse()
                while r.readline():
                    pass
            except (OSError, http.client.HTTPException):
                pass
            finally:
                c.close()
            time.sleep(1)

    def req(self, method, path, headers=None, body=b"", timeout=120):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=timeout)
        try:
            c.request(method, path, body=body, headers={"Host": f"127.0.0.1:{self.port}", **(headers or {})})
            r = c.getresponse()
            return r.status, r.read()
        finally:
            c.close()

    def get(self, path):
        s, b = self.req("GET", path, {"X-Huddle-Token": self.token, "Sec-Fetch-Site": "same-origin"})
        return json.loads(b or b"null")

    def post(self, path, obj):
        s, b = self.req("POST", path, {"X-Huddle-Token": self.token, "Sec-Fetch-Site": "same-origin",
                                       "Origin": f"http://127.0.0.1:{self.port}",
                                       "Content-Type": "application/json"}, json.dumps(obj).encode())
        try:
            return json.loads(b or b"null")
        except ValueError:
            return {"error": b.decode(errors="replace")}

    def window(self, reply):
        """The window the reply opened, answered with the code it carries; its outcome."""
        c = (reply or {}).get("confirm") or {}
        if not c.get("ticket"):
            raise Step(f"{self.who}: no window opened: {reply}")
        self.W.answer_window(self.who, c["code"])
        return until(lambda: (lambda st: st if st.get("state") not in (None, "pending") else None)(
            self.get(f"/api/confirm?ticket={c['ticket']}")), 60)


def team(W, people, verify=()):
    """The team, made with the command line as part `team` of page_story.py makes it in the page."""
    first, *rest = people
    link = json.loads(W.cli(first, "init", "acme", "--as", first, "--no-setup", "--json"))["link"]
    for who in rest:
        out = W.cli(who, "join", link, "--as", who, "--no-setup")
        if who not in W.cli(who, "team"):
            raise Step(f"{who} could not join: {out}")
    for who in rest:
        if not until(lambda: re.search(r"direct \d|relay \d", W.cli(first, "team").split(f"  {who} ", 1)[-1][:200]),
                     40):
            raise Step(f"{first} does not reach {who}: {W.cli(first, 'team')}")
    for x, y in verify:
        for a, b in ((x, y), (y, x)):
            out = W.in_terminal(a, "verify", b)
            if "keys verified" not in W.cli(a, "team").split(f"  {b} ", 1)[-1][:300]:
                raise Step(f"{a} could not compare words with {b}: {out[-400:]}")


def project(W, owner, name, repos, people):
    out = W.in_terminal(owner, "project", "create", name, *sum((["--repo", r] for r in repos), []))
    if people:
        out += W.in_terminal(owner, "project", "add", name, *people)
    for who in people:
        if not until(lambda: name in W.cli(who, "project"), 30):
            raise Step(f"{who} is not in {name}: {out}")


# ---------------------------------------------------------------- the busy day

BUSY = {"alice": "mbp", "bob": "xps", "carol": "air", "dan": "nuc", "eve": "think"}


def busy(W):
    """The busy day, built as it happened. Returns what the checks need."""
    W.at(9, 0, day=-8)
    team(W, list(BUSY), verify=(("alice", "bob"), ("alice", "carol")))
    project(W, "alice", "storefront", ["acme/web"], ["bob", "carol", "eve"])
    project(W, "alice", "platform", ["acme/api"], ["bob", "dan"])
    project(W, "carol", "billing", ["acme/billing"], ["alice", "dan", "eve"])
    for who in BUSY:
        W.cli(who, "setup", "--no-service")
    S = lambda *a, **k: Session(W, *a, **k)

    # ---- last week ----
    W.at(10, 5, day=-6)
    a = S("alice", "claude-code", "lw-alice-1", "api", "token-refresh").start().prompt("refresh tokens before they expire")
    d = S("dan", "codex", "lw-dan-1", "api", "pool-size").start().prompt("size the pool from the config")
    W.at(11, 20, day=-6); a.edit("src/auth.rs", "src/token.rs"); d.edit("src/pool.rs")
    W.at(12, 40, day=-6); a.stop().end(); d.stop().end()
    # ---- yesterday ----
    W.at(9, 30, day=-1)
    b = S("bob", "claude-code", "y-bob-1", "web", "cart-v1").start().prompt("move the cart to the new prices")
    c = S("carol", "codex", "y-carol-1", "billing", "invoice-dates").start().prompt("dates on invoices in the customer's zone")
    W.at(11, 0, day=-1); b.edit("src/cart.ts"); c.edit("src/invoice.ts")
    W.at(13, 10, day=-1); b.stop().end()
    a = S("alice", "claude-code", "y-alice-1", "web", "header-nav").start().prompt("the header nav on small screens")
    W.at(15, 45, day=-1); a.edit("src/nav.tsx", "src/header.tsx"); c.stop().end()
    W.at(17, 30, day=-1); a.stop().end()

    # ---- today ----
    W.at(8, 5)
    dan_rl = S("dan", "opencode", "t-dan-rl", "api", "rate-limit").start().prompt("add a rate limit")
    W.at(8, 30)
    car_inv = S("carol", "claude-code", "t-carol-inv", "billing", "invoice-pdf").start().prompt("render invoices as PDF")
    W.at(8, 40)
    bob_cart = S("bob", "claude-code", "t-bob-cart", "web", "cart-totals").start().prompt("fix the totals")
    W.at(9, 0)
    eve_tax = S("eve", "opencode", "t-eve-tax", "billing", "tax-rates").start().prompt("tax rates per region")
    dan_rl.edit("src/limit.rs")
    W.at(9, 15)
    car_co = S("carol", "codex", "t-carol-co", "web", "checkout-flow").start().prompt("one page checkout")
    bob_cart.edit("src/cart.ts", "src/price.ts")
    W.at(9, 30)
    ali_auth = S("alice", "codex", "t-alice-auth", "api", "auth-tokens").start().prompt("rotate the signing keys")
    car_inv.edit("src/pdf.ts")
    W.at(9, 50)
    car_co.edit("src/cart.ts", "src/checkout.tsx")      # carol changes the file bob changes
    eve_tax.edit("src/tax.ts")
    W.at(10, 0)
    eve_a11y = S("eve", "gemini", "t-eve-a11y", "web", "a11y-pass").start().prompt("labels and focus on every button")
    bob_cart.send("carol/checkout-flow", "I changed how cart.ts adds up the totals. Rebase before you touch it.")
    W.at(10, 15)
    car_inv.edit("src/pdf.ts", "src/fonts.ts").stop().end()
    car_co.send("bob/cart-totals", "Rebased. totals() now takes the currency; I kept your rounding.")
    W.at(10, 40)
    eve_a11y.edit("src/button.tsx", "src/menu.tsx").stop().end()
    ali_auth.edit("src/auth.rs").run("cargo test")
    W.at(11, 0)
    ali_auth.stop().end()
    dan_ref = S("dan", "gemini", "t-dan-ref", "billing", "refunds").start().prompt("refunds keep their tax")
    W.at(11, 25)
    dan_ref.edit("src/tax.ts", "src/refund.ts")       # dan changes the file eve changes
    bob_cart.edit("src/cart.ts").run("npm test")
    W.at(11, 30)
    bob_cart.stop().end()
    bob_dep = S("bob", "claude-code", "t-bob-dep", "api", "deploy-fix").start().prompt("fix the deploy script")
    W.at(12, 0)
    dan_ref.stop().end()
    car_co.edit("src/checkout.tsx").stop().end()
    W.at(12, 30)
    dan_rl.edit("src/limit.rs", "src/config.rs").run("cargo test").stop().end()
    W.at(13, 0)
    page = W.pages.setdefault("alice", Page(W, "alice"))
    live_dir = W.checkout("alice", "web", ("src/search.tsx",))
    r = page.post("/api/sessions/new", {"folder": live_dir})
    out = page.window(r)
    if (out or {}).get("state") != "confirmed":
        raise Step(f"alice's new session did not start: {r} {out}")
    W.at(13, 30)
    eve_tax.edit("src/tax.ts", "src/rates.ts").stop().end()
    W.at(14, 0)
    dan_sch = S("dan", "claude-code", "t-dan-sch", "api", "schema-review").start().prompt("review the users schema")
    W.at(14, 10)
    bob_img = S("bob", "cursor", "t-bob-img", "web", "img-lazy").start().prompt("lazy load product images")
    bob_dep.edit("deploy/run.sh")
    W.at(15, 0)
    bob_img.edit("src/image.tsx").stop().end()
    W.at(15, 30)
    ali_mig = S("alice", "claude-code", "t-alice-mig", "api", "migrations").start().prompt("write the migration")
    dan_sch.edit("schema/users.sql")
    W.at(16, 0)
    car_co2 = S("carol", "codex", "t-carol-co2", "web", "checkout-tests").start().prompt("tests for the checkout")
    ali_mig.edit("migrations/0042_users.sql")
    W.at(17, 0)
    ali_led = S("alice", "cursor", "t-alice-led", "billing", "ledger-export").start().prompt("export the ledger as CSV")
    car_co2.edit("src/checkout.test.tsx")
    W.at(18, 10)
    ali_led.edit("src/ledger.ts", "src/csv.ts").stop().end()
    W.at(18, 30)
    eve_cur = S("eve", "copilot", "t-eve-cur", "billing", "currency").start().prompt("show prices in the visitor's currency")
    # ---- the last hour: what still runs, and what waits for alice ----
    W.set_shift(max(W.shift, -40 * MIN))  # 40 minutes before now
    for s, f in ((dan_sch, "schema/orders.sql"), (bob_dep, "deploy/run.sh"), (car_co2, "src/cart.ts"),
                 (eve_cur, "src/currency.ts"), (ali_mig, "migrations/0043_orders.sql")):
        s.edit(f)
    W.real_time()
    return {"live_dir": live_dir, "dan_sch": dan_sch, "bob_dep": bob_dep, "ali_mig": ali_mig}


def busy_waits(W, B):
    """What waits for alice, done last, on the real clock: windows and approvals do not wait for hours."""
    page = W.pages["alice"]
    # alice holds what teammates' agents write to hers; dan's agent writes to her migrations session
    print(page.post("/api/settings", {"changes": {"inbound.default": "hold"}, "end_live": False}))
    print(B["dan_sch"].send("alice/migrations", "users.email is unique in my schema now: can your migration add the index first?"))
    # her agent asks her a question, in the same session, through the MCP server beside it
    B["ali_mig"].mcp.call(7, "tools/call", {"name": "ask_user", "arguments": {
        "question": "Drop the old sessions table in the same migration, or keep it a week?"}})
    # bob's git push waits for alice's approval: the gate on platform, bob's computer asks hers
    print(W.in_terminal("bob", "gate", "set", "platform", "command:git push", "--approver", "alice", "--wait", "9m"))
    print(W.in_terminal("bob", "gate", "on"))
    print(W.in_terminal("bob", "grant", "--project", "platform", "alice", "approve", "--for", "2h"))
    # bob and carol join alice's live session, as guests she let watch
    live = until(lambda: next((s for s in page.get(f"/api/view?since={W.today}")["view"]["sessions"]
                               if s.get("live") and s["person"] == "alice"), None), 30)
    if not live:
        raise Step("alice's live session is not in her view")
    for g in ("bob", "carol"):
        page.window(page.post("/api/grant", {"to": g, "right": "watch-full", "project": "storefront", "minutes": 240}))
        j = subprocess.Popen([BIN, "join-session", "--json", f"alice/{live.get('label') or live['id']}"],
                             env=W.env(g), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                             stderr=subprocess.DEVNULL)
        W.bg.append(j)
    gp = B["bob_dep"]
    e = W.env("bob")
    p = subprocess.Popen([BIN, "gate-hook", "claude-code"], env=e, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                         stderr=subprocess.PIPE, cwd=gp.cwd, text=True)
    p.stdin.write(json.dumps({"session_id": gp.sid, "cwd": gp.cwd, "hook_event_name": "PreToolUse",
                              "tool_name": "Bash", "tool_use_id": "toolu_deploy_push", "tool_input": {"command": "git push origin deploy-fix"}}))
    p.stdin.close()
    W.bg.append(p)


# ---------------------------------------------------------------- the quiet days

def quiet(W):
    """alice and bob: in docs nothing ran today (bob worked in it yesterday and last week); in tools one session of
    alice's started six minutes ago and still runs."""
    W.at(9, 0, day=-8)
    team(W, ["alice", "bob"])
    project(W, "alice", "docs", ["acme/docs"], ["bob"])
    project(W, "alice", "tools", ["acme/tools"], ["bob"])
    for who in W.people:
        W.cli(who, "setup", "--no-service")
    S = lambda *a, **k: Session(W, *a, **k)
    W.at(10, 0, day=-6)
    b = S("bob", "claude-code", "q-bob-1", "docs", "guides").start().prompt("a guide for the first week")
    W.at(11, 30, day=-6); b.edit("guides/first-week.md").stop().end()
    W.at(14, 0, day=-1)
    b = S("bob", "codex", "q-bob-2", "docs", "api-reference").start().prompt("the API reference from the code")
    W.at(16, 10, day=-1); b.edit("reference/api.md", "reference/errors.md").stop().end()
    W.set_shift(-6 * MIN)
    a = S("alice", "claude-code", "q-alice-1", "tools", "release-script").start().prompt("a script that tags a release")
    W.set_shift(-2 * MIN)
    a.edit("scripts/release.sh")
    W.real_time()
    return {}


def evening(W):
    """Two friends, ana and ben, one evening that passes midnight: ana's session began at 21:40 yesterday and runs on at
    00:25, where the world's clock stays (the page is opened at that time); ben's ran 22:10 to 23:05, and one of a few
    minutes at 23:50; ben's agent wrote to ana's session at 22:50."""
    W.at(19, 0, day=-3)
    team(W, ["ana", "ben"])
    project(W, "ana", "splitbill", ["acme/splitbill"], ["ben"])
    for who in W.people:
        W.cli(who, "setup", "--no-service")
    S = lambda *a, **k: Session(W, *a, **k)
    W.at(21, 40, day=-1)
    a = S("ana", "claude-code", "e-ana-1", "splitbill", "split-evenly").start().prompt("split the bill evenly, to the cent")
    W.at(21, 52, day=-1); a.edit("src/split.rs")
    W.at(22, 5, day=-1); a.run("cargo test")
    W.at(22, 10, day=-1)
    b = S("ben", "codex", "e-ben-1", "splitbill", "receipts").start().prompt("read the totals from a receipt")
    W.at(22, 30, day=-1); a.edit("src/split.rs", "tests/split.rs")
    W.at(22, 40, day=-1); b.edit("src/receipt.rs")
    W.at(22, 50, day=-1); until(lambda: "Error" not in b.send("ana/split-evenly", "The receipt totals are in src/receipt.rs: split those."), 30, 1)
    W.at(23, 5, day=-1); b.stop().end()
    W.at(23, 20, day=-1); a.edit("src/split.rs")
    W.at(23, 50, day=-1)
    t = S("ben", "claude-code", "e-ben-2", "splitbill", "readme-typo").start().prompt("fix the typo in the readme")
    W.at(23, 53, day=-1); t.edit("README.md"); t.stop().end()
    W.at(23, 58, day=-1); a.edit("src/split.rs")
    W.at(0, 12); a.edit("src/round.rs")
    W.at(0, 20); a.prompt("round the last cent to whoever paid").edit("src/round.rs")
    W.at(0, 25)
    return {}


def keep(W, wait=True):
    """Writes world.json (each person's environment), then waits until the file `stop` appears."""
    info = {"dir": W.D, "people": {}, "shift": W.shift}
    for who in W.people:
        info["people"][who] = {"env": {k: v for k, v in W.env(who).items()
                                       if k.startswith(("HUDDLE", "HOME", "LD_", "PATH", "XDG", "CLAUDE", "CODEX", "USER"))}}
    json.dump(info, open(os.path.join(W.D, "world.json"), "w"), indent=1)
    if not wait:
        return
    print("WORLD", os.path.join(W.D, "world.json"), flush=True)
    stop = os.path.join(W.D, "stop")
    while not os.path.exists(stop):
        time.sleep(1)


def finish(W):
    for p in W.bg:
        try:
            p.kill()
        except Exception:
            pass
    W.finish()


def browser(W, who, specs):
    """Runs page_day_browser.js on `who`'s page; returns {spec name: what its eval gave}."""
    keep(W, wait=False)
    pics = os.environ.get("HUDDLE_DAY_PICS") or W.D
    os.makedirs(pics, exist_ok=True)
    env = dict(os.environ, HUDDLE_BIN=BIN,
               NODE_PATH=subprocess.run(["npm", "root", "-g"], capture_output=True, text=True).stdout.strip())
    out = subprocess.run(["node", os.path.join(ROOT, "tests/e2e/page_day_browser.js"), os.path.join(W.D, "world.json"),
                          who, pics, json.dumps(specs)], env=env, capture_output=True, text=True, timeout=300)
    if out.returncode or "LOGS" in out.stdout:
        raise Step("the browser: " + out.stdout[-2000:] + out.stderr[-2000:])
    got = {}
    for line in out.stdout.splitlines():
        if line.startswith("== "):
            name, _, val = line[3:].partition(" ")
            got[name] = json.loads(val) if val else None
    return got


def pick(n):
    return f"document.querySelectorAll('#plist button[aria-pressed]')[{n}].click()"


# What the screen shows, read in the browser: rows that overlap, waits shown, the axis's first tick.
LOOK = """(()=>{const r=e=>e.getBoundingClientRect(),cv=document.querySelector('#cv');
const ink=e=>{const o=[],w=document.createTreeWalker(e,4);while(w.nextNode()){if(!w.currentNode.data.trim())continue;const g=document.createRange();g.selectNodeContents(w.currentNode);for(const q of g.getClientRects())if(q.width>1)o.push(q)}for(const k of e.querySelectorAll('.k')){const q=k.getBoundingClientRect();if(q.width)o.push(q)}return o},hit=(A,B)=>A.some(a=>B.some(b=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-3&&b.top<a.bottom-3));/* the words and buttons as they stand, not the boxes they may grow to: at 720 a row's end stands on its words' last line */
const boxes=[...cv.querySelectorAll('.lb,.en')].filter(e=>r(e).height>0).map(e=>({c:e.className+' '+e.innerText.slice(0,24),b:ink(e)}));
let hits=[];for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++)if(hit(boxes[i].b,boxes[j].b))hits.push(boxes[i].c+' / '+boxes[j].c)
const loose=[...cv.querySelectorAll('g[data-m] path.f')].map(p=>{const n=p.getTotalLength(),q=[...Array(41)].map((_,i)=>p.getPointAtLength(n*i/40).x);return q.some((x,i)=>i&&x<q[i-1]-.6)?q[0].toFixed()+' to '+q.at(-1).toFixed():null}).filter(Boolean);return{loose,hits,waits:[...cv.querySelectorAll('.en b')].map(b=>b.textContent),stitch:[...cv.querySelectorAll('.tm-fl .mono')].map(e=>e.textContent),
ticks:[...cv.querySelectorAll('.hr')].map(e=>e.textContent),wide:document.documentElement.scrollWidth<=innerWidth}})()"""


def check_busy(W):
    want = {"held", "question", "approval"}
    view = until(lambda: (lambda v: v if want <= {w["kind"] for w in v.get("waiting", [])} else None)(
        W.pages["alice"].get("/api/view?since=0")["view"]), 60) or W.pages["alice"].get("/api/view?since=0")["view"]
    kinds = sorted({w["kind"] for w in view.get("waiting", [])})
    if not want <= set(kinds):
        raise Step(f"alice's waits: {kinds}")
    files = sorted({o["file"].rsplit("/", 1)[-1] for s in view["sessions"] for o in s.get("overlaps", [])})
    if not {"cart.ts", "tax.ts"} <= set(files):
        raise Step(f"overlaps: {files}")
    specs = []
    for w, h in ((1440, 900), (720, 900), (400, 2200)):
        for dark in (0, 1):
            for n, name in ((0, "billing"), (1, "platform"), (2, "storefront")):
                specs.append({"name": f"day-busy-{name}-{w}{'-dark' if dark else ''}", "w": w, "h": h, "dark": dark,
                              "js": pick(n), "eval": LOOK, "full": w == 400,
                              **({"until": "[...document.querySelectorAll('#cv .tm-fl .mono')].some(e=>e.textContent.includes('%s'))"
                                           % {"billing": "tax.ts", "storefront": "cart.ts"}[name]} if w == 1440 and name != "platform" else {})})
    got = browser(W, "alice", specs)
    for name, g in got.items():
        if g["hits"]:
            raise Step(f"{name}: these overlap: {g['hits']}")
        if not g["wide"]:
            raise Step(f"{name}: the page is wider than the window")
        # a message's line runs on in time from the strand that sent it, and never swings back (one sent by a session
        # begun a moment ago once started after now)
        if g.get("loose"):
            raise Step(f"{name}: a message line runs back in time: {g['loose']}")
    plat = got["day-busy-platform-1440"]["waits"]
    for want in ("bob requests your approval", "Your Claude is asking you"):
        if not any(want in w for w in plat):
            raise Step(f"platform at 1440 does not show {want!r}: {plat}")
    if not any("wrote to your Claude Code" in w for w in plat):
        raise Step(f"platform at 1440 does not show the held message: {plat}")
    for name, f in (("storefront", "cart.ts"), ("billing", "tax.ts")):
        if f not in got[f"day-busy-{name}-1440"]["stitch"]:
            raise Step(f"{name}: no stitch for {f}")
    # a long message quoted in the header's line, in a narrow window: the line shortens it and the project names fold, and
    # the two must come to rest (they once set each other off without end, and the page stood still)
    said = "It is on the new host now, with the old one kept read only until Monday so that nothing is lost on the way"
    rest = browser(W, "alice", [{"name": "day-busy-line-720", "w": 720, "h": 900, "js": pick(1), "eval": """(()=>{
const b=document.querySelector('#waits'),k=document.createElement('button'),p=(c,t)=>{const e=document.createElement('span');e.className=c;e.textContent=t;k.append(e);return e};
k.className='k s';p('t9','bob finished Move the staging database to the new host');const s=p('b9','');s.dataset.w=%s;p('d9',', 23:34');b.hidden=false;b.replaceChildren(k);
dispatchEvent(new Event('resize'));
return new Promise(r=>setTimeout(()=>r(s.textContent.length),400))})()""" % json.dumps(said)}])["day-busy-line-720"]
    if not 0 < rest < len(said):
        raise Step(f"the header's line did not shorten what it quotes: {rest}")
    print("busy day: waits", kinds, "overlaps", files, "and", len(got), "screens without overlapping rows", flush=True)


def check_quiet(W):
    got = browser(W, "alice", [
        {"name": "day-none-1440", "js": pick(0), "eval": "document.querySelector('#proj')?.innerText||document.body.innerText"},
        # drawn as a day yet to begin: now, and your strand's open ring on it, with the button where a row has its own
        {"name": "day-none-ring", "js": pick(0), "eval": "(()=>{const q=s=>document.querySelector(s)?.getBoundingClientRect(),n=q('#cv .nw'),r=q('#nonesess svg [data-ring],#nonesess svg circle'),b=q('#nonesess .en button');return n&&r&&b?{off:Math.abs(r.x+r.width/2-n.x),level:Math.abs(r.y+r.height/2-b.y-b.height/2),right:b.x>n.x}:null})()"},
        {"name": "day-one-1440", "js": pick(1), "eval": LOOK},
        {"name": "day-one-400", "w": 400, "h": 900, "js": pick(1), "eval": LOOK}])
    if not re.search(r"No sessions in \S+ today", got["day-none-1440"]):
        raise Step("the empty day: " + got["day-none-1440"][:300])
    ring = got["day-none-ring"]
    if not ring or ring["off"] > 2 or ring["level"] > 4 or not ring["right"]:
        raise Step(f"the empty day's strand: {ring}")
    for name in ("day-one-1440", "day-one-400"):
        g = got[name]
        if g["hits"] or not g["wide"]:
            raise Step(f"{name}: {g}")
    ticks = got["day-one-1440"]["ticks"]
    # six minutes of work: the axis keeps the morning the agreed drawing gives a short day, never the whole day
    hours = {t.split(":")[0] for t in ticks}
    if len(hours) > 5 or len(ticks) < 3:
        raise Step(f"the one-session day's axis: {ticks}")
    print("quiet days: empty project says so; one short session on a morning's axis", ticks, flush=True)


def evening_here():
    """Makes it about eight in the evening here, for this script and all it starts: the busy day is a day that is nearly
    over. In a morning its hours are still to come, all of it falls on one moment, and there is nothing to look at."""
    off = 20 - time.gmtime().tm_hour
    off -= 24 if off > 14 else 0
    os.environ["TZ"] = f"Etc/GMT{'-' if off > 0 else '+'}{abs(off)}"  # (these names count the other way: Etc/GMT-3 is UTC+3)
    time.tzset()


if __name__ == "__main__":
    args = sys.argv[1:]
    evening_here()
    if args and args[0] == "--keep":
        name = args[1]
        W = World(name, {"busy": BUSY, "evening": {"ana": "studio", "ben": "thinkpad"}}.get(name, {"alice": "mbp", "bob": "xps"}))
        try:
            if name == "busy":
                busy_waits(W, busy(W))
            elif name == "evening":
                evening(W)
            else:
                quiet(W)
            keep(W)
        except Step as e:
            print("STEP FAILED:", e, flush=True)
            keep(W)
        finally:
            finish(W)
    else:
        failed = False
        for name, build, check in (("quiet", quiet, check_quiet), ("busy", lambda W: busy_waits(W, busy(W)), check_busy)):
            if args and name not in args:
                continue
            W = World(name, {"busy": BUSY}.get(name, {"alice": "mbp", "bob": "xps"}))
            try:
                build(W)
                check(W)
                print(f"PASS: the {name} day", flush=True)
            except Step as e:
                print("STEP FAILED:", name, e, flush=True)
                failed = True
            finally:
                finish(W)
        # the working folder goes once both days passed (its worlds hold copies of the program), unless asked to keep
        # it; the pictures stay, wherever they are
        if not failed and os.environ.get("HUDDLE_E2E_KEEP") != "1":
            for e in os.listdir(page_story.TOP):
                p = os.path.join(page_story.TOP, e)
                if os.path.abspath(p) != os.path.abspath(SHOTS):
                    shutil.rmtree(p, ignore_errors=True) if os.path.isdir(p) else os.remove(p)
            if not os.listdir(page_story.TOP):
                os.rmdir(page_story.TOP)
        sys.exit(1 if failed else 0)
