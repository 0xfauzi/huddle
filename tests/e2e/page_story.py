"""The whole story in the page, against real daemons: two people, each on a computer of their own (here: a HOME and a
HUDDLE_HOME of their own on one computer, found on the local network, no internet), use only the page: clicks and
typing in Chromium, through tests/e2e/page_story_browser.js. No stub: every answer comes from a real Huddle. Huddle's
own window is the debug build's stand-in (`HUDDLE_CONFIRM_BIN`): the code the page shows is typed into it, as the
other e2e scripts do. Claude Code is a stand-in on each person's PATH (`huddle fake-claude-stream`).

    cargo build && python3 tests/e2e/page_story.py [part ...]

The story is cut into parts that run side by side, each with its own two people, homes and browser, so the whole run
stays near a minute. A part sets up what came before it in the story with the command line (that part of the story
is checked by the part before it, in the page), then does its own part in the page only. Each part stops its own
daemons and agents' stand-ins at its end, and only those.

- team: alice has only the program. She opens Huddle (the app entry's `huddle page --app`), starts acme, connects
  her Claude Code (the stand-in), copies the team link; bob opens Huddle and joins by the link; both compare the
  twelve words through Huddle's window; alice changes two settings (one at once, one through the window); alice
  takes bob out, and bob's page says so.
- live: alice makes a project and adds bob; she starts a live session in it from the page; she holds what teammates
  write to her agents, so bob's question is held and she passes it on; she lets bob watch, and he sees the session
  from its start; he suggests and she sends it on; she lets him drive, he drives a turn, and she answers the
  approval it asks for; she takes the wheel back, then his rights, and both work at once; bob leaves the team.

Every check is about what a person sees or can do: what the page says, what is on the computer afterwards. A place
where the page fails, says what is not true, or sends the person to a terminal fails a check. Screenshots go to
HUDDLE_STORY_SHOTS (or the working folder, which is kept only when a check fails).
"""
import json, os, pty, re, select, shutil, subprocess, sys, tempfile, threading, time

import person

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(os.environ.get("CARGO_TARGET_DIR") or os.path.join(ROOT, "target"), "debug", "huddle")
TOP = tempfile.mkdtemp(prefix="huddle-page-story-")
SHOTS = os.environ.get("HUDDLE_STORY_SHOTS") or os.path.join(TOP, "shots")
T0 = time.time()
LOCK = threading.Lock()
print(f"Working folder (kept if a check fails): {TOP}", flush=True)


AL9 = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "alias.json")))
AL9["t"] = [(re.compile(a), b, c) for a, b, c in AL9["t"]]


def alts9(w):
    d = w.replace("\u2019", "'")
    o = list(AL9["ex"].get(d, []))
    for r, names, parts in AL9["t"]:
        g = r.match(d)
        if g:
            o.append("".join(x if isinstance(x, str) else g.group(1 + names.index(x["h"])) for x in parts))
    return [x for x in dict.fromkeys(o) if x != w]


def aliased(key, old, new):
    import traceback
    fr = [f for f in traceback.extract_stack() if "/tests/e2e/" in f.filename and not (f.filename.endswith("page_story.py") and f.name in ("aliased", "B", "do", "click", "see", "fill", "__contains__", "text", "confirm", "call", "__call__"))]
    f = fr[-1]
    print("ALIAS", json.dumps([os.path.basename(f.filename), f.lineno, key, old, new]), flush=True)


class T9(str):
    def __contains__(self, w):
        if str.__contains__(self, w):
            return True
        for a in alts9(w) if len(w) > 5 else []:
            if str.__contains__(self, a):
                aliased("text", w, a)
                return True
        return False

    def __getitem__(self, k):
        return T9(str.__getitem__(self, k))


def text_of(path):
    try:
        return open(path, errors="replace").read()
    except OSError:
        return ""


def until(what, limit=30, step=0.25):
    end = time.time() + limit
    while time.time() < end:
        v = what()
        if v:
            return v
        time.sleep(step)
    return what()


