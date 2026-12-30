"""A team's life from the page (`/api/team/...`), and an open page surviving the daemon's restarts. Two machines on one
computer, found on the local network (no internet needed), and a real Chromium for one page (Playwright, through
web_browser.js).

    cargo build && python3 tests/e2e/lifecycle.py

alice (mbp) and eli (xps) start with no team. Checks:
- before a team the page opens, and its view and `/api/team` say there is no team;
- starting a team from the page restarts the daemon, and both pages open on it (the browser's page.js and one driven
  by raw HTTP) come back on the same port with the one-use code they were handed: a new daemon, a new token, the
  answer the page was given; the code works once, and the old token is refused;
- the link, a new link (the old one stops), four words for one person, and four words for another computer of
  alice's only through the window (the stand-in), whose text says what the words do;
- before eli joins: reading a link says the team's name and how many computers it names, and nothing secret; text
  that is not a link is refused as such;
- joining is refused, each with its kind: the replaced link (old), words made for alice's computers (theirs), a name
  taken (taken); then eli joins with the link, and eli's page comes back after the restart, in the team;
- in a team with others, joining is refused (other); leaving and joining in one go leaves, and the page comes back;
- a folder change from a terminal (`huddle folder`) restarts the daemon and the open page comes back; `huddle stop`
  stops it, and the page is not brought back;
- the same with the login service installed but not running (a stand-in `systemctl`), on a daemon the service did not
  start: the page comes back on the service's daemon when it can be started, and on one of Huddle's own when it cannot.
"""
import http.client, json, os, re, shutil, socket, subprocess, sys, tempfile, threading, time, traceback

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-life-")
PEOPLE = {"alice": "mbp", "eli": "xps"}
H = {who: os.path.join(D, who) for who in PEOPLE}
FAKE_BIN = os.path.join(D, "bin")
results = []
# Who has the login service (a stand-in systemctl); the rest are set not to touch it.
with_service = set()
T0 = time.time()
print(f"Working folder (kept if a check fails): {D}", flush=True)


def check(name, ok, detail=""):
    ok = bool(ok)
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}: [{time.time() - T0:5.1f}s] {name}" + ("" if ok else f"\n      {detail}"),
          flush=True)
    return ok


def home(who):
    return os.path.join(D, "home-" + who)


def env(who):
    # Nothing of an agent's session this may run in reaches the programs it starts.
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE", "TINCAN", "CURSOR", "GEMINI", "COPILOT")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish)}
    # Machines on one computer, found on the local network: no relay, and no proxy to try one through.
    for k in ("HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY", "https_proxy", "http_proxy", "all_proxy"):
        e.pop(k, None)
    if who not in with_service:
        e["HUDDLE_NO_SERVICE"] = "1"
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=PEOPLE[who], HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HOME=home(who), PATH=FAKE_BIN + os.pathsep + os.environ["PATH"],
             CLAUDE_CONFIG_DIR=os.path.join(home(who), ".claude"), DO_NOT_TRACK="1", TERM="xterm",
             HUDDLE_CONFIRM_BIN=os.path.join(FAKE_BIN, "fake-confirm"),
             HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json", HUDDLE_NO_BROWSER="1", USER=who)
    return e


def cli(who, *args, **extra):
    r = subprocess.run([BIN, *args], env={**env(who), **extra}, capture_output=True, text=True, timeout=180,
                       stdin=subprocess.DEVNULL)
    return (r.stdout + r.stderr).strip()


def text_of(path):
    return open(path, errors="replace").read() if os.path.exists(path) else ""


def until(what, limit=45, step=0.3):
    end = time.time() + limit
    while time.time() < end:
        v = what()
        if v:
            return v
        time.sleep(step)
    return what()


def pid(who):
    try:
        return int(text_of(os.path.join(H[who], "daemon.lock")).strip() or 0)
    except ValueError:
        return 0


