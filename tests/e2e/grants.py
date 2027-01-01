"""Grants and watch in full over the real network layer: five machines in one team.

    cargo build && python3 tests/e2e/grants.py

alex (laptop) owns the session and gives grants; bob (xps) and erin (box) get watch-full grants; carol (air) is in
the project with no grant; dave (mini) is in the team but not in the project. Checks that:
- a grant is refused for a teammate whose keys are not verified, for one outside the project, and when the window
  closes unanswered or Cancel is pressed, and nothing is stored or sent then;
- grant frames go only to the grantee's machines;
- with a live grant, the grantee's `huddle watch` shows the prompt, command and output of the session, and the owner
  sees who is watching; without one (carol, dave), nothing of it reaches the machine;
- the planted secrets are in no file under any machine's Huddle folder (databases with their -wal and -shm, logs,
  config), and in the wire taps only in content frames from alex's machine to a grantee's with a live grant;
- after a revoke, after expiry, after the grantee is removed from the team, and after the grantee is taken out of
  the project (and put back), no content reaches them;
- the daemon's socket can neither confirm a key nor make content go anywhere.
The confirmation window is the debug build's stand-in (`HUDDLE_CONFIRM_BIN`), as in verify.py. A daemon opens at most
3 windows in 10 minutes, a count it keeps in memory: alex's daemon is restarted between batches of windows. Finds the
others on the local network, so it needs no internet.
"""
import glob, json, os, pty, re, select, shutil, socket, sqlite3, subprocess, sys, tempfile, time, uuid

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-grants-")
PEOPLE = {"alex": "laptop", "bob": "xps", "carol": "air", "dave": "mini", "erin": "box"}
H = {who: os.path.join(D, who) for who in PEOPLE}
TAP = {who: os.path.join(D, f"{who}.tap") for who in PEOPLE}
OUT = {who: os.path.join(D, f"{who}.watch") for who in PEOPLE}
FAKE_BIN = os.path.join(D, "bin")
M = {f"M{i}": "hdlsecret" + uuid.uuid4().hex for i in range(7)}
M.update({k: "hdlsecret" + uuid.uuid4().hex for k in ("M1b", "M3a", "M3b", "M5a", "M5b")})
watchers = {}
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


def env(who, agent=False):
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE", "TINCAN", "CURSOR", "GEMINI", "COPILOT")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish)}
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=PEOPLE[who], HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HOME=os.path.join(D, "home"), PATH=FAKE_BIN + os.pathsep + os.environ["PATH"],
             CLAUDE_CONFIG_DIR=os.path.join(D, "claude-config"), DO_NOT_TRACK="1", TERM="xterm",
             HUDDLE_WIRE_TAP=TAP[who], HUDDLE_CONFIRM_BIN=os.path.join(FAKE_BIN, "fake-confirm"),
             HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json")
    if agent:
        e["AI_AGENT"] = "some-agent"
    return e


def cli(who, *args, cwd=None):
    r = subprocess.run([BIN, *args], env=env(who), capture_output=True, text=True, timeout=180, cwd=cwd,
                       stdin=subprocess.DEVNULL)
    return (r.stdout + r.stderr).strip()


def answer_window(who, answer):
    # Written whole, then put in place: the stand-in window must never read it half written.
    with open(os.path.join(H[who], "confirm-answer.part"), "w") as f:
        f.write(answer)
    os.replace(os.path.join(H[who], "confirm-answer.part"), os.path.join(H[who], "confirm-answer"))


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


def rpc(who, op, **fields):
    s = socket.socket(socket.AF_UNIX)
    s.settimeout(120)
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
        return json.loads(cli(who, "team", "--json"))
    except ValueError:
        return {}


def until(what, limit=45):
    end = time.time() + limit
    while time.time() < end:
        if what():
            return True
        time.sleep(1)
    return what()


def json_lines(text):
    rows = []
    for line in text.splitlines():
        try:
            rows.append(json.loads(line))
        except ValueError:
            pass
    return rows


