"""`huddle doctor` on two 'machines' (two HUDDLE_HOMEs) on one box in one team.

    cargo build && python3 tests/e2e/doctor.py

Checks what doctor says on a healthy machine (daemon, team, hooks, the session a hook came from, the window helper, a
peer dialed now, the report file), and that it says the right thing when the daemon is stopped (and does not start it),
when Huddle's hooks are missing from Claude Code's settings, and when a relay can't be reached (refused, and refused by
a proxy). Claude Code is a stand-in script on PATH; no agent's real settings are read or written (each machine has its
own temporary HOME and CLAUDE_CONFIG_DIR). Finds the other machine on the local network, so it needs no internet.

On a network that requires a TLS-inspecting proxy, set HUDDLE_E2E_PROXY_RELAY to an HTTPS relay URL and
HUDDLE_RELAY_CA_FILE to the proxy CA bundle (PEM) to exercise an actual authenticated relay connection.
"""
import json, os, shutil, socket, subprocess, sys, tempfile, threading, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-doctor-")
PEOPLE = {"alex": "laptop", "bob": "xps"}
H = {who: os.path.join(D, who, "huddle") for who in PEOPLE}
H["alex"] = os.path.join(D, "alex", "Alex's state")
HOME = {who: os.path.join(D, who, "home") for who in PEOPLE}
FAKE_BIN = os.path.join(D, "bin")
WINDOW_OPENED = os.path.join(D, "window-opened")
results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}: {name}" + ("" if ok else f"\n      {detail}"), flush=True)


def env(who, **extra):
    agentish = ("CLAUDE", "CODEX", "GEMINI", "HUDDLE_", "TERM_PROGRAM", "AI_AGENT")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish)}
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=PEOPLE[who], HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HOME=HOME[who], CLAUDE_CONFIG_DIR=os.path.join(HOME[who], ".claude"),
             PATH=FAKE_BIN + os.pathsep + "/usr/local/bin:/usr/bin:/bin", DO_NOT_TRACK="1",
             # The daemon's window is this stand-in, which only notes that it ran: doctor must never run it.
             HUDDLE_CONFIRM_BIN=os.path.join(FAKE_BIN, "fake-confirm"))
    if not os.environ.get("HUDDLE_E2E_RELAYS"):
        e["HUDDLE_RELAYS_URL"] = "http://127.0.0.1:9/none.json"
    e.update(extra)
    return e


def run(who, *args, timeout=120, **extra):
    r = subprocess.run([BIN, *args], env=env(who, **extra), capture_output=True, text=True, timeout=timeout,
                       stdin=subprocess.DEVNULL)
    return r.returncode, (r.stdout + r.stderr).strip()


def cli(who, *args, **extra):
    return run(who, *args, **extra)[1]


def until(what, limit=60):
    end = time.time() + limit
    while time.time() < end:
        if what():
            return True
        time.sleep(1)
    return what()


def line(text, label, what):
    """The report line `label what: ...`, if there is one."""
    for l in text.splitlines():
        parts = l.split(None, 1)
        if len(parts) == 2 and parts[0] == label and parts[1].startswith(what):
            return l
    return None


def hook(who, event, payload, **extra):
    subprocess.run([BIN, "hook", "claude-code", event], env=env(who, **extra), input=json.dumps(payload),
                   capture_output=True, text=True, timeout=60)


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def refusing_proxy():
    """An HTTP proxy that answers every CONNECT with 403, as a proxy that allows only some hosts does."""
    srv = socket.socket()
    srv.bind(("127.0.0.1", 0))
    srv.listen(8)

    def serve():
        while True:
            try:
                c, _ = srv.accept()
            except OSError:
                return
            try:
                c.recv(4096)
                c.sendall(b"HTTP/1.1 403 Forbidden\r\ncontent-length: 0\r\n\r\n")
            finally:
                c.close()
    threading.Thread(target=serve, daemon=True).start()
    return srv


os.makedirs(FAKE_BIN)
for who in PEOPLE:
    os.makedirs(os.path.join(HOME[who], ".claude"))
