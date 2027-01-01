"""Key verification over the real network layer: alex, bob and carol in one team, then a second machine of bob's.

    cargo build && python3 tests/e2e/verify.py

Checks that two people get the same 12 words and a third gets others, that a match is recorded only when the person
types the code their terminal shows into the window the daemon shows, that no request on the daemon's socket and no
CLI run without a person records one, that the record is this machine's alone, and that a machine bob adds later is
marked as a change. The window is the debug build's stand-in (`HUDDLE_CONFIRM_BIN`): a script that answers with what
the test writes to `confirm-answer` in the machine's Huddle folder, the way the person would type it. It also shows the
documented limit that is left: a process of the same user that writes the database can still mark keys. Finds the
others on the local network, so it needs no internet (set HUDDLE_E2E_RELAYS=1 to use the default relays as well).
"""
import json, os, pty, re, select, socket, sqlite3, subprocess, sys, tempfile, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-verify-")
MACHINES = {"alex": "laptop", "bob": "xps", "carol": "air", "bob2": "mini"}
H = {who: os.path.join(D, who) for who in MACHINES}
FAKE_BIN = os.path.join(D, "bin")
# carol's machine stands for one that can't show a window.
NO_WINDOW = {"carol"}
started = []
results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}: {name}" + ("" if ok else f"\n      {detail}"), flush=True)


def env(who, agent=False):
    # No agent's variables: these commands stand for a person at a terminal (unless `agent`).
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE_AGENT", "TINCAN_AGENT", "CURSOR", "GEMINI", "COPILOT")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish) and k != "HUDDLE_CONFIRM_BIN"}
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=MACHINES[who], HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HOME=os.path.join(D, "home"), PATH=FAKE_BIN + os.pathsep + os.environ["PATH"],
             CLAUDE_CONFIG_DIR=os.path.join(D, "claude-config"), DO_NOT_TRACK="1", TERM="xterm")
    if who in NO_WINDOW:
        # This machine's daemon has no window to show: no stand-in, and no display it can find.
        for k in ("DISPLAY", "WAYLAND_DISPLAY"):
            e.pop(k, None)
        e["XDG_RUNTIME_DIR"] = os.path.join(D, "no-runtime")
    else:
        # The daemon (started by the first command) shows its confirmation windows with this stand-in.
        e["HUDDLE_CONFIRM_BIN"] = os.path.join(FAKE_BIN, "fake-confirm")
    if agent:
        e["AI_AGENT"] = "some-agent"
    if not os.environ.get("HUDDLE_E2E_RELAYS"):
        # No relay answers here: machines find each other on the local network only.
        e["HUDDLE_RELAYS_URL"] = "http://127.0.0.1:9/none.json"
    return e


def answer_window(who, answer):
    """What the person types into the window on `who`'s screen, then presses: `confirm\n<code>` or `cancel`."""
    # Written whole, then put in place: the stand-in window must never read it half written.
    with open(os.path.join(H[who], "confirm-answer.part"), "w") as f:
        f.write(answer)
    os.replace(os.path.join(H[who], "confirm-answer.part"), os.path.join(H[who], "confirm-answer"))


def cli(who, *args, cwd=None):
    if who not in started:
        started.append(who)
    r = subprocess.run([BIN, *args], env=env(who), capture_output=True, text=True, timeout=120, cwd=cwd,
                       stdin=subprocess.DEVNULL)
    return (r.stdout + r.stderr).strip()


def in_terminal(who, args, answer=None, agent=False):
    """Runs the CLI on a terminal. Once it shows the code to type into the window, the person at the screen answers
    the window with `answer(code)` (nothing if `answer` is None). Returns what the CLI wrote."""
    pid, fd = pty.fork()
    if pid == 0:
        os.execve(BIN, [BIN, *args], env(who, agent))
    out, answered, end = b"", False, time.time() + 150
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
        m = re.search(rb"(?:type this code into it|[Ee]nter this code(?: to (?:confirm|approve))?): (\w{4})", out)
        if m and not answered:
            answered = True
            if answer is not None:
                answer_window(who, answer(m.group(1).decode()))
    try:
        os.waitpid(pid, 0)
    except ChildProcessError:
        pass
    return re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", out.decode(errors="replace"))


def db_set_confirmed(who, value):
    """What any process of the same user can do: write the daemon's database directly."""
    db = sqlite3.connect(os.path.join(H[who], "network.db"), timeout=30)
    with db:
        db.execute("UPDATE key_checks SET confirmed = ?", (value,))
    db.close()


def rpc(who, op, **fields):
    """One request on the daemon's local socket, as any program running as this user could send it."""
    s = socket.socket(socket.AF_UNIX)
    s.settimeout(30)
    try:
        s.connect(os.path.join(H[who], "network.sock"))
        s.sendall((json.dumps({"id": 1, "op": op, **fields}) + "\n").encode())
        buf = b""
        while not buf.endswith(b"\n"):
            chunk = s.recv(65536)
            if not chunk:
                break
            buf += chunk
        return json.loads(buf or b"{}")
    finally:
        s.close()


