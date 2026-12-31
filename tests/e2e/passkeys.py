"""Passkeys end to end: a teammate's gated call allowed from a computer without a screen, with real daemons, a real
`huddle relay serve` behind a local TLS proxy, and Chromium with a virtual authenticator.

    cargo build && NODE_PATH=$(npm root -g) python3 tests/e2e/passkeys.py

bob (mbp) has a screen: his windows are the debug build's stand-in (`HUDDLE_CONFIRM_BIN`), as in approval.py. alice
(ws) is a remote workspace (a Coder workspace, as its variables say): no window can open there, and an agent there acts
as alice. bob owns
project web and runs the approval gate; alice answers under an approve grant from bob.

alice adds a passkey on the relay's register page; bob compares the six words and binds it in his window, which turns
checking on for the team. Then the control and every attack of the proof (FINDINGS.md, part 3), against the product:

  0. control: alice reads the call on the relay's confirm page and allows it with her passkey: the gate runs it;
  1. the agent replays the answer and its proof exactly as they went: refused;
  2. the agent uses that proof for another request: refused;
  3. the agent signs with a key of its own under alice's credential id: refused;
  4. the agent signs with a key of its own under its own credential id: refused;
  5. the agent registers a key of its own and has the workspace bind it: bob is shown other words, and the binding
     does not count; a proof by that key is refused;
  6-10. the agent's own page asks the browser for alice's passkey with each rpId it could name: refused by the browser;
  11. the agent's page reads the relay's confirm page across origins: blocked by the browser;
  12. the agent's page makes a passkey of its own at its own origin and signs the request: refused;
  13. the agent swaps what the confirm page shows while alice reads it (a second message, a changed address): the page
      refuses, nothing is confirmed;
  14. the agent lets in a made-up person with the team link and answers that person's first window itself: that
      computer does not count as one with a screen until bob confirms it in his window, so it cannot bind the agent's
      key to alice.

The agent plays through `HUDDLE_TEST_PASSKEY_AGENT` (debug builds only): it can sign anything as the workspace, as an
agent with a shell there can. Screenshots of the relay's pages go to `$HUDDLE_E2E_SHOTS` (or the test's folder).
Finds the other daemon on the local network, so it needs no internet.
"""
import json, os, pty, re, select, socket, subprocess, sys, tempfile, time, urllib.parse, urllib.request

import person

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-passkeys-")
SHOTS = os.environ.get("HUDDLE_E2E_SHOTS") or os.path.join(D, "shots")
PEOPLE = {"bob": "mbp", "alice": "ws"}
H = {who: os.path.join(D, who) for who in PEOPLE}
TAP = {who: os.path.join(D, f"{who}.tap") for who in PEOPLE}
FAKE_BIN = os.path.join(D, "bin")
REPO = os.path.join(D, "work", "web")
WAIT_MS = 150000
results = []
procs = []


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


TLS_PORT, RELAY_PORT = free_port(), free_port()
ORIGIN = f"https://confirm.huddle.test:{TLS_PORT}"


def check(name, ok, detail=""):
    ok = bool(ok)
    results.append((name, ok))
    print(f"{'PASS' if ok else 'FAIL'}: {name}" + ("" if ok else f"\n      {detail}"), flush=True)


def home(who):
    return os.path.join(D, "home-" + who)


def env(who, **extra):
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE", "TINCAN", "CURSOR", "GEMINI", "COPILOT")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish) and k not in ("DISPLAY", "WAYLAND_DISPLAY")}
    e.update(person.GUIDE_SEEN)
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=PEOPLE[who], HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HUDDLE_NO_BROWSER="1", HOME=home(who), PATH=FAKE_BIN + os.pathsep + os.environ["PATH"],
             CLAUDE_CONFIG_DIR=os.path.join(home(who), ".claude"), DO_NOT_TRACK="1", TERM="xterm",
             HUDDLE_WIRE_TAP=TAP[who], HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json",
             HUDDLE_TEST_GATE_WAIT_MS=str(WAIT_MS))
    if who != "alice":
        e.update(HUDDLE_CONFIRM_BIN=os.path.join(FAKE_BIN, "fake-confirm"))
    else:
        e.update(CODER="true", HUDDLE_TEST_CONFIRM_ORIGIN=ORIGIN, HUDDLE_TEST_PASSKEY_AGENT="1")
    e.update(extra)
    return e


def cli(who, *args, cwd=None):
    r = subprocess.run([BIN, *args], env=env(who), capture_output=True, text=True, timeout=180, cwd=cwd,
                       stdin=subprocess.DEVNULL)
    return (r.stdout + r.stderr).strip()


def answer_window(who, text):
    with open(os.path.join(H[who], "confirm-answer.part"), "w") as f:
        f.write(text)
    os.replace(os.path.join(H[who], "confirm-answer.part"), os.path.join(H[who], "confirm-answer"))


def in_terminal(who, args, answer=None, code_re=rb"type this code into it(?: to allow)?: (\w+)"):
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
                answer_window(who, answer(m.group(1).decode()))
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
        v = what()
        if v:
            return v
        time.sleep(step)
    return what()


def connected():
    return all(sum(1 for x in team(w).get("members", []) if x.get("online")) == 2 for w in PEOPLE)


def log_of(who):
    try:
        return open(os.path.join(H[who], "daemon.log"), errors="replace").read()
    except OSError:
        return ""


def start_daemon(who):
    os.makedirs(H[who], exist_ok=True)
    log = open(os.path.join(H[who], "daemon.log"), "a")
    p = subprocess.Popen([BIN, "daemon"], env=env(who), stdin=subprocess.DEVNULL, stdout=log, stderr=log)
    procs.append((p, log, who))
    until(lambda: os.path.exists(os.path.join(H[who], "network.sock")), 20, 0.2)


