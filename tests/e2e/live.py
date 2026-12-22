"""Live sessions over the real network layer: two machines in one team, and the debug build's stand-in for Claude Code.

    cargo build && python3 tests/e2e/live.py

alice (mbp) is the host, bob (xps) a guest with a watch-full grant over alice's session. alice's Claude Code is
`huddle fake-claude-stream` (the debug build's stand-in for `claude -p` in stream-json mode, which never contacts a
model), found as `claude` on her PATH. Checks that:
- `huddle live SESSION` refuses while another Claude Code process has the session open (R4), and in an agent's shell;
- once the session is closed, `huddle live SESSION` starts the agent after alice confirms the window, with the
  transcript's mode, the resume id and the inbound setting, and without the variables that tie it to another session;
- bob joins with `huddle join-session`, and his view gets the live stream (`live_event` frames from alice's machine);
- alice's prompt from her view runs as a turn, and bob sees it and Claude's reply;
- bob's `:p` is refused while alice drives, and his suggestion waits in alice's view until she sends it (`:send`);
- a permission request: nothing answers it by itself (it is still pending after 5 s, R3), bob cannot answer it
  (`huddle live allow` on his machine is refused, and no frame carries an answer), a one-shot `huddle live allow` on
  alice's machine only opens a window and a cancelled window answers nothing (R5), `:deny` in her view denies it and
  `:allow` allows the next one, which then runs;
- `huddle pass bob` makes bob the driver (direct, in a live session); his prompt goes in by itself in a
  <huddle-drive> frame; `huddle take` while his turn runs stops it (its command is killed: the file it would make is
  never made) and his waiting prompt is dropped;
- killing alice's daemon (SIGKILL) closes the agent's input; the agent's waiting request fails and it exits; the
  restarted daemon says what it found in `huddle live status`, and bob is told to join again;
- the link going (bob's daemon stopping) while bob drives gives the driver right back and stops his turn;
- a prompt signed for an earlier epoch (`HUDDLE_TEST_STALE_EPOCH` on bob's daemon) is refused;
- killing the agent ends the live session with its exit code, and alice's view says how to reopen it;
- a pass under a 1-minute drive grant ends by itself when the grant does (about 65 seconds), stopping bob's turn;
- an older guest (`HUDDLE_TEST_NO_FEATURE=live-v1`) still joins as an ordinary joined session, and alice's machine
  sends it no live frame;
- with no host view open the session ends after the (shortened, debug-only) end time, and the view's end says how to
  reopen it;
- alice's live frames go only to bob's machine, only while it announced live-v1, and carry no home path.
The confirmation window is the debug build's stand-in (`HUDDLE_CONFIRM_BIN`), as in joined.py; a daemon opens at most
3 windows in 10 minutes, so alice's daemon is restarted between batches. Finds the other machine on the local
network, so it needs no internet.
"""
import json, os, pty, re, select, shutil, signal, subprocess, sys, tempfile, threading, time, uuid

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-live-")
PEOPLE = {"alice": "mbp", "bob": "xps"}
H = {who: os.path.join(D, who) for who in PEOPLE}
TAP = {who: os.path.join(D, f"{who}.tap") for who in PEOPLE}
FAKE_BIN = os.path.join(D, "bin")
REPO = os.path.join(D, "work", "web")
FAKE_LOG = os.path.join(D, "fake-claude.log")
STREAM_LOG = os.path.join(D, "fake-stream.log")
CLAUDE_ID = str(uuid.uuid4())
MARK = {k: "hdlmark" + uuid.uuid4().hex[:12] for k in
        ("H1", "S1", "P0", "A1", "A2", "A3", "D1", "D2", "D3", "K1", "L1", "E1", "G1", "O1", "X1")}
procs = {}
results = []


class Tee:
    """What this script prints goes to output.log in D as well."""

    def __init__(self, *outs):
        self.outs = outs

    def write(self, s):
        for o in self.outs:
            o.write(s)
        return len(s)

    def flush(self):
        for o in self.outs:
            o.flush()


# D is removed when every check passes (unless HUDDLE_E2E_KEEP=1); on a failure it is kept whole.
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


def home(who):
    return os.path.join(D, "home-" + who)


DAEMON_EXTRA = {who: {} for who in PEOPLE}


