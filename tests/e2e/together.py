"""Working together between three running Huddles (docs/together.md): the knock, looking, the mark that someone writes,
the strip on the local programs' socket, and who may act.

    cargo build && HUDDLE_OLD_BIN=<an older huddle> python3 tests/e2e/together.py

bob (xps) and alice (mbp) run this build; carol (air) runs the older build HUDDLE_OLD_BIN names (main before working
together). Each has a HOME and HUDDLE_HOME of their own on this computer, found on the local network: no internet. bob's
session is `huddle fake-claude-session` (the debug build's stand-in for Claude Code, which never contacts a model) in a
checkout project web lists. What alice's and bob's surfaces would show is read from their Huddles' local programs'
socket, as the Claude Code add-on and the status line will (`GET /strip?follow=1`, a stream held open), so every time
is from one Huddle's act to the other Huddle's push.

Huddle takes an act from a local program only when no process it was started from is an agent's. This script is run
from inside an agent's session, so it first starts itself again detached from it (a new session, its parent gone, the
agent's variables out): a person's terminal, as far as Huddle can tell. That it can is the honest limit of the guard,
shown at the end.

Checks, in order:
- a knock to alice, who may not watch bob's session yet: Huddle's window on bob's computer first (it names alice and
  what she will see), then one send carries the ask, the place and the right; alice's strip has it with its keys; bob's
  says where it is (on alice's computer, then shown where alice is);
- alice answers later (bob reads "in 10 minutes" with the time), then on my way, then look: both strips say alice
  follows web-bob, and bob's knock says alice is looking;
- the mark: bob writes, alice's strip says bob is writing, and it is gone within about 3 s after he stops (with and
  without a word that he stopped); alice writes, bob sees it; quiet sends nothing; no mark frame on the wire holds
  anything but who, where and on or off;
- a second knock needs no window (the right is there) and arrives as fast; withdraw; ask carol instead;
- carol's Huddle is older: the knock goes to her as a message she can read, the link to her stays up, and alice's
  strip says her Huddle is too old;
- alice's Huddle stopped: the knock waits ("offline, it waits ... until web-bob ends") and arrives when it starts
  again; bob's Huddle restarted: what he asked and what waits are still there on both sides, and alice follows again;
- a cut link (alice's computer frozen for 40 s): the follow ends on bob's side and comes back by itself;
- a stranger: a knock to nobody in the team, a Huddle of another team, a malformed and an oversized act, and an act
  from a program an agent started (its own variables, or a grandchild with clean ones) are refused in plain words;
- asking to look at a session that is not shared yet: alice asks to look at bob's second session; bob shares it
  (window); alice looks;
- alice taken out of the team in the middle: bob's knock to her says she is no longer in the team, she follows no
  more, her Huddle's frames are refused.
The time of each knock and mark from one side to the other is printed (min, median, max, n).
"""
import http.client as hc
import json, os, pty, re, select, shutil, signal, socket, statistics, subprocess, sys, tempfile, threading, time, uuid

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
NEW = os.path.join(os.environ.get("CARGO_TARGET_DIR") or os.path.join(ROOT, "target"), "debug", "huddle")
OLD = os.environ.get("HUDDLE_OLD_BIN", "")
AGENTISH = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE_AGENT", "TINCAN", "CURSOR", "GEMINI", "COPILOT", "OPENCODE")

# ---- run detached from whatever agent started this, as a person's terminal is ----
if os.environ.get("TOGETHER_DETACHED") != "1":
    if not OLD or not os.access(OLD, os.X_OK):
        print("HUDDLE_OLD_BIN must name an older huddle (main before working together): see the top of this file")
        sys.exit(2)
    done = tempfile.mktemp(prefix="together-exit-")
    env = {k: v for k, v in os.environ.items() if not k.startswith(AGENTISH)}
    env.update(TOGETHER_DETACHED="1", TOGETHER_DONE=done)
    if os.fork() == 0:
        os.setsid()
        if os.fork() == 0:
            os.execve(sys.executable, [sys.executable, os.path.abspath(__file__), *sys.argv[1:]], env)
        os._exit(0)
    while not os.path.exists(done):
        time.sleep(0.5)
    time.sleep(0.2)
    code = int(open(done).read().strip() or 1)
    os.remove(done)
    sys.exit(code)

sys.path.insert(0, HERE)
from leftovers import stop_at_exit  # noqa: E402

D = tempfile.mkdtemp(prefix="huddle-together-")
PEOPLE = {"bob": "xps", "alice": "mbp", "carol": "air", "dave": "box"}
BIN = {"bob": NEW, "alice": NEW, "carol": OLD, "dave": NEW}
H = {w: os.path.join(D, w) for w in PEOPLE}
TAP = {w: os.path.join(D, f"{w}.tap") for w in PEOPLE}
FAKE_BIN = os.path.join(D, "bin")
REPO = os.path.join(D, "work", "web")
T0 = time.time()
results = []
TIMES = {"knock": [], "mark on": [], "mark off (no word)": [], "mark off (said)": [], "answer": []}
stop_at_exit(D)
print(f"Working folder (kept if a check fails): {D}", flush=True)


def check(name, ok, detail=""):
    ok = bool(ok)
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}: [{time.time() - T0:6.1f}s] {name}" + ("" if ok else f"\n      {str(detail)[:2000]}"),
          flush=True)
    return ok


