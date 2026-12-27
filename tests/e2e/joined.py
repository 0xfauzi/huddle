"""Joined sessions over the real network layer: five machines in one team.

    cargo build && python3 tests/e2e/joined.py

alice (mbp) is the host: she runs `huddle fake-claude-session` (the debug build's stand-in for one Claude Code session,
which never contacts a model) in a git repository that project web lists. bob (xps) and carol (air) are guests with
watch-full grants over that session; dave (mini) is in project web with no grant; erin (box) is in the team but not
in the project. Checks that:
- alice hosts the session with `huddle host --json`, and bob and carol join it with `huddle join-session`;
- dave's and erin's joins fail, and no join_state, guest_receipt or content frame from alice reaches their machines
  (both fail on their own machine before any frame is sent: dave holds no grant, erin's machine never saw the
  session; the host's own refusal of a machine without a grant is in the unit tests, daemon::joined);
- bob's suggestion shows in alice's view with a code, and in nothing of carol's (her view and her tap) nor in the
  session (the fake's log) until alice forwards it;
- the fake running `huddle turn CODE` through its shell mode puts a <huddle-turn from="bob" role="navigator"> frame
  into the session, and bob hears it was forwarded;
- `ignore CODE` in alice's view drops a suggestion and tells bob;
- Claude's reply at the end of the turn reaches bob's view;
- bob's prompt (`:p`) is refused: alice drives;
- with carol's daemon restarted as if it were an older Huddle (`HUDDLE_TEST_NO_FEATURE=joined-v1`), her join fails
  with "older than joined sessions", and alice's machine sends her no joined-session frame.
Then driving (carol's daemon back as it was):
- `huddle pass bob --direct --for 30m`, confirmed in the window, makes bob the driver; his `:p RUN: echo one` goes
  into the session by itself as a <huddle-drive from="bob" ... verified> frame, and its RUN line runs;
- carol's `:p` is refused: bob drives;
- `huddle take` while alice's own three-step turn runs, with a prompt of bob's waiting for the session to be idle: the
  turn halts before its third step, bob's prompt never reaches the session, and take says 1 waiting prompt dropped;
- after that halt (no Stop hook follows it, as in real Claude Code), a new direct pass lets bob's next prompt in at once,
  in a frame that says alice made him the driver since, and its prompt hook tells the model so;
- after a second take, a prompt alice types does not clear the halt (a cron's turn would look the same to the hook):
  its tool call is halted; `huddle resume` clears it, and her next prompt's tool calls run;
- alice's daemon restarting while bob drives tells bob to join again, and the record says why the driver changed;
- forward mode: bob's prompt waits for `! huddle turn CODE`; after `huddle take --revoke` a waiting prompt's code fails;
- a pass under a 1-minute drive grant ends by itself when the grant does (about 65 seconds);
- passing to carol while bob drives shuts bob out; stopping bob's daemon while he drives returns the right (bob left);
- alice's and bob's exported records verify with `huddle approvals verify --witness --guest`, and cutting a guest turn
  row out of alice's fails it, the witness naming the turn bob was told was released;
- dave's and erin's taps hold no joined-session frame or content from alice, carol's never holds bob's ignored
  suggestion nor his dropped prompt, and alice's machine sends joined-session frames only to machines whose last
  presence announced joined-v1.
And `huddle statusline` (Claude Code's status line), fed the session's JSON as Claude Code would: it says the daemon
sees the session, who joined, who drives and when it is halted, never echoes the JSON's name, path or prompt fields,
prints nothing for input that is not Claude Code's, says so when no daemon runs, and exits 0 each time; its run time is
printed (min, median, max, n).
The confirmation window is the debug build's stand-in (`HUDDLE_CONFIRM_BIN`), as in grants.py. A daemon opens at most
3 windows in 10 minutes, a count it keeps in memory: alice's daemon is restarted between batches of windows. Finds the
others on the local network, so it needs no internet.
"""
import json, os, pty, re, select, shutil, subprocess, sys, tempfile, time, uuid

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-joined-")
PEOPLE = {"alice": "mbp", "bob": "xps", "carol": "air", "dave": "mini", "erin": "box"}
H = {who: os.path.join(D, who) for who in PEOPLE}
TAP = {who: os.path.join(D, f"{who}.tap") for who in PEOPLE}
FAKE_BIN = os.path.join(D, "bin")
REPO = os.path.join(D, "work", "web")
FAKE_LOG = os.path.join(D, "fake-claude.log")
CLAUDE_ID = str(uuid.uuid4())
HALT_TAIL = (", so this turn was ended here. Until the host lets it use tools again on Huddle's page (or runs "
             "`huddle resume`) or passes the driver right again, each tool call ends the turn the same way.")
MARK = {k: "hdlmark" + uuid.uuid4().hex[:12]
        for k in ("S1", "S2", "P1", "D1", "D2", "D3", "F1", "F2", "C1", "B1", "A1", "A2")}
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


# D is removed when every check passes (unless HUDDLE_E2E_KEEP=1). On a failure it is kept whole, so the failure can be looked into afterwards:
# output.log (all this script printed), each machine's folder with its full daemon.log, the wire taps.
OUTPUT_LOG = open(os.path.join(D, "output.log"), "w")
sys.stdout = Tee(sys.__stdout__, OUTPUT_LOG)
sys.stderr = Tee(sys.__stderr__, OUTPUT_LOG)
print(f"Working folder (kept if a check fails): {D}", flush=True)


def check(name, ok, detail=""):
    ok = bool(ok)
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}: {name}" + ("" if ok else f"\n      {detail}"), flush=True)