def env(who, **extra):
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE", "TINCAN", "CURSOR", "GEMINI", "COPILOT")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish)}
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=PEOPLE[who], HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HOME=home(who), PATH=FAKE_BIN + os.pathsep + os.environ["PATH"],
             CLAUDE_CONFIG_DIR=os.path.join(home(who), ".claude"), DO_NOT_TRACK="1", TERM="xterm",
             HUDDLE_WIRE_TAP=TAP[who], HUDDLE_CONFIRM_BIN=os.path.join(FAKE_BIN, "fake-confirm"),
             HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json", HUDDLE_FAKE_STREAM_LOG=STREAM_LOG,
             HUDDLE_FAKE_STREAM_STEP_MS="150")
    e.update(DAEMON_EXTRA[who])
    e.update(extra)
    return e


def cli(who, *args, cwd=None, **extra):
    r = subprocess.run([BIN, *args], env=env(who, **extra), capture_output=True, text=True, timeout=180, cwd=cwd,
                       stdin=subprocess.DEVNULL)
    return (r.stdout + r.stderr).strip()


def text_of(path):
    return open(path, errors="replace").read() if os.path.exists(path) else ""


def json_lines(path):
    rows = []
    for line in text_of(path).splitlines():
        try:
            rows.append(json.loads(line))
        except ValueError:
            pass
    return rows


def until(what, limit=45, step=0.3):
    end = time.time() + limit
    while time.time() < end:
        if what():
            return True
        time.sleep(step)
    return what()


def team(who):
    try:
        return json.loads(cli(who, "team", "--json"))
    except ValueError:
        return {}


def connected():
    return all(sum(1 for x in team(w).get("members", []) if x.get("online")) == 2 for w in PEOPLE)


def restart(who, **extra):
    """A daemon's window count is kept in memory: a fresh daemon starts from none. `extra` stays in its environment."""
    cli(who, "stop")
    time.sleep(1)
    DAEMON_EXTRA[who] = dict(extra)
    cli(who, "team")
    check(f"{who}'s daemon is back{' with ' + str(extra) if extra else ''} and connected", until(connected, 90),
          cli(who, "team"))


def tap_lines(who):
    lines = []
    if not os.path.exists(TAP[who]):
        return lines
    with open(TAP[who], "rb") as f:
        for raw in f:
            try:
                x = json.loads(raw)
                x["raw"] = raw
                lines.append(x)
            except ValueError:
                pass
    return lines


def start(name, who, args, **extra):
    """A long-running CLI of `who`'s, its stdin a pipe and its output (stdout and stderr) in a file."""
    out = os.path.join(D, f"{name}.out")
    f = open(out, "w")
    p = subprocess.Popen([BIN, *args], env=env(who, **extra), stdin=subprocess.PIPE, stdout=f,
                         stderr=subprocess.STDOUT, cwd=REPO)
    procs[name] = {"p": p, "f": f, "out": out, "who": who, "answered": 0}
    return out


def type_into(name, line):
    p = procs[name]["p"]
    p.stdin.write((line + "\n").encode())
    p.stdin.flush()


def stop(name):
    x = procs.pop(name, None)
    if x is None:
        return
    p = x["p"]
    try:
        p.stdin.close()
    except OSError:
        pass
    try:
        p.wait(timeout=10)
    except subprocess.TimeoutExpired:
        p.terminate()
        try:
            p.wait(timeout=10)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait()
    x["f"].close()


def out_of(name):
    return procs[name]["out"] if name in procs else os.path.join(D, f"{name}.out")


def rows(name, kind=None):
    return [r for r in json_lines(out_of(name)) if kind is None or r.get("type") == kind]


def codes(name):
    return re.findall(r"type this code into it: (\w{4})", text_of(out_of(name)))


def answer_window(name, answer="confirm", limit=30):
    """Answers the next window whose code `name`'s output shows: `confirm` types the code, `cancel` cancels."""
    x = procs[name]
    n = x["answered"] + 1
    if not until(lambda: len(codes(name)) >= n, limit):
        return False
    code = codes(name)[n - 1]
    x["answered"] = n
    write_answer(x["who"], "confirm\n" + code if answer == "confirm" else "cancel\n")
    return True


def write_answer(who, text):
    # Written whole, then put in place: the stand-in window must never read it half written.
    part = os.path.join(H[who], "confirm-answer.part")
    with open(part, "w") as f:
        f.write(text)
    os.replace(part, os.path.join(H[who], "confirm-answer"))


def one_shot(who, args, answer="confirm"):
    """A one-shot CLI on a terminal that may open a window: answers it as told, and returns its output."""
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
        m = re.search(rb"type this code into it: (\w{4})", out)
        if m and not answered:
            answered = True
            write_answer(who, "confirm\n" + m.group(1).decode() if answer == "confirm" else "cancel\n")
    try:
        os.waitpid(pid, 0)
    except ChildProcessError:
        pass
    return re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", out.decode(errors="replace"))


