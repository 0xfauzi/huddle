"""Measures joined-session delivery and take-back on this machine. Nothing here is an estimate: every number it prints
was timed in this run.

    cargo build && python3 tests/e2e/joined_bench.py [path/to/huddle]

Two machines in one team on this one computer, found on the local network with no relay: alice (mbp), the host, runs
`huddle fake-claude-session --step-ms 500` (the debug build's stand-in for one Claude Code session; it never contacts
a model), and bob (xps) is the guest. Project web lists the repository acme/web with both; alice verifies bob and gives
him watch-full over the session in the window stand-in (`HUDDLE_CONFIRM_BIN`), as in joined.py. alice runs
`huddle host SESSION --json` and bob `huddle join-session alice/SESSION --json`, each with its output read by a thread
of this script that stamps every line with time.time() as it reads it. Every time below is taken on this host's wall
clock: the script's stamps and the fake's own `at` (milliseconds since the epoch) come from the same clock.

M1, direct prompt delivery (after `huddle pass bob --direct`, confirmed in the window stand-in). N_DIRECT runs, one at
   a time, each sent only after the fake logged the end of the previous turn. Timed from just before the script writes
   `:p TEXT` to bob's view's stdin to the `at` of the fake's log line for the inbox turn holding TEXT. It includes bob's
   view and daemon signing and sending, the link between the two daemons on this machine, alice's daemon's checks,
   record write and wait for an idle session (it is idle), the socket write, and the fake reading the line.
M2, forward delivery (after `huddle pass bob`, forward). N_FORWARD runs, one at a time. bob types `:p TEXT`; once
   alice's view prints the prompt's code, the script types `shell stamp-turn CODE` into the fake, which runs it as
   Claude Code's shell mode would. stamp-turn is a two-line sh script: a python3 one-liner appends time.time() to a
   file, then `exec huddle turn CODE`. Timed from that stamp to the `at` of the fake's shell turn log line holding
   TEXT: `huddle turn` starting, asking alice's daemon, its checks and record write, printing the frame, and the fake
   reading the command's output. Not included: the time before the host acts (no human here).
M3, take-back, N_TAKE runs. bob drives (forward); alice's own typed turn of RUN steps runs (500 ms per step); once the
   fake logged that turn, the script runs `huddle take` as a child process.
   (a) from just before the process starts to its exit;
   (b) from the same start to the time the script read bob's view's first line saying who drives changed;
   (c) from the same start to the `at` of the fake's "halted" log line (its next post-tool hook ended the turn). This
       includes up to one 500 ms step of the fake: the halt ends the turn only at its next tool call.
   Each take needs a pass, and each pass a confirmation window; a daemon opens at most 3 windows in 10 minutes, a
   count it keeps in memory, so the script restarts alice's daemon after each third window, then hosts and joins again.

Not measured: real Claude Code, a release build (unless one is given), two computers, relays, and human reaction time.
"""
import json, os, platform, pty, re, select, statistics, subprocess, sys, tempfile, threading, time, uuid

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(ROOT, "target", "debug", "huddle")
N_DIRECT = 20
N_FORWARD = 20
N_TAKE = 10
D = tempfile.mkdtemp(prefix="hd-joined-")
PEOPLE = {"alice": "mbp", "bob": "xps"}
H = {who: os.path.join(D, who) for who in PEOPLE}
FAKE_BIN = os.path.join(D, "bin")
REPO = os.path.join(D, "work", "web")
FAKE_LOG = os.path.join(D, "fake-claude.log")
STAMPS = os.path.join(D, "turn-stamps")
CLAUDE_ID = str(uuid.uuid4())
procs = {}


def machine():
    cpu = "not read"
    try:
        for line in open("/proc/cpuinfo"):
            if line.startswith("model name"):
                cpu = line.split(":", 1)[1].strip()
                break
    except OSError:
        pass
    return f"{platform.system()} {platform.release()} {platform.machine()}, {os.cpu_count()} CPUs, {cpu}"


def home(who):
    return os.path.join(D, "home-" + who)


def env(who):
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE", "TINCAN", "CURSOR", "GEMINI", "COPILOT")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish)}
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=PEOPLE[who], HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HOME=home(who), PATH=FAKE_BIN + os.pathsep + os.environ["PATH"],
             CLAUDE_CONFIG_DIR=os.path.join(home(who), ".claude"), DO_NOT_TRACK="1", TERM="xterm",
             HUDDLE_CONFIRM_BIN=os.path.join(FAKE_BIN, "fake-confirm"),
             HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json")
    return e


