"""A session that ended with its computer, on the page of who was in it, on real Huddles (page_back_live's live_pair and
its clock of yesterday):

    build && clean python3 tests/e2e/next_morning.py [bobon boboff again]     (MORNING_SHOTS=1: the pictures too)

- bobon: alice's computer goes off with the live session (Huddle, Claude Code, browser); bob's stays on. The next
  morning alice's Huddle is back, with no session: bob's page reads yesterday's as ended and offers no Ask to join, on
  Session, the project and Team.
- boboff: the same with bob's computer off as well.
- again: only alice's Huddle stops and starts again, with a Claude Code of hers in a terminal and a Codex: bob's page
  still reads the first as running and offers Ask to join; the Codex, which only its hooks tell of, runs again on
  bob's page with its next hook. Then the Claude Code is killed, and tells nobody: it reads as ended.
The parts run at the same time.
"""
import json, os, re, signal, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S, page_back_live as L
from page_story import until, Step


def asks(P):
    """Every control on bob's page that asks to join."""
    return L.ev(P, "bob", "[...document.querySelectorAll('button')].filter(b=>b.offsetParent&&/^Ask to join/.test("
                "b.textContent.trim()+(b.getAttribute('aria-label')||''))).map(b=>b.getAttribute('aria-label')||b.textContent.trim())")


def session_of(P):
    """The page's own list of alice's sessions, for a failed check: name, and when it ended."""
    return L.ev(P, "bob", "(HUD.core?.view?.()?.sessions||[]).filter(s=>s.person==='alice').map(s=>[s.label,s.end])")


def shots(P, tag):
    if not os.environ.get("MORNING_SHOTS"):
        return
    for dark in (False, True):
        for wd, ht in ((1440, 900), (1280, 640), (720, 1100)):
            P.B("size", "bob", width=wd, height=ht)
            P.B("dark", "bob", dark=dark)
            time.sleep(0.8)
            P.shot("bob", f"{tag}-{wd}-{'dark' if dark else 'light'}")
    P.B("size", "bob", width=1440, height=900)
    P.B("dark", "bob", dark=False)


def morning(P, bob_off):
    code = L.live_pair(P, drive=False)
    pids = L.claude_pids(P, code)
    L.crash_page(P, "alice")
    for p in pids:
        os.kill(p, signal.SIGKILL)
    if bob_off:
        L.crash_page(P, "bob")
    else:
        until(lambda: "unreachable" in P.text("bob") or "stopped answering" in P.text("bob"), 30)
        P.B("close", "bob")
        P.opened.pop("bob", None)
    P.morning()
    P.cli("alice", "team")
    P.cli("bob", "team")
    until(lambda: "online" in P.cli("bob", "who") or "direct" in P.cli("bob", "team"), 30)
    P.open_huddle("bob")
    time.sleep(6)  # (what alice's computer tells first is there)
    for t in ("Session", "Project", "Team"):
        L.tab(P, "bob", t)
        time.sleep(1.5)
        P.check(f"{t}: nothing offers to join a session that is over", not asks(P), (asks(P), session_of(P), P.text("bob")[:900]))
        shots(P, t.lower())
    L.tab(P, "bob", "Session")
    time.sleep(1)
    b = P.text("bob")
    P.check("Session reads yesterday's as ended, not as running", "is hosting this live" not in b
            and ("nded yesterday at" in b or "Yesterday at" in b and "machine stopped." in b or "has expired" in b
                 or re.search(r"^Ended \d\d:\d\d\.$", b, re.M)), b[:1500])  # (when bob's Huddle only learnt it this morning: follow-ups)
    P.check("and alice is there: her computer is reached", "unreachable" not in b, b[:900])