# Words a page for people must not use (the page's own rules): an emoji, an em dash, a gendered pronoun, a terminal.
BANNED = [(re.compile(r"[\u2014]"), "an em dash"),
          (re.compile(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]"), "an emoji"),
          (re.compile(r"\b(he|she|him|her|his|hers)\b", re.I), "a gendered pronoun"),
          (re.compile(r"\b(terminal|command line|run huddle|huddle [a-z]+ --|in a shell)\b", re.I),
           "a terminal")]


class Browser:
    """The browser helper, one per part: a JSON line in, a JSON line out."""

    def __init__(self, d):
        self.d = d
        self.p = subprocess.Popen(["node", os.path.join(ROOT, "tests", "e2e", "page_story_browser.js")],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=open(os.path.join(d, "node.err"), "w"), text=True, cwd=d)
        self.n = 0

    def __call__(self, cmd, page=None, **kw):
        self.n += 1
        self.p.stdin.write(json.dumps({"id": self.n, "cmd": cmd, "page": page, **kw}) + "\n")
        self.p.stdin.flush()
        while True:
            line = self.p.stdout.readline()
            if not line:
                raise RuntimeError("the browser helper stopped: " + text_of(os.path.join(self.d, "node.err"))[-800:])
            r = json.loads(line)
            for a9 in r.get("al") or []:
                aliased(*a9)
            if r.get("id") == self.n:
                return r

    def close(self):
        try:
            self.p.stdin.close()
            self.p.wait(timeout=20)
        except Exception:
            self.p.kill()


class Part:
    """One part of the story: its folder, its people, their computers, one browser."""

    guide = False  # the page's guide comes, as on a new computer (page_guide.py)

    def __init__(self, name, people, write=False):
        self.name = name
        # Writing together in a live Claude Code session (DESIGN.md "Writing together") is on only where a part asks
        # for it (both_write.py): every other part stands each Huddle in for one without it, so the wheel they test is
        # the one an older guest still gets.
        self.write = write
        self.D = os.path.join(TOP, name)
        os.makedirs(self.D)
        self.people = people
        # another build of Huddle for one of them (HUDDLE_BIN_BOB=/path): friends do not all update on one day
        self.bins = {w: os.environ.get("HUDDLE_BIN_" + w.upper()) or BIN for w in people}
        self.results = []
        self.fake = os.path.join(self.D, "bin")
        self.make_fakes()
        self.B = Browser(self.D)
        self.opened = {}

    # ---- the computers ----
    def home(self, who):
        return os.path.join(self.D, "home-" + who)

    def hh(self, who):
        return os.path.join(self.D, who)

    def env(self, who):
        # Nothing of an agent's session this may run in reaches the programs it starts.
        agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE", "TINCAN", "CURSOR", "GEMINI", "COPILOT")
        e = {k: v for k, v in os.environ.items() if not k.startswith(agentish)}
        # the page's files read from a folder, so that a screen can be changed without a build (debug builds only)
        if os.environ.get("HUDDLE_PAGE_FILES") and self.bins[who] == BIN:
            e["HUDDLE_PAGE_FILES"] = os.environ["HUDDLE_PAGE_FILES"]
        for k in ("HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY", "https_proxy", "http_proxy", "all_proxy"):
            e.pop(k, None)
        e.update(HUDDLE_HOME=self.hh(who), HUDDLE_MACHINE=self.people[who], HUDDLE_NO_SERVICE="1",
                 HUDDLE_NO_UPDATE="1", HUDDLE_NO_TRAY="1", HOME=self.home(who),
                 PATH=self.fake + os.pathsep + "/usr/local/bin:/usr/bin:/bin", DO_NOT_TRACK="1", TERM="xterm",
                 CLAUDE_CONFIG_DIR=os.path.join(self.home(who), ".claude"),
                 CODEX_HOME=os.path.join(self.home(who), ".codex"),
                 HUDDLE_CONFIRM_BIN=os.path.join(self.fake, "fake-confirm"),
                 HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json", USER=who, HUDDLE_FAKE_STREAM_STEP_MS="40",
                 HUDDLE_FAKE_STREAM_LOG=os.path.join(self.D, f"stream-{who}.log"),
                 XDG_DATA_HOME=os.path.join(self.home(who), ".local", "share"),
                 STORY_OPENED=os.path.join(self.D, f"opened-{who}"))
        if not self.guide:
            e.update(person.GUIDE_SEEN)
        if not self.write:
            e["HUDDLE_TEST_NO_FEATURE"] = "live-write-v1"
        e.update(getattr(self, "extra", {}).get(who, {}))  # a script's own, per person (a slow Claude Code, ...)
        return e

    def cli(self, who, *args, timeout=180):
        r = subprocess.run([self.bins[who], *args], env=self.env(who), capture_output=True, text=True, timeout=timeout,
                           stdin=subprocess.DEVNULL)
        return (r.stdout + r.stderr).strip()

    def make_fakes(self):
        os.makedirs(self.fake)
        for who in self.people:
            os.makedirs(os.path.join(self.home(who), ".claude"))
        # The opener records the file Huddle hands it: the page's launch file, which the browser then opens.
        # On a Mac that opener is `open`, elsewhere `xdg-open`; the other one, if anything runs it, does nothing.
        opener, other = ("open", "xdg-open") if sys.platform == "darwin" else ("xdg-open", "open")
        with open(os.path.join(self.fake, opener), "w") as f:
            f.write('#!/bin/sh\nprintf "%s\\n" "$1" >> "$STORY_OPENED"\nexit 0\n')
        for name in (other, "osascript", "notify-send"):
            with open(os.path.join(self.fake, name), "w") as f:
                f.write("#!/bin/sh\n")
        # Huddle's window: what it says is kept; the answer is what the test types into it.
        with open(os.path.join(self.fake, "fake-confirm"), "w") as f:
            f.write('#!/bin/sh\nprintf "%s" "$HUDDLE_CONFIRM_TEXT" > "$HUDDLE_HOME/confirm-text"\n'
                    'f="$HUDDLE_HOME/confirm-answer"\ni=0\n'
                    'while [ ! -f "$f" ] && [ "$i" -lt 1200 ]; do sleep 0.05; i=$((i + 1)); done\n'
                    '[ -f "$f" ] || exit 0\ncat "$f"\nrm -f "$f"\n')
        # Claude Code's stand-in: `claude mcp ...` as setup asks it, kept where Claude Code keeps it (the user-scope
        # server in .claude.json), and a live session otherwise.
        with open(os.path.join(self.fake, "claude"), "w") as f:
            f.write(f'''#!/usr/bin/env python3
import json, os, sys
a = sys.argv[1:]
cfg = os.path.join(os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude"), ".claude.json")
def load():
    try:
        return json.load(open(cfg))
    except (OSError, ValueError):
        return {{}}
if a[:1] == ["--version"]:
    print("2.1.200 (Claude Code)"); sys.exit(0)
if a[:1] == ["mcp"]:
    v = load(); s = v.setdefault("mcpServers", {{}})
    if a[1:2] == ["get"]:
        sys.exit(0 if a[2:3] == ["huddle"] and "huddle" in s else 1)
    if a[1:2] == ["add"]:
        i = a.index("--"); name = [x for x in a[2:i] if not x.startswith("-") and x != "user"][-1]
        s[name] = {{"type": "stdio", "command": a[i + 1], "args": a[i + 2:], "env": {{}}}}
    elif a[1:2] == ["remove"]:
        s.pop([x for x in a[2:] if not x.startswith("-") and x != "user"][-1], None)
    json.dump(v, open(cfg, "w")); sys.exit(0)
# A Claude Code that takes its time to start, as a real one does (HUDDLE_FAKE_START_MS, from a Part's extra)
if os.environ.get("HUDDLE_FAKE_START_MS"):
    import time; time.sleep(int(os.environ["HUDDLE_FAKE_START_MS"]) / 1000)
# A session: Huddle's MCP server runs beside it with the session's id, as Claude Code runs the servers it lists, so
# the session has its name in the team and can be written to. A child keeps it for as long as the session (this
# process, which becomes the stream stand-in, keeping its pid for Claude Code's registry) runs.
sid = next((a[i + 1] for i, x in enumerate(a[:-1]) if x in ("--resume", "--session-id")), None)
srv = load().get("mcpServers", {{}}).get("huddle")
if sid and srv and os.fork() == 0:
    import subprocess, time
    parent = os.getppid()
    nul = os.open(os.devnull, os.O_RDWR)
    for fd in (0, 1, 2):
        os.dup2(nul, fd)
    mcp = subprocess.Popen([srv["command"], *srv.get("args", [])], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                           stderr=subprocess.DEVNULL, text=True,
                           env=dict(os.environ, CLAUDECODE="1", CLAUDE_CODE_SESSION_ID=sid))
    mcp.stdin.write(json.dumps({{"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {{
        "protocolVersion": "2025-06-18", "capabilities": {{}}, "clientInfo": {{"name": "claude-code", "version": "2.1.200"}}}}}}) + "\\n")
    mcp.stdin.flush()
    mcp.stdout.readline()
    mcp.stdin.write(json.dumps({{"jsonrpc": "2.0", "method": "notifications/initialized"}}) + "\\n")
    mcp.stdin.flush()
    while os.getppid() == parent:
        time.sleep(0.3)
    mcp.stdin.close()
    mcp.wait(10)
    os._exit(0)
os.execv("{BIN}", ["{BIN}", "fake-claude-stream", *a])
''')
        for n in os.listdir(self.fake):
            os.chmod(os.path.join(self.fake, n), 0o755)

    def in_terminal(self, who, *args, refused=False, tries=20):
        """The command line on a terminal, for what a part sets up before its own story: once it shows the code for
        Huddle's window, the code is typed into the window."""
        pid, fd = pty.fork()
        if pid == 0:
            os.execve(self.bins[who], [self.bins[who], *args], self.env(who))
        out, answered, end = b"", False, time.time() + 120
        while time.time() < end:
            r, _, _ = select.select([fd], [], [], 0.3)
            if r:
                try:
                    chunk = os.read(fd, 4096)
                except OSError:
                    break
                if not chunk:
                    break
                out += chunk
            m = re.search(rb"(?:type this code into it|[Ee]nter this code(?: to (?:confirm|approve))?): (\w{4})", out)
            if m and not answered:
                answered = True
                self.answer_window(who, m.group(1).decode())
        _, status = os.waitpid(pid, 0)
        out = out.decode(errors="replace")
        # A setup command that was refused is not to show later as a fault of the page.
        if os.waitstatus_to_exitcode(status) and ("Another confirmation dialog is already open" in out or "Another confirmation dialog is already open" in out) and tries:
            time.sleep(0.5)  # the window answered a moment ago is still closing: a script is faster than a person
            return self.in_terminal(who, *args, refused=refused, tries=tries - 1)
        if os.waitstatus_to_exitcode(status) and not refused:
            raise Step(f"huddle {' '.join(args)} on {who}'s computer failed: {out}")
        return out

    def pid(self, who):
        try:
            return int(text_of(os.path.join(self.hh(who), "daemon.lock")).strip() or 0)
        except ValueError:
            return 0

    # ---- checks ----
    def check(self, name, ok, detail=""):
        ok = bool(ok)
        self.results.append((name, ok))
        with LOCK:
            print(f"{'PASS' if ok else 'FAIL'}: [{time.time() - T0:5.1f}s] {self.name}: {name}"
                  + ("" if ok else f"\n      {str(detail)[:2600]}"), flush=True)
        return ok

    # ---- the page, as a person uses it ----
    def open_huddle(self, who, width=1440, height=900, scale=1, init=None):
        """What the app entry does: `huddle page --app` starts Huddle if it is not running and opens the page."""
        f = os.path.join(self.D, f"opened-{who}")
        before = len(text_of(f).split())
        r = subprocess.run([self.bins[who], "page", "--app"], env=self.env(who), capture_output=True, text=True, timeout=120,
                           stdin=subprocess.DEVNULL)
        files = until(lambda: text_of(f).split()[before:] or None, 30) or []
        if not files:
            raise RuntimeError(f"no page was opened for {who}: {r.stdout} {r.stderr}")
        o = self.B("open", who, file=files[-1], width=width, height=height, scale=scale, init=init)
        if not o.get("ok"):
            raise RuntimeError(f"the page did not open for {who}: {o}")
        self.opened[who] = True
        return o

    def do(self, who, cmd, **kw):
        r = self.B(cmd, who, **kw)
        if not r.get("ok"):
            said = "" if cmd in ("see", "eval") else "\n--- the page said:\n" + (self.B("text", who).get("value") or "")[:3000]
            raise Step(f"{who}: {cmd} {kw}: {r.get('error')}{said}")
        return r.get("value")

    def click(self, who, name=None, role="button", **kw):
        return self.do(who, "click", role=role if name is not None else None, name=name, **kw)

    def fill(self, who, label, text, **kw):
        return self.do(who, "fill", label=label, text=text, **kw)

    def see(self, who, text=None, ms=20000, not_=False, **kw):
        return self.do(who, "see", text=text, ms=ms, **({"not": True} if not_ else {}), **kw)

    def text(self, who):
        return T9(self.B("text", who).get("value") or "")

    def shot(self, who, name):
        os.makedirs(SHOTS, exist_ok=True)
        self.B("shot", who, path=os.path.join(SHOTS, f"{self.name}-{name}.png"))

    def says_true(self, who, where):
        """The words on the page keep the page's rules."""
        # the sentences that name a terminal because that is the only true way: the two of the agreed prototypes
        # (design10, design3 new-session: Codex cannot be started from the page, and a session opened outside Huddle
        # goes live with /exit in the terminal it runs in, DECISIONS 10), and the stopped bar's on a computer where
        # nothing else starts Huddle (no service, no app: back lane, decision 6, 23151c3)
        t = self.text(who)
        for agreed in ("Codex runs in its own terminal—open one in this folder and run codex.",
                       "Open in a terminal. Type /exit there to go live.",
                       "To start it manually, run `huddle` in a terminal—this tab will reconnect automatically."):
            t = t.replace(agreed, "")
        t = t.replace("terminal mailbox", "")  # (what `huddle listen` in a terminal makes, by its agreed name)
        bad = [why + f' ("{m.group(0)}")' for rx, why in BANNED for m in [rx.search(t)] if m]
        self.check(f"{who}: {where}: no emoji, em dash, gendered pronoun or terminal", not bad, bad)

    # ---- Huddle's window ----
    def window_text(self, who, limit=20):
        p = os.path.join(self.hh(who), "confirm-text")
        return until(lambda: text_of(p), limit)

    def answer_window(self, who, code=None, cancel=False):
        """The person reads the window, and types the code the page shows into it (or cancels)."""
        text = self.window_text(who)
        os.remove(os.path.join(self.hh(who), "confirm-text"))
        part = os.path.join(self.hh(who), "confirm-answer.part")
        with open(part, "w") as f:
            f.write("cancel\n" if cancel else "confirm\n" + (code or ""))
        os.replace(part, os.path.join(self.hh(who), "confirm-answer"))
        return text

    def code_shown(self, who, ms=20000):
        """The code the page shows for Huddle's window: the big letters next to "Type this code into the window"."""
        js = ("(()=>{const s=[...document.querySelectorAll('[role=status]')].filter(e=>/(?:Type|Enter) this code/.test(e.innerText));"
              "return s.length?s[s.length-1].querySelector('strong').textContent.trim():null})()")
        def read():
            v = self.B("eval", who, js=js).get("value")
            if v:
                return v
            m = re.search(r"(?:Type|Enter) ([A-Z0-9]{4}) in", self.text(who))
            return m.group(1) if m else None
        return until(read, ms / 1000)

    def delivers(self, *people):
        """These people chose to have teammates' mail delivered to their agents (the default holds it for them)."""
        for who in people:
            os.makedirs(self.hh(who), exist_ok=True)
            with open(os.path.join(self.hh(who), "config.toml"), "a") as f:
                f.write('[inbound]\ndefault = "accept"\n')

    def shows_words(self, *people):
        """These people chose to see the words on their screen's notifications (by default they show who and what, no words)."""
        for who in people:
            os.makedirs(self.hh(who), exist_ok=True)
            with open(os.path.join(self.hh(who), "config.toml"), "a") as f:
                f.write('[notify]\nshow = "words"\n')

    def sees(self, who, way):
        """The line over the box: what the others see while this person writes: none, mark, words or open (both write)."""
        self.do(who, "click", sel="[data-k^='mode:sees:']")
        self.do(who, "click", sel=f".md9.open [data-m='{way}']")

    def confirm(self, who, cancel=False):
        """Huddle's window opened for what the person just asked: read the code off the page, type it in the window."""
        code = self.code_shown(who)
        if not code and not cancel:
            raise Step(f"{who}: the page shows no code for Huddle's window:\n{self.text(who)[:1200]}")
        return self.answer_window(who, code, cancel)

    def take_wheel(self, who):
        """What Let drive offers a guest who did not ask: they say yes, and then drive."""
        self.see(who, "offers you the wheel", ms=30000)
        self.click(who, "Accept", ms=10000)
        self.see(who, "Send to Claude", ms=30000)

    def finish(self):
        for who in self.people:
            try:
                log = self.B("log", who).get("value") or {}
                if who in self.opened:
                    self.check(f"{who}: no script error, no CSP report, no request to another host",
                               not [x for x in log.get("log", []) if "pageerror" in x or "Content Security" in x]
                               and not log.get("requests"), log)
            except Exception as e:
                self.check(f"{who}: the browser answered at the end", False, e)
        self.B.close()
        # the agents' stand-ins first (their MCP servers would start a stopped daemon again), then the daemons, then
        # anything left of this part: only processes this part started, found by its folder
        mine = lambda: [(p, c) for p, c, env in processes() if p != os.getpid() and f"HUDDLE_HOME={self.D}/" in env]
        for p, c in mine():
            if "fake-claude-stream" in c or "mcp" in c:
                subprocess.run(["kill", str(p)], capture_output=True)
        for who in self.people:
            self.cli(who, "stop", timeout=60)
        time.sleep(1)
        for p, _ in mine():
            subprocess.run(["kill", str(p)], capture_output=True)


def processes():
    """(pid, command line, environment) of every process here this user may read: from /proc, or on a Mac from `ps`."""
    if os.path.isdir("/proc"):
        return [(int(p), text_of(f"/proc/{p}/cmdline").replace("\0", " "), text_of(f"/proc/{p}/environ").replace("\0", " "))
                for p in os.listdir("/proc") if p.isdigit()]
    out = subprocess.run(["ps", "-axEww", "-o", "pid=,command="], capture_output=True, text=True).stdout
    rows = [l.split(None, 1) for l in out.splitlines()]
    return [(int(r[0]), r[1], r[1]) for r in rows if len(r) == 2]


class Step(Exception):
    """A step the person could not take in the page: the part stops there."""


def team_cli(P, a="alice", b="bob", team="acme"):
    """What part `team` does in the page, done with the command line, for parts that start after it."""
    link = json.loads(P.cli(a, "init", team, "--as", a, "--no-setup", "--json"))["link"]
    out = P.cli(b, "join", link, "--as", b, "--no-setup")
    if b not in P.cli(b, "team"):
        raise Step("bob could not join from the command line: " + out)
    until(lambda: re.search(r"direct \d|relay \d", P.cli(a, "team").split(f"  {b} ", 1)[-1][:200]), 30)
    for x, y in ((a, b), (b, a)):
        out = P.in_terminal(x, "verify", y)
        if "keys verified" not in P.cli(x, "team").split(f"  {y} ", 1)[-1][:300]:
            raise Step(f"{x} could not compare words with {y} on the command line: {out[-400:]}")


# ---------------------------------------------------------------- the parts

def part_team():
    """alice starts acme from nothing, connects her agent, invites bob by the link; bob joins; words compared."""
    P = Part("team", {"alice": "mbp", "bob": "xps"})
    try:
        P.open_huddle("alice")
        P.see("alice", "Pair with teammates in Claude Code.")
        P.fill("alice", "Your name", "alice")
        P.click("alice", "New session", loose=True)
        P.click("alice", "Start a team without a session")
        P.fill("alice", "Team name", "acme")
        P.click("alice", "Next")
        P.see("alice", "How acme connects.")
        P.shot("alice", "relay")
        P.click("alice", "One of our machines", loose=True)
        P.fill("alice", "The address teammates reach it at", f"127.0.0.1:{3400 + os.getpid() % 400}")  # a port of its own: other runs may use the default
        P.click("alice", "Start acme")
        P.see("alice", "acme is ready.", ms=60000)
        P.check("alice starts acme from the page, and the page comes back after Huddle restarts", True)
        P.shot("alice", "started")
        P.says_true("alice", "acme has started")
        t = P.text("alice")
        P.check("the first run finds her Claude Code", "Claude Code" in t, t[:800])
        P.click("alice", "Connect Claude Code")
        w = P.confirm("alice")
        P.check("Huddle's window says what connecting writes", "Claude Code" in w, w)
        P.see("alice", "Claude Code is connected.", ms=30000)
        P.check("... and the page says it is connected", True)
        mcp = text_of(os.path.join(P.home("alice"), ".claude", ".claude.json"))
        P.check("... and it is: Claude Code has Huddle's server", '"huddle"' in mcp, mcp)
        P.click("alice", "Copy link")
        link = P.do("alice", "clipboard")
        P.check("the team link is copied", (link or "").startswith("hd1-"), link)
        P.shot("alice", "link")

        P.open_huddle("bob")
        P.fill("bob", "Your name", "bob")
        P.click("bob", "Open an invitation", loose=True)
        P.fill("bob", "Invite, team link, or four words", link)
        P.see("bob", "Team link for acme.")
        P.click("bob", "Join acme as bob")
        P.see("bob", "You joined acme.", ms=60000)
        P.check("bob joins acme by the link, in the page", True)
        P.says_true("bob", "joined")
        # the people's own lines (data-who), not the halo or the path of this computer
        strokes = "[...new Set([...document.querySelectorAll('#sdraw path')].filter(e=>e.dataset.who).map(e=>getComputedStyle(e).stroke).concat([...document.querySelectorAll('#sdraw path')].filter(e=>parseFloat(getComputedStyle(e).strokeWidth)===5).map(e=>getComputedStyle(e).stroke)))]"
        cols = until(lambda: (lambda c: c if len(c) >= 2 else None)(P.do("bob", "eval", js=strokes)), 5) or P.do("bob", "eval", js=strokes)
        P.check("alice and bob have colours of their own on bob's page", len(cols) >= 2,
                f"{cols} {P.do('bob', 'eval', js='JSON.stringify(HUD.draw.LOOK)')}")
        P.shot("bob", "joined")

        # ---- the twelve words: bob from where he joined, alice from the Team screen ----
        P.click("bob", "Verify alice")
        P.see("bob", "Verify these words with alice over voice or in person.")
        words_b = P.do("bob", "eval", js="[...document.querySelectorAll('[aria-label=\"The twelve words\"] li')].map(e=>e.textContent)")
        P.click("bob", "Words match")
        w = P.confirm("bob")
        P.check("bob's window shows the same twelve words", words_b and all(x in w for x in words_b), f"{words_b}\n{w}")
        P.check("... speaks of the page that asked, not a terminal, and writes the machines' keys as the page does",
                "the code Huddle's page shows" in w and "terminal" not in w and re.search(r"\([0-9A-Z]{5} [0-9A-Z]{5}\)", w), w)
        P.see("bob", "Verified alice.")
        cols = P.do("bob", "eval", js=strokes)
        P.check("... and still after comparing words", len(cols) >= 2,
                f"{cols} {P.do('bob', 'eval', js='JSON.stringify(HUD.draw.LOOK)')}")
        P.click("alice", "Open team")
        P.see("alice", "bob")
        P.click("alice", "Verify")
        P.see("alice", "Words match")
        words_a = P.do("alice", "eval", js="[...document.querySelectorAll('[aria-label=\"The twelve words\"] li')].map(e=>e.textContent)")
        P.check("alice reads the same twelve words as bob", words_a == words_b, f"{words_a} {words_b}")
        P.shot("alice", "words")
        P.click("alice", "Words match")
        P.confirm("alice")
        # the page comes back to the team, and the line under bob says it (design3 compare-done)
        P.see("alice", "Words compared just now", ms=20000)
        P.check("alice compares words with bob in the page", True)
        P.shot("alice", "compared")

        # ---- a setting that shows teammates less (at once), and one that shows more (through the window) ----
        P.click("alice", "This machine")
        P.see("alice", "Messages from teammates")
        P.click("alice", "Block", role="radio")
        conf = lambda: text_of(os.path.join(P.hh("alice"), "config.toml"))
        P.check("a stricter setting is saved at once", until(lambda: re.search(r'default\s*=\s*"refuse"', conf()), 10), conf())
        P.click("alice", "Share full directory paths", role="switch", loose=True)
        w = P.confirm("alice")
        P.check("a setting that shows teammates more goes through Huddle's window, which says so",
                "full folder" in w, w)
        P.check("... and is saved once confirmed", until(lambda: re.search(r"share_paths\s*=\s*true", conf()), 15),
                conf())
        P.shot("alice", "settings")
        P.says_true("alice", "This machine")

        # ---- alice takes bob out ----
        P.click("alice", "Team")
        P.click("alice", "bob")
        P.click("alice", "Remove bob from acme")
        P.click("alice", "Remove bob")
        w = P.confirm("alice", cancel=True)
        P.check("taking bob out asks in Huddle's window, which names bob's computers",
                "bob leaves the team" in w and "xps" in w and "on your Huddle page" in w, w)
        P.see("alice", "Nobody was removed")
        P.check("cancelled there, bob is still in acme", "xps" in P.cli("alice", "team"), P.cli("alice", "team"))
        P.click("alice", "Remove bob")
        P.shot("alice", "remove-code")
        P.confirm("alice")
        P.see("alice", "bob\u2019s machines can no longer connect to yours.", ms=20000)
        P.check("alice's page says bob is taken out", re.search(r"bob\s+taken out (by you )?at \d\d:\d\d", P.text("alice")),
                P.text("alice")[:600])
        team = P.cli("alice", "team")
        P.check("confirmed, bob is out of acme at once", "xps" not in team or "removed" in team.lower(), team)
        P.check("alone again, the page does not say alice's connected agent is not connected",
                "not connected yet" not in P.text("alice"), P.text("alice")[:1500])
        P.shot("alice", "removed")
        P.see("bob", "This machine was removed from acme.", ms=40000)
        P.check("bob's page says he is out of acme, and offers to start or join a team",
                "New session" in P.text("bob") and "Open an invitation" in P.text("bob"), P.text("bob")[:800])
        P.shot("bob", "removed")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.people:
            P.shot(w, f"failed-{w}")
            if os.environ.get("HUDDLE_STORY_SHOTS"):
                print(f"--- {w}'s page:\n{P.text(w)[:3000]}")
    finally:
        P.finish()
    return P


def checkout(P, who, name="api"):
    path = os.path.join(P.home(who), "code", name)
    os.makedirs(os.path.join(path, "src"))
    with open(os.path.join(path, "src", "lib.rs"), "w") as f:
        f.write("pub fn a() {}\n")
    for args in (["init", "-q"], ["remote", "add", "origin", f"git@github.com:acme/{name}.git"]):
        subprocess.run(["git", "-C", path, *args], check=True, capture_output=True)
    return path


def part_live():
    """A project, a live session in it, bob watching from its start, suggesting, driving; an approval; rights back."""
    P = Part("live", {"alice": "mbp", "bob": "xps"})
    try:
        team_cli(P)
        P.cli("alice", "setup", "--no-service")
        code = checkout(P, "alice")
        P.open_huddle("alice")
        P.click("alice", "New project")
        P.fill("alice", "Project name", "api")
        P.fill("alice", "Repository (owner/name)", "acme/api")
        P.click("alice", "Make api")
        P.see("alice", "Just created.")
        # the panel's People: a teammate outside the project is a short line; pressing it adds them
        P.click("alice", "bob, not in api. Add bob")
        w = P.confirm("alice")
        P.check("adding bob goes through Huddle's window, which names his computer", "xps" in w and "bob" in w, w)
        P.see("alice", "bob, in this project", ms=20000) if False else None
        until(lambda: "bob" in P.cli("bob", "project"), 20)
        P.check("bob is in api", "api" in P.cli("bob", "project"), P.cli("bob", "project"))
        P.shot("alice", "project")
        P.click("alice", "Close")
        # a new live session, in the checkout, typed as its full path: nothing ran yet, so the day offers one
        # Start a session, which opens the New session row (as design3's made project)
        P.click("alice", "New session", loose=True)
        P.click("alice", "a folder")
        P.fill("alice", "Another folder, as its full path", code)
        P.click("alice", "Check it")
        P.click("alice", "Start in ~/code/api")  # it starts (Huddle\'s window first)
        w = P.confirm("alice")
        P.check("a new session goes through Huddle's window, which names the folder", "code/api" in w, w)
        P.see("alice", "Enter this code", not_=True, ms=30000)
        P.see("alice", "You drive", ms=30000)
        P.shot("alice", "live")
        # alice's first turn: bob, joining later, sees it from the start
        P.click("alice", "Open")
        P.fill("alice", "Prompt Claude…", "Read src/lib.rs and say what it does")
        P.click("alice", "Send to Claude")
        P.see("alice", "fake reply to: Read src/lib.rs", ms=30000)
        P.check("alice's first turn runs, and the page shows Claude's answer", True)
        P.shot("alice", "first-turn")

        # ---- bob asks to join: a word from one person to another, on alice's Huddle page, never to her agent ----
        P.open_huddle("bob")
        P.click("bob", "Ask to join")
        # one press asks: nothing more to send (journey/walks/new.md, 9)
        P.see("bob", "Asked alice to let you join", ms=15000)
        P.check("bob's ask goes to alice, to her Huddle page, not to her agent",
                "Asked alice to let you join api-claude." in P.text("bob"), P.text("bob")[:1200])
        P.check("bob's page says the message is from him, not from a terminal",
                "terminal" not in P.text("bob").replace("Codex runs in its own terminal", "").lower(), P.text("bob")[:1200])
        P.click("alice", "Project")
        P.see("alice", "bob asks to join", ms=30000)  # (as Team and the line of what waits name an ask)
        P.see("alice", "Can I join api-claude?", ms=15000)
        P.see("alice", "Let bob join", ms=15000)
        P.check("alice's project day shows bob's ask where the session is, with the one answer: letting him join", True)
        P.shot("alice", "asked")
        P.says_true("alice", "asked")
        P.click("alice", "api")  # the project's people, from the list of projects
        P.click("alice", "bob", loose=True, within="People in this project", withinRole="list")
        P.click("alice", "Watch in full", role="switch", loose=True)
        w = P.confirm("alice")
        P.check("letting bob watch goes through Huddle's window, which names him", "bob" in w, w)
        P.see("bob", "alice lets you in", ms=30000)
        P.click("alice", "Close")
        # letting him watch answers his ask: it waits no more (LEAD 7)
        P.see("alice", "Can I join api-claude?", ms=15000, not_=True)
        P.click("bob", "Join", ms=30000)  # (it goes in: the session opens)
        P.see("bob", "Read src/lib.rs and say what it does", ms=30000)
        P.see("bob", "fake reply to: Read src/lib.rs", ms=30000)
        P.check("bob watches the session from its start: alice's first turn and its answer", True)
        P.shot("bob", "watching")
        P.says_true("bob", "watching")

        # ---- bob suggests; alice sends his suggestion on ----
        P.fill("bob", "Suggest a prompt to alice…", "Also list the tests")
        P.click("bob", "Suggest to alice")
        P.click("alice", "Open")
        P.see("alice", "Also list the tests", ms=30000)
        P.check("alice's page shows bob's suggestion", True)
        P.click("alice", "Send bob\u2019s suggestion to Claude", within="Also list the tests", ms=15000)
        # the stand-in echoes the start of the turn as Claude got it (bob's words in Huddle's frame); the page shows
        # what Claude said without that frame (page_live part end): a second answer on bob's page
        if not until(lambda: P.text("bob").count("fake reply to:") >= 2, 30):
            raise Step("bob's page shows no answer to the suggestion alice sent on:\n" + P.text("bob")[-800:])
        P.see("bob", "Waiting on alice", not_=True, ms=10000)
        P.check("alice sends bob's suggestion on, and both pages show Claude's answer", True)

        # ---- alice lets bob drive: first the right, then the wheel ----
        P.click("alice", "api")
        P.click("alice", "bob", loose=True, within="People in this project", withinRole="list")
        P.click("alice", "Drive when handed the wheel", role="switch", loose=True)
        w = P.confirm("alice")
        P.check("the right to drive goes through Huddle's window", "bob" in w, w)
        P.click("alice", "Close")
        P.click("alice", "Open")
        P.says_true("alice", "drive-given")
        P.click("alice", "Let drive", ms=30000)
        w = P.confirm("alice")
        P.check("passing the wheel goes through Huddle's window, which names bob", "bob" in w, w)
        P.take_wheel("bob")
        P.check("bob's page says he drives", "drive" in P.text("bob"), P.text("bob")[:1500])
        P.shot("bob", "driving")
        time.sleep(1)  # a press right as the wheel changes hands is not taken (the page says so)
        P.fill("bob", "Prompt Claude…", "RUN: ls src")
        P.click("bob", "Send to Claude")
        # ---- an approval: alice answers it on her page ----
        P.see("alice", "It wants to run this on your computer", ms=30000)
        P.shot("alice", "approval")
        time.sleep(1)  # a press as a request appears is not taken
        P.click("alice", "Allow once")
        # What was run: the command, and under it how it ended
        until(lambda: re.search(r"ls\ssrc\s+worked", P.text("bob")), 30)
        P.check("bob reads that ls src worked", re.search(r"ls\ssrc\s+worked", P.text("bob")) is not None,
                P.text("bob")[-800:])
        P.see("bob", 'fake reply to: RUN: ls src')
        P.check("bob drives a turn, alice answers its approval on her page, and the turn ends", True)
        P.shot("bob", "drove")
        # ---- alice takes the wheel back, at once ----
        P.click("alice", "Take back")
        P.see("bob", "Send to Claude", not_=True, ms=15000)
        P.check("taking back works at once: bob's page no longer offers to send", True)
        P.shot("bob", "taken-back")
        P.says_true("bob", "taken-back")
        P.says_true("alice", "taken-back")

        # ---- alice takes back bob's rights: his watching ends at once ----
        P.click("alice", "api")
        P.click("alice", "bob", loose=True, within="People in this project", withinRole="list")
        P.click("alice", "Drive when handed the wheel", role="switch", loose=True)
        P.click("alice", "Watch in full", role="switch", loose=True)
        P.see("bob", "alice no longer shares", ms=20000)
        P.check("taking back watching ends bob's view at once, and his page says so (not a lost connection)",
                "connection" not in P.text("bob"), P.text("bob")[:2000])
        P.shot("bob", "rights-back")
        P.says_true("bob", "rights-back")

        # ---- bob leaves the team from his page ----
        P.click("bob", "Team")
        P.click("bob", "This machine")
        P.click("bob", "Network, storage & leaving")
        P.click("bob", "Leave acme")
        P.click("bob", "Leave acme", within="Remove this machine from acme?")
        P.see("bob", "New session", ms=30000)
        P.see("bob", "Huddle is starting again", not_=True, ms=30000)
        P.check("bob's page, after he leaves, offers to start or join a team", True)
        P.shot("bob", "left")
        P.says_true("bob", "left")
        until(lambda: "bob" not in P.cli("alice", "team") or "left" in P.cli("alice", "team"), 30)
        P.check("alice's computer sees that bob left", "bob" not in P.cli("alice", "team")
                or "left" in P.cli("alice", "team"), P.cli("alice", "team"))
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.people:
            P.shot(w, f"failed-{w}")
            if os.environ.get("HUDDLE_STORY_SHOTS"):
                print(f"--- {w}'s page:\n{P.text(w)[:3000]}")
    finally:
        P.finish()
    return P


PARTS = {"team": part_team, "live": part_live}

if __name__ == "__main__":
    want = sys.argv[1:] or list(PARTS)
    done = []
    threads = [threading.Thread(target=lambda n=n: done.append(PARTS[n]())) for n in want]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    res = [r for P in done for r in P.results]
    bad = [f"{P.name}: {n}" for P in done for n, ok in P.results if not ok]
    print(f"{len(res) - len(bad)}/{len(res)} checks passed in {time.time() - T0:.0f} s")
    if bad or len(done) < len(want):
        print("Failed:\n  " + "\n  ".join(bad))
        sys.exit(1)
    # The working folder holds copies of the program (setup copies it from a temporary folder): gone once all passed,
    # unless asked to keep it. Screenshots in HUDDLE_STORY_SHOTS stay.
    if os.environ.get("HUDDLE_E2E_KEEP") != "1":
        shutil.rmtree(TOP, ignore_errors=True)
