"""Three 'machines' (three HUDDLE_HOMEs) on one box in one team: alex and bob share a project, carol is in none.

    cargo build && python3 tests/e2e/projects.py

Checks, over the real network layer, that a teammate's machine is told only of the sessions its projects cover, that
messages go only where a project allows, and that only a project's admins change it. Finds the others on the local
network, so it needs no internet (set HUDDLE_E2E_RELAYS=1 to use the default relays as well).
"""
import json, os, subprocess, sys, tempfile, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-projects-")
PEOPLE = {"alex": "laptop", "bob": "xps", "carol": "air"}
H = {who: os.path.join(D, who) for who in PEOPLE}
FAKE_CODEX = os.path.join(D, "fake-codex.sh")
FAKE_BIN = os.path.join(D, "bin")
results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}: {name}" + ("" if ok else f"\n      {detail}"), flush=True)


def env(who):
    e = {k: v for k, v in os.environ.items() if not k.startswith(("CLAUDE", "CODEX", "GEMINI", "HUDDLE_"))}
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=PEOPLE[who], HUDDLE_NO_SERVICE="1",
             HUDDLE_CODEX_BIN=FAKE_CODEX, HUDDLE_NO_UPDATE="1", HUDDLE_NO_TRAY="1",
             HOME=os.path.join(D, "home"), PATH=FAKE_BIN + os.pathsep + os.defpath,
             CLAUDE_CONFIG_DIR=os.path.join(D, "claude-config"), DO_NOT_TRACK="1")
    if not os.environ.get("HUDDLE_E2E_RELAYS"):
        # No relay answers here: machines find each other on the local network only.
        e["HUDDLE_RELAYS_URL"] = "http://127.0.0.1:9/none.json"
    return e


def cli(who, *args, cwd=None, stdin=None):
    r = subprocess.run([BIN, *args], env=env(who), capture_output=True, text=True, timeout=120, cwd=cwd, input=stdin)
    return (r.stdout + r.stderr).strip()


def repo(who, name):
    """A checkout of acme/<name> on `who`'s machine."""
    path = os.path.join(D, "work", who, name)
    os.makedirs(path)
    for args in (["init", "-q"], ["remote", "add", "origin", f"git@github.com:acme/{name}.git"]):
        subprocess.run(["git", "-C", path, *args], check=True, capture_output=True)
    return path


def session(who, sid, cwd):
    """Starts a Codex session for `who` in `cwd`; returns its name."""
    out = subprocess.run([BIN, "hook", "codex", "session-start"], env=env(who), capture_output=True, text=True, timeout=60,
                         input=json.dumps({"session_id": sid, "cwd": cwd, "hook_event_name": "SessionStart"})).stdout
    mine = [s for s in who_sees(who) if s["person"] == who and s["cwd"].endswith(os.path.basename(cwd))]
    return mine[0]["name"] if mine else f"?({out})"


def who_sees(who):
    try:
        return json.loads(cli(who, "who", "--json")).get("sessions", [])
    except ValueError:
        return []


def seen(who, of):
    """The names of `of`'s sessions that `who`'s machine lists."""
    return sorted(s["name"] for s in who_sees(who) if s["person"] == of and s["agent"] != "cli")


def until(what, limit=45):
    end = time.time() + limit
    while time.time() < end:
        if what():
            return True
        time.sleep(1)
    return what()


