"""The activity log across three 'machines' (three HUDDLE_HOMEs) on one box: alex's sessions are seen by bob once a
project they share lists the repository, never by carol, who is in no project with alex.

    cargo build && python3 tests/e2e/activity.py

Each daemon writes every frame it sends and reads (before QUIC encrypts it) to a tap file (`HUDDLE_WIRE_TAP`, debug
builds only). Checks that:
- alex's own `watch` shows his sessions' events, with only metadata as targets;
- bob, added to the project later, gets the whole history (seq 1..n, no gaps), then new events as they happen;
- carol's machine stores no event and is sent no activity frame at all, live or history;
- once carol shares a second project with alex (acme/web), her machine gets alex's acme/web events only, never one
  in acme/api, and an event from a hook whose folder is in acme/web is tagged acme/web, though its session started
  in acme/api;
- a file both alex's and bob's sessions write shows one overlap on both machines, none on carol's, and is in
  `huddle digest`;
- once bob is taken out of the project, his copy of alex's events is purged and nothing new reaches him;
- no planted secret (in prompts, commands, file contents, tool output, patterns, URLs, MCP arguments, paths outside
  the repository, patch bodies) appears in any file under any machine's home, in any tap, or in any hook's output.
Finds the other machines on the local network, so it needs no internet.
"""
import fcntl, glob, json, os, sqlite3, subprocess, sys, tempfile, time, uuid

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-activity-")
PEOPLE = {"alex": "laptop", "bob": "xps", "carol": "air"}
H = {who: os.path.join(D, who) for who in PEOPLE}
TAP = {who: os.path.join(D, f"{who}.tap") for who in PEOPLE}
FAKE_CODEX = os.path.join(D, "fake-codex.sh")
FAKE_BIN = os.path.join(D, "bin")
MARKERS = {name: "hdlsecret" + uuid.uuid4().hex for name in (
    "prompt", "cmd_env", "cmd_header", "cmd_query", "cmd_first", "file_write", "file_edit_new", "file_edit_old",
    "tool_response", "grep", "url", "mcp_arg", "outside_path", "patch_body", "gemini_cmd")}
ACTIVITY_FRAMES = ("activity", "activity_pull", "activity_history")
# What every hook call printed, to search for the markers too.
hook_output = []
# The daemon each home's lock file named while this script ran: started by this script's commands.
pids = {}
results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}: {name}" + ("" if ok else f"\n      {detail}"), flush=True)


def env(who):
    e = {k: v for k, v in os.environ.items() if not k.startswith("CLAUDE") and not k.startswith("HUDDLE")}
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=PEOPLE[who], HUDDLE_NO_SERVICE="1",
             HUDDLE_CODEX_BIN=FAKE_CODEX, HUDDLE_NO_UPDATE="1", HUDDLE_NO_TRAY="1",
             HOME=os.path.join(D, "home"), PATH=FAKE_BIN + os.pathsep + os.environ["PATH"],
             CLAUDE_CONFIG_DIR=os.path.join(D, "claude-config"), DO_NOT_TRACK="1",
             HUDDLE_WIRE_TAP=TAP[who])
    # No relay answers here: machines find each other on the local network only.
    e["HUDDLE_RELAYS_URL"] = "http://127.0.0.1:9/none.json"
    return e


def note_daemon(who):
    try:
        pids[who] = int(open(os.path.join(H[who], "daemon.lock")).read().strip())
    except (OSError, ValueError):
        pass


def daemon_alive(who):
    """Whether a daemon still holds `who`'s lock (asked of the lock, as huddle does: a pid can outlive its daemon)."""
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


def hook(who, agent, event, payload):
    r = subprocess.run([BIN, "hook", agent, event], env=env(who), capture_output=True, timeout=60,
                       input=json.dumps(payload).encode())
    hook_output.append((f"{who} hook {agent} {event} stdout", r.stdout))
    hook_output.append((f"{who} hook {agent} {event} stderr", r.stderr))
    return r


def repo(who, name="api"):
    """A checkout of acme/<name> on `who`'s machine."""
    path = os.path.join(D, "work", who, name)
    os.makedirs(os.path.join(path, "src"))
    for args in (["init", "-q"], ["remote", "add", "origin", f"git@github.com:acme/{name}.git"]):
        subprocess.run(["git", "-C", path, *args], check=True, capture_output=True)
    return path


def watch(who, kind="event"):
    out = cli(who, "watch", "--once", "--json", "--since", "1h")
    rows = []
    for line in out.splitlines():
        try:
            rows.append(json.loads(line))
        except ValueError:
            pass
    return [r for r in rows if r.get("type") == kind]


