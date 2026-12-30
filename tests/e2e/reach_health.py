"""Each agent told in one place, in `huddle doctor` and on This computer: whether Huddle is set up in it, its program,
trust, the last event its hooks sent (and whether before Huddle last started), and whether a session of it has Huddle's
MCP server connected now, with one next step. alice on mbp and bob on xps, each with a HOME and HUDDLE_HOME of their
own, real daemons and a real browser. Claude Code is the stand-in of page_story.py; its session here is Huddle's MCP
server started as Claude Code starts it, and its hooks are `huddle hook claude-code ...`. Uses Part from page_story.py.

    build && clean python3 tests/e2e/reach_health.py

- Set up, nothing came yet: unknown (not a problem), with one next step to send a prompt; the page says so in a sentence.
- Active: the last event is named with its time, one session has Huddle's tools now, nothing to do.
- After Huddle started again: the last event came before that, said so; one prompt shows it still reaches Huddle.
- bob's computer, linked, says how it is reached and how fast, on This computer and on Team, and as soon as it is off
  no longer.
- No prompt, folder or home path reaches the doctor's report, the page's agents, or bob.
"""
import json, os, re, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from page_story import Part, team_cli, until, BIN
from tasks import pictures

P = Part("reach_health", {"alice": "mbp", "bob": "xps"})
SECRET = "rename the secret-prompt-words"


def js(who, code):
    return P.do(who, "eval", js=code)


def section(out, title):
    """The lines of one section of doctor's report."""
    m = re.search(r"^%s\n((?:  .*\n?)*)" % re.escape(title), out, re.M)
    return m.group(1) if m else ""


def hook(who, cwd, event, **more):
    payload = dict(session_id="sess-1", cwd=cwd, hook_event_name=event, **more)
    subprocess.run([BIN, "hook", "claude-code", event], env=P.env(who), input=json.dumps(payload), text=True,
                   capture_output=True, timeout=60, cwd=cwd)


def mcp(who):
    """Huddle's MCP server as Claude Code starts it for a session, kept open."""
    env = dict(P.env(who), CLAUDECODE="1", CLAUDE_CODE_SESSION_ID="sess-1")
    p = subprocess.Popen([BIN, "mcp"], env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                         stderr=subprocess.DEVNULL, text=True)
    p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
        "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "claude-code", "version": "2.1.200"}}}) + "\n")
    p.stdin.flush()
    p.stdout.readline()
    p.stdin.write(json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}) + "\n")
    p.stdin.flush()
    return p


def row(who):
    """What This computer says beside Claude Code."""
    js(who, "HUD.nav.place('computer')")
    return until(lambda: js(who, "document.querySelector('.agd')?.innerText.replace(/\\s+/g,' ')||''") or None, 15) or ""


