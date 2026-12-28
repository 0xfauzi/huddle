"""History (what a machine keeps of its own person's sessions for the page) and the project view, on two 'machines'
(two HUDDLE_HOMEs) on one box: alice runs a Claude Code session (its hooks called by hand with real payloads) in a git
repository of the project she shares with bob.

    cargo build && python3 tests/e2e/history.py

Checks that:
- alice's machine keeps the turn: who, when, the prompt, each tool with whether it worked, the agent's last reply, and
  the lines each file changed, counted from snapshots of the work tree;
- her repository is not changed: its .git (every file in it, by hash), `git status`, the stash and the refs are the
  same before and after, with a dirty tree and a stash in it;
- the project view on her machine shows the session in full; bob's view shows it from the activity log only, and asking
  bob's view for it in full is refused;
- none of the prompt, the command or the reply is in any frame either machine sent or read (wire taps), nor in any
  file on bob's machine;
- a message to her terminal and one written from the view are kept with their stage;
- the history files are readable by alice only (0700 folder, 0600 database);
- `huddle history clear` deletes it all, and with `[history] keep_days = 0` nothing is kept.
Finds the other machine on the local network, so it needs no internet.
"""
import fcntl, glob, hashlib, json, os, re, stat, subprocess, sys, tempfile, time, uuid

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-history-")
PEOPLE = {"alice": "laptop", "bob": "xps"}
H = {who: os.path.join(D, who) for who in PEOPLE}
TAP = {who: os.path.join(D, f"{who}.tap") for who in PEOPLE}
FAKE_BIN = os.path.join(D, "bin")
M = {name: "hdlhist" + uuid.uuid4().hex for name in ("prompt", "command", "reply", "message")}
pids = {}
results = []


def check(name, ok, detail=""):
    results.append(bool(ok))
    print(f"{'PASS' if ok else 'FAIL'}: {name}" + ("" if ok else f"\n      {detail}"), flush=True)


def env(who):
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE", "TINCAN", "CURSOR", "GEMINI", "COPILOT", "GIT_")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish)}
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=PEOPLE[who], HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HOME=os.path.join(D, "home"), PATH=FAKE_BIN + os.pathsep + os.environ["PATH"],
             CLAUDE_CONFIG_DIR=os.path.join(D, "claude-config"), DO_NOT_TRACK="1", HUDDLE_WIRE_TAP=TAP[who])
    e["HUDDLE_RELAYS_URL"] = "http://127.0.0.1:9/none.json"
    return e


def note_daemon(who):
    try:
        pids[who] = int(open(os.path.join(H[who], "daemon.lock")).read().strip())
    except (OSError, ValueError):
        pass


def daemon_alive(who):
    try:
        with open(os.path.join(H[who], "daemon.lock")) as f:
            fcntl.flock(f, fcntl.LOCK_SH | fcntl.LOCK_NB)
            fcntl.flock(f, fcntl.LOCK_UN)
            return False
    except BlockingIOError:
        return True
    except OSError:
        return False


def cli(who, *args, cwd=None):
    r = subprocess.run([BIN, *args], env=env(who), capture_output=True, text=True, timeout=120, cwd=cwd)
    note_daemon(who)
    return (r.stdout + r.stderr).strip()


def cli_json(who, *args):
    out = cli(who, *args)
    try:
        return json.loads(out)
    except ValueError:
        return {"unreadable": out}


def hook(who, event, payload):
    r = subprocess.run([BIN, "hook", "claude-code", event], env=env(who), capture_output=True, timeout=60,
                       input=json.dumps(payload).encode())
    return r


def git(path, *args):
    e = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    e.update(GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@example.invalid", GIT_COMMITTER_NAME="t",
             GIT_COMMITTER_EMAIL="t@example.invalid", GIT_OPTIONAL_LOCKS="0")
    return subprocess.run(["git", "-C", path, *args], check=True, capture_output=True, text=True, env=e).stdout