def watched(who, kind="content"):
    """What `who`'s background `huddle watch --json` printed so far, of one type."""
    if not os.path.exists(OUT[who]):
        return []
    return [r for r in json_lines(open(OUT[who], errors="replace").read()) if r.get("type") == kind]


def got(who, marker):
    """Whether `who`'s watch printed a content row with `marker` in its prompt, command and output."""
    rows = watched(who)
    fields = {f for r in rows for f in ("prompt", "command", "output") if marker in (r.get(f) or "")}
    return fields == {"prompt", "command", "output"}


def mentions(who, marker):
    return marker in (open(OUT[who], errors="replace").read() if os.path.exists(OUT[who]) else "")


def grants(who, all_=True):
    try:
        return json.loads(cli(who, "grants", "--json", *(["--all"] if all_ else [])))
    except ValueError:
        return []


def grant_state(who, gid):
    return next((g["state"] for g in grants(who) if g["id"] == gid), None)


def watching(gid):
    return [w["machine"] for g in grants("alex", False) if g["id"] == gid for w in g.get("watching", [])]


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


def frames(who, t):
    return [x for x in tap_lines(who) if x["frame"].get("t") == t]


def db_rows(who, sql):
    path = os.path.join(H[who], "network.db")
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=10)
    try:
        return con.execute(sql).fetchall()
    finally:
        con.close()


def restart(who):
    """A daemon's window count is kept in memory: a fresh daemon starts from none."""
    cli(who, "stop")
    time.sleep(1)
    check(f"{who}'s daemon is back and connected to the others",
          until(lambda: sum(1 for x in team(who).get("members", []) if x.get("online")) == 5, 90), cli(who, "team"))


repo = os.path.join(D, "work", "api")


def hook(event, payload, session="a1"):
    r = subprocess.run([BIN, "hook", "claude-code", event], env=env("alex"), capture_output=True, timeout=60,
                       input=json.dumps({"session_id": session, "cwd": repo, **payload}).encode())
    return r.stdout + r.stderr


def plant(marker, session="a1"):
    """A prompt and a shell tool call of alex's session, with `marker` in the prompt, the command and the output."""
    out = hook("user-prompt-submit", {"hook_event_name": "UserPromptSubmit", "prompt": f"deploy with {marker}"},
               session)
    out += hook("post-tool-use", {"hook_event_name": "PostToolUse", "tool_name": "Bash",
                                  "tool_input": {"command": f"echo {marker}", "description": "say it"},
                                  "tool_response": {"stdout": f"{marker}\n", "stderr": "", "interrupted": False}},
                session)
    return out


def grant_id(out):
    m = re.search(r"\(grant ([0-9A-Z]{26})\)", out)
    return m.group(1) if m else None


os.makedirs(FAKE_BIN)
os.makedirs(os.path.join(D, "home"))
for name in ("open", "xdg-open", "osascript", "notify-send"):
    with open(os.path.join(FAKE_BIN, name), "w") as f:
        f.write("#!/bin/sh\n")
    os.chmod(os.path.join(FAKE_BIN, name), 0o755)
with open(os.path.join(FAKE_BIN, "fake-confirm"), "w") as f:
    f.write('#!/bin/sh\nf="$HUDDLE_HOME/confirm-answer"\ni=0\n'
            'while [ ! -f "$f" ] && [ "$i" -lt 300 ]; do sleep 0.1; i=$((i + 1)); done\n'
            '[ -f "$f" ] || exit 0\ncat "$f"\nrm -f "$f"\n')
os.chmod(os.path.join(FAKE_BIN, "fake-confirm"), 0o755)