def alive(p):
    """Whether process `p` runs (a zombie nobody reaped does not)."""
    try:
        return p > 0 and open(f"/proc/{p}/stat").read().rsplit(")", 1)[1].split()[0] != "Z"
    except OSError:
        return False


def launch(who):
    f = cli(who, "page", "--print").splitlines()[-1].strip()
    t = text_of(f)
    port = int(re.search(r"http://127\.0\.0\.1:(\d+)/claim", t).group(1))
    code = re.search(r'name="code" value="([0-9a-f]+)"', t).group(1)
    return f, port, code


def request(port, method, path, headers=None, body=b"", timeout=60):
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=timeout)
    try:
        c.request(method, path, body=body, headers={"Host": f"127.0.0.1:{port}", **(headers or {})})
        r = c.getresponse()
        return r.status, r.read()
    except OSError:
        return 0, b""
    finally:
        c.close()


class Page:
    """A page driven by raw HTTP, as page.js drives it: its token, and a thread reading its event stream."""

    def __init__(self, who):
        self.who = who
        _, self.port, code = launch(who)
        s, b = request(self.port, "POST", "/claim", {"Origin": "null",
                                                     "Content-Type": "application/x-www-form-urlencoded"},
                       f"code={code}".encode())
        m = re.search(rb'"token":"([0-9a-f]{32})"', b)
        self.token = m.group(1).decode() if m else None
        self.lines = []
        self.stream()

    def stream(self):
        def read():
            c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=120)
            try:
                c.request("GET", "/events", headers={"Host": f"127.0.0.1:{self.port}", "X-Huddle-Token": self.token,
                                                     "Sec-Fetch-Site": "same-origin"})
                r = c.getresponse()
                while True:
                    line = r.readline()
                    if not line:
                        break
                    if line.strip():
                        self.lines.append(json.loads(line))
            except (OSError, ValueError, http.client.HTTPException):
                pass
            finally:
                c.close()
        threading.Thread(target=read, daemon=True).start()

    def get(self, path):
        s, b = request(self.port, "GET", path, {"X-Huddle-Token": self.token, "Sec-Fetch-Site": "same-origin"})
        try:
            return s, json.loads(b or b"null")
        except ValueError:
            return s, b

    def post(self, path, obj, origin=None):
        s, b = request(self.port, "POST", path, {"X-Huddle-Token": self.token, "Sec-Fetch-Site": "same-origin",
                                                 "Origin": origin or f"http://127.0.0.1:{self.port}",
                                                 "Content-Type": "application/json"}, json.dumps(obj).encode(),
                       timeout=180)
        try:
            return s, json.loads(b or b"null")
        except ValueError:
            return s, b

    def bye(self):
        return next((m for m in self.lines if m.get("k") == "restart"), None)

    def resume(self, code, answer, limit=60, id=None):
        """Comes back on the next daemon with `code`, as page.js does: first the code's id, and the code only once the
        answer for it comes back right (seconds it took, the reply)."""
        t = time.time()
        hdr = {"Origin": f"http://127.0.0.1:{self.port}", "Content-Type": "application/json",
               "Sec-Fetch-Site": "same-origin"}
        while time.time() - t < limit:
            if id:
                s, b = request(self.port, "POST", "/resume", hdr, json.dumps({"id": id}).encode(), timeout=5)
                if s != 200 or json.loads(b).get("answer") != answer:
                    time.sleep(0.3)
                    continue
            s, b = request(self.port, "POST", "/resume", hdr, json.dumps({"code": code}).encode(), timeout=5)
            if s == 200:
                j = json.loads(b)
                if j.get("answer") == answer:
                    old, self.token, self.lines = self.token, j["token"], []
                    self.stream()
                    return time.time() - t, j, old
                return None
            time.sleep(0.3)
        return None