def fingerprint(path):
    """Everything of the repository Huddle must not change: each file under .git by hash, the status, stash, refs."""
    files = {}
    for p in glob.glob(os.path.join(path, ".git", "**"), recursive=True):
        if os.path.isfile(p):
            files[os.path.relpath(p, path)] = hashlib.sha256(open(p, "rb").read()).hexdigest()
    return (files, git(path, "status", "--porcelain=v1", "-uall"), git(path, "stash", "list"),
            git(path, "for-each-ref"))


def until(what, limit=45):
    end = time.time() + limit
    while time.time() < end:
        v = what()
        if v:
            return v
        time.sleep(0.5)
    return what()


def tap_text(who):
    return open(TAP[who], "rb").read() if os.path.exists(TAP[who]) else b""


os.makedirs(FAKE_BIN)
os.makedirs(os.path.join(D, "home"))
for name in ("open", "xdg-open", "osascript", "notify-send", "zenity", "kdialog"):
    with open(os.path.join(FAKE_BIN, name), "w") as f:
        f.write("#!/bin/sh\nexit 1\n")
    os.chmod(os.path.join(FAKE_BIN, name), 0o755)

try:
    # 1. A team of two, and a project for acme/web with both in it.
    link = json.loads(cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json"))["link"]
    out = cli("bob", "join", link, "--as", "bob", "--no-setup")
    check("bob joins the team", "oined" in out or "bob" in cli("bob", "team"), out)

    def connected():
        return all(sum(1 for x in cli_json(w, "team", "--json").get("members", []) if x.get("online")) == 2
                   for w in PEOPLE)
    check("the two machines are connected", until(connected, 90), cli("alice", "team"))
    out = cli("alice", "project", "create", "web", "--repo", "acme/web")
    check("alice creates project web", "Created project web" in out, out)
    out = cli("alice", "project", "add", "web", "bob")
    check("and adds bob", "bob" in out, out)

    # 2. alice's checkout: committed, then dirty, with a stash and an ignored file.
    repo = os.path.join(D, "work", "web")
    os.makedirs(os.path.join(repo, "src"))
    git(repo, "init", "-q")
    git(repo, "remote", "add", "origin", "git@github.com:acme/web.git")
    open(os.path.join(repo, "src", "app.rs"), "w").write("fn main() {\n    one();\n    two();\n}\n")
    open(os.path.join(repo, ".gitignore"), "w").write("target/\n")
    git(repo, "add", "-A")
    git(repo, "commit", "-qm", "first")
    open(os.path.join(repo, "src", "app.rs"), "a").write("// stashed\n")
    git(repo, "stash", "-q")
    open(os.path.join(repo, "notes.txt"), "w").write("untracked\n")
    os.makedirs(os.path.join(repo, "target"))
    open(os.path.join(repo, "target", "big.o"), "w").write("ignored\n")
    before = fingerprint(repo)

    # 3. alice's Claude Code session: a turn that edits two files, one tool that fails.
    def claude(event, **extra):
        return hook("alice", event, {"session_id": "h1", "cwd": repo, **extra})

    claude("session-start", hook_event_name="SessionStart", source="startup")
    t0 = time.time()
    claude("user-prompt-submit", hook_event_name="UserPromptSubmit", prompt=f"rename two to three {M['prompt']}")
    prompt_s = time.time() - t0
    open(os.path.join(repo, "src", "app.rs"), "w").write("fn main() {\n    one();\n    three();\n    four();\n}\n")
    open(os.path.join(repo, "src", "new.rs"), "w").write("pub fn four() {}\n")
    open(os.path.join(repo, ".env"), "w").write(f"TOKEN={M['command']}\n")
    # The agent's edits change the status, nothing else; after this, nothing may change at all.
    mid = fingerprint(repo)
    check("the snapshot before the turn changed nothing in .git, the stash or the refs",
          mid[0] == before[0] and mid[2:] == before[2:])
    claude("post-tool-use", hook_event_name="PostToolUse", tool_name="Bash", tool_use_id="toolu_1",
           tool_input={"command": f"sed -i s/two/three/ src/app.rs # {M['command']}"},
           tool_response={"stdout": "", "stderr": "", "interrupted": False})
    claude("post-tool-use-failure", hook_event_name="PostToolUseFailure", tool_name="Bash", tool_use_id="toolu_2",
           tool_input={"command": "cargo test"}, error="exit 101")
    t0 = time.time()
    claude("stop", hook_event_name="Stop", stop_hook_active=False, last_assistant_message=f"Renamed. {M['reply']}")
    stop_s = time.time() - t0
    check(f"the prompt hook took {prompt_s:.2f} s and the stop hook {stop_s:.2f} s (each under 3 s)",
          prompt_s < 3 and stop_s < 3)

    def own():
        v = cli_json("alice", "history", "view")
        return next((s for s in v.get("sessions", []) if s.get("role") == "own"), None)
    s = until(lambda: (lambda x: x if x and x.get("strand", {}).get("turns") and
                       x["strand"]["turns"][-1]["lines"] != "pending" else None)(own()), 30)
    check("alice's view lists her session as her own, with one turn", s and len(s["strand"]["turns"]) == 1,
          json.dumps(s))
    sid = s["id"] if s else ""
    detail = cli_json("alice", "history", "view", "--session", sid).get("detail") or {}
    turn = (detail.get("turns") or [{}])[0]
    t = turn.get("turn", {})
    check("the turn has its prompt, reply, person and end", M["prompt"] in (t.get("prompt") or "")
          and M["reply"] in (t.get("reply") or "") and t.get("by") == "alice" and t.get("how") == "done",
          json.dumps(t))
    tools = [(x["call"], x["ok"]) for x in turn.get("tools", [])]
    check("its tools, with whether each worked", tools == [["toolu_1", True], ["toolu_2", False]]
          or tools == [("toolu_1", True), ("toolu_2", False)], str(tools))
    files = sorted((f["path"], f["added"], f["removed"]) for f in turn.get("files", []))
    check("its lines, counted from snapshots: hidden and ignored files left out", t.get("lines") == "counted"
          and files == [("src/app.rs", 2, 1), ("src/new.rs", 1, 0)], f"{t.get('lines')} {files}")
    digest = cli("alice", "digest", "--since", "1h")
    check("shell changes stay local and the digest explains its coverage",
          "0 files edited" in digest and "reported edit and write events" in digest
          and "local snapshots" in digest and "src/new.rs" not in digest, digest)
    after = fingerprint(repo)
    changed = sorted(k for k in set(mid[0]) | set(after[0]) if mid[0].get(k) != after[0].get(k))
    check("alice's repository is not changed (.git by hash, status, stash, refs)", after == mid,
          f"files {changed}; status, stash, refs same: {[a == b for a, b in zip(mid[1:], after[1:])]}")

    # 4. Bob's view: alice's session from the activity log only.
    def bobs():
        v = cli_json("bob", "history", "view")
        return next((x for x in v.get("sessions", []) if x.get("id") == sid), None)
    b = until(bobs, 30)
    check("bob's view shows alice's session, with no role and no strand",
          b and b.get("person") == "alice" and b.get("role") is None and "strand" not in b, json.dumps(b))
    out = cli("bob", "history", "view", "--session", sid)
    check("asking bob's view for it in full is refused", "not in that session" in out, out)
    bob_all = json.dumps(cli_json("bob", "history", "view"))
    check("bob's view has none of the prompt, command or reply",
          not any(M[k] in bob_all for k in ("prompt", "command", "reply")))

    # 5. Messages: one written from alice's view to bob's terminal, and bob's answer to her terminal.
    # A send registers its sender's terminal, even one that finds nobody: bob's, before alice writes to it.
    cli("bob", "send", "alice/nobody", "x")
    until(lambda: "bob/terminal" in cli("alice", "who", "--all"), 20)
    acted = cli("alice", "history", "act", json.dumps({"act": "write", "to": "bob/terminal", "body": "from the view"}))
    check("alice writes to bob's terminal from the view", "Sent to bob/terminal" in acted, acted)
    until(lambda: "alice/terminal" in cli("bob", "who", "--all"), 20)
    out = cli("bob", "send", "alice/terminal", f"hello {M['message']}")
    check("bob sends alice's terminal a message", "rror" not in out, out)

    def messages():
        ms = cli_json("alice", "history", "view").get("messages", [])
        got = {(m["dir"], m["stage"]) for m in ms if "from the view" in m["body"] or M["message"] in m["body"]}
        return got if len(got) >= 2 and all(stage != "queued" for _, stage in got) else None
    got = until(messages, 30)
    check("alice's view keeps both, each with its stage", got and {d for d, _ in got} == {"sent", "received"},
          str(cli_json("alice", "history", "view").get("messages")))

    # 6. Files readable by alice only; what `huddle history` says.
    hdir = os.path.join(H["alice"], "history")
    modes = {p: stat.S_IMODE(os.stat(p).st_mode) for p in [hdir] + glob.glob(os.path.join(hdir, "history.db*"))}
    check("history's folder is 0700 and its database 0600",
          modes.get(hdir) == 0o700 and all(m == 0o600 for p, m in modes.items() if p != hdir), str(modes))
    st = cli_json("alice", "history", "--json")
    check("`huddle history` counts one session and one turn, and the days kept",
          st.get("sessions") == 1 and st.get("turns") == 1 and st.get("keep_days") == 30, str(st))

    # 7. Nothing of it left either machine.
    for k in ("prompt", "command", "reply"):
        check(f"the {k} is in no frame either machine sent or read",
              all(M[k].encode() not in tap_text(w) for w in PEOPLE))
    bob_files = [p for p in glob.glob(os.path.join(H["bob"], "**"), recursive=True) if os.path.isfile(p)
                 and any(M[k].encode() in open(p, "rb").read() for k in ("prompt", "command", "reply"))]
    check("nor in any file on bob's machine", not bob_files, str(bob_files))

    # 8. Deleted now; then kept for 0 days: nothing.
    st = cli_json("alice", "history", "--json", "clear")
    kept = [p for p in glob.glob(os.path.join(hdir, "**"), recursive=True) if os.path.isfile(p)
            and any(M[k].encode() in open(p, "rb").read() for k in ("prompt", "command", "reply", "message"))]
    snaps = [p for p in glob.glob(os.path.join(hdir, "snap", "*"))]
    check("`huddle history clear` deletes the turns, the snapshots and the kept messages",
          st.get("turns") == 0 and st.get("messages") == 0 and not kept and not snaps, f"{st} {kept} {snaps}")
    cli("alice", "stop")
    cfg_path = os.path.join(H["alice"], "config.toml")
    text = open(cfg_path).read() if os.path.exists(cfg_path) else ""
    if re.search(r"^\[history\]", text, re.M):
        text = re.sub(r"(^\[history\][^\[]*?^)keep_days\s*=\s*\d+", r"\1keep_days = 0", text, count=1, flags=re.M | re.S)
    else:
        text += "\n[history]\nkeep_days = 0\n"
    open(cfg_path, "w").write(text)
    claude("user-prompt-submit", hook_event_name="UserPromptSubmit", prompt=f"again {M['prompt']}")
    claude("post-tool-use", hook_event_name="PostToolUse", tool_name="Edit", tool_use_id="edit1",
           tool_input={"file_path": os.path.join(repo, "src", "app.rs"), "old_string": "one", "new_string": "two"})
    digest = cli("alice", "digest", "--since", "1h")
    check("reported edits count with local history disabled", "1 file edited" in digest
          and "reported edit and write events" in digest and "src/app.rs" in digest, digest)
    claude("stop", hook_event_name="Stop", stop_hook_active=False, last_assistant_message="ok")
    st = cli_json("alice", "history", "--json")
    check("with keep_days = 0 nothing is kept", st.get("turns") == 0 and st.get("keep_days") == 0, str(st))
    check("and the repository is still unchanged", fingerprint(repo) == mid)
finally:
    for who in PEOPLE:
        subprocess.run([BIN, "stop"], env=env(who), capture_output=True, timeout=30)
    for who, pid in pids.items():
        if daemon_alive(who):
            print(f"{who}'s daemon {pid} still running after `huddle stop`: stopping it")
            os.kill(pid, 15)
    if not all(results):
        for who in PEOPLE:
            log = os.path.join(H[who], "daemon.log")
            if os.path.exists(log):
                print(f"--- {who} daemon.log (tail)\n" + "".join(open(log, errors="replace").readlines()[-25:]))

print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(0 if results and all(results) else 1)