def events(name, kind="event"):
    """The live events a view printed: (seq, event) with the event's own fields."""
    return [r.get("event", {}) | {"seq": r.get("seq")} for r in rows(name, kind)]


def ev(name, e, kind="event", **match):
    return [x for x in events(name, kind) if x.get("e") == e and all(
        (v(x.get(k)) if callable(v) else x.get(k) == v) for k, v in match.items())]


def has(text):
    return lambda v: v is not None and text in str(v)


def stream_log():
    return json_lines(STREAM_LOG)


def stream_in(marker):
    """User messages the stand-in read that hold `marker`."""
    return [r["msg"] for r in stream_log() if r.get("dir") == "in" and r["msg"].get("type") == "user"
            and marker in json.dumps(r["msg"])]


def stream_pids():
    return sorted({r["msg"].get("pid") for r in stream_log() if r.get("dir") == "args" and isinstance(r["msg"], dict)}
                  - {None})


def fake_registry():
    reg = os.path.join(home("alice"), ".claude", "sessions")
    out = []
    for n in os.listdir(reg) if os.path.isdir(reg) else []:
        try:
            out.append(json.load(open(os.path.join(reg, n))))
        except (OSError, ValueError):
            pass
    return out


def stream_pid_alive():
    """The stand-in's pid from its registry entry, if it is alive."""
    for e in fake_registry():
        if e.get("entrypoint") == "sdk-cli" and e.get("sessionId") == CLAUDE_ID:
            try:
                os.kill(e["pid"], 0)
                return e["pid"]
            except OSError:
                pass
    return None


def daemon_pid(who):
    """The pid of `who`'s daemon: the process this script's CLI started with that HUDDLE_HOME."""
    for d in os.listdir("/proc"):
        if not d.isdigit():
            continue
        try:
            cmd = open(f"/proc/{d}/cmdline", "rb").read().split(b"\0")
            envs = open(f"/proc/{d}/environ", "rb").read().split(b"\0")
        except OSError:
            continue
        if cmd[:2] == [BIN.encode(), b"daemon"] and f"HUDDLE_HOME={H[who]}".encode() in envs:
            return int(d)
    return None


def ask_id(name, marker, kind="event"):
    """The short id of the permission request whose input holds `marker`, in `name`'s view."""
    for x in ev(name, "ask", kind, shown=has(marker)):
        return "".join(c for c in x["request"] if c.isalnum())[:8]
    return None


def answered(name, rid, outcome=None, kind="event"):
    return [x for x in ev(name, "answered", kind) if "".join(c for c in x["request"] if c.isalnum())[:8] == rid
            and (outcome is None or x.get("outcome") == outcome)]


def info(name, kind="event"):
    i = ev(name, "info", kind)
    return i[-1].get("info", {}) if i else {}


def turn_ended(name, how, kind="event", after=0):
    return [x for x in ev(name, "turn_ended", kind) if x.get("how") == how and x["seq"] > after]


def bob_drives(name):
    st = rows(name, "state")
    return bool(st) and st[-1].get("you") == "driver"


def last_seq(name, kind="event"):
    e = events(name, kind)
    return e[-1]["seq"] if e else 0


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
# alice's `claude`: the stand-in, as `huddle live` finds it on her PATH.
with open(os.path.join(FAKE_BIN, "claude"), "w") as f:
    f.write(f'#!/bin/sh\nexec "{BIN}" fake-claude-stream "$@"\n')
os.chmod(os.path.join(FAKE_BIN, "claude"), 0o755)