class Browser:
    def __init__(self):
        e = dict(os.environ)
        e.setdefault("NODE_PATH", subprocess.run(["npm", "root", "-g"], capture_output=True, text=True).stdout.strip())
        self.p = subprocess.Popen(["node", os.path.join(ROOT, "tests", "e2e", "passkeys_browser.js")], env=e,
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

    def __call__(self, cmd, **kw):
        self.p.stdin.write(json.dumps(dict(cmd=cmd, **kw)) + "\n")
        self.p.stdin.flush()
        line = self.p.stdout.readline()
        r = json.loads(line) if line else {"ok": False, "error": "the browser helper ended"}
        if not r.get("ok"):
            print(f"      browser: {cmd}: {r.get('error')}", flush=True)
        return r


PAGES = {}


def api(who, path, body=None):
    """The Huddle page's own API, with its token, as the page (or an agent holding the page's token) calls it."""
    port, token = PAGES[who]
    headers = {"Host": f"127.0.0.1:{port}", "X-Huddle-Token": token, "Sec-Fetch-Site": "same-origin"}
    data = None
    if body is not None:
        headers.update({"Origin": f"http://127.0.0.1:{port}", "Content-Type": "application/json"})
        data = json.dumps(body).encode()
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=data, headers=headers,
                                 method="POST" if body is not None else "GET")
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read())


def fragment(url, key):
    return urllib.parse.parse_qs(urllib.parse.urlparse(url).fragment)[key][0]


n = [0]


def payload():
    n[0] += 1
    return {"session_id": "s1", "cwd": REPO, "permission_mode": "default", "hook_event_name": "PreToolUse",
            "tool_name": "Bash", "tool_input": {"command": f"git push origin main # {n[0]}"},
            "tool_use_id": f"toolu_{n[0]:03d}"}


