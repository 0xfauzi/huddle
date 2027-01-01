"""Named-person approval through the approval gate, over the real network layer: three machines in one team.

    cargo build && python3 tests/e2e/approval.py

alice (mbp) owns the session and runs the gate, in a git repository that project web lists; bob (xps) is in web and
answers under an approve grant from alice; carol (air) is in web with verified keys and no grant. Every gate call is
`huddle gate-hook claude-code --budget 30` with a Claude Code PreToolUse payload. Checks that:
- an allow lets the call through with no output, a refusal denies with the note, and no answer denies on timeout;
- no grant, an expired grant and a revoked grant deny, and requests go only to a machine that holds a live grant;
- a replayed answer, a retried identical call, an answer over another hash and an answer whose signature does not
  match all deny;
- a request or an answer sent while the other computer sleeps, or a request that waits as the approver's Huddle
  restarts, goes again once that computer is back;
- a stopped daemon, and a daemon that cannot start, deny;
- a call the policy does not gate passes at once, and an input over the gate's limit is denied unsent;
- the post-tool hook ties a call that ran to its approval (ran, ran_changed);
- `huddle gate off` takes the entry out of Claude Code's settings and is in the approval record, and a call that ran
  while it was off is an ungated row;
- `huddle approvals verify`, with no daemon, finds the failures cases 13 and 14 left, passes the span after them, and
  fails copies of the record that were edited, cut or had answers swapped or changed; a redacted export verifies.
The approval window is the debug build's stand-in (`HUDDLE_CONFIRM_BIN`), as in grants.py. Every machine runs with
`HUDDLE_TEST_GATE_WAIT_MS=25000`: an approver's machine opens no window for a request with less than 20 s left, so a
shorter wait would allow nothing. Finds the others on the local network, so it needs no internet.
"""
import json, os, pty, re, select, signal, sqlite3, subprocess, sys, tempfile, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-approval-")
PEOPLE = {"alice": "mbp", "bob": "xps", "carol": "air"}
H = {who: os.path.join(D, who) for who in PEOPLE}
TAP = {who: os.path.join(D, f"{who}.tap") for who in PEOPLE}
FAKE_BIN = os.path.join(D, "bin")
WAIT_MS = 25000
REPO = os.path.join(D, "work", "web")
results = []
daemon = {"alice": None}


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
             HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json", HUDDLE_TEST_GATE_WAIT_MS=str(WAIT_MS))
    e.update(extra)
    return e


def cli(who, *args, cwd=None, **extra):
    r = subprocess.run([BIN, *args], env=env(who, **extra), capture_output=True, text=True, timeout=180, cwd=cwd,
                       stdin=subprocess.DEVNULL)
    return (r.stdout + r.stderr).strip()


def in_terminal(who, args, answer=None, code_re=rb"(?:type this code into it(?: to allow)?|[Ee]nter this code(?: to (?:confirm|approve))?): (\w+)"):
    """Runs the CLI on a terminal; once it shows the code for the window, the person answers with `answer(code)`."""
    pid, fd = pty.fork()
    if pid == 0:
        os.execve(BIN, [BIN, *args], env(who))
    out, answered, end = b"", False, time.time() + 170
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.2)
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
    return all(sum(1 for x in team(w).get("members", []) if x.get("online")) == 3 for w in PEOPLE)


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


def frames(who, t, lines=None):
    return [x for x in (tap_lines(who) if lines is None else lines) if x["frame"].get("t") == t]


def record(who):
    """The approval record's rows: (seq, kind, request, call, body)."""
    path = os.path.join(H[who], "network.db")
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=10)
    try:
        rows = con.execute("SELECT seq, kind, request, call, body FROM approval_record ORDER BY seq").fetchall()
    finally:
        con.close()
    return [{"seq": r[0], "kind": r[1], "request": r[2], "call": r[3], "body": json.loads(r[4])} for r in rows]


def rows_for(who, call):
    return [r for r in record(who) if r["call"] == call]


def request_of(call):
    for r in rows_for("alice", call):
        if r["kind"] == "request":
            return r["request"]
    return None


def kinds_for(who, request):
    return [r["kind"] for r in record(who) if r["request"] == request]


def daemon_pid(who):
    for p in filter(str.isdigit, os.listdir("/proc")):
        try:
            cmd = open(f"/proc/{p}/cmdline", "rb").read().split(b"\0")
            of = open(f"/proc/{p}/environ", "rb").read().split(b"\0")
        except OSError:
            continue
        if cmd[:2] == [BIN.encode(), b"daemon"] and f"HUDDLE_HOME={H[who]}".encode() in of:
            return int(p)
    return None


