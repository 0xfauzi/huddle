"""What was left to settle when the phase 9 branches came together, in the page against real daemons (page_story's
Part: a HOME and a HUDDLE_HOME of their own per person, Chromium through page_story_browser.js).

    cargo build && python3 tests/e2e/page_loose.py [part ...]

- service: Huddle kept running by a real systemd user manager (systemd 255 started as `systemd --user` in a mount
  namespace of its own, which needs root; the part says so and is skipped where it cannot start one). alice turns the
  login service on through Huddle's window, Huddle runs as that service, her page restarts it (a setting that needs a
  restart) and comes back on the daemon systemd starts again. She turns the service off from the page: Huddle runs
  on. Then a restart from the page again: the daemon that takes over must not be stopped by systemd with the old
  service (systemd empties a service's control group when its main process exits: the next daemon used to be in it,
  and nothing ran afterwards). The page comes back. She turns the service on again: systemd's daemon waits for the
  running one (no restarts meanwhile) and takes over at the next restart. Off once more, `huddle stop` stops Huddle for
  good.
- asleep: bob's computer sleeps for minutes (HUDDLE_ASLEEP_SECS, 150: his daemon stopped with SIGSTOP, as a closed lid
  or a suspended workspace leaves it) and wakes. Within a minute alice's computer and her open team screen say he is
  away; what she writes to his session meanwhile is queued; his own open page says Huddle stopped answering. Once he
  wakes both computers connect again within seconds, the queued message reaches his session, both pages come back by
  themselves, and messages go both ways as before.
- relay (root, Linux network namespaces): a team of three on its own relay server, from nothing. alice starts acme on
  her page with Self-hosted relay: nothing answers yet, so the page gives the line that starts it with the team's key
  (and --listen, the server's relay port being 8080);
  that line, run on the server (a namespace of its own), and Test again says it is a Huddle relay. bob joins on his
  page. carol works in a remote workspace: a namespace whose only way out is TCP to the relay (UDP dropped, so no
  direct connection), Huddle started by `huddle up --origin`, the page opened through a TLS proxy at the workspace
  product's own address. Her start screen and Compare words say what needs a screen and what to do instead. She joins
  on her page, and reaches alice and bob only through the relay: the relay's own byte counters move when alice adds
  her to a project, and her firewall dropped UDP. The relay stops: her Team page says it cannot reach the relay, not
  that the others are away, and alice's says carol is not reached because of the relay; the same line starts it again
  and everyone is back on it. alice switches the team to her own computer on her page (Huddle's window): carol cannot
  reach it, so the move is refused and says so; once she can, the team moves, and back to the server (Test it, Use
  it); carol follows both times.
  Every daemon and the relay run under strace: nothing but the team's addresses, this machine's and the local
  network's multicast is contacted, and no name is looked up.
"""
import json, os, re, shutil, signal, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
from page_story import BIN, Step, until, text_of


class _Scaled:
    """The browser, opening pages at HUDDLE_STORY_SCALE device pixels a pixel (2 for pictures for the owner)."""

    def __init__(self, b, scale):
        self.b, self.scale = b, scale

    def __call__(self, cmd, *a, **kw):
        return self.b(cmd, *a, **(dict(kw, scale=self.scale) if cmd == "open" else kw))

    def __getattr__(self, k):
        return getattr(self.b, k)


def Part(name, people):
    P = S.Part(name, people)
    if os.environ.get("HUDDLE_STORY_SCALE"):
        P.B = _Scaled(P.B, float(os.environ["HUDDLE_STORY_SCALE"]))
    return P


def page_call(P, who, js):
    """Calls the page's own API (HUD.api), as its buttons do, and returns the answer."""
    return P.B("eval", who, js=f"(async()=>{{try{{return await HUD.api.{js}}}catch(e){{return {{error:String(e)}}}}}})()").get("value")


def cgroup(pid):
    return next((l.split(":", 2)[2] for l in text_of(f"/proc/{pid}/cgroup").splitlines() if l.startswith(("0::", "1:name=systemd:", "9:name=systemd:"))
                 and l.split(":", 2)[2] not in ("", "/")), "")


def came_back(P, who="alice"):
    """The open page reaches the new daemon by itself (the one-use code it was handed) and shows the team."""
    ok = until(lambda: page_call(P, who, "alive()") is True and "Huddle is starting again" not in P.text(who)
               and "acme" in P.text(who), 30)
    P.check("and the page came back by itself", ok, P.text(who)[:600])


class Systemd:
    """A systemd user manager of alice's own: her HOME, a runtime folder in the part's folder."""

    def __init__(self, P, who):
        self.P, self.run = P, os.path.join(P.D, "xdg-run")
        os.makedirs(self.run, mode=0o700)
        self.script = os.path.join(P.D, "systemd-start")
        with open(self.script, "w") as f:
            # systemd runs as a user manager only where it sees the system was booted with it: a private /run/systemd.
            f.write("#!/bin/sh\nmount -t tmpfs tmpfs /run/systemd && mkdir -p /run/systemd/system || exit 3\n"
                    "exec /lib/systemd/systemd --user\n")
        os.chmod(self.script, 0o755)
        self.env = dict(P.env(who), XDG_RUNTIME_DIR=self.run)
        self.p = subprocess.Popen(["unshare", "-m", "--propagation", "private", self.script], env=self.env,
                                  stdin=subprocess.DEVNULL, stdout=open(os.path.join(P.D, "systemd.log"), "w"),
                                  stderr=subprocess.STDOUT, start_new_session=True)
        # (inside some containers it answers and can start nothing: GitHub's runners are such a place)
        self.ok = bool(until(lambda: self.p.poll() is None and self.ctl("show-environment").returncode == 0, 15)) and \
            subprocess.run(["systemd-run", "--user", "--wait", "--quiet", "true"], env=self.env, capture_output=True, timeout=60).returncode == 0 and \
            self.keeps_running()

    def keeps_running(self):
        """A service that stays up is there a moment later."""
        subprocess.run(["systemd-run", "--user", "--quiet", "--unit", "huddle-try", "sleep", "8"], env=self.env, capture_output=True, timeout=60)
        time.sleep(3)
        there = re.search(r"huddle-try\.service\s+loaded\s+active\s+running", self.units())
        self.ctl("stop", "huddle-try.service")
        return bool(there)

    def ctl(self, *args):
        return subprocess.run(["systemctl", "--user", *args], env=self.env, capture_output=True, text=True, timeout=30)

    def units(self):
        return self.ctl("list-units", "huddle*", "run-*.scope", "--all", "--no-legend", "--plain").stdout

    def stop(self):
        if self.p.poll() is None:
            os.killpg(self.p.pid, signal.SIGTERM)
            try:
                self.p.wait(20)
            except subprocess.TimeoutExpired:
                os.killpg(self.p.pid, signal.SIGKILL)