try:
    out = cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json")
    link = json.loads(out)["link"]
    out = cli("bob", "join", link, "--as", "bob", "--no-setup")
    check("bob joins the team", "bob" in cli("bob", "team"), out)
    check("the two machines are connected", until(connected, 120), cli("alice", "team"))
    ids = {w: team(w).get("endpoint", "") for w in PEOPLE}

    os.makedirs(REPO)
    for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/web.git"]):
        subprocess.run(["git", "-C", REPO, *args], check=True, capture_output=True)
    out = cli("alice", "project", "create", "web", cwd=REPO) + cli("alice", "project", "add", "web", "bob")
    check("alice creates project web and adds bob", "alice, bob" in out, out)

    # alice's session, open in (the stand-in for) an interactive Claude Code, with a transcript in acceptEdits.
    proj = os.path.join(home("alice"), ".claude", "projects", "-work-web")
    os.makedirs(proj)
    with open(os.path.join(proj, CLAUDE_ID + ".jsonl"), "w") as f:
        f.write(json.dumps({"type": "user", "sessionId": CLAUDE_ID, "cwd": REPO, "permissionMode": "acceptEdits",
                            "message": {"role": "user", "content": "earlier turn"}}) + "\n")
        f.write(json.dumps({"type": "assistant", "sessionId": CLAUDE_ID, "cwd": REPO,
                            "message": {"role": "assistant", "model": "fake-model-1",
                                        "content": [{"type": "text", "text": "earlier reply"}]}}) + "\n")
    start("open", "alice", ["fake-claude-session", "--session-id", CLAUDE_ID, "--cwd", REPO, "--log", FAKE_LOG,
                            "--step-ms", "300"])
    check("the interactive stand-in starts", until(lambda: "started" in text_of(FAKE_LOG), 30), text_of(FAKE_LOG))

    def own_session():
        for line in cli("alice", "watch", "--once", "--json").splitlines():
            try:
                r = json.loads(line)
            except ValueError:
                continue
            if r.get("type") == "event" and r.get("agent") == "claude-code":
                return r["session"]
        return None
    S = [None]
    check("alice's watch gives the session's id", until(lambda: S.__setitem__(0, own_session()) or S[0], 30))
    S = S[0] or "?"
    check("bob's machine has seen the session", until(lambda: S in cli("bob", "watch", "--once", "--json"), 30))

    out = one_shot("alice", ["verify", "bob"])
    check("alice verifies bob in the window", "Verified bob's 1 machine" in out, out)
    out = one_shot("alice", ["grant", "bob", "watch-full", "--session", S, "--for", "1h"])
    check("alice gives bob watch-full over the session", re.search(r"\(grant [0-9A-Z]{26}\)", out), out)
    restart("alice")

    # R4: open elsewhere. And not from an agent's shell.
    out = cli("alice", "live", S, AI_AGENT="some-agent")
    check("huddle live refuses in an agent's shell", "not through an agent" in out, out)
    out = cli("alice", "live", S)
    check("huddle live refuses while Claude Code has the session open, naming the process",
          "has this session open" in out and "/exit" in out, out)
    type_into("open", "quit")
    check("the interactive stand-in ends", until(lambda: "ended" in text_of(FAKE_LOG), 20), text_of(FAKE_LOG))
    stop("open")

    # Start: the view in alice's terminal, confirmed in the window.
    start("view1", "alice", ["live", S, "--json"])
    check("starting opens a window, and alice confirms it", answer_window("view1"), text_of(out_of("view1")))
    check("the live session starts: the view gets its state",
          until(lambda: info("view1").get("state") is not None, 30), text_of(out_of("view1"))[-1500:])
    args = [r["msg"] for r in stream_log() if r.get("dir") == "args"]
    a = args[-1] if args else {}
    argv = a.get("args", [])
    check("Claude Code runs in the session's folder, resuming it, in the transcript's mode and model, refusing "
          "inbound posts",
          a.get("cwd") == REPO and argv[argv.index("--resume") + 1] == CLAUDE_ID
          and argv[argv.index("--permission-mode") + 1] == "acceptEdits"
          and argv[argv.index("--model") + 1] == "fake-model-1"
          and '{"crossSessionInbound":"refuse"}' in argv and "--permission-prompt-tool" in argv, str(a))
    check("and without the variables that tie a process to another session", a.get("dropped_vars_present") == [],
          str(a))
    i = info("view1")
    check("alice's view says she drives, in acceptEdits, and acts", i.get("mode") == "acceptEdits"
          and i.get("driver") is None and i.get("host") == "alice", str(i))

    start("bob1", "bob", ["join-session", f"alice/{S}", "--json"])
    check("bob joins, and his view gets the live stream", until(lambda: info("bob1", "live").get("host") == "alice",
                                                                 45), text_of(out_of("bob1"))[-1500:])

    # alice's prompt.
    type_into("view1", f"hello {MARK['H1']}")
    check("alice's prompt runs as a turn", until(lambda: stream_in(MARK["H1"]), 20), str(stream_log()[-5:]))
    check("bob sees her turn and Claude's reply", until(lambda: ev("bob1", "turn_started", "live", text=has(MARK["H1"]))
                                                        and ev("bob1", "text", "live", text=has(MARK["H1"])), 20),
          str(events("bob1", "live")[-6:]))
    t = (ev("view1", "turn_started", text=has(MARK["H1"])) or [{}])[0]
    check("alice's view says the turn is hers", t.get("source") == "host" and t.get("by") == "alice", str(t))
    check("as typed, with no frame", stream_in(MARK["H1"])[0]["message"]["content"] == f"hello {MARK['H1']}",
          str(stream_in(MARK["H1"])))

    # bob may not drive; his suggestion waits for alice.
    type_into("bob1", f":p RUN: touch {MARK['P0']}")
    check("bob's prompt is refused: alice drives", until(lambda: "You are not the driver" in text_of(out_of("bob1")),
                                                         20), text_of(out_of("bob1"))[-800:])
    type_into("bob1", f"look at the tests {MARK['S1']}")

    def waiting(marker):
        for x in ev("view1", "waiting"):
            for it in x.get("items", []):
                if marker in it.get("text", ""):
                    return it["code"]
        return None
    check("bob's suggestion waits in alice's view with a code", until(lambda: waiting(MARK["S1"]), 20),
          str(events("view1")[-5:]))
    time.sleep(1)
    check("and not in the session", not stream_in(MARK["S1"]))
    type_into("view1", f":send {waiting(MARK['S1'])}")
    check("alice sends it: it goes in, in a huddle-turn frame naming bob",
          until(lambda: stream_in(MARK["S1"]), 20)
          and '<huddle-turn from=\\"bob\\"' in json.dumps(stream_in(MARK["S1"])[0]), str(stream_in(MARK["S1"])))
    t = (ev("view1", "turn_started", text=has(MARK["S1"])) or [{}])[0]
    check("the turn is alice's, suggested by bob", t.get("by") == "alice" and t.get("suggested_by") == "bob", str(t))
    check("bob hears it was released", until(lambda: any(r.get("kind") == "receipt" and r.get("state") == "released"
                                                         for r in rows("bob1", "row")), 20))

    # A permission request: nothing answers it by itself, bob cannot, and a one-shot only opens a window.
    type_into("view1", f"RUN: echo first {MARK['A1']}\nRUN: echo second {MARK['A2']}")
    check("Claude Code asks to run the command: alice's view and bob's show it",
          until(lambda: ask_id("view1", MARK["A1"]) and ask_id("bob1", MARK["A1"], "live"), 20),
          str(events("view1")[-4:]))
    r1 = ask_id("view1", MARK["A1"])
    time.sleep(5)
    check("5 s later it is still pending: no answer is not an answer", not answered("view1", r1)
          and not any(r["msg"].get("type") == "control_response" and "first" not in json.dumps(r["msg"])
                      for r in stream_log() if r.get("dir") == "in"), str(events("view1")[-3:]))
    out = cli("bob", "live", "allow", r1)
    check("bob's `huddle live allow` is refused: only the host answers", "Only the host answers" in out, out)
    out = one_shot("alice", ["live", "allow", r1], answer="cancel")
    check("a one-shot `huddle live allow` on alice's machine opens a window (cancelled here)",
          "type this code into it" in out, out)
    time.sleep(1)
    check("and a cancelled window answers nothing", not answered("view1", r1), str(events("view1")[-3:]))
    bob_out = [x["frame"].get("t") for x in tap_lines("bob") if x["dir"] == "out" and x["peer"] == ids["alice"]]
    check("bob's machine sent alice no frame that answers", set(bob_out) <= {
        "presence", "join_ask", "join_leave", "guest_send", "live_stop", "hello", "ping", "pong", "content_ack",
        "grant_ack", "verify_ask"} or "answer" not in " ".join(bob_out), str(sorted(set(bob_out))))
    type_into("view1", f":deny {r1} not now")
    check("alice's :deny denies it", until(lambda: answered("view1", r1, "denied"), 10), str(events("view1")[-3:]))
    check("Claude Code is told the host's reason", until(lambda: any(
        "Permission denied: alice denied this: not now" in json.dumps(r["msg"]) for r in stream_log() if r.get("dir") == "out"), 10))
    check("the next request comes", until(lambda: ask_id("view1", MARK["A2"]), 10), str(events("view1")[-3:]))
    r2 = ask_id("view1", MARK["A2"])
    time.sleep(1)  # a request shown less than 700 ms ago cannot be answered
    type_into("view1", f":allow {r2}")
    check("alice's :allow allows it once, and the command runs", until(lambda: answered("view1", r2, "allowed")
                                                                     and ev("view1", "tool_done",
                                                                            output=has(MARK["A2"])), 10),
          str(events("view1")[-4:]))
    check("bob sees the answer and the output, not a button", until(lambda: answered("bob1", r2, "allowed", "live")
                                                                     and ev("bob1", "tool_done", "live",
                                                                            output=has(MARK["A2"])), 10))

    # Driving: bob, direct. Then a take-back during his turn.
    out = one_shot("alice", ["pass", "bob", "--direct", "--for", "30m"])
    check("alice passes to bob in the window", "drives" in out, out)
    check("bob drives now (direct)", until(lambda: info("view1").get("driver") == "bob", 20), out)
    check("bob's view says so", until(lambda: bob_drives("bob1"), 20), text_of(out_of("bob1"))[-600:])
    type_into("bob1", f":p {MARK['D1']}")
    check("bob's prompt goes in by itself, in a huddle-drive frame", until(lambda: stream_in(MARK["D1"]), 20)
          and '<huddle-drive from=\\"bob\\"' in json.dumps(stream_in(MARK["D1"])[0]), str(stream_log()[-3:]))
    t = (ev("view1", "turn_started", text=has(MARK["D1"])) or [{}])[0]
    check("alice's view says the turn is bob's", t.get("source") == "guest" and t.get("by") == "bob", str(t))
    check("bob's turn ends", until(lambda: ev("view1", "turn_ended", how="done") and info("view1").get("running")
                                   is None, 20))
    # History: each side keeps the turns of the live session, the host with who answered each request.
    def kept(who):
        try:
            return json.loads(cli(who, "history", "view", "--session", S)).get("detail") or {}
        except ValueError:
            return {}
    def turns_by(who):
        return [(t["turn"]["source"], t["turn"].get("by")) for t in kept(who).get("turns", [])]
    check("alice's history keeps the live turns as host, with who answered", until(
        lambda: {("host", "alice"), ("guest", "bob")} <= set(turns_by("alice")), 20)
        and kept("alice").get("role") == "host"
        and any(r.get("by") == "alice" and r.get("outcome") in ("denied", "allowed")
                for t in kept("alice")["turns"] for r in t["requests"]), json.dumps(kept("alice"))[:1500])
    check("bob's history keeps them as guest, without lines (alice's files are on her machine)", until(
        lambda: ("guest", "bob") in turns_by("bob"), 20) and kept("bob").get("role") == "guest"
        and all(t["turn"]["lines"] == "remote" for t in kept("bob")["turns"]), json.dumps(kept("bob"))[:1500])
    flag = os.path.join(REPO, "flag-" + MARK["K1"])
    type_into("bob1", f":p RUN: sleep 4 && touch {flag}")
    check("bob's turn asks to run a command; alice allows it", until(lambda: ask_id("view1", "sleep 4"), 20))
    time.sleep(1)
    type_into("view1", f":allow {ask_id('view1', 'sleep 4')}")
    check("the command runs", until(lambda: answered("view1", ask_id("view1", "sleep 4"), "allowed"), 10))
    type_into("bob1", f":p {MARK['D2']}")
    time.sleep(1)
    out = cli("alice", "take")
    check("alice takes back while bob's turn runs", "back" in out.lower() or "drive" in out.lower(), out)
    check("bob's turn is stopped", until(lambda: turn_ended("view1", "interrupted"), 10), str(events("view1")[-4:]))
    time.sleep(5)
    check("its command was killed: the file was never made", not os.path.exists(flag))
    check("bob's waiting prompt never reached the session", not stream_in(MARK["D2"]))
    check("bob's view says he no longer drives", until(lambda: info("bob1", "live").get("driver") is None, 10))

    # The host's daemon killed while a request waits.
    type_into("view1", f"RUN: echo late {MARK['X1']}")
    check("a request waits", until(lambda: ask_id("view1", MARK["X1"]), 15))
    pid_before = stream_pid_alive()
    dp = daemon_pid("alice")
    check("alice's daemon is found", dp is not None)
    os.kill(dp, signal.SIGKILL)
    check("the agent's input closes: its waiting request fails and it exits",
          until(lambda: stream_pid_alive() is None, 30) and any(
              "Stream closed" in json.dumps(r["msg"]) for r in stream_log() if r.get("dir") == "out"),
          str(stream_log()[-4:]))
    check("the command it asked for never ran", not any(f"late {MARK['X1']}" in json.dumps(r["msg"])
                                                        and r["msg"].get("type") == "user"
                                                        and "Stream closed" not in json.dumps(r["msg"])
                                                        and "tool_result" in json.dumps(r["msg"])
                                                        for r in stream_log() if r.get("dir") == "out"))
    stop("view1")
    restart("alice")
    out = cli("alice", "live", "status")
    check("the restarted daemon says the live session ended when Huddle stopped, and how to reopen it",
          ("ended when Huddle stopped" in out or "is gone" in out) and f"claude --resume {CLAUDE_ID}" in out, out)
    check("bob is told to join again", until(lambda: "join again" in text_of(out_of("bob1")), 30),
          text_of(out_of("bob1"))[-600:])
    stop("bob1")

    # Batch 2: the link going while bob drives, a stale epoch, and the agent killed.
    start("view2", "alice", ["live", S, "--json"])
    check("batch 2: alice starts it again", answer_window("view2")
          and until(lambda: info("view2").get("state") is not None, 30), text_of(out_of("view2"))[-800:])
    start("bob2", "bob", ["join-session", f"alice/{S}", "--json"])
    check("bob joins", until(lambda: info("bob2", "live").get("host") == "alice", 45), text_of(out_of("bob2"))[-800:])
    out = one_shot("alice", ["pass", "bob", "--direct", "--for", "30m"])
    check("alice passes to bob", "drives" in out and until(lambda: info("view2").get("driver") == "bob", 20), out)
    flag2 = os.path.join(REPO, "flag-" + MARK["L1"])
    check("bob's view says he drives", until(lambda: bob_drives("bob2"), 20))
    type_into("bob2", f":p RUN: sleep 6 && touch {flag2}")
    check("bob's turn asks to run a command; alice allows it", until(lambda: ask_id("view2", flag2), 20))
    time.sleep(1)
    type_into("view2", f":allow {ask_id('view2', flag2)}")
    check("the command runs", until(lambda: answered("view2", ask_id("view2", flag2), "allowed"), 10))
    mark = last_seq("view2")
    cli("bob", "stop")
    check("bob's daemon stopping gives the driver right back to alice", until(
        lambda: info("view2").get("driver") is None and ev("view2", "info"), 20), str(events("view2")[-4:]))
    check("and stops his turn", until(lambda: turn_ended("view2", "interrupted", after=mark), 15),
          str(events("view2")[-4:]))
    time.sleep(7)
    check("its command was killed: the file was never made", not os.path.exists(flag2))
    stop("bob2")
    restart("bob", HUDDLE_TEST_STALE_EPOCH="1")
    start("bob3", "bob", ["join-session", f"alice/{S}", "--json"])
    check("bob joins again", until(lambda: info("bob3", "live").get("host") == "alice", 45),
          text_of(out_of("bob3"))[-800:])
    out = one_shot("alice", ["pass", "bob", "--direct"])
    check("alice passes to bob again", "drives" in out
          and until(lambda: info("view2").get("driver") == "bob", 20), out)
    check("bob's view says he drives", until(lambda: bob_drives("bob3"), 20))
    type_into("bob3", f":p {MARK['E1']}")
    check("a prompt signed for an earlier epoch is refused", until(lambda: any(
        r.get("kind") == "receipt" and r.get("state") == "refused" and "driver right changed" in (r.get("text") or "")
        + (r.get("note") or "") for r in rows("bob3", "row")), 20),
        text_of(out_of("bob3"))[-800:])
    time.sleep(1)
    check("and never reaches the session", not stream_in(MARK["E1"]))
    out = cli("alice", "take", "--revoke")
    check("huddle take --revoke while bob drives and no turn runs", "revoke" in out.lower(), out)
    check("alice drives", until(lambda: info("view2").get("driver") is None, 10))
    pid = stream_pid_alive()
    check("the agent's pid is in its registry entry", pid is not None)
    os.kill(pid, signal.SIGKILL)
    check("the agent killed: the live session ends with its exit code, and how to reopen it",
          until(lambda: ev("view2", "ended", why=has("exited")), 20)
          and f"claude --resume {CLAUDE_ID}" in json.dumps(ev("view2", "ended")), str(events("view2")[-3:]))
    check("bob's view says it ended", until(lambda: ev("bob3", "ended", "live"), 20), str(events("bob3", "live")[-3:]))
    check("the guest's copy of the end carries no reopen command (a path of alice's)",
          all("reopen" not in x for x in ev("bob3", "ended", "live")), str(ev("bob3", "ended", "live")))
    stop("view2")
    stop("bob3")

    # Batch 3: a grant that ends during bob's turn; an older guest; no host view.
    restart("bob")
    restart("alice", HUDDLE_TEST_LIVE_GRACE_MS="2000", HUDDLE_TEST_LIVE_END_MS="6000")
    start("view3", "alice", ["live", S, "--json"])
    check("batch 3: alice starts it again", answer_window("view3")
          and until(lambda: info("view3").get("state") is not None, 30), text_of(out_of("view3"))[-800:])
    start("bob4", "bob", ["join-session", f"alice/{S}", "--json"])
    check("bob joins", until(lambda: info("bob4", "live").get("host") == "alice", 45), text_of(out_of("bob4"))[-800:])
    out = one_shot("alice", ["pass", "bob", "--direct", "--for", "1m"])
    check("alice passes to bob under a 1-minute drive grant", "drives" in out
          and until(lambda: info("view3").get("driver") == "bob", 20), out)
    passed_at = time.time()
    flag3 = os.path.join(REPO, "flag-" + MARK["G1"])
    check("bob's view says he drives", until(lambda: bob_drives("bob4"), 20))
    type_into("bob4", f":p RUN: sleep 100 && touch {flag3}")
    check("bob's turn asks to run a long command; alice allows it", until(lambda: ask_id("view3", flag3), 20))
    time.sleep(1)
    type_into("view3", f":allow {ask_id('view3', flag3)}")
    check("the command runs", until(lambda: answered("view3", ask_id("view3", flag3), "allowed"), 10))
    mark = last_seq("view3")
    check("when the grant ends the driver right comes back and his turn is stopped", until(
        lambda: info("view3").get("driver") is None and turn_ended("view3", "interrupted", after=mark), 90),
        str(events("view3")[-4:]))
    print(f"   the turn stopped {time.time() - passed_at:.1f} s after the pass", flush=True)
    time.sleep(1)
    check("its command was killed: the file was never made", not os.path.exists(flag3))
    stop("bob4")

    # An older guest.
    restart("bob", HUDDLE_TEST_NO_FEATURE="live-v1")
    tap_mark = len(tap_lines("alice"))
    start("bob5", "bob", ["join-session", f"alice/{S}", "--json"])
    check("an older guest still joins, as an ordinary joined session", until(
        lambda: any(r.get("joined") for r in rows("bob5", "state")), 45), text_of(out_of("bob5"))[-800:])
    type_into("view3", f"hello again {MARK['O1']}")
    check("alice's turn runs", until(lambda: ev("view3", "turn_ended", how="done") and stream_in(MARK["O1"]), 20))
    time.sleep(3)
    live_to_bob = [x["frame"].get("t") for x in tap_lines("alice")[tap_mark:] if x["peer"] == ids["bob"]
                   and str(x["frame"].get("t", "")).startswith("live_")]
    check("alice's machine sends the older guest no live frame", not live_to_bob, str(live_to_bob))
    check("and its view has no live stream", not rows("bob5", "live"))
    stop("bob5")

    # No host view: the session ends by itself after the (shortened) end time.
    stop("view3")
    check("with no host view the live session ends by itself, and the next view says how to reopen it", until(
        lambda: "no view" in cli("alice", "live", "status").lower() or not stream_pid_alive(), 20)
        and until(lambda: stream_pid_alive() is None, 30), cli("alice", "live", "status"))

    # The wire: live frames went only to bob's machine, and carried no home path.
    frames = [x for x in tap_lines("alice") if str(x["frame"].get("t", "")).startswith("live_")]
    check("alice's live frames went to bob's machine only", frames and {x["peer"] for x in frames} == {ids["bob"]},
          str({x["peer"][:8] for x in frames}))
    check("and carried no home path", not any(home("alice").encode() in x["raw"] for x in frames))
    check("bob's machine sent no live frame but live_stop",
          {x["frame"].get("t") for x in tap_lines("bob") if x["dir"] == "out"
           and str(x["frame"].get("t", "")).startswith("live_")} <= {"live_stop"})
