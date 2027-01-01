"""The page (`huddle page`) and its web server, on two machines in one team, with the debug build's stand-in for Claude
Code and a real Chromium (Playwright, driven by web_browser.js).

    cargo build && python3 tests/e2e/web.py
    cargo build && python3 tests/e2e/web.py write   (the two write together; without it, the older wheel)

alice (mbp) hosts; bob (xps) is a guest with a watch-full grant over alice's session. Checks, by raw HTTP against the
servers (R5):
- the launch file is mode 600 in a 0700 folder, holds a one-use code and no token, and goes once claimed;
- every request with no token, a wrong token, a wrong or missing Host (localhost, another port, a DNS name), a foreign
  Origin, a cross-site fetch, an absolute URL, a duplicate header or a WebSocket upgrade is refused, and so is the
  event stream from another site; nothing is served without the token but the launch's claim and, at /, the launch
  page, which holds no secret (it reads a code from the address's fragment or a box: tests/e2e/workspace.py);
- a launch code used a second time opens nothing, and the first page loses the right to act;
- bodies and headers over the limits are refused; unknown fields are refused;
- every reply carries the CSP (no outside resource, no inline script but the nonce's), no-referrer, no-store, nosniff
  and frame-ancestors none;
and in the browser, as host and as guest through one live session on the stand-in:
- the page opens from the launch file; its address holds no token; it loads nothing from another host;
- going live, letting bob drive, a suggestion, sending it, a permission request that only alice can answer (bob's page
  shows no Allow, and bob's page calling the host's actions is refused), Allow ignored for 700 ms, the scroll-to-end
  rule for a long command, take back, stop and end; bob's page sees each;
- script and markup in a teammate's suggestion (then the command it becomes), a message, a prompt, the agent's reply
  and a command's output are shown as text, run nothing and make no element; so is a teammate's name holding markup,
  which no daemon sends (names are slugs), so the browser rewrites the view's, the team's and the people's replies to
  put it there;
- a guest's text starting with / or ! or holding @word is refused beside the box; text being written survives a redraw;
- the page draws nothing while nothing happens; the busy day (twelve sessions, 41 messages) and the request are laid
  out without overlap at 1440, 1280, 1100, 720 and 400 wide, light and dark, as host and as guest; the longest frame of
  each move between levels is measured; the turn and file levels draw.
Screenshots (deviceScaleFactor 2) go to HUDDLE_WEB_SHOTS if set. Finds the other machine on the local network, so it
needs no internet. The confirmation window is the debug build's stand-in (`HUDDLE_CONFIRM_BIN`).
"""
import http.client, json, os, re, shutil, socket, stat, subprocess, sys, tempfile, threading, time, traceback, uuid

import person

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-web-")
PEOPLE = {"alice": "mbp", "bob": "xps"}
H = {who: os.path.join(D, who) for who in PEOPLE}
TAP = {who: os.path.join(D, f"{who}.tap") for who in PEOPLE}
FAKE_BIN = os.path.join(D, "bin")
REPO = os.path.join(D, "work", "web")
FAKE_LOG = os.path.join(D, "fake-claude.log")
STREAM_LOG = os.path.join(D, "fake-stream.log")
CLAUDE_ID = str(uuid.uuid4())
SHOTS = os.environ.get("HUDDLE_WEB_SHOTS")
X = "hdlweb" + uuid.uuid4().hex[:10]
# Markup that would run or make an element if the page ever read text as HTML.
XSS = f'<img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script><b id="{X}">{X}</b>'
procs = {}
results = []
FRAMES = {}


class Tee:
    def __init__(self, *outs):
        self.outs = outs

    def write(self, s):
        for o in self.outs:
            o.write(s)
        return len(s)

    def flush(self):
        for o in self.outs:
            o.flush()


OUTPUT_LOG = open(os.path.join(D, "output.log"), "w")
sys.stdout = Tee(sys.__stdout__, OUTPUT_LOG)
sys.stderr = Tee(sys.__stderr__, OUTPUT_LOG)
print(f"Working folder (kept if a check fails): {D}", flush=True)
T0 = time.time()


def check(name, ok, detail=""):
    ok = bool(ok)
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}: [{time.time() - T0:5.1f}s] {name}" + ("" if ok else f"\n      {detail}"),
          flush=True)
    return ok


def home(who):
    return os.path.join(D, "home-" + who)


WRITE = os.environ.get("WEB_WRITE") == "1" or "write" in sys.argv[1:]


def env(who, **extra):
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE", "TINCAN", "CURSOR", "GEMINI", "COPILOT")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish)}
    if os.environ.get("HUDDLE_PAGE_FILES"):  # the page's files from a folder, as page_story.py has it (debug builds)
        e["HUDDLE_PAGE_FILES"] = os.environ["HUDDLE_PAGE_FILES"]
    e.update(person.GUIDE_SEEN)
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=PEOPLE[who], HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HOME=home(who), PATH=FAKE_BIN + os.pathsep + os.environ["PATH"],
             CLAUDE_CONFIG_DIR=os.path.join(home(who), ".claude"), DO_NOT_TRACK="1", TERM="xterm",
             HUDDLE_WIRE_TAP=TAP[who], HUDDLE_CONFIRM_BIN=os.path.join(FAKE_BIN, "fake-confirm"),
             HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json", HUDDLE_FAKE_STREAM_LOG=STREAM_LOG,
             HUDDLE_FAKE_STREAM_STEP_MS="150", HUDDLE_NO_BROWSER="1")
    # (the wheel, as with a Huddle that cannot write together yet; WEB_WRITE=1 runs it with the two writing together, as
    # both_write.py does: the request box must hold under the pointer in both drawings)
    if not WRITE:
        e["HUDDLE_TEST_NO_FEATURE"] = "live-write-v1"
    e.update(extra)
    return e


def cli(who, *args, cwd=None, inp=None, **extra):
    r = subprocess.run([BIN, *args], env=env(who, **extra), capture_output=True, text=True, timeout=180, cwd=cwd,
                       input=inp, stdin=None if inp is not None else subprocess.DEVNULL)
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


def team(who):
    try:
        return json.loads(cli(who, "team", "--json"))
    except ValueError:
        return {}


def connected():
    return all(sum(1 for x in team(w).get("members", []) if x.get("online")) == 2 for w in PEOPLE)


def restart(who):
    """A daemon's window count is kept in memory: a fresh daemon starts from none."""
    cli(who, "stop")
    time.sleep(1)
    cli(who, "team")
    check(f"{who}'s daemon is back and connected", until(connected, 90), cli(who, "team"))


def write_answer(who, text):
    part = os.path.join(H[who], "confirm-answer.part")
    with open(part, "w") as f:
        f.write(text)
    os.replace(part, os.path.join(H[who], "confirm-answer"))


def one_shot(who, args):
    """A one-shot CLI that opens a window: confirms it with the code it prints."""
    import pty, select
    pid, fd = pty.fork()
    if pid == 0:
        os.chdir(REPO)
        os.execve(BIN, [BIN, *args], env(who))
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
            write_answer(who, "confirm\n" + m.group(1).decode())
    try:
        os.waitpid(pid, 0)
    except ChildProcessError:
        pass
    return re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", out.decode(errors="replace"))


