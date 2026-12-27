"""A session's name stays with its conversation across daemon restarts, here and on the person's other machine.

    cargo build && python3 tests/e2e/names.py

The machines are on one computer and find each other on the local network: no internet needed. It also checks terminals
with an older engine in the team, for which this build stands in with the feature turned off (HUDDLE_TEST_NO_FEATURE,
debug builds only).
"""
import json, os, re, socket, subprocess, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from leftovers import stop_at_exit

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-names-")
MACHINE = {"one": "laptop", "two": "desk", "three": "pad", "olga": "oldbox"}
FAKE_BIN = os.path.join(D, "bin")
UNEXPECTED = os.path.join(D, "unexpected.log")
PROJ = os.path.join(D, "proj")
PROJ2 = os.path.join(D, "batch")
results = []
stop_at_exit(D)


def check(name, ok, detail=""):
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}: {name}" + ("" if ok else f"\n      {detail}"))


def env(who, **extra):
    # Nothing of an agent's session this may run in reaches the programs it starts; and no proxy to try a relay through.
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE", "TINCAN", "CURSOR", "GEMINI", "COPILOT")
    proxies = ("HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish) and k.upper() not in proxies}
    e.update(HOME=os.path.join(D, "home"), PATH=FAKE_BIN + os.pathsep + os.environ["PATH"], CLAUDE_CONFIG_DIR=os.path.join(D, "claude"),
             HUDDLE_HOME=os.path.join(D, who), HUDDLE_MACHINE=MACHINE[who],
             HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1", HUDDLE_NO_TRAY="1",
             HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json",
             HUDDLE_OSASCRIPT_BIN=os.path.join(FAKE_BIN, "osascript"), HUDDLE_CODEX_BIN=os.path.join(FAKE_BIN, "codex"))
    if who == "olga":
        # Stands in for an engine from before terminals were told apart by machine.
        e["HUDDLE_TEST_NO_FEATURE"] = "terminals"
    e.update(extra)
    return e


def cli(who, *args, **extra):
    r = subprocess.run([BIN, *args], env=env(who, **extra), capture_output=True, text=True, timeout=90, cwd=PROJ)
    return (r.stdout + r.stderr).strip()


def hook(who, agent, event, sid, cwd=PROJ):
    """A hook of `agent`'s session `sid` working in `cwd`; what it prints."""
    r = subprocess.run([BIN, "hook", agent, event], env=env(who), capture_output=True, text=True,
                       input=json.dumps({"session_id": sid, "cwd": cwd}), timeout=30, cwd=cwd)
    return r.stdout.strip()


# Claude Code's conversations that are on: each is its MCP server, which registers it and hands it mail (its hooks only
# feed the activity log, and print nothing).
on = {}


def begin(who, sid):
    """Conversation `sid` starts, or is resumed; its address."""
    hook(who, "claude-code", "session-start", sid)
    on[who, sid] = Mcp(who, "claude-code", CLAUDE_CODE_SESSION_ID=sid)
    on[who, sid].tool("list_team", {})
    return name_of(who, sid)


def end(who, sid):
    on.pop((who, sid)).close()
    hook(who, "claude-code", "session-end", sid)


def mail(who, sid):
    """What conversation `sid` finds in its inbox."""
    return on[who, sid].tool("check_inbox", {})


def words_for_me(who):
    """The one-time words for another computer of `who`'s person."""
    out = cli(who, "invite", "--me")
    m = re.search(r"huddle join ([a-z]+(?:-[a-z]+){3})", out)
    return m.group(1) if m else out


def you_are(out):
    m = re.search(r"you are (\S+?)\.", out)
    return m.group(1) if m else out


def name_of(who, sid):
    """The address of Claude Code session `sid`, as `status` run in its shell says."""
    out = cli(who, "status", CLAUDECODE="1", CLAUDE_CODE_SESSION_ID=sid)
    m = re.search(r"You are (\S+?)\.$", out)
    return m.group(1) if m else out


class Mcp:
    """An agent's MCP server: Claude Code's, with its session id, or a client's that gives none."""

    def __init__(self, who, client, **extra):
        self.p = subprocess.Popen([BIN, "mcp"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                  env=env(who, **extra), cwd=PROJ, text=True, bufsize=1)
        self.id = 0
        self.req("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": client, "version": "1"}})
        self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}) + "\n")

    def req(self, method, params):
        self.id += 1
        self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": self.id, "method": method, "params": params}) + "\n")
        while True:
            msg = json.loads(self.p.stdout.readline())
            if msg.get("id") == self.id:
                return msg

    def tool(self, name, args):
        res = self.req("tools/call", {"name": name, "arguments": args}).get("result", {})
        return "\n".join(c.get("text", "") for c in res.get("content", []))

    def close(self):
        self.p.stdin.close()
        self.p.wait(5)