finally:
    for name in list(procs):
        try:
            if name == "open":
                type_into("open", "quit")
            stop(name)
        except Exception as e:  # noqa: BLE001
            print(f"{name} not stopped cleanly: {e}")
    for who in PEOPLE:
        subprocess.run([BIN, "stop"], env=env(who), capture_output=True, timeout=30)
    # A daemon still running after `huddle stop` is a failure, and is killed so that it outlives no run.
    for who in PEOPLE:
        if not until(lambda: daemon_pid(who) is None, 15):
            pid = daemon_pid(who)
            check(f"{who}'s daemon stops", False, f"pid {pid} still runs after huddle stop")
            if pid:
                os.kill(pid, signal.SIGKILL)
    left = stream_pid_alive()
    if left:
        os.kill(left, signal.SIGKILL)
    if not all(results):
        for who in PEOPLE:
            log = os.path.join(H[who], "daemon.log")
            if os.path.exists(log):
                print(f"--- {who} daemon.log (tail)\n" + "".join(open(log, errors="replace").readlines()[-30:]))
        print("--- stream log (tail)\n" + "\n".join(json.dumps(r) for r in stream_log()[-12:]))

passed = bool(results) and all(results)
print(f"\n{sum(results)}/{len(results)} passed in {time.time() - T0:.0f} s")
if not passed:
    print(f"Kept for a look: {D}", flush=True)
elif os.environ.get("HUDDLE_E2E_KEEP") != "1":
    sys.stdout, sys.stderr = sys.__stdout__, sys.__stderr__
    OUTPUT_LOG.close()
    shutil.rmtree(D, ignore_errors=True)
sys.exit(0 if passed else 1)
