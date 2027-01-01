"""Measures what the approval gate costs on this machine. Nothing here is an estimate: every number it prints was timed
in this run.

    cargo build && python3 tests/e2e/approval_bench.py [path/to/huddle]

Two machines (alice, the gate, and bob, the approver) in one team, found on the local network with no relay. Project
web lists the repository acme/web with both; bob holds an approve grant from alice; web's policy is `writes`, approved
by bob, with the default wait. Each gate call is `huddle gate-hook claude-code --budget 320` (what `huddle gate set`
writes into Claude Code's settings for that policy) with a Claude Code PreToolUse payload on stdin, timed from just
before the process starts to its exit.

1. A call that needs no approval: a Read, which `writes` does not gate. N_FREE runs. The hook's whole run is what the
   gate adds to such a call: the agent waits for it.
2. A call that is allowed at once: a Bash call, which `writes` gates. N_ALLOWED runs. The answer is given by the test
   seam as soon as it can be: the script polls `huddle approvals --json` on bob's machine every 0.2 s until the request
   is listed, runs `huddle approvals answer` in a pseudo-terminal, and writes the window stand-in's answer (allow and
   the code) as soon as the terminal shows the code; the stand-in (`HUDDLE_CONFIRM_BIN`) checks for it every 0.1 s.
   So this time includes those polls and the terminal process, and no human reaction time.
"""
import json, os, platform, pty, re, select, statistics, subprocess, sys, tempfile, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(ROOT, "target", "debug", "huddle")
N_FREE = 50
N_ALLOWED = 10
D = tempfile.mkdtemp(prefix="hd-gate-")
PEOPLE = {"alice": "mbp", "bob": "xps"}
H = {who: os.path.join(D, who) for who in PEOPLE}
FAKE_BIN = os.path.join(D, "bin")
REPO = os.path.join(D, "work", "web")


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


def in_terminal(who, args, answer=None, code_re=rb"(?:type this code into it(?: to allow)?|[Ee]nter this code(?: to (?:confirm|approve))?): (\w+)"):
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
        m = re.search(code_re, out)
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


def until(what, limit=45, step=1.0):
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


n = [0]


def payload(tool, tool_input):
    n[0] += 1
    return {"session_id": "s1", "cwd": REPO, "permission_mode": "default", "hook_event_name": "PreToolUse",
            "tool_name": tool, "tool_input": tool_input, "tool_use_id": f"toolu_{n[0]:03d}"}


def gate(p):
    at = time.perf_counter()
    proc = subprocess.Popen([BIN, "gate-hook", "claude-code", "--budget", "320"], env=env("alice"),
                            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    proc.stdin.write(json.dumps(p).encode())
    proc.stdin.close()
    return proc, at


def finish(proc, at):
    proc.wait(timeout=400)
    took = time.perf_counter() - at
    return proc.returncode, proc.stdout.read().decode(), took


def listed_on_bob():
    try:
        inbound = json.loads(cli("bob", "approvals", "--json")).get("inbound", [])
    except ValueError:
        return None
    return inbound[0]["id"] if inbound else None


def summary(name, xs):
    ms = [x * 1000 for x in xs]
    return (f"{name}: min {min(ms):.1f} ms, median {statistics.median(ms):.1f} ms, max {max(ms):.1f} ms, "
            f"n {len(ms)}")


os.makedirs(FAKE_BIN)
for who in PEOPLE:
    os.makedirs(home(who))
for name in ("open", "xdg-open", "osascript", "notify-send"):
    with open(os.path.join(FAKE_BIN, name), "w") as f:
        f.write("#!/bin/sh\n")
    os.chmod(os.path.join(FAKE_BIN, name), 0o755)
with open(os.path.join(FAKE_BIN, "claude"), "w") as f:
    f.write("#!/bin/sh\necho '2.1.300 (Claude Code)'\n")
os.chmod(os.path.join(FAKE_BIN, "claude"), 0o755)
with open(os.path.join(FAKE_BIN, "fake-confirm"), "w") as f:
    f.write('#!/bin/sh\nf="$HUDDLE_HOME/confirm-answer"\ni=0\n'
            'while [ ! -f "$f" ] && [ "$i" -lt 300 ]; do sleep 0.1; i=$((i + 1)); done\n'
            '[ -f "$f" ] || exit 0\ncat "$f"\nrm -f "$f"\n')
os.chmod(os.path.join(FAKE_BIN, "fake-confirm"), 0o755)

try:
    link = json.loads(cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json"))["link"]
    cli("bob", "join", link, "--as", "bob", "--no-setup")
    need("the two machines connect", until(connected, 120), cli("alice", "team"))
    os.makedirs(REPO)
    for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/web.git"]):
        subprocess.run(["git", "-C", REPO, *args], check=True, capture_output=True)
    cli("alice", "project", "create", "web", cwd=REPO)
    cli("alice", "project", "add", "web", "bob")
    for a, b in (("alice", "bob"), ("bob", "alice")):
        out = in_terminal(a, ["verify", b], lambda code: "confirm\n" + code)
        need(f"{a} verifies {b}", f"Verified {b}'s 1 machine" in out, out)
    out = in_terminal("alice", ["grant", "bob", "approve", "--project", "web", "--for", "1h"],
                      lambda code: "confirm\n" + code)
    need("alice grants bob approve", "(grant " in out, out)
    need("bob holds the grant", until(lambda: "approve" in cli("bob", "grants"), 30), cli("bob", "grants"))
    out = in_terminal("alice", ["gate", "set", "web", "writes", "--approver", "bob"])
    need("alice sets the policy", "now wait for bob's approval" in out, out)

    free = []
    for _ in range(N_FREE):
        code, stdout, took = finish(*gate(payload("Read", {"file_path": os.path.join(REPO, "README.md")})))
        need("a Read passes", code == 0 and stdout == "", f"{code} {stdout}")
        free.append(took)

    allowed = []
    for _ in range(N_ALLOWED):
        proc, at = gate(payload("Bash", {"command": "git push origin main"}))
        rid = [None]
        until(lambda: rid.__setitem__(0, listed_on_bob()) or rid[0], 30, 0.2)
        need("bob's machine lists the request", rid[0], cli("bob", "approvals"))
        out = in_terminal("bob", ["approvals", "answer", rid[0]], lambda code: f"allow\n{code}\n")
        code, stdout, took = finish(proc, at)
        need("the call is allowed", code == 0 and stdout == "", f"{code} {stdout} {out}")
        allowed.append(took)

    build = "release" if "release" in BIN else "debug"
    print(f"Approval gate timings, measured {time.strftime('%Y-%m-%d')} on {machine()}, {build} build at {BIN}:")
    print("  " + summary("gate hook, call that needs no approval (Read under policy writes)", free))
    print("  " + summary("gate hook, call allowed at once by the test seam (Bash under policy writes)", allowed))
finally:
    for who in PEOPLE:
        subprocess.run([BIN, "stop"], env=env(who), capture_output=True, timeout=30)