def cli(who, *args, cwd=None):
    r = subprocess.run([BIN, *args], env=env(who), capture_output=True, text=True, timeout=180, cwd=cwd,
                       stdin=subprocess.DEVNULL)
    return (r.stdout + r.stderr).strip()


def in_terminal(who, args, answer=None):
    pid, fd = pty.fork()
    if pid == 0:
        os.execve(BIN, [BIN, *args], env(who))
    out, answered, end = b"", False, time.time() + 170
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.05)
        if r:
            try:
                chunk = os.read(fd, 65536)
            except OSError:
                break
            if not chunk:
                break
            out += chunk
        m = re.search(rb"(?:type this code into it|[Ee]nter this code(?: to (?:confirm|approve))?): (\w{4})", out)
        if m and not answered:
            answered = True
            if answer is not None:
                # Written whole, then put in place: the stand-in window must never read it half written.
                with open(os.path.join(H[who], "confirm-answer.part"), "w") as f:
                    f.write(answer(m.group(1).decode()))
                os.replace(os.path.join(H[who], "confirm-answer.part"), os.path.join(H[who], "confirm-answer"))
    try:
        os.waitpid(pid, 0)
    except ChildProcessError:
        pass
    return re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", out.decode(errors="replace"))


def team(who):
    try:
        return json.loads(cli(who, "team", "--json"))
    except ValueError:
        return {}


def until(what, limit=45, step=0.02):
    end = time.time() + limit
    while time.time() < end:
        if what():
            return True
        time.sleep(step)
    return what()


def connected():
    return all(sum(1 for x in team(w).get("members", []) if x.get("online")) == 2 for w in PEOPLE)


def need(what, ok, detail=""):
    if not ok:
        print(f"setup failed: {what}\n{detail}")
        raise SystemExit(1)


class View:
    """A long-running CLI with its stdin a pipe; a thread reads its stdout and stamps each line with time.time()."""

    def __init__(self, who, args):
        self.p = subprocess.Popen([BIN, *args], env=env(who), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.STDOUT, cwd=REPO)
        self.lines = []
        self.t = threading.Thread(target=self.read, daemon=True)
        self.t.start()

    def read(self):
        for raw in self.p.stdout:
            at = time.time()
            try:
                self.lines.append((at, json.loads(raw)))
            except ValueError:
                self.lines.append((at, {"type": "text", "text": raw.decode(errors="replace")}))

    def send(self, line):
        self.p.stdin.write((line + "\n").encode())
        self.p.stdin.flush()

    def stop(self):
        try:
            self.p.stdin.close()
        except OSError:
            pass
        try:
            self.p.wait(timeout=10)
        except subprocess.TimeoutExpired:
            self.p.terminate()
            self.p.wait(timeout=10)

    def text(self):
        return "\n".join(json.dumps(x) for _, x in self.lines[-10:])


def fake_log():
    rows = []
    if os.path.exists(FAKE_LOG):
        for line in open(FAKE_LOG, errors="replace").read().splitlines():
            try:
                rows.append(json.loads(line))
            except ValueError:
                pass
    return rows


def summary(name, xs):
    ms = [x * 1000 for x in xs]
    return (f"{name}: min {min(ms):.1f} ms, median {statistics.median(ms):.1f} ms, max {max(ms):.1f} ms, "
            f"n {len(ms)}")


windows = [0]


def pass_bob(*args):
    """A pass, confirmed in the window stand-in; alice's daemon is restarted first when it used 3 windows."""
    if windows[0] >= 3:
        restart_alice()
    out = in_terminal("alice", ["pass", "bob", *args], lambda code: "confirm\n" + code)
    windows[0] += 1
    need("alice passes to bob", "bob drives" in out, out)
    need("bob's view says he drives", until(lambda: driver_view() == "driver", 20), procs["bob"].text())


def driver_view():
    for _, x in reversed(procs["bob"].lines):
        if x.get("type") == "state":
            return x.get("you")
    return None


def host_and_join():
    procs["host"] = View("alice", ["host", S, "--json"])
    need("alice hosts", until(lambda: any(x.get("type") == "state" for _, x in procs["host"].lines), 30),
         procs["host"].text())
    procs["bob"] = View("bob", ["join-session", f"alice/{S}", "--json"])
    need("bob joins", until(lambda: any(x.get("type") == "state" and x.get("joined") for _, x in procs["bob"].lines),
                            45), procs["bob"].text())
    time.sleep(1)