def last_link(who, peer):
    """What `who`'s log says of its link to `peer` since that was last up."""
    log = open(os.path.join(H[who], "daemon.log"), errors="replace").read()
    return log.rsplit(f"connected to {peer[:10]}", 1)[-1][:3000]


def start_alice():
    """alice's daemon, started here, so the test holds its pid."""
    log = open(os.path.join(H["alice"], "daemon.log"), "a")
    p = subprocess.Popen([BIN, "daemon"], env=env("alice"), stdin=subprocess.DEVNULL, stdout=log, stderr=log)
    daemon["alice"] = (p, log)
    until(lambda: os.path.exists(os.path.join(H["alice"], "network.sock")), 20, 0.2)
    return p


def stop_alice():
    cli("alice", "stop")
    if daemon["alice"]:
        p, log = daemon["alice"]
        try:
            p.wait(timeout=20)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait()
        log.close()
        daemon["alice"] = None


def restart_alice():
    """A daemon's window count is kept in memory: a fresh daemon starts from none."""
    stop_alice()
    time.sleep(1)
    start_alice()
    check("alice's daemon is back and connected to the others", until(connected, 90), cli("alice", "team"))


def restart_bob(**extra):
    cli("bob", "stop")
    time.sleep(1)
    cli("bob", "team", **extra)
    check(f"bob's daemon is back{' with ' + str(extra) if extra else ''} and connected", until(connected, 90),
          cli("bob", "team"))
    time.sleep(3)


n = [0]


def payload(tool="Bash", tool_input=None, call=None):
    if call is None:
        n[0] += 1
        call = f"toolu_{n[0]:03d}"
    return {"session_id": "s1", "cwd": REPO, "permission_mode": "default", "hook_event_name": "PreToolUse",
            "tool_name": tool, "tool_input": tool_input if tool_input is not None else {"command": "git push origin main"},
            "tool_use_id": call}


