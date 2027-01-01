"""Huddle in a remote developer workspace, end to end: two people from nothing to a shared live session, one of them on
a normal computer and one in a workspace. Real daemons, the team's own relay (`huddle relay serve`), the debug build's
stand-in for Claude Code, and a real Chromium (Playwright, driven by workspace_browser.js) on "another computer".

    cargo build && python3 tests/e2e/workspace.py

alice (laptop) has a screen (the debug build's stand-in window, HUDDLE_CONFIRM_BIN) and opens her page from the launch
file. bob's machine acts as a workspace:
- no screen: DISPLAY names a display nothing answers (as Eclipse Che sets it), no window program stand-in;
- no service manager: Huddle is started by `huddle up`, as a start hook would, in the background;
- only the home folder is kept between two starts: the daemon is killed (-9, as when a container goes), its temporary
  folder deleted, the agents' settings rewritten without Huddle's entries, and `huddle up` runs again;
- the page is reached through a proxy that ends TLS and keeps Host and Origin (as Coder's app proxy does), at
  https://huddle--main--ws--bob.apps.test, and through a forwarded port on another local port (as SSH or an editor).
A third person, carol, runs in the other shape: only a folder outside the home is kept (`huddle up --state`), and the
whole home is deleted between two starts.

Checks: no identity is made before a join, and a fresh start says so; `join` without --as is refused in a workspace; the
same identity and team after each restart, and the hooks are back; the page's launch page holds no secret, the code
travels in the fragment, a pasted code works, another site's requests and other host names are refused, the stream is
not buffered; bob's page joins alice's live session through the proxy and shows her prompt; a raise on bob's machine is
refused with what to do today; doctor's workspace section. Screenshots go to HUDDLE_WS_SHOTS if set.
"""
import http.client, json, os, re, select, shutil, signal, socket, ssl, stat, subprocess, sys, tempfile, threading, time
import uuid

import person

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-ws-")
FAKE_BIN = os.path.join(D, "bin")
REPO = os.path.join(D, "work", "web")
FAKE_LOG = os.path.join(D, "fake-claude.log")
CLAUDE_ID = str(uuid.uuid4())
SHOTS = os.environ.get("HUDDLE_WS_SHOTS")
APP_HOST = "huddle--main--ws--bob.apps.test"
results = []
procs = []
servers = []
print(f"Working folder (kept if a check fails): {D}", flush=True)
T0 = time.time()


def check(name, ok, detail=""):
    ok = bool(ok)
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}: [{time.time() - T0:5.1f}s] {name}" + ("" if ok else f"\n      {detail}"),
          flush=True)
    return ok


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


WPORT, PPORT, FPORT, RPORT, CPORT = (free_port() for _ in range(5))
ORIGIN = f"https://{APP_HOST}:{PPORT}"
# A display number nothing answers on, as a workspace's DISPLAY=:0 with no X server.
DEAD = next(f":{n}" for n in (0, 4093, 4094) if not os.path.exists(f"/tmp/.X11-unix/X{n}"))

HOMES = {"alice": os.path.join(D, "alice-home"), "bob": os.path.join(D, "ws-home"), "carol": os.path.join(D, "carol-home")}
TMPS = {"bob": os.path.join(D, "ws-tmp"), "carol": os.path.join(D, "carol-tmp")}
KEPT_CAROL = os.path.join(D, "carol-kept", "huddle")


def env(who, **extra):
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE", "TINCAN", "CURSOR", "GEMINI", "COPILOT", "DISPLAY",
                "WAYLAND", "BROWSER", "CODER", "CODESPACE", "GITHUB_")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish)}
    e.update(person.GUIDE_SEEN)
    e.update(HOME=HOMES[who], PATH=FAKE_BIN + os.pathsep + os.environ["PATH"], HUDDLE_NO_SERVICE="1",
             HUDDLE_NO_UPDATE="1", HUDDLE_NO_TRAY="1", DO_NOT_TRACK="1", TERM="xterm", USER="coder")
    if who == "alice":
        e.update(HUDDLE_HOME=os.path.join(D, "alice"), HUDDLE_MACHINE="laptop", HUDDLE_NO_BROWSER="1",
                 HUDDLE_CONFIRM_BIN=os.path.join(FAKE_BIN, "fake-confirm"),
                 CLAUDE_CONFIG_DIR=os.path.join(HOMES["alice"], ".claude"), USER="alice")
    else:
        # A workspace: no state folder named by hand, a display that does not answer, its own temporary folder.
        e.update(DISPLAY=DEAD, TMPDIR=TMPS[who])
    e.update(extra)
    return e