def until(fn, ok, secs=45):
    deadline = time.time() + secs
    while True:
        out = fn()
        if ok(out) or time.time() > deadline:
            return out
        time.sleep(1)


os.makedirs(FAKE_BIN)
os.makedirs(os.path.join(D, "home"))
os.makedirs(os.path.join(D, "claude", "sessions"))
os.makedirs(PROJ)
for name in ("open", "xdg-open", "osascript", "notify-send", "codex"):
    with open(os.path.join(FAKE_BIN, name), "w") as f:
        f.write(f'#!/bin/sh\nprintf "{name} %s\\n" "$*" >> {UNEXPECTED}\n')
    os.chmod(os.path.join(FAKE_BIN, name), 0o755)

# These scripts are about what happens once mail goes through: everyone here chose to deliver teammates' mail to their agents
# (the default holds it for its person: page_team.py, page_rights.py).
for home in [os.path.join(D, who) for who in MACHINE]:
    os.makedirs(home, exist_ok=True)
    with open(os.path.join(home, "config.toml"), "w") as f:
        f.write('[inbound]\ndefault = "accept"\n')

try:
    out = cli("one", "init", "names", "--as", "lars", "--no-setup")
    check("a team", "You are lars on laptop." in out, out)

    # --- one machine: restarts ---
    # Two Claude Code conversations, each with its hooks and its MCP server (which Claude Code gives the session id).
    a, b = begin("one", "conv-a"), begin("one", "conv-b")
    check("two Claude Code conversations in one folder", (a, b) == ("lars/proj-claude", "lars/proj-claude-2"), (a, b))
    # Both end (Claude Code restarts), and so does the daemon.
    end("one", "conv-a")
    end("one", "conv-b")
    out = cli("one", "send", "proj-claude", "bug report for conversation A")
    check("mail for the offline conversation waits for it, and the sender is told so",
          "it reaches that session when it's back" in out and "a new session that takes this name" not in out, out)
    cli("one", "stop")
    # After the restart a new conversation in the same folder registers first.
    c = begin("one", "conv-c")
    check("…a new conversation after the restart gets the next free name", c == "lars/proj-claude-3", c)
    got = mail("one", "conv-c")
    check("…and none of the other's mail", got.startswith("No messages."), got)
    out = cli("one", "status", "--name", "proj-claude", CLAUDECODE="1", CLAUDE_CODE_SESSION_ID="conv-c")
    wait = re.search(r"try again in about (\d+) minutes?\.", out)
    check("an explicit rename explains how soon to retry or recover the unseen name",
          "'proj-claude' has not reconnected since the daemon restart" in out
          and "Resume the original conversation" in out and "end it and retry" in out
          and wait is not None and 1 <= int(wait[1]) <= 360, out)
    out = begin("one", "conv-a")
    check("the first conversation comes back as itself", out == "lars/proj-claude", out)
    got = mail("one", "conv-a")
    check("…and its mail reaches it", "bug report for conversation A" in got, got)
    out = begin("one", "conv-b")
    check("so does the second, whose name was kept through the restart", out == "lars/proj-claude-2", out)
    out = cli("one", "who")
    check("who lists each under its own name", all(n in out for n in ("proj-claude ", "proj-claude-2", "proj-claude-3")), out)

    # Only an explicit rename may take a conversation's name and mail.
    out = cli("one", "status", "--name", "handoff", CLAUDECODE="1", CLAUDE_CODE_SESSION_ID="conv-a")
    check("the original conversation names itself handoff", "You are lars/handoff." in out, out)
    out = cli("one", "status", "--name", "handoff", CLAUDECODE="1", CLAUDE_CODE_SESSION_ID="conv-c")
    check("a live owner keeps its name", "taken by a live session" in out, out)
    end("one", "conv-a")
    cli("one", "send", "handoff", "--fyi", "mail for the handoff")
    out = cli("one", "status", "--name", "handoff", CLAUDECODE="1", CLAUDE_CODE_SESSION_ID="conv-c")
    check("an explicit rename takes the offline name", "You are lars/handoff." in out, out)
    got = mail("one", "conv-c")
    check("the new owner receives the queued mail", "mail for the handoff" in got, got)
    out = begin("one", "conv-a")
    got = mail("one", "conv-a")
    check("the former owner resumes under a free name without that mail",
          out == "lars/proj-claude" and got.startswith("No messages."), (out, got))
    cli("one", "send", "proj-claude", "--fyi", "for the resumed conversation")
    got = mail("one", "conv-a")
    check("the resumed conversation receives new mail at its own address", "for the resumed conversation" in got, got)
    end("one", "conv-a")
    out = cli("one", "status", "--name", "auth", CLAUDECODE="1", CLAUDE_CODE_SESSION_ID="conv-c")
    check("…another name is fine", "You are lars/auth." in out, out)
    out = cli("one", "listen", "--as", "proj-claude", "--wait", "0")
    check("listen --as the offline conversation's name gets the next free one", "You are lars/proj-claude-3." in out, out)

    # A run only its hooks saw, which they handed no mail: its name isn't kept from the next one.
    os.makedirs(PROJ2)
    first = you_are(hook("one", "gemini", "session-start", "run-1", cwd=PROJ2))
    hook("one", "gemini", "session-end", "run-1", cwd=PROJ2)
    second = you_are(hook("one", "gemini", "session-start", "run-2", cwd=PROJ2))
    hook("one", "gemini", "session-end", "run-2", cwd=PROJ2)
    check("a one-shot run's name goes to the next run, not a suffix", first == second == "lars/batch-gemini", (first, second))

    # Gemini is reached through its hooks only: once they hand it mail, its name is kept like any other.
    def gemini(event, sid):
        return hook("one", "gemini", event, sid)
    gemini("session-start", "g1")
    g1 = until(lambda: cli("one", "who"), lambda o: "proj-gemini" in o)
    cli("one", "send", "proj-gemini", "for gemini g1")
    got = gemini("stop", "g1")
    check("a Gemini session gets mail through its hooks", "for gemini g1" in got, got)
    gemini("session-end", "g1")
    cli("one", "send", "proj-gemini", "more for g1")
    gemini("session-start", "g2")
    out = cli("one", "who")
    check("…and once it's gone, a new Gemini session there gets the next name", "proj-gemini-2" in out, out)
    got = gemini("stop", "g1")
    check("…while g1, back, is proj-gemini with what came meanwhile", "more for g1" in got, got)
    gemini("session-end", "g1")
    cli("one", "send", "proj-gemini", "--fyi", "handoff from hook-only g1")
    gemini("session-start", "g2")
    out = cli("one", "status", "--name", "proj-gemini", HUDDLE_AGENT="gemini", GEMINI_SESSION_ID="g2")
    check("a replacement takes the offline hook-only session's name", "You are lars/proj-gemini." in out, out)
    back = gemini("session-start", "g1")
    out = cli("one", "status", HUDDLE_AGENT="gemini", GEMINI_SESSION_ID="g1")
    check("the old owner resumes under a free name without seeing the waiting mail",
          "You are lars/proj-gemini-2." in out and "handoff from hook-only g1" not in back, (out, back))
    got = gemini("stop", "g2")
    check("its hook receives the mail queued for the old owner", "handoff from hook-only g1" in got, got)

    # An agent that gives no session id: as before, the next session in its place takes the name and its mail.
    zed = Mcp("one", "zed")
    out = zed.tool("list_team", {})
    check("an MCP client without session ids registers", "proj-zed" in out, out)
    zed.close()
    time.sleep(1)
    out = cli("one", "send", "proj-zed", "for whoever runs zed here")
    check("…its mail's note says a new session there gets it", "a new session that takes this name gets the mail" in out, out)
    zed = Mcp("one", "zed")
    out = zed.tool("check_inbox", {})
    check("…and one does", "for whoever runs zed here" in out, out)
    zed.close()

    # A push session gets reclaimed mail through its MCP server without calling an inbox or running a hook.
    old = Mcp("one", "claude-code", CLAUDE_CODE_SESSION_ID="push-old")
    try:
        old.tool("list_team", {})
        out = cli("one", "status", "--name", "push-handoff", CLAUDECODE="1", CLAUDE_CODE_SESSION_ID="push-old")
        check("the former push owner names itself", "You are lars/push-handoff." in out, out)
    finally:
        old.close()
    until(lambda: cli("one", "who"), lambda o: "push-handoff" not in o)
    out = cli("one", "send", "push-handoff", "waiting for the push replacement")
    check("the message waits for the offline push owner", "it reaches that session when it's back" in out, out)
    with socket.socket(socket.AF_UNIX) as inbox:
        path = os.path.join(D, "push.sock")
        inbox.bind(path)
        inbox.listen(1)
        inbox.settimeout(5)
        replacement = Mcp("one", "claude-code", CLAUDE_CODE_SESSION_ID="push-new",
                          CLAUDE_CODE_MESSAGING_SOCKET=path)
        try:
            replacement.tool("list_team", {})
            out = cli("one", "status", "--name", "push-handoff", CLAUDECODE="1", CLAUDE_CODE_SESSION_ID="push-new")
            check("the push session reclaims the name", "You are lars/push-handoff." in out, out)
            try:
                connection, _ = inbox.accept()
                with connection:
                    connection.settimeout(5)
                    with connection.makefile() as frames:
                        pushed = frames.read()
            except socket.timeout:
                pushed = ""
            check("the MCP server pushes reclaimed mail into the session without an inbox check",
                  "waiting for the push replacement" in pushed, pushed)
            replacement.tool("send_message", {"to": "lars/terminal", "message": "answer from the push replacement"})
            out = cli("one", "listen", "--as", "terminal", "--wait", "5")
            check("the sender receives the replacement's reply from its reclaimed address",
                  "answer from the push replacement" in out and "lars/push-handoff" in out, out)
        finally:
            replacement.close()

    # --- two machines of the same person ---
    out = cli("two", "join", words_for_me("one"), "--as", "lars", "--no-setup")
    check("lars's second computer joins", "Joined team names as lars on desk." in out, out)
    out = until(lambda: cli("two", "who"), lambda o: "proj-claude-2" in o)
    check("the second computer sees the first's sessions", "proj-claude-2" in out, out)
    # Its presence once proj-claude-2 is offline too: both names are kept on the first computer.
    end("one", "conv-b")
    out = until(lambda: cli("two", "who"), lambda o: "proj-claude-2" not in o)
    check("…and when one goes offline", "auth" in out and "proj-claude-2" not in out, out)
    d = begin("two", "conv-d")
    check("a new conversation there gets none of the names kept on the first", d.startswith("lars/proj-claude") and d not in ("lars/proj-claude", "lars/proj-claude-2"), d)
    out = cli("two", "status", "--name", "proj-claude", CLAUDECODE="1", CLAUDE_CODE_SESSION_ID="conv-d")
    check("an explicit rename cannot take a name kept on another machine", "another of your machines" in out, out)
    # Each computer has its own terminal, whatever the other's is doing.
    out = cli("one", "listen", "--as", "terminal", "--wait", "0")
    check("the first computer's terminal", "You are lars/terminal." in out, out)
    until(lambda: cli("two", "who"), lambda o: re.search(r"terminal\s+cli", o) is not None)
    out = cli("two", "listen", "--as", "terminal", "--wait", "0")
    check("…and the second's, with the first's live: no suffix", "You are lars/terminal." in out, out)
    out = cli("two", "send", "lars/proj-claude", "from the desk")
    check("mail from there to the kept name goes to the first computer, for its conversation",
          "it reaches that session when it's back" in out, out)
    out = begin("one", "conv-a")
    back = until(lambda: mail("one", "conv-a"), lambda o: "from the desk" in o, secs=20)
    check("…which gets it when it's back, as itself", "from the desk" in back and out == "lars/proj-claude", (out, back))
    check("…from the desk's terminal, by name", 'send_message to "lars/terminal@desk"' in back, back)
    out = cli("one", "send", "lars/terminal@desk", "--from", "proj-claude", "got it, desk")
    # (a person's mailbox goes by the person in the receipt: "→ lars: queued: no answer from desk yet")
    check("a reply to it goes to that computer", "→ lars:" in out and "refused" not in out, out)
    out = until(lambda: cli("two", "listen", "--as", "terminal", "--wait", "5"), lambda o: "got it, desk" in o, secs=30)
    check("…and its terminal reads it", "got it, desk" in out, out)
    out = cli("one", "listen", "--as", "terminal", "--wait", "0")
    check("…not this one's", "got it, desk" not in out, out)

    # An older engine can't tell two terminals of one person apart in a reply: while one is in the team, a second
    # terminal on at once is `terminal-2`, as before.
    link = re.search(r"huddle join (hd1-\S+)", cli("one", "link")).group(1)
    out = cli("olga", "join", link, "--as", "olga", "--no-setup")
    check("an older engine joins", "Joined team names as olga on oldbox." in out, out)
    until(lambda: cli("two", "team"), lambda o: re.search(r"olga\s+oldbox\s+(direct|relay)", o) is not None)
    out = until(lambda: cli("two", "listen", "--as", "terminal", "--wait", "0"), lambda o: "terminal-2" in o)
    check("…so the second computer's terminal, used again, is terminal-2", "You are lars/terminal-2." in out, out)
    # With the older machine off, a new computer of lars's joins: never having heard from it, it still counts it.
    cli("olga", "stop")
    until(lambda: cli("one", "team"), lambda o: not re.search(r"olga\s+oldbox\s+(direct|relay)", o))
    out = cli("three", "join", words_for_me("one"), "--as", "lars", "--no-setup")
    check("a third computer joins while the older one is off", "Joined team names as lars on pad." in out, out)
    # Both of lars's others must have been heard from first: until then either name still looks free (and the terminal
    # goes to the next one the next time it's used). (`who` here lists this computer's own `terminal` too: what counts
    # is the laptop's, under its own heading.)
    out = until(lambda: cli("three", "who"), lambda o: "terminal-2" in o and re.search(
        r"^● lars · laptop · (?!not seen)[^\n]*\n(  [^\n]*\n)*?  terminal ", o, re.M) is not None)
    check("the third computer hears from both of lars's others", "terminal-2" in out and "lars · laptop · not seen" not in out, out)
    out = cli("three", "listen", "--as", "terminal", "--wait", "0")
    check("…and its terminal takes the next free name", "You are lars/terminal-3." in out, out)
finally:
    for server in on.values():
        server.p.kill()
    for w in MACHINE:
        subprocess.run([BIN, "stop"], env=env(w), capture_output=True, timeout=30)
log = open(UNEXPECTED).read() if os.path.exists(UNEXPECTED) else ""
check("nothing opened a browser or reached the real notifications", log == "", log)
print(f"\n{sum(results)}/{len(results)} checks passed  (state in {D})")
raise SystemExit(0 if all(results) else 1)