hook_output = []
try:
    out = cli("alex", "init", "acme", "--as", "alex", "--no-setup", "--json")
    link = json.loads(out)["link"]
    for who in ("bob", "carol", "dave", "erin"):
        out = cli(who, "join", link, "--as", who, "--no-setup")
        check(f"{who} joins the team", who in cli(who, "team"), out)

    def connected():
        return all(sum(1 for x in team(w).get("members", []) if x.get("online")) == 5 for w in PEOPLE)
    check("the five machines are connected", until(connected, 120), cli("alex", "team"))
    ids = {w: team(w).get("endpoint", "") for w in PEOPLE}
    check("each machine's full id is known", all(len(i) == 64 for i in ids.values()), str(ids))

    os.makedirs(repo)
    for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/api.git"]):
        subprocess.run(["git", "-C", repo, *args], check=True, capture_output=True)
    out = cli("alex", "project", "create", "api", cwd=repo)
    for who in ("bob", "carol", "erin"):
        out += cli("alex", "project", "add", "api", who)
    check("alex creates project api and adds bob, carol and erin", "alex, bob, carol, erin" in out, out)

    # 1. A session of alex's before any grant.
    hook("session-start", {"hook_event_name": "SessionStart", "source": "startup"})
    hook_output.append(plant(M["M0"]))
    rows = [r for r in json_lines(cli("alex", "watch", "--once", "--json")) if r.get("type") == "event"
            and r.get("agent") == "claude-code"]
    S = rows[0]["session"] if rows else "?"
    check("alex's watch gives the session's id", len(S) == 26, str(rows))

    # 2. alex verifies bob, erin and dave in the window, so the refusals below test the rule they are about.
    for who in ("bob", "erin", "dave"):
        out = in_terminal("alex", ["verify", who], lambda code: "confirm\n" + code)
        check(f"alex verifies {who} in the window", f"Verified {who}'s 1 machine" in out, out)
    restart("alex")

    # 3. Refusals: nothing is stored, nothing is sent.
    out = in_terminal("alex", ["grant", "carol", "watch-full", "--session", S])
    check("a grant for carol, not verified, is refused", "not verified" in out and "enter this code" not in out, out)
    out = in_terminal("alex", ["grant", "dave", "watch-full", "--project", "api"])
    check("a grant for dave, outside the project, is refused", "has no machine in project api" in out
          and "enter this code" not in out, out)
    r = rpc("alex", "grant_issue", to="bob", right="watch-full", session=S, minutes=60)
    w = rpc("alex", "confirm_wait", ticket=(r.get("result") or {}).get("ticket", "?"), wait_secs=90)
    check("a grant asked for on the socket, with nobody at the window, gives nothing",
          r.get("ok") and "closed without an answer" in ((w.get("result") or {}).get("message") or ""), f"{r} {w}")
    out = in_terminal("alex", ["grant", "bob", "watch-full", "--session", S], lambda code: "cancel\n")
    check("Cancel in the window gives nothing", "Cancelled in confirmation dialog" in out, out)
    check("no grant is stored on alex's machine", db_rows("alex", "SELECT count(*) FROM grants") == [(0,)],
          str(db_rows("alex", "SELECT * FROM grants")))
    check("and no grant frame is in any tap", not any(frames(w, "grant") for w in PEOPLE),
          str([(w, len(frames(w, "grant"))) for w in PEOPLE]))

    # 4. Grants for bob (this session) and erin (every session of alex's in api).
    out = in_terminal("alex", ["grant", "bob", "watch-full", "--session", S, "--for", "1h"],
                      lambda code: "confirm\n" + code)
    G1 = grant_id(out)
    check("alex gives bob watch-full over the session (G1)", G1 is not None and "Gave bob watch-full" in out, out)
    restart("alex")
    out = in_terminal("alex", ["grant", "erin", "watch-full", "--project", "api", "--for", "1h"],
                      lambda code: "confirm\n" + code)
    G2 = grant_id(out)
    check("alex gives erin watch-full over project api (G2)", G2 is not None, out)
    check("bob's and erin's machines hold them", until(lambda: grant_state("bob", G1) == "live"
                                                       and grant_state("erin", G2) == "live", 30),
          f"{grants('bob')} {grants('erin')}")
    sent = {x["peer"] for x in frames("alex", "grant") if x["dir"] == "out"}
    check("alex's machine sent grant frames only to bob's and erin's", sent == {ids["bob"], ids["erin"]},
          str(sent))
    check("carol's and dave's machines saw no grant frame", not frames("carol", "grant") and not frames("dave", "grant"))

    # 5. Everyone else follows `huddle watch`.
    for who in ("bob", "carol", "dave", "erin"):
        f = open(OUT[who], "w")
        p = subprocess.Popen([BIN, "watch", "--json"], env=env(who), stdout=f, stderr=subprocess.STDOUT,
                             stdin=subprocess.DEVNULL)
        watchers[who] = (p, f)
    # bob's agent follows too, from its shell: `huddle watch` leaves content out there (a courtesy, see DESIGN.md).
    AGENT_OUT = os.path.join(D, "bob-agent.watch")
    f = open(AGENT_OUT, "w")
    p = subprocess.Popen([BIN, "watch", "--json"], env=env("bob", agent=True), stdout=f, stderr=subprocess.DEVNULL,
                         stdin=subprocess.DEVNULL)
    watchers["bob-agent"] = (p, f)
    check("alex's machine shows bob watching from xps and erin from box",
          until(lambda: watching(G1) == ["xps"] and watching(G2) == ["box"], 45),
          json.dumps(grants("alex", False)))

    # 6. Content reaches the grantees, and nobody else.
    hook_output.append(plant(M["M1"]))
    check("bob's watch shows M1 in the prompt, the command and the output", until(lambda: got("bob", M["M1"]), 30),
          str(watched("bob")))
    check("so does erin's", until(lambda: got("erin", M["M1"]), 30), str(watched("erin")))
    # A second session of alex's in api: erin's grant covers it, bob's (for S only) does not.
    hook("session-start", {"hook_event_name": "SessionStart", "source": "startup"}, "a2")
    hook_output.append(plant(M["M1b"], "a2"))
    check("erin's watch shows M1b, from alex's second session", until(lambda: got("erin", M["M1b"]), 30),
          str(watched("erin")[-2:]))
    time.sleep(3)
    check("bob's does not: his grant is for the first session only", not mentions("bob", M["M1b"]))
    agent_rows = json_lines(open(AGENT_OUT, errors="replace").read())
    check("the watch in bob's agent's shell shows alex's events but no content",
          any(r.get("type") == "event" for r in agent_rows) and not any(r.get("type") == "content" for r in agent_rows)
          and M["M1"] not in open(AGENT_OUT, errors="replace").read(), str(agent_rows[-3:]))
    check("carol's and dave's watches show no M1, and no content row at all",
          not mentions("carol", M["M1"]) and not mentions("dave", M["M1"])
          and not watched("carol") and not watched("dave"), f"{watched('carol')} {watched('dave')}")
    seen = [r for r in json_lines(cli("alex", "watch", "--once", "--json")) if r.get("type") == "watching"]
    check("alex's watch shows bob and erin started watching",
          {(r["grantee"], r["machine"], r["on"]) for r in seen} >= {("bob", "xps", True), ("erin", "box", True)},
          str(seen))
    row = next((r for r in watched("bob") if M["M1"] in (r.get("prompt") or "")), {})
    check("the content row names alex's session", row.get("session") == S and row.get("person") == "alex"
          and row.get("machine") == "laptop" and row.get("grant") == G1, str(row))

    # 7. Where M1 is.
    # History keeps alex's own session's prompt on his machine, for his page (`<home>/history`): the one place
    # it may be stored. Nowhere on a grantee's machine.
    own_history = os.path.join(H["alex"], "history") + os.sep

    def files_with(marker, skip_own=True):
        hits = []
        for root in list(H.values()) + [os.path.join(D, "home")]:
            for path in glob.glob(os.path.join(root, "**", "*"), recursive=True):
                if skip_own and path.startswith(own_history):
                    continue
                if os.path.isfile(path) and marker.encode() in open(path, "rb").read():
                    hits.append(path)
        return hits
    names = {os.path.basename(p) for root in H.values() for p in glob.glob(os.path.join(root, "*"))}
    check("the search covers each machine's database (with its -wal and -shm, where there are) and its log",
          {"network.db", "daemon.log"} <= names, str(sorted(names)))
    hits = files_with(M["M1"])
    check("M1 is in no file under any machine's Huddle folder but alex's own history", not hits, str(hits))
    check("alex's own history keeps it", any(p.startswith(own_history) for p in files_with(M["M1"], skip_own=False)))
    alex_m1 = [x for x in tap_lines("alex") if M["M1"].encode() in x["raw"]]
    check("in alex's tap M1 is only in content frames sent to bob or erin",
          alex_m1 and all(x["dir"] == "out" and x["frame"].get("t") == "content"
                          and x["peer"] in (ids["bob"], ids["erin"]) for x in alex_m1),
          str([(x["dir"], x["frame"].get("t"), x["peer"][:8]) for x in alex_m1]))
    for who in ("bob", "erin"):
        mine = [x for x in tap_lines(who) if M["M1"].encode() in x["raw"]]
        check(f"in {who}'s tap only in content frames read from alex's machine",
              mine and all(x["dir"] == "in" and x["frame"].get("t") == "content" and x["peer"] == ids["alex"]
                           for x in mine), str([(x["dir"], x["frame"].get("t")) for x in mine]))
    for who in ("carol", "dave"):
        check(f"{who}'s tap has no M1 and no content frame",
              tap_lines(who) and not any(M["M1"].encode() in x["raw"] for x in tap_lines(who))
              and not frames(who, "content"), str(len(tap_lines(who))))
    check("M0, planted before any grant, is in no tap at all",
          not any(M["M0"].encode() in x["raw"] for w in PEOPLE for x in tap_lines(w)))

    # 8. Revoked.
    out = in_terminal("alex", ["revoke", G1])
    check("alex revokes G1", "Revoked grant" in out, out)
    mark = len(tap_lines("alex"))
    hook_output.append(plant(M["M2"]))
    check("erin, still holding G2, gets M2", until(lambda: got("erin", M["M2"]), 30), str(watched("erin")[-2:]))
    time.sleep(3)
    check("bob does not get M2", not mentions("bob", M["M2"]))
    after = [x for x in tap_lines("alex")[mark:] if x["dir"] == "out" and x["peer"] == ids["bob"]
             and x["frame"].get("t") == "content"]
    check("alex's machine sends bob's no content frame after the revoke", not after, str(after[:2]))
    check("bob's machine shows G1 revoked", until(lambda: grant_state("bob", G1) == "revoked", 20),
          str(grants("bob")))

    # 9. Expired.
    out = in_terminal("alex", ["grant", "bob", "watch-full", "--session", S, "--for", "1m"],
                      lambda code: "confirm\n" + code)
    G3 = grant_id(out)
    check("alex gives bob G3 for one minute", G3 is not None, out)
    check("bob watches under G3", until(lambda: watching(G3) == ["xps"], 30), json.dumps(grants("alex", False)))
    hook_output.append(plant(M["M3a"]))
    check("M3a reaches bob", until(lambda: got("bob", M["M3a"]), 30), str(watched("bob")[-2:]))
    time.sleep(70)  # A chosen wait: past G3's one minute.
    hook_output.append(plant(M["M3b"]))
    check("erin gets M3b", until(lambda: got("erin", M["M3b"]), 30))
    time.sleep(3)
    check("bob does not get M3b", not mentions("bob", M["M3b"]))
    check("both sides show G3 expired", grant_state("alex", G3) == "expired" and grant_state("bob", G3) == "expired",
          f"{grant_state('alex', G3)} {grant_state('bob', G3)}")

    # 10. erin is removed from the team.
    out = in_terminal("alex", ["remove", "erin"], lambda code: "confirm\n" + code)
    check("alex removes erin", "erin" in out, out)
    mark = len(tap_lines("alex"))
    hook_output.append(plant(M["M4"]))
    time.sleep(5)
    check("erin does not get M4", not mentions("erin", M["M4"]) and not any(
        M["M4"].encode() in x["raw"] for x in tap_lines("erin")))
    to_erin = [x for x in tap_lines("alex")[mark:] if x["peer"] == ids["erin"] and M["M4"].encode() in x["raw"]]
    check("no frame to erin's machine carries M4", not to_erin)
    check("alex's machine shows G2 void", grant_state("alex", G2) == "void", str(grants("alex")))

    # 11. bob is taken out of the project, for good.
    out = in_terminal("alex", ["grant", "bob", "watch-full", "--project", "api", "--for", "1h"],
                      lambda code: "confirm\n" + code)
    G4 = grant_id(out)
    check("alex gives bob G4 over project api", G4 is not None, out)
    check("bob watches under G4", until(lambda: watching(G4) == ["xps"], 30), json.dumps(grants("alex", False)))
    hook_output.append(plant(M["M5a"]))
    check("M5a reaches bob", until(lambda: got("bob", M["M5a"]), 30), str(watched("bob")[-2:]))
    out = cli("alex", "project", "remove", "api", "bob")
    check("alex takes bob out of api", out.startswith("Project api:") and "bob" not in out.split("·")[0], out)
    hook_output.append(plant(M["M5b"]))
    time.sleep(5)
    check("bob does not get M5b", not mentions("bob", M["M5b"]))
    out = cli("alex", "project", "add", "api", "bob")
    check("alex puts bob back in api", "bob" in out, out)
    time.sleep(3)
    hook_output.append(plant(M["M6"]))
    time.sleep(5)
    check("bob still does not get M6", not mentions("bob", M["M6"]))
    check("G4 is void on alex's machine", grant_state("alex", G4) == "void", str(grants("alex")))

    # 12. The socket.
    r = rpc("alex", "verify_confirm", person="carol", digest="0" * 64)
    check("verify_confirm on the socket is refused", r.get("ok") is False, str(r))
    mark = len(frames("alex", "content"))
    r = rpc("alex", "hook_content", ticket="01ARZ3NDEKTSV4RRFFQ69G5FAV", content={"prompt": "forged"})
    time.sleep(3)
    check("hook_content with a made-up ticket fails, and no content frame follows",
          r.get("ok") is False and "no content ticket" in (r.get("error") or "")
          and len(frames("alex", "content")) == mark, str(r))

    # Every marker: never stored, never printed by a hook, and on the wire only where the checks above allow.
    hits = [(k, p) for k, v in M.items() for p in files_with(v)]
    check("no marker is in any file under any machine's Huddle folder", not hits, str(hits))
    leaked = [k for k, v in M.items() for out in hook_output if v.encode() in out]
    check("no hook printed a marker", not leaked, str(leaked))
    for who in ("carol", "dave"):
        check(f"no marker in {who}'s tap", not any(v.encode() in x["raw"] for v in M.values()
                                                   for x in tap_lines(who)))
    bob_has = {k for k, v in M.items() if any(v.encode() in x["raw"] for x in tap_lines("bob"))}
    check("bob's tap holds only the markers planted while he held a live grant",
          bob_has == {"M1", "M3a", "M5a"}, str(sorted(bob_has)))
    erin_has = {k for k, v in M.items() if any(v.encode() in x["raw"] for x in tap_lines("erin"))}
    check("erin's tap holds only those planted while she held a live grant",
          erin_has == {"M1", "M1b", "M2", "M3a", "M3b"},
          str(sorted(erin_has)))
finally:
    for who, (p, f) in watchers.items():
        p.terminate()
        try:
            p.wait(timeout=10)
        except subprocess.TimeoutExpired:
            p.kill()
        f.close()
    for who in PEOPLE:
        subprocess.run([BIN, "stop"], env=env(who), capture_output=True, timeout=30)
    if not all(results):
        for who in PEOPLE:
            log = os.path.join(H[who], "daemon.log")
            if os.path.exists(log):
                print(f"--- {who} daemon.log (tail)\n" + "".join(open(log, errors="replace").readlines()[-25:]))

passed = bool(results) and all(results)
print(f"\n{sum(results)}/{len(results)} passed")
if not passed:
    print(f"Kept for a look: {D} (output.log, and each machine's folder with its daemon.log)", flush=True)
elif os.environ.get("HUDDLE_E2E_KEEP") != "1":
    sys.stdout, sys.stderr = sys.__stdout__, sys.__stderr__
    OUTPUT_LOG.close()
    shutil.rmtree(D, ignore_errors=True)
sys.exit(0 if passed else 1)