def home(who):
    return os.path.join(D, "home-" + who)


def env(who, **extra):
    e = {k: v for k, v in os.environ.items() if not k.startswith(AGENTISH + ("HUDDLE", "TOGETHER"))}
    for k in ("HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY", "https_proxy", "http_proxy", "all_proxy"):
        e.pop(k, None)
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=PEOPLE[who], HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HOME=home(who), PATH=FAKE_BIN + os.pathsep + "/usr/local/bin:/usr/bin:/bin",
             CLAUDE_CONFIG_DIR=os.path.join(home(who), ".claude"), DO_NOT_TRACK="1", TERM="xterm",
             HUDDLE_WIRE_TAP=TAP[who], HUDDLE_CONFIRM_BIN=os.path.join(FAKE_BIN, "fake-confirm"),
             HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json", HUDDLE_NO_BROWSER="1", USER=who)
    e.update(extra)
    return e


def cli(who, *args, cwd=None, timeout=180, **extra):
    r = subprocess.run([BIN[who], *args], env=env(who, **extra), capture_output=True, text=True, timeout=timeout,
                       cwd=cwd or home(who), stdin=subprocess.DEVNULL)
    return (r.stdout + r.stderr).strip()


def until(what, limit=45, step=0.1):
    end = time.time() + limit
    while time.time() < end:
        v = what()
        if v:
            return v
        time.sleep(step)
    return what()


def in_terminal(who, args, confirm=True):
    """The CLI on a terminal; once it shows the window's code, the person types it into the window (or closes it).
    Returns what it printed, the window's text, and when the code was typed."""
    pid, fd = pty.fork()
    if pid == 0:
        os.chdir(home(who))
        os.execve(BIN[who], [BIN[who], *args], env(who))
    out, typed, end = b"", None, time.time() + 170
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.1)
        if r:
            try:
                chunk = os.read(fd, 4096)
            except OSError:
                break
            if not chunk:
                break
            out += chunk
        m = re.search(rb"(?:type this code into it|[Ee]nter this code(?: to (?:confirm|approve))?): (\w{4})", out)
        if m and typed is None:
            until(lambda: os.path.exists(os.path.join(H[who], "confirm-text")), 20)
            part = os.path.join(H[who], "confirm-answer.part")
            with open(part, "w") as f:
                f.write(("confirm\n" + m.group(1).decode()) if confirm else "cancel\n")
            typed = time.time()
            os.replace(part, os.path.join(H[who], "confirm-answer"))
    try:
        os.waitpid(pid, 0)
    except ChildProcessError:
        pass
    text = ""
    p = os.path.join(H[who], "confirm-text")
    if os.path.exists(p):
        text = open(p).read()
        os.remove(p)
    return re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", out.decode(errors="replace")), text, typed


def team(who):
    try:
        return json.loads(cli(who, "team", "--json"))
    except ValueError:
        return {}


def online_count(who):
    return sum(1 for x in team(who).get("members", []) if x.get("online"))


# ---- the local programs' socket, as the add-on and the status line use it ----

def sock_path(who):
    return os.path.join(H[who], "network-together.sock")


def http(who, method, path, body=None, timeout=10):
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.settimeout(timeout)
    s.connect(sock_path(who))
    data = b"" if body is None else (body if isinstance(body, bytes) else json.dumps(body).encode())
    s.sendall(f"{method} {path} HTTP/1.1\r\nHost: huddle\r\nContent-Type: application/json\r\n"
              f"Content-Length: {len(data)}\r\nConnection: close\r\n\r\n".encode() + data)
    buf = b""
    while True:
        try:
            c = s.recv(65536)
        except socket.timeout:
            break
        if not c:
            break
        buf += c
    s.close()
    head, _, rest = buf.partition(b"\r\n\r\n")
    status = int(head.split(b" ")[1]) if head else 0
    if b"chunked" in head.lower():
        out, r = b"", rest
        while r:
            n, _, r = r.partition(b"\r\n")
            n = int(n or b"0", 16)
            if n == 0:
                break
            out, r = out + r[:n], r[n + 2:]
        rest = out
    try:
        return status, json.loads(rest.decode().strip().splitlines()[0])
    except (ValueError, IndexError):
        return status, rest.decode(errors="replace")


def answer_window(who, r, confirm=True):
    """An act that opened Huddle's window: the person types its code there (or closes it). The window's text."""
    code = (r.get("window") or {}).get("code")
    if not code:
        return ""
    until(lambda: os.path.exists(os.path.join(H[who], "confirm-text")), 20)
    part = os.path.join(H[who], "confirm-answer.part")
    with open(part, "w") as f:
        f.write(("confirm\n" + code) if confirm else "cancel\n")
    os.replace(part, os.path.join(H[who], "confirm-answer"))
    p = os.path.join(H[who], "confirm-text")
    text = open(p).read() if os.path.exists(p) else ""
    if os.path.exists(p):
        os.remove(p)
    return text


def act(who, **a):
    return http(who, "POST", "/act", a)[1]


def strip(who):
    return http(who, "GET", "/strip")[1]


