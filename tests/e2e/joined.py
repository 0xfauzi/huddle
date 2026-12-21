"""Joined sessions over the real network layer, navigator part: five machines in one team.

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
The confirmation window is the debug build's stand-in (`HUDDLE_CONFIRM_BIN`), as in grants.py. A daemon opens at most
3 windows in 10 minutes, a count it keeps in memory: alice's daemon is restarted between batches of windows. Finds the
others on the local network, so it needs no internet.
"""
import json, os, pty, re, select, subprocess, sys, tempfile, time, uuid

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
MARK = {k: "hdlmark" + uuid.uuid4().hex[:12] for k in ("S1", "S2", "P1")}
procs = {}
results = []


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
                with open(os.path.join(H[who], "confirm-answer"), "w") as f:
                    f.write(answer(m.group(1).decode()))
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
                            "--step-ms", "100"])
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
    check("carol's join fails: older than joined sessions", "older than joined sessions" in out, out)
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

print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(0 if results and all(results) else 1)