def hook(who, event, payload):
    return subprocess.run([BIN, "hook", "claude-code", event], env=env(who), capture_output=True, timeout=60,
                          input=json.dumps(payload).encode())


def git(*args):
    e = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    e.update(GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@example.invalid", GIT_COMMITTER_NAME="t",
             GIT_COMMITTER_EMAIL="t@example.invalid")
    return subprocess.run(["git", "-C", REPO, *args], env=e, capture_output=True, text=True, check=True).stdout


# ---------- raw HTTP ----------

def launch(who, *args):
    """A fresh launch file: (path, port, code)."""
    f = cli(who, *args).splitlines()[-1].strip()
    t = text_of(f)
    port = int(re.search(r"http://127\.0\.0\.1:(\d+)/claim", t).group(1))
    code = re.search(r'name="code" value="([0-9a-f]+)"', t).group(1)
    return f, port, code


def raw(port, data, read=1 << 22):
    """Sends bytes as they are and returns the reply's bytes (status line first), whole: the small pages carry their
    fonts, so they are longer than one read."""
    s = socket.create_connection(("127.0.0.1", port), timeout=5)
    end = time.time() + 8
    try:
        s.sendall(data)
        out = b""
        while len(out) < read and time.time() < end:
            try:
                c = s.recv(65536)
            except (socket.timeout, ConnectionResetError):
                break
            if not c:
                break
            out += c
            if b"\r\n\r\n" in out and re.match(rb"HTTP/1\.[01] 200", out) and b"x-ndjson" in out.lower():
                break
            if b"\r\n\r\n" in out:
                head, _, body = out.partition(b"\r\n\r\n")
                m = re.search(rb"content-length: (\d+)", head, re.I)
                if m and len(body) >= int(m.group(1)):
                    break
                if not m and b"transfer-encoding" not in head.lower():
                    break
        return out
    finally:
        s.close()


def status(reply):
    m = re.match(rb"HTTP/1\.[01] (\d{3})", reply)
    return int(m.group(1)) if m else 0


def req(port, method, path, headers=None, body=b"", host=None):
    """One request with exactly these headers (and Host unless given), on its own connection."""
    hs = {"Host": host if host is not None else f"127.0.0.1:{port}"}
    hs.update(headers or {})
    if body or method == "POST":
        hs.setdefault("Content-Length", str(len(body)))
    lines = [f"{method} {path} HTTP/1.1"] + [f"{k}: {v}" for k, v in hs.items() if v is not None] + ["", ""]
    return raw(port, "\r\n".join(lines).encode() + body)


def body_of(reply):
    return reply.partition(b"\r\n\r\n")[2]


def claim(port, code, origin="null"):
    b = f"code={code}".encode()
    return req(port, "POST", "/claim", {"Origin": origin, "Content-Type": "application/x-www-form-urlencoded"}, b)


def page_of(reply):
    """The token and asset key a claimed page holds."""
    b = body_of(reply).decode(errors="replace")
    m = re.search(r'"token":"([0-9a-f]{32})"', b)
    k = re.search(r'/a/([0-9a-f]{32})/page\.js', b)
    return (m.group(1) if m else None), (k.group(1) if k else None)


def api(port, token, method, path, obj=None, **headers):
    hs = {"X-Huddle-Token": token, "Sec-Fetch-Site": "same-origin"}
    body = b""
    if method == "POST":
        hs.update({"Origin": f"http://127.0.0.1:{port}", "Content-Type": "application/json"})
        body = json.dumps(obj).encode() if not isinstance(obj, bytes) else obj
    hs.update(headers)
    r = req(port, method, path, hs, body)
    try:
        return status(r), json.loads(body_of(r) or b"null")
    except ValueError:
        return status(r), body_of(r)


# ---------- the browser ----------

class Browser:
    def __init__(self):
        self.p = subprocess.Popen(["node", os.path.join(ROOT, "tests", "e2e", "web_browser.js")],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=open(os.path.join(D, "node.err"), "w"),
                                  text=True, cwd=D)
        self.n = 0
        self.lock = threading.Lock()

    def __call__(self, cmd, page=None, **kw):
        with self.lock:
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

    def ok(self, cmd, page=None, **kw):
        r = self(cmd, page, **kw)
        return r.get("ok") and (r.get("value") if r.get("value") is not None else True)

    def js(self, page, js):
        r = self("eval", page, js=js)
        return r.get("value") if r.get("ok") else None

    def wait(self, page, js, secs=20):
        r = self("wait", page, js=js, ms=int(secs * 1000))
        if not r.get("ok"):
            print(f"      (wait on {page}: {r.get('error')})", flush=True)
        return bool(r.get("ok"))

    def close(self):
        try:
            self.p.stdin.close()
            self.p.wait(timeout=20)
        except Exception:
            self.p.kill()


def shot(b, page, name, full=False):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        b("shot", page, path=os.path.join(SHOTS, name + ".png"), full=full)


def has_text(t):
    return f"document.body.innerText.includes({json.dumps(t)})"


# The reference's layout checks: nothing goes sideways, no stray "undefined", no control cut at the right edge, no
# button label wider than its button, and no two labels or end notes of the project drawing overlap.
LAYOUT = r"""(()=>{const s=document.querySelector('#scroll'),t=document.body.innerText,out=[];
if(s.scrollWidth>s.clientWidth+1)out.push('sideways '+(s.scrollWidth-s.clientWidth));
for(const l of t.split('\n'))if(/^(null|undefined|NaN|false)$/.test(l.trim())||/\[object|undefined|NaN/.test(l))out.push('stray '+l);
for(const e of document.querySelectorAll('.big,.sub,.copy,.stop,.kept,.working,#access,.talk,.im,.k,.lb,.en,#side'))if(e.offsetParent){const q=e.getBoundingClientRect();if(q.right>innerWidth+1)out.push('cut '+e.className);if(e.classList.contains('k')&&e.scrollWidth>e.clientWidth+1)out.push('label '+e.textContent)}
const ink=e=>{const o=[],w=document.createTreeWalker(e,4);while(w.nextNode()){if(!w.currentNode.data.trim())continue;const g=document.createRange();g.selectNodeContents(w.currentNode);for(const q of g.getClientRects())if(q.width>1)o.push(q)}for(const k of e.querySelectorAll('.k')){const q=k.getBoundingClientRect();if(q.width)o.push(q)}return o},hit=(A,B)=>A.some(a=>B.some(b=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-3&&b.top<a.bottom-3));/* the words and buttons as they stand, not the boxes they may grow to */const B=[...document.querySelectorAll('.lb,.en')].filter(e=>e.offsetParent).map(e=>({n:e.className+':'+e.innerText.slice(0,20),b:ink(e)}));
B.forEach((a,i)=>B.forEach((b,j)=>{if(j>i&&hit(a.b,b.b))out.push('overlap '+i+' '+j+' ('+a.n+' / '+b.n+')')}));return out})()"""


WIDE_FONT = r"""(()=>{const t=new CSSStyleSheet(),s=document.querySelector('#scroll');t.replaceSync("*{font-family:'DejaVu Sans Mono',monospace!important}");
document.adoptedStyleSheets=[t];const n=s.scrollWidth-s.clientWidth;document.adoptedStyleSheets=[];return n})()"""


