"""The data the page's drawings read (phase 9): two machines on one computer, found on the local network (no internet
needed), each in a home of its own; the page is driven by raw HTTP, as page.js drives it, and Huddle's window is the
debug build's stand-in (`HUDDLE_CONFIRM_BIN`).

    cargo build && python3 tests/e2e/page_data.py

alice (mbp) starts acme, bob (xps) joins; a project api lists acme/api and has both. Sessions are made by hook calls
in git checkouts. Checks:
- GET /api/team: window (the stand-in: it can open), version, os, app;
- GET /api/team/days on alice: bob's session in acme/api, with project api, start and end; alice's own; bob's
  session in acme/secret (no shared project) nowhere, not even its repository's name;
- GET /api/view: alice's session names bob's session as the other one that changed src/lib.rs (overlaps);
- GET /api/folders: alice's checkout with her session's start (ran);
- GET /api/people: bob's computer not compared, then compared through the window, with a time;
- GET /api/record/rows: an empty record says so (count 0); a bad `days` is refused;
- GET /api/licence: the fonts' licence;
- bob stops: alice's page keeps a last-seen time for xps, and still has it after alice's Huddle restarts.
"""
import http.client, json, os, re, shutil, subprocess, sys, tempfile, threading, time, traceback

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(os.environ.get("CARGO_TARGET_DIR") or os.path.join(ROOT, "target"), "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-page-data-")
PEOPLE = {"alice": "mbp", "bob": "xps"}
H = {who: os.path.join(D, who) for who in PEOPLE}
FAKE_BIN = os.path.join(D, "bin")
results = []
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
    for k in ("HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY", "https_proxy", "http_proxy", "all_proxy"):
        e.pop(k, None)
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=PEOPLE[who], HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HOME=home(who), PATH=FAKE_BIN + os.pathsep + os.environ["PATH"],
             CLAUDE_CONFIG_DIR=os.path.join(home(who), ".claude"), CODEX_HOME=os.path.join(home(who), ".codex"),
             DO_NOT_TRACK="1", TERM="xterm", HUDDLE_CONFIRM_BIN=os.path.join(FAKE_BIN, "fake-confirm"),
             HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json", HUDDLE_NO_BROWSER="1", USER=who,
             HUDDLE_FAKE_STREAM_STEP_MS="50")
    return e


def cli(who, *args):
    r = subprocess.run([BIN, *args], env=env(who), capture_output=True, text=True, timeout=180,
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
        f = cli(who, "page", "--print").splitlines()[-1].strip()
        t = text_of(f)
        self.port = int(re.search(r"http://127\.0\.0\.1:(\d+)/claim", t).group(1))
        code = re.search(r'name="code" value="([0-9a-f]+)"', t).group(1)
        s, b = request(self.port, "POST", "/claim", {"Origin": "null",
                                                     "Content-Type": "application/x-www-form-urlencoded"},
                       f"code={code}".encode())
        m = re.search(rb'"token":"([0-9a-f]{32})"', b)
        self.token = m.group(1).decode() if m else None
        self.lines = []
        self.stream()

    def stream(self):
        def read():
            c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=300)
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
        s, b = request(self.port, "GET", path, {"X-Huddle-Token": self.token, "Sec-Fetch-Site": "same-origin"},
                       timeout=120)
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

    def comes_back(self, code=None, answer=None, limit=60):
        """After a restart: back on the next daemon with the code it was handed (from the reply, else its stream)."""
        if not code:
            b = until(self.bye, 15)
            if not b:
                return False
            code, answer = b["code"], b["answer"]
        t = time.time()
        while time.time() - t < limit:
            s, b = request(self.port, "POST", "/resume", {"Origin": f"http://127.0.0.1:{self.port}",
                                                          "Content-Type": "application/json",
                                                          "Sec-Fetch-Site": "same-origin"},
                           json.dumps({"code": code}).encode(), timeout=5)
            if s == 200:
                j = json.loads(b)
                if j.get("answer") != answer:
                    return False
                self.token, self.lines = j["token"], []
                self.stream()
                return True
            time.sleep(0.3)
        return False


def write_answer(who, text):
    part = os.path.join(H[who], "confirm-answer.part")
    with open(part, "w") as f:
        f.write(text)
    os.replace(part, os.path.join(H[who], "confirm-answer"))