def gate(p, budget=30, agent="claude-code", **extra):
    """Starts the gate hook on payload `p`."""
    proc = subprocess.Popen([BIN, "gate-hook", agent, "--budget", str(budget)], env=env("alice", **extra),
                            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    proc.stdin.write(json.dumps(p).encode())
    proc.stdin.close()
    return {"proc": proc, "at": time.time(), "call": p["tool_use_id"]}


def done(g, limit=120):
    """The hook's exit code, stdout, stderr and seconds taken."""
    try:
        g["proc"].wait(timeout=limit)
    except subprocess.TimeoutExpired:
        g["proc"].kill()
        g["proc"].wait()
    took = time.time() - g["at"]
    return g["proc"].returncode, g["proc"].stdout.read().decode(), g["proc"].stderr.read().decode(), took


def reason(stdout):
    try:
        out = json.loads(stdout)["hookSpecificOutput"]
        return out["permissionDecision"], out["permissionDecisionReason"]
    except (ValueError, KeyError, TypeError):
        return None, None


def asked_bob(call):
    """Waits until alice's gate has asked about `call` and bob's machine lists it: the request id."""
    rid = [None]

    def there():
        rid[0] = rid[0] or request_of(call)
        if not rid[0]:
            return False
        try:
            listed = json.loads(cli("bob", "approvals", "--json"))
        except ValueError:
            return False
        return any(i["id"] == rid[0] for i in listed.get("inbound", []))
    until(there, 15, 0.2)
    return rid[0]


def bob_answers(rid, choice):
    """bob at his terminal: `approvals answer`, then the window."""
    return in_terminal("bob", ["approvals", "answer", rid], choice)


ALLOW = lambda code: f"allow\n{code}\nlooks fine"  # noqa: E731
REFUSE = lambda code: "refuse\n\ndo not push to main"  # noqa: E731


def grant_bob(for_):
    out = in_terminal("alice", ["grant", "bob", "approve", "--project", "web", "--for", for_],
                      lambda code: "confirm\n" + code)
    m = re.search(r"\(grant ([0-9A-Z]{26})\)", out)
    gid = m.group(1) if m else None
    check(f"alice gives bob approve over project web for {for_}", gid is not None, out)

    def held():
        try:
            return any(g["id"] == gid and g["state"] == "live" for g in json.loads(cli("bob", "grants", "--json", "--all")))
        except ValueError:
            return False
    check("bob's machine holds it", until(held, 30), cli("bob", "grants"))
    return gid


def revoke(gid):
    out = in_terminal("alice", ["revoke", gid])
    check(f"alice revokes {gid}", "Revoked grant" in out, out)


def settings():
    path = os.path.join(home("alice"), ".claude", "settings.json")
    try:
        return json.load(open(path))
    except (OSError, ValueError):
        return {}


def gate_entries():
    return [h for g in settings().get("hooks", {}).get("PreToolUse", []) for h in g.get("hooks", [])
            if " gate-hook claude-code " in h.get("command", "")]


os.makedirs(FAKE_BIN)
for who in PEOPLE:
    os.makedirs(home(who))
for name in ("open", "xdg-open", "osascript", "notify-send"):
    with open(os.path.join(FAKE_BIN, name), "w") as f:
        f.write("#!/bin/sh\n")
    os.chmod(os.path.join(FAKE_BIN, name), 0o755)
# `gate set` asks Claude Code its version: this one is new enough, and no real claude runs.
with open(os.path.join(FAKE_BIN, "claude"), "w") as f:
    f.write("#!/bin/sh\necho '2.1.300 (Claude Code)'\n")
os.chmod(os.path.join(FAKE_BIN, "claude"), 0o755)
with open(os.path.join(FAKE_BIN, "fake-confirm"), "w") as f:
    f.write('#!/bin/sh\nf="$HUDDLE_HOME/confirm-answer"\ni=0\n'
            'while [ ! -f "$f" ] && [ "$i" -lt 300 ]; do sleep 0.1; i=$((i + 1)); done\n'
            '[ -f "$f" ] || exit 0\ncat "$f"\nrm -f "$f"\n')
os.chmod(os.path.join(FAKE_BIN, "fake-confirm"), 0o755)

no_live_grant = []  # (start, end) indexes into alice's tap during which bob held no live grant
try:
    out = cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json")
    link = json.loads(out)["link"]
    for who in ("bob", "carol"):
        out = cli(who, "join", link, "--as", who, "--no-setup")
        check(f"{who} joins the team", who in cli(who, "team"), out)
    check("the three machines are connected", until(connected, 120), cli("alice", "team"))
    ids = {w: team(w).get("endpoint", "") for w in PEOPLE}
    check("each machine's full id is known", all(len(i) == 64 for i in ids.values()), str(ids))

    os.makedirs(REPO)
    for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/web.git"]):
        subprocess.run(["git", "-C", REPO, *args], check=True, capture_output=True)
    out = cli("alice", "project", "create", "web", cwd=REPO)
    for who in ("bob", "carol"):
        out += cli("alice", "project", "add", "web", who)
    check("alice creates project web and adds bob and carol", "alice, bob, carol" in out, out)

    for a, b in (("alice", "bob"), ("alice", "carol"), ("bob", "alice"), ("carol", "alice")):
        out = in_terminal(a, ["verify", b], lambda code: "confirm\n" + code)
        check(f"{a} verifies {b} in the window", f"Verified {b}'s 1 machine" in out, out)
    # From here alice's daemon is one this test started: case 10 stops it by its pid.
    restart_alice()

    G1 = grant_bob("1h")
    out = in_terminal("alice", ["gate", "set", "web", "writes", "--approver", "bob"])
    check("alice sets web's policy: writes, approved by bob", "now require approval from bob" in out
          and "Recorded in the approval log" in out, out)
    entry = gate_entries()
    check("Claude Code's settings hold the gate entry: onFailure block, timeout 340 s, matcher *, budget 320",
          len(entry) == 1 and entry[0].get("onFailure") == "block" and entry[0].get("timeout") == 340
          and "--budget 320" in entry[0]["command"]
          and settings()["hooks"]["PreToolUse"][0]["matcher"] == "*", json.dumps(settings()))
    shown = json.loads(cli("alice", "gate", "--json"))
    check("huddle gate shows it on, with the policy", shown.get("on") is True and len(shown.get("policies", [])) == 1
          and shown["policies"][0]["approvers"] == ["bob"], json.dumps(shown))
    check("a policy row is in alice's record", any(r["kind"] == "policy" for r in record("alice")))

    # 1. Allowed.
    P1 = payload()
    g = gate(P1)
    rid = asked_bob(P1["tool_use_id"])
    out = bob_answers(rid, ALLOW)
    check("bob allows in the window", "Allowed. Sent to mbp." in out, out)
    code, stdout, stderr, took = done(g)
    check("1. allow_lets_the_call_through: exit 0, nothing printed", code == 0 and stdout == "",
          f"{code} {stdout!r} {stderr!r}")
    ks = kinds_for("alice", rid)
    ans = [r for r in record("alice") if r["request"] == rid and r["kind"] == "answer"]
    check("alice's record: the request, then an allow answer", ks and ks[0] == "request" and len(ans) == 1
          and ans[0]["body"]["answer"]["body"]["decision"] == "allow", str(ks))
    kb = kinds_for("bob", rid)
    check("bob's record: received, then answered", "received" in kb and "answered" in kb
          and kb.index("received") < kb.index("answered"), str(kb))

    # 2. Refused.
    g = gate(payload())
    rid = asked_bob(g["call"])
    bob_answers(rid, REFUSE)
    code, stdout, stderr, took = done(g)
    decision, why = reason(stdout)
    check("2. refuse_denies_with_the_note: exit 2, deny, the note and 'refused'", code == 2 and decision == "deny"
          and "do not push to main" in (why or "") and "refused" in (why or ""), f"{code} {stdout!r}")
    check("the reason is on stderr too", why and stderr.strip() == why, repr(stderr))

    # 3. Nobody answers.
    g = gate(payload())
    rid = asked_bob(g["call"])
    code, stdout, stderr, took = done(g)
    decision, why = reason(stdout)
    check("3. timeout_denies: exit 2 after the wait, 'no answer came from bob'", code == 2
          and "no answer came from bob" in (why or "") and took >= WAIT_MS / 1000 - 1, f"{code} {took:.1f} {why}")
    check("alice's record has a timeout row", "timeout" in kinds_for("alice", rid), str(kinds_for("alice", rid)))
    check("bob's machine got approval_settled for it", until(lambda: any(
        x["dir"] == "in" and x["frame"].get("request") == rid for x in frames("bob", "approval_settled")), 10))

    # 8. The exact payload of case 1 again, same tool_use_id: a new request, and nobody answers.
    g = gate(P1)
    code, stdout, stderr, took = done(g)
    decision, why = reason(stdout)
    reqs = [r["request"] for r in rows_for("alice", P1["tool_use_id"]) if r["kind"] == "request"]
    check("8. retried_identical_call_needs_a_new_answer: exit 2 on timeout, under a second request",
          code == 2 and "no answer came from bob" in (why or "") and len(set(reqs)) == 2, f"{code} {why} {reqs}")

    # 11. Not gated.
    mark = len(tap_lines("alice"))
    g = gate(payload("Read", {"file_path": os.path.join(REPO, "README.md")}))
    code, stdout, stderr, took = done(g)
    time.sleep(1)
    check("11. not_gated_call_passes_fast: exit 0, nothing printed, no approval_ask",
          code == 0 and stdout == "" and not frames("alice", "approval_ask", tap_lines("alice")[mark:]),
          f"{code} {took:.2f} {stdout!r}")
    print(f"      (the ungated call took {took:.2f} s, measured here)")

    # 12. Too large.
    mark = len(tap_lines("alice"))
    g = gate(payload("Write", {"file_path": os.path.join(REPO, "big.txt"), "content": "x" * 70000}))
    code, stdout, stderr, took = done(g)
    decision, why = reason(stdout)
    check("12. too_large_input_denies: exit 2, no frame", code == 2 and "more than the 65536 bytes" in (why or "")
          and not frames("alice", "approval_ask", tap_lines("alice")[mark:]), f"{code} {why}")

    # bob's machine opens at most 3 windows in 10 minutes: verify, case 1 and case 2 used them.
    restart_bob()

    # 13. What ran after an allow.
    def post(p, tool_input):
        q = dict(p, hook_event_name="PostToolUse", tool_input=tool_input,
                 tool_response={"stdout": "", "stderr": "", "interrupted": False})
        subprocess.run([BIN, "hook", "claude-code", "post-tool-use"], env=env("alice"), capture_output=True,
                       timeout=60, input=json.dumps(q).encode())

    P13 = payload()
    g = gate(P13)
    rid = asked_bob(P13["tool_use_id"])
    bob_answers(rid, ALLOW)
    code, *_ = done(g)
    post(P13, P13["tool_input"])
    check("13. ran_and_ran_changed: allowed, then the same input ran: a ran row",
          code == 0 and until(lambda: "ran" in kinds_for("alice", rid), 10), str(kinds_for("alice", rid)))
    P13b = payload()
    g = gate(P13b)
    rid = asked_bob(P13b["tool_use_id"])
    bob_answers(rid, ALLOW)
    code, *_ = done(g)
    post(P13b, {"command": "git push --force origin main"})
    check("allowed, then another input ran: a ran_changed row",
          code == 0 and until(lambda: "ran_changed" in kinds_for("alice", rid), 10), str(kinds_for("alice", rid)))

    # 4. The policy names carol, who holds no grant.
    out = in_terminal("alice", ["gate", "set", "web", "writes", "--approver", "carol"])
    check("alice names carol as the approver", "now require approval from carol" in out, out)
    mark = len(tap_lines("alice"))
    g = gate(payload())
    code, stdout, stderr, took = done(g)
    decision, why = reason(stdout)
    time.sleep(1)
    check("4. no_grant_denies: exit 2 at once, 'no teammate holds a live approve grant'",
          code == 2 and "no teammate holds a live approve grant" in (why or "") and took < 10, f"{code} {took} {why}")
    check("and no approval_ask frame left alice's machine",
          not frames("alice", "approval_ask", tap_lines("alice")[mark:]))
    out = in_terminal("alice", ["gate", "set", "web", "writes", "--approver", "bob"])
    check("alice names bob again", "now require approval from bob" in out, out)

    # 4b. The rule waits for alice herself: Claude Code asks her, also in a mode its settings would let a call run in;
    # Codex cannot ask, so there the call is refused; nothing goes to a teammate.
    out = in_terminal("alice", ["gate", "set", "web", "writes", "--approver", "me"])
    check("alice sets web's rule to wait for her own yes",
          "now require your own confirmation" in out, out)
    mark = len(tap_lines("alice"))
    for mode in ("default", "acceptEdits", "plan", "auto"):
        p = payload()
        p["permission_mode"] = mode
        code, stdout, stderr, took = done(gate(p))
        decision, why = reason(stdout)
        check(f"4b. {mode}: exit 0 with permissionDecision ask, at once", code == 0 and decision == "ask"
              and "wait for your yes" in (why or "") and took < 10, f"{code} {stdout!r} {stderr!r}")
        check(f"and an asked_here row for it ({mode})", "asked_here" in [r["kind"] for r in rows_for("alice", p["tool_use_id"])])
    for agent, mode in (("codex", "default"), ("claude-code", "bypassPermissions"), ("claude-code", "dontAsk")):
        p = payload()
        p["permission_mode"] = mode
        code, stdout, stderr, took = done(gate(p, agent=agent))
        decision, why = reason(stdout)
        check(f"4b. {agent} in {mode}: refused, exit 2, and it says why", code == 2 and decision == "deny"
              and "was not run" in (why or ""), f"{code} {stdout!r}")
    check("no approval_ask left alice's machine for any of them",
          not frames("alice", "approval_ask", tap_lines("alice")[mark:]))
    out = in_terminal("alice", ["gate", "set", "web", "writes", "--approver", "bob"])
    check("alice names bob once more", "now require approval from bob" in out, out)

    # 5. Expired. From revoking G1 until G4 is held, bob holds a live grant only while G2 and G3 are live: the tap
    # indexes of the stretches without one are kept for case 15.
    gap = len(tap_lines("alice"))
    revoke(G1)
    G2 = grant_bob("1m")
    no_live_grant.append((gap, len(tap_lines("alice")) - 1))
    time.sleep(65)  # A chosen wait: past G2's one minute.
    gap = len(tap_lines("alice"))
    g = gate(payload())
    code, stdout, stderr, took = done(g)
    decision, why = reason(stdout)
    check("5. expired_grant_denies: exit 2, no approver", code == 2 and "no teammate holds a live approve grant"
          in (why or ""), f"{code} {why}")

    # 6. Revoked while the call waits.
    restart_alice()
    G3 = grant_bob("1h")
    no_live_grant.append((gap, len(tap_lines("alice")) - 1))
    g = gate(payload())
    rid = asked_bob(g["call"])
    gap = len(tap_lines("alice"))
    revoke(G3)
    out = bob_answers(rid, ALLOW)
    code, stdout, stderr, took = done(g)
    decision, why = reason(stdout)
    ks = kinds_for("alice", rid)
    check("6. revoked_grant_denies: exit 2, and no answer row", code == 2 and "answer" not in ks,
          f"{code} {why} {ks} {out}")
    print(f"      (bob's side said: {out.strip().splitlines()[-1] if out.strip() else ''}; alice's rows: {ks})")
    g = gate(payload())
    code, stdout, stderr, took = done(g)
    decision, why = reason(stdout)
    check("a call right after denies at once with no approver", code == 2 and took < 10
          and "no teammate holds a live approve grant" in (why or ""), f"{code} {took} {why}")
    G4 = grant_bob("1h")
    no_live_grant.append((gap, len(tap_lines("alice")) - 1))

    # 7. Replay: bob's daemon sends its last answer again when the next request comes.
    restart_bob(HUDDLE_TEST_APPROVAL_TAMPER="replay")
    g = gate(payload())
    first = asked_bob(g["call"])
    bob_answers(first, ALLOW)
    code, *_ = done(g)
    check("7. replayed_answer_denies: the first call is allowed", code == 0, str(code))
    g = gate(payload())
    second = asked_bob(g["call"])
    code, stdout, stderr, took = done(g)
    decision, why = reason(stdout)
    check("the second, not answered by the person, denies on timeout", code == 2
          and "no answer came from bob" in (why or ""), f"{code} {why}")
    rejected = [r for r in record("alice") if r["kind"] == "answer_rejected" and r["request"] == first]
    check("alice's record: the copy and the replay of the first answer are rejected as already used",
          len(rejected) >= 2 and all("answered already" in r["body"]["why"] for r in rejected)
          and "answer" not in kinds_for("alice", second), str([r["body"]["why"] for r in rejected]))

    # 9. An answer signed over another hash.
    restart_bob(HUDDLE_TEST_APPROVAL_TAMPER="hash")
    g = gate(payload())
    rid = asked_bob(g["call"])
    bob_answers(rid, ALLOW)
    code, stdout, stderr, took = done(g)
    rej = [r["body"]["why"] for r in record("alice") if r["kind"] == "answer_rejected" and r["request"] == rid]
    check("9. answer_for_a_different_input_denies: exit 2, answer_rejected 'hash'",
          code == 2 and any("hash" in w for w in rej), f"{code} {rej}")

    # 9b. An answer whose signature does not match.
    restart_bob(HUDDLE_TEST_APPROVAL_TAMPER="sig")
    g = gate(payload())
    rid = asked_bob(g["call"])
    bob_answers(rid, ALLOW)
    code, stdout, stderr, took = done(g)
    rej = [r["body"]["why"] for r in record("alice") if r["kind"] == "answer_rejected" and r["request"] == rid]
    check("9b. an answer with a bad signature denies: exit 2, answer_rejected 'signature'",
          code == 2 and any("signature" in w for w in rej), f"{code} {rej}")
    restart_bob()

    # 9c, 9d. A computer sleeps as something is sent to it: what went into the link that ends unanswered goes again.
    # (With 45 s to answer: bob's Huddle takes no answer with less than 20 s left, and two computers sleep first.)
    short, WAIT_MS = WAIT_MS, 45_000
    restart_alice()
    bp = daemon_pid("bob")
    check("bob's daemon is found", bp is not None)
    os.kill(bp, signal.SIGSTOP)
    try:
        time.sleep(3)  # the link ends after 8 s of silence: the request is in it before that, on a slow computer too
        g = gate(payload(), budget=60)  # (two computers sleep before it is answered)
        until(lambda: request_of(g["call"]), 10, 0.2)
        ended = until(lambda: "silent for" in last_link("alice", ids["bob"]), 10, 0.2)
    finally:
        os.kill(bp, signal.SIGCONT)
    check("alice's link to bob's sleeping computer ended after it was asked", ended, last_link("alice", ids["bob"]))
    rid = asked_bob(g["call"])
    check("9c. asked while bob's computer slept: it lists the request once it is awake", any(
        i["id"] == rid for i in json.loads(cli("bob", "approvals", "--json")).get("inbound", [])), rid)
    ap, _ = daemon["alice"]

    def as_alice_sleeps(code):
        os.kill(ap.pid, signal.SIGSTOP)
        time.sleep(5)
        return ALLOW(code)
    try:
        said = bob_answers(rid, as_alice_sleeps)
        ended = until(lambda: "silent for" in last_link("bob", ids["alice"]), 10, 0.2)
    finally:
        os.kill(ap.pid, signal.SIGCONT)
    check("bob's link to alice's sleeping computer ended after he allowed", ended, said)
    code, stdout, stderr, took = done(g)
    check("9d. allowed while alice's computer slept: the call goes through once it is awake", code == 0 and stdout == "",
          f"{code} {stdout!r} {said[-400:]}")
    check("one answer is in alice's record, and one in bob's",
          [kinds_for("alice", rid).count("answer"), kinds_for("bob", rid).count("answered")] == [1, 1],
          f"{kinds_for('alice', rid)} {kinds_for('bob', rid)}")

    WAIT_MS = short
    restart_alice()

    # 9e. The approver's Huddle restarts while a request waits there: it waits there again, and can be answered.
    g = gate(payload())
    rid = asked_bob(g["call"])
    cli("bob", "stop")
    cli("bob", "team")
    check("9e. after bob's Huddle restarted, the request waits there again", until(lambda: any(
        i["id"] == rid for i in json.loads(cli("bob", "approvals", "--json") or "{}").get("inbound", [])), 20, 0.2), rid)
    code, stdout, stderr, took = done(g)
    check("unanswered, the call is denied when its time runs out, as before", code == 2, f"{code} {stdout!r}")
    until(connected, 90)

    # 10. The daemon is stopped, or cannot start.
    p, _ = daemon["alice"]
    os.kill(p.pid, signal.SIGSTOP)
    try:
        g = gate(payload(), budget=10)
        code, stdout, stderr, took = done(g)
    finally:
        os.kill(p.pid, signal.SIGCONT)
    decision, why = reason(stdout)
    check("10a. daemon_down_denies: a stopped daemon: exit 2 with the hook deadline text",
          code == 2 and "got no verdict from Huddle's background service within 10 s" in (why or ""), f"{code} {why}")
    print(f"      (it took {took:.1f} s, measured here)")
    not_a_dir = os.path.join(D, "not-a-folder")
    open(not_a_dir, "w").close()
    g = gate(payload(), HUDDLE_HOME=not_a_dir)
    code, stdout, stderr, took = done(g)
    decision, why = reason(stdout)
    check("10b. a daemon that cannot start: exit 2 with the error text",
          code == 2 and (why or "").startswith("Huddle: the approval gate could not check this tool call ("),
          f"{code} {why}")

    # 14. Off.
    out = in_terminal("alice", ["gate", "off"])
    check("14. gate_off_passes_and_is_recorded: huddle gate off says so", "Approval gate paused on this machine" in out, out)
    check("the entry is gone from Claude Code's settings", not gate_entries(), json.dumps(settings()))
    check("a gate_off row is in alice's record", any(r["kind"] == "gate_off" for r in record("alice")))
    mark = len(tap_lines("alice"))
    P14 = payload()
    g = gate(P14)
    code, stdout, stderr, took = done(g)
    check("the gate passes the call", code == 0 and stdout == "" and not frames(
        "alice", "approval_ask", tap_lines("alice")[mark:]), f"{code} {stdout!r}")
    off_rows = [r for r in record("alice") if r["kind"] == "settings"]
    check("the settings watch recorded the entry gone", off_rows and not off_rows[-1]["body"]["settings"][0]["entry"],
          str(off_rows[-1:]))
    post(P14, P14["tool_input"])
    ungated = lambda: [r for r in rows_for("alice", P14["tool_use_id"]) if r["kind"] == "ungated"]  # noqa: E731
    check("the call ran with the gate off: an ungated row that says so", until(lambda: ungated(), 10)
          and ungated()[0]["body"]["gate_off"] is True, str(rows_for("alice", P14["tool_use_id"])))
    out = in_terminal("alice", ["gate", "on"])
    check("huddle gate on puts the entry back, with a gate_on row", "Approval gate enabled" in out and len(gate_entries()) == 1
          and any(r["kind"] == "gate_on" for r in record("alice")), out)
    on_rows = [r for r in record("alice") if r["kind"] == "settings"]
    check("and the settings watch recorded it back, with onFailure block", on_rows
          and on_rows[-1]["body"]["settings"][0]["entry"] and on_rows[-1]["body"]["settings"][0]["on_failure_block"]
          and on_rows[-1]["body"]["settings"][0]["version"] == "2.1.300", str(on_rows[-1:]))
    after_14 = time.time()

    # 15. Over the whole run.
    asks = [x for x in frames("alice", "approval_ask") if x["dir"] == "out"]
    check("15. wire_tap_only_grantees_get_requests: every approval_ask went to bob's machine",
          asks and all(x["peer"] == ids["bob"] for x in asks), str({x["peer"][:8] for x in asks}))
    carol = [x for t in ("approval_ask", "approval_answer", "approval_settled", "approval_received")
             for x in frames("carol", t)]
    check("carol's machine saw no approval frame", not carol, str(len(carol)))
    lines = tap_lines("alice")
    during = [x for s, e in no_live_grant for x in frames("alice", "approval_ask", lines[s:e + 1])
              if x["dir"] == "out" and x["peer"] == ids["bob"]]
    check("no approval_ask went to bob while he held no live grant", not during and len(no_live_grant) == 3,
          f"{len(during)} {no_live_grant}")

    # C. The record, checked offline. Cases 13 (ran_changed) and 14 (a call that ran with the gate off) left failures
    # in alice's record by design; from a minute after them on, it verifies.
    out_a, out_b = os.path.join(D, "alice.json"), os.path.join(D, "bob.json")
    said = cli("alice", "approvals", "export", "--out", out_a) + cli("bob", "approvals", "export", "--out", out_b)
    check("alice and bob export their records", os.path.exists(out_a) and os.path.exists(out_b)
          and oct(os.stat(out_a).st_mode & 0o777) == "0o600", said)
    log = cli("alice", "approvals", "log")
    check("huddle approvals log prints one line a row", len(log.splitlines()) == len(record("alice"))
          and " request " in log and " answer " in log, log[-600:])
    clean = os.path.join(D, "verifier")
    os.makedirs(clean)

    def verify(*args):
        e = env("alice", HUDDLE_HOME=clean)
        r = subprocess.run([BIN, "approvals", "verify", *args], env=e, capture_output=True, text=True, timeout=120,
                           stdin=subprocess.DEVNULL)
        return r.returncode, r.stdout + r.stderr

    code, out = verify("--file", out_a, "--witness", out_b, "--json")
    try:
        report = json.loads(out)
    except ValueError:
        report = {}
    checks = sorted({f["check"] for f in report.get("failures", [])})
    check("verify of alice's record with bob's as witness, with no daemon: exit 1, only cases 13 and 14 fail",
          code == 1 and checks == ["ran changed", "ungated"], f"{code} {checks} {out[-3000:]}")
    check("no daemon was started for it", not os.path.exists(os.path.join(clean, "network.sock")))
    code, out = verify("--file", out_a, "--witness", out_b)
    check("its text names them and says what it did not check", code == 1 and "Failures:" in out
          and "ran changed" in out and "the gate was off" in out and "grant rule 12" in out, out[-2000:])
    time.sleep(max(0, after_14 + 62 - time.time()))  # A chosen wait: --since takes minutes.
    code, out = verify("--file", out_a, "--witness", out_b, "--since", "1m")
    check("with --since after cases 13 and 14: exit 0", code == 0 and "Failures: none." in out, out[-3000:])

    def tampered(name, change):
        bundle = json.load(open(out_a))
        change(bundle["rows"])
        path = os.path.join(D, f"tampered-{name}.json")
        with open(path, "w") as f:
            json.dump(bundle, f)
        code, out = verify("--file", path, "--witness", out_b, "--since", "1m")
        check(f"a copy with {name}: exit 1", code == 1, f"{code} {out[-1500:]}")

    def canonical(v):
        return json.dumps(v, sort_keys=True, separators=(",", ":"), ensure_ascii=False)

    def answer_rows(rows, allowed=None):
        out = [r for r in rows if r["kind"] == "answer"]
        if allowed is not None:
            out = [r for r in out if (json.loads(r["body"])["answer"]["body"]["decision"] == "allow") == allowed]
        return out

    def edit_body(rows):
        r = answer_rows(rows)[0]
        v = json.loads(r["body"])["decided_at"]
        r["body"] = r["body"].replace(f'"decided_at":{v}', f'"decided_at":{v + 1}')

    def delete_row(rows):
        del rows[len(rows) // 2]

    def swap_answers(rows):
        x, y = answer_rows(rows)[:2]
        bx, by = json.loads(x["body"]), json.loads(y["body"])
        bx["answer"], by["answer"] = by["answer"], bx["answer"]
        x["body"], y["body"] = canonical(bx), canonical(by)

    def to_refuse(rows):
        r = answer_rows(rows, allowed=True)[0]
        b = json.loads(r["body"])
        b["answer"]["body"]["decision"] = "refuse"
        r["body"] = canonical(b)

    tampered("a row's body text edited", edit_body)
    tampered("a row deleted", delete_row)
    tampered("the answer bodies of two answer rows swapped", swap_answers)
    tampered("an allowed answer changed to refuse", to_refuse)
    junk = os.path.join(D, "junk.json")
    with open(junk, "w") as f:
        f.write("this is not JSON")
    code, out = verify("--file", junk)
    check("a file that is not JSON: exit 2", code == 2, f"{code} {out}")
    out_r = os.path.join(D, "alice-redacted.json")
    cli("alice", "approvals", "export", "--redact", "--out", out_r)
    redacted = json.load(open(out_r))
    check("the redacted export holds no tool call input", all(
        json.loads(r["body"]).get("input") is None for r in redacted["rows"]) and "git push" not in json.dumps(
        [json.loads(r["body"]).get("input") for r in redacted["rows"]]))
    code, out = verify("--file", out_r, "--witness", out_b, "--since", "1m")
    check("the redacted export verifies for the clean span, and says the binding is unchecked",
          code == 0 and "binding to the exact input not checked" in out, out[-2000:])
finally:
    for who in ("bob", "carol"):
        subprocess.run([BIN, "stop"], env=env(who), capture_output=True, timeout=30)
    stop_alice()
    if not all(results):
        for who in PEOPLE:
            log = os.path.join(H[who], "daemon.log")
            if os.path.exists(log):
                print(f"--- {who} daemon.log (tail)\n" + "".join(open(log, errors="replace").readlines()[-30:]))

print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(0 if results and all(results) else 1)