def team(who):
    try:
        return json.loads(cli(who, "team", "--json")).get("members", [])
    except ValueError:
        return []


def keys(who, machine):
    return next((m.get("keys") for m in team(who) if m["machine"] == machine), None)


def code(who, person):
    try:
        return json.loads(cli(who, "verify", person, "--json"))
    except ValueError:
        return {}


def until(what, limit=45):
    end = time.time() + limit
    while time.time() < end:
        if what():
            return True
        time.sleep(1)
    return what()


os.makedirs(FAKE_BIN)
os.makedirs(os.path.join(D, "home"))
os.makedirs(os.path.join(D, "no-runtime"))
for name in ("open", "xdg-open", "osascript", "notify-send"):
    with open(os.path.join(FAKE_BIN, name), "w") as f:
        f.write("#!/bin/sh\n")
    os.chmod(os.path.join(FAKE_BIN, name), 0o755)
# The stand-in for the window and the person at it: waits up to 30 s for an answer, prints it, and is gone.
with open(os.path.join(FAKE_BIN, "fake-confirm"), "w") as f:
    f.write('#!/bin/sh\nf="$HUDDLE_HOME/confirm-answer"\ni=0\n'
            'while [ ! -f "$f" ] && [ "$i" -lt 300 ]; do sleep 0.1; i=$((i + 1)); done\n'
            '[ -f "$f" ] || exit 0\ncat "$f"\nrm -f "$f"\n')
os.chmod(os.path.join(FAKE_BIN, "fake-confirm"), 0o755)
# Whether this host has a display or window program carol's daemon could still find on its own.
HOST_WINDOW = os.path.exists("/tmp/.X11-unix/X0") and any(
    os.path.exists(p) for p in ("/usr/bin/zenity", "/run/current-system/sw/bin/zenity", "/usr/bin/kdialog",
                                "/run/current-system/sw/bin/kdialog"))