def restart_alice():
    for name in ("bob", "host"):
        if name in procs:
            procs.pop(name).stop()
    cli("alice", "stop")
    time.sleep(1)
    cli("alice", "team")
    need("alice's daemon is back and connected", until(connected, 90, 0.5), cli("alice", "team"))
    time.sleep(5)  # Both ends may dial each other after a start: let the links settle, as a join is tied to one.
    windows[0] = 0
    host_and_join()


def turn_ended_after(index):
    return any("turn_end" in r for r in fake_log()[index:])


os.makedirs(FAKE_BIN)
for who in PEOPLE:
    os.makedirs(home(who))
for name in ("open", "xdg-open", "osascript", "notify-send"):
    with open(os.path.join(FAKE_BIN, name), "w") as f:
        f.write("#!/bin/sh\n")
    os.chmod(os.path.join(FAKE_BIN, name), 0o755)
with open(os.path.join(FAKE_BIN, "fake-confirm"), "w") as f:
    f.write('#!/bin/sh\nf="$HUDDLE_HOME/confirm-answer"\ni=0\n'
            'while [ ! -f "$f" ] && [ "$i" -lt 300 ]; do sleep 0.1; i=$((i + 1)); done\n'
            '[ -f "$f" ] || exit 0\ncat "$f"\nrm -f "$f"\n')
os.chmod(os.path.join(FAKE_BIN, "fake-confirm"), 0o755)
STAMP_TURN = os.path.join(FAKE_BIN, "stamp-turn")
with open(STAMP_TURN, "w") as f:
    f.write("#!/bin/sh\n"
            f"python3 -c 'import sys, time; open(sys.argv[1], \"a\").write(repr(time.time()) + \"\\n\")' '{STAMPS}'\n"
            f"exec '{BIN}' turn \"$1\"\n")
os.chmod(STAMP_TURN, 0o755)