os.makedirs(FAKE_BIN)
# These scripts are about what happens once mail goes through: everyone here chose to deliver teammates' mail to their agents
# (the default holds it for its person: page_team.py, page_rights.py).
for home in H.values():
    os.makedirs(home, exist_ok=True)
    with open(os.path.join(home, "config.toml"), "w") as f:
        f.write('[inbound]\ndefault = "accept"\n')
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
        check(f"{who} joins the team", "Joined" in out or "joined" in out or who in cli(who, "team"), out)

    def connected():
        return all(sum(1 for m in json.loads(cli(w, "team", "--json")).get("members", []) if m.get("online")) == 3
                   for w in PEOPLE)
    check("the three machines are connected to each other", until(connected, 90), cli("alex", "team"))

    api, web = repo("alex", "api"), repo("alex", "web")
    # Shell-only agents in two checkouts, before any native agent hooks or MCP clients.
    review = repo("bob", "api")

    def report(who, cwd, state, *doing):
        return cli(who, "status", "--session", "cloud", "--state", state, *doing, cwd=cwd)

    def cloud(who, person):
        return next((s for s in who_sees(who) if s["person"] == person and s["agent"] == "shell"
                     and s["name"] == "cloud"), {})

    def read(who, cwd):
        return cli(who, "listen", "--session", "cloud", "--wait", "0", cwd=cwd)

    out = cli("alex", "status", "--session", "terminal", "--state", "idle", cwd=api)
    check("a shell cannot claim the personal terminal address", "reserved" in out, out)
    out = report("alex", api, "busy", "checking routing")
    check("status registers the shell session", "alex/cloud" in out, out)
    report("bob", review, "idle")
    out = cli("alex", "doctor")
    check("manual status is not a native hook and doctor suggests the fallback",
          "hook events: none seen" in out and "status --session" in out, out)
    cli("alex", "project", "create", "shells", cwd=api)
    cli("alex", "project", "add", "shells", "bob")
    check("peers see explicit shell status and description",
          until(lambda: cloud("bob", "alex").get("doing") == "checking routing"
                and cloud("bob", "alex").get("tier") == "pull"
                and cloud("bob", "alex").get("status") == "busy" and cloud("alex", "bob").get("status") == "idle"))
    out = report("alex", web, "busy", "private work")
    check("a different checkout cannot overwrite the shared session",
          "alex/cloud-2" in out and cloud("alex", "alex").get("doing") == "checking routing", out)
    out = cli("alex", "send", "bob/cloud", "--from", "alex/cloud", "verify routing", cwd=api)
    received = cli("bob", "listen", "--session", "cloud", "--wait", "15", cwd=review)
    check("a shell peer reads the message once and gets a shell reply command",
          "verify routing" in received and "--from bob/cloud" in received
          and "No messages" in read("bob", review), out + received)
    check("reading mail does not imply a turn", cloud("bob", "bob").get("status") == "idle")
    out = cli("bob", "send", "alex/cloud", "--from", "bob/cloud", "routing verified", cwd=review)
    check("the reply reaches the original session", until(lambda: "routing verified" in read("alex", api), 15), out)
    report("alex", api, "idle")
    check("the explicit idle report clears the old task", until(lambda:
          cloud("bob", "alex").get("status") == "idle" and not cloud("bob", "alex").get("doing")))
    check("only the covered checkout is shared and outsiders see neither",
          seen("bob", "alex") == ["cloud"] and not seen("carol", "alex") and not seen("carol", "bob"))
    with subprocess.Popen([BIN, "listen", "--session", "cloud", "--wait", "15"], cwd=api, env=env("alex"),
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True) as waiting:
        time.sleep(1)
        check("a listener can wait without changing the reported state",
              waiting.poll() is None and cloud("alex", "alex").get("status") == "idle")
        report("alex", api, "end")
        check("end wakes the waiting listener", until(lambda: waiting.poll() == 0, 5))
    check("end withdraws presence and listening cannot restart it",
          until(lambda: not cloud("bob", "alex")) and "isn't registered" in read("alex", api)
          and not cloud("alex", "alex"))
    report("alex", api, "busy")
    check("reporting again restores presence", until(lambda: cloud("bob", "alex")))
    cli("alex", "project", "remove", "shells", "bob")
    check("removal withdraws both shell sessions", until(lambda: not cloud("bob", "alex") and not cloud("alex", "bob")))
    out = cli("bob", "send", "alex/cloud", "--from", "bob/cloud", "after removal", cwd=review)
    check("removed peers cannot send", "no session called" in out or "nobody matches" in out, out)
    for who, cwd in (("alex", api), ("alex", web), ("bob", review)):
        report(who, cwd, "end")

    cli("alex", "project", "archive", "shells")

    with open(FAKE_CODEX, "w") as f:
        f.write(f'#!/bin/sh\nprintf "%s\\n" "$*" >> {os.path.join(D, "codex-queue.log")}\necho "Queued message"\n')
    os.chmod(FAKE_CODEX, 0o755)
    alex_api, alex_web = session("alex", "aaaa-api", api), session("alex", "aaaa-web", web)
    bob_api = session("bob", "bbbb-api", review)
    carol_api = session("carol", "cccc-api", repo("carol", "api"))
    check("each machine lists its own sessions", seen("alex", "alex") == sorted([alex_api, alex_web]), str(who_sees("alex")))

    # In the team, in no project: nobody is told anything.
    time.sleep(6)
    told = {(a, b): seen(a, b) for a in PEOPLE for b in PEOPLE if a != b}
    check("with no project, no machine is told of a teammate's sessions", not any(told.values()), str(told))
    out = cli("bob", "send", f"alex/{alex_api}", "hello before any project")
    check("and nobody can message a teammate's session", "no session called" in out or "nobody matches" in out, out)
    check("who says so", "You are in no project" in cli("alex", "who"), cli("alex", "who"))

    out = cli("alex", "project", "create", "api", cwd=api)
    check("alex starts a project for the repository he is in", "Created project api" in out and "acme/api" in out, out)
    out = cli("alex", "project", "add", "api", "bob")
    check("and adds bob", "alex, bob" in out, out)

    check("bob is told of alex's session in the project's repository, and not the other",
          until(lambda: seen("bob", "alex") == [alex_api]), str(seen("bob", "alex")))
    check("alex is told of bob's", until(lambda: seen("alex", "bob") == [bob_api]), str(seen("alex", "bob")))
    time.sleep(4)
    check("carol, in no project, is told of neither", seen("carol", "alex") == [] and seen("carol", "bob") == [],
          str(who_sees("carol")))
    check("and they are told nothing of carol's session in the same repository",
          seen("alex", "carol") == [] and seen("bob", "carol") == [], str(seen("alex", "carol")))
    check("every machine knows the project and who is in it",
          until(lambda: all('"api"' in cli(w, "project", "--json") for w in PEOPLE)), cli("carol", "project"))

    out = cli("bob", "send", f"alex/{alex_api}", "did the token format change?")
    check("bob messages alex's session in the project", "refused" not in out and "no session" not in out
          and "nobody matches" not in out, out)
    check("it arrives", until(lambda: "token format" in cli("alex", "listen", "--as", alex_api, "--timeout", "1")
                              or "token format" in open(os.path.join(D, "codex-queue.log")).read()
                              if os.path.exists(os.path.join(D, "codex-queue.log")) else False, 20), out)
    out = cli("bob", "send", f"alex/{alex_web}", "and this one?")
    check("bob can't message alex's session outside the project", "no session called" in out or "nobody matches" in out, out)
    out = cli("carol", "send", f"alex/{alex_api}", "let me in")
    check("carol can't message a session of a project she isn't in", "no session called" in out or "nobody matches" in out, out)

    out = cli("carol", "project", "add", "api", "carol")
    check("carol can't add herself", "only an admin" in out, out)
    out = cli("bob", "project", "add", "api", "carol")
    check("nor can bob, who is in it but no admin", "only an admin" in out, out)
    time.sleep(3)
    check("so carol is still told nothing", seen("carol", "alex") == [], str(seen("carol", "alex")))

    out = cli("alex", "project", "repo", "api", "acme/web")
    check("the other repository joins the project, and bob is told of its session",
          until(lambda: seen("bob", "alex") == sorted([alex_api, alex_web])), out + str(seen("bob", "alex")))

    out = cli("alex", "project", "remove", "api", "bob")
    check("bob is taken out, and is told of nothing any more", until(lambda: seen("bob", "alex") == []),
          out + str(seen("bob", "alex")))
    check("nor is alex told of bob's", until(lambda: seen("alex", "bob") == []), str(seen("alex", "bob")))
    out = cli("bob", "send", f"alex/{alex_api}", "still there?")
    check("and bob's messages no longer go", "no session called" in out or "nobody matches" in out, out)
finally:
    for who in PEOPLE:
        subprocess.run([BIN, "stop"], env=env(who), capture_output=True, timeout=30)
        log = os.path.join(H[who], "daemon.log")
        if not all(results) and os.path.exists(log):
            print(f"--- {who} daemon.log (tail)\n" + "".join(open(log).readlines()[-15:]))

print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(0 if results and all(results) else 1)