class Terminal:
    """A Claude Code of alice's in a terminal, which Huddle did not start: a process, Claude Code's own entry for it,
    and its hooks."""

    def __init__(self, P, cwd):
        self.P, self.cwd, self.sid = P, cwd, "11111111-2222-4333-8444-555555555555"
        self.proc = subprocess.Popen(["sleep", "600"], cwd=cwd)
        d = os.path.join(P.home("alice"), ".claude", "sessions")
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, f"{self.proc.pid}.json"), "w") as f:
            json.dump({"pid": self.proc.pid, "sessionId": self.sid, "cwd": cwd, "kind": "interactive"}, f)
        if not until(lambda: "api-claude" in P.cli("alice", "who"), 20):  # (its first hook then has its name)
            raise Step("alice's Huddle does not list the Claude Code in her terminal")
        hook(P, "claude-code", "session-start", self.sid, cwd, hook_event_name="SessionStart")
        hook(P, "claude-code", "user-prompt-submit", self.sid, cwd, hook_event_name="UserPromptSubmit", prompt="Look around")

    def kill(self):
        self.proc.kill()
        self.proc.wait()


def hook(P, agent, event, sid, cwd, **payload):
    r = subprocess.run([S.BIN, "hook", agent, event], env=P.env("alice"), capture_output=True, text=True, timeout=60,
                       cwd=cwd, input=json.dumps({"session_id": sid, "cwd": cwd, **payload}))
    if r.returncode:
        raise Step(f"hook {agent} {event}: {r.stderr[-300:]}")


def part_again(P):
    S.team_cli(P)
    P.cli("alice", "setup", "--no-service")
    code = S.checkout(P, "alice")
    P.cli("alice", "project", "create", "api", "--repo", "acme/api")
    P.cli("alice", "project", "add", "api", "bob")
    until(lambda: "api" in P.cli("bob", "project"), 30)
    t = Terminal(P, code)
    try:
        codex = lambda ev, **k: hook(P, "codex", ev, "thread-api-1", code, **k)
        codex("session-start", hook_event_name="SessionStart")
        codex("user-prompt-submit", hook_event_name="UserPromptSubmit", prompt="Look too")
        P.open_huddle("bob")
        ends = lambda: {("codex" if "codex" in l else "claude"): e for l, e in session_of(P) or []}
        P.check("both of alice's sessions run on bob's page", until(lambda: len(ends()) == 2 and not any(ends().values()), 30), session_of(P))
        os.kill(P.pid("alice"), signal.SIGKILL)
        P.check("alice's computer is not reached: neither reads as running", until(lambda: all(ends().values()), 40), session_of(P))
        P.cli("alice", "team")
        P.check("alice's Huddle is back: her Claude Code in the terminal runs on", until(lambda: not ends().get("claude", 1), 40), session_of(P))
        L.tab(P, "bob", "Project")
        P.check("and bob can ask to join it", until(lambda: asks(P), 15), (session_of(P), P.text("bob")[:900]))
        codex("user-prompt-submit", hook_event_name="UserPromptSubmit", prompt="And there")
        P.check("her Codex runs on bob's page with its next hook", until(lambda: not ends().get("codex", 1), 20), session_of(P))
        t.kill()
        P.check("her Claude Code killed, with no word of it: it reads as ended", until(lambda: ends().get("claude"), 170), session_of(P))
        P.check("and her Codex still runs", not ends().get("codex", 1), session_of(P))
    finally:
        t.kill()


PARTS = {"bobon": lambda P: morning(P, False), "boboff": lambda P: morning(P, True), "again": part_again}


def one(name, out):
    P = (S.Part if name == "again" else L.Yesterday)("morning-" + name, {"alice": "mbp", "bob": "xps"})
    out[name] = P
    try:
        PARTS[name](P)
    except Exception as e:
        P.check("the part went through", False, repr(e)[:1200])
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()


if __name__ == "__main__":
    names = sys.argv[1:] or list(PARTS)
    out = {}
    ts = [threading.Thread(target=one, args=(n, out)) for n in names]
    [t.start() for t in ts]
    [t.join() for t in ts]
    bad = [(n, r[0]) for n, P in out.items() for r in P.results if not r[1]]
    print(f"\n{sum(len(P.results) for P in out.values())} checks, failed: {bad}", flush=True)
    sys.exit(1 if bad else 0)