fake = None
try:
    link = json.loads(cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json"))["link"]
    cli("bob", "join", link, "--as", "bob", "--no-setup")
    need("the two machines connect", until(connected, 120, 0.5), cli("alice", "team"))
    os.makedirs(REPO)
    for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/web.git"]):
        subprocess.run(["git", "-C", REPO, *args], check=True, capture_output=True)
    cli("alice", "project", "create", "web", cwd=REPO)
    cli("alice", "project", "add", "web", "bob")

    fake = subprocess.Popen([BIN, "fake-claude-session", "--session-id", CLAUDE_ID, "--cwd", REPO, "--log", FAKE_LOG,
                             "--step-ms", "500"], env=env("alice"), stdin=subprocess.PIPE,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, cwd=REPO)

    def type_fake(line):
        fake.stdin.write((line + "\n").encode())
        fake.stdin.flush()
    need("the fake session starts", until(lambda: any("started" in r for r in fake_log()), 30), str(fake_log()))

    def own_session():
        for line in cli("alice", "watch", "--once", "--json").splitlines():
            try:
                r = json.loads(line)
            except ValueError:
                continue
            if r.get("type") == "event" and r.get("agent") == "claude-code":
                return r["session"]
        return None
    found = [None]
    need("alice's watch gives the session's id", until(lambda: found.__setitem__(0, own_session()) or found[0], 30, 0.5))
    S = found[0]
    need("bob's machine has seen the session", until(lambda: S in cli("bob", "watch", "--once", "--json"), 30, 0.5))
    out = in_terminal("alice", ["verify", "bob"], lambda code: "confirm\n" + code)
    need("alice verifies bob", "Verified bob's 1 machine" in out, out)
    out = in_terminal("alice", ["grant", "bob", "watch-full", "--session", S, "--for", "2h"],
                      lambda code: "confirm\n" + code)
    need("alice gives bob watch-full", "(grant " in out, out)
    need("bob holds it", until(lambda: "watch-full" in cli("bob", "grants"), 30, 0.5), cli("bob", "grants"))
    windows[0] = 2
    restart_alice()

    # M1: direct.
    pass_bob("--direct", "--for", "2h")
    direct = []
    for i in range(N_DIRECT):
        mark = f"m1-{i}-{uuid.uuid4().hex[:8]}"
        start = len(fake_log())
        at = time.time()
        procs["bob"].send(f":p {mark}")
        got = [None]

        def arrived():
            for r in fake_log()[start:]:
                if r.get("source") == "inbox" and mark in (r.get("text") or ""):
                    got[0] = r
                    return True
            return False
        need(f"M1 prompt {i} arrives", until(arrived, 30), str(fake_log()[-5:]))
        direct.append(got[0]["at"] / 1000 - at)
        need(f"M1 turn {i} ends", until(lambda: turn_ended_after(start), 30), str(fake_log()[-5:]))
        time.sleep(0.2)

    # M2: forward.
    pass_bob("--for", "2h")
    forward = []
    for i in range(N_FORWARD):
        mark = f"m2-{i}-{uuid.uuid4().hex[:8]}"
        procs["bob"].send(f":p {mark}")
        code = [None]

        def coded():
            for _, x in procs["host"].lines:
                if x.get("type") == "row" and x.get("kind") == "prompt" and mark in (x.get("text") or "") \
                        and x.get("code"):
                    code[0] = x["code"]
                    return True
            return False
        need(f"M2 prompt {i} waits with a code", until(coded, 30), procs["host"].text())
        start = len(fake_log())
        stamps = len(open(STAMPS).read().splitlines()) if os.path.exists(STAMPS) else 0
        type_fake(f"shell {STAMP_TURN} {code[0]}")
        got = [None]

        def arrived():
            for r in fake_log()[start:]:
                if r.get("source") == "shell" and mark in (r.get("text") or ""):
                    got[0] = r
                    return True
            return False
        need(f"M2 prompt {i} arrives", until(arrived, 30), str(fake_log()[-5:]))
        at = float(open(STAMPS).read().splitlines()[stamps])
        forward.append(got[0]["at"] / 1000 - at)
        need(f"M2 turn {i} ends", until(lambda: turn_ended_after(start), 30), str(fake_log()[-5:]))
        time.sleep(0.2)

    # M3: take-back. bob still drives (forward) for the first.
    take_exit, take_view, take_halt = [], [], []
    for i in range(N_TAKE):
        if i > 0:
            pass_bob("--for", "2h")
        start = len(fake_log())
        type_fake("type " + "\\n".join(f"RUN: step-{i}-{k}" for k in range(20)))
        need(f"M3 {i}: alice's turn starts", until(lambda: any(
            r.get("source") == "typed" for r in fake_log()[start:]), 20), str(fake_log()[-5:]))
        seen = len(procs["bob"].lines)
        at = time.time()
        r = subprocess.run([BIN, "take"], env=env("alice"), capture_output=True, text=True, timeout=60,
                           stdin=subprocess.DEVNULL)
        done = time.time()
        need(f"M3 {i}: take", "You drive" in r.stdout, r.stdout + r.stderr)
        take_exit.append(done - at)
        view_at = [None]

        def told():
            for t, x in procs["bob"].lines[seen:]:
                if (x.get("type") == "row" and x.get("kind") == "driver") or \
                        (x.get("type") == "state" and x.get("you") == "navigator"):
                    view_at[0] = t
                    return True
            return False
        need(f"M3 {i}: bob's view says who drives changed", until(told, 20), procs["bob"].text())
        take_view.append(view_at[0] - at)
        halted = [None]

        def halt():
            for r in fake_log()[start:]:
                if "halted" in r:
                    halted[0] = r
                    return True
            return False
        need(f"M3 {i}: the turn halts", until(halt, 30), str(fake_log()[-5:]))
        take_halt.append(halted[0]["at"] / 1000 - at)
        need(f"M3 {i}: the turn ends", until(lambda: turn_ended_after(start), 30), str(fake_log()[-5:]))

    build = "release" if "release" in BIN else "debug"
    print(f"Joined-session timings, measured {time.strftime('%Y-%m-%d')} on {machine()}, {build} build at {BIN}:")
    print("  " + summary("M1 direct prompt delivery (guest view stdin to the session's inbox turn)", direct))
    print("  " + summary("M2 forward delivery (huddle turn start to the session's shell turn)", forward))
    print("  " + summary("M3a huddle take, process start to exit", take_exit))
    print("  " + summary("M3b take start to the guest view printing the driver change", take_view))
    print("  " + summary("M3c take start to the halt of a running turn (500 ms steps)", take_halt))
finally:
    for v in procs.values():
        try:
            v.stop()
        except Exception:
            pass
    if fake is not None:
        try:
            fake.stdin.write(b"quit\n")
            fake.stdin.flush()
            fake.wait(timeout=10)
        except Exception:
            fake.kill()
    for who in PEOPLE:
        subprocess.run([BIN, "stop"], env=env(who), capture_output=True, timeout=30)