def overlaps(who):
    return [o for o in watch(who, "overlap") if (o["repo"], o["target"]) == ("acme/api", "src/lib.rs")]


def db_rows(who, sql, args=()):
    """A query on `who`'s database, opened read-only (the daemon keeps it open)."""
    path = os.path.join(H[who], "network.db")
    if not os.path.exists(path):
        return []
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=10)
    try:
        return con.execute(sql, args).fetchall()
    finally:
        con.close()


def tap_lines(who):
    if not os.path.exists(TAP[who]):
        return []
    lines = []
    with open(TAP[who], "rb") as f:
        for raw in f:
            try:
                lines.append(json.loads(raw))
            except ValueError:
                lines.append({"dir": "?", "peer": "?", "frame": {"t": "unreadable"}, "raw": raw})
    return lines


def until(what, limit=45):
    end = time.time() + limit
    while time.time() < end:
        if what():
            return True
        time.sleep(1)
    return what()


os.makedirs(FAKE_BIN)
os.makedirs(os.path.join(D, "home"))
with open(FAKE_CODEX, "w") as f:
    f.write('#!/bin/sh\necho "Queued message"\n')
os.chmod(FAKE_CODEX, 0o755)
for name in ("open", "xdg-open", "osascript", "notify-send"):
    with open(os.path.join(FAKE_BIN, name), "w") as f:
        f.write("#!/bin/sh\n")
    os.chmod(os.path.join(FAKE_BIN, name), 0o755)

