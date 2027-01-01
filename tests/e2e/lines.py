"""The small places and messages, as two people (under a minute): status lines, one-word answers, a message to a
teammate's agent shown to its person first, and the sender's way back.

    python3 tests/e2e/lines.py

alice's agent session is Huddle's MCP server beside a session id, as Claude Code runs it. bob writes to alice: her
status line says it (twice: it never marks it read), `huddle answer yes` answers it. bob writes to alice's agent: it is
held, her status line and her page say so; the first Give opens Huddle's window, the next is one press; Not now
reaches bob as "alice said not now". Codex's footer reads the same words. Both logs: no panic, no message text.
"""
import json, os, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_back_live as L
import page_story as S
from page_messages import Agent, api


def go(P):
    check = P.check

    def line(who, sid):
        return subprocess.run([S.BIN, "statusline"], env=P.env(who), input=json.dumps({"session_id": sid}),
                              capture_output=True, text=True, timeout=20).stdout

    def gives():
        return open(os.path.join(P.hh("alice"), "daemon.log")).read().count("confirmation for Pass on one held message: confirmed")

    L.team_cli(P)
    web = L.checkout(P, "alice", "web")
    P.cli("alice", "setup", "--no-service")
    P.cli("alice", "project", "create", "web", "--repo", "acme/web")
    P.cli("alice", "project", "add", "web", "bob")
    L.until(lambda: "web" in P.cli("bob", "project"), 30)
    P.open_huddle("alice"); P.open_huddle("bob"); time.sleep(1)
    api(P, "alice", "setting('inbound.default','hold')")
    ag = Agent(P, "alice", web)
    ag.prompt("Tidy retry.py")
    time.sleep(2)
    name = next((l.split()[0] for l in P.cli("bob", "who").splitlines() if "claude-code" in l and "alice" not in l.split()[0]
                 and ag.sid[:4] in l), None) or [l.split()[0] for l in P.cli("bob", "who").splitlines() if "claude-code" in l][-1]

    P.cli("bob", "send", "alice", "can you pair at 3?"); time.sleep(2)
    a, b = line("alice", ag.sid), line("alice", ag.sid)
    check("alice's status line: who is here and what waits, with first words", "bob" in a.splitlines()[0] and "from bob: can you pair at 3?" in a, a)
    check("reading the status line marks nothing read", a == b, b)
    said = subprocess.run([S.BIN, "answer", "yes"], env=P.env("alice"), capture_output=True, text=True, timeout=60)
    said = said.stdout + said.stderr
    if "not from a program an agent started" in said:  # this script was started by an agent: Huddle is right, and she answers on her page
        print("NOTE: run by an agent, so `huddle answer` was refused and alice answers on her page", flush=True)
        P.click("alice", "Team"); P.click("alice", "Yes")
        time.sleep(2)
    else:
        check("huddle answer yes answers bob", said.startswith("Answered bob") and "yes" in said, said)
    check("then nothing waits on the line", "from bob" not in line("alice", ag.sid), line("alice", ag.sid))

    n0 = gives()
    P.cli("bob", "send", f"alice/{name}", "please add a comment above retry()"); time.sleep(2)
    check("held for alice: her status line says so", "this session" in line("alice", ag.sid), line("alice", ag.sid))
    P.open_huddle("alice"); P.click("alice", "Team"); P.see("alice", "Deliver to Claude Code", ms=20000)
    check("her page: who wrote to which agent, and that it gets it only if she gives it", "only sees this if you deliver it" in P.text("alice"), P.text("alice"))
    P.shot("alice", "lines-held")
    P.click("alice", "Deliver to Claude Code"); w = P.confirm("alice")
    check("the first give opens Huddle's window, which says what one press means after", "one-click delivery" in w, w)
    check("her agent gets it", "add a comment above retry" in ag.inbox_until("add a comment above retry"))
    P.cli("bob", "send", f"alice/{name}", "and run the tests once"); time.sleep(2)
    P.see("alice", "Deliver to Claude Code", ms=20000); P.click("alice", "Deliver to Claude Code"); time.sleep(2)
    check("the second give from the same page is one press: no window", gives() == n0 + 1 and "and run the tests once" not in P.cli("alice", "held"), P.cli("alice", "held"))
    check("her agent gets that one too", "run the tests once" in ag.inbox_until("run the tests once"))
    P.cli("bob", "send", f"alice/{name}", "also rename retry"); time.sleep(2)
    P.open_huddle("alice"); P.click("alice", "Team"); P.see("alice", "Decline", ms=20000); P.click("alice", "Decline"); time.sleep(3)
    P.open_huddle("bob"); time.sleep(2); P.click("bob", "Project"); time.sleep(1)
    P.click("bob", L.ev(P, "bob", "[...document.querySelectorAll('button')].map(e=>e.getAttribute('aria-label')||e.innerText).find(x=>/^\\d+ messages$/.test(x))"))
    time.sleep(2)
    t = P.text("bob")
    check("bob's way back: given to alice's agent, and alice said not now", "alice’s Claude Code has it since" in t and "alice said not now" in t, t[-600:])
    check("no session title shows a raw message frame", "<huddle-message" not in t and "<huddle-message" not in P.text("alice"))

    r = subprocess.run([S.BIN, "mcp"], env=P.env("alice"), capture_output=True, text=True, timeout=20, input="\n".join(json.dumps(x) for x in [
        {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "codex-mcp-client", "version": "1"}}},
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
        {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
        {"jsonrpc": "2.0", "id": 3, "method": "resources/read", "params": {"uri": "ui://huddle/footer"}}]) + "\n").stdout
    check("Codex's footer: a statusline entry point and the status line's words", "statusline" in r and "huddle" in r and "online" in r, r[-400:])
    ag.close()
    for who in ("alice", "bob"):
        log = open(os.path.join(P.hh(who), "daemon.log")).read()
        check(f"{who}'s log has no panic and no message text", "panicked" not in log and "pair at 3" not in log and "retry()" not in log, log[-400:])



if __name__ == "__main__":
    P = L.run("lines", {"alice": "mbp", "bob": "xps"}, go)
    bad = [r[0] for r in P.results if not r[1]]
    print(f"{len(P.results) - len(bad)} passed, {len(bad)} failed", flush=True)
    sys.exit(1 if bad else 0)