def body():
    team_cli(P)
    P.cli("alice", "setup", "--no-service")
    work = os.path.join(P.home("alice"), "code", "web")
    os.makedirs(work, exist_ok=True)

    out = P.cli("alice", "doctor")
    cc = section(out, "Claude Code")
    P.check("set up with no events: one section for Claude Code, its entries, nothing seen yet as unknown",
            "ok       hooks: installed and current" in cc and "unknown  last event: none seen yet" in cc
            and "unknown  connected:" in cc and "PROBLEM" not in cc, out)
    P.check("and one next step: send a prompt", cc.count("  next     ") == 1 and "send one prompt" in cc, cc)
    P.check("the old lists are gone", "\nSessions seen\n" not in out, out)
    P.open_huddle("alice")
    t = until(lambda: (lambda t: "Nothing has come from it yet" in t and t)(row("alice")), 15) or row("alice")
    P.check("the page says it in a sentence, with what to do", "Nothing has come from it yet" in t and "send one prompt" in t, t)
    P.shot("alice", "1-no-events")

    way = r"(directly|through (the|this computer.s) relay), (\d+|under 5) ms"
    net = "[...document.querySelectorAll('.net9 .kl')].map(e=>e.textContent).join(' | ')"
    P.click("alice", "Network, storage", loose=True)
    t = until(lambda: (lambda t: re.search(way, t) and t)(js("alice", net)), 40) or js("alice", net)
    P.check("This computer: how bob's is reached and how fast it answers", re.search(way, t), t)
    P.check("... rounded", all(int(n) % 5 == 0 for n in re.findall(r"(\d+) ms", t)), t)
    pictures(P, "alice", "link-here", "document.querySelector('.net9 .kl')")
    P.click("alice", "Team")
    time.sleep(2)
    P.click("alice", "bob", loose=True)
    t = until(lambda: (lambda t: re.search("Online, " + way, t) and t)(P.text("alice")), 20) or P.text("alice")
    P.check("Team: the same of bob's computer", re.search("Online, " + way, t), t[-1500:])
    pictures(P, "alice", "link-team", "[...document.querySelectorAll('*')].reverse().find(e=>/^Online, /.test(e.innerText||''))")
    P.open_huddle("alice")

    srv = mcp("alice")
    try:
        hook("alice", work, "session-start")
        hook("alice", work, "user-prompt-submit", prompt=SECRET)
        out = until(lambda: (lambda o: "1 session with Huddle's MCP server" in o and o)(P.cli("alice", "doctor")), 20) \
            or P.cli("alice", "doctor")
        cc = section(out, "Claude Code")
        P.check("active: the last event with its time, a session connected now, nothing to do",
                re.search(r"ok       last event: prompt at \d\d:\d\d:\d\d", cc) and "ok       connected: 1 session" in cc
                and "next     nothing" in cc, cc)
        t = until(lambda: (lambda t: "Its last prompt came at" in t and t)(row("alice")), 15) or row("alice")
        P.check("the page names the last prompt's time and the session with Huddle's tools",
                "Its last prompt came at" in t and "Huddle\u2019s tools" in t, t)
        P.shot("alice", "2-active")
        report = os.path.join(P.home("alice"), "doctor.txt")
        P.cli("alice", "doctor", "--report", report)
        text = open(report).read()
        agents = js("alice", "HUD.api.computer().then(m=>JSON.stringify(m)).catch(e=>'')") or ""
        P.check("no prompt and no home path in the report", SECRET not in text and P.home("alice") not in text, text)
        P.check("no prompt on the page", SECRET not in P.text("alice") and SECRET not in agents)

        P.cli("alice", "stop")
        P.cli("alice", "who")
        out = until(lambda: (lambda o: "before Huddle last started" in o and o)(P.cli("alice", "doctor")), 20) \
            or P.cli("alice", "doctor")
        cc = section(out, "Claude Code")
        P.check("after Huddle started again: the last event came before, unknown, not a problem",
                "unknown  last event: prompt at" in cc and "before Huddle last started" in cc and "PROBLEM" not in cc, cc)
        P.check("and the one step is a prompt again", "next     send one prompt in Claude Code" in cc, cc)
        P.open_huddle("alice")
        t = until(lambda: (lambda t: "before Huddle started again" in t and t)(row("alice")), 20) or row("alice")
        P.check("the page says it came before Huddle started again", "before Huddle started again" in t, t)
        P.shot("alice", "3-restarted")
    finally:
        srv.stdin.close()
        srv.wait(10)
    P.click("alice", "Network, storage", loose=True)
    P.check("linked: the speed is said", until(lambda: " ms" in (js("alice", net) or ""), 40), js("alice", net))
    P.cli("bob", "stop", timeout=60)
    t = until(lambda: (lambda t: t is not None and "offline" in t and " ms" not in t and [t])(js("alice", net)), 60)
    P.check("bob's computer off: no speed is said", bool(t), js("alice", net))
    for f in os.listdir(P.hh("bob")):
        if f.endswith(".log"):
            log = open(os.path.join(P.hh("bob"), f), errors="replace").read()
            P.check(f"nothing of it in bob's {f}", SECRET not in log and work not in log)


try:
    body()
finally:
    P.finish()
sys.exit(0 if P.results and all(ok for _, ok in P.results) else 1)