def window(page, reply, answer="confirm"):
    """The window the reply opened: its text, and once answered (`confirm` with the code, or `cancel`), the outcome."""
    c = (reply or {}).get("confirm") or {}
    if not c.get("ticket"):
        return f"no window: {reply}", {}
    text_file = os.path.join(H[page.who], "confirm-text")
    text = until(lambda: text_of(text_file), 15)
    write_answer(page.who, "confirm\n" + c.get("code", "") if answer == "confirm" else "cancel\n")

    def done():
        s, st = page.get(f"/api/confirm?ticket={c.get('ticket', '')}")
        return st if isinstance(st, dict) and st.get("state") not in (None, "pending") else None
    out = until(done, 60)
    try:
        os.remove(text_file)
    except OSError:
        pass
    return text, out or {}




def hook(who, event, payload):
    r = subprocess.run([BIN, "hook", "claude-code", event], env=env(who), capture_output=True, timeout=60,
                       input=json.dumps(payload).encode())
    return r.returncode


def checkout(who, name):
    path = os.path.join(home(who), "code", name)
    os.makedirs(os.path.join(path, "src"))
    for args in (["init", "-q"], ["remote", "add", "origin", f"git@github.com:acme/{name}.git"]):
        subprocess.run(["git", "-C", path, *args], check=True, capture_output=True)
    return path


def session(who, sid, cwd, end=True):
    """One Claude Code session by its hooks: a start, a prompt, an edit of src/lib.rs, and (with `end`) its end."""
    base = {"session_id": sid, "cwd": cwd}
    hook(who, "session-start", {**base, "hook_event_name": "SessionStart", "source": "startup"})
    hook(who, "user-prompt-submit", {**base, "hook_event_name": "UserPromptSubmit", "prompt": "fix it"})
    hook(who, "post-tool-use", {**base, "hook_event_name": "PostToolUse", "tool_name": "Edit",
                                "tool_input": {"file_path": os.path.join(cwd, "src", "lib.rs"), "old_string": "a",
                                               "new_string": "b"}})
    if end:
        hook(who, "stop", {**base, "hook_event_name": "Stop"})
        hook(who, "session-end", {**base, "hook_event_name": "SessionEnd", "reason": "exit"})


os.makedirs(FAKE_BIN)
for who in PEOPLE:
    os.makedirs(os.path.join(home(who), ".claude"))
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

