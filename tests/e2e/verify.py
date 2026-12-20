"""Key verification over the real network layer: alex, bob and carol in one team, then a second machine of bob's.

    cargo build && python3 tests/e2e/verify.py

Checks that two people get the same 12 words and a third gets others, that only a person at a terminal records a
match, that the record is this machine's alone, and that a machine bob adds later is marked as a change. Finds the
others on the local network, so it needs no internet (set HUDDLE_E2E_RELAYS=1 to use the default relays as well).
"""
import json, os, pty, re, select, subprocess, sys, tempfile, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-verify-")
MACHINES = {"alex": "laptop", "bob": "xps", "carol": "air", "bob2": "mini"}
H = {who: os.path.join(D, who) for who in MACHINES}
FAKE_BIN = os.path.join(D, "bin")
started = []
results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}: {name}" + ("" if ok else f"\n      {detail}"), flush=True)


def env(who, agent=False):
    # No agent's variables: these commands stand for a person at a terminal (unless `agent`).
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE_AGENT", "TINCAN_AGENT", "CURSOR", "GEMINI", "COPILOT")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish)}
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=MACHINES[who], HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HOME=os.path.join(D, "home"), PATH=FAKE_BIN + os.pathsep + os.environ["PATH"],
             CLAUDE_CONFIG_DIR=os.path.join(D, "claude-config"), DO_NOT_TRACK="1", TERM="xterm")
    if agent:
        e["AI_AGENT"] = "some-agent"
    if not os.environ.get("HUDDLE_E2E_RELAYS"):
        # No relay answers here: machines find each other on the local network only.
        e["HUDDLE_RELAYS_URL"] = "http://127.0.0.1:9/none.json"
    return e


def cli(who, *args, cwd=None):
    if who not in started:
        started.append(who)
    r = subprocess.run([BIN, *args], env=env(who), capture_output=True, text=True, timeout=120, cwd=cwd,
                       stdin=subprocess.DEVNULL)
    return (r.stdout + r.stderr).strip()


def in_terminal(who, args, answer, agent=False):
    """Runs the CLI on a terminal, answers its prompt with `answer` (bytes) once it shows; returns what it wrote."""
    pid, fd = pty.fork()
    if pid == 0:
        os.execve(BIN, [BIN, *args], env(who, agent))
    out, answered, end = b"", False, time.time() + 60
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
        if not answered and b"words?" in out:
            time.sleep(0.3)
            os.write(fd, answer)
            answered = True
    try:
        os.waitpid(pid, 0)
    except ChildProcessError:
        pass
    return re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", out.decode(errors="replace"))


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
for name in ("open", "xdg-open", "osascript", "notify-send"):
    with open(os.path.join(FAKE_BIN, name), "w") as f:
        f.write("#!/bin/sh\n")
    os.chmod(os.path.join(FAKE_BIN, name), 0o755)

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
    check("alex and bob get the same 12 words",
          len(alex_bob.get("words", [])) == 12 and alex_bob.get("words") == bob_alex.get("words")
          and alex_bob.get("digest") == bob_alex.get("digest"), f"{alex_bob} {bob_alex}")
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
          all(w in out for w in alex_bob.get("words", ["?"])) and "Nothing was recorded" in out
          and keys("alex", "xps") == "unverified", out)
    out = in_terminal("alex", ["verify", "bob"], b"y\r", agent=True)
    check("nor in an agent's terminal", "Nothing was recorded" in out and keys("alex", "xps") == "unverified", out)
    out = in_terminal("alex", ["verify", "bob"], b"\r")
    check("at a terminal, the default answer records nothing", "Nothing was recorded" in out
          and keys("alex", "xps") == "unverified", out)
    out = in_terminal("alex", ["verify", "bob"], b"y\r")
    check("alex confirms at a terminal", "Verified bob's 1 machine" in out, out)
    check("alex now shows bob's keys verified", keys("alex", "xps") == "verified", str(team("alex")))
    project = json.loads(cli("alex", "project", "--json") or "[]")
    check("in the project too", project and project[0].get("keys", {}).get("bob") == "verified", str(project))
    check("bob still shows alex unverified: the record is alex's machine's alone",
          keys("bob", "laptop") == "unverified", str(team("bob")))

    out = cli("bob", "invite", "--me")
    ticket = re.search(r"(hd1-\S+)", out)
    out = cli("bob2", "join", ticket.group(1) if ticket else "?", "--as", "bob", "--no-setup")
    check("bob joins a second machine", until(lambda: connected(4, ("alex", "bob2")), 90), out + cli("alex", "team"))
    check("alex shows bob's new machine as a changed key, and the old one still verified",
          until(lambda: keys("alex", "mini") == "changed") and keys("alex", "xps") == "verified", str(team("alex")))
    out = cli("alex", "team")
    check("team says so", "new key since you verified bob: not verified" in out, out)
    check("project says bob's keys changed", until(lambda: "keys changed" in cli("alex", "project")),
          cli("alex", "project"))
    out = cli("alex", "verify", "bob", "--json")
    check("the code with bob is now another one", json.loads(out).get("words") != alex_bob.get("words"), out)

    out = cli("alex", "verify", "bob", "--forget")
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