class Follow:
    """A program holding `GET /strip?follow=1` open, as the add-on will: each strip with the time it came."""

    def __init__(self, who):
        self.who, self.lines, self.stop, self.lock = who, [], False, threading.Lock()
        self.t = threading.Thread(target=self.run, daemon=True)
        self.t.start()

    def run(self):
        while not self.stop:
            try:
                s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
                s.connect(sock_path(self.who))
                s.sendall(b"GET /strip?follow=1 HTTP/1.1\r\nHost: huddle\r\n\r\n")
                buf = b""
                while not self.stop:
                    c = s.recv(65536)
                    if not c:
                        break
                    buf += c
                    # chunked: take each whole JSON line from the payload, whatever the chunk framing
                    for line in re.findall(rb"\{.*\}\n", buf):
                        pass
                    while b"\n{" in buf or buf.startswith(b"{"):
                        i = buf.find(b"{")
                        j = buf.find(b"}\n", i)
                        if j < 0:
                            break
                        try:
                            v = json.loads(buf[i:j + 1])
                            with self.lock:
                                self.lines.append((time.time(), v))
                        except ValueError:
                            pass
                        buf = buf[j + 2:]
                s.close()
            except OSError:
                pass
            time.sleep(0.3)

    def last(self):
        with self.lock:
            for t, v in reversed(self.lines):
                if v.get("v") == 1:
                    return v
        return {}

    def first_after(self, t0, pred, limit=30):
        """The time of the first strip at or after `t0` that passes `pred` (None: not in `limit` s)."""
        end = time.time() + limit
        while time.time() < end:
            with self.lock:
                for t, v in self.lines:
                    if t >= t0 and v.get("v") == 1 and pred(v):
                        return t
            time.sleep(0.02)
        return None


class Page:
    """A person's Huddle page, driven by raw HTTP as page.js drives it: its token, and its event stream."""

    def __init__(self, who):
        f = cli(who, "page", "--print").splitlines()[-1].strip()
        t = open(f, errors="replace").read()
        self.port = int(re.search(r"http://127\.0\.0\.1:(\d+)/claim", t).group(1))
        code = re.search(r'name="code" value="([0-9a-f]+)"', t).group(1)
        s, b = self.request("POST", "/claim", {"Origin": "null", "Content-Type": "application/x-www-form-urlencoded"},
                            f"code={code}".encode())
        m = re.search(rb'"token":"([0-9a-f]{32})"', b)
        self.token = m.group(1).decode() if m else None
        self.lines = []
        threading.Thread(target=self.read, daemon=True).start()

    def request(self, method, path, headers, body=b""):
        c = hc.HTTPConnection("127.0.0.1", self.port, timeout=60)
        try:
            c.request(method, path, body=body, headers={"Host": f"127.0.0.1:{self.port}", **headers})
            r = c.getresponse()
            return r.status, r.read()
        except OSError:
            return 0, b""
        finally:
            c.close()

    def read(self):
        c = hc.HTTPConnection("127.0.0.1", self.port, timeout=600)
        try:
            c.request("GET", "/events", headers={"Host": f"127.0.0.1:{self.port}", "X-Huddle-Token": self.token,
                                                 "Sec-Fetch-Site": "same-origin"})
            r = c.getresponse()
            while True:
                line = r.readline()
                if not line:
                    break
                if line.strip():
                    self.lines.append((time.time(), json.loads(line)))
        except (OSError, ValueError, hc.HTTPException):
            pass

    def strips(self):
        return [(t, v) for t, v in self.lines if v.get("k") == "strip"]

    def get(self, path):
        s, b = self.request("GET", path, {"X-Huddle-Token": self.token, "Sec-Fetch-Site": "same-origin"})
        try:
            return s, json.loads(b or b"null")
        except ValueError:
            return s, b

    def post(self, path, obj):
        s, b = self.request("POST", path, {"X-Huddle-Token": self.token, "Sec-Fetch-Site": "same-origin",
                                           "Origin": f"http://127.0.0.1:{self.port}",
                                           "Content-Type": "application/json"}, json.dumps(obj).encode())
        try:
            return s, json.loads(b or b"null")
        except ValueError:
            return s, b


def waits_from(s, who, kind="knock"):
    return [w for w in s.get("waits", []) if w.get("from") == who and w.get("kind") == kind]


def asked_to(s, who):
    return [a for a in s.get("asked", []) if a.get("to") == who]


def session_in(s, sid):
    return next((x for x in s.get("sessions", []) if x.get("session") == sid), {})


def summary(name, xs):
    if not xs:
        print(f"time, {name}: none measured", flush=True)
        return
    xs = sorted(xs)
    print(f"time, {name}, s: min {xs[0]:.3f}, median {statistics.median(xs):.3f}, max {xs[-1]:.3f}, n {len(xs)}",
          flush=True)


def tap_frames(who):
    out = []
    if not os.path.exists(TAP[who]):
        return out
    for line in open(TAP[who], errors="replace"):
        try:
            out.append(json.loads(line))
        except ValueError:
            pass
    return out


def together_frames(who):
    """Working-together frames this machine wrote or read, as its wire tap kept them."""
    out = []
    for r in tap_frames(who):
        data = r.get("frame") or r.get("data") or r
        if isinstance(data, str):
            try:
                data = json.loads(data)
            except ValueError:
                continue
        if isinstance(data, dict) and data.get("t") == "together":
            out.append((r.get("dir"), data.get("frame")))
    return out


# ---- the computers ----
os.makedirs(FAKE_BIN)
for w in PEOPLE:
    os.makedirs(os.path.join(home(w), ".claude"))