# A stand-in for Claude Code: `--version`, and `mcp get/add/remove` on its own `.claude.json`, as the real one keeps them.
with open(os.path.join(FAKE_BIN, "claude"), "w") as f:
    f.write("""#!/usr/bin/env python3
import json, os, sys
a = sys.argv[1:]
path = os.path.join(os.environ.get("CLAUDE_CONFIG_DIR") or os.path.join(os.environ["HOME"], ".claude"), ".claude.json")
try:
    d = json.load(open(path))
except Exception:
    d = {}
servers = d.setdefault("mcpServers", {})
if a[:1] == ["--version"]:
    print("2.1.353 (Claude Code)")
elif a[:2] == ["mcp", "get"]:
    s = servers.get(a[2])
    if not s:
        sys.exit(1)
    print(a[2] + ":\\n  Command: " + s["command"] + "\\n  Args: " + " ".join(s["args"]))
elif a[:2] == ["mcp", "add"]:
    i = a.index("--")
    servers[a[i - 1]] = {"type": "stdio", "command": a[i + 1], "args": a[i + 2:], "env": {}}
    json.dump(d, open(path, "w"))
elif a[:2] == ["mcp", "remove"]:
    servers.pop(a[2], None)
    json.dump(d, open(path, "w"))
""")
os.chmod(os.path.join(FAKE_BIN, "claude"), 0o755)
with open(os.path.join(FAKE_BIN, "fake-confirm"), "w") as f:
    f.write(f"#!/bin/sh\ntouch {WINDOW_OPENED}\n")
os.chmod(os.path.join(FAKE_BIN, "fake-confirm"), 0o755)

def check_proxy_ca(relay):
    ca = os.environ["HUDDLE_RELAY_CA_FILE"]
    bad = os.path.join(D, "invalid.pem")
    with open(bad, "w") as f:
        f.write("-----BEGIN CERTIFICATE-----\nYWJj\n-----END CERTIFICATE-----\n")

    def probe(**extra):
        report = cli("alex", "doctor", "--relay", relay, **extra)
        return next((l.strip() for l in report.splitlines() if "relay " + relay in l), "")

    trusted = probe(HUDDLE_RELAY_CA_FILE=ca)
    check("configured CA authenticates the relay through the proxy",
          "answers as a relay" in trusted and "through the proxy" in trusted, trusted)
    untrusted = probe()
    check("without that CA the same certificate is rejected",
          "PROBLEM" in untrusted and "certificate" in untrusted.lower(), untrusted)
    invalid = probe(HUDDLE_RELAY_CA_FILE=bad)
    check("an invalid CA is diagnosed separately from a timeout",
          "PROBLEM" in invalid and "HUDDLE_RELAY_CA_FILE" in invalid and "within 10 s" not in invalid, invalid)