m = MARKERS
try:
    # 1. One team of three machines.
    out = cli("alex", "init", "acme", "--as", "alex", "--no-setup", "--json")
    link = json.loads(out)["link"]
    for who in ("bob", "carol"):
        out = cli(who, "join", link, "--as", who, "--no-setup")
        check(f"{who} joins the team", "Joined" in out or "joined" in out or who in cli(who, "team"), out)

    def team(who):
        try:
            return json.loads(cli(who, "team", "--json"))
        except ValueError:
            return {}

    def connected():
        return all(sum(1 for x in team(w).get("members", []) if x.get("online")) == 3 for w in PEOPLE)
    check("the three machines are connected to each other", until(connected, 90), cli("alex", "team"))
    ids = {w: team(w).get("endpoint", "") for w in PEOPLE}
    check("each machine's full id is known", all(len(i) == 64 for i in ids.values()), str(ids))

    # 2. A checkout of acme/api on each machine; a project of alex's alone.
    work = {w: repo(w) for w in PEOPLE}
    api = work["alex"]
    out = cli("alex", "project", "create", "core", "--repo", "acme/api")
    check("alex creates project core for acme/api, with only himself in it", "Created project core" in out, out)

    # 3. Alex's sessions, with secrets planted in everything the log must never keep.
    def claude(event, **extra):
        return hook("alex", "claude-code", event, {"session_id": "a1", "cwd": api, **extra})

    def tool(name, tool_input, **extra):
        return claude("post-tool-use", hook_event_name="PostToolUse", tool_name=name, tool_input=tool_input, **extra)

    claude("session-start", hook_event_name="SessionStart", source="startup")
    claude("user-prompt-submit", hook_event_name="UserPromptSubmit", prompt=f"please fix it, the key is {m['prompt']}")
    tool("Bash", {"command": f"CMD_ENV={m['cmd_env']} curl -H 'Authorization: Bearer {m['cmd_header']}' "
                             f"'https://example.invalid/?token={m['cmd_query']}'", "description": "fetch"},
         tool_response={"stdout": m["tool_response"], "stderr": "", "interrupted": False})
    tool("Bash", {"command": f"{m['cmd_first']} --x"})
    tool("Write", {"file_path": os.path.join(api, "src", "lib.rs"), "content": f"const KEY: &str = \"{m['file_write']}\";"})
    tool("Edit", {"file_path": os.path.join(api, "src", "lib.rs"), "old_string": m["file_edit_old"],
                  "new_string": m["file_edit_new"]})
    tool("Grep", {"pattern": m["grep"], "path": api})
    tool("WebFetch", {"url": f"https://example.invalid/{m['url']}", "prompt": "summarize"})
    tool("mcp__x__y", {"arg": f"value {m['mcp_arg']}"})
    outside = os.path.join("/tmp", os.path.basename(D), m["outside_path"], "x.txt")
    tool("Write", {"file_path": outside, "content": "x"})
    claude("stop", hook_event_name="Stop")
    claude("session-end", hook_event_name="SessionEnd", reason="exit")
    claude_events = 12

    def codex(event, **extra):
        return hook("alex", "codex", event, {"session_id": "c1", "cwd": api, **extra})
    codex("session-start", hook_event_name="SessionStart")
    # Shaped as codex-cli 0.179.0 sent them: the shell tool is Bash with the command a string, and apply_patch has the
    # patch in "command"; the output is a string.
    codex("post-tool-use", hook_event_name="PostToolUse", tool_name="Bash", tool_use_id="call_1", turn_id="t1",
          tool_input={"command": f"git push origin {m['cmd_first']}x"}, tool_response="Everything up-to-date")
    codex("post-tool-use", hook_event_name="PostToolUse", tool_name="apply_patch", tool_use_id="call_2", turn_id="t1",
          tool_target_is_remote=False, tool_response="Success.",
          tool_input={"command": f"*** Begin Patch\n*** Add File: src/patched.rs\n+{m['patch_body']}\n*** End Patch\n"})
    gemini = {"session_id": "g1", "cwd": api}
    hook("alex", "gemini", "session-start", {**gemini, "hook_event_name": "SessionStart"})
    hook("alex", "gemini", "post-tool-use", {**gemini, "hook_event_name": "AfterTool", "tool_name": "run_shell_command",
                                             "tool_input": {"command": f"cargo test -- {m['gemini_cmd']}"}})

    # 4. What alex's own watch shows.
    rows = watch("alex")
    a1 = [r for r in rows if r["agent"] == "claude-code"]
    check("alex's watch shows every event of his Claude Code session", len(a1) == claude_events,
          json.dumps(a1, indent=1))
    targets = [r.get("target") for r in a1 if r["kind"] == "tool"]
    check("targets are a repo-relative path and command kinds only",
          targets == ["curl", "other", "src/lib.rs", "src/lib.rs", None, None, None, None], str(targets))
    check("the write outside the repository has its class and no target",
          any(r["tool"] == "Write" and r.get("target") is None for r in a1), json.dumps(a1, indent=1))
    others = {(r["agent"], r.get("tool"), r.get("target")) for r in rows if r["agent"] != "claude-code"}
    check("codex and gemini tool calls are logged by command kind and patch path",
          {("codex", "Bash", "git push"), ("codex", "apply_patch", "src/patched.rs"),
           ("gemini", "run_shell_command", "cargo test")} <= others, str(others))

    # 5. Bob joins the project late: he gets the whole history from alex's machine.
    alex_a1 = sorted((r["session"], r["seq"]) for r in a1)
    out = cli("alex", "project", "add", "core", "bob")
    check("alex adds bob to core", "alex, bob" in out, out)

    def bob_has_a1():
        got = sorted((r["session"], r["seq"]) for r in watch("bob") if r["agent"] == "claude-code"
                     and r["person"] == "alex" and not r["mine"])
        return got == alex_a1 and [s for _, s in got] == list(range(1, claude_events + 1))
    check("bob's watch lists all of alex's session a1, seq 1..n with no gap (history pull)", until(bob_has_a1),
          str(watch("bob")))
    every_alex = sorted((r["session"], r["seq"]) for r in watch("alex"))
    check("and every other event of alex's in acme/api",
          until(lambda: sorted((r["session"], r["seq"]) for r in watch("bob") if r["person"] == "alex")
                == every_alex), str(watch("bob")))

    # 6. Live.
    tool("Write", {"file_path": os.path.join(api, "src", "live.rs"), "content": "live"})
    check("a new event of alex's reaches bob as it happens",
          until(lambda: any(r.get("target") == "src/live.rs" for r in watch("bob")), 20), str(watch("bob")[-3:]))

    # 7. Carol is in no project with alex: nothing, not even a frame.
    time.sleep(3)
    count = db_rows("carol", "SELECT count(*) FROM activity")
    check("carol's machine stores no activity event", count == [(0,)], str(count))
    carol_frames = [x for x in tap_lines("carol") if x["frame"].get("t") in ACTIVITY_FRAMES]
    check("carol's machine sends and reads no activity frame", tap_lines("carol") and not carol_frames,
          str(carol_frames[:3]) if carol_frames else "no tap written")
    to_carol = [x for x in tap_lines("alex") if x["dir"] == "out" and x["peer"] == ids["carol"]
                and x["frame"].get("t") in ACTIVITY_FRAMES]
    check("alex's machine sends carol's none", not to_carol, str(to_carol[:3]))
    sent_to_bob = [x for x in tap_lines("alex") if x["dir"] == "out" and x["peer"] == ids["bob"]
                   and x["frame"].get("t") in ACTIVITY_FRAMES]
    check("the tap sees the frames alex's machine sends bob's (so the carol check can fail)", bool(sent_to_bob),
          str(len(tap_lines("alex"))))

    # 7b. Carol shares another project with alex: web, for acme/web. Activity frames may go between their machines
    # now, but only events in acme/web: none of alex's in acme/api. Alex's codex session, which started in his api
    # checkout, writes a file in his web checkout: that event is in acme/web (its hook's folder), so carol gets it and
    # bob, who is not in web, does not.
    web = repo("alex", "web")
    out = cli("alex", "project", "create", "web", "--repo", "acme/web")
    check("alex creates project web for acme/web", "Created project web" in out, out)
    out = cli("alex", "project", "add", "web", "carol")
    check("alex adds carol to web", "alex, carol" in out, out)
    hook("alex", "codex", "post-tool-use", {"session_id": "c1", "cwd": web, "hook_event_name": "PostToolUse",
                                            "tool_name": "apply_patch", "tool_input": {
                                                "input": "*** Begin Patch\n*** Add File: src/page.rs\n+x\n*** End Patch\n"}})

    def carol_has_page():
        return db_rows("carol", "SELECT repo, target FROM activity WHERE origin = ? AND target = 'src/page.rs'",
                       (ids["alex"],)) == [("acme/web", "src/page.rs")]
    check("carol's machine gets alex's event in acme/web, tagged with the repository of the hook's folder",
          until(carol_has_page, 30), str(db_rows("carol", "SELECT repo, target FROM activity")))
    tool("Write", {"file_path": os.path.join(api, "src", "while_carol_shares_web.rs"), "content": "x"})
    check("bob's machine gets alex's next event in acme/api",
          until(lambda: any(r.get("target") == "src/while_carol_shares_web.rs" for r in watch("bob")), 20))
    time.sleep(3)
    repos = db_rows("carol", "SELECT DISTINCT repo FROM activity")
    check("carol's machine stores no event outside acme/web", repos == [("acme/web",)], str(repos))
    to_carol = [x for x in tap_lines("alex") if x["dir"] == "out" and x["peer"] == ids["carol"]
                and x["frame"].get("t") in ACTIVITY_FRAMES]
    check("alex's machine sends carol's activity frames now", bool(to_carol), str(len(tap_lines("alex"))))
    check("none of them names acme/api", not any("acme/api" in json.dumps(x["frame"]) for x in to_carol),
          str([x for x in to_carol if "acme/api" in json.dumps(x["frame"])][:2]))
    page_at_bob = db_rows("bob", "SELECT count(*) FROM activity WHERE target = 'src/page.rs'")
    check("bob's machine, in no project for acme/web, does not get the acme/web event", page_at_bob == [(0,)],
          str(page_at_bob))

    # 8. Overlap: bob's session writes the file alex's session wrote, while both are in core.
    def bob_tool(name, tool_input):
        return hook("bob", "claude-code", "post-tool-use", {"session_id": "b1", "cwd": work["bob"],
                    "hook_event_name": "PostToolUse", "tool_name": name, "tool_input": tool_input})
    bob_tool("Write", {"file_path": os.path.join(work["bob"], "src", "lib.rs"), "content": "bob's"})
    for who in ("alex", "bob"):
        check(f"{who}'s watch shows exactly one overlap on acme/api src/lib.rs",
              until(lambda: len(overlaps(who)) == 1, 20) and len(overlaps(who)) == 1, json.dumps(overlaps(who)))
    pair = overlaps("alex")[0] if overlaps("alex") else {}
    check("between alex's session and bob's",
          sorted([pair.get("a", {}).get("person"), pair.get("b", {}).get("person")]) == ["alex", "bob"], str(pair))
    bob_tool("Edit", {"file_path": os.path.join(work["bob"], "src", "lib.rs"), "old_string": "a", "new_string": "b"})
    tool("Edit", {"file_path": os.path.join(api, "src", "lib.rs"), "old_string": "c", "new_string": "d"})
    check("bob's edit has reached alex's machine",
          until(lambda: sum(1 for r in watch("alex") if r["person"] == "bob" and r.get("tool") == "Edit") == 1, 20))
    time.sleep(2)
    check("a second write by either side adds no other overlap",
          [len(overlaps(w)) for w in ("alex", "bob")] == [1, 1], str([overlaps(w) for w in ("alex", "bob")]))
    check("carol's watch shows no overlap", watch("carol", "overlap") == [], str(watch("carol", "overlap")))
    try:
        digest = json.loads(cli("alex", "digest", "--since", "1h", "--json"))
    except ValueError:
        digest = {}
    people = {p["person"]: p for p in digest.get("people", [])}
    check("alex's digest lists alex and bob", sorted(people) == ["alex", "bob"], json.dumps(digest)[:2000])
    a1_digest = [s for s in people.get("alex", {}).get("sessions", []) if s["agent"] == "claude-code"]
    check("with alex's session: its prompt, src/lib.rs edited and a curl command",
          len(a1_digest) == 1 and a1_digest[0]["prompts"] >= 1
          and "src/lib.rs" in [f for f, _ in a1_digest[0]["edited"]] and "curl" in a1_digest[0]["commands"],
          json.dumps(a1_digest))
    check("and the overlap", len([o for o in digest.get("overlaps", []) if o["target"] == "src/lib.rs"]) == 1,
          json.dumps(digest.get("overlaps")))
    text = cli("alex", "digest", "--since", "1h")
    check("the text digest names both people and the overlap",
          "alex:" in text and "bob:" in text and "! overlap acme/api src/lib.rs" in text, text)

    # 9. Bob is taken out: his copy is purged, and nothing new reaches him.
    out = cli("alex", "project", "remove", "core", "bob")
    check("alex removes bob from core", out.startswith("Project core: alex ·"), out)
    check("bob's machine purges alex's events",
          until(lambda: db_rows("bob", "SELECT count(*) FROM activity WHERE origin = ?", (ids["alex"],)) == [(0,)]),
          str(db_rows("bob", "SELECT count(*) FROM activity WHERE origin = ?", (ids["alex"],))))
    tool("Write", {"file_path": os.path.join(api, "src", "after_removal.rs"), "content": "x"})
    check("alex's machine still logs its own event",
          until(lambda: any(r.get("target") == "src/after_removal.rs" for r in watch("alex")), 10))
    time.sleep(15)  # A chosen wait, not a measured delivery time.
    late = db_rows("bob", "SELECT count(*) FROM activity WHERE target = 'src/after_removal.rs'")
    check("bob's machine stores no event after his removal", late == [(0,)], str(late))
    heard = [x for x in tap_lines("bob") if x["dir"] == "in" and "after_removal" in json.dumps(x["frame"])]
    check("and reads no frame naming it", not heard, str(heard[:2]))

    # 10. No secret anywhere: stored (each home) or sent (each tap), nor printed by a hook.
    for who in PEOPLE:
        cli(who, "stop")
    places = []
    # History (`<home>/history`) keeps alex's own sessions' prompts and commands on his machine, for his page: the
    # only place they may be. Checked apart below.
    own_history = os.path.join(H["alex"], "history") + os.sep
    for who in PEOPLE:
        for path in glob.glob(os.path.join(H[who], "**", "*"), recursive=True):
            if os.path.isfile(path) and not path.startswith(own_history):
                places.append((path, open(path, "rb").read()))
        if os.path.exists(TAP[who]):
            places.append((TAP[who], open(TAP[who], "rb").read()))
    places.extend(hook_output)
    leaks = [(where, name) for where, data in places for name, marker in m.items() if marker.encode() in data]
    names = {os.path.basename(p) for p, _ in places}
    check("the search covers each machine's database, its log and the taps",
          {"network.db", "daemon.log", "alex.tap", "bob.tap", "carol.tap"} <= names, str(sorted(names)))
    check(f"no planted secret in any of {len(places)} files and hook outputs", not leaks,
          "\n      ".join(f"{name} in {where}" for where, name in leaks))
    kept = b"".join(open(p, "rb").read() for p in glob.glob(own_history + "**", recursive=True) if os.path.isfile(p))
    check("alex's own history keeps his prompt, on his machine only", m["prompt"].encode() in kept,
          str(glob.glob(own_history + "**", recursive=True)))
    others = [p for who in ("bob", "carol") for p in glob.glob(os.path.join(H[who], "history", "**"), recursive=True)
              if os.path.isfile(p) and any(marker.encode() in open(p, "rb").read() for marker in m.values())]
    check("bob's and carol's history keep nothing of alex's sessions", not others, str(others))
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
                print(f"--- {who} daemon.log (tail)\n" + "".join(open(log, errors="replace").readlines()[-20:]))

print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(0 if results and all(results) else 1)