def part_service():
    P = Part("service", {"alice": "mbp"})
    base_env = P.env
    sd = None

    def env(who):
        e = base_env(who)
        e.pop("HUDDLE_NO_SERVICE", None)
        e["XDG_RUNTIME_DIR"] = os.path.join(P.D, "xdg-run")
        return e
    P.env = env
    try:
        if os.geteuid() != 0 or not shutil.which("unshare") or not os.path.exists("/lib/systemd/systemd"):
            print("SKIP: service: a systemd user manager of its own needs root, unshare and systemd here", flush=True)
            return P
        sd = Systemd(P, "alice")
        if not sd.ok:
            print("SKIP: service: systemd --user did not start here: " + text_of(os.path.join(P.D, "systemd.log"))[-400:],
                  flush=True)
            return P
        # What the service's daemon needs of this test: the window's stand-in and the page's files.
        keep = {k: v for k, v in P.env("alice").items() if k.startswith(("HUDDLE_", "CLAUDE_CONFIG", "CODEX_HOME"))
                and k not in ("HUDDLE_HOME",)}
        # (a machine-wide /etc/environment, as GitHub's, may name another user's runtime folder: the service gets ours)
        sd.ctl("set-environment", f"XDG_RUNTIME_DIR={sd.run}", *[f"{k}={v}" for k, v in keep.items()])
        P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json")
        P.open_huddle("alice")
        P.see("alice", "acme")
        first = P.pid("alice")
        P.check("Huddle runs, not as a service yet", first and "huddle" not in cgroup(first), cgroup(first))

        # ---- the service on, through Huddle's window ----
        r = page_call(P, "alice", "connectAgents([],true)")
        code = (r or {}).get("confirm", {}).get("code")
        if not code:
            raise Step(f"no window for keeping Huddle running: {r}")
        text = P.answer_window("alice", code)
        P.check("the window says what keeping Huddle running does", "starts when you log in" in text, text)
        unit = until(lambda: re.search(r"(huddle\.daemon[\w.]*\.service)\s+loaded\s+active\s+running", sd.units()), 20)
        P.check("systemd runs Huddle's service", unit, (sd.units(), sd.p.poll(), sd.ctl("status").stderr[-300:],
                                                       text_of(os.path.join(P.D, "systemd.log"))[-600:]))
        unit = unit.group(1) if unit else "huddle.daemon.service"
        # The daemon of before carries on; a restart hands over to the service's.
        page_call(P, "alice", "setting('debug_log',true)")
        svc = until(lambda: P.pid("alice") != first and unit in cgroup(P.pid("alice")) and P.pid("alice"), 30)
        P.check("after a restart from the page, the service's daemon runs Huddle", svc,
                (P.pid("alice"), cgroup(P.pid("alice"))))
        came_back(P)

        # ---- the service off, from the page ----
        r = page_call(P, "alice", "serviceOff()")
        P.check("turning the service off from the page is done at once", r and not r.get("error")
                and not r.get("confirm"), r)
        P.check("the service is no longer installed", not os.path.exists(os.path.join(
            P.home("alice"), ".config", "systemd", "user", unit)), sd.units())
        time.sleep(1)
        P.check("and Huddle runs on, the same daemon", P.pid("alice") == svc, (svc, P.pid("alice")))

        # ---- a restart from the page: the next daemon must outlive the old service ----
        page_call(P, "alice", "setting('debug_log',false)")
        nxt = until(lambda: P.pid("alice") not in (0, svc) and P.pid("alice"), 20)
        time.sleep(5)  # longer than systemd's RestartSec: whatever systemd does to the old service is done
        alive = nxt and os.path.exists(f"/proc/{nxt}") and P.pid("alice") == nxt
        P.check("after the next restart Huddle still runs", alive,
                (nxt, P.pid("alice"), sd.units(), text_of(os.path.join(P.hh("alice"), "daemon.log"))[-800:]))
        P.check("in a scope of its own, not in the service that was turned off",
                nxt and unit not in cgroup(nxt) and ".scope" in cgroup(nxt),
                (cgroup(nxt), sd.units(), [x for x in text_of(f"/proc/{nxt}/environ").split("\0") if x.startswith(("XDG_", "DBUS_", "HOME=", "PATH="))]))
        came_back(P)
        P.shot("alice", "after-service-off")
        P.says_true("alice", "after the service went")

        # ---- changed her mind: the service on again, while the scope's daemon runs ----
        r = page_call(P, "alice", "connectAgents([],true)")
        code = (r or {}).get("confirm", {}).get("code")
        if not code:
            raise Step(f"no window for keeping Huddle running, the second time: {r}")
        P.answer_window("alice", code)
        P.check("on again: systemd runs the service, which waits for the daemon that runs Huddle now",
                until(lambda: re.search(rf"{re.escape(unit)}\s+loaded\s+active\s+running", sd.units()), 20)
                and P.pid("alice") == nxt, (sd.units(), P.pid("alice"), nxt))
        time.sleep(3)
        restarts = sd.ctl("show", unit, "-p", "NRestarts", "--value").stdout.strip()
        P.check("and it does not start over and over meanwhile", restarts in ("", "0"), restarts)
        page_call(P, "alice", "setting('debug_log',true)")
        again = until(lambda: P.pid("alice") not in (0, nxt) and unit in cgroup(P.pid("alice")) and P.pid("alice"), 30)
        P.check("after a restart, the service's daemon runs Huddle again", again, (P.pid("alice"), cgroup(P.pid("alice"))))
        came_back(P)
        page_call(P, "alice", "serviceOff()")

        # ---- stopped for good ----
        P.cli("alice", "stop", timeout=60)
        time.sleep(5)
        P.check("`huddle stop` stops it, and nothing starts it again", not P.pid("alice") or not os.path.exists(
            f"/proc/{P.pid('alice')}"), (P.pid("alice"), sd.units()))
    except Step as e:
        P.check("the part goes on in the page", False, e)
        P.shot("alice", "failed")
    finally:
        try:
            P.finish()
        finally:
            if sd:
                sd.stop()
    return P


def online(P, who, other):
    """Whether `who`'s computer has `other`'s connected, as `huddle team` says."""
    row = next((l for l in P.cli(who, "team").splitlines() if re.match(rf"\s+{other}\s", l)), "")
    return bool(re.search(r"\b(direct|relay)\b", row)), row.strip()


def part_asleep():
    """bob's computer sleeps for minutes (his daemon stopped with SIGSTOP, as a laptop lid or a suspended workspace
    leaves it), then wakes: what alice and bob see meanwhile, and whether everything comes back by itself."""
    P = Part("asleep", {"alice": "mbp", "bob": "xps"})
    P.delivers("alice", "bob")
    secs = int(os.environ.get("HUDDLE_ASLEEP_SECS", "150"))
    try:
        S.team_cli(P)
        code = {w: S.checkout(P, w) for w in ("alice", "bob")}
        subprocess.run([BIN, "project", "create", "api"], env=P.env("alice"), cwd=code["alice"], capture_output=True)
        P.in_terminal("alice", "project", "add", "api", "bob")
        until(lambda: "api" in P.cli("bob", "project"), 20)
        # Each has a session `t` listening the whole time, as an agent's session would be.
        listen = {w: subprocess.Popen([BIN, "listen", "--as", "t", "--wait", str(secs + 120)], env=P.env(w),
                                      stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                      cwd=code[w])
                  for w in ("alice", "bob")}
        for w in ("alice", "bob"):
            P.open_huddle(w)
        P.click("alice", "Team")
        P.see("alice", "bob")
        bob = P.pid("bob")
        os.kill(bob, signal.SIGSTOP)
        t0 = time.time()
        gone = until(lambda: not online(P, "alice", "bob")[0], secs - 30, 1)
        t_off = time.time() - t0
        print(f"      alice's computer took {t_off:.0f} s to see bob gone: {online(P, 'alice', 'bob')[1]}", flush=True)
        P.check("while bob's computer sleeps, alice's sees him gone within a minute", gone and t_off < 60,
                (t_off, online(P, "alice", "bob")))
        out = P.cli("alice", "send", "bob/t", "--from", "alice/t", "written while bob slept")
        print(f"      alice writes to bob's session: {out}", flush=True)
        # The team screen: "bob away since HH:MM" at his strand, and "2 people, 1 here" by the team's name.
        away = lambda t: re.search(r"bob\s+away since \d\d:\d\d", t) and "1 here" in t
        until(lambda: away(P.text("alice")), 20)
        P.shot("alice", "bob-asleep")
        ta = P.text("alice")
        P.check("alice's page says bob is away, and since when", away(ta), ta[:800])
        said = until(lambda: "stopped answering" in P.text("bob"), 45)  # (the page says so after 35 s of silence)
        P.check("bob's own page says Huddle does not answer", said, P.text("bob")[:600])
        P.shot("bob", "own-page-asleep")
        print("      bob's page while his Huddle sleeps:\n        " + P.text("bob")[:400].replace("\n", " | "),
              flush=True)
        time.sleep(max(0, secs - (time.time() - t0)))
        os.kill(bob, signal.SIGCONT)
        t1 = time.time()
        back = until(lambda: online(P, "alice", "bob")[0] and online(P, "bob", "alice")[0], 60, 1)
        print(f"      awake: both computers connected again after {time.time() - t1:.0f} s", flush=True)
        P.check("once bob's computer wakes, both are connected again within half a minute", back
                and time.time() - t1 < 30, (online(P, "alice", "bob"), online(P, "bob", "alice")))
        try:
            got = listen["bob"].communicate(timeout=20)[0]
        except subprocess.TimeoutExpired:
            listen["bob"].kill()
            got = listen["bob"].communicate()[0]
        P.check("what alice wrote while he slept reaches bob's session", "written while bob slept" in got, (out, got))
        P.check("bob's page comes back by itself", until(lambda: page_call(P, "bob", "alive()") is True
                and "stopped answering" not in P.text("bob") and "Huddle is back" not in P.text("bob"), 20),
                P.text("bob")[:600])
        here = lambda t: "both online" in t and not re.search(r"bob\s+away", t)
        until(lambda: here(P.text("alice")), 30)
        P.check("alice's page says bob is here again", here(P.text("alice")), P.text("alice")[:800])
        P.shot("alice", "bob-awake")
        P.shot("bob", "own-page-awake")
        for w in ("alice", "bob"):
            P.says_true(w, "after the sleep")
        out = P.cli("bob", "send", "alice/t", "--from", "bob/t", "good morning")
        try:
            got = listen["alice"].communicate(timeout=20)[0]
        except subprocess.TimeoutExpired:
            listen["alice"].kill()
            got = listen["alice"].communicate()[0]
        P.check("and bob writes to alice as before", "good morning" in got, (out, got))
    except Step as e:
        P.check("the part goes on in the page", False, e)
    finally:
        try:
            os.kill(P.pid("bob"), signal.SIGCONT)
        except Exception:
            pass
        P.finish()
    return P