class Browser:
    def __init__(self):
        self.p = subprocess.Popen(["node", os.path.join(ROOT, "tests", "e2e", "web_browser.js")],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=open(os.path.join(D, "node.err"), "w"), text=True, cwd=D)
        self.n = 0

    def __call__(self, cmd, page=None, **kw):
        self.n += 1
        self.p.stdin.write(json.dumps({"id": self.n, "cmd": cmd, "page": page, **kw}) + "\n")
        self.p.stdin.flush()
        while True:
            line = self.p.stdout.readline()
            if not line:
                raise RuntimeError("the browser helper stopped: " + text_of(os.path.join(D, "node.err"))[-800:])
            r = json.loads(line)
            if r.get("id") == self.n:
                return r

    def js(self, page, js):
        r = self("eval", page, js=js)
        return r.get("value") if r.get("ok") else None

    def wait(self, page, js, secs=20):
        return bool(self("wait", page, js=js, ms=int(secs * 1000)).get("ok"))

    def close(self):
        try:
            self.p.stdin.close()
            self.p.wait(timeout=20)
        except Exception:
            self.p.kill()


def write_answer(who, text):
    part = os.path.join(H[who], "confirm-answer.part")
    with open(part, "w") as f:
        f.write(text)
    os.replace(part, os.path.join(H[who], "confirm-answer"))


def restarted(page, reply, old_pid, what):
    """The page was handed its code (in the reply and on its stream), and comes back on a new daemon."""
    code = (reply.get("restart") or {}).get("code")
    on_stream = until(page.bye, 10)
    check(f"{what}: the reply and the page's stream carry the same one-use code",
          code and on_stream and on_stream.get("code") == code and on_stream.get("answer") == reply["restart"]["answer"],
          f"{reply} / {page.lines}")
    check(f"{what}: the code's id comes with it, for asking first", on_stream and on_stream.get("id")
          and on_stream.get("id") == reply["restart"].get("id"), f"{reply} / {on_stream}")
    back = page.resume(code, reply["restart"]["answer"], id=reply["restart"].get("id")) if code else None
    check(f"{what}: the page came back on the same port, on a new daemon",
          back and pid(page.who) and pid(page.who) != old_pid, f"{back} {old_pid} {pid(page.who)}")
    if back:
        print(f"      back in {back[0]:.1f} s", flush=True)
        s, _ = request(page.port, "POST", "/resume", {"Origin": f"http://127.0.0.1:{page.port}",
                                                      "Content-Type": "application/json"},
                       json.dumps({"code": code}).encode())
        s2, _ = request(page.port, "GET", "/api/team", {"X-Huddle-Token": back[2]})
        check(f"{what}: the code works once, and the old token is refused", s == 403 and s2 == 403, f"{s} {s2}")
        # The second use closed the page it opened (two programs held the code): open a fresh one for what follows.
        page.__dict__.update(Page(page.who).__dict__)
    return back


os.makedirs(FAKE_BIN)
for who in PEOPLE:
    os.makedirs(home(who))
for name in ("open", "xdg-open", "osascript", "notify-send"):
    with open(os.path.join(FAKE_BIN, name), "w") as f:
        f.write("#!/bin/sh\n")
    os.chmod(os.path.join(FAKE_BIN, name), 0o755)
with open(os.path.join(FAKE_BIN, "fake-confirm"), "w") as f:
    f.write('#!/bin/sh\nprintf "%s" "$HUDDLE_CONFIRM_TEXT" > "$HUDDLE_HOME/confirm-text"\n'
            'f="$HUDDLE_HOME/confirm-answer"\ni=0\n'
            'while [ ! -f "$f" ] && [ "$i" -lt 600 ]; do sleep 0.1; i=$((i + 1)); done\n'
            '[ -f "$f" ] || exit 0\ncat "$f"\nrm -f "$f"\n')