def home(who):
    return os.path.join(D, "home-" + who)


def env(who, **extra):
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE", "TINCAN", "CURSOR", "GEMINI", "COPILOT")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish)}
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=PEOPLE[who], HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HOME=home(who), PATH=FAKE_BIN + os.pathsep + os.environ["PATH"],
             CLAUDE_CONFIG_DIR=os.path.join(home(who), ".claude"), DO_NOT_TRACK="1", TERM="xterm",
             HUDDLE_WIRE_TAP=TAP[who], HUDDLE_CONFIRM_BIN=os.path.join(FAKE_BIN, "fake-confirm"),
             HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json")
    e.update(extra)
    return e


def cli(who, *args, cwd=None, **extra):
    r = subprocess.run([BIN, *args], env=env(who, **extra), capture_output=True, text=True, timeout=180, cwd=cwd,
                       stdin=subprocess.DEVNULL)
    return (r.stdout + r.stderr).strip()


def in_terminal(who, args, answer=None):
    """Runs the CLI on a terminal; once it shows the code for the window, the person answers with `answer(code)`."""
    pid, fd = pty.fork()
    if pid == 0:
        os.execve(BIN, [BIN, *args], env(who))
    out, answered, end = b"", False, time.time() + 170
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.5)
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


def until(what, limit=45, step=0.5):
    end = time.time() + limit
    while time.time() < end:
        if what():
            return True
        time.sleep(step)
    return what()


def connected():
    return all(sum(1 for x in team(w).get("members", []) if x.get("online")) == 5 for w in PEOPLE)


def restart(who, **extra):
    """A daemon's window count is kept in memory: a fresh daemon starts from none."""
    cli(who, "stop")
    time.sleep(1)
    cli(who, "team", **extra)
    check(f"{who}'s daemon is back{' with ' + str(extra) if extra else ''} and connected", until(connected, 90),
          cli(who, "team"))


def tap_lines(who):
    if not os.path.exists(TAP[who]):
        return []
    lines = []
    with open(TAP[who], "rb") as f:
        for raw in f:
            try:
                x = json.loads(raw)
                x["raw"] = raw
                lines.append(x)
            except ValueError:
                lines.append({"dir": "?", "peer": "?", "frame": {"t": "unreadable"}, "raw": raw})
    return lines


def json_lines(path):
    rows = []
    if not os.path.exists(path):
        return rows
    for line in open(path, errors="replace").read().splitlines():
        try:
            rows.append(json.loads(line))
        except ValueError:
            pass
    return rows


def text_of(path):
    return open(path, errors="replace").read() if os.path.exists(path) else ""


def start(name, who, args, **extra):
    """A long-running CLI of `who`'s, its stdin a pipe and its output in a file."""
    out = os.path.join(D, f"{name}.out")
    f = open(out, "w")
    p = subprocess.Popen([BIN, *args], env=env(who, **extra), stdin=subprocess.PIPE, stdout=f,
                         stderr=subprocess.STDOUT, cwd=REPO)
    procs[name] = (p, f, out)
    return out


def type_into(name, line):
    p = procs[name][0]
    p.stdin.write((line + "\n").encode())
    p.stdin.flush()


def stop(name):
    p, f, _ = procs.pop(name)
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
    f.close()


def rows(name, kind=None):
    out = procs[name][2] if name in procs else os.path.join(D, f"{name}.out")
    return [r for r in json_lines(out) if kind is None or r.get("type") == kind]


def fake_log():
    return json_lines(FAKE_LOG)


SECRET = "hdlsecret" + uuid.uuid4().hex[:12]
STATUS_MS = []


def statusline(who="alice", session=None, raw=None, **extra):
    """`huddle statusline` as Claude Code runs it: the session's JSON on stdin. Its exit code and output."""
    payload = raw if raw is not None else json.dumps({
        "session_id": session or CLAUDE_ID, "session_name": SECRET, "cwd": os.path.join(REPO, SECRET),
        "transcript_path": os.path.join(D, SECRET + ".jsonl"), "prompt": SECRET,
        "workspace": {"current_dir": REPO, "project_dir": REPO}, "model": {"id": "m", "display_name": "M"}})
    t = time.monotonic()
    r = subprocess.run([BIN, "statusline"], env=env(who, **extra), input=payload, capture_output=True, text=True,
                       timeout=30, cwd=REPO)
    STATUS_MS.append((time.monotonic() - t) * 1000)
    return r.returncode, r.stdout + r.stderr


def status_is(want):
    """Whether alice's status line says exactly `want`, exits 0, and holds nothing of the JSON's private fields."""
    code, out = statusline()
    return code == 0 and out.strip() == want and SECRET not in out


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