def cli(who, *args, cwd=None, **extra):
    r = subprocess.run([BIN, *args], env=env(who, **extra), capture_output=True, text=True, timeout=180, cwd=cwd,
                       stdin=subprocess.DEVNULL)
    return (r.stdout + r.stderr).strip()


def run_rc(who, *args, cwd=None):
    r = subprocess.run([BIN, *args], env=env(who), capture_output=True, text=True, timeout=180, cwd=cwd,
                       stdin=subprocess.DEVNULL)
    return r.returncode, (r.stdout + r.stderr).strip()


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


def online(who, other):
    return any(m.get("person") == other and m.get("online") for m in team(who).get("members", []))


def state_dir(who):
    return os.path.join(HOMES[who], ".huddle")


def daemon_pids(home):
    """The daemons whose HOME is `home`: what a container's end would kill."""
    out = []
    for pid in os.listdir("/proc"):
        if not pid.isdigit():
            continue
        try:
            cmd = open(f"/proc/{pid}/cmdline", "rb").read().split(b"\0")
            envs = open(f"/proc/{pid}/environ", "rb").read().split(b"\0")
        except OSError:
            continue
        if cmd[:2] == [BIN.encode(), b"daemon"] and f"HOME={home}".encode() in envs:
            out.append(int(pid))
    return out


def write_answer(text):
    part = os.path.join(D, "alice", "confirm-answer.part")
    with open(part, "w") as f:
        f.write(text)
    os.replace(part, os.path.join(D, "alice", "confirm-answer"))


def one_shot(who, args):
    """A one-shot CLI that opens a window on alice's laptop: confirms it with the code it prints."""
    import pty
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
        if m and not answered and who == "alice":
            answered = True
            write_answer("confirm\n" + m.group(1).decode())
    try:
        os.waitpid(pid, 0)
    except ChildProcessError:
        pass
    return re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", out.decode(errors="replace"))


def hook(event, payload):
    return subprocess.run([BIN, "hook", "claude-code", event], env=env("alice"), capture_output=True, timeout=60,
                          input=json.dumps(payload).encode())


def git(*args):
    e = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    e.update(GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@example.invalid", GIT_COMMITTER_NAME="t",
             GIT_COMMITTER_EMAIL="t@example.invalid")
    return subprocess.run(["git", "-C", REPO, *args], env=e, capture_output=True, text=True, check=True).stdout


# ---------- the provider's proxy and a forwarded port ----------

def pipe(a, b):
    try:
        while True:
            data = a.recv(65536)
            if not data:
                break
            b.sendall(data)
    except OSError:
        pass
    finally:
        for s in (a, b):
            try:
                s.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass


def forwarder(port, to, tls=None):
    """Bytes from 127.0.0.1:port to 127.0.0.1:to, unchanged (Host and Origin as the browser sent them), with TLS ended
    here if `tls` (as a provider's proxy in front of a workspace app)."""
    ls = socket.socket()
    ls.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    ls.bind(("127.0.0.1", port))
    ls.listen(64)
    servers.append(ls)

    def serve():
        while True:
            try:
                c, _ = ls.accept()
            except OSError:
                return
            def one(c=c):
                try:
                    if tls:
                        c = tls.wrap_socket(c, server_side=True)
                    u = socket.create_connection(("127.0.0.1", to))
                except (OSError, ssl.SSLError):
                    c.close()
                    return
                threading.Thread(target=pipe, args=(c, u), daemon=True).start()
                pipe(u, c)
            threading.Thread(target=one, daemon=True).start()
    threading.Thread(target=serve, daemon=True).start()


def https(method, path, headers, body=b""):
    """One request through the provider's proxy, with exactly these headers."""
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    s = ctx.wrap_socket(socket.create_connection(("127.0.0.1", PPORT), timeout=8), server_hostname=APP_HOST)
    hs = dict(headers)
    if body or method == "POST":
        hs["Content-Length"] = str(len(body))
    lines = [f"{method} {path} HTTP/1.1"] + [f"{k}: {v}" for k, v in hs.items()] + ["Connection: close", "", ""]
    s.sendall("\r\n".join(lines).encode() + body)
    out, end = b"", time.time() + 8
    try:
        while time.time() < end:
            try:
                c = s.recv(65536)
            except (socket.timeout, ssl.SSLError, ConnectionResetError):
                break
            if not c:
                break
            out += c
            if path == "/events" and b"hello" in out:
                break
    finally:
        s.close()
    return out