proxy = refusing_proxy()
try:
    if os.environ.get("HUDDLE_E2E_PROXY_RELAY"):
        check_proxy_ca(os.environ["HUDDLE_E2E_PROXY_RELAY"])
    out = cli("alex", "init", "acme", "--as", "alex", "--no-setup", "--json")
    link = json.loads(out)["link"]
    out = cli("bob", "join", link, "--as", "bob", "--no-setup")
    check("bob joins the team", "oined" in out or "bob" in cli("bob", "team"), out)
    out = cli("alex", "setup", "--no-service")
    check("setup wires the Claude Code stand-in", "Claude Code" in out, out)

    def connected():
        try:
            return all(sum(1 for m in json.loads(cli(w, "team", "--json")).get("members", []) if m.get("online")) == 2
                       for w in PEOPLE)
        except ValueError:
            return False
    check("the two machines are connected", until(connected, 90), cli("alex", "team"))

    # A hook of a Claude Code session in a terminal, as Claude Code 2.1.353 runs it: `CLAUDE_CODE_ENTRYPOINT=cli`.
    work = os.path.join(D, "work")
    os.makedirs(work)
    hook("alex", "session-start", {"session_id": "s1", "cwd": work, "hook_event_name": "SessionStart",
                                   "source": "startup"}, CLAUDE_CODE_ENTRYPOINT="cli", TERM_PROGRAM="tmux")
    hook("alex", "user-prompt-submit", {"session_id": "s1", "cwd": work, "hook_event_name": "UserPromptSubmit",
                                        "prompt": "a secret prompt text"}, CLAUDE_CODE_ENTRYPOINT="cli",
         TERM_PROGRAM="tmux")

    # ---- A healthy machine.
    report = os.path.join(D, "report.txt")
    code, out = run("alex", "doctor", "--peer", "bob", "--report", report)
    print(out)
    check("the daemon runs, answers, and has this command's version",
          line(out, "ok", "daemon: running") is not None and line(out, "ok", "daemon version:") is not None, out)
    check("bob's machine is connected now", line(out, "ok", "bob/xps: connected now") is not None, out)
    check("and answers when dialed (--peer)", line(out, "ok", "peer bob/xps: answered") is not None, out)
    check("Claude Code's hooks and MCP entry are installed and current",
          line(out, "ok", "Claude Code: hooks: installed and current") is not None
          and line(out, "ok", "Claude Code: MCP entry:") is not None, out)
    check("Claude Code's version is read from its program", "(2.1.353 (Claude Code))" in out, out)
    check("the last hook event is named, and the session's host program from its hooks",
          line(out, "ok", "Claude Code: last hook: prompt event") is not None
          and line(out, "ok", "Claude Code: hosted by: a terminal") is not None and "tmux" in out, out)
    check("local-network discovery is on", line(out, "ok", "local-network discovery: on") is not None, out)
    check("the window helper is named, and no window opened",
          line(out, "ok", "helper: a test's stand-in") is not None and not os.path.exists(WINDOW_OPENED), out)
    check("a team without a relay says so, and that nothing is looked up on public servers",
          line(out, "-", "relay: none yet") is not None and line(out, "-", "address lookup: none on public servers")
          is not None and "relay https://" not in out, out)
    text = open(report).read() if os.path.exists(report) else ""
    check("--report writes the same report to the file", text and text.strip() in out, text[:300])
    check("the report holds no home folder path, no prompt text and no full machine key",
          HOME["alex"] not in text and "secret prompt" not in text
          and not any(m.get("endpoint", "-") in text for m in json.loads(cli("alex", "team", "--json"))["members"]),
          text)
    check("nothing to fix shows as no problem in the agents and sessions sections",
          line(out, "PROBLEM", "Claude Code") is None, out)

    # ---- Hooks missing.
    settings = os.path.join(HOME["alex"], ".claude", "settings.json")
    s = json.load(open(settings))
    s.pop("hooks", None)
    json.dump(s, open(settings, "w"))
    code, out = run("alex", "doctor")
    check("with Huddle's hooks taken out of Claude Code's settings, doctor says so and what to do",
          line(out, "PROBLEM", "Claude Code: hooks: not in ~/.claude/settings.json") is not None
          and "run `huddle setup`" in out, out)
    check("and exits 1", code == 1, str(code))
    check("and changes nothing there", json.load(open(settings)) == s, open(settings).read())
    cli("alex", "setup", "--no-service")
    out = cli("alex", "doctor")
    check("setup puts them back, and doctor says so",
          line(out, "ok", "Claude Code: hooks: installed and current") is not None, out)

    # ---- A relay that can't be reached: refused, and refused by a proxy.
    port = free_port()
    code, out = run("alex", "doctor", "--relay", f"http://127.0.0.1:{port}")
    l = line(out, "PROBLEM", f"relay http://127.0.0.1:{port}")
    check("a relay nothing listens at is a problem, and says it was refused", l is not None and "refused" in l, out)
    px = f"http://127.0.0.1:{proxy.getsockname()[1]}"
    code, out = run("alex", "doctor", "--relay", "https://relay.invalid", https_proxy=px, HTTPS_PROXY=px)
    l = line(out, "PROBLEM", "relay https://relay.invalid")
    check("a proxy that refuses the relay is named with its answer",
          l is not None and "the proxy refused: HTTP/1.1 403 Forbidden" in l and "from https_proxy" in l, out)
    check("and the line after says to have the proxy allow it", "ask whoever runs it to allow relay.invalid:443" in out,
          out)

    # Codex launches the installed commands in a fresh shell, outside the setup environment.
    profile = os.path.join(D, "codex")
    os.mkdir(profile)
    hooks = os.path.join(profile, "hooks.json")
    other = {"hooks": [{"type": "command", "command": "echo unrelated"}]}
    with open(hooks, "w") as f:
        json.dump({"hooks": {"Stop": [other]}}, f)
    cli("alex", "setup", "--no-service", CODEX_HOME=profile)
    settings_paths = [hooks, os.path.join(profile, "config.toml")]
    installed = [open(path).read() for path in settings_paths]
    cli("alex", "setup", "--no-service", CODEX_HOME=profile)
    check("repeating Codex setup leaves both files unchanged", installed == [open(p).read() for p in settings_paths])
    groups = json.loads(installed[0])["hooks"]
    fresh = env("alex", CODEX_HOME=profile)
    del fresh["HUDDLE_HOME"]
    for event in ("SessionStart", "UserPromptSubmit", "PostToolUse", "Stop", "SessionEnd"):
        cmd, = [h["command"] for g in groups[event] for h in g["hooks"] if g != other]
        payload = dict(session_id="codex-fresh", cwd=work, hook_event_name=event, prompt="hello",
                       tool_name="shell", tool_input={"command": "true"})
        subprocess.run(["/bin/sh", "-c", cmd], input=json.dumps(payload), env=fresh, cwd=work,
                       capture_output=True, text=True, timeout=20, check=True)
    out = cli("alex", "doctor", CODEX_HOME=profile)
    check("doctor recognizes the installed Codex configuration",
          line(out, "ok", "Codex: hooks and MCP entry: installed and current") is not None, out)
    check("Codex hooks reach the configured daemon from a fresh shell",
          line(out, "ok", "Codex: last hook:") is not None, out)
    default_home = os.path.join(HOME["alex"], ".huddle")
    if os.path.exists(default_home):
        cli("alex", "stop", HUDDLE_HOME=default_home)
    check("no hook used the default home", not os.path.exists(default_home))
    cli("alex", "setup", "--remove", "--no-service", CODEX_HOME=profile)
    check("removing Codex hooks preserves unrelated commands", json.load(open(hooks))["hooks"] == {"Stop": [other]})

    # ---- The daemon stopped.
    cli("alex", "stop")
    time.sleep(1)
    code, out = run("alex", "doctor")
    check("with the daemon stopped, doctor says it is not running and what to do",
          line(out, "PROBLEM", "daemon: not running") is not None and "run `huddle who`" in out, out)
    check("the team and the hooks seen are unknown, not guessed",
          line(out, "unknown", "team:") is not None and line(out, "unknown", "hook events:") is not None, out)
    time.sleep(3)
    out = cli("alex", "doctor")
    check("and doctor did not start it: asked again, it is still not running",
          line(out, "PROBLEM", "daemon: not running") is not None, out)
    check("no window was ever opened", not os.path.exists(WINDOW_OPENED))
finally:
    proxy.close()
    for who in PEOPLE:
        subprocess.run([BIN, "stop"], env=env(who), capture_output=True, timeout=30)
        log = os.path.join(H[who], "daemon.log")
        if not all(results) and os.path.exists(log):
            print(f"--- {who} daemon.log (tail)\n" + "".join(open(log).readlines()[-15:]))

passed = bool(results) and all(results)
print(f"\n{sum(results)}/{len(results)} passed")
# D holds each machine's key, home and the report: removed when every check passes (unless HUDDLE_E2E_KEEP=1), kept
# on a failure for a look.
if not passed:
    print(f"Kept for a look: {D}", flush=True)
elif os.environ.get("HUDDLE_E2E_KEEP") != "1":
    shutil.rmtree(D, ignore_errors=True)
sys.exit(0 if passed else 1)