class CodexSocket:
    """A JSON-RPC client of the real Codex app-server daemon's control socket (WebSocket over a Unix socket): what a
    Codex terminal or editor is to it. Here it only starts a thread, as opening Codex in a folder does."""

    def __init__(self, path):
        import base64, socket
        self.s = socket.socket(socket.AF_UNIX)
        self.s.connect(os.path.realpath(path))
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall(f"GET / HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                       f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n".encode())
        buf = b""
        while b"\r\n\r\n" not in buf:
            buf += self.s.recv(4096)
        head, self.buf = buf.split(b"\r\n\r\n", 1)
        if b" 101 " not in head.split(b"\r\n")[0]:
            raise RuntimeError(head.decode(errors="replace"))

    def send(self, obj):
        import struct
        d, m = json.dumps(obj).encode(), os.urandom(4)
        n = bytes([0x80 | len(d)]) if len(d) < 126 else bytes([0x80 | 126]) + struct.pack(">H", len(d))
        self.s.sendall(bytes([0x81]) + n + m + bytes(b ^ m[i % 4] for i, b in enumerate(d)))

    def _n(self, n):
        while len(self.buf) < n:
            self.buf += self.s.recv(65536)
        r, self.buf = self.buf[:n], self.buf[n:]
        return r

    def recv(self):
        import struct
        b0, b1 = self._n(2)
        n = b1 & 0x7F
        n = struct.unpack(">H", self._n(2))[0] if n == 126 else struct.unpack(">Q", self._n(8))[0] if n == 127 else n
        d = self._n(n)
        return json.loads(d) if b0 & 0x0F == 1 else None

    def call(self, i, method, params):
        self.send({"jsonrpc": "2.0", "id": i, "method": method, "params": params})
        while True:
            r = self.recv()
            if r and r.get("id") == i:
                return r