def status(reply):
    m = re.match(rb"HTTP/1\.[01] (\d{3})", reply)
    return int(m.group(1)) if m else 0


def body_of(reply):
    return reply.partition(b"\r\n\r\n")[2]


SAME = {"Sec-Fetch-Site": "same-origin"}
HOSTED = {"Host": f"{APP_HOST}:{PPORT}"}


def claim_via_proxy(code, **h):
    hs = {**HOSTED, "Origin": ORIGIN, "Content-Type": "application/x-www-form-urlencoded", **SAME, **h}
    return https("POST", "/claim", {k: v for k, v in hs.items() if v is not None}, f"code={code}".encode())


def page_token(reply):
    b = body_of(reply).decode(errors="replace")
    m = re.search(r'"token":"([0-9a-f]{32})"', b)
    return m.group(1) if m else None


def link_of(out, base):
    m = re.search(re.escape(base) + r"/#c=([0-9a-f]{32})", out)
    return m.group(1) if m else None


# ---------- alice's page, on her own computer ----------

def local_req(port, method, path, headers, body=b""):
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    c.request(method, path, body=body, headers={"Host": f"127.0.0.1:{port}", **headers})
    r = c.getresponse()
    return r.status, r.read()


def alice_page():
    f = cli("alice", "page", "--print").splitlines()[-1].strip()
    t = text_of(f)
    port = int(re.search(r"http://127\.0\.0\.1:(\d+)/claim", t).group(1))
    code = re.search(r'name="code" value="([0-9a-f]+)"', t).group(1)
    st, b = local_req(port, "POST", "/claim", {"Origin": "null", "Content-Type": "application/x-www-form-urlencoded"},
                      f"code={code}".encode())
    m = re.search(r'"token":"([0-9a-f]{32})"', b.decode(errors="replace"))
    return port, (m.group(1) if m else None)


def hold_stream(port, tok):
    """Keeps alice's page open, as her browser tab would: a page whose stream never opened goes after a minute."""
    def run():
        try:
            c = http.client.HTTPConnection("127.0.0.1", port, timeout=600)
            c.request("GET", "/events", headers={"Host": f"127.0.0.1:{port}", "X-Huddle-Token": tok,
                                                 "Sec-Fetch-Site": "same-origin"})
            r = c.getresponse()
            while r.read(1024):
                pass
        except Exception:
            pass
    threading.Thread(target=run, daemon=True).start()


def alice_api(port, tok, path, obj):
    st, b = local_req(port, "POST", path, {"X-Huddle-Token": tok, "Origin": f"http://127.0.0.1:{port}",
                                           "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin"},
                      json.dumps(obj).encode())
    try:
        return st, json.loads(b or b"null")
    except ValueError:
        return st, b


class Browser:
    def __init__(self):
        rules = f"MAP {APP_HOST} 127.0.0.1"
        self.p = subprocess.Popen(["node", os.path.join(ROOT, "tests", "e2e", "workspace_browser.js"), rules],
                                  env={k: v for k, v in os.environ.items() if "proxy" not in k.lower()},
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=open(os.path.join(D, "node.err"), "w"), text=True, cwd=D)
        procs.append(self.p)
        self.n = 0

    def __call__(self, cmd, page="bob", **kw):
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

    def ok(self, cmd, page="bob", **kw):
        r = self(cmd, page, **kw)
        return r.get("ok") and (r.get("value") if r.get("value") is not None else True)

    def text(self, page="bob"):
        return self.ok("eval", page, js="document.body.innerText.slice(0,1500)")

    def close(self):
        try:
            self.p.stdin.close()
            self.p.wait(timeout=20)
        except Exception:
            self.p.kill()


def shot(b, name, page="bob"):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        b("shot", page, path=os.path.join(SHOTS, name + ".png"))


# ---------- the run ----------