try:
    out = cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json")
    link = json.loads(out)["link"]
    out = cli("bob", "join", link, "--as", "bob", "--no-setup")
    check("bob joins acme from a terminal", "bob" in cli("bob", "team"), out)
    A = Page("alice")
    check("alice's page opens", A.token)

    # ---- before anything ran ----
    s, t = A.get("/api/team")
    check("team: the window can open here (the stand-in), with the version and the system",
          s == 200 and t.get("window") == {"ok": True, "why": None} and t.get("os") == "linux"
          and re.match(r"^\d+\.\d+\.\d+", t.get("version", "")) and t.get("app") is False, t)
    s, lic = A.get("/api/licence")
    check("the fonts' licence", s == 200 and "SIL OPEN FONT LICENSE" in lic.get("text", "").upper(), str(lic)[:200])
    s, rec = A.get("/api/record/rows?days=7")
    check("the record of approvals, empty, says so", s == 200 and rec.get("count") == 0 and rec.get("rows") == []
          and rec.get("since") is None, rec)
    s, _ = A.get("/api/record/rows?days=x")
    check("... a period that is not one is refused", s == 400, s)

    def bob_online():
        s, v = A.get("/api/people")
        b = next((p for p in v.get("people", []) if p["person"] == "bob"), None) if s == 200 else None
        return v if b and b.get("online") else None
    v = until(bob_online, 60)
    xps = next(p for p in (v or {"people": []})["people"] if p["person"] == "bob")["computers"][0] if v else {}
    check("people: bob's computer is online and not compared", xps.get("compared") is False
          and xps.get("compared_at") is None, v)
    me = next((p for p in (v or {}).get("people", []) if p["person"] == "alice"), {})
    check("... alice's own computer is not 'compared' at all", me.get("computers", [{}])[0].get("compared", 0) is None, me)
    s, words = A.get("/api/people/words?person=bob")
    s, r = A.post("/api/people/compare", {"person": "bob", "digest": words.get("digest")})
    t0 = int(time.time() * 1000)
    text, out = window(A, r)
    s, v = A.get("/api/people")
    xps = next(p for p in v["people"] if p["person"] == "bob")["computers"][0]
    check("comparing through the window marks xps compared, with when", out.get("state") == "confirmed"
          and xps.get("compared") is True and abs((xps.get("compared_at") or 0) - t0) < 120_000, f"{out} {xps}")

    # ---- a project, and sessions ----
    out = cli("alice", "project", "create", "api", "--repo", "acme/api")
    out += cli("alice", "project", "add", "api", "bob")
    check("project api with alice and bob", "bob" in cli("bob", "project"), out)
    a_api, b_api, b_secret = checkout("alice", "api"), checkout("bob", "api"), checkout("bob", "secret")
    session("bob", "bob-1", b_api)
    session("bob", "bob-2", b_secret)
    session("alice", "alice-1", a_api, end=False)

    def days():
        s, v = A.get("/api/team/days")
        return v if s == 200 and any(x["person"] == "bob" for x in v.get("sessions", [])) else None
    v = until(days, 60) or A.get("/api/team/days")[1]
    ss = v.get("sessions", []) if isinstance(v, dict) else []
    bobs = [x for x in ss if x["person"] == "bob"]
    alices = [x for x in ss if x["person"] == "alice"]
    check("days: bob's one session in the shared project, ended, with its project",
          len(bobs) == 1 and bobs[0]["project"] == "api" and bobs[0]["end"] and bobs[0]["start"] <= bobs[0]["end"]
          and bobs[0]["together"] == [], v)
    check("days: alice's own session, running", len(alices) == 1 and alices[0]["end"] is None
          and alices[0]["project"] == "api", v)
    check("days: bob's work in acme/secret shows nowhere, not even its name", "secret" not in json.dumps(v), v)
    check("days: the log starts at its oldest row, today", isinstance(v, dict)
          and 0 <= v["now"] - v["from"] < 600_000 and v["keep_days"] == 14 and v["cut"] is False, v)
    s, db = request(A.port, "GET", "/api/team/days", {"X-Huddle-Token": "0" * 32})
    check("... and only with the page's token", s == 403, s)

    def overlap():
        s, v = A.get("/api/view")
        a = next((x for x in v.get("view", {}).get("sessions", []) if x["person"] == "alice"), {}) if s == 200 else {}
        return a if a.get("overlaps") else None
    a = until(overlap, 60) or {}
    o = (a.get("overlaps") or [{}])[0]
    check("view: alice's session names bob's as the other that changed src/lib.rs, and when",
          o.get("file") == "src/lib.rs" and o.get("person") == "bob" and o.get("session") == bobs[0]["id"]
          and o.get("at", 0) > 0 and "src/lib.rs" in a.get("also_changing", []), a)

    s, f = A.get("/api/folders")
    row = next((r for r in f.get("ran", []) if r["folder"].endswith("code/api")), {})
    check("folders: alice's checkout with its repository and her session's start",
          row.get("repo") == "acme/api" and len(row.get("sessions", [])) == 1 and f.get("since"), f)

    # ---- bob goes; alice's Huddle keeps when he was last seen, across its own restart ----
    cli("bob", "stop")

    def gone():
        s, v = A.get("/api/people")
        c = next(p for p in v["people"] if p["person"] == "bob")["computers"][0] if s == 200 else {}
        return c if c and not c.get("online") and c.get("last_seen") else None
    c = until(gone, 60) or {}
    check("bob stopped: xps offline, with when it was last seen", c.get("last_seen"), c)
    seen = c.get("last_seen")
    cli("alice", "stop")
    until(lambda: pid("alice") == 0, 20)
    A = Page("alice")
    s, v = A.get("/api/people")
    c = next(p for p in v["people"] if p["person"] == "bob")["computers"][0] if s == 200 else {}
    check("after alice's Huddle restarted, xps still has a last-seen time (kept, not made up)",
          not c.get("online") and c.get("last_seen") and abs(c["last_seen"] - seen) < 300_000, f"{seen} {c}")
finally:
    for who in PEOPLE:
        cli(who, "stop")
    time.sleep(1.5)
    for p in subprocess.run(["pgrep", "-f", BIN], capture_output=True, text=True).stdout.split():
        if f"HUDDLE_HOME={D}/" in text_of(f"/proc/{p}/environ").replace("\0", " "):
            subprocess.run(["kill", p], capture_output=True)
    cut = sys.exc_info()[1]  # (what ended the run before its last check: no run that stopped half way passed)
    if cut is not None:
        traceback.print_exc()
        print(f"FAIL: the run stopped before its end: {cut!r}")
    ok = all(results) and results and cut is None
    print(f"{sum(results)}/{len(results)} checks passed in {time.time() - T0:.0f} s")
    if ok and os.environ.get("HUDDLE_E2E_KEEP") != "1":
        shutil.rmtree(D, ignore_errors=True)
    sys.exit(0 if ok else 1)