def part_codex():
    """alice's real Codex (the installed CLI's app-server daemon, with a Codex home of her own and no account): what
    can be checked without signing in to it. Her Codex thread goes live through Huddle's window, Huddle resumes it on
    the real daemon and reads its policy; bob joins from his page and suggests a turn; alice sends it. Codex has no
    account here, so the turn cannot reach a model: what both people are told then is the check. Skipped where
    `codex` is not installed."""
    P = Part("codex", {"alice": "mbp", "bob": "xps"})
    codex = shutil.which("codex") or ("/opt/node22/bin/codex" if os.path.exists("/opt/node22/bin/codex") else None)
    if not codex:
        print("SKIP: codex: Codex is not installed here", flush=True)
        return P
    base_env = P.env

    def env(who):
        e = base_env(who)
        e["PATH"] = e["PATH"] + os.pathsep + os.path.dirname(codex)
        return e
    P.env = env
    chome = os.path.join(P.home("alice"), ".codex")
    dead = "http://127.0.0.1:9"
    cenv = dict(base_env("alice"), CODEX_HOME=chome, HTTPS_PROXY=dead, HTTP_PROXY=dead, ALL_PROXY=dead,
                https_proxy=dead, http_proxy=dead, all_proxy=dead, NO_PROXY="", no_proxy="")
    started = False
    try:
        S.team_cli(P)
        repo = S.checkout(P, "alice", "web")
        subprocess.run([BIN, "project", "create", "web"], env=P.env("alice"), cwd=repo, capture_output=True)
        P.in_terminal("alice", "project", "add", "web", "bob")
        os.makedirs(chome, exist_ok=True)
        # A model provider of its own, at an address where nothing answers, and every proxy there too: Codex reaches
        # no server at all from here (not its makers', not this computer's network), as on a computer offline.
        with open(os.path.join(chome, "config.toml"), "w") as f:
            f.write('model_provider = "nowhere"\n\n[model_providers.nowhere]\nname = "nowhere"\n'
                    'base_url = "http://127.0.0.1:9/v1"\nwire_api = "responses"\n'
                    'request_max_retries = 0\nstream_max_retries = 0\n')
        r = subprocess.run([codex, "app-server", "daemon", "start"], env=cenv,
                           capture_output=True, text=True, timeout=60, cwd=repo)
        started = True
        got = json.loads(r.stdout.strip().splitlines()[-1]) if r.stdout.strip() else {}
        P.check("the real Codex app-server daemon runs, with a home of alice's", got.get("status") == "started",
                r.stdout[-600:] + r.stderr[-600:])
        version = got.get("appServerVersion")
        print(f"      Codex app-server {version}", flush=True)
        sock = os.path.join(chome, "app-server-control", "app-server-control.sock")
        c = CodexSocket(sock)
        c.call(1, "initialize", {"clientInfo": {"name": "codex-tui", "version": version or "0"}})
        c.send({"jsonrpc": "2.0", "method": "initialized"})
        th = c.call(2, "thread/start", {"cwd": repo}).get("result", {}).get("thread", {})
        P.check("a Codex thread is open in alice's checkout", th.get("id"), th)
        tid = th.get("id", "?")
        # A first turn, as alice typed one: Codex writes the thread's record then (a thread with none cannot be
        # resumed). With no network Codex says it keeps trying; alice stops it, as with Esc in her terminal.
        c.call(3, "turn/start", {"threadId": tid, "input": [{"type": "text", "text": "say hello"}]})
        seen, end, turn = [], time.time() + 30, None
        while time.time() < end:
            m = c.recv()
            if not m:
                continue
            seen.append(m)
            if m.get("method") == "turn/started":
                turn = m["params"]["turn"]["id"]
            if m.get("method") == "error":
                break
        err = next((m["params"] for m in seen if m.get("method") == "error"), {})
        print(f"      Codex with no network: {json.dumps(err)[:300]}", flush=True)
        P.check("with no network Codex says it keeps trying (willRetry), and the turn goes on", err.get("willRetry"), seen[-3:])
        c.call(4, "turn/interrupt", {"threadId": tid, "turnId": turn})
        end = time.time() + 20
        while time.time() < end:
            m = c.recv()
            if m and m.get("method") == "turn/completed":
                print(f"      alice stops it: {m['params']['turn']['status']}", flush=True)
                break
        # Codex's hooks tell Huddle of the session, as they do once `huddle setup` connected Codex.
        for event in ("session-start", "user-prompt-submit"):
            subprocess.run([BIN, "hook", "codex", event], env=dict(P.env("alice"), CODEX_HOME=chome), cwd=repo,
                           input=json.dumps({"session_id": tid, "cwd": repo, "prompt": "an earlier turn"}),
                           capture_output=True, text=True, timeout=30)
        sess = until(lambda: next((json.loads(l)["session"] for l in P.cli("alice", "watch", "--once", "--json")
                                   .splitlines() if l.startswith("{") and '"codex"' in l), None), 20)
        P.check("alice's computer knows the Codex session", sess, P.cli("alice", "watch", "--once"))
        P.in_terminal("alice", "grant", "bob", "watch-full", "--session", sess or "?", "--for", "1h")
        out = os.path.join(P.D, "live-alice.out")
        live = subprocess.Popen([BIN, "live", sess or "?", "--json"], env=dict(P.env("alice"), CODEX_HOME=chome),
                                stdin=subprocess.PIPE, stdout=open(out, "w"), stderr=subprocess.STDOUT, cwd=repo)
        code = until(lambda: re.findall(r"(?:type this code into it|[Ee]nter this code(?: to (?:confirm|approve))?): (\w{4})", text_of(out)), 30)
        if code:
            P.answer_window("alice", code[0])
        def info():
            rows = []
            for l in text_of(out).splitlines():
                try:
                    rows.append(json.loads(l))
                except ValueError:
                    pass
            ev = [r["event"] for r in rows if isinstance(r, dict) and isinstance(r.get("event"), dict)]
            return next((e.get("info") for e in reversed(ev) if e.get("e") == "info"), {})

        def events():
            rows = []
            for l in text_of(out).splitlines():
                try:
                    r = json.loads(l)
                except ValueError:
                    continue
                if isinstance(r, dict) and isinstance(r.get("event"), dict):
                    rows.append(r["event"])
            return rows
        live_ok = until(lambda: (info() or {}).get("state") == "live", 40)
        P.check("alice's Codex session goes live through Huddle's window, on the real daemon", live_ok,
                text_of(out)[-1500:])
        print(f"      as Huddle reads it: {json.dumps(info())[:300]}", flush=True)
        P.check("Huddle reads the real thread's policy and sandbox", (info() or {}).get("agent") == "codex"
                and (info() or {}).get("mode"), info())
        # bob, on his page: the live session, and a suggestion
        P.open_huddle("bob")
        shot = lambda who, n: P.shot(who, n)
        P.click("bob", "Join", ms=30000)
        P.click("bob", "Open", ms=30000)
        P.see("bob", "Your suggestion", ms=30000)
        P.check("bob joins alice's live Codex session from his page", True)
        P.fill("bob", "Suggest something to alice", "Say what is in this folder")
        P.click("bob", "Suggest to alice")
        waiting = lambda: next((it.get("code") for e in events() if e.get("e") == "waiting" for it in e.get("items", [])
                                if "Say what is in this folder" in it.get("text", "")), None)
        code = until(waiting, 30)
        P.check("bob's suggestion waits in alice's view", code, events()[-4:])
        live.stdin.write(f":send {code}\n".encode())
        live.stdin.flush()
        note = until(lambda: [e for e in events() if e.get("e") == "notice" and e.get("kind") == "retrying"], 40)
        print("      after alice sends it, her view says: " + json.dumps(note)[:400], flush=True)
        P.check("alice sends it: real Codex takes the turn, cannot reach its model, and Huddle says so", note,
                events()[-6:])
        P.see("bob", "cannot reach its model", ms=20000)
        shot("bob", "codex-no-network")
        tb = P.text("bob")
        print("      bob's page then: " + tb[:900].replace("\n", " | "), flush=True)
        P.check("bob's page says Codex cannot reach its model, beside that it is working",
                "cannot reach its model" in tb and "is working" in tb, tb[:1200])
        P.says_true("bob", "Codex that cannot reach its model")
        live.stdin.write(b":stop\n")
        live.stdin.flush()
        stopped = until(lambda: [e for e in events() if e.get("e") == "turn_ended"], 30)
        P.check("alice stops the turn from her view, and Codex ends it", stopped, events()[-4:])
        P.see("bob", "Stopped", ms=20000)
        P.check("bob's page no longer says Codex keeps trying", until(lambda: "cannot reach its model"
                                                                       not in P.text("bob"), 15), P.text("bob")[:900])

        try:
            live.stdin.write(b":end\n")
            live.stdin.flush()
        except OSError:
            pass
    except Step as e:
        P.check("the part goes on", False, e)
        P.shot("bob", "failed")
        print("      bob's page: " + P.text("bob")[:1200].replace("\n", " | "), flush=True)
    finally:
        if started:
            subprocess.run([codex, "app-server", "daemon", "stop"], env=cenv,
                           capture_output=True, timeout=60)
        P.finish()
    return P


REAL_CLAUDE = os.environ.get("HUDDLE_REAL_CLAUDE") or shutil.which("claude") or (
    "/opt/node22/bin/claude" if os.path.exists("/opt/node22/bin/claude") else None)