def layout_round(b, who, what, widths=(1440, 1280, 1100, 720, 400)):
    """The layout checks at each width, light and dark, with a screenshot of each."""
    bad = []
    for w in widths:
        for dark in (False, True):
            b("size", who, width=w, height=900, dark=dark)
            time.sleep(0.4)
            r = b.js(who, LAYOUT)
            r = ["(no answer)"] if r is None else r
            bad += [f"{w} {'dark' if dark else 'light'}: {x}" for x in r]
            shot(b, who, f"{what}-{'dark' if dark else 'light'}-{w}", full=w < 900)
            if w == 400 and not dark:  # and in a wider font than the page's own: nothing may lean on the fonts there are
                wide = b.js(who, WIDE_FONT)
                bad += [] if wide == 0 else [f"{w}, in a wide font: sideways {wide}"]
    b("size", who, width=1440, height=900, dark=False)
    return bad


SAFE = (f"window.__pwned===undefined && !document.getElementById({json.dumps(X)}) && "
        "!document.querySelector('img,iframe,object,embed,script:not([src]):not([nonce]),a[href],[style*=url]')")


# ---------- the run ----------

os.makedirs(FAKE_BIN)
for who in PEOPLE:
    os.makedirs(home(who))
for name in ("open", "xdg-open", "osascript", "notify-send"):
    with open(os.path.join(FAKE_BIN, name), "w") as f:
        f.write("#!/bin/sh\n")
    os.chmod(os.path.join(FAKE_BIN, name), 0o755)
with open(os.path.join(FAKE_BIN, "fake-confirm"), "w") as f:
    f.write('#!/bin/sh\nf="$HUDDLE_HOME/confirm-answer"\ni=0\n'
            'while [ ! -f "$f" ] && [ "$i" -lt 600 ]; do sleep 0.1; i=$((i + 1)); done\n'
            '[ -f "$f" ] || exit 0\ncat "$f"\nrm -f "$f"\n')
os.chmod(os.path.join(FAKE_BIN, "fake-confirm"), 0o755)
with open(os.path.join(FAKE_BIN, "claude"), "w") as f:
    f.write(f'#!/bin/sh\nexec "{BIN}" fake-claude-stream "$@"\n')
os.chmod(os.path.join(FAKE_BIN, "claude"), 0o755)