os.makedirs(FAKE_BIN)
for h in HOMES.values():
    os.makedirs(h)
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
    # `claude mcp ...` (setup registering Huddle's server) succeeds; everything else is the stand-in.
    f.write(f'#!/bin/sh\n[ "$1" = mcp ] && exit 0\nexec "{BIN}" fake-claude-stream "$@"\n')
os.chmod(os.path.join(FAKE_BIN, "claude"), 0o755)
key = os.path.join(D, "proxy.key")
crt = os.path.join(D, "proxy.crt")
subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", crt, "-days", "2",
                "-subj", "/CN=apps.test", "-addext", f"subjectAltName=DNS:{APP_HOST},DNS:*.apps.test"],
               check=True, capture_output=True)
tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
tls.load_cert_chain(crt, key)

B = None
relay = None
try:
    # ---------- the workspace's first start: nothing but `huddle up` ----------
    os.makedirs(TMPS["bob"])
    rc, out = run_rc("bob", "up", "--port", str(WPORT), "--origin", ORIGIN, "--machine", "ws")
    check("bob's workspace starts Huddle with `huddle up`, which exits 0", rc == 0 and out.startswith("Huddle is up"),
          f"{rc} {out}")
    check("a fresh start says there is no identity, and how to join again",
          "no Huddle identity here" in out and "huddle join <link> --as <your name>" in out, out)
    check("and makes none", not os.path.exists(os.path.join(state_dir("bob"), "machine.key")),
          os.listdir(state_dir("bob")))
    st = os.stat(state_dir("bob"))
    check("its state folder is the user's only and ignores itself in git",
          stat.S_IMODE(st.st_mode) == 0o700 and text_of(os.path.join(state_dir("bob"), ".gitignore")) == "*\n",
          oct(st.st_mode))
    check("the daemon runs in the background, with no service manager", until(lambda: daemon_pids(HOMES["bob"]), 10))
    settings = os.path.join(HOMES["bob"], ".claude", "settings.json")
    check("Claude Code's hooks are added", "huddle" in text_of(settings), text_of(settings)[:300])
    out = cli("bob", "team")
    check("`team` says there is no identity here yet", "No Huddle identity here yet" in out, out)
    check("and still makes none", not os.path.exists(os.path.join(state_dir("bob"), "machine.key")))
    os.makedirs(os.path.join(D, "checkout", ".git"))
    rc, out = run_rc("bob", "up", "--state", os.path.join(D, "checkout", "state"))
    check("state inside a Git checkout is refused, and `up` still exits 0",
          rc == 0 and "inside the Git checkout" in out and not os.path.exists(os.path.join(D, "checkout", "state")),
          f"{rc} {out}")

    # ---------- alice, on her laptop, starts a team on its own relay ----------
    akey = cli("alice", "endpoint")
    relay = subprocess.Popen([BIN, "relay", "serve", "--listen", f"127.0.0.1:{RPORT}", "--team", akey],
                             env=env("alice"), stdout=open(os.path.join(D, "relay.log"), "w"),
                             stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL)
    procs.append(relay)
    until(lambda: socket.socket().connect_ex(("127.0.0.1", RPORT)) == 0, 10)
    out = cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--relay", f"http://127.0.0.1:{RPORT}")
    check("alice starts team acme on the team's own relay", "Created team acme" in out, out)
    link = re.search(r"(hd1-\S+)", cli("alice", "link")).group(1)

    out = cli("bob", "join", link, "--no-setup")
    check("in the workspace, a join without --as is refused ($USER is the same for everyone)",
          "with --as <name>" in out and not os.path.exists(os.path.join(state_dir("bob"), "machine.key")), out)
    out = cli("bob", "join", link, "--as", "bob", "--no-setup")
    check("bob joins from the workspace's terminal", "bob" in out and "ws" in out, out)
    check("the join made his identity", os.path.exists(os.path.join(state_dir("bob"), "machine.key")))
    check("alice and bob are connected", until(lambda: online("alice", "bob") and online("bob", "alice"), 90),
          cli("alice", "team"))
    bob_id = team("bob").get("endpoint")

    # ---------- the workspace stops and is rebuilt: only the home folder is kept ----------
    for pid in daemon_pids(HOMES["bob"]):
        os.kill(pid, signal.SIGKILL)
    shutil.rmtree(TMPS["bob"])
    os.makedirs(TMPS["bob"])
    # An agent module that rewrites the agent's settings at each start leaves Huddle's entries out.
    with open(settings, "w") as f:
        f.write("{}\n")
    check("bob's workspace is gone: alice sees him offline", until(lambda: not online("alice", "bob"), 90),
          cli("alice", "team"))
    rc, out = run_rc("bob", "up")
    check("the next start's `huddle up` finds the same team", rc == 0 and "Huddle is up: bob on ws in team acme" in out,
          f"{rc} {out}")
    check("with the same identity", team("bob").get("endpoint") == bob_id, team("bob"))
    check("and the hooks are back", "huddle" in text_of(settings), text_of(settings)[:300])
    check("alice sees bob again", until(lambda: online("alice", "bob"), 90), cli("alice", "team"))

    # ---------- alice's session goes live on her laptop ----------
    os.makedirs(REPO)
    git("init", "-q")
    git("remote", "add", "origin", "git@github.com:acme/web.git")
    open(os.path.join(REPO, "app.rs"), "w").write("fn main() {}\n")
    git("add", "-A")
    git("commit", "-qm", "first")
    out = cli("alice", "project", "create", "web", cwd=REPO) + cli("alice", "project", "add", "web", "bob")
    check("alice creates project web and adds bob", "alice, bob" in out, out)
    proj = os.path.join(HOMES["alice"], ".claude", "projects", "-work-web")
    os.makedirs(proj)
    with open(os.path.join(proj, CLAUDE_ID + ".jsonl"), "w") as f:
        f.write(json.dumps({"type": "user", "sessionId": CLAUDE_ID, "cwd": REPO, "permissionMode": "default",
                            "message": {"role": "user", "content": "earlier turn"}}) + "\n")
    lf = open(os.path.join(D, "open.out"), "w")
    op = subprocess.Popen([BIN, "fake-claude-session", "--session-id", CLAUDE_ID, "--cwd", REPO, "--log", FAKE_LOG,
                           "--step-ms", "300"], env=env("alice"), stdin=subprocess.PIPE, stdout=lf,
                          stderr=subprocess.STDOUT, cwd=REPO)
    procs.append(op)
    check("alice's interactive stand-in starts", until(lambda: "started" in text_of(FAKE_LOG), 30), text_of(FAKE_LOG))

    def own_session():
        for line in cli("alice", "watch", "--once", "--json").splitlines():
            try:
                r = json.loads(line)
            except ValueError:
                continue
            if r.get("type") == "event" and r.get("agent") == "claude-code":
                return r["session"]
        return None
    S = until(own_session, 30) or "?"
    check("alice's watch gives the session's id", S != "?")
    out = one_shot("alice", ["verify", "bob"])
    check("alice verifies bob in the window on her laptop", "Verified bob's 1 machine" in out, out)
    out = one_shot("alice", ["grant", "bob", "watch-full", "--session", S, "--for", "1h"])
    check("alice gives bob watch-full over the session", re.search(r"\(grant [0-9A-Z]{26}\)", out), out)
    # Claude Code in her terminal ends, so the session can go live.
    op.stdin.write(b"quit\n")
    op.stdin.flush()
    check("the interactive stand-in ends", until(lambda: "ended" in text_of(FAKE_LOG), 20), text_of(FAKE_LOG))
    op.wait(timeout=10)
    aport, atok = alice_page()
    check("alice's page opens from its launch file on her laptop", atok, aport)
    hold_stream(aport, atok)
    st, v = alice_api(aport, atok, "/api/start", {"session": S})
    code = (v or {}).get("confirm", {}).get("code") if isinstance(v, dict) else None
    check("going live asks for her window's code", st == 200 and code, f"{st} {v}")
    write_answer("confirm\n" + (code or ""))

    def live():
        st, b = local_req(aport, "GET", "/api/view", {"X-Huddle-Token": atok, "Sec-Fetch-Site": "same-origin"})
        try:
            return any(x.get("id") == S or x.get("session") == S for x in json.loads(b).get("live", []))
        except (ValueError, AttributeError):
            return False
    check("her session is live", until(live, 30), local_req(aport, "GET", "/api/view", {"X-Huddle-Token": atok})[1][:300])

    # ---------- bob opens his page on another computer, through the workspace's proxy ----------
    forwarder(PPORT, WPORT, tls)
    forwarder(FPORT, WPORT)
    out = cli("bob", "page")
    code = link_of(out, ORIGIN)
    check("`huddle page` in the workspace prints the proxy's link and the forwarded one, with the code",
          code and f"http://localhost:{WPORT}/#c={code}" in out and f"paste {code}" in out and "5 minutes" in out, out)
    r = https("GET", "/", HOSTED)
    check("through the proxy, / is the launch page, with no secret in it",
          status(r) == 200 and b"#c=" in body_of(r) and b"token" not in body_of(r) and code.encode() not in r, r[:300])
    heads = r.partition(b"\r\n\r\n")[0].decode().lower()
    check("which lets its form send its origin (referrer policy same-origin) and posts only to itself",
          "referrer-policy: same-origin" in heads and "form-action 'self'" in heads, heads)
    r = claim_via_proxy(code, **{"Sec-Fetch-Site": "cross-site"})
    check("a claim another site makes is refused", status(r) == 403, r[:200])
    r = claim_via_proxy(code, Origin="null")
    check("so is one from a file, through the proxy", status(r) == 403, r[:200])
    r = https("POST", "/claim", {"Host": f"7317--main--ws--bob.apps.test:{PPORT}", "Origin": ORIGIN, **SAME,
                                 "Content-Type": "application/x-www-form-urlencoded"}, f"code={code}".encode())
    check("and one at another app's host name of the workspace", status(r) == 403, r[:200])
    r = https("GET", "/", {"Host": f"other.apps.test:{PPORT}"})
    check("a person at an address Huddle does not answer to is told the one setting to change",
          status(r) == 403 and b"huddle up --origin https://other.apps.test" in r, r[:400])
    r = claim_via_proxy(code)
    tok = page_token(r)
    check("the page's own claim through the proxy opens the page", status(r) == 200 and tok, r[:300])
    r = https("GET", "/api/view", {**HOSTED, "X-Huddle-Token": tok or "", **SAME})
    check("its API answers through the proxy", status(r) == 200 and b'"view"' in body_of(r), r[:300])
    r = https("GET", "/api/view", {**HOSTED, "X-Huddle-Token": tok or ""})
    check("but not to a request that does not say it came from the page", status(r) == 403, r[:200])
    r = https("GET", "/events", {**HOSTED, "X-Huddle-Token": tok or "", **SAME})
    heads = r.partition(b"\r\n\r\n")[0].decode().lower()
    check("the event stream comes through, marked not to be buffered by a proxy",
          status(r) == 200 and "x-accel-buffering: no" in heads and b'"hello"' in body_of(r), r[:300])
    r = claim_via_proxy(code)
    check("the code works once", status(r) == 403, r[:200])

    # The browser on bob's other computer: join alice's session from the workspace's page.
    B = Browser()
    out = cli("bob", "join-session", f"alice/{S}", "--web")
    code = link_of(out, ORIGIN)
    check("`join-session --web` in the workspace prints a link too", code, out)
    r = B("goto", url=f"{ORIGIN}/#c={code}", until=r"/claim$")
    url = r.get("value")
    check("the browser opens it through the proxy; the address it ends on holds no code",
          url and url == f"{ORIGIN}/claim" and code not in url, r)
    check("bob's page joins alice's live session", B.ok("wait", js="[...document.querySelectorAll('.sess.live')].length>0",
                                                         ms=45000), B.text())
    B.ok("click", sel=f"#proj [data-s=\"{S}\"] .nm9")
    check("bob sees the session and a box for suggestions",
          B.ok("wait", js="!!document.querySelector('#msg')", ms=20000), B.text())
    mark = "hdlws" + uuid.uuid4().hex[:8]
    st, v = alice_api(aport, atok, "/api/act", {"session": S, "action": {"act": "prompt", "text": f"from the laptop {mark}"}})
    check("alice sends a prompt from her laptop's page", st == 200 and not (isinstance(v, dict) and v.get("error")),
          f"{st} {v}")
    check("bob's page in the workspace shows it, through the proxy",
          B.ok("wait", js=f"document.body.innerText.includes({json.dumps(mark)})", ms=30000), B.text())
    shot(B, "workspace-guest-through-proxy")
    log = B.ok("log")
    hosts = {re.match(r"^\w+://([^/]+)", r["url"]).group(1) for r in log["requests"] if "://" in r["url"]}
    check("the page loaded nothing from any other host", hosts == {f"{APP_HOST}:{PPORT}"}, hosts)
    check("and nothing it asked for was refused", not [l for l in log["log"] if l.startswith("status 4")], log["log"])

    # A sign-in page in between loses the fragment: the code is pasted into the launch page's box.
    code = link_of(cli("bob", "page"), ORIGIN)
    B.ok("goto", page="paste", url=f"{ORIGIN}/")
    B.ok("type", page="paste", sel="#c", text=code)
    B.ok("click", page="paste", sel="button")
    check("a code pasted into the launch page's box opens the page",
          B.ok("wait", page="paste", js="location.pathname==='/claim'&&!!document.querySelector('#proj')", ms=20000),
          B.text("paste"))
    shot(B, "workspace-pasted-code", page="paste")
    # Through a port forwarded to another local port (SSH -L, an editor), with no setting at all.
    out = cli("bob", "page")
    code = link_of(out, f"http://localhost:{WPORT}")
    url = B.ok("goto", page="fwd", url=f"http://localhost:{FPORT}/#c={code}", until=r"/claim$")
    check("through a forwarded port on another local port the page opens too",
          url == f"http://localhost:{FPORT}/claim" and
          B.ok("wait", page="fwd", js="!!document.querySelector('#proj')", ms=20000), f"{url} {B.text('fwd')}")

    # ---------- what cannot be confirmed in the workspace ----------
    out = one_shot("bob", ["verify", "alice"])
    check("a raise in the workspace is refused: there is no screen, and it says what to do today",
          "there is no screen here to ask you on" in out and f"DISPLAY={DEAD} does not answer" in out
          and "Do it on your Huddle page here instead" in out, out)
    out = cli("bob", "doctor")
    sec = out[out.find("Remote workspace"):]
    check("doctor's workspace part names the state folder, the missing screen and the page's addresses",
          "state:" in sec and f"DISPLAY={DEAD} does not answer" in sec and ORIGIN.split("//")[1] in sec
          and f"port {WPORT}, always" in sec, sec)

    # ---------- carol: only a folder outside the home is kept ----------
    os.makedirs(TMPS["carol"])
    rc, out = run_rc("carol", "up", "--state", KEPT_CAROL, "--port", str(CPORT), "--name", "carol",
                     "--machine", "cws")
    check("carol's workspace keeps its state elsewhere: ~/.huddle links there", rc == 0 and
          os.path.realpath(state_dir("carol")) == os.path.realpath(KEPT_CAROL), f"{rc} {out}")
    out = cli("carol", "join", link, "--no-setup")
    check("the name `up` was given is used to join", "carol" in out and "cws" in out, out)
    check("carol is connected", until(lambda: online("alice", "carol"), 90), cli("alice", "team"))
    carol_id = team("carol").get("endpoint")
    for pid in daemon_pids(HOMES["carol"]):
        os.kill(pid, signal.SIGKILL)
    shutil.rmtree(HOMES["carol"])
    shutil.rmtree(TMPS["carol"])
    os.makedirs(HOMES["carol"])
    os.makedirs(TMPS["carol"])
    rc, out = run_rc("carol", "up", "--state", KEPT_CAROL)
    check("with the whole home gone, the next start finds the same team in the kept folder",
          rc == 0 and "Huddle is up: carol on cws in team acme" in out, f"{rc} {out}")
    check("with the same identity", team("carol").get("endpoint") == carol_id, team("carol"))
    rc, out = run_rc("carol", "up")
    check("a later `up` without --state keeps to the folder it linked", rc == 0 and "team acme" in out
          and os.path.realpath(state_dir("carol")) == os.path.realpath(KEPT_CAROL), out)
finally:
    if B:
        B.close()
    for who in HOMES:
        try:
            cli(who, "stop")
        except Exception:
            pass
    time.sleep(1)
    for who in HOMES:
        for pid in daemon_pids(HOMES[who]):
            try:
                os.kill(pid, signal.SIGKILL)
            except OSError:
                pass
    for p in procs:
        if p.poll() is None:
            p.kill()
            try:
                p.wait(timeout=10)
            except Exception:
                pass
    for s in servers:
        s.close()

passed = sum(results)
print(f"\n{passed}/{len(results)} checks passed")
if passed == len(results):
    shutil.rmtree(D, ignore_errors=True)
sys.exit(0 if passed == len(results) else 1)