def part_claude():
    """The real Claude Code (the installed one, its smallest model, a home of alice's own), started live from alice's
    page: bob drives a turn, its command waits for alice, who allows it on her page; then Claude asks alice a question
    and she answers it on her page. Real model turns: run only with HUDDLE_REAL_CLAUDE_OK=1 and where Claude Code can
    reach its model."""
    P = Part("claude", {"alice": "mbp", "bob": "xps"})
    if not REAL_CLAUDE or os.environ.get("HUDDLE_REAL_CLAUDE_OK") != "1":
        print("SKIP: claude: set HUDDLE_REAL_CLAUDE_OK=1 to run the real Claude Code", flush=True)
        return P
    # In place of the stand-in: the real one, with what lets it reach its model (the proxy the page story's
    # environment leaves out) and none of what would tie it to a session that runs it.
    keep = {k: os.environ[k] for k in ("HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy", "NO_PROXY", "no_proxy",
                                       "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE") if k in os.environ}
    keep.update({k: v for k, v in os.environ.items() if k.startswith("ANTHROPIC_")})
    # Nothing of the session that runs this test: not its plugins, connectors, messaging or account settings.
    drop = sorted(k for k in os.environ if k != "CLAUDE_CONFIG_DIR" and re.match(
        r"(CLAUDE|CCR_|SESSION_INGRESS|DOCUMENTS_MCP|AI_AGENT|GLOBAL_AGENT|JAVA_TOOL|PLAYWRIGHT|npm_config)", k))
    with open(os.path.join(P.fake, "claude"), "w") as f:
        f.write("#!/bin/sh\nexec env " + " ".join(f"-u {k}" for k in drop) + " "
                + " ".join(f"{k}='{v}'" for k, v in keep.items())
                + f" PATH='{os.path.dirname(os.path.realpath(REAL_CLAUDE))}:{os.path.dirname(REAL_CLAUDE)}:'\"$PATH\""
                + f" '{REAL_CLAUDE}' \"$@\" --model haiku\n")
    os.chmod(os.path.join(P.fake, "claude"), 0o755)
    try:
        S.team_cli(P)
        P.cli("alice", "setup", "--no-service")
        code = S.checkout(P, "alice")
        subprocess.run([BIN, "project", "create", "api"], env=P.env("alice"), cwd=code, capture_output=True)
        P.in_terminal("alice", "project", "add", "api", "bob")
        until(lambda: "api" in P.cli("bob", "project"), 20)
        for right in ("watch-full", "drive"):
            out = P.in_terminal("alice", "grant", "bob", right, "--project", "api", "--for", "1h")
            P.check(f"alice gives bob {right} over api", "grant" in out, out[-400:])
        P.open_huddle("alice")
        P.open_huddle("bob")
        # nothing ran in api yet: the day offers Start a session, which opens the New session row
        P.click("alice", "Start a session", ms=30000)
        P.click("alice", "a folder")
        P.fill("alice", "Another folder, as its full path", code)
        P.click("alice", "Check it")
        P.click("alice", "Start in ~/code/api")  # it starts (Huddle\'s window first)
        P.confirm("alice")
        P.see("alice", "You drive", ms=60000)
        P.check("the real Claude Code starts live from alice's page", True)
        P.click("alice", "Open")
        P.fill("alice", "What should Claude do?", "Reply with the single word ready, and nothing else.")
        P.click("alice", "Send to Claude")
        P.check("alice's first turn: the real Claude answers on her page",
                until(lambda: re.search(r"\bready\b", P.text("alice").split("and nothing else.", 1)[-1],
                                        re.I), 90), P.text("alice")[:1500])
        P.shot("alice", "first-turn")

        # bob joins and drives; his turn's command waits for alice, who allows it on her page
        P.click("bob", "Join", ms=30000)
        P.click("bob", "Open", ms=30000)
        P.see("bob", "Reply with the single word ready", ms=30000)
        P.check("bob joins and sees alice's turn from the start", True)
        until(lambda: "Let drive" in P.text("alice"), 30)
        time.sleep(1.5)  # a press as the page changes is not taken
        P.click("alice", "Let drive", ms=30000)
        # The code as the page says it for a screen reader too ("Type W R 5 2 into the window"): the status that
        # says it last is this window's.
        js = "[...document.querySelectorAll('[role=status]')].map(e=>e.innerText).join(' || ')"
        def new_code():
            found = re.findall(r"Type ((?:[A-Z0-9] ){3}[A-Z0-9]) into the window", P.B("eval", "alice", js=js).get("value") or "")
            return found[-1].replace(" ", "") if found else None
        w = P.answer_window("alice", until(new_code, 20))
        P.check("passing the wheel to bob goes through Huddle's window, which names him", "bob" in w, w)
        P.take_wheel("bob")
        time.sleep(1)
        P.fill("bob", "What should Claude do?",
               "Use the Bash tool to run exactly this command: touch made-by-bob.txt. Then reply done.")
        P.click("bob", "Send to Claude")
        P.see("alice", "It wants to run this on your computer", ms=90000)
        P.shot("alice", "approval")
        P.check("bob drives: the real Claude's command waits for alice, on her page",
                "touch made-by-bob.txt" in P.text("alice"), P.text("alice")[:1500])
        time.sleep(1)
        P.click("alice", "Allow once")
        P.check("alice allows it: the command ran in her checkout",
                until(lambda: os.path.exists(os.path.join(code, "made-by-bob.txt")), 90), os.listdir(code))
        # What was run: the command, and under it how it ended (the run cell as it is now)
        P.check("bob reads that his command ran and worked",
                until(lambda: re.search(r"touch made-by-bob\.txt\s+worked", P.text("bob")), 60) is not None,
                P.text("bob")[-800:])
        P.shot("bob", "drove")
        P.says_true("bob", "drove-real")
        P.click("alice", "Take back", ms=60000)
        P.see("bob", "Send to Claude", not_=True, ms=30000)

        # Claude asks alice a question; she answers on her page
        until(lambda: "Send to Claude" in P.text("alice"), 60)
        P.fill("alice", "What should Claude do?",
               "Use the AskUserQuestion tool to ask me one question, 'Which colour?', with the options Red and Blue."
               " If I answer Red, use the Bash tool to run: touch red.txt. If I answer Blue, run: touch blue.txt.")
        P.click("alice", "Send to Claude")
        P.see("alice", "Claude asked", ms=90000)
        P.shot("alice", "question")
        P.check("the real Claude's question shows on alice's page, with its options",
                "Red" in P.text("alice") and "Blue" in P.text("alice"), P.text("alice")[:1500])
        time.sleep(1)
        P.click("alice", "Blue", loose=True, within="Claude asked")
        # The small model may take more than one command to get there: alice allows each, as she would.
        for _ in range(4):
            until(lambda: "It wants to run this on your computer" in P.text("alice")
                  or os.path.exists(os.path.join(code, "blue.txt")), 90)
            if os.path.exists(os.path.join(code, "blue.txt")):
                break
            time.sleep(1)
            P.click("alice", "Allow once")
            time.sleep(2)
        P.check("alice answers Blue on her page, and Claude goes on with it",
                until(lambda: os.path.exists(os.path.join(code, "blue.txt")), 90), os.listdir(code))
        P.shot("alice", "answered")
        P.says_true("alice", "answered-real")
    except Step as e:
        P.check("the part goes on", False, e)
        for w in P.people:
            P.shot(w, f"failed-{w}")
            print(f"--- {w}'s page:\n{P.text(w)[:2500]}", flush=True)
    finally:
        P.finish()
    return P