B = None
try:
    out = cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json")
    link = json.loads(out)["link"]
    out = cli("bob", "join", link, "--as", "bob", "--no-setup")
    check("the two machines are connected", until(connected, 120), cli("alice", "team"))

    os.makedirs(REPO)
    git("init", "-q")
    git("remote", "add", "origin", "git@github.com:acme/web.git")
    os.makedirs(os.path.join(REPO, "src"))
    open(os.path.join(REPO, "src", "app.rs"), "w").write("fn main() {\n    one();\n    two();\n}\n")
    git("add", "-A")
    git("commit", "-qm", "first")
    out = cli("alice", "project", "create", "web", cwd=REPO) + cli("alice", "project", "add", "web", "bob")
    check("alice creates project web and adds bob", "alice, bob" in out, out)

    # An earlier session of alice's, kept by its hooks: one turn that edits a file, with markup in its prompt and
    # reply (her own text, shown back to her as text).
    def claude(event, sid="h1", **extra):
        return hook("alice", event, {"session_id": sid, "cwd": REPO, **extra})
    claude("session-start", hook_event_name="SessionStart", source="startup")
    claude("user-prompt-submit", hook_event_name="UserPromptSubmit", prompt=f"rename two to three {XSS}")
    open(os.path.join(REPO, "src", "app.rs"), "w").write("fn main() {\n    one();\n    three();\n}\n")
    claude("post-tool-use", hook_event_name="PostToolUse", tool_name="Edit", tool_use_id="toolu_1",
           tool_input={"file_path": os.path.join(REPO, "src", "app.rs")}, tool_response={})
    claude("stop", hook_event_name="Stop", stop_hook_active=False, last_assistant_message=f"Renamed. {XSS}")

    EARLIER = set()
    for line in cli("alice", "watch", "--once", "--json").splitlines():
        try:
            EARLIER.add(json.loads(line).get("session"))
        except ValueError:
            pass
    # The session that goes live: open in (the stand-in for) an interactive Claude Code first.
    proj = os.path.join(home("alice"), ".claude", "projects", "-work-web")
    os.makedirs(proj)
    with open(os.path.join(proj, CLAUDE_ID + ".jsonl"), "w") as f:
        f.write(json.dumps({"type": "user", "sessionId": CLAUDE_ID, "cwd": REPO, "permissionMode": "default",
                            "message": {"role": "user", "content": "prior turn"}}) + "\n")
        f.write(json.dumps({"type": "assistant", "sessionId": CLAUDE_ID, "cwd": REPO,
                            "message": {"role": "assistant", "model": "fake-model-1",
                                        "content": [{"type": "text", "text": "earlier reply"}]}}) + "\n")
    lf = open(os.path.join(D, "open.out"), "w")
    op = subprocess.Popen([BIN, "fake-claude-session", "--session-id", CLAUDE_ID, "--cwd", REPO, "--log", FAKE_LOG,
                           "--step-ms", "300"], env=env("alice"), stdin=subprocess.PIPE, stdout=lf,
                          stderr=subprocess.STDOUT, cwd=REPO)
    check("the interactive stand-in starts", until(lambda: "started" in text_of(FAKE_LOG), 30), text_of(FAKE_LOG))

    def own_session():
        for line in cli("alice", "watch", "--once", "--json").splitlines():
            try:
                r = json.loads(line)
            except ValueError:
                continue
            if r.get("type") == "event" and r.get("agent") == "claude-code" and r.get("session") not in EARLIER:
                return r["session"]
        return None
    S = until(own_session, 30) or "?"
    check("alice's watch gives the session's id", S != "?")
    # A turn of that session before it goes live, kept by its hooks: bob joins later and sees it.
    EARLY = "hdlearly" + uuid.uuid4().hex[:10]
    claude("user-prompt-submit", sid=CLAUDE_ID, hook_event_name="UserPromptSubmit", prompt=f"plan the work {EARLY}")
    claude("post-tool-use", sid=CLAUDE_ID, hook_event_name="PostToolUse", tool_name="Bash", tool_use_id="toolu_e1",
           tool_input={"command": "ls"}, tool_response={"stdout": "", "stderr": ""})
    claude("stop", sid=CLAUDE_ID, hook_event_name="Stop", stop_hook_active=False,
           last_assistant_message=f"Planned. {EARLY}")
    out = one_shot("alice", ["verify", "bob"])
    check("alice verifies bob in the window", "Verified bob's 1 machine" in out, out)
    out = one_shot("alice", ["grant", "bob", "watch-full", "--session", S, "--for", "1h"])
    check("alice gives bob watch-full over the session", re.search(r"\(grant [0-9A-Z]{26}\)", out), out)

    # ---------- R5 by raw HTTP ----------
    f, port, code = launch("alice", "page", "--print")
    st = os.stat(f)
    check("the launch file is alice's only (600, in a 700 folder)", stat.S_IMODE(st.st_mode) == 0o600
          and stat.S_IMODE(os.stat(os.path.dirname(f)).st_mode) == 0o700, oct(st.st_mode))
    t = text_of(f)
    check("it holds the claim form and no token", "/claim" in t and "X-Huddle-Token" not in t and "token" not in t, t)
    r = req(port, "GET", "/")
    check("without a token, / is only the launch page: no token, no code, no data",
          status(r) == 200 and b"#c=" in body_of(r) and b"token" not in body_of(r) and code.encode() not in r
          and b"alice" not in body_of(r), r[:300])
    r = req(port, "GET", "/?x")
    check("and nothing else is served without a token", status(r) in (403, 404), r[:200])
    for bad, host in [("localhost", f"localhost:{port}"), ("another port", f"127.0.0.1:{port + 1}"),
                      ("a DNS name", f"attacker.example:{port}"), ("no port", "127.0.0.1"), ("empty", "")]:
        r = req(port, "POST", "/claim", {"Origin": "null", "Content-Type": "application/x-www-form-urlencoded"},
                f"code={code}".encode(), host=host)
        check(f"a claim with a wrong Host ({bad}) is refused", status(r) == 403, r[:200])
    r = raw(port, f"POST /claim HTTP/1.1\r\nContent-Length: {len(code) + 5}\r\nOrigin: null\r\n"
                  f"Content-Type: application/x-www-form-urlencoded\r\n\r\ncode={code}".encode())
    check("a claim with no Host is refused", status(r) in (400, 403), r[:200])
    r = claim(port, code, origin="http://attacker.example")
    check("a claim from a foreign Origin is refused", status(r) == 403, r[:200])
    r = req(port, "POST", "/claim", {"Origin": "null", "Content-Type": "text/plain"}, f"code={code}".encode())
    check("a claim of another type is refused", status(r) == 403, r[:200])
    r = req(port, "POST", "/claim", {"Origin": "null", "Content-Type": "application/x-www-form-urlencoded"},
            b"code=" + b"0" * 300)
    check("an oversize claim is refused", status(r) in (403, 413), r[:200])
    r = claim(port, "0" * 32)
    check("a code that was never given opens nothing", status(r) == 403 and b"token" not in body_of(r), r[:300])
    r = claim(port, code)
    tok, key = page_of(r)
    heads = r.partition(b"\r\n\r\n")[0].decode().lower()
    check("the right claim opens the page", status(r) == 200 and tok and key, r[:400])
    csp = re.search(r"content-security-policy: (.*)", heads)
    csp = csp.group(1) if csp else ""
    check("with a strict CSP: nothing from outside, scripts only by nonce, no inline style, no framing",
          "default-src 'none'" in csp and re.search(r"script-src 'nonce-[0-9a-f]{32}'", csp) and
          "style-src 'self'" in csp and "unsafe" not in csp and "frame-ancestors 'none'" in csp and
          "connect-src 'self'" in csp and "http" not in csp, csp)
    check("and no-referrer, no-store, nosniff", "referrer-policy: no-referrer" in heads and
          "cache-control: no-store" in heads and "x-content-type-options: nosniff" in heads, heads)
    check("the launch file is gone once claimed", until(lambda: not os.path.exists(f), 5), f)
    r = claim(port, code)
    check("the same code a second time opens nothing", status(r) == 403 and b'"token"' not in body_of(r)
          and b"Launch code already used." in body_of(r), r[:300])
    s1, v = api(port, tok, "GET", "/api/view")
    check("and the first page's token was dropped with it", s1 == 403, (s1, v))

    f, port, code = launch("alice", "page", "--print")
    tok, key = page_of(claim(port, code))
    s1, v = api(port, tok, "GET", "/api/view")
    check("a fresh page reads the project view with its token", s1 == 200 and "view" in v, (s1, str(v)[:300]))
    for what, hs in [("no token", {"X-Huddle-Token": None}), ("a wrong token", {"X-Huddle-Token": "0" * 32}),
                     ("a token in the address", {"X-Huddle-Token": None})]:
        path = "/api/view" + (f"?token={tok}" if "address" in what else "")
        r = req(port, "GET", path, {k: v for k, v in hs.items() if v is not None})
        check(f"the API with {what} is refused", status(r) == 403, r[:200])
    r = req(port, "GET", "/api/view", {"X-Huddle-Token": tok}, host=f"localhost:{port}")
    check("the API with Host localhost is refused (DNS rebinding)", status(r) == 403, r[:200])
    r = req(port, "GET", "/api/view", {"X-Huddle-Token": tok, "Origin": "http://attacker.example"})
    check("the API from a foreign Origin is refused", status(r) == 403, r[:200])
    r = req(port, "GET", "/api/view", {"X-Huddle-Token": tok, "Sec-Fetch-Site": "cross-site"})
    check("a cross-site fetch is refused", status(r) == 403, r[:200])
    r = req(port, "GET", "/api/view", {"X-Huddle-Token": tok, "X-Huddle-Token ": tok})
    r2 = raw(port, f"GET /api/view HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nX-Huddle-Token: {tok}\r\n"
                   f"X-Huddle-Token: {tok}\r\n\r\n".encode())
    check("a request with the token twice is refused", status(r2) in (400, 403), r2[:200])
    r = raw(port, f"GET http://127.0.0.1:{port}/api/view HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n"
                  f"X-Huddle-Token: {tok}\r\n\r\n".encode())
    check("an absolute URL is refused", status(r) in (400, 403), r[:200])
    r = req(port, "GET", "/events", {"X-Huddle-Token": tok, "Origin": "http://attacker.example",
                                     "Sec-Fetch-Site": "cross-site"})
    check("the event stream from another site is refused", status(r) == 403, r[:200])
    r = req(port, "GET", "/events", {"Origin": f"http://127.0.0.1:{port}", "Sec-Fetch-Site": "same-origin"})
    check("the event stream without the token is refused", status(r) == 403, r[:200])
    r = req(port, "GET", "/events", {"Connection": "Upgrade", "Upgrade": "websocket", "Sec-WebSocket-Version": "13",
                                     "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
                                     "Origin": "http://attacker.example"})
    check("a cross-site WebSocket is refused", status(r) == 403 and b"101" not in r[:20], r[:200])
    r = req(port, "GET", "/events", {"Connection": "Upgrade", "Upgrade": "websocket", "Sec-WebSocket-Version": "13",
                                     "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==", "X-Huddle-Token": tok})
    check("and no WebSocket is ever opened, even with the token", status(r) != 101, r[:200])
    r = req(port, "OPTIONS", "/api/act", {"Origin": "http://attacker.example",
                                          "Access-Control-Request-Method": "POST"})
    check("a CORS preflight is refused, and allows nothing", status(r) == 403 and
          b"access-control-allow" not in r.lower(), r[:300])
    s1, v = api(port, tok, "POST", "/api/act", {"session": S, "action": {"act": "stop"}},
                Origin="http://attacker.example")
    check("a POST from a foreign Origin is refused", s1 == 403, (s1, v))
    s1, v = api(port, tok, "POST", "/api/act", {"session": S, "action": {"act": "stop"}}, Origin=None)
    check("a POST with no Origin is refused", s1 == 403, (s1, v))
    s1, v = api(port, tok, "POST", "/api/act", {"session": S, "action": {"act": "stop"}},
                **{"Content-Type": "text/plain"})
    check("a POST that is not JSON (a form can send text/plain) is refused", s1 == 403, (s1, v))
    s1, v = api(port, tok, "POST", "/api/act", b'{"session":"' + b"x" * 40000 + b'","action":{"act":"stop"}}')
    check("an oversize body is refused", s1 == 413, (s1, str(v)[:200]))
    r = raw(port, f"GET /api/view HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nX-Huddle-Token: {tok}\r\n"
                  f"X-Pad: {'a' * 20000}\r\n\r\n".encode())
    check("oversize headers are refused", status(r) in (0, 400, 431), r[:200])
    s1, v = api(port, tok, "POST", "/api/act", {"session": S, "action": {"act": "stop"}, "extra": 1})
    check("a body with an unknown field is refused", s1 == 400, (s1, v))
    r = req(port, "GET", f"/a/{'0' * 32}/page.js")
    check("the page's files are not served under another key", status(r) in (403, 404), r[:200])
    r = req(port, "GET", f"/a/{key}/../../etc/passwd")
    check("nor any other file", status(r) in (400, 403, 404), r[:200])
    s1, v = api(port, tok, "GET", "/api/diff?session=" + S + "&turn=1&path=../../etc/passwd")
    check("a diff of a file the turn did not change is refused", s1 == 200 and "error" in (v or {}), (s1, v))

    restart("alice")

    # ---------- in the browser ----------
    op.stdin.write(b"quit\n")
    op.stdin.flush()
    check("the interactive stand-in ends", until(lambda: "ended" in text_of(FAKE_LOG), 20), text_of(FAKE_LOG))
    op.wait(timeout=10)
    B = Browser()
    fa, pa, _ = launch("alice", "page", "--print")
    url = B.ok("open", "alice", file=fa, width=1440, height=900)
    check("alice's page opens from the launch file; its address holds no token", url and
          url == f"http://127.0.0.1:{pa}/claim", url)
    check("it shows the project and her sessions", B.wait("alice", has_text("web") + "&&!!document.querySelector('.sess')"),
          B.js("alice", "document.body.innerText.slice(0,600)"))
    check("markup in a prompt and a reply is shown as text and runs nothing",
          B.wait("alice", has_text("rename two to three <img"), 15)
          and B.js("alice", SAFE), B.js("alice", "document.body.innerText.slice(0,900)"))
    shot(B, "alice", "host-project-light-1440")
    B("size", "alice", width=1440, height=900, dark=True)
    shot(B, "alice", "host-project-dark-1440")
    B("size", "alice", width=400, height=860, dark=False)
    shot(B, "alice", "host-project-light-400", full=True)
    B("size", "alice", width=1440, height=900, dark=False)
    time.sleep(6)
    n = B("draws", "alice", ms=3000)
    check("the project draws nothing while nothing happens", n.get("ok") and n["value"] == 0, n)

    # Go live from the page: the window's code shows on the page.
    sel = f"#proj [data-s=\"{S}\"]"
    check("her session says it is ready to go live", B.wait("alice", f"!!document.querySelector('{sel} .en button')"
                                                                     f"&&document.querySelector('{sel} .en').innerText.includes('Go live')"),
          B.js("alice", f"document.querySelector('{sel}')?.innerText"))
    # Opened first: the session says who sees what, with how many earlier turns, and offers "from now".
    B.ok("click", "alice", sel=f"{sel} .nm9")
    check("before going live, her session says people who join see it from its start, with how many turns",
          B.wait("alice", "(document.querySelector('#next .share')?.innerText||'').includes('from the start (1 prior "
                          "turn)')", 20), B.js("alice", "document.querySelector('#next')?.innerText"))
    B.js("alice", "document.querySelector('#next .share button').click()")
    check("... and pressed, offers from now", B.wait("alice", "document.querySelector('#next').innerText.includes('from now')", 10),
          B.js("alice", "document.querySelector('#next')?.innerText"))
    B.js("alice", "[...document.querySelectorAll('#next button')].find(b=>b.innerText.startsWith('from the start')).click()")
    shot(B, "alice", "host-golive-share-1440")
    B.ok("press", "alice", key="Escape")
    check("and Escape goes back to the project", B.wait("alice", f"!!document.querySelector('{sel} .en button')?.offsetParent"),
          B.js("alice", "document.body.innerText.slice(0,600)"))
    B.ok("click", "alice", sel=f"{sel} .en button")
    check("going live shows the window's code on the page", B.wait("alice", "!!document.querySelector('.code9')"),
          B.js("alice", "document.body.innerText.slice(0,900)"))
    code = B.js("alice", "document.querySelector('.code9').textContent")
    shot(B, "alice", "host-golive-code-1440")
    write_answer("alice", "confirm\n" + code)
    check("once confirmed, the session is live on the page",
          B.wait("alice", "[...document.querySelectorAll('.sess.live')].length>0", 30),
          B.js("alice", "document.body.innerText.slice(0,900)"))
    B.ok("click", "alice", sel=f"{sel} .nm9")
    check("opening it shows the session, and alice can write", B.wait("alice", "!!document.querySelector('#msg')"),
          B.js("alice", "document.body.innerText.slice(0,900)"))
    shot(B, "alice", "host-session-live-1440")

    # bob joins from his own page.
    fb = cli("bob", "join-session", f"alice/{S}", "--web").splitlines()[-1].strip()
    check("bob's join-session --web gives a launch file", os.path.exists(fb), fb)
    B.ok("open", "bob", file=fb, width=1440, height=900)
    check("bob's page joins alice's live session", B.wait("bob", "[...document.querySelectorAll('.sess.live')].length>0", 45),
          B.js("bob", "document.body.innerText.slice(0,900)"))
    B.ok("click", "bob", sel=f"#proj [data-s=\"{S}\"] .nm9")
    check("bob sees the session and a box for suggestions",
          B.wait("bob", "!!document.querySelector('#msg')&&(document.querySelector('#send').getAttribute('aria-label')||'').startsWith('Suggest')"),
          B.js("bob", "document.body.innerText.slice(0,900)"))
    check("bob joined after it began: his page shows the turn from before he joined", B.wait("bob", has_text(EARLY), 30),
          B.js("bob", "document.body.innerText.slice(0,900)"))
    shot(B, "bob", "guest-earlier-1440")

    # alice's prompt, with markup in it and in the reply (the stand-in says what it read) and in a command's output.
    B.ok("type", "alice", sel="#msg", text=f"look at this {XSS} {'w' * 200}")
    B.ok("click", "alice", sel="#send")
    check("alice's prompt runs as a turn, shown on both pages as text",
          B.wait("alice", has_text("look at this <img"), 20) and B.wait("bob", has_text("look at this <img"), 20),
          B.js("bob", "document.body.innerText.slice(0,900)"))
    check("nothing in it ran on either page", B.js("alice", SAFE) and B.js("bob", SAFE))

    # bob's suggestions: refused beside the box when they would be commands for alice's agent.
    for bad in ["/clear", "!rm -rf .", "read @secrets.txt please"]:
        B.ok("type", "bob", sel="#msg", text=bad)
        B.ok("click", "bob", sel="#send")
        check(f"bob's {bad.split()[0]} is refused beside the box", B.wait("bob", "!!document.querySelector('#no-send')", 5),
              B.js("bob", "document.body.innerText.slice(0,600)"))
        # a redraw (they come often while the agent works) does not take the reason away; typing does (the next one)
        B.js("bob", "dispatchEvent(new Event('resize'))")
        time.sleep(0.6)
        check(f"and why {bad.split()[0]} was refused stays through a redraw", B.js("bob", "!!document.querySelector('#no-send')"),
              B.js("bob", "document.querySelector('#next')?.innerText"))
    B.ok("type", "bob", sel="#msg", text=f"RUN: echo '{XSS}' > src/out.txt")
    B.ok("click", "bob", sel="#send")
    check("bob's suggestion, with markup, waits on alice's page as text",
          B.wait("alice", "!!document.querySelector('[data-q]')", 20)
          and B.js("alice", "document.querySelector('[data-q]').textContent.includes('<img src=x')")
          and B.js("alice", SAFE), B.js("alice", "document.body.innerText.slice(0,900)"))
    shot(B, "alice", "host-suggestion-1440")
    shot(B, "bob", "guest-suggested-1440")
    B.ok("click", "alice", sel="[data-q] button")
    check("alice sends it, and a permission request comes", B.wait("alice", "!!document.querySelector('#stop')", 30),
          B.js("alice", "document.body.innerText.slice(0,900)"))
    check("bob's page shows the request, says only alice can answer, and has no Allow",
          B.wait("bob", "!!document.querySelector('#stop')", 20) and B.js("bob", "!document.querySelector('#yes')")
          and B.js("bob", "document.querySelector('#stop').innerText.includes('alice responds on alice\u2019s machine')"),
          B.js("bob", "document.querySelector('#stop')?.innerText"))
    check("the command is shown whole, as text", B.js("alice", "document.querySelector('#stop .cmd').textContent.includes('<img src=x')")
          and B.js("alice", SAFE) and B.js("bob", SAFE), B.js("alice", "document.querySelector('#stop')?.innerText"))
    bad = layout_round(B, "alice", "host-request")
    check("a request, as host: nothing sideways, cut, stray or overlapping at five widths, light and dark", not bad,
          bad[:12])
    bad = layout_round(B, "bob", "guest-request")
    check("and as guest", not bad, bad[:12])

    # bob's page calling the host's actions, straight at his daemon's API with his page's token.
    # The page keeps its token in a closure; the requests it made show it (as an attacker's script in the page would
    # not, under the CSP).
    log = B("log", "bob")["value"]
    bport = int(re.search(r"127\.0\.0\.1:(\d+)", next(r["url"] for r in log["requests"] if "/api/" in r["url"])).group(1))
    btok = next(r["headers"].get("x-huddle-token") for r in log["requests"] if r["headers"].get("x-huddle-token"))
    for what, action in [("allow the request", {"act": "answer", "request": "x", "hash": "x",
                                                 "answer": {"decision": "allow"}}),
                         ("send a prompt as host", {"act": "prompt", "text": "x"}),
                         ("pass driving", {"act": "pass", "person": "bob"}),
                         ("take back", {"act": "take"}), ("end the session", {"act": "end"}),
                         ("send a waiting suggestion", {"act": "send", "code": "XXXX"})]:
        s1, v = api(bport, btok, "POST", "/api/act", {"session": S, "action": action})
        check(f"bob's page may not {what}", s1 == 200 and isinstance(v, dict) and v.get("error"), (s1, v))
    s1, v = api(bport, btok, "POST", "/api/start", {"session": S})
    check("nor start alice's session", s1 == 200 and isinstance(v, dict) and v.get("error"), (s1, v))
    check("the request still waits for alice", B.js("alice", "!!document.querySelector('#stop')"))

    # Allow ignores presses for 700 ms after the request appears; the long-command rule is checked below.
    B.ok("click", "alice", sel="#yes")
    check("Allow works for alice, and the command runs", B.wait("alice", "!document.querySelector('#stop')", 20)
          and until(lambda: os.path.exists(os.path.join(REPO, "src", "out.txt")), 20),
          B.js("alice", "document.body.innerText.slice(0,900)"))
    check("its output and the turn reach bob as text", B.wait("bob", "!document.querySelector('#stop')", 20)
          and B.js("bob", SAFE) and B.js("alice", SAFE))

    # A long command with a character no one can see: shown whole, the character marked; Allow waits until it is
    # scrolled to the end, and presses in the first 700 ms do nothing.
    longcmd = "; ".join(f"echo line {i}" for i in range(300)) + "; echo a\u200bb"
    B.ok("type", "alice", sel="#msg", text="RUN: " + longcmd)
    B.ok("click", "alice", sel="#send")
    check("a 300-part command comes as a request", B.wait("alice", "!!document.querySelector('#stop')", 30))
    early = B.js("alice", "(()=>{document.querySelector('#no')?.click();return !!document.querySelector('#stop')})()")
    check("a press in the first 700 ms does nothing", early)
    check("the hidden character is marked", B.js("alice", "document.querySelector('#stop mark.hid')?.textContent==='U+200B'"),
          B.js("alice", "document.querySelector('#stop')?.innerText.slice(-300)"))
    check("Allow is off until the command is scrolled to its end", B.js("alice", "document.querySelector('#yes')?.disabled===true"),
          B.js("alice", "document.querySelector('#stop')?.innerText.slice(0,300)"))
    B.js("alice", "(()=>{const c=document.querySelector('.cmd.long');c.scrollTop=c.scrollHeight;c.dispatchEvent(new Event('scroll'))})()")
    check("and on once it is", B.wait("alice", "document.querySelector('#yes')?.disabled===false", 5))
    shot(B, "alice", "host-request-long-1440")
    # Text arriving while the pointer is over Allow moves nothing under it.
    if WRITE:  # with the page scrolled too: drawing it again must not take the scroll back (one drawing with, one without)
        B.js("alice", "document.querySelector('#scroll').scrollTop=9e9")
    B.ok("hover", "alice", sel="#yes")
    before = B.js("alice", "JSON.stringify(document.querySelector('#yes').getBoundingClientRect())")
    B.ok("type", "bob", sel="#msg", text="a suggestion that arrives while alice points at Allow")
    B.ok("click", "bob", sel="#send")
    check("a suggestion arriving while alice points at Allow does not move it",
          B.wait("alice", has_text("while alice points at Allow"), 20) and
          all(abs(a - b) < 0.5 for a, b in zip(json.loads(before).values(), json.loads(
              B.js("alice", "JSON.stringify(document.querySelector('#yes').getBoundingClientRect())")).values())),
          (before, B.js("alice", "JSON.stringify(document.querySelector('#yes')?.getBoundingClientRect())")))
    # The same for lines the box had given up: the room for them comes back, and they wait until the pointer has left.
    moved = B.js("alice", "new Promise(r=>{const c=document.querySelector('.cmd.long'),top=()=>document.querySelector('#yes').getBoundingClientRect().top;"
                 "c.scrollTop=0;c.style.maxHeight=c.clientHeight-20+'px';const a=top();"
                 "document.querySelector('#next').style.paddingBottom='13px';"
                 "setTimeout(()=>r(top()-a),400)})")
    check("nor does the box taking back lines it gave up", isinstance(moved, (int, float)) and abs(moved) < 0.5, moved)
    # nor a change above that is taller than the box itself: held where the pointer is, not let go
    B.ok("hover", "alice", sel="#yes")
    tall = B.js("alice", "new Promise(r=>{const top=()=>document.querySelector('#yes').getBoundingClientRect().top;const a=top();"
                "document.querySelector('#next').style.paddingBottom='420px';"
                "setTimeout(()=>{const m=top()-a;document.querySelector('#next').style.paddingBottom='';r(m)},400)})")
    check("nor does a change above taller than the box", isinstance(tall, (int, float)) and abs(tall) < 0.5, tall)
    time.sleep(0.8)  # the request appeared under a second ago: presses in its first 700 ms are not taken
    B.ok("click", "alice", sel="#no")
    check("Do not allow denies it", B.wait("alice", "!document.querySelector('#stop')", 20))

    if WRITE:
        # alice lets bob write (DESIGN.md "Writing together"): a window, as he holds no drive right yet; then he writes,
        # with no wheel to offer or take.
        time.sleep(1)
        # (the band at bob's row, docs/look.md: its stop "Writes to Claude")
        LET = "[aria-label='bob: Prompts Claude']"
        B.wait("alice", f"!!document.querySelector(\"{LET}\")", 10)
        B.ok("click", "alice", sel=LET)
        # (beside bob's name, or over the box while the row is not drawn yet: page.js shows it in one of the two)
        check("letting bob write shows a code", B.wait("alice", "!!document.querySelector('.cw9, .cw9b strong')||document.querySelector('#tell').textContent.includes('Type')", 15),
              B.js("alice", "document.body.innerText.slice(0,900)"))
    else:
        # alice lets bob drive: a window; bob's prompt then goes in.
        time.sleep(1)
        B.wait("alice", "!!document.querySelector('#let')", 10)
        B.ok("click", "alice", sel="#let")
        check("letting bob drive shows a code", B.wait("alice", "!!document.querySelector('.cw9')||document.querySelector('#tell').textContent.includes('Type')", 15),
              B.js("alice", "document.body.innerText.slice(0,900)"))
    # the code as the page shows it beside bob's name; the line for screen readers (#tell) may come a moment later
    pc = B.js("alice", "((document.querySelector('.cw9')?.textContent||'').match(/^(?:Type|Enter) (\\w+) in/)||"
                       "(document.querySelector('.cw9b strong')?.textContent||'').match(/^(\\w{4})$/)||"
                       "document.querySelector('#tell').textContent.match(/(?:Type|Enter) ((?:\\w ){3}\\w)/)||[])[1]")
    write_answer("alice", "confirm\n" + (pc or "").replace(" ", ""))
    if WRITE:
        check("bob writes, with nothing to take first", B.wait("bob", "(document.querySelector('#send')?.getAttribute('aria-label')||'').startsWith('Send to')", 30)
              and not B.js("bob", "[...document.querySelectorAll('button')].some(b=>b.textContent==='Take it')"),
              B.js("bob", "document.body.innerText.slice(0,900)"))
    else:
        TAKE = "[...document.querySelectorAll('button')].find(b=>b.textContent==='Take it')"
        check("bob is offered the wheel, and does not drive before he takes it", B.wait("bob", f"!!{TAKE}", 30)
              and not B.js("bob", "(document.querySelector('#send')?.getAttribute('aria-label')||'').startsWith('Send to')"),
              B.js("bob", "document.body.innerText.slice(0,900)"))
        time.sleep(1)
        B.js("bob", f"{TAKE}.click()")
        check("bob drives", B.wait("bob", "(document.querySelector('#send')?.getAttribute('aria-label')||'').startsWith('Send to')", 30),
              B.js("bob", "document.body.innerText.slice(0,900)"))
    shot(B, "bob", "guest-drives-1440")
    shot(B, "alice", "host-guest-drives-1440")
    B.ok("type", "bob", sel="#msg", text="draft that must survive")
    B.ok("click", "alice", sel="[aria-label='bob: Watches']" if WRITE else "#take")
    check("alice takes back at once (Only watch, or the wheel); bob's page says so and keeps what he was writing",
          B.wait("bob", "(document.querySelector('#send')?.getAttribute('aria-label')||'').startsWith('Suggest')", 15)
          and B.js("bob", "document.querySelector('#msg')?.value==='draft that must survive'"),
          B.js("bob", "document.body.innerText.slice(0,900)")
          + "\n--- alice's page:\n" + str(B.js("alice", "document.body.innerText.slice(0,1500)"))
          + "\n--- her button: " + str(B.js("alice", "document.querySelector('#take')?.outerHTML")))

    time.sleep(6)
    # (each minute the day's line of now moves on, and so do words like "2 minutes ago": a window that meets that is
    # followed by one that does not)
    for _ in range(3):
        n = B("draws", "alice", ms=3000)
        if n.get("ok") and n["value"] == 0:
            break
    check("the session page draws nothing while nothing happens", n.get("ok") and n["value"] == 0,
          (n, B.js("alice", "document.querySelector('#todo')?.innerText")))
    B.ok("click", "alice", sel="#leave")
    # The page asks first: ending stops the agent for everyone.
    B.wait("alice", "!!document.querySelector('#endyes')", 10)
    time.sleep(0.5)  # (it came where another button stood: for a quarter of a second a press there does nothing, SLID in page.js)
    B.ok("click", "alice", sel="#endyes")
    check("alice ends the session; both pages say so", B.wait("alice", has_text("You ended it at "), 30)
          and B.wait("bob", has_text("alice ended it at "), 30),
          B.js("bob", "document.body.innerText.slice(0,900)"))
    shot(B, "alice", "host-ended-1440")
    shot(B, "bob", "guest-ended-1440")
    # A busy day: twelve sessions of alice's and 41 messages to them, drawn as host and as guest.
    for k in range(10):
        sid = f"busy{k}"
        claude("session-start", sid, hook_event_name="SessionStart", source="startup")
        claude("user-prompt-submit", sid, hook_event_name="UserPromptSubmit", prompt=f"task {k}: {'tidy ' * (k + 1)}")
        path = os.path.join(REPO, "src", f"m{k}.rs")
        open(path, "w").write("".join(f"fn f{i}() {{}}\n" for i in range(k + 2)))
        claude("post-tool-use", sid, hook_event_name="PostToolUse", tool_name="Write", tool_use_id=f"t{k}",
               tool_input={"file_path": path}, tool_response={})
        claude("stop", sid, hook_event_name="Stop", stop_hook_active=False, last_assistant_message=f"Done {k}.")
    alog = B("log", "alice")["value"]
    atok = next(r["headers"].get("x-huddle-token") for r in alog["requests"] if r["headers"].get("x-huddle-token"))
    v = api(pa, atok, "GET", "/api/view")[1]["view"]
    ids = [x["id"] for x in v["sessions"]]
    check("alice's day has twelve sessions or more", len(ids) >= 12, len(ids))
    sent = 0
    # A send registers its sender's terminal: bob's, before alice writes to it.
    cli("bob", "send", "alice/nobody", "x")
    until(lambda: "bob/terminal" in cli("alice", "who", "--all"), 20)
    for i in range(41):
        # Sessions known only from their hooks have no Huddle name and cannot receive: the messages go to bob's
        # terminal mailbox.
        st1, r1 = api(pa, atok, "POST", "/api/view-act", {"action": {"act": "write", "to": "bob/terminal",
                                                                     "body": f"note {i} {XSS if i == 0 else ''}"}})
        sent += st1 == 200 and isinstance(r1, dict) and not r1.get("error")
    check("41 messages are written from alice's page", sent == 41, (sent, r1))
    B.ok("click", "alice", sel="[data-z=project]")
    check("the busy day draws", B.wait("alice", "document.querySelectorAll('.sess').length>=12", 20),
          B.js("alice", "[document.querySelectorAll('.sess').length,document.querySelectorAll('#threads .hit').length]"))
    check("markup in a message is text", B.js("alice", SAFE))
    bad = layout_round(B, "alice", "host-busy")
    check("the busy day, as host: nothing sideways, cut, stray or overlapping at 1440, 1280, 1100, 720 and 400, light "
          "and dark", not bad, bad[:12])
    B.ok("click", "bob", sel="[data-z=project]")
    B.wait("bob", "document.querySelectorAll('.sess').length>=3", 20)
    bad = layout_round(B, "bob", "guest-busy")
    check("and as guest", not bad, bad[:12])
    check("bob's project no longer says that anyone drives the session that ended",
          not B.js("bob", "document.body.innerText.includes('alice drives')"), B.js("bob", "document.body.innerText.slice(0,600)"))
    check("bob's page shows none of alice's messages", B.js("bob", "!document.querySelector('#threads .hit')")
          and not B.js("bob", "document.body.innerText.includes('note 1 ')"))
    # A teammate's approval, from bob's page: alice's gate asks, the request shows on her session's strand, its button
    # opens the window, and only the window's answer lets the call run.
    out = one_shot("bob", ["verify", "alice"])
    out = one_shot("alice", ["grant", "bob", "approve", "--project", "web", "--for", "1h"])
    check("alice gives bob approve", re.search(r"\(grant [0-9A-Z]{26}\)", out), out)
    out = one_shot("alice", ["gate", "set", "web", "class:shell", "--approver", "bob"])
    check("alice's gate asks bob before shell commands", "now require approval from bob" in out, out)
    for allow in (True, False):
        call = {"session_id": "busy3", "cwd": REPO, "permission_mode": "default", "hook_event_name": "PreToolUse",
                "tool_name": "Bash", "tool_input": {"command": f"git push origin page-{allow}"},
                "tool_use_id": f"toolu_page_{allow}"}
        g = subprocess.Popen([BIN, "gate-hook", "claude-code", "--budget", "120"], env=env("alice"),
                             stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        g.stdin.write(json.dumps(call).encode())
        g.stdin.close()
        row = "[...document.querySelectorAll('#proj .sess .en')].find(e=>e.innerText.includes('requested approval'))"
        check(f"alice's request shows on her session's strand on bob's page ({allow})",
              B.wait("bob", f"!!{row} && {row}.innerText.includes('page-{allow}')", 30)
              and B.js("bob", "!document.querySelector('#stray')"), B.js("bob", "document.body.innerText.slice(0,1500)"))
        shot(B, "bob", f"guest-approval-{allow}-1440")
        check("and the call still waits", g.poll() is None)
        B.js("bob", f"{row}.querySelector('button').click()")
        check("its button opens the window and shows the code", B.wait("bob", f"!!{row}?.querySelector('.cw9')", 15),
              B.js("bob", "document.body.innerText.slice(0,1500)"))
        code = re.search(r"(?:Type|Enter) (\w{4}) ", B.js("bob", f"{row}.querySelector('.cw9').textContent")).group(1)
        time.sleep(1)
        check("opening it answered nothing", g.poll() is None)
        write_answer("bob", f"allow\n{code}\n" if allow else "refuse\n\nnot today")
        g.wait(timeout=60)
        said = g.stdout.read().decode()
        check("allowed in the window, the call runs" if allow else "refused in the window, the call is denied with the note",
              (g.returncode == 0 and "deny" not in said) if allow else (g.returncode == 2 and '"deny"' in said and "not today" in said),
              (g.returncode, said, g.stderr.read().decode()[-500:]))
        check("and the request leaves the page", B.wait("bob", f"!{row}", 20))
    # The longest frame of each transition.
    first = B.js("alice", "document.querySelector('#proj .sess .nm9')?.textContent")
    for name, sel in [("project to session", f"#proj [data-s=\"{S}\"] .nm9"), ("session to turn", "#map .ask"),
                      ("turn to project", "[data-z=project]")]:
        B("frames_start", "alice")
        B.ok("click", "alice", sel=sel)
        time.sleep(1.6)
        fr = B("frames_stop", "alice").get("value") or {}
        print(f"      {name}: {fr.get('frames')} frames, the longest {fr.get('longest', 0):.1f} ms", flush=True)
        FRAMES[name] = fr
    # The turn and file levels of the session that was live, as host, light and dark.
    B.ok("click", "alice", sel=f"#proj [data-s=\"{S}\"] .nm9")
    drawn = []
    for lvl in ("turn", "file"):
        B.ok("click", "alice", sel=f"[data-z={lvl}]")
        time.sleep(1.5)
        drawn.append(B.js("alice", f"document.querySelector('[data-z={lvl}]').getAttribute('aria-pressed')==='true'"
                                   " && !document.body.innerText.includes('undefined')"))
        for scheme in ("light", "dark"):
            B("size", "alice", width=1440, height=900, dark=scheme == "dark")
            time.sleep(0.5)
            shot(B, "alice", f"host-{lvl}-{scheme}-1440")
        B("size", "alice", width=1440, height=900, dark=False)
    check("the turn and file levels draw, with no stray words", all(drawn), drawn)

    # A teammate's name holding markup. Huddle makes every name it is given a slug, so no daemon sends one; this page's
    # browser rewrites the daemon's view, team and people replies to put markup in bob's name, to check how the page
    # draws a name.
    fn, _, _ = launch("alice", "page", "--print")
    evil = f'bob<img src=x onerror="window.__pwned=3"><b id="{X}">b</b>'
    B.ok("open", "name", file=fn, width=1440, height=900, rewrite=[['"bob"', json.dumps(evil)]])
    check("markup in a teammate's name is shown as text and runs nothing",
          B.wait("name", has_text("bob<img src=x"), 20) and B.js("name", SAFE),
          B.js("name", "document.body.innerText.slice(0,600)"))

    for who in ("alice", "bob", "name"):
        lg = B("log", who)["value"]
        other = [r["url"] for r in lg["requests"] if not r["url"].startswith(("http://127.0.0.1:", "file://"))]
        check(f"{who}'s page asked no other host for anything", not other, other[:5])
        leaks = [r["url"] for r in lg["requests"] if re.search(r"[0-9a-f]{32}", r["url"]) and "/a/" not in r["url"]]
        check(f"{who}'s page never put a token in an address", not leaks, leaks[:5])
        errs = [x for x in lg["log"] if "Content Security Policy" in x or "pageerror" in x]
        check(f"{who}'s page broke no CSP rule and threw nothing", not errs, errs[:5])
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