try:
    out = cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json")
    link = json.loads(out)["link"]
    for who in ("bob", "carol", "dave", "erin"):
        out = cli(who, "join", link, "--as", who, "--no-setup")
        check(f"{who} joins the team", who in cli(who, "team"), out)
    check("the five machines are connected", until(connected, 120), cli("alice", "team"))
    ids = {w: team(w).get("endpoint", "") for w in PEOPLE}
    check("each machine's full id is known", all(len(i) == 64 for i in ids.values()), str(ids))

    os.makedirs(REPO)
    for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/web.git"]):
        subprocess.run(["git", "-C", REPO, *args], check=True, capture_output=True)
    out = cli("alice", "project", "create", "web", cwd=REPO)
    for who in ("bob", "carol", "dave"):
        out += cli("alice", "project", "add", "web", who)
    check("alice creates project web and adds bob, carol and dave", "alice, bob, carol, dave" in out, out)

    # alice's session: the stand-in for Claude Code.
    start("fake", "alice", ["fake-claude-session", "--session-id", CLAUDE_ID, "--cwd", REPO, "--log", FAKE_LOG,
                            "--step-ms", "1500"])
    check("the fake session starts", until(lambda: any("started" in r for r in fake_log()), 30), text_of(FAKE_LOG))

    def own_session():
        rows_ = [r for r in json_lines_text(cli("alice", "watch", "--once", "--json"))
                 if r.get("type") == "event" and r.get("agent") == "claude-code"]
        return rows_[0]["session"] if rows_ else None

    def json_lines_text(text):
        out_ = []
        for line in text.splitlines():
            try:
                out_.append(json.loads(line))
            except ValueError:
                pass
        return out_
    S = [None]
    check("alice's watch gives the session's id", until(lambda: S.__setitem__(0, own_session()) or S[0], 30), "")
    S = S[0] or "?"
    check("statusline: alice's daemon sees the session", until(lambda: status_is("huddle: on | bob, carol and dave online"), 20), str(statusline()))
    code, out = statusline(session=str(uuid.uuid4()))
    check("statusline: a session no hook has named", code == 0 and out.strip() == "huddle: does not see this session yet | bob, carol and dave online",
          out)
    for raw in ("", "not json", '{"session_id": "../../x"}', '{"session_id": 7}'):
        code, out = statusline(raw=raw)
        check(f"statusline: prints nothing and exits 0 for {raw!r}", code == 0 and out == "", out)
    code, out = statusline(HUDDLE_HOME=os.path.join(D, "nobody"))
    check("statusline: with no daemon it says so, starts none, and exits 0",
          code == 0 and out.strip() == "huddle: not running (huddle doctor says why)"
          and not os.path.exists(os.path.join(D, "nobody")), out)
    STATUS_MS.clear()
    for _ in range(30):
        statusline()
    timing = sorted(STATUS_MS)
    print(f"statusline run time, healthy, ms: min {timing[0]:.1f}, median {timing[len(timing) // 2]:.1f}, "
          f"max {timing[-1]:.1f}, n {len(timing)}", flush=True)
    reg = os.path.join(home("alice"), ".claude", "sessions")
    check("the fake is in Claude Code's session registry with a messaging socket",
          any(json.load(open(os.path.join(reg, n))).get("sessionId") == CLAUDE_ID for n in os.listdir(reg)),
          str(os.listdir(reg)))
    for who in ("bob", "dave"):
        check(f"{who}'s machine has seen the session's events",
              until(lambda: S in cli(who, "watch", "--once", "--json"), 30))

    # Keys verified in the window, then the grants.
    for who in ("bob", "carol"):
        out = in_terminal("alice", ["verify", who], lambda code: "confirm\n" + code)
        check(f"alice verifies {who} in the window", f"Verified {who}'s 1 machine" in out, out)
    restart("alice")
    grants = {}
    for who in ("bob", "carol"):
        out = in_terminal("alice", ["grant", who, "watch-full", "--session", S, "--for", "1h"],
                          lambda code: "confirm\n" + code)
        m = re.search(r"\(grant ([0-9A-Z]{26})\)", out)
        grants[who] = m.group(1) if m else None
        check(f"alice gives {who} watch-full over the session", grants[who] is not None, out)

    def holds(who):
        try:
            return any(g["id"] == grants[who] and g["state"] == "live" for g in json.loads(cli(who, "grants", "--json")))
        except ValueError:
            return False
    check("bob's and carol's machines hold them", until(lambda: holds("bob") and holds("carol"), 30))
    restart("alice")

    # Hosting and joining.
    out = cli("alice", "host", S, AI_AGENT="some-agent")
    check("huddle host refuses in an agent's shell",
          "Hosting shows teammates' prompts and their codes" in out, out)
    start("host", "alice", ["host", S, "--json"])
    check("alice hosts the session",
          until(lambda: any(r.get("session") == S for r in rows("host", "state")), 30), text_of(procs["host"][2]))
    start("bob", "bob", ["join-session", f"alice/{S}", "--json"])
    start("carol", "carol", ["join-session", f"alice/{S}", "--json"])

    def guests():
        st = [r for r in rows("host", "state") if r.get("session") == S]
        return sorted(g["person"] for g in st[-1].get("guests", [])) if st else []
    check("bob and carol are in: alice's view lists them", until(lambda: guests() == ["bob", "carol"], 45),
          text_of(procs["host"][2]))
    until(lambda: any(r.get("joined") for r in rows("bob", "state")), 20)
    joined = [r for r in rows("bob", "state") if r.get("joined")]
    check("bob's view says he joined as navigator, alice driving",
          joined and joined[0]["you"] == "navigator" and joined[0]["driver"] is None and joined[0]["host"] == "alice",
          text_of(procs["bob"][2]))
    mark = {w: len(tap_lines(w)) for w in ("dave", "erin")}
    out = cli("dave", "join-session", f"alice/{S}", "--json")
    check("dave's join fails: no live watch-full grant", "You hold no live watch-full grant from alice" in out, out)
    out = cli("erin", "join-session", f"alice/{S}", "--json")
    check("erin's join fails: her machine has seen no such session", "has seen no session of alice's" in out, out)
    time.sleep(3)
    for who in ("dave", "erin"):
        bad = [x["frame"].get("t") for x in tap_lines(who) if x["dir"] == "in" and x["peer"] == ids["alice"]
               and x["frame"].get("t") in ("join_state", "guest_receipt", "content")]
        check(f"{who}'s tap holds no join_state, guest_receipt or content frame from alice", not bad, str(bad))

    # A suggestion: alice sees it with a code; carol and the session do not.
    type_into("bob", f"look at the failing test {MARK['S1']}")

    def suggestion(marker):
        for r in rows("host", "row"):
            if r.get("kind") == "suggestion" and marker in (r.get("text") or ""):
                return r
        return None
    check("bob's suggestion shows in alice's view, with a code and bob's name",
          until(lambda: suggestion(MARK["S1"]) is not None, 30), text_of(procs["host"][2]))
    s1 = suggestion(MARK["S1"]) or {}
    code1 = s1.get("code") or "?"
    check("the code is four characters", re.fullmatch(r"[A-Z2-9]{4}", code1) is not None and s1.get("person") == "bob",
          str(s1))
    check("bob hears it is waiting for alice", until(lambda: any(
        r.get("kind") == "receipt" and r.get("state") == "queued" for r in rows("bob", "row")), 20),
        text_of(procs["bob"][2]))
    time.sleep(2)
    check("the suggestion is in nothing of carol's: her view and her tap",
          MARK["S1"] not in text_of(procs["carol"][2])
          and not any(MARK["S1"].encode() in x["raw"] for x in tap_lines("carol")))
    check("nor in the session before alice forwards it", MARK["S1"] not in text_of(FAKE_LOG))
    on_wire = [(x["dir"], x["frame"].get("t"), x["peer"][:8]) for x in tap_lines("alice") if MARK["S1"].encode() in x["raw"]]
    check("in alice's tap it is only in guest_send frames from bob's machine",
          on_wire and all(d == "in" and t == "guest_send" and p == ids["bob"][:8] for d, t, p in on_wire), str(on_wire))

    # alice forwards it from the session's shell mode.
    type_into("fake", f"shell {BIN} turn {code1}")

    def forwarded():
        return [r for r in fake_log() if r.get("source") == "shell" and MARK["S1"] in (r.get("text") or "")]
    check("the fake's shell turn puts bob's suggestion into the session",
          until(lambda: forwarded(), 30), text_of(FAKE_LOG))
    t = (forwarded() or [{}])[0].get("text", "")
    check("in a huddle-turn frame naming bob as navigator and alice as host",
          t.startswith('<huddle-turn from="bob" role="navigator" host="alice" id="') and "</huddle-turn>" in t
          and "alice forwarded it into this conversation by running `huddle turn`" in t, t)
    check("bob hears alice forwarded it", until(lambda: any(
        r.get("kind") == "receipt" and r.get("state") == "released" for r in rows("bob", "row")), 20),
        text_of(procs["bob"][2]))
    out = cli("alice", "turn", code1)
    check("the code works once", "No waiting suggestion or prompt has code" in out, out)

    # Claude's reply at the end of that turn reaches bob's view.
    def replied():
        return [r for r in rows("bob", "content") if (r.get("reply") or "").startswith("fake reply to: <huddle-turn")]
    check("Claude's reply reaches bob's view", until(lambda: replied(), 30),
          str(rows("bob", "content")[-3:]))
    check("and only as a reply: the stop row carries nothing else",
          all(r.get("prompt") is None and r.get("output") is None for r in replied()), str(replied()))

    # ignore drops a suggestion and tells bob.
    type_into("bob", f":s another idea {MARK['S2']}")
    check("bob's second suggestion shows in alice's view", until(lambda: suggestion(MARK["S2"]) is not None, 30))
    code2 = (suggestion(MARK["S2"]) or {}).get("code") or "?"
    type_into("host", f"ignore {code2}")
    check("ignore tells bob", until(lambda: any(
        r.get("kind") == "receipt" and r.get("state") == "ignored" for r in rows("bob", "row")), 20),
        text_of(procs["bob"][2]))
    time.sleep(2)
    check("and the ignored suggestion never reaches the session", MARK["S2"] not in text_of(FAKE_LOG))

    # bob may not drive: alice does.
    type_into("bob", f":p run the tests {MARK['P1']}")
    check("bob's prompt is refused: he is not the driver", until(lambda: any(
        "You are not the driver: alice drives" in (r.get("error") or "") for r in rows("bob", "error")), 20),
        text_of(procs["bob"][2]))
    check("and goes nowhere", MARK["P1"] not in text_of(FAKE_LOG)
          and not any(MARK["P1"].encode() in x["raw"] for x in tap_lines("bob")))

    # carol as an older Huddle: her machine neither announces nor sends joined-session frames.
    stop("carol")
    restart("carol", HUDDLE_TEST_NO_FEATURE="joined-v1")
    time.sleep(3)
    mark = len(tap_lines("alice"))
    out = cli("carol", "join-session", f"alice/{S}", "--json", HUDDLE_TEST_NO_FEATURE="joined-v1")
    # said in the page's words since 40d56f9: the link is what is missing, an old Huddle the rarer case, said last
    check("carol's join fails: older than joined sessions", "cannot be reached now" in out
          and "may be too old to share a live session" in out, out)
    time.sleep(3)
    joined_t = ("join_ask", "join_state", "join_leave", "guest_send", "guest_receipt")
    to_carol = [x["frame"].get("t") for x in tap_lines("alice")[mark:] if x["peer"] == ids["carol"]
                and x["frame"].get("t") in joined_t]
    check("alice's tap holds no joined-session frame to or from carol since", not to_carol, str(to_carol))
    pres = [x for x in tap_lines("alice") if x["dir"] == "in" and x["peer"] == ids["carol"]
            and x["frame"].get("t") == "presence"]
    check("carol's presence no longer announces joined-v1",
          pres and "joined-v1" not in pres[-1]["frame"]["presence"].get("features", []), str(pres[-1:]))

    # Hosting ends with alice's view: bob is told.
    stop("host")
    check("bob's view says alice stopped hosting", until(lambda: any(
        r.get("joined") is False and "stopped hosting" in (r.get("why") or "") for r in rows("bob", "state")), 30),
        text_of(procs["bob"][2]))
    stop("bob")

    # Driving. carol's daemon is as it was again, and alice's starts from no windows.
    restart("carol")
    restart("alice")
    tap_mark = {w: len(tap_lines(w)) for w in PEOPLE}

    def host_rows(name, kind=None):
        return [r for r in rows(name, "row") if kind is None or r.get("kind") == kind]

    def view(name):
        st = rows(name, "state")
        return st[-1] if st else {}

    def join(name, who):
        start(name, who, ["join-session", f"alice/{S}", "--json"])
        return until(lambda: view(name).get("joined") is True, 45)

    def hosting(name, *guests_):
        start(name, "alice", ["host", S, "--json"])
        ok = until(lambda: any(r.get("session") == S for r in rows(name, "state")), 30)
        for g in guests_:
            ok = join(f"{name}-{g}", g) and ok
        time.sleep(3)
        st = [r for r in rows(name, "state") if r.get("session") == S]
        return ok and st and sorted(g["person"] for g in st[-1].get("guests", [])) == sorted(guests_)

    def pass_to(who, *args):
        return in_terminal("alice", ["pass", who, *args], lambda code: "confirm\n" + code)

    def receipts_for(name, marker):
        sent_ = [r for r in rows(name, "row") if r.get("kind") == "prompt" and marker in (r.get("text") or "")]
        ids_ = {r.get("code") for r in sent_}
        return [r for r in rows(name, "row") if r.get("kind") == "receipt" and r.get("code") in ids_]

    def errors(name):
        return [r.get("error") or "" for r in rows(name, "error")]

    check("batch 1: alice hosts, bob and carol join", hosting("h1", "bob", "carol"), text_of(os.path.join(D, "h1.out")))
    check("statusline: who joined, and that alice drives", until(
        lambda: status_is("huddle: on | bob, carol and dave online | bob, carol joined | you drive"), 20), str(statusline()))
    out = pass_to("bob", "--direct", "--for", "30m")
    m = re.search(r"bob drives .+? now \(direct\), under drive grant ([0-9A-Z]{26})", out)
    check("1. alice makes bob the driver, direct, in the window", m is not None, out)
    drive30 = m.group(1) if m else "?"
    check("bob's view says he drives, direct", until(lambda: view("h1-bob").get("you") == "driver"
                                                     and view("h1-bob").get("mode") == "direct", 20), str(view("h1-bob")))

    check("statusline: bob drives, direct", until(
        lambda: status_is("huddle: on | bob, carol and dave online | bob, carol joined | bob drives (direct)"), 20), str(statusline()))

    # 2. bob's prompt goes in by itself.
    type_into("h1-bob", f":p RUN: echo one {MARK['D1']}")

    def inbox_turn(marker):
        return [r for r in fake_log() if r.get("source") == "inbox" and marker in (r.get("text") or "")]
    check("2. bob's prompt reaches the session through its inbox", until(lambda: inbox_turn(MARK["D1"]), 30),
          text_of(FAKE_LOG)[-2000:])
    t = (inbox_turn(MARK["D1"]) or [{}])[0].get("text", "")
    check("in a huddle-drive frame naming bob, alice and the epoch, marked verified",
          re.match(r'<huddle-drive from="bob" host="alice" id="[0-9A-Z]{26}" epoch="\d+" verified>\n', t) is not None
          and "</huddle-drive>\nbob is the driver of this session" in t, t)
    check("and its RUN line runs as a tool call", until(lambda: any(
        r.get("command") == f"echo one {MARK['D1']}" for r in fake_log()), 20), text_of(FAKE_LOG)[-2000:])
    check("bob hears it went in", until(lambda: any(r.get("state") == "released" for r in receipts_for("h1-bob", MARK["D1"])), 20),
          str(rows("h1-bob", "row")[-5:]))

    # 3. carol is not the driver.
    type_into("h1-carol", f":p rm -rf / {MARK['C1']}")
    check("3. carol's prompt is refused: bob drives", until(lambda: any(
        "You are not the driver: bob drives" in e for e in errors("h1-carol")), 20), text_of(os.path.join(D, "h1-carol.out")))
    time.sleep(2)
    check("and goes nowhere", MARK["C1"] not in text_of(FAKE_LOG))

    # 4. take-back while alice's own turn runs, with bob's next prompt waiting for the session to be idle.
    type_into("fake", "type RUN: a\\nRUN: b\\nRUN: c")
    check("alice's own three-step turn starts", until(lambda: any(
        r.get("source") == "typed" and (r.get("text") or "").startswith("RUN: a") for r in fake_log()), 20))
    time.sleep(0.4)
    type_into("h1-bob", f":p RUN: echo two {MARK['D2']}")
    check("bob's second prompt waits for the session to be idle", until(lambda: any(
        r.get("state") == "queued" for r in receipts_for("h1-bob", MARK["D2"])), 20), str(rows("h1-bob", "row")[-5:]))
    out = cli("alice", "take")
    check("4. huddle take needs no window and drops the waiting prompt",
          re.search(r"You drive .+? again: bob can no longer send prompts into it\. One waiting prompt was dropped\.", out)
          is not None, out)
    check("and says the running turn ends after its next tool call", "ends after its next tool call" in out, out)
    check("the turn halts with Huddle's reason", until(lambda: any(
        r.get("halted") == "Huddle: alice took back the driver right" + HALT_TAIL for r in fake_log()), 30),
        text_of(FAKE_LOG)[-2000:])
    check("before its third step", not any(r.get("command") == "c" for r in fake_log()), text_of(FAKE_LOG)[-2000:])
    check("bob hears his prompt was not sent", until(lambda: any(
        r.get("state") == "dropped" and "took back the driver right: it was not sent" in (r.get("note") or "")
        for r in receipts_for("h1-bob", MARK["D2"])), 20), str(rows("h1-bob", "row")[-5:]))
    time.sleep(4)
    check("and it never reaches the session", MARK["D2"] not in text_of(FAKE_LOG))
    check("bob's view says alice drives", until(lambda: view("h1-bob").get("you") == "navigator", 20),
          str(view("h1-bob")))

    # 4b. As a real Claude Code 2.1.353 session did: no Stop hook after the halt. alice passes the right again; bob's
    # prompt goes in without waiting for a prompt of alice's, and its frame says the right was passed again.
    out = pass_to("bob", "--direct")
    check("4b. alice passes to bob again, direct, after the halt", re.search(r"bob drives .+? now \(direct\)", out)
          is not None, out)
    check("bob's view says he drives again", until(lambda: view("h1-bob").get("you") == "driver", 20))
    type_into("h1-bob", f":p RUN: echo three {MARK['D3']}")
    check("bob's prompt goes in with no Stop after the halt and no prompt of alice's",
          until(lambda: inbox_turn(MARK["D3"]), 30), text_of(FAKE_LOG)[-2000:])
    t = (inbox_turn(MARK["D3"]) or [{}])[0].get("text", "")
    check("its frame says alice made bob the driver since", "has since made bob the driver: this prompt" in t, t)
    # The fake logs the prompt first, then what its prompt hook added (seen 0.47 s later under CPU load).
    check("and its prompt hook tells the model so, on that prompt", until(lambda: sum(
        1 for r in fake_log() if (r.get("context") or "").startswith("Huddle: alice passed the driver right to bob again")) == 1,
        20), text_of(FAKE_LOG)[-2000:])
    check("and its RUN line runs", until(lambda: any(
        r.get("command") == f"echo three {MARK['D3']}" for r in fake_log()), 20), text_of(FAKE_LOG)[-2000:])
    def ended_after(command):
        log_ = fake_log()
        at = next((i for i, r in enumerate(log_) if r.get("command") == command), None)
        return at is not None and any(r.get("turn_end") for r in log_[at:])
    check("its turn ends", until(lambda: ended_after(f"echo three {MARK['D3']}"), 20), text_of(FAKE_LOG)[-2000:])
    out = cli("alice", "take")
    check("alice takes it back again", "bob can no longer send prompts into it" in out, out)

    check("and says no prompt clears the halt until huddle resume", "Until you run `huddle resume`" in out, out)

    # 4c. No prompt clears a halt: a turn a session cron starts gives the hook the same payload as one alice types.
    halts_before = sum(1 for r in fake_log() if r.get("halted"))
    contexts_before = sum(1 for r in fake_log() if r.get("context"))
    type_into("fake", f"type RUN: echo mine {MARK['A1']}\\nRUN: echo more {MARK['A1']}")
    check("4c. alice's own prompt does not clear the halt: its first tool call is halted", until(lambda: sum(
        1 for r in fake_log() if r.get("halted")) > halts_before, 30), text_of(FAKE_LOG)[-2000:])
    check("before its second step", not any(r.get("command") == f"echo more {MARK['A1']}" for r in fake_log()),
          text_of(FAKE_LOG)[-2000:])
    check("and its prompt hook gives no notice", sum(1 for r in fake_log() if r.get("context")) == contexts_before,
          text_of(FAKE_LOG)[-2000:])
    check("statusline: the halt, and the words to clear it", until(
        lambda: status_is("huddle: on | bob, carol and dave online | bob, carol joined | you drive | halted: run huddle resume"), 20),
        str(statusline()))
    out = cli("alice", "resume")
    check("huddle resume clears it", "runs tool calls again: the halt is cleared" in out, out)
    check("statusline: no halt after huddle resume", until(
        lambda: status_is("huddle: on | bob, carol and dave online | bob, carol joined | you drive"), 20), str(statusline()))
    check("alice's view says so", until(lambda: any(
        r.get("kind") == "halt" and "you resumed" in (r.get("note") or "") for r in host_rows("h1")), 20),
        str(host_rows("h1")[-5:]))
    halts_before = sum(1 for r in fake_log() if r.get("halted"))
    type_into("fake", f"type RUN: echo mine {MARK['A2']}\\nRUN: echo more {MARK['A2']}")
    check("and alice's next prompt runs every tool call", until(lambda: any(
        r.get("command") == f"echo more {MARK['A2']}" for r in fake_log()), 30), text_of(FAKE_LOG)[-2000:])
    check("with no halt", sum(1 for r in fake_log() if r.get("halted")) == halts_before, text_of(FAKE_LOG)[-2000:])

    # 5. bob drives (forward this time) when alice's daemon restarts.
    check("alice's turn ends first (passing waits for the end of a running turn)",
          until(lambda: ended_after(f"echo more {MARK['A2']}"), 20), text_of(FAKE_LOG)[-2000:])
    out = pass_to("bob")
    check("alice passes to bob again, under his live drive grant",
          re.search(rf"bob drives .+? now \(forward\), under drive grant {drive30}", out) is not None, out)
    check("bob's view says he drives", until(lambda: view("h1-bob").get("you") == "driver", 20))
    cli("alice", "stop")
    check("5. alice's daemon stopping tells bob to join again", until(lambda: any(
        r.get("joined") is False and r.get("why") == "alice's machine restarted: join again"
        for r in rows("h1-bob", "state")), 20), text_of(os.path.join(D, "h1-bob.out"))[-1500:])
    for name in ("h1", "h1-bob", "h1-carol"):
        stop(name)
    restart("alice")

    # 6. forward mode, then take --revoke, then a grant that ends by itself.
    check("batch 2: alice hosts, bob joins", hosting("h2", "bob"), text_of(os.path.join(D, "h2.out")))
    out = pass_to("bob")
    check("6. alice passes to bob, forward", re.search(r"bob drives .+? now \(forward\)", out) is not None, out)
    check("bob's view says he drives, forward", until(lambda: view("h2-bob").get("you") == "driver"
                                                      and view("h2-bob").get("mode") == "forward", 20))
    type_into("h2-bob", f":p {MARK['F1']}")

    def waiting_prompt(marker):
        for r in host_rows("h2", "prompt"):
            if marker in (r.get("text") or "") and r.get("code"):
                return r["code"]
        return None
    check("bob's prompt waits in alice's view with a code", until(lambda: waiting_prompt(MARK["F1"]), 20),
          str(host_rows("h2")[-5:]))
    check("and not in the session", MARK["F1"] not in text_of(FAKE_LOG))
    type_into("fake", f"shell {BIN} turn {waiting_prompt(MARK['F1'])}")

    def shell_turn(marker):
        return [r for r in fake_log() if r.get("source") == "shell" and marker in (r.get("text") or "")]
    check("huddle turn sends it in", until(lambda: shell_turn(MARK["F1"]), 30), text_of(FAKE_LOG)[-2000:])
    t = (shell_turn(MARK["F1"]) or [{}])[0].get("text", "")
    check("as a huddle-turn frame naming bob as driver", t.startswith('<huddle-turn from="bob" role="driver" host="alice"'), t)
    type_into("h2-bob", f":p {MARK['F2']}")
    check("bob's next prompt waits", until(lambda: waiting_prompt(MARK["F2"]), 20))
    code2 = waiting_prompt(MARK["F2"]) or "?"
    out = cli("alice", "take", "--revoke")
    check("take --revoke drops it and revokes the drive grant",
          "One waiting prompt was dropped." in out and "evoked" in out, out)
    out = cli("alice", "turn", code2)
    check("its code no longer works", "No waiting suggestion or prompt has code" in out, out)
    grants_ = cli("alice", "grants", "--json")
    check("bob's watch-full grant is untouched",
          any(g["id"] == grants["bob"] and g["state"] == "live" for g in json.loads(grants_)), grants_)

    out = pass_to("bob", "--for", "1m")
    m = re.search(r"under drive grant ([0-9A-Z]{26})", out)
    check("alice passes to bob under a new 1-minute drive grant", m is not None and m.group(1) != drive30, out)
    t0 = time.time()
    check("7. it ends by itself with the grant", until(lambda: any(
        r.get("kind") == "driver" and "drive grant ended" in (r.get("note") or "") for r in host_rows("h2")), 120, 1),
        str(host_rows("h2")[-5:]))
    print(f"      (the driver right came back {time.time() - t0:.0f} s after the pass)")
    check("bob's view says alice drives again", until(lambda: view("h2-bob").get("you") == "navigator", 20),
          str(view("h2-bob")))
    for name in ("h2", "h2-bob"):
        stop(name)
    restart("alice")

    # 8. passing to carol while bob drives; bob's daemon stopping while he drives.
    check("batch 3: alice hosts, bob and carol join", hosting("h3", "bob", "carol"), text_of(os.path.join(D, "h3.out")))
    out = pass_to("bob")
    check("alice passes to bob", "bob drives" in out, out)
    check("bob's view says he drives", until(lambda: view("h3-bob").get("you") == "driver", 20))
    out = pass_to("carol")
    check("alice passes to carol while bob drives", "carol drives" in out, out)
    check("8. bob's view says carol drives", until(lambda: view("h3-bob").get("driver") == "carol"
                                                   and view("h3-bob").get("you") == "navigator", 20), str(view("h3-bob")))
    type_into("h3-bob", f":p {MARK['B1']}")
    check("bob's prompt is refused", until(lambda: any("You are not the driver: carol drives" in e
                                                      for e in errors("h3-bob")), 20))
    check("carol's view says she drives", until(lambda: view("h3-carol").get("you") == "driver", 20))
    out = pass_to("bob")
    check("alice passes back to bob", "bob drives" in out, out)
    check("bob drives again", until(lambda: view("h3-bob").get("you") == "driver", 20))
    cli("bob", "stop")
    # the link closing while a guest drives is said as lost, not as leaving (c7d71aa): alice cannot tell a stop from a cut
    check("9. bob's daemon stopping while he drives returns the right: the link to bob's computer closed", until(lambda: any(
        r.get("kind") == "driver" and "the link to bob's computer closed: you drive again" in (r.get("note") or "")
        for r in host_rows("h3")), 30),
        str(host_rows("h3")[-5:]))
    for name in ("h3", "h3-bob", "h3-carol"):
        stop(name)
    cli("bob", "team")
    check("bob's daemon is back and connected", until(connected, 90))

    # 10. The records: alice's, with bob's as witness.
    a_file, b_file = os.path.join(D, "alice.json"), os.path.join(D, "bob.json")
    cli("alice", "approvals", "export", "--out", a_file)
    cli("bob", "approvals", "export", "--out", b_file)
    bundle = json.load(open(a_file))
    bodies = [json.loads(r["body"]) for r in bundle["rows"]]
    whys = [b.get("why") for b in bodies if b.get("kind") == "driver_change"]
    check("alice's record holds each driver change and why",
          all(w in whys for w in ("pass", "take", "restart", "take-revoke", "grant-ended", "lost")), str(whys))
    turns = [b for b in bodies if b.get("kind") == "guest_turn"]
    check("and the guest turns: bob's prompts sent in directly and forwarded, none of the dropped ones",
          any(b["release"] == "direct" and MARK["D1"] in (b.get("input") or "") for b in turns)
          and any(b["release"] == "forward" and MARK["F1"] in (b.get("input") or "") for b in turns)
          and not any(MARK["D2"] in (b.get("input") or "") or MARK["F2"] in (b.get("input") or "") for b in turns),
          str([(b["release"], (b.get("input") or "")[:40]) for b in turns]))

    def verify(*args):
        r = subprocess.run([BIN, "approvals", "verify", *args], env=env("carol"), capture_output=True, text=True,
                           timeout=120, stdin=subprocess.DEVNULL)
        return r.returncode, (r.stdout + r.stderr).strip()
    rc, out = verify("--file", a_file, "--witness", b_file)
    check("huddle approvals verify with bob's record as witness exits 0", rc == 0, out[-3000:])
    check("and names bob's machine for each turn, from his own bundle",
          "in that machine's own bundle" in out and ids["bob"] in out, out[-3000:])
    rc, out = verify("--file", a_file, "--witness", b_file, "--guest", f"bob={ids['bob']}")
    check("with bob's key pinned too: exit 0", rc == 0 and "key given with --guest" in out, out[-3000:])
    rc, out = verify("--file", a_file, "--guest", f"bob={ids['carol']}")
    check("a wrong key pinned for bob fails", rc == 1 and "guest pin" in out, out[-3000:])
    cut = dict(bundle)
    gone = [i for i, r in enumerate(bundle["rows"]) if r["kind"] == "guest_turn"
            and MARK["F1"] in (json.loads(r["body"]).get("input") or "")]
    gone_id = bundle["rows"][gone[0]]["request"] if gone else "?"
    cut["rows"] = [r for i, r in enumerate(bundle["rows"]) if i not in gone]
    cut_file = os.path.join(D, "alice-cut.json")
    json.dump(cut, open(cut_file, "w"))
    rc, out = verify("--file", cut_file, "--witness", b_file)
    check("cutting that guest turn row out fails the chain", rc == 1 and "chain" in out, out[-3000:])
    check("and the witness names the turn bob was told was released",
          f"the guest's machine was told turn {gone_id} was released, but the host's record has no row for it" in out,
          out[-3000:])

    # Wire taps since driving began.
    joined_t = ("join_ask", "join_state", "join_leave", "guest_send", "guest_receipt")
    for who in ("dave", "erin"):
        bad = [x["frame"].get("t") for x in tap_lines(who) if x["peer"] == ids["alice"]
               and x["frame"].get("t") in joined_t + ("content",)]
        check(f"{who}'s tap holds no joined-session or content frame from or to alice", not bad, str(bad))
    carol_tap = tap_lines("carol")
    check("carol's tap never holds bob's ignored suggestion nor his dropped prompts",
          not any(MARK[k].encode() in x["raw"] for x in carol_tap for k in ("S2", "D2", "F2")))
    features = {}
    wrong = []
    for x in tap_lines("alice"):
        t_ = x["frame"].get("t")
        if x["dir"] == "in" and t_ == "presence":
            features[x["peer"]] = x["frame"]["presence"].get("features", [])
        elif x["dir"] == "out" and t_ in joined_t and "joined-v1" not in features.get(x["peer"], []):
            wrong.append((t_, x["peer"][:8]))
    check("alice's machine sent joined-session frames only to machines whose last presence announced joined-v1",
          not wrong, str(wrong[:5]))
finally:
    for name in list(procs):
        try:
            if name == "fake":
                type_into("fake", "quit")
            stop(name)
        except Exception as e:  # noqa: BLE001
            print(f"{name} not stopped cleanly: {e}")
    for who in PEOPLE:
        subprocess.run([BIN, "stop"], env=env(who), capture_output=True, timeout=30)
    if not all(results):
        for who in PEOPLE:
            log = os.path.join(H[who], "daemon.log")
            if os.path.exists(log):
                print(f"--- {who} daemon.log (tail)\n" + "".join(open(log, errors="replace").readlines()[-25:]))
        print("--- fake log\n" + text_of(FAKE_LOG)[-3000:])

passed = bool(results) and all(results)
print(f"\n{sum(results)}/{len(results)} passed")
if not passed:
    print(f"Kept for a look: {D} (output.log, and each machine's folder with its daemon.log)", flush=True)
elif os.environ.get("HUDDLE_E2E_KEEP") != "1":
    sys.stdout, sys.stderr = sys.__stdout__, sys.__stderr__
    OUTPUT_LOG.close()
    shutil.rmtree(D, ignore_errors=True)
sys.exit(0 if passed else 1)