def part_relay():
    """A team on its own relay server, one of them in a remote workspace that reaches nothing but the relay."""
    P = None
    if os.geteuid() != 0 or not shutil.which("ip") or not shutil.which("iptables"):
        P = Part("relay", {"alice": "mbp"})
        print("      relay: needs root, ip and iptables (network namespaces): skipped", flush=True)
        P.finish()
        return P
    import random, socket, ssl, threading
    pid, n = os.getpid(), random.randint(30, 220)
    NS, SRV = f"hrw{pid}", f"hrs{pid}"
    VH, VW, VHS, VSH, VWS, VSW = (f"hr{x}{pid}" for x in ("h", "w", "a", "b", "c", "d"))
    HOST, WS, HOST_S, SRVIP, SRV_W, WS_S = (f"10.{a}.{n}.{b}" for a, b in ((231, 1), (231, 2), (232, 1), (232, 2), (233, 1), (233, 2)))
    RPORT = 3340  # One of our machines: alice's, at the relay's own port
    SPORT = 8080  # the server's relay, at a port of its own: the line says --listen
    if subprocess.run(["ss", "-ltnH", "( sport = :3340 )"], capture_output=True, text=True).stdout.strip():
        P = Part("relay", {"alice": "mbp"})
        print("      relay: port 3340 is taken on this computer (One of our machines needs it): skipped", flush=True)
        P.finish()
        return P

    def free_port():
        k = socket.socket(); k.bind(("127.0.0.1", 0)); q = k.getsockname()[1]; k.close(); return q

    FPORT, PPORT, WPORT = free_port(), free_port(), free_port()
    APP = "devbox.workspaces.example.test"
    ORIGIN = f"https://{APP}:{PPORT}"
    # the browser (started with the Part) finds the workspace product's address here, and goes to it without a proxy
    os.environ["HUDDLE_STORY_RESOLVE"] = f"MAP {APP} 127.0.0.1"
    for k in [k for k in os.environ if "proxy" in k.lower()]:
        os.environ.pop(k)
    P = Part("relay", {"alice": "mbp", "bob": "xps", "carol": "devbox"})
    procs, socks = {}, []
    TR = os.path.join(P.D, "trace")
    os.makedirs(TR)
    traced = (lambda name: ["strace", "-f", "-qq", "-s", "300", "-o", os.path.join(TR, name), "-e",
                            "trace=connect,sendto,sendmsg,sendmmsg,execve,clone,clone3,fork,vfork"]) if shutil.which("strace") else (lambda name: [])

    def sh(*a, check=True):
        r = subprocess.run(a, capture_output=True, text=True)
        if check and r.returncode:
            raise RuntimeError(f"{a}: {r.stderr}")
        return r.stdout

    ns = lambda *a, **kw: sh("ip", "netns", "exec", NS, *a, **kw)
    srv = lambda *a, **kw: sh("ip", "netns", "exec", SRV, *a, **kw)

    base_env = P.env

    def env(who):
        e = base_env(who)
        if who == "carol":
            # a workspace: no screen (a display that does not answer), state in ~/.huddle, $USER the same for all
            for k in ("HUDDLE_HOME", "HUDDLE_CONFIRM_BIN", "HUDDLE_MACHINE"):
                e.pop(k, None)
            e.update(DISPLAY=":4093", USER="coder", HUDDLE_NO_MDNS="1", TMPDIR=os.path.join(P.D, "carol-tmp"))
            os.makedirs(e["TMPDIR"], exist_ok=True)
        return e

    P.env = env

    def cli(who, *a, timeout=180):
        r = subprocess.run((["ip", "netns", "exec", NS] if who == "carol" else []) + [BIN, *a], env=P.env(who),
                           capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL)
        return (r.stdout + r.stderr).strip()

    P.cli = cli

    def laptop(who):
        """`huddle page --app`, its daemon under strace"""
        f = os.path.join(P.D, f"opened-{who}")
        before = len(text_of(f).split())
        procs[who] = subprocess.Popen(traced(f"daemon-{who}") + [BIN, "page", "--app"], env=P.env(who),
                                      stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        files = until(lambda: text_of(f).split()[before:] or None, 60) or []
        P.B("open", who, file=files[-1], width=1440, height=900)
        P.opened[who] = True

    def pipe(a, b):
        try:
            while d := a.recv(65536):
                b.sendall(d)
        except OSError:
            pass
        finally:
            for k in (a, b):
                try:
                    k.shutdown(socket.SHUT_RDWR)
                except OSError:
                    pass

    def forward(port, tls):
        """the workspace product's address for the page: TLS ended here, then the forwarded port in the workspace"""
        ls = socket.socket(); ls.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); ls.bind(("127.0.0.1", port)); ls.listen(64)
        socks.append(ls)

        def one(c):
            try:
                c = tls.wrap_socket(c, server_side=True)
                u = socket.create_connection((WS, FPORT))
            except (OSError, ssl.SSLError):
                c.close(); return
            threading.Thread(target=pipe, args=(c, u), daemon=True).start()
            pipe(u, c)

        def serve():
            while True:
                try:
                    c, _ = ls.accept()
                except OSError:
                    return
                threading.Thread(target=one, args=(c,), daemon=True).start()
        threading.Thread(target=serve, daemon=True).start()

    RELAY_HOME = os.path.join(P.D, "relay-home")
    os.makedirs(RELAY_HOME)
    relay_logs = []

    def relay_run(line):
        """the line the page gave, run on the server as it says"""
        e = {k: v for k, v in os.environ.items() if not k.startswith(("CLAUDE", "HUDDLE"))}
        e["HOME"] = RELAY_HOME
        log = os.path.join(P.D, f"relay{len(relay_logs)}.log")
        relay_logs.append(log)
        procs["relay"] = subprocess.Popen(["ip", "netns", "exec", SRV] + traced(f"relay{len(relay_logs)}") + [BIN] + line.split()[1:],
                                          env=e, stdin=subprocess.DEVNULL, stdout=open(log, "w"), stderr=subprocess.STDOUT)

    def relay_stop():
        for c in os.listdir("/proc"):
            if c.isdigit() and text_of(f"/proc/{c}/cmdline").startswith(BIN) and RELAY_HOME in text_of(f"/proc/{c}/environ"):
                os.kill(int(c), signal.SIGTERM)
        if procs.get("relay"):
            procs["relay"].wait(20)

    def relay_bytes():
        """bytes the relay sent to and got from each address, from its own sockets (ss)"""
        out, cur, res = srv("ss", "-tinH", "state", "established", f"( sport = :{SPORT} )"), None, {}
        for l in out.splitlines():
            m = re.match(rf"\s*\d+\s+\d+\s+\S+:{SPORT}\s+(\S+):\d+", l)
            if m:
                cur = m.group(1); res.setdefault(cur, 0); continue
            if cur:
                res[cur] += sum(int(x) for x in re.findall(r"bytes_(?:acked|received):(\d+)", l))
        return res

    def ways(who):
        """how `who` reaches each teammate, as `huddle team` says: {person: 'relay' | 'direct' | 'offline' ...}"""
        return {m.group(1): m.group(2) for m in re.finditer(r"^\s+(\w+)\s+\S+\s+(relay|direct|offline)\b", cli(who, "team"), re.M)}

    def nav(who, *names):
        # from the screen that follows starting or joining a team, as a person goes on
        t = P.text(who)
        for on in ("Open team", "Continue without connecting"):
            if on in t:
                P.click(who, on)
                time.sleep(1)
                break
        else:
            if names and names[0] not in t:
                print(f"      {who}'s screen before {names[0]}:", t[:700].replace("\n", " | "), flush=True)
        for x in names:
            P.click(who, x)
            time.sleep(1)

    try:
        # ---- the networks: the workspace reaches only the relay (TCP), the server only its relay port ----
        sh("ip", "netns", "add", NS); sh("ip", "netns", "add", SRV)
        sh("ip", "link", "add", VH, "type", "veth", "peer", "name", VW); sh("ip", "link", "set", VW, "netns", NS)
        sh("ip", "addr", "add", f"{HOST}/24", "dev", VH); sh("ip", "link", "set", VH, "up")
        ns("ip", "addr", "add", f"{WS}/24", "dev", VW); ns("ip", "link", "set", VW, "up"); ns("ip", "link", "set", "lo", "up")
        sh("ip", "link", "add", VHS, "type", "veth", "peer", "name", VSH); sh("ip", "link", "set", VSH, "netns", SRV)
        sh("ip", "addr", "add", f"{HOST_S}/24", "dev", VHS); sh("ip", "link", "set", VHS, "up")
        srv("ip", "addr", "add", f"{SRVIP}/24", "dev", VSH); srv("ip", "link", "set", VSH, "up"); srv("ip", "link", "set", "lo", "up")
        sh("ip", "link", "add", VWS, "netns", NS, "type", "veth", "peer", "name", VSW, "netns", SRV)
        ns("ip", "addr", "add", f"{WS_S}/24", "dev", VWS); ns("ip", "link", "set", VWS, "up")
        srv("ip", "addr", "add", f"{SRV_W}/24", "dev", VSW); srv("ip", "link", "set", VSW, "up")
        ns("ip", "route", "add", f"{SRVIP}/32", "via", SRV_W)
        for r in (["-P", "OUTPUT", "DROP"], ["-A", "OUTPUT", "-o", "lo", "-j", "ACCEPT"],
                  ["-A", "OUTPUT", "-m", "conntrack", "--ctstate", "ESTABLISHED,RELATED", "-j", "ACCEPT"],
                  ["-A", "OUTPUT", "-p", "tcp", "-d", SRVIP, "--dport", str(SPORT), "-j", "ACCEPT"],
                  ["-A", "OUTPUT", "-p", "udp", "-j", "DROP"], ["-A", "OUTPUT", "-j", "DROP"],
                  ["-P", "INPUT", "DROP"], ["-A", "INPUT", "-i", "lo", "-j", "ACCEPT"],
                  ["-A", "INPUT", "-m", "conntrack", "--ctstate", "ESTABLISHED,RELATED", "-j", "ACCEPT"],
                  ["-A", "INPUT", "-p", "tcp", "-s", HOST, "--dport", str(FPORT), "-j", "ACCEPT"],
                  ["-A", "INPUT", "-p", "udp", "-j", "DROP"], ["-A", "INPUT", "-j", "DROP"]):
            ns("iptables", *r)
        # the workspace's forwarded port: from its own address to Huddle on 127.0.0.1 there
        fwd = os.path.join(P.D, "fwd.py")
        open(fwd, "w").write(f"""import socket, threading
def pipe(a, b):
    try:
        while d := a.recv(65536): b.sendall(d)
    except OSError: pass
    finally:
        for k in (a, b):
            try: k.shutdown(socket.SHUT_RDWR)
            except OSError: pass
ls = socket.socket(); ls.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); ls.bind(("{WS}", {FPORT})); ls.listen(64)
while True:
    c, _ = ls.accept()
    try: u = socket.create_connection(("127.0.0.1", {WPORT}))
    except OSError: c.close(); continue
    threading.Thread(target=pipe, args=(c, u), daemon=True).start(); threading.Thread(target=pipe, args=(u, c), daemon=True).start()
""")
        procs["fwd"] = subprocess.Popen(["ip", "netns", "exec", NS, "python3", fwd], stdin=subprocess.DEVNULL,
                                        stderr=open(os.path.join(P.D, "fwd.err"), "w"))
        key, crt = os.path.join(P.D, "proxy.key"), os.path.join(P.D, "proxy.crt")
        sh("openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", crt, "-days", "2",
           "-subj", "/CN=workspaces.example.test", "-addext", f"subjectAltName=DNS:{APP}")
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); tls.load_cert_chain(crt, key)
        forward(PPORT, tls)
        ADDR = f"{SRVIP}:{SPORT}"

        # ---- alice starts acme with its own server; nothing runs there yet ----
        laptop("alice")
        P.click("alice", "Start a session", loose=True)
        P.click("alice", "Start a team without a session")
        P.fill("alice", "Team name", "acme")
        P.click("alice", "Next")
        P.click("alice", "Self-hosted relay", loose=True)
        P.fill("alice", "The relay\u2019s address", ADDR)
        P.click("alice", "Test it")
        P.see("alice", f"Nothing answered at {ADDR}")
        P.click("alice", "Copy the line")
        line = P.B("clipboard", "alice").get("value") or ""
        team_key = cli("alice", "relay", "key").strip()
        P.check("nothing answers yet: the page gives the line that starts the relay with the team's key, at its port",
                line == f"huddle relay serve --team {team_key} --listen 0.0.0.0:{SPORT}", (line, team_key))
        P.says_true("alice", "own server, nothing answers")
        P.shot("alice", "nothing-answers")
        relay_run(line)
        until(lambda: "Huddle relay on" in text_of(relay_logs[-1]), 20)
        P.click("alice", "Test again")
        P.see("alice", "It is a Huddle relay")
        P.click("alice", "Start acme")
        P.check("acme starts on its own server, and alice's computer is on it",
                until(lambda: "This computer is on it now" in cli("alice", "relay"), 60), cli("alice", "relay"))
        P.click("alice", "Copy the link")
        link = P.B("clipboard", "alice").get("value") or ""
        P.click("alice", "Connect Claude Code")
        P.confirm("alice")
        P.see("alice", "Open team", ms=30000)

        # ---- bob joins on his page ----
        laptop("bob")
        P.click("bob", "Open an invitation", loose=True)
        P.fill("bob", "Invite, team link, or four words", link)
        P.click("bob", "Join acme as bob")
        P.check("bob joins acme on his page", until(lambda: "alice" in ways("bob"), 60), cli("bob", "team"))

        # ---- carol's workspace: `huddle up`, the page at the product's address ----
        n0 = len(os.listdir(TR))
        up = os.path.join(P.D, "up.log")
        procs["carol"] = subprocess.Popen(["ip", "netns", "exec", NS] + traced("daemon-carol") + [
            BIN, "up", "--port", str(WPORT), "--origin", ORIGIN, "--name", "carol", "--machine", "devbox"],
            env=P.env("carol"), stdout=open(up, "w"), stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL)
        until(lambda: text_of(up).endswith("\n") and "Huddle" in text_of(up), 60)
        said = cli("carol", "page")  # each `huddle page` makes a new code: asked once
        code = re.search(r"#c=(\w+)", said)
        P.check("`huddle page` in the workspace gives a link at the product's address", code and ORIGIN in said, said)
        o = P.B("open", "carol", url=f"{ORIGIN}/#c={code.group(1)}", origin=ORIGIN, width=1440, height=900)
        P.check("carol's page opens at the workspace product's address", o.get("ok"), (o, text_of(os.path.join(P.D, "fwd.err"))))
        P.opened["carol"] = True
        P.click("carol", "Open an invitation", loose=True)
        # the no-screen note is one line, so that the start's choices stay in view; what it changes is one press away
        P.see("carol", "Huddle can\u2019t open its confirmation dialog on this machine.")
        P.check("the no-screen note is one line up front, what it changes folded",
                "Sensitive actions (granting permissions" not in P.text("carol"), P.text("carol")[:900])
        P.click("carol", "Details")
        P.see("carol", "Run these actions from another machine with a display")
        P.says_true("carol", "Starts automatically with this workspace")
        P.click("carol", "Less")
        P.fill("carol", "Invite, team link, or four words", link)
        P.click("carol", "Join acme as carol")
        both = lambda: ways("carol").get("alice") == "relay" and ways("carol").get("bob") == "relay"
        P.check("carol joins on her page and reaches alice and bob only through the relay", until(both, 90), cli("carol", "team"))
        P.see("carol", "You are in acme.", ms=60000)  # the page is back from the restart that joining makes
        P.shot("carol", "joined")

        # ---- traffic to carol goes through the relay ----
        b0 = relay_bytes()
        cli("alice", "project", "create", "web", "--repo", "acme/web")
        P.in_terminal("alice", "project", "add", "web", "carol")
        P.check("carol is in web on her computer", until(lambda: "web" in cli("carol", "project"), 60), cli("carol", "project"))
        b1 = relay_bytes()
        moved = {k: b1.get(k, 0) - b0.get(k, 0) for k in b1}
        drops = ns("iptables", "-L", "OUTPUT", "-v", "-n", "-x")
        udp = sum(int(l.split()[0]) for l in drops.splitlines() if re.search(r"DROP\s+17\b", l))
        P.check("the relay's own counters moved for both alice's computer and carol's, and carol's UDP was dropped",
                moved.get(HOST_S, 0) > 2000 and moved.get(WS_S, 0) > 2000 and udp > 0, (moved, udp, drops))
        print(f"      relay bytes for adding carol to web: {moved}; carol's dropped UDP packets: {udp}", flush=True)

        # ---- bob makes a project with carol from her row: the form names her, and adding her follows ----
        nav("bob", "Team")
        P.click("bob", "Make a project with carol")
        P.see("bob", "Then carol is added to it, through Huddle\u2019s window.")
        P.fill("bob", "Project name", "docs")
        P.fill("bob", "Repository, as owner/name", "acme/docs")
        P.click("bob", "Make docs")
        P.see("bob", "Add carol to docs.")
        P.shot("bob", "make-with")
        P.confirm("bob")
        P.check("carol is in bob's docs on her computer, through the relay",
                until(lambda: re.search(r"docs \(.*\n.*\n.*\n\s+carol: devbox", cli("carol", "project")), 60), cli("carol", "project"))

        # ---- what needs a screen, in the workspace ----
        nav("carol", "Team")
        P.click("carol", "Compare words", loose=True)
        P.see("carol", "This computer has no screen")
        P.check("Compare words in the workspace: They all match is marked as needing Huddle's window",
                "Needs Huddle\u2019s window" in P.text("carol"), P.text("carol")[-800:])
        P.shot("carol", "compare-noscreen")
        P.click("carol", "Close")

        # ---- the relay stops, and comes back ----
        relay_stop()
        P.check("without the relay, carol's computer reaches no one",
                until(lambda: "relay" not in ways("carol").values(), 120, 2), cli("carol", "team"))
        said = until(lambda: "cannot reach acme\u2019s relay" in P.text("carol"), 90, 2)
        P.shot("carol", "relay-down")
        seen = P.B("eval", "carol", js="JSON.stringify({relay:HUD.state?.team?.relay||HUD.state?.relay,online:(HUD.state?.team?.people||[]).map(p=>[p.name,p.online])})").get("value")
        P.check("carol's Team page says why, and does not call the others away",
                said and "has been offline" not in P.text("carol"), (seen, P.text("carol")[:600]))
        nav("carol", "This computer")
        P.check("carol's This computer says what to do about the team's own relay, once",
                until(lambda: "Keys for a relay server" in P.text("carol"), 60)
                and P.text("carol").count("Daemon\u2019s relay") + P.text("carol").count("Daemon's relay") <= 1, P.text("carol")[:1500])
        P.shot("carol", "health-down")
        nav("alice", "Team")
        P.check("alice's Team page says carol is not reached because of the relay, not that she is away",
                until(lambda: "unreachable: relay is down" in P.text("alice"), 90, 2), P.text("alice")[:900])
        P.shot("alice", "relay-down")
        nav("carol", "Team")
        t0 = time.time()
        relay_run(line)
        P.check("the same line starts it again, and carol is back on it", until(both, 120, 2), cli("carol", "team"))
        print(f"      carol back on the relay {time.time() - t0:.0f} s after it started again", flush=True)

        # ---- alice moves the team to her own computer, and back ----
        nav("alice", "Team", "This machine", "Network, storage & leaving")
        P.B("eval", "alice", js="[...document.querySelectorAll('button')].find(b=>/self-hosted relay|our own server/i.test(b.getAttribute('aria-label')||b.textContent)).click()")
        P.click("alice", "One of our machines", loose=True)
        P.fill("alice", "The address teammates reach it at", HOST)
        P.click("alice", "Use it")
        P.confirm("alice")
        P.see("alice", f"carol\u2019s devbox could not reach this computer at http://{HOST}:{RPORT}", ms=90000)
        P.check("carol cannot reach alice's computer: the move is refused, and acme stays on its server",
                f"http://{ADDR}" in cli("carol", "team") and f"http://{ADDR}" in cli("alice", "relay"), cli("alice", "relay"))
        P.says_true("alice", "move refused, a teammate cannot reach it")
        P.shot("alice", "move-refused")
        ns("iptables", "-I", "OUTPUT", "4", "-p", "tcp", "-d", HOST, "--dport", str(RPORT), "-j", "ACCEPT")
        P.click("alice", "Use it")
        P.confirm("alice")
        here = f"http://{HOST}:{RPORT}"
        P.check("the team moves to alice's computer, and carol follows",
                until(lambda: here in cli("carol", "team") and both(), 120, 2), cli("carol", "team"))
        P.see("alice", "this computer, mbp", ms=60000)
        P.see("alice", "devbox through this computer\u2019s relay", ms=30000)
        P.check("alice's choice closes once the change is made", "Use it" not in P.text("alice"), P.text("alice")[-900:])
        P.B("eval", "alice", js="[...document.querySelectorAll('button')].find(b=>/this (?:computer|machine), mbp/i.test(b.getAttribute('aria-label')||b.textContent)).click()")
        P.click("alice", "Self-hosted relay", loose=True)
        P.fill("alice", "The relay\u2019s address", ADDR)
        P.click("alice", "Test it")
        P.see("alice", "serves your team")
        P.click("alice", "Use it")
        P.confirm("alice")
        P.check("back on the server, and carol follows",
                until(lambda: f"http://{ADDR}" in cli("carol", "team") and both(), 120, 2), cli("carol", "team"))
        P.see("alice", f"our own server, {ADDR}", ms=60000)
        until(lambda: "Huddle is back." not in P.text("alice"), 30)
        time.sleep(1)
        P.shot("alice", "network")

        # ---- nothing else was contacted ----
        mine = set(re.findall(r"inet (\d+\.\d+\.\d+\.\d+)", sh("ip", "-o", "-4", "addr")))
        ok_dst = lambda ip: ip in mine or ip.startswith(("10.231.", "10.232.", "10.233.", "127.")) or ip in ("224.0.0.251", "239.255.255.250") or ip == "10.254.254.254"
        bad, names = [], []
        if shutil.which("strace"):
            for f in sorted(os.listdir(TR)):
                out = subprocess.run(["python3", os.path.join(os.path.dirname(os.path.abspath(__file__)), "net_trace.py"),
                                      os.path.join(TR, f)], capture_output=True, text=True).stdout
                bad += [f"{f}: {m.group(0)}" for m in re.finditer(r"(?:send|connect)\s+([\d.]+):\d+", out) if not ok_dst(m.group(1))]
                names += [f"{f}: {l.strip()}" for l in out.split("Name lookups", 1)[-1].splitlines()[1:] if l.strip() and l.strip() != "none"]
            P.check("no daemon and not the relay contacted anything but the team, this computer and the local network; no name was looked up",
                    not bad and not names, (bad, names))
        else:
            print("      strace is not installed: connections not recorded", flush=True)
        log = "".join(text_of(f) for f in relay_logs)
        P.check("the relay's log has only starts, team sizes, short ids; never the key", team_key not in log, log[-800:])
    except Step as e:
        P.check(f"the story went on ({e})", False, e)
        for who in ("alice", "bob", "carol"):  # what each page showed then, blank or not
            try:
                P.shot(who, f"failed-{who}")
                print(f"--- {who}'s page:\n{P.text(who)[:1200]!r}", flush=True)
            except Exception as x:
                print(f"--- {who}'s page: {x}", flush=True)
    finally:
        for who in ("alice", "bob", "carol"):
            try:
                cli(who, "stop", timeout=40)
            except Exception:
                pass
        try:
            relay_stop()
        except Exception:
            pass
        for k in socks:
            k.close()
        for q in procs.values():
            if q.poll() is None:
                q.terminate()
        P.finish()
        for q in procs.values():
            try:
                q.wait(10)
            except subprocess.TimeoutExpired:
                q.kill()
        for x in (NS, SRV):
            subprocess.run(["ip", "netns", "del", x], capture_output=True)
        for x in (VH, VHS):
            subprocess.run(["ip", "link", "del", x], capture_output=True)
    return P


PARTS = {"service": part_service, "asleep": part_asleep, "codex": part_codex, "claude": part_claude, "relay": part_relay}

if __name__ == "__main__":
    S.PARTS.clear()
    S.PARTS.update(PARTS)
    want = sys.argv[1:] or list(PARTS)
    import threading
    done = []
    threads = [threading.Thread(target=lambda n=n: done.append(PARTS[n]())) for n in want]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    res = [r for P in done for r in P.results]
    bad = [f"{P.name}: {n}" for P in done for n, ok in P.results if not ok]
    print(f"{len(res) - len(bad)}/{len(res)} checks passed in {time.time() - S.T0:.0f} s")
    if bad or len(done) < len(want):
        print("Failed:\n  " + "\n  ".join(bad))
        sys.exit(1)
    if os.environ.get("HUDDLE_E2E_KEEP") != "1":
        shutil.rmtree(S.TOP, ignore_errors=True)