try:
    out = cli("alex", "init", "acme", "--as", "alex", "--no-setup", "--json")
    link = json.loads(out)["link"]
    for who in ("bob", "carol"):
        out = cli(who, "join", link, "--as", who, "--no-setup")
        check(f"{who} joins the team", who in cli(who, "team"), out)

    def connected(n, among):
        return all(sum(1 for m in team(w) if m.get("online")) == n for w in among)
    check("the three machines are connected", until(lambda: connected(3, ("alex", "bob", "carol")), 90),
          cli("alex", "team"))

    alex_bob, bob_alex, carol_bob = code("alex", "bob"), code("bob", "alex"), code("carol", "bob")
    digest = lambda who, person: (rpc(who, "verify_code", person=person).get("result") or {}).get("digest")
    check("alex and bob get the same 12 words",
          len(alex_bob.get("words", [])) == 12 and alex_bob.get("words") == bob_alex.get("words")
          and digest("alex", "bob") == digest("bob", "alex") is not None, f"{alex_bob} {bob_alex}")
    check("verify --json leaves out the digest a confirmation takes", alex_bob and "digest" not in alex_bob,
          str(alex_bob))
    check("carol's code with bob is another", carol_bob.get("words") and carol_bob["words"] != alex_bob.get("words"),
          str(carol_bob))
    out = cli("alex", "verify", "alex")
    check("nobody verifies themselves", "your own machines" in out, out)

    repo = os.path.join(D, "work", "api")
    os.makedirs(repo)
    for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/api.git"]):
        subprocess.run(["git", "-C", repo, *args], check=True, capture_output=True)
    out = cli("alex", "project", "create", "api", cwd=repo) + cli("alex", "project", "add", "api", "bob")
    check("alex puts bob in a project", "alex, bob" in out, out)

    check("before anything is confirmed, alex shows bob's keys not verified", keys("alex", "xps") == "unverified",
          str(team("alex")))
    out = cli("alex", "verify", "bob")
    check("without a terminal, verify shows the words and records nothing",
          all(w in out for w in alex_bob.get("words", ["?"])) and "Verification not recorded" in out
          and keys("alex", "xps") == "unverified", out)
    out = in_terminal("alex", ["verify", "bob"], agent=True)
    check("nor in an agent's terminal", "Verification not recorded" in out and "enter this code" not in out
          and keys("alex", "xps") == "unverified", out)

    # The socket: what an agent's shell tool, or any program of this user, can send.
    r = rpc("alex", "verify_confirm", person="bob", digest=digest("alex", "bob"))
    check("the socket confirmation is refused", r.get("ok") is False and "in a window" in (r.get("error") or "")
          and keys("alex", "xps") == "unverified", str(r))
    r = rpc("bob", "verify_start", person="alex", digest=digest("bob", "alex"))
    started_keys = sorted((r.get("result") or {}).keys())
    recorded_before = keys("bob", "laptop")
    answer_window("bob", "cancel")
    ticket = (r.get("result") or {}).get("ticket", "?")
    w = rpc("bob", "confirm_wait", ticket=ticket, wait_secs=60)
    check("a verify_start on the socket returns only a ticket and code, and records nothing until the window answers",
          r.get("ok") and started_keys == ["code", "secs", "ticket"] and recorded_before == "unverified"
          and (w.get("result") or {}).get("state") == "refused" and keys("bob", "laptop") == "unverified",
          f"{r} {w}")
    w = rpc("bob", "confirm_wait", ticket="01ARZ3NDEKTSV4RRFFQ69G5FAV", wait_secs=1)
    check("waiting on a ticket this machine did not start confirms nothing", w.get("ok") is False, str(w))
    # A CLI on a pseudo-terminal with no agent's variables, as an agent could run it: the window comes up, but only
    # the person at the screen can answer it, and nobody does.
    out = in_terminal("bob", ["verify", "alex"])
    check("a CLI run on a pseudo-terminal by no person: the window closes unanswered and nothing is recorded",
          "enter this code" in out and "closed without an answer" in out
          and keys("bob", "laptop") == "unverified", out)

    out = in_terminal("alex", ["verify", "bob"], lambda code: "cancel\n")
    check("Cancel in the window records nothing", "Cancelled in confirmation dialog" in out
          and keys("alex", "xps") == "unverified", out)
    out = in_terminal("alex", ["verify", "bob"], lambda code: "confirm\n" + ("ZZZZ" if code != "ZZZZ" else "YYYY"))
    check("a wrong code in the window records nothing", "didn't match" in out
          and keys("alex", "xps") == "unverified", out)
    if HOST_WINDOW:
        print("SKIP: no window program: this host has an X display and zenity or kdialog, which carol's daemon finds")
    else:
        out = in_terminal("carol", ["verify", "bob"], lambda code: "confirm\n" + code)
        check("no screen: nothing recorded, and it says what to do today",
              "there is no screen here to ask you on" in out and "Do it on your Huddle page here instead" in out
              and "enter this code" not in out and keys("carol", "xps") == "unverified", out)
    out = in_terminal("alex", ["verify", "bob"], lambda code: "confirm\n" + code.lower())
    check("alex confirms in the window", "Verified bob's 1 machine" in out and "Huddle's confirmation dialog is open" in out
          and "bob's machines: xps (" in out, out)
    check("alex now shows bob's keys verified", keys("alex", "xps") == "verified", str(team("alex")))
    project = json.loads(cli("alex", "project", "--json") or "[]")
    check("in the project too", project and project[0].get("keys", {}).get("bob") == "verified", str(project))
    check("bob still shows alex unverified: the record is alex's machine's alone",
          keys("bob", "laptop") == "unverified", str(team("bob")))

    db_set_confirmed("alex", 0)
    out = cli("alex", "verify", "bob")
    check("a row written before this change does not count", keys("alex", "xps") == "unverified"
          and "That verification no longer counts" in out, out + str(team("alex")))
    # The documented limit: a program running as this user can write the database itself (DESIGN.md, "Confirming
    # in person"). This keeps that sentence honest.
    db_set_confirmed("alex", 1)
    check("a same-user process that writes the database can still mark keys (the documented limit)",
          keys("alex", "xps") == "verified", str(team("alex")))

    out = cli("bob", "invite", "--me")
    ticket = re.search(r"(hd1-\S+)", out)
    out = cli("bob2", "join", ticket.group(1) if ticket else "?", "--as", "bob", "--no-setup")
    check("bob joins a second machine", until(lambda: connected(4, ("alex", "bob2")), 90), out + cli("alex", "team"))
    check("alex shows bob's new machine as a changed key, and the old one still verified",
          until(lambda: keys("alex", "mini") == "changed") and keys("alex", "xps") == "verified", str(team("alex")))
    out = cli("alex", "team")
    check("team says so", "key changed since you verified bob — unverified" in out, out)
    check("project says bob's keys changed", until(lambda: "keys changed" in cli("alex", "project")),
          cli("alex", "project"))
    out = cli("alex", "verify", "bob", "--json")
    check("the code with bob is now another one", json.loads(out).get("words") != alex_bob.get("words"), out)

    out = cli("alex", "verify", "bob", "--forget")
    check("without a terminal, forget changes nothing", "Not cleared:" in out
          and keys("alex", "xps") == "verified", out)
    out = in_terminal("alex", ["verify", "bob", "--forget"])
    check("forget drops it", keys("alex", "xps") == "unverified" and keys("alex", "mini") == "unverified",
          out + str(team("alex")))
finally:
    for who in started:
        subprocess.run([BIN, "stop"], env=env(who), capture_output=True, timeout=30)
        log = os.path.join(H[who], "daemon.log")
        if not all(results) and os.path.exists(log):
            print(f"--- {who} daemon.log (tail)\n" + "".join(open(log).readlines()[-15:]))

print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(0 if results and all(results) else 1)