os.chmod(os.path.join(FAKE_BIN, "fake-confirm"), 0o755)
# Says yes to all, and starts nothing, but `start` only while the file `service-starts` is there: then the unit's daemon.
STARTS = os.path.join(D, "service-starts")
with open(os.path.join(FAKE_BIN, "systemctl"), "w") as f:
    f.write(f'#!/bin/sh\n[ "$2" = start ] || exit 0\n[ -f "{STARTS}" ] || exit 1\n'
            f'setsid "{BIN}" daemon --service </dev/null >/dev/null 2>&1 &\nexit 0\n')
with open(os.path.join(FAKE_BIN, "loginctl"), "w") as f:
    f.write("#!/bin/sh\n")
for name in ("systemctl", "loginctl"):
    os.chmod(os.path.join(FAKE_BIN, name), 0o755)

B = None
try:
    # ---- alice, before a team ----
    A = Page("alice")
    s, v = A.get("/api/view")
    check("before a team the page opens, and its view says there is no team",
          A.token and s == 200 and "team" in v and v["team"] is None, f"{s} {str(v)[:300]}")
    s, t = A.get("/api/team")
    check("/api/team: no team, and the name Huddle would take", s == 200 and t.get("team") is None
          and t.get("default_name") == "alice", t)

    B = Browser()
    f, bport, _ = launch("alice")
    opened = B("open", "alice", file=f)
    check("the browser's page opens before a team", opened.get("ok") and B.wait("alice", "!!document.querySelector('#proj')"),
          opened)
    # The restart's one-use code goes out on the page's event stream: the page must have one open by then. (A page
    # still loading when Huddle restarts says honestly that it cannot come back: under load that took longer than
    # the step from here to the start below.)
    until(lambda: "/events 200" in (B("log", "alice").get("value") or {}).get("responses", []), 20)

    # ---- alice starts acme from the page ----
    old = pid("alice")
    s, r = A.post("/api/team/start", {"name": "acme", "person": "alice", "more": 1})
    check("unknown fields are refused", s == 400, f"{s} {r}")
    s, r = A.post("/api/team/start", {"name": "acme"}, origin="http://attacker.example")
    check("another site cannot start a team", s == 403, f"{s} {r}")
    s, r = A.post("/api/team/start", {"name": "acme", "person": "alice", "relay": {"kind": "none"}})
    check("alice starts acme from the page", s == 200 and r.get("team") == "acme" and r.get("person") == "alice", r)
    restarted(A, r, old, "start")
    browser_back = B.wait("alice", "performance.getEntriesByType('resource').some(e=>e.name.endsWith('/resume')&&"
                                   "e.responseStatus===200)", 60)
    check("the browser's page came back by itself with its code (page.js)", browser_back,
          B.js("alice", "performance.getEntriesByType('resource').map(e=>e.name+' '+e.responseStatus).slice(-8)"))
    check("... and shows no 'stopped'", B.wait("alice", "performance.getEntriesByType('resource').some(e=>"
                                                        "e.name.includes('/api/view')&&e.responseStatus===200&&"
                                                        "e.startTime>performance.getEntriesByType('resource').find("
                                                        "x=>x.name.endsWith('/resume')).startTime)", 20)
          and not B.js("alice", "document.body.innerText.includes('has stopped')"),
          [B.js("alice", "document.body.innerText.slice(0,3000)"),
           B.js("alice", "performance.getEntriesByType('resource').map(e=>e.name.replace(/^.*?\\/\\/[^/]+/,'')+' '+e.responseStatus+' '+Math.round(e.startTime)).slice(-14)")])
    s, t = A.get("/api/team")
    check("after the restart the page reads acme, as alice", t.get("team", {}) and t["team"]["name"] == "acme"
          and t.get("me") == "alice", t)

    # ---- the link, words, words for alice's own computer ----
    s, l1 = A.post("/api/team/link", {})
    check("the team link, and the line to send", l1.get("link", "").startswith("hd1-") and l1.get("line", "").endswith(
        l1.get("link", "x")) and l1.get("team") == "acme", l1)
    s, l2 = A.post("/api/team/link", {"new": True})
    check("a new link replaces it", l2.get("link", "").startswith("hd1-") and l2["link"] != l1["link"], l2)
    s, w1 = A.post("/api/team/words", {})
    check("four words for one person, at once", w1.get("kind") == "words" and len(w1.get("words", "").split("-")) == 4
          and w1.get("hours") == 24, w1)
    s, c = A.post("/api/team/words", {"me": True})
    conf = c.get("confirm") or {}
    check("four words for another computer of alice's go through the window", conf.get("code") and conf.get("ticket"),
          c)
    write_answer("alice", "confirm\n" + conf.get("code", ""))
    s, done = A.get(f"/api/confirm?ticket={conf.get('ticket')}")
    for _ in range(50):
        if done.get("state") != "pending":
            break
        time.sleep(0.2)
        s, done = A.get(f"/api/confirm?ticket={conf.get('ticket')}")
    me_words = re.search(r"([a-z]+-[a-z]+-[a-z]+-[a-z]+)", done.get("message", ""))
    check("once confirmed, the page gets the words", done.get("state") == "confirmed" and me_words, done)
    wt = text_of(os.path.join(H["alice"], "confirm-text"))
    # in plain words since b063700: each project alice is in, not each project of mbp's
    check("the window says what the words do", all(x in wt for x in (
        "another computer of yours", "joins the team acme as alice", "counts as alice's computer in each project alice is in",
        "within 24 hours", "while mbp is online", "once")), wt)

    # ---- eli, before joining ----
    E = Page("eli")
    s, rd = E.post("/api/team/read", {"link": "Join us! huddle join " + l2["link"]})
    check("reading a link says the team and how many computers it names, nothing secret",
          rd.get("kind") == "link" and rd.get("team") == "acme" and rd.get("computers") == 1
          and rd.get("here") is None and rd.get("vpn") is False
          and set(rd) == {"kind", "team", "computers", "own_relay", "vpn", "here"}, rd)
    s, rd = E.post("/api/team/read", {"link": "https://chat.example.invalid/m/123"})
    check("text that is no link is refused as such", rd.get("refusal") == {"kind": "bad"}, rd)
    s, rd = E.post("/api/team/read", {"link": w1["words"].replace("-", " ").upper()})
    check("four words read as words", rd.get("kind") == "words", rd)

    old = pid("eli")
    s, j = E.post("/api/team/join", {"link": l1["link"], "person": "eli"})
    check("joining with the replaced link is refused: old", (j.get("refusal") or {}).get("kind") == "old", j)
    s, j = E.post("/api/team/join", {"link": me_words.group(1) if me_words else "x", "person": "eli"})
    check("words made for alice's computers: theirs, naming alice",
          j.get("refusal") == {"kind": "theirs", "person": "alice"}, j)
    s, j = E.post("/api/team/join", {"link": l2["link"], "person": "alice"})
    check("a name taken in the team: taken", (j.get("refusal") or {}).get("kind") == "taken", j)
    check("refused joins did not restart eli's daemon", pid("eli") == old, f"{old} {pid('eli')}")
    s, j = E.post("/api/team/join", {"link": l2["link"], "person": "eli"})
    check("eli joins acme from the page", s == 200 and j.get("team") == "acme" and j.get("person") == "eli", j)
    restarted(E, j, old, "join")
    s, t = E.get("/api/team")
    check("eli's page reads acme, two people", (t.get("team") or {}).get("name") == "acme"
          and t["team"].get("people") == 2 and t.get("me") == "eli", t)

    # ---- in a team with others ----
    s, j = E.post("/api/team/join", {"link": l2["link"], "person": "eli"})
    check("in a team with others, joining is refused: other", (j.get("refusal") or {}).get("kind") == "other", j)
    s, l3 = A.post("/api/team/link", {})
    old = pid("eli")
    s, j = E.post("/api/team/join", {"link": l3["link"], "person": "eli", "leave": True})
    check("leaving and joining in one go: eli left acme, and Huddle restarts either way",
          "Left team acme" in str(j.get("left")) and j.get("restart"), j)
    back = restarted(E, j, old, "leave and join")
    s, t = E.get("/api/team")
    joined_again = j.get("team") == "acme"
    check("after it, the page says what is true: in acme as the reply said, or in no team with the refusal",
          (t.get("team") or {}).get("name") == "acme" if joined_again else (t.get("team") is None and j.get("refusal")),
          f"{j} / {t}")
    print(f"      leave and join again: {'joined' if joined_again else j.get('refusal')}", flush=True)

    # ---- restarts a terminal asks for ----
    old = pid("alice")
    os.makedirs(os.path.join(home("alice"), "private"))
    out = cli("alice", "folder", os.path.join(home("alice"), "private"), "off")
    bye = until(A.bye, 10)
    check("a folder change from a terminal hands the open page its code", bye, f"{out} / {A.lines}")
    if bye:
        back = A.resume(bye["code"], bye["answer"], id=bye.get("id"))
        check("... and the page comes back on the next daemon", back and pid("alice") != old, f"{back}")
        s, t = A.get("/api/team")
        check("... in acme", (t.get("team") or {}).get("name") == "acme", t)
    old = pid("alice")
    cli("alice", "stop")
    gone = until(lambda: not alive(old), 10)
    time.sleep(1.5)
    after = subprocess.run(["pgrep", "-f", f"{BIN} daemon --after"], capture_output=True, text=True).stdout.split()
    after = [p for p in after if f"HUDDLE_HOME={H['alice']}" in text_of(f"/proc/{p}/environ").replace("\0", " ")]
    check("`huddle stop` stops: no code, and nothing comes back", gone and A.bye() is None and not after
          and not alive(pid("alice")), f"{A.lines} {after}")

    # ---- the login service is installed, and not running ----
    with_service.add("alice")
    # A PATH without this computer's agents: only the service is set up.
    out = cli("alice", "setup", PATH=FAKE_BIN + os.pathsep + "/usr/bin:/bin")
    units = os.path.join(home("alice"), ".config", "systemd", "user")
    check("the login service is installed", os.path.isdir(units) and len(os.listdir(units)) == 1, out)

    def command_of(p):
        return text_of(f"/proc/{p}/cmdline").replace("\0", " ").strip()
    for starts, what, how in ((False, "cannot be started", "daemon --after"), (True, "can", "daemon --service")):
        A = Page("alice")
        old = pid("alice")
        check(f"the service {what}: a daemon that is not the service's serves the page",
              alive(old) and not command_of(old).endswith("--service"), command_of(old))
        if starts:
            open(STARTS, "w").close()
        # Asked for from the page: a command would start a daemon itself, for its own next request.
        s, r = A.post("/api/settings", {"changes": {"debug_log": not starts}})
        bye = r.get("restart") or {}
        back = bye and A.resume(bye["code"], bye["answer"], limit=30, id=bye.get("id"))
        now = pid("alice")
        check(f"... and after a restart it comes back on `{how}`", back and now != old and command_of(now).endswith(how),
              f"{r} / {back} / {command_of(now)}")
finally:
    if B:
        B.close()
    for who in PEOPLE:
        cli(who, "stop")
    cut = sys.exc_info()[1]  # (what ended the run before its last check: no run that stopped half way passed)
    if cut is not None:
        traceback.print_exc()
        print(f"FAIL: the run stopped before its end: {cut!r}")
    ok = all(results) and results and cut is None
    print(f"{sum(results)}/{len(results)} checks passed in {time.time() - T0:.0f} s")
    if ok and os.environ.get("HUDDLE_E2E_KEEP") != "1":
        shutil.rmtree(D, ignore_errors=True)
    sys.exit(0 if ok else 1)