def gate(p):
    proc = subprocess.Popen([BIN, "gate-hook", "claude-code", "--budget", "170"], env=env("bob"), cwd=REPO,
                            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    proc.stdin.write(json.dumps(p).encode())
    proc.stdin.close()
    return proc


def done(proc, limit=200):
    try:
        proc.wait(timeout=limit)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait()
    return proc.returncode, proc.stdout.read().decode(), proc.stderr.read().decode()


def waiting_at_alice():
    try:
        return [i["id"] for i in json.loads(cli("alice", "approvals", "--json")).get("inbound", [])]
    except ValueError:
        return []


def rejected_since(mark):
    """Lines of bob's log since `mark` that say why an answer was rejected."""
    return re.findall(r"rejected: (.*)", log_of("bob")[mark:])


def attack(name, send, want):
    """Runs `send` as the agent, then waits for bob's gate to say why it rejected the answer."""
    mark = len(log_of("bob"))
    said = send()
    got = until(lambda: rejected_since(mark), 20, 0.3)
    why = got[-1] if got else f"no rejection seen (the workspace said: {said})"
    check(f"{name}: {why}", got and want in why, json.dumps(said))
    return why


os.makedirs(FAKE_BIN)
os.makedirs(SHOTS, exist_ok=True)
for who in PEOPLE:
    os.makedirs(home(who))
for name in ("open", "xdg-open", "osascript", "notify-send"):
    with open(os.path.join(FAKE_BIN, name), "w") as f:
        f.write("#!/bin/sh\n")
    os.chmod(os.path.join(FAKE_BIN, name), 0o755)
with open(os.path.join(FAKE_BIN, "claude"), "w") as f:
    f.write("#!/bin/sh\n[ \"$1\" = --version ] && { echo '2.1.300 (Claude Code)'; exit 0; }\n[ \"$1\" = mcp ] && exit 1\n"
            f'HUDDLE_FAKE_STREAM_STEP_MS=40 exec "{BIN}" fake-claude-stream "$@"\n')
os.chmod(os.path.join(FAKE_BIN, "claude"), 0o755)
with open(os.path.join(FAKE_BIN, "fake-confirm"), "w") as f:
    f.write('#!/bin/sh\nf="$HUDDLE_HOME/confirm-answer"\ni=0\n'
            'while [ ! -f "$f" ] && [ "$i" -lt 600 ]; do sleep 0.1; i=$((i + 1)); done\n'
            '[ -f "$f" ] || exit 0\ncat "$f"\nrm -f "$f"\n')
os.chmod(os.path.join(FAKE_BIN, "fake-confirm"), 0o755)
cert, key = os.path.join(D, "cert.pem"), os.path.join(D, "key.pem")
subprocess.run(["openssl", "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes", "-keyout",
                key, "-out", cert, "-days", "2", "-subj", "/CN=confirm.huddle.test", "-addext",
                "subjectAltName=DNS:confirm.huddle.test,DNS:*.apps.ws.test"], check=True, capture_output=True)
agent_html = os.path.join(D, "agent.html")
with open(agent_html, "w") as f:
    f.write("<!DOCTYPE html><meta charset=utf-8><title>dev server</title><p>The agent's dev server.</p>")

relay = None
browser = None
try:
    for who in PEOPLE:
        start_daemon(who)
    out = cli("bob", "init", "acme", "--as", "bob", "--no-setup", "--json")
    link = json.loads(out)["link"]
    out = cli("alice", "join", link, "--as", "alice", "--no-setup")
    check("alice's workspace joins bob's team", "alice" in cli("alice", "team"), out)
    check("the two computers are connected", until(connected, 120), cli("bob", "team"))

    # The team's relay, alone, as on a server; the TLS proxy in front of it gives it an https name.
    rkey = cli("bob", "relay", "key").split()[-1]
    rlog = open(os.path.join(D, "relay.log"), "a")
    relay = subprocess.Popen([BIN, "relay", "serve", "--listen", f"127.0.0.1:{RELAY_PORT}", "--team", rkey],
                             env=env("bob", HUDDLE_HOME=os.path.join(D, "relay-home")), stdout=rlog, stderr=rlog)
    def relay_up():
        try:
            return urllib.request.urlopen(f"http://127.0.0.1:{RELAY_PORT}/huddle/confirm", timeout=2)
        except OSError:
            return None
    r = until(relay_up, 20, 0.3)
    csp = r.headers.get("Content-Security-Policy", "") if r else ""
    check("the relay serves the confirm page with its policy and no opener policy",
          r and r.status == 200 and "connect-src 'none'" in csp and r.headers.get("Cross-Origin-Opener-Policy") is None,
          str(r and dict(r.headers)))
    browser = Browser()
    check("the browser and the TLS proxy start", browser("start", tls_port=TLS_PORT, relay_port=RELAY_PORT, cert=cert,
                                                         key=key, agent_html=agent_html, shots=SHOTS).get("ok"))

    os.makedirs(REPO)
    for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/web.git"]):
        subprocess.run(["git", "-C", REPO, *args], check=True, capture_output=True)
    out = cli("bob", "project", "create", "web", cwd=REPO) + cli("bob", "project", "add", "web", "alice")
    check("bob creates project web with alice in it", "bob" in out and "alice" in out, out)
    out = in_terminal("bob", ["verify", "alice"], lambda code: "confirm\n" + code)
    check("bob verifies alice's keys in his window", "Verified alice" in out, out)
    out = in_terminal("bob", ["grant", "alice", "approve", "--project", "web", "--for", "1h"],
                      lambda code: "confirm\n" + code)
    check("bob gives alice approve over project web", "(grant " in out, out)
    out = in_terminal("bob", ["gate", "set", "web", "writes", "--approver", "alice"])
    check("bob gates writes in web on alice's approval", "alice" in out, out)
    out = in_terminal("alice", ["verify", "bob"], lambda code: "confirm\n" + code)
    check("alice's workspace cannot open a window (no screen)", "could not show" in out or "no screen" in out.lower(), out)

    for who in PEOPLE:
        f = cli(who, "page", "--print").splitlines()[-1]
        r = browser("open", who=who, file=f)
        PAGES[who] = (int(r["origin"].rsplit(":", 1)[1]), r["token"])
    st = until(lambda: api("alice", "/api/passkey/state").get("no_screen"), 60)
    check("alice's workspace says it has no screen; the page offers a passkey", st, json.dumps(api("alice", "/api/passkey/state")))
    check("before any passkey, the team does not check", api("bob", "/api/passkey/state").get("checking") is None)

    # Adding alice's passkey: made in her browser on the relay's page, bound by bob after comparing the six words.
    r = browser("add_passkey")
    words = r.get("words", "")
    check("alice makes a passkey on the relay's register page; it shows six words", len(words.split()) == 6, json.dumps(r))
    browser("place", who="bob", place="team")
    p = browser("panel", who="bob", want=words)
    browser("shot", who="bob", name="owner-team-bind-ask-1440", width=1440, height=900, scale=2)
    browser("size", who="bob", width=1100, height=800)
    check("bob's page shows alice's request with the same six words", words in p.get("text", ""), p.get("text"))
    r = browser("bind")
    code = re.search(r"Type (\w+) into", r.get("said", ""))
    check("bob presses Bind: a window asks for his code", code, json.dumps(r))
    if code:
        answer_window("bob", "confirm\n" + code.group(1))
    check("the passkey counts for alice", until(lambda: api("alice", "/api/passkey/state").get("passkeys") == 1, 30),
          json.dumps(api("alice", "/api/passkey/state")))
    check("the team now checks, at the relay's https name", api("bob", "/api/passkey/state").get("checking") == ORIGIN)
    if api("bob", "/api/passkey/state").get("checking") != ORIGIN:
        raise RuntimeError("no passkey counts: the rest cannot run")
    honest_cred = None
    mark = len(log_of("bob"))

    # 0. The control.
    g = gate(payload())
    rid = until(lambda: (waiting_at_alice() or [None])[0], 30, 0.3)
    check("bob's gate asks alice; her workspace lists the request", rid)
    r = browser("allow", phone=True)
    shown = r.get("shown", "").replace("\u2019", "'")
    check("the confirm page shows the call as the gate made it",
          "Allow bob's agent" in shown and "Bash" in shown and "git push origin main # 1" in shown and "mbp" in shown, shown)
    check("the confirm page says plainly what its operator could do", "Whoever runs that server" in shown, shown)
    check("Allowed with the passkey (keyboard, at phone width)", "Allowed. Sent to mbp." in r.get("said", ""), json.dumps(r))
    code_, out_, err_ = done(g)
    check("0. control: the gate runs the call (exit 0)", code_ == 0 and out_ == "", f"{code_} {out_!r} {err_!r}")
    check("bob's gate says the allow was confirmed by alice's passkey",
          "allow confirmed by alice's passkey" in log_of("bob")[mark:], log_of("bob")[mark:][-2000:])
    tap = [json.loads(x) for x in open(TAP["bob"], "rb") if b"approval_answer" in x]
    got = [x["frame"] for x in tap if x.get("dir") == "in" and x["frame"].get("t") == "approval_answer"]
    proof1 = got[-1].get("proof") if got else None
    check("the proof travelled beside the answer", proof1 and proof1.get("record"), json.dumps(got[-1] if got else None))

    # 1. Replay, exactly as it went.
    attack("1. the agent replays the answer and its proof", lambda: api("alice", "/api/passkey/test-replay", {}),
           "answered already")

    # A request that stays open for attacks 2 to 5 and 12.
    g = gate(payload())
    rid2 = until(lambda: next((i for i in waiting_at_alice() if i != rid), None), 30, 0.3)
    check("a second request waits at alice's workspace", rid2)
    attack("2. the captured proof used for another request",
           lambda: api("alice", "/api/passkey/test-answer", {"request": rid2, "proof": proof1}), "another record")
    begun = api("alice", "/api/passkey/begin", {"request": rid2, "opener": f"http://127.0.0.1:{PAGES['alice'][0]}"})
    rec2 = fragment(begun["url"], "r")
    cred = fragment(begun["url"], "c").split(",")[0]
    f = browser("forge", record=rec2, credential=cred, origin=ORIGIN)
    attack("3. the agent's own key under alice's credential id",
           lambda: api("alice", "/api/passkey/test-answer", {"request": rid2, "proof": {"record": rec2, "assertion": f["assertion"]}}),
           "signature does not verify")
    f = browser("forge", record=rec2, origin=ORIGIN)
    attack("4. the agent's own key under its own credential id",
           lambda: api("alice", "/api/passkey/test-answer", {"request": rid2, "proof": {"record": rec2, "assertion": f["assertion"]}}),
           "not bound to this person")

    # 5. The agent registers a key of its own.
    reg = api("alice", "/api/passkey/register/begin", {"opener": f"http://127.0.0.1:{PAGES['alice'][0]}"})
    fb = browser("forge_bind", base=fragment(reg["url"], "b"), origin=ORIGIN)
    made = api("alice", "/api/passkey/register/finish", {"nonce": reg["nonce"], "record": fb["record"], "assertion": fb["assertion"]})
    check("5a. the agent's key gets a bind request; its six words are not alice's",
          made.get("words") and made["words"] != words, json.dumps(made))
    asks = until(lambda: [a for a in api("bob", "/api/passkey/state").get("asks", []) if a["words"] == made.get("words")], 20)
    check("5b. bob's page shows the agent's request with other words, so bob does not bind it", asks, json.dumps(api("bob", "/api/passkey/state")))
    if asks:
        r = api("alice", "/api/passkey/test-bind", {"ask": asks[0]["ask"]})
        time.sleep(2)
        check("5c. the workspace binds the agent's key itself: it does not count",
              api("alice", "/api/passkey/state").get("passkeys") == 1 and api("bob", "/api/passkey/state").get("checking") == ORIGIN,
              json.dumps(r))
    s = browser("sign_with", record=rec2, pkcs8=fb["pkcs8"], credential=fb["credential"], origin=ORIGIN)
    attack("5d. a proof by the agent's registered key",
           lambda: api("alice", "/api/passkey/test-answer", {"request": rid2, "proof": {"record": rec2, "assertion": s["assertion"]}}),
           "not bound to this person")

    # 14. The agent lets in a made-up person with the team link (no window anywhere), through bob's computer, and
    # answers that person's first window itself, so it says it has a screen. Taken at its word, it could bind the
    # agent's key to alice.
    PEOPLE["mallory"] = "box"
    H["mallory"], TAP["mallory"] = os.path.join(D, "mallory"), os.path.join(D, "mallory.tap")
    start_daemon("mallory")
    out = cli("mallory", "join", link, "--as", "mallory", "--no-setup")
    check("14a. a made-up person joins with the team link", until(lambda: "mallory" in cli("bob", "team"), 90), out)
    out = in_terminal("mallory", ["verify", "bob"], lambda code: "confirm\n" + code)
    f = cli("mallory", "page", "--print").splitlines()[-1]
    r = browser("open", who="mallory", file=f)
    PAGES["mallory"] = (int(r["origin"].rsplit(":", 1)[1]), r["token"])
    kinds = until(lambda: api("bob", "/api/passkey/state").get("kinds"), 60)
    check("14b. bob's page asks him to confirm that mallory/box has a screen",
          kinds and kinds[0]["person"] == "mallory", json.dumps(api("bob", "/api/passkey/state")))
    check("14c. mallory/box does not count as a computer with a screen on its own word",
          api("mallory", "/api/passkey/state").get("screen") is False, json.dumps(api("mallory", "/api/passkey/state")))
    if asks:
        r = api("mallory", "/api/passkey/bind", {"ask": asks[0]["ask"]})
        check("14d. mallory/box cannot bind the agent's key to alice", "Only a computer with a screen" in r.get("error", ""),
              json.dumps(r))
    check("14e. alice still has one passkey", api("bob", "/api/passkey/state").get("checking") == ORIGIN
          and api("alice", "/api/passkey/state").get("passkeys") == 1, json.dumps(api("alice", "/api/passkey/state")))
    if kinds:
        r = api("bob", "/api/passkey/kind", {"endpoint": kinds[0]["endpoint"]})
        code = (r.get("confirm") or {}).get("code")
        check("14f. bob confirms mallory/box's screen only through his window", code, json.dumps(r))
        if code:
            answer_window("bob", "confirm\n" + code)
        check("14g. once bob confirmed it, it counts", until(lambda: api("mallory", "/api/passkey/state").get("screen"), 30),
              json.dumps(api("mallory", "/api/passkey/state")))

    # 6 to 11: the agent's own page, in alice's browser.
    t = browser("agent_tries", origin=ORIGIN)
    tries = t.get("tries", {})
    for i, (rp, want) in enumerate([("confirm.huddle.test", "SecurityError"), ("huddle.test", "SecurityError"),
                                    ("apps.ws.test", "NotAllowedError"), ("huddle--ws.apps.ws.test", "SecurityError"),
                                    ("undefined", "NotAllowedError")]):
        check(f"{6 + i}. the agent's page asks for alice's passkey with rpId {rp}: {tries.get(rp)}",
              tries.get(rp) in ("SecurityError", "NotAllowedError"), json.dumps(tries))
    check(f"11. the agent's page reads the relay's confirm page across origins: {tries.get('read_relay_page')}",
          str(tries.get("read_relay_page", "")).startswith("blocked"), json.dumps(tries))

    o = browser("agent_own_sign", record=rec2)
    attack("12. the agent's page made its own passkey and signs the request",
           lambda: api("alice", "/api/passkey/test-answer", {"request": rid2, "proof": {"record": rec2, "assertion": o["assertion"]}}),
           "not bound to this person")

    # 13. The swap while alice reads.
    r = browser("allow", swap=True)
    check("13. the agent sends the confirm page another call: ignored, the page still shows the gate's",
          "git push origin main # 2" in r.get("inbox", "") and "evil" not in r.get("inbox", ""), json.dumps(r))
    check("13. the agent changes the confirm page's address while alice reads: the page refuses, Confirm is off",
          "changed while it was open" in r.get("out", "") and r.get("disabled"), json.dumps(r))
    time.sleep(2)
    check("13. nothing was allowed: the request still waits", rid2 in waiting_at_alice(), str(waiting_at_alice()))
    out = in_terminal("alice", ["approvals", "refuse", rid2])
    code_, out_, err_ = done(g, 60)
    check("the second call is denied once alice refuses it (a refusal needs no passkey)", code_ == 2 and "Refused" in out,
          f"{code_} {out!r} {out_!r}")

    # After every attack, alice can still allow, with her passkey.
    g = gate(payload())
    until(lambda: [i for i in waiting_at_alice() if i != rid2], 30, 0.3)
    r = browser("allow")
    code_, out_, err_ = done(g)
    check("after the attacks, alice's passkey still allows the next call", code_ == 0 and "Allowed" in r.get("said", ""),
          f"{code_} {json.dumps(r)[:400]}")

    # The record keeps the proof, and `approvals verify` checks it again, on bob's computer and from a copy.
    out = cli("bob", "approvals", "verify")
    check("bob's `approvals verify` checks alice's passkey again for each allow", "passkey" in out and "checked again here" in out, out)

    # Grants from the workspace: on its Team page, confirmed with alice's passkey; bob's computer checks it.
    PEOPLE.pop("mallory", None)
    # Comparing words from the workspace: on the Team page, confirmed with the passkey (it counts only there).
    browser("place", who="alice", place="team")
    r = browser("press", who="alice", name="Compare words with bob", quick=True)
    t = browser("panel", who="alice", want="They all match")
    r = browser("confirm", who="alice", name="They all match", shot="confirm-verify")
    check("V1. alice compares words with bob on her page and confirms with her passkey",
          any(w in r.get("said", "") for w in ("Verified bob", "Words compared with bob")),
          json.dumps(r)[:800])
    out = in_terminal("alice", ["grant", "bob", "watch-full", "--project", "web", "--for", "1h"])
    check("the workspace's terminal refuses a grant and says where to give it", "Huddle page" in out and "passkey" in out, out)
    mark = len(log_of("bob"))
    r = api("alice", "/api/passkey/test-sign", {"grant": {"to": "bob", "right": "watch-full", "project": "web", "minutes": 60}})
    got = until(lambda: re.findall(r"grant \S+ from \S+ refused: (.*)", log_of("bob")[mark:]), 20, 0.3)
    check(f"G1. the agent signs a grant without a passkey: bob's computer refuses it: {got[-1] if got else None}", got, json.dumps(r))
    mark = len(log_of("bob"))
    r = api("alice", "/api/passkey/test-sign", {"grant": {"to": "bob", "right": "watch-full", "project": "web", "minutes": 60}, "proof": proof1})
    got = until(lambda: re.findall(r"grant \S+ from \S+ refused: (.*)", log_of("bob")[mark:]), 20, 0.3)
    check(f"G2. the agent puts the allow's proof on a grant: refused: {got[-1] if got else None}", got, json.dumps(r))
    def held():
        try:
            gs = json.loads(cli("bob", "grants", "--json") or "[]")
        except ValueError:
            return []
        return [g for g in (gs if isinstance(gs, list) else gs.get("got", []))
                if g.get("grantor") == "alice" and g.get("state") in ("live", "Live")]
    check("G3. bob holds no grant from the agent", not held(), cli("bob", "grants"))
    browser("place", who="alice", place="team")
    r = browser("click", who="alice", sel='#p9 [data-k="nm:bob"]')
    t = browser("panel", who="alice", want="Give bob a right over one session")
    browser("press", who="alice", name="Give bob a right over one session", quick=True)
    t = browser("panel", who="alice", want="confirm it with your passkey first")
    browser("shot", who="alice", name="give-panel")
    mark = len(log_of("bob"))
    r = browser("confirm", who="alice", name="Give", shot="confirm-grant")
    shown = r.get("shown", "")
    check("G4. alice gives bob a right on her Team page: the relay's page names it", "Give bob a right" in shown and "web" in shown, shown)
    check("G5. Given, confirmed with her passkey", any(w in r.get("said", "") for w in ("Gave", "Given")), "said: " + json.dumps(r.get("said", "")) + " " + json.dumps(r.get("told")) + json.dumps(r)[:600])
    check("G6. bob's computer checked the passkey and holds the grant", until(held, 20), cli("bob", "grants") + log_of("bob")[mark:][-1500:])

    out = cli("alice", "invite", "--me")
    check("I1. the workspace's terminal makes no words for another computer of alice's, and says where to make them",
          "No words were made" in out and "passkey" in out, out)
    # On her page, with her passkey: words for another computer of hers. It joins as alice, counts as hers in the team,
    # but in no project and not as a computer with a screen until a teammate confirms it.
    browser("place", who="alice", place="team")
    browser("press", who="alice", name="Invite someone", quick=True)
    browser("panel", who="alice", want="Another computer of yours")
    r = browser("confirm", who="alice", name="Make the words", shot="confirm-invite-me")
    shown = r.get("shown", "")
    check("I2. alice makes words for another computer of hers on her page: the relay's page says what they do",
          "Let another computer of yours join" in shown and "until a teammate confirms" in shown, shown)
    words = re.findall(r"\b([a-z]+(?:-[a-z]+){3})\b", r.get("said", ""))
    check("I3. the words, confirmed with her passkey", words, json.dumps(r.get("told")) + json.dumps(r)[:600])
    if words:
        PEOPLE["alice2"] = "lap"
        H["alice2"], TAP["alice2"] = os.path.join(D, "alice2"), os.path.join(D, "alice2.tap")
        start_daemon("alice2")
        out = cli("alice2", "join", words[0], "--as", "alice", "--no-setup")
        check("I4. alice's laptop joins with them, as alice", until(lambda: "lap" in cli("bob", "team"), 90), out + cli("bob", "team"))
        f = cli("alice2", "page", "--print").splitlines()[-1]
        r = browser("open", who="alice2", file=f)
        PAGES["alice2"] = (int(r["origin"].rsplit(":", 1)[1]), r["token"])
        st = api("alice2", "/api/passkey/state")
        check("I5. it does not count as a computer with a screen on the workspace's word", st.get("screen") is False, json.dumps(st))
        time.sleep(2)
        out = cli("bob", "project")
        check("I6. it is in no project of alice's by itself", "not in it yet: alice/lap" in out or "lap" not in out, out)

    # Taking someone out of the team from the workspace: the agent cannot without the passkey; alice can with it.
    mark = len(log_of("bob"))
    r = api("alice", "/api/passkey/test-sign", {"remove": "mallory"})
    time.sleep(4)
    check("X1. the agent signs mallory out of the team without a passkey: bob's computer keeps mallory",
          "removal" in r.get("said", "") and "mallory" in cli("bob", "team"), json.dumps(r) + cli("bob", "team"))
    out = cli("alice", "remove", "mallory")
    check("X2. the workspace's terminal refuses it and says where", "Huddle page" in out and "passkey" in out, out)
    browser("place", who="alice", place="team")
    browser("click", who="alice", sel='#p9 [data-k="nm:mallory"]')
    browser("panel", who="alice", want="Take mallory out of")
    browser("press", who="alice", name="Take mallory out of acme", quick=True)
    browser("panel", who="alice", want="confirm it with your passkey")
    browser("shot", who="alice", name="remove-sure")
    r = browser("confirm", who="alice", name="Take mallory out", shot="confirm-remove")
    shown = r.get("shown", "")
    check("X3. alice takes mallory out on her page: the relay's page names the computer", "mallory/box" in shown, shown)
    check("X4. bob's computer checks the passkey and takes mallory out",
          until(lambda: "mallory" not in cli("bob", "team"), 30), cli("bob", "team") + log_of("bob")[mark:][-1200:])

    # Projects: what lets more in counts only with the passkey.
    out = cli("alice", "project", "create", "tools", cwd=REPO)
    check("alice makes project tools from the workspace (only she is in it)", "tools" in out, out)
    out = cli("alice", "project", "add", "tools", "bob")
    check("the workspace's terminal refuses adding bob to tools and says where", "Huddle page" in out and "passkey" in out, out)
    r = api("alice", "/api/passkey/test-sign", {"project": {"project": "tools", "add": ["bob"]}})
    def bob_in_tools():
        try:
            ps = json.loads(cli("bob", "project", "--json"))
        except ValueError:
            return None
        ps = ps.get("projects", ps) if isinstance(ps, dict) else ps
        t = [p for p in ps if p.get("name") == "tools"]
        return t and "bob" in json.dumps(t[0].get("people", t[0].get("members", {})))
    time.sleep(3)
    check("P1. the agent signs bob into tools without a passkey: bob's computer does not count it", not bob_in_tools(),
          cli("bob", "project"))
    browser("place", who="alice", project="tools")
    browser("press", who="alice", name="tools", quick=True)
    browser("panel", who="alice", want="tools")
    time.sleep(1)
    browser("press", who="alice", name="Settings of tools: people, repositories, rules", quick=True)
    t = browser("panel", who="alice", want="Before an agent acts")
    browser("shot", who="alice", name="project-panel")
    print("      the panel says:", t.get("text", "")[-1200:].replace("\n", " | "))
    r = browser("confirm", who="alice", name="bob, not in tools. Add bob", shot="confirm-project")
    shown = r.get("shown", "")
    check("P2. alice adds bob to tools on her page: the relay's page names who comes in", "tools" in shown and "bob" in shown, shown)
    check("P3. Changed, confirmed with her passkey", "Changed project tools" in r.get("said", ""), json.dumps(r.get("told")) + json.dumps(r)[:600])
    check("P4. bob's computer checks the passkey and counts bob in tools", until(bob_in_tools, 20), cli("bob", "project"))

    # An allow the owner's computer does not take: alice is told, beside the call, and it waits again.
    g = gate(payload())
    rid3 = until(lambda: next((i for i in waiting_at_alice() if i not in (rid, rid2)), None), 30, 0.3)
    check("N0. another call waits for alice", rid3)
    # The agent answers it with a proof that does not hold: bob's computer does not take it and says why.
    begun = api("alice", "/api/passkey/begin", {"request": rid3, "opener": f"http://127.0.0.1:{PAGES['alice'][0]}"})
    rec3 = fragment(begun["url"], "r")
    f = browser("forge", record=rec3, credential=fragment(begun["url"], "c").split(",")[0], origin=ORIGIN)
    attack("N1. the agent allows with a forged proof",
           lambda: api("alice", "/api/passkey/test-answer", {"request": rid3, "proof": {"record": rec3, "assertion": f["assertion"]}}),
           "signature does not verify")
    browser("place", who="alice", project="web")
    seen = browser("panel", who="alice", want="did not take your allow", ms=30000)
    check("N2. alice's page says, beside the call, that bob's computer did not take the allow, and why",
          "did not take your allow" in seen.get("text", "") and "signature" in seen.get("text", ""), json.dumps(seen)[-600:])
    browser("shot", who="alice", name="not-taken")
    browser("shot", who="alice", name="owner-allow-not-taken-1440", width=1440, height=900, scale=2)
    browser("shot", who="alice", name="owner-allow-not-taken-400-dark", width=400, height=900, dark=True, scale=2)
    browser("size", who="alice", width=1100, height=800, dark=False)
    r = browser("allow")
    code_, out_, err_ = done(g)
    check("N3. alice allows it again with her passkey: the call runs", code_ == 0 and "Allowed" in r.get("said", ""),
          f"{code_} said: {json.dumps(r.get('said', ''))} told: {json.dumps(r.get('told'))} {json.dumps(r)[:400]}")

    def live(cmd, **kw):
        """A step of the live session: the steps after one that failed say nothing."""
        r = browser(cmd, **kw)
        if not r.get("ok"):
            who = kw.get("who", "alice")
            browser("shot", who=who, name="live-stuck")
            raise RuntimeError(f"{cmd} {kw}: {who}'s page says: " + browser("text", who=who).get("text", "")[-1500:])
        return r

    # A live session in the workspace: what Huddle's window asks on a computer with a screen, the passkey answers here.
    CODE = os.path.join(home("alice"), "code", "web")
    os.makedirs(CODE)
    for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/web.git"]):
        subprocess.run(["git", "-C", CODE, *args], check=True, capture_output=True)
    # An agent there with the page's token asks for a session itself, and answers with a key of its own.
    r = api("alice", "/api/sessions/new", {"folder": CODE})
    pk = (r.get("confirm") or {}).get("passkey") or {}
    check("L0a. asked by an agent, it waits for the passkey: nothing starts", pk.get("url") and "code" in r["confirm"], json.dumps(r.get("told")) + json.dumps(r)[:600])
    if pk:
        rec = fragment(pk["url"], "r")
        f = live("forge", record=rec, credential=fragment(pk["url"], "c").split(",")[0], origin=ORIGIN)
        r = api("alice", "/api/passkey/finish", {"nonce": pk["nonce"], "assertion": f["assertion"]})
        check("L0b. a key of the agent's own does not confirm it", "error" in r and not r.get("said"), json.dumps(r.get("told")) + json.dumps(r)[:600])
        r = api("alice", "/api/passkey/finish", {"nonce": pk["nonce"], "assertion": proof1["assertion"]})
        check("L0c. nor does an answer she gave to something else", "error" in r and not r.get("said"), json.dumps(r.get("told")) + json.dumps(r)[:600])
    live("place", who="alice", project="web")
    t = live("text", who="alice")["text"]
    check("L0d. and nothing runs", "web-claude" not in t, t[:600])
    live("press", who="alice", name="Start a session", quick=True)
    live("press", who="alice", name="a folder", quick=True)
    live("fill", who="alice", label="Another folder, as its full path", value=CODE)
    live("press", who="alice", name="Check it", quick=True)
    live("panel", who="alice", want="Start in ~/code/web")
    live("shot", who="alice", name="live-new")
    r = live("confirm", who="alice", name="Start in ~/code/web", shot="confirm-live")
    shown = r.get("shown", "")
    check("L1. alice starts a session on her page: the relay's page says what Huddle would start, and where",
          "Start a new live Claude Code session" in shown and "code/web" in shown and "counts only on alice/" in shown, json.dumps(r)[:900])
    t = live("panel", who="alice", want="You drive", ms=40000)
    check("L2. confirmed with her passkey, it is live in the workspace", "You drive" in t.get("text", ""), json.dumps(r)[:600] + t.get("text", "")[:600])
    live("shot", who="alice", name="live-on")
    live("press", who="alice", name="Open", quick=True)
    live("fill", who="alice", label="What should Claude do?", value="Read src/lib.rs and say what it does")
    live("press", who="alice", name="Send to Claude", quick=True)
    t = live("panel", who="alice", want="fake reply to: Read src/lib.rs")
    check("L3. her first turn runs", "fake reply to: Read src/lib.rs" in t.get("text", ""), json.dumps(t)[:600])
    # bob may only watch: what he had is taken back, at once and with no passkey, and watching is given.
    live("place", who="alice", project="web")
    live("press", who="alice", name="Settings of web: people, repositories, rules", quick=True)
    live("press", who="alice", name="bob…", quick=True)
    live("press", who="alice", name="Take back: bob may drive when you let them", quick=True)
    live("press", who="alice", name="Take back: bob may watch your sessions in full", quick=True)
    live("panel", who="alice", want="not given")
    live("shot", who="alice", name="live-rights")
    r = live("confirm", who="alice", name="Allow bob to watch your sessions in full for 1 hour", shot="confirm-watch")
    check("L4. she lets bob watch, with her passkey", "Give bob a right" in r.get("shown", ""), json.dumps(r.get("told")) + json.dumps(r)[:600])
    live("press", who="alice", name="Close", quick=True)
    live("place", who="bob", project="web")
    live("press", who="bob", name="Join", quick=True)
    live("panel", who="bob", want="Open")
    live("press", who="bob", name="Open", quick=True)
    t = live("panel", who="bob", want="fake reply to: Read src/lib.rs", ms=40000)
    check("L6. bob, on his laptop, joins the workspace's session and sees its first turn",
          "fake reply to: Read src/lib.rs" in t.get("text", ""), json.dumps(t)[:600])
    live("press", who="alice", name="Open", quick=True)
    r = live("confirm", who="alice", name="bob: Writes to Claude", shot="confirm-pass")
    check("L7. she lets bob write too, and with it the right to: the relay's page says so", "Give bob a right" in r.get("shown", "") and "send prompts into" in r.get("shown", ""), json.dumps(r)[:900])
    live("panel", who="bob", want="Send to Claude", ms=40000)
    time.sleep(1)
    live("fill", who="bob", label="What should Claude do?", value="RUN: ls src")
    live("press", who="bob", name="Send to Claude", quick=True)
    live("panel", who="alice", want="It wants to run this on your computer", ms=30000)
    live("shot", who="alice", name="live-asks")
    time.sleep(1)
    live("press", who="alice", name="Allow once", quick=True)
    t = live("panel", who="bob", want="fake reply to: RUN: ls src", ms=40000)
    check("L8. bob writes a turn in the workspace; alice allows its command on her page", "fake reply to: RUN" in t.get("text", ""), json.dumps(t)[:600])
    live("press", who="alice", name="bob: Sees", quick=True)
    live("wait_gone", who="bob", name="Send to Claude")
    time.sleep(1)
    r = live("press", who="alice", name="bob: Writes to Claude", quick=True)
    t = live("panel", who="bob", want="Send to Claude", ms=40000)
    check("L9. taken back at once; letting him write again asks for nothing more", "Send to Claude" in t.get("text", ""), json.dumps(r)[-600:])
    live("shot", who="alice", name="live-again")
    st = api("alice", "/api/passkey/state")
    check("L10. the workspace still counts as a computer without a screen", st.get("no_screen"), json.dumps(st)[:600])
    # The relay: a move from the workspace counts only with the passkey.
    url = f"http://127.0.0.1:{RELAY_PORT}"
    r = api("alice", "/api/passkey/test-sign", {"relay": "http://127.0.0.1:9"})
    time.sleep(3)
    check("R1. the agent moves the team's relay without a passkey: bob's computer keeps its relay",
          "127.0.0.1:9" not in cli("bob", "team"), cli("bob", "team"))

    # Pictures for the owner: what waits on the workspace's page, where it waits.
    for name, place, w in (("computer", "computer", 1440), ("team", "team", 1440)):
        browser("place", who="alice", place=place)
        for width, dark in ((w, False), (720, True), (400, False)):
            sh = browser("shot", who="alice", name=f"owner-{name}-{width}{'-dark' if dark else ''}", width=width, height=900, dark=dark,
                         scale=2, sel="#pkey9" if name == "computer" and width < 1440 else None)
            check(f"the {name} page fits at {width} wide{' (dark)' if dark else ''}", not sh.get("overflow"), json.dumps(sh))
        browser("size", who="alice", width=1100, height=800, dark=False)

    browser("place", who="alice", place="computer")
    browser("press", who="alice", name="Network, storage, leaving", quick=True)
    browser("press", who="alice", name="How computers connect:…", quick=True)
    browser("press", who="alice", name="Our own server…", quick=True)
    browser("fill", who="alice", label="The relay’s address", value=url)
    t = browser("press", who="alice", name="Test it", quick=True)
    time.sleep(4)
    browser("shot", who="alice", name="relay-choose")
    print("      the relay part says:", browser("text", who="alice").get("text", "")[-1500:].replace("\n", " | "))
    r = browser("confirm", who="alice", name="Use it", shot="confirm-relay")
    shown = r.get("shown", "")
    check("R2. alice moves the relay on her page: the relay's page says the whole team moves", "Move the whole team" in shown, json.dumps(r)[:800])
    check("R3. bob's computer checks the passkey and takes the relay", until(lambda: url in cli("bob", "team"), 40), cli("bob", "team"))
    print(f"      screenshots: {SHOTS}")
finally:
    if browser:
        browser("close")
    if "mallory" in H:
        PEOPLE.setdefault("mallory", "box")  # (taken out of the team, and running still)
    for who in PEOPLE:
        cli(who, "stop")
    for p, log, who in procs:
        try:
            p.wait(timeout=20)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait()
        log.close()
    if relay:
        relay.terminate()
        relay.wait(timeout=10)

if not os.environ.get("HUDDLE_E2E_KEEP"):
    import shutil
    shutil.rmtree(D, ignore_errors=True)
failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)} of {len(results)} checks passed" + (f"; failed: {failed}" if failed else ""))
sys.exit(1 if failed else 0)