for name in ("open", "xdg-open", "osascript", "notify-send"):
    with open(os.path.join(FAKE_BIN, name), "w") as f:
        f.write("#!/bin/sh\n")
with open(os.path.join(FAKE_BIN, "fake-confirm"), "w") as f:
    f.write('#!/bin/sh\nprintf "%s" "$HUDDLE_CONFIRM_TEXT" > "$HUDDLE_HOME/confirm-text"\n'
            'f="$HUDDLE_HOME/confirm-answer"\ni=0\n'
            'while [ ! -f "$f" ] && [ "$i" -lt 1200 ]; do sleep 0.05; i=$((i + 1)); done\n'
            '[ -f "$f" ] || exit 0\ncat "$f"\nrm -f "$f"\n')
for n in os.listdir(FAKE_BIN):
    os.chmod(os.path.join(FAKE_BIN, n), 0o755)

fakes = {}
follows = {}
code = 1
try:
    print(f"this build: {NEW}\nolder build (carol): {OLD}", flush=True)
    link = json.loads(cli("bob", "init", "acme", "--as", "bob", "--no-setup", "--json"))["link"]
    for w in ("alice", "carol"):
        out = cli(w, "join", link, "--as", w, "--no-setup")
        check(f"{w} joins bob's team ({'older build' if BIN[w] == OLD else 'this build'})", w in cli(w, "team"), out)
    check("the three computers are connected", until(lambda: all(online_count(w) == 3 for w in ("bob", "alice")), 120, 0.5),
          cli("bob", "team"))
    # Claude Code on Huddle, in bob's own test profile: its MCP server listed, as `huddle setup` leaves it.
    with open(os.path.join(home("bob"), ".claude", ".claude.json"), "w") as f:
        json.dump({"mcpServers": {"huddle": {"type": "stdio", "command": NEW, "args": ["mcp"]}}}, f)
    os.makedirs(REPO)
    for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/web.git"]):
        subprocess.run(["git", "-C", REPO, *args], check=True, capture_output=True)
    out = cli("bob", "project", "create", "web", cwd=REPO) + cli("bob", "project", "add", "web", "alice", "carol")
    check("bob makes project web with alice and carol in it", "alice" in out and "carol" in out, out)

    def start_session(sid, name):
        log = os.path.join(D, f"{name}.log")
        f = open(os.path.join(D, f"{name}.out"), "w")
        fakes[name] = subprocess.Popen([NEW, "fake-claude-session", "--session-id", sid, "--cwd", REPO, "--log", log,
                                        "--step-ms", "300"], env=env("bob"), stdin=subprocess.PIPE, stdout=f,
                                       stderr=subprocess.STDOUT, cwd=REPO)

    def bobs_sessions():
        s = strip("bob")
        return s

    start_session(str(uuid.uuid4()), "web-bob")

    def own_sessions():
        ids = []
        for line in cli("bob", "watch", "--once", "--json").splitlines():
            try:
                r = json.loads(line)
            except ValueError:
                continue
            if r.get("type") == "event" and r.get("agent") == "claude-code" and r["session"] not in ids:
                ids.append(r["session"])
        return ids
    ids = until(own_sessions, 30, 0.5) or []
    check("bob's session runs and has its id", len(ids) == 1, ids)
    S1 = ids[0] if ids else "?"
    check("alice's computer has seen it", until(lambda: S1 in cli("alice", "watch", "--once", "--json"), 30, 0.5))

    for w in ("alice", "carol"):
        out, text, _ = in_terminal("bob", ["verify", w])
        check(f"bob verifies {w}'s keys in the window", f"Verified {w}" in out, out)

    follows["alice"], follows["bob"] = Follow("alice"), Follow("bob")
    check("alice's and bob's local programs' sockets stream the strip",
          until(lambda: follows["alice"].last() and follows["bob"].last(), 20), (follows["alice"].lines[-3:],))
    s = follows["alice"].last()
    check("alice's strip names bob and carol and the Huddle each runs",
          {p["name"]: p["huddle"] for p in s.get("people", [])} == {"bob": "current", "carol": "old"}, s.get("people"))
    check("alice's strip says carol's Huddle is too old for knocks", any("carol" in n and "too old" in n for n in s.get("notes", [])),
          s.get("notes"))

    # ---- 1. the knock, with the right that is new ----
    words = "the last retry calls twice, why?"
    out, wtext, typed = in_terminal("bob", ["knock", "alice", *words.split()])
    check("knocking alice, who may not watch web-bob yet, opens Huddle's window on bob's computer first",
          typed is not None and "alice" in wtext and "watch" in wtext, (out, wtext))
    check("the window says what alice will see, and not the files",
          "not the files" in wtext and "Taking it back works at once" in wtext, wtext)
    t = follows["alice"].first_after(typed or time.time(), lambda v: waits_from(v, "bob"))
    if t:
        TIMES["knock"].append(t - typed)
    s = follows["alice"].last()
    w = (waits_from(s, "bob") or [{}])[0]
    check("one send: alice's strip has the knock with the place and the words",
          w.get("label") and w.get("session") == S1 and w.get("words") == words and "bob asks you to look at" in w.get("line", ""), s)
    check("…with its keys: 1 look, 2 in 10 minutes, 3 not now, and on my way",
          [k["answer"] for k in w.get("keys", [])] == ["look", "later", "not_now"]
          and [a["answer"] for a in w.get("also", [])] == ["on_my_way"], w)
    check("…and the right came with it: alice holds watch-full over web-bob",
          until(lambda: "watch-full" in cli("alice", "grants"), 10), cli("alice", "grants"))
    K1 = w.get("id")
    st = until(lambda: (asked_to(follows["bob"].last(), "alice") or [{}])[0].get("stage") == "shown"
               and asked_to(follows["bob"].last(), "alice")[0], 10)
    check("bob's strip says it is on alice's computer", st and "On alice's computer since" in st.get("line", ""),
          asked_to(follows["bob"].last(), "alice"))

    # ---- 2. answers (the first from alice's page) ----
    PA = Page("alice")
    check("alice's page opens", PA.token)
    st = until(lambda: next((v for _, v in reversed(PA.strips()) if waits_from(v, "bob")), None), 15)
    check("alice's page has the strip on its event stream, with bob's knock", st and waits_from(st, "bob")[0]["id"] == K1,
          PA.lines[-3:])
    s_, v_ = PA.get("/api/together/strip")
    check("…and from GET /api/together/strip", s_ == 200 and waits_from(v_, "bob"), (s_, v_))
    s_, v_ = PA.request("GET", "/api/together/strip", {"Sec-Fetch-Site": "same-origin"})
    check("…which needs the page's token", s_ in (401, 403), (s_, v_))
    t0 = time.time()
    s_, r = PA.post("/api/together/act", {"act": "answer", "id": K1, "answer": "later"})
    check("alice answers in 10 minutes, on her page", s_ == 200 and r.get("ok"), (s_, r))
    t = follows["bob"].first_after(t0, lambda v: (asked_to(v, "alice") or [{}])[0].get("stage") == "later")
    if t:
        TIMES["answer"].append(t - t0)
    a = (asked_to(follows["bob"].last(), "alice") or [{}])[0]
    check("bob reads: alice: in 10 minutes (the time)", re.fullmatch(r"alice: in 10 minutes \(\d\d:\d\d\)", a.get("line", "")), a)
    check("…ten minutes counted by bob's own clock, not by a time alice's computer sent",
          a.get("until") and 9.5 * 60000 < a["until"] - a["since"] <= 10 * 60000, a)
    check("…and it waits no more in alice's strip until then", not waits_from(follows["alice"].last(), "bob"),
          follows["alice"].last().get("waits"))
    r = act("alice", act="answer", id="bob", answer="on_my_way")
    check("alice changes her mind, naming bob, not the knock: on my way", r.get("ok") and until(lambda: (asked_to(follows["bob"].last(), "alice") or [{}])[0].get("line") == "alice: on my way", 10),
          (r, asked_to(follows["bob"].last(), "alice")))
    t0 = time.time()
    r = act("alice", act="answer", id=K1, answer="look")
    check("alice looks", r.get("ok"), r)
    t = follows["bob"].first_after(t0, lambda v: session_in(v, S1).get("follows") == ["alice"])
    if t:
        TIMES["answer"].append(t - t0)
    check("bob's strip: alice follows web-bob, and his knock says alice is looking",
          t and (asked_to(follows["bob"].last(), "alice") or [{}])[0].get("stage") == "looking", follows["bob"].last())
    x = until(lambda: session_in(follows["alice"].last(), S1).get("state") == "in" and session_in(follows["alice"].last(), S1), 10)
    check("alice's strip: she is in web-bob, bob drives, she follows", x and x.get("drives") == "bob" and x.get("follows") == ["alice"],
          follows["alice"].last().get("sessions"))

    # ---- 3. the mark ----
    def bob_writes_seen(v):
        return session_in(v, S1).get("writing") == ["bob"]

    for i in range(5):
        t0 = time.time()
        r = act("bob", act="writing", session=S1, on=True)
        if i == 0:
            check("bob writes: his own surface hears who sees it", r.get("seen_by") == ["alice"], r)
        t = follows["alice"].first_after(t0, bob_writes_seen, 10)
        if t:
            TIMES["mark on"].append(t - t0)
        if i == 0:
            check("alice's strip: bob is writing", t is not None, follows["alice"].last())
        # he goes on writing for 2 s, then stops without a word
        end = time.time() + 2
        while time.time() < end:
            act("bob", act="writing", session=S1, on=True)
            time.sleep(0.25)
        t0 = time.time()
        t = follows["alice"].first_after(t0, lambda v: not bob_writes_seen(v), 10)
        if t:
            TIMES["mark off (no word)"].append(t - t0)
        time.sleep(0.5)
    check("…gone within about 3 s after he stops, with no word that he stopped",
          TIMES["mark off (no word)"] and max(TIMES["mark off (no word)"]) <= 3.2, TIMES["mark off (no word)"])
    for i in range(3):
        act("bob", act="writing", session=S1, on=True)
        follows["alice"].first_after(time.time() - 0.2, bob_writes_seen, 10)
        t0 = time.time()
        act("bob", act="writing", session=S1, on=False)
        t = follows["alice"].first_after(t0, lambda v: not bob_writes_seen(v), 10)
        if t:
            TIMES["mark off (said)"].append(t - t0)
    check("…and at once when he says he stopped", TIMES["mark off (said)"] and max(TIMES["mark off (said)"]) < 1.5,
          TIMES["mark off (said)"])
    t0 = time.time()
    act("alice", act="writing", session=S1, on=True)
    t = follows["bob"].first_after(t0, lambda v: session_in(v, S1).get("writing") == ["alice"], 10)
    check("alice writes: bob's strip says so", t is not None, follows["bob"].last().get("sessions"))
    if t:
        TIMES["mark on"].append(t - t0)
    act("alice", act="writing", session=S1, on=False)
    r = act("bob", act="quiet", on=True)
    t0 = time.time()
    for _ in range(8):
        act("bob", act="writing", session=S1, on=True)
        time.sleep(0.25)
    check("quiet: bob writes and alice sees nothing", r.get("ok") and follows["alice"].first_after(t0, bob_writes_seen, 2) is None,
          follows["alice"].last().get("sessions"))
    act("bob", act="quiet", on=False)
    marks = [f for _, f in together_frames("bob") if f.get("k") == "mark"]
    check("every mark frame on the wire holds who, where and on or off, never words",
          marks and all(set(f) == {"k", "session", "who", "on"} for f in marks), marks[:3])

    # ---- 4. a second knock: no window; withdraw; instead ----
    act("alice", act="stop_looking")
    time.sleep(10.5)  # one knock to the same person each 10 s
    t0 = time.time()
    # Words with a terminal's controls in them (a window title, a link, a clear screen, a bell): they arrive plain.
    r = act("bob", act="knock", to="alice", words="and now\x1b]0;owned\x07 the\x1b]8;;http://x\x1b\\\x1b[2J\x07 cap")
    t = follows["alice"].first_after(t0, lambda v: any(w["words"] == "and now the cap" for w in waits_from(v, "bob")))
    check("a second knock needs no window: the right is there", r.get("ok") and "window" not in r and t, r)
    check("…and its words reach alice with no terminal control left in them, not even a window title's",
          t and all("owned" not in w["line"] and "\x1b" not in w["line"] for w in waits_from(follows["alice"].last(), "bob")),
          waits_from(follows["alice"].last(), "bob"))
    if t:
        TIMES["knock"].append(t - t0)
    r = act("bob", act="knock", to="alice", words="again")
    check("a third at once is refused in plain words", r.get("error") == "too_fast" and "wait a few seconds" in r.get("words", ""), r)
    K2 = (asked_to(follows["bob"].last(), "alice") or [{}])[0].get("id")
    t0 = time.time()
    r = act("bob", act="withdraw", id=K2)
    t = follows["alice"].first_after(t0, lambda v: not any(w["words"] == "and now the cap" for w in waits_from(v, "bob")))
    check("bob takes it back: gone from alice's strip", r.get("ok") and t, follows["alice"].last().get("waits"))
    for _ in range(2):
        time.sleep(10.5)
        t0 = time.time()
        r = act("bob", act="knock", to="alice", words="one more look")
        t = follows["alice"].first_after(t0, lambda v: any(w["words"] == "one more look" for w in waits_from(v, "bob")))
        if t:
            TIMES["knock"].append(t - t0)
        K3 = (asked_to(follows["bob"].last(), "alice") or [{}])[0].get("id")
        act("bob", act="withdraw", id=K3)
    time.sleep(10.5)
    act("bob", act="knock", to="alice", words="who knows retry.py?")
    K4 = until(lambda: next((a["id"] for a in asked_to(follows["bob"].last(), "alice") if a["words"] == "who knows retry.py?" and a["can"]), None), 10)
    until(lambda: any(w["words"] == "who knows retry.py?" for w in waits_from(follows["alice"].last(), "bob")), 10)
    r = act("bob", act="instead", id=K4, to="carol")
    wtext = answer_window("bob", r)
    check("ask carol instead: carol may not watch it yet, so Huddle's window asks bob first", "carol" in wtext, (r, wtext))
    check("ask carol instead: alice's strip says bob asked carol instead",
          r.get("ok") and until(lambda: any("bob asked carol instead" in n for n in follows["alice"].last().get("notes", [])), 10),
          (r, follows["alice"].last().get("notes")))

    # ---- 5. carol's older Huddle ----
    a = until(lambda: next((a for a in asked_to(follows["bob"].last(), "carol") if a["stage"] != "asking"), None), 20) or {}
    check("the knock to carol, whose Huddle is older, goes as a message, and bob is told so",
          a.get("stage") == "as_message" and "too old for knocks" in a.get("line", ""), a)
    got = until(lambda: (lambda o: "who knows retry.py?" in o and o)(cli("carol", "listen", "--as", "terminal", "--wait", "5")), 40, 1)
    check("carol (older build) can read it: bob asks you to look at web-bob", got and "asks you to look at" in got, got)
    log = open(os.path.join(H["carol"], "daemon.log"), errors="replace").read() if os.path.exists(os.path.join(H["carol"], "daemon.log")) else ""
    check("carol's Huddle dropped no link over a frame it cannot read", "unknown variant" not in log, log[-800:])
    check("…and bob still reaches carol", online_count("bob") == 3, cli("bob", "team"))

    # ---- 6. restarts and offline ----
    cli("alice", "stop")
    until(lambda: online_count("bob") == 2, 30, 0.5)
    time.sleep(10.5)
    r = act("bob", act="knock", to="alice", words="while you were away")
    a = until(lambda: next((a for a in asked_to(follows["bob"].last(), "alice") if a["words"] == "while you were away"), None), 10) or {}
    check("alice's Huddle stopped: the knock waits, and bob reads that it does",
          r.get("ok") and a.get("stage") == "sending" and "offline. It waits for alice's computers until" in a.get("line", ""), (r, a))
    t0 = time.time()
    cli("alice", "team")
    t = follows["alice"].first_after(t0, lambda v: any(w["words"] == "while you were away" for w in waits_from(v, "bob")), 60)
    check("alice's Huddle starts again: the knock arrives by itself", t is not None, follows["alice"].last().get("waits"))
    if t:
        print(f"time, knock waiting for a computer that comes back: {t - t0:.2f} s from its start", flush=True)
    KW = next((w["id"] for w in waits_from(follows["alice"].last(), "bob") if w["words"] == "while you were away"), None)
    act("alice", act="answer", id=KW, answer="look")
    check("alice looks again", until(lambda: session_in(follows["bob"].last(), S1).get("follows") == ["alice"], 20),
          follows["bob"].last().get("sessions"))
    cli("bob", "stop")
    t0 = time.time()
    cli("bob", "team")
    ok = until(lambda: session_in(follows["bob"].last(), S1).get("follows") == ["alice"]
               and any(a["words"] == "while you were away" for a in follows["bob"].last().get("asked", [])), 90, 0.3)
    check("bob's Huddle restarted: what he asked is kept, and alice follows web-bob again by herself", ok,
          follows["bob"].last())
    if ok:
        print(f"time, follow back after the host's Huddle restarted: {time.time() - t0:.2f} s", flush=True)
    check("…and alice's strip says she is in web-bob again", until(lambda: session_in(follows["alice"].last(), S1).get("state") == "in", 30),
          follows["alice"].last().get("sessions"))

    # ---- 7. a cut link: alice's computer frozen ----
    apid = int(open(os.path.join(H["alice"], "daemon.lock")).read().strip() or 0)
    os.kill(apid, signal.SIGSTOP)
    t0 = time.time()
    gone = until(lambda: session_in(follows["bob"].last(), S1).get("follows") == [], 90, 0.5)
    check("alice's computer stops answering: bob's strip says she follows no more", gone, follows["bob"].last().get("sessions"))
    if gone:
        print(f"time, a frozen follower noticed: {time.time() - t0:.1f} s", flush=True)
    os.kill(apid, signal.SIGCONT)
    t0 = time.time()
    back = until(lambda: session_in(follows["bob"].last(), S1).get("follows") == ["alice"], 90, 0.5)
    check("…and when it answers again she follows again by herself", back, follows["bob"].last().get("sessions"))
    if back:
        print(f"time, follow back after the link came back: {time.time() - t0:.1f} s", flush=True)

    # ---- 8. strangers ----
    r = act("bob", act="knock", to="mallory", words="hi")
    check("a knock to someone not in the team: refused, plainly", r.get("error") == "unknown_person" and "Nobody called mallory" in r["words"], r)
    cli("dave", "init", "other", "--as", "dave", "--no-setup")
    r = json.loads(cli("dave", "strip", "--json") or "{}") if True else {}
    out = cli("dave", "knock", "bob", "let", "me", "in")
    check("a Huddle of another team cannot knock bob", "Nobody called bob is in the team" in out, out)
    status, r = http("bob", "POST", "/act", b"{not json")
    check("a malformed act: refused in words", status == 400 and r.get("error") == "bad_request", (status, r))
    status, r = http("bob", "POST", "/act", json.dumps({"act": "knock", "to": "alice", "words": "x" * 6000}).encode())
    check("an act over 4 KiB: refused", status == 413 and r.get("error") == "too_big", (status, r))
    probe = ("import json,socket,sys\ns=socket.socket(socket.AF_UNIX);s.connect(sys.argv[1])\n"
             "b=json.dumps({'act':'answer','id':'bob','answer':'not_now'}).encode()\n"
             "s.sendall(b'POST /act HTTP/1.1\\r\\nHost: h\\r\\nContent-Length: %d\\r\\nConnection: close\\r\\n\\r\\n'%len(b)+b)\n"
             "print(s.recv(65536).decode().split('\\r\\n\\r\\n',1)[1])\n")
    agent_env = dict(env("alice"), CLAUDECODE="1", AI_AGENT="claude-code_2-1-358_agent")
    out = subprocess.run([sys.executable, "-c", probe, sock_path("alice")], env=agent_env, capture_output=True, text=True).stdout
    check("an act from a program an agent started: refused, and says why", "not_a_person" in out and "agent" in out, out)
    shell = subprocess.run(["sh", "-c", f'exec env -u CLAUDECODE -u AI_AGENT {sys.executable} -c "$0" "$1"', probe, sock_path("alice")],
                           env=agent_env, capture_output=True, text=True).stdout
    nested = subprocess.run(["sh", "-c", f'sh -c \'env -u CLAUDECODE -u AI_AGENT {sys.executable} -c "$0" "$1"\' "$0" "$1"', probe, sock_path("alice")],
                            env=agent_env, capture_output=True, text=True).stdout
    check("…also when it takes the agent's variables out of its own (a grandchild of the agent's shell)",
          "not_a_person" in nested, (shell, nested))
    out = cli("alice", "knock", "bob", "come", "and", "see", CLAUDECODE="1")
    check("`huddle knock` from an agent's shell: refused", "not from a program an agent started" in out, out)

    # ---- 9. asking to look at a session that is not shared yet ----
    start_session(str(uuid.uuid4()), "web-bob-2")
    ids2 = until(lambda: [i for i in own_sessions() if i != S1], 30, 0.5) or []
    S2 = ids2[0] if ids2 else "?"
    until(lambda: S2 in cli("alice", "watch", "--once", "--json"), 30, 0.5)
    until(lambda: any(s.get("session") == S2 for p in follows["alice"].last().get("people", []) for s in p.get("sessions", [])), 30)
    lab2 = next((s["label"] for p in follows["alice"].last().get("people", []) for s in p.get("sessions", []) if s.get("session") == S2), "")
    time.sleep(10.5)
    out = cli("alice", "look", "bob", "--session", S2, "can", "we", "look", "together?")
    check("alice asks to look at bob's second session, not shared with her: it asks bob to share it",
          "is not shared with you yet: asked bob to share it" in out, out)
    w = until(lambda: (waits_from(follows["bob"].last(), "alice", "share") or [None])[0], 20) or {}
    check("bob's strip: alice asks to look at it with you, 1 share it (window), 3 not now",
          "alice asks to look at" in w.get("line", "") and [k["answer"] for k in w.get("keys", [])] == ["share", "not_now"]
          and w["keys"][0].get("window"), w)
    out, wtext, typed = in_terminal("bob", ["answer", "alice", "share"])
    check("bob shares it: Huddle's window, then alice looks at it", typed and "alice" in wtext
          and until(lambda: session_in(follows["bob"].last(), S2).get("follows") == ["alice"], 30), (out, wtext, follows["bob"].last().get("sessions")))
    check("…and alice's strip says bob shared it", until(lambda: any("shared" in a["line"] for a in asked_to(follows["alice"].last(), "bob")), 10),
          follows["alice"].last().get("asked"))

    # ---- 10. alice out of the team, in the middle ----
    time.sleep(10.5)
    act("bob", act="knock", to="alice", session=S1, words="last one")
    until(lambda: any(w["words"] == "last one" for w in waits_from(follows["alice"].last(), "bob")), 20)
    out, wtext, typed = in_terminal("bob", ["remove", "alice"])
    check("bob takes alice out of the team (window)", typed and "alice" in wtext, (out, wtext))
    a = until(lambda: next((a for a in asked_to(follows["bob"].last(), "alice") if a["words"] == "last one" and a["stage"] == "gone"), None), 30)
    check("bob's knock to her says she is no longer in the team", a and "no longer in the team" in a["line"], asked_to(follows["bob"].last(), "alice"))
    check("…and she follows his session no more", until(lambda: session_in(follows["bob"].last(), S2).get("follows", []) == [], 30),
          follows["bob"].last().get("sessions"))

    r = act("alice", act="knock", to="bob", session=None, words="still here?")
    time.sleep(3)
    check("alice's Huddle, out of the team, reaches bob no more: nothing of hers waits for him",
          not waits_from(follows["bob"].last(), "alice"), (r, follows["bob"].last().get("waits")))

    # ---- 11. the honest limit: a program that cuts itself loose from the agent ----
    # A program an agent started that starts itself again in a new session, its parent gone and its variables clean
    # (as this script did at its start), is a person's terminal as far as Huddle can tell. Shown, not hidden.
    loose = ("import os,sys,json,socket\n"
             "if os.fork(): os._exit(0)\n"
             "os.setsid()\n"
             "if os.fork(): os._exit(0)\n"
             "s=socket.socket(socket.AF_UNIX);s.connect(sys.argv[1])\n"
             "b=json.dumps({'act':'quiet','on':False}).encode()\n"
             "s.sendall(b'POST /act HTTP/1.1\\r\\nHost: h\\r\\nContent-Length: %d\\r\\nConnection: close\\r\\n\\r\\n'%len(b)+b)\n"
             "open(sys.argv[2],'w').write(s.recv(65536).decode().split('\\r\\n\\r\\n',1)[1])\n")
    got = os.path.join(D, "loose.out")
    clean = {k: v for k, v in env("bob").items() if not k.startswith(AGENTISH)}
    subprocess.run(["sh", "-c", f'exec env -i PATH=/usr/bin:/bin {sys.executable} -c "$0" "$1" "$2"', loose, sock_path("bob"), got],
                   env=dict(clean, CLAUDECODE="1"))
    until(lambda: os.path.exists(got) and os.path.getsize(got) > 0, 10)
    taken = os.path.exists(got) and '"ok":true' in open(got).read()
    print(f"KNOWN LIMIT: a program an agent started, detached into a session of its own with clean variables, "
          f"{'IS taken as the person' if taken else 'was refused'}: {open(got).read().strip() if os.path.exists(got) else ''}",
          flush=True)

    for name, xs in TIMES.items():
        summary(name, xs)
    code = 0 if all(results) else 1
finally:
    for f in follows.values():
        f.stop = True
    for p in fakes.values():
        try:
            p.stdin.close()
            p.terminate()
            p.wait(5)
        except Exception:
            pass
    print(f"{sum(results)}/{len(results)} checks passed", flush=True)
    if all(results) and results and not os.environ.get("HUDDLE_E2E_KEEP"):
        from leftovers import stop_all
        stop_all(D)
        shutil.rmtree(D, ignore_errors=True)
    with open(os.environ["TOGETHER_DONE"], "w") as f:
        f.write(str(code))
