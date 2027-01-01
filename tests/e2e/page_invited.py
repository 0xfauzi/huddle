"""Into one Claude Code session by an invitation, from nothing (about two minutes): two people, each on a computer of
their own (a HOME and a HUDDLE_HOME of their own, found on the local network), use only the page. Nothing is set up
before: no team, no project, no words compared.

- way: alice opens Huddle, presses Start a session, keeps the folder Huddle found, starts it through Huddle's one
  window, and lands in the live session with the invitation under her strand. She copies the invitation. bob opens
  Huddle, presses Open an invitation, pastes the whole message, sees who invites him, and joins as bob: he is in the
  session, and alice sees him come in. Every press, code and window of both is counted: one code and one window, on
  alice's side only.
- project: someone already in a team, with a project: the project day's Start a session opens the same screen with the
  folder that holds the project's repository filled in.
- again: a session started, its team deleted, and another started on the same page; then with a Huddle slow to answer.
- rule: a project's rule covers the session: bob writes once Claude Code was heard to run its hooks, and both pages say so.
- no: what a person can act on when an invitation does not work: a line that is no invitation, one taken back, one
  opened already. Reading one uses nothing up.
- remote: a repository with no remote: the page says what is missing and takes the address, the one window names it,
  and it is in the repository only once that window was confirmed. A folder in no repository says so.
- old: an invitation whose maker's Huddle does not know how to answer one: it is there, and too old, not away.

    cargo build && python3 tests/e2e/page_invited.py [again|way|rule|no|old|project|remote|side]

Screenshots go to HUDDLE_STORY_SHOTS (or the working folder, kept when a check fails).
"""
import json, os, re, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S
from page_story import Part, Step, until, checkout


class Counted(Part):
    """A Part that counts, for each person, what they press and type, the codes they read and the windows they answer."""

    def __init__(self, name, people):
        super().__init__(name, people, write=True)
        self.n = {w: {"presses": 0, "codes": 0, "windows": 0} for w in people}

    def click(self, who, name=None, role="button", **kw):
        self.n[who]["presses"] += 1
        return super().click(who, name, role, **kw)

    def fill(self, who, label, text, **kw):
        self.n[who]["presses"] += 1
        return super().fill(who, label, text, **kw)

    def open_huddle(self, who, width=None, height=None, scale=None, init=None):
        # INVITED_LOOK=1280x640x2:dark takes every picture at that size, scale and theme (the pictures for review)
        look = (os.environ.get("INVITED_LOOK") or "1440x900x1").split(":")
        w, h, sc = (int(x) for x in look[0].split("x"))
        o = super().open_huddle(who, width=width or w, height=height or h, scale=scale or sc, init=init)
        if look[1:] == ["dark"]:
            self.do(who, "dark", dark=True)
        return o

    def code_shown(self, who, ms=20000):
        # the start screen draws its code as picture 3 does: big, beside the strand, "Type this into the window"
        drawn = lambda: self.B("eval", who, js="document.querySelector('.way9c strong')?.textContent.trim()||null").get("value")
        return until(drawn, 2) or super().code_shown(who, ms)

    def confirm(self, who, cancel=False):
        self.n[who]["codes"] += 1
        self.n[who]["windows"] += 1
        return super().confirm(who, cancel)


def ev(P, who, js):
    return P.B("eval", who, js=js).get("value")


def writes(P):
    """Whether the band at bob's row, on alice's page, reaches Writes to Claude; None when there is no band."""
    return ev(P, "alice", "(()=>{const b=document.querySelector('[aria-label=\"bob: Writes to Claude\"]');"
                          "return b?b.getAttribute('aria-pressed')==='true':null})()")


def ask(P, who, text):
    P.fill(who, "What should Claude do?", text)
    P.click(who, "Send to Claude")


def back(P, who):
    """Out of the session: in again from the page."""
    if not until(lambda: re.search(r"\bJoin again\b|\bJoin\b", P.text(who)), 20):
        raise Step(f"{who} finds no way back in:\n" + P.text(who)[:1500])
    P.click(who, "Join again" if "Join again" in P.text(who) else "Join", loose=True)


def claude_was_here(P, who, folder):
    """Claude Code worked in `folder` on this computer before: its own record of that, where Huddle reads it."""
    d = os.path.join(P.home(who), ".claude", "projects", "-" + folder.strip("/").replace("/", "-"))
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, "a1.jsonl"), "w") as f:
        f.write(json.dumps({"type": "user", "cwd": folder, "sessionId": "a1",
                            "message": {"role": "user", "content": "hello"}}) + "\n")


def start_session(P, who="alice"):
    """From the first screen to a live session with an invitation waiting in it."""
    P.open_huddle(who)
    P.see(who, "Work with someone in Claude Code.")
    P.fill(who, "Your name", who)
    P.shot(who, "first")
    P.click(who, "Start a session", loose=True)
    P.see(who, "Start a session.")
    P.see(who, "~/code/api", ms=20000)
    P.shot(who, "start")
    P.click(who, "Start, and get the invitation")
    P.code_shown(who)
    P.shot(who, "code")
    w = P.confirm(who)
    P.check(f"{who}: the one window says what starts, in words: the folder and who may write", "api" in w, w)
    P.see(who, "The person you invited", ms=90000)
    return w


def part_way():
    P = Counted("way", {"alice": "mbp", "bob": "xps"})
    try:
        code = checkout(P, "alice")
        claude_was_here(P, "alice", code)
        t0 = time.time()
        start_session(P)
        until(lambda: "What they get" in P.text("alice"), 5)
        t = P.text("alice")
        P.check("alice is in the live session, with the invitation's row under her strand",
                "Copy the invitation" in t and "Take it back" in t and "What they get" in t, t[:1500])
        P.check("... and the first cell says what comes", "Ask Claude something, or wait for the person you invited." in t, t[:600])
        P.shot("alice", "waiting")
        P.click("alice", "Copy the invitation")
        msg = P.do("alice", "clipboard") or ""
        P.check("the invitation is copied whole: who, onto what, how to install, the line", "hd2-" in msg and "alice" in msg, msg)
        P.check("... and the page says it is copied", until(lambda: "Copied" in P.text("alice"), 5), P.text("alice")[:800])

        P.open_huddle("bob")
        P.click("bob", "Open an invitation", loose=True)
        P.fill("bob", "Invitation, team link or four words", msg)
        P.see("bob", "alice invites you into Claude Code.", ms=30000)
        t = P.text("bob")
        P.check("bob sees who invites him and what alice sees of him, before anything is used",
                "alice sees" in t and "Not shared" in t, t[:1200])
        P.shot("bob", "invited")
        P.fill("bob", "Your name", "bob")
        P.click("bob", "Join as bob")
        if not until(lambda: re.search(r"\bLeave\b|You, next|bob, next", P.text("bob")), 90):
            P.shot("bob", "join-stuck")
            raise Step("bob is not in the session after Join:\n" + P.text("bob")[:1500])
        P.check("bob is in alice's session after Join as bob, without a window or a code", True)
        P.shot("bob", "in")
        P.see("alice", "bob", ms=30000)
        arrived = until(lambda: "Copy the invitation" not in P.text("alice") and "bob" in P.text("alice"), 30)
        P.check("alice sees bob come in: the invitation's row is gone", arrived, P.text("alice")[:1500])
        P.shot("alice", "arrived")
        took = round(time.time() - t0)
        n = P.n
        print("counted:", json.dumps(n), f"{took} s", flush=True)
        P.check("one code and one window in all, on alice's side only",
                n["alice"]["codes"] == 1 and n["alice"]["windows"] == 1 and n["bob"]["codes"] == 0 and n["bob"]["windows"] == 0, n)
        P.check("from nothing to both in the session: at most 9 presses in all",
                n["alice"]["presses"] + n["bob"]["presses"] <= 9, n)
        # ---- the invitation said bob can write too: he does, at once, with nothing for alice to press ----
        P.check("alice's page says bob writes: the band beside him reaches that far",
                until(lambda: writes(P), 20), P.text("alice")[:1500])
        P.check("... and bob's box sends to Claude, not a suggestion",
                until(lambda: (ev(P, "bob", "document.querySelector('#send')?.getAttribute('aria-label')") or "").startswith("Send to"), 20),
                P.text("bob")[:1500])
        ask(P, "bob", "bob asks first")
        P.check("what bob writes goes to Claude as his turn, on both pages",
                until(lambda: all("bob asks first" in P.text(w) for w in ("alice", "bob")), 40)
                and until(lambda: "fake reply to: bob asks" in P.text("alice"), 40), P.text("alice")[:1500])
        P.shot("alice", "bob-wrote")
        P.click("alice", "bob: Sees")
        P.check("the band drawn back to Sees: bob suggests again, at once and with no window",
                until(lambda: (ev(P, "bob", "document.querySelector('#send')?.getAttribute('aria-label')") or "").startswith("Suggest"), 15),
                P.text("bob")[:1500])
        P.click("bob", "Leave", loose=True)
        P.check("bob is out", until(lambda: writes(P) is None, 20), P.text("alice")[:1500])
        back(P, "bob")
        P.check("in again, bob still only watches: what alice took back stays taken back",
                until(lambda: writes(P) is False, 30) and not time.sleep(3) and writes(P) is False
                and (ev(P, "bob", "document.querySelector('#send')?.getAttribute('aria-label')") or "").startswith("Suggest"),
                P.text("alice")[:1500])
        for w in ("alice", "bob"):
            P.says_true(w, "in the session")

        # ---- an extra check, in their own time: the twelve words, on both screens at once ----
        P.see("alice", "Check that this is bob", ms=20000)
        P.click("alice", "Check that this is bob")
        WORDS = "JSON.stringify([...document.querySelectorAll('.iv9w ol li')].map(e=>e.textContent))"
        mine = until(lambda: (lambda v: v if v and v != "[]" else None)(ev(P, "alice", WORDS)), 15)
        theirs = until(lambda: (lambda v: v if v and v != "[]" else None)(ev(P, "bob", WORDS)), 30)
        P.check("alice opens the words, and bob's page opens his at once, without a press", bool(theirs), P.text("bob")[:1200])
        P.check("... and they are the same twelve words", mine and mine == theirs and len(json.loads(mine)) == 12, [mine, theirs])
        P.shot("alice", "words-alice")
        P.shot("bob", "words-bob")
        P.click("alice", "They all match")
        P.confirm("alice")
        P.see("alice", "You compared words with bob.", ms=40000)
        P.check("They all match goes through Huddle's window, and then the page says so", True)

        # ---- one more person into the same session ----
        P.click("alice", "Invite someone else")
        P.shot("alice", "invite-else")
        P.click("alice", "Get the invitation")
        P.code_shown("alice")
        P.shot("alice", "invite-else-code")
        P.confirm("alice")
        P.see("alice", "Copy the invitation", ms=30000)
        P.check("Invite someone else makes another invitation into the same session, through the window", True)
        P.shot("alice", "another")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


# the thin line to the invitation's ring: how far under the strand it starts, and how far from the ring it ends
HAIR = """(()=>{const g=x=>document.querySelector(x)?.getBoundingClientRect(),h=g('.iv9hair path'),s=g('#ends .end'),w=g('.iv9who');
 return h&&{top:document.querySelector('#scroll').scrollTop,from:h.top-s.top-s.height/2,to:h.bottom-w.top-w.height/2}})()"""


def part_rule():
    """A project's rule covers the session, and Claude Code's first hook comes only with its first prompt: until then
    nothing shows that the rule runs there, so bob does not write yet. Both pages say what is waited for, and then bob
    writes without a press of alice's."""
    P = Counted("rule", {"alice": "mbp", "bob": "xps"})
    P.extra = {"alice": {"HUDDLE_FAKE_LATE_HOOK": "1"}}
    try:
        claude_was_here(P, "alice", checkout(P, "alice"))
        start_session(P)
        P.B("size", "alice", width=1280, height=640)
        for y in (0, 60, 999):
            ev(P, "alice", f"document.querySelector('#scroll').scrollTop={y};1")
            time.sleep(0.4)
            h = ev(P, "alice", HAIR)
            P.check(f"scrolled by {h and h['top']}: the thin line goes from alice's strand to the invitation's ring", h
                    and 0 <= h["from"] <= 16 and abs(h["to"]) <= 2, h)
        ev(P, "alice", "document.querySelector('#scroll').scrollTop=0;1")
        P.B("size", "alice", width=1440, height=900)
        P.click("alice", "Copy the invitation")
        msg = P.do("alice", "clipboard") or ""
        P.in_terminal("alice", "gate", "set", "api", "writes")
        # Claude Code's MCP server of Huddle makes the session known without a hook; the stand-in has none, so a hook of
        # another process than the live one does (it says nothing of whether the live one runs its hooks)
        with open(os.path.join(P.D, "stream-alice.log")) as f:
            a = next(m["msg"]["args"] for m in map(json.loads, f) if m["dir"] == "args")
        known = {"session_id": a[a.index("--session-id") + 1], "cwd": os.path.join(P.home("alice"), "code", "api"), "hook_event_name": "Stop"}
        subprocess.run([P.bins["alice"], "hook", "claude-code", "stop"], input=json.dumps(known), text=True,
                       env=P.env("alice"), capture_output=True, timeout=30)
        P.open_huddle("bob")
        P.click("bob", "Open an invitation", loose=True)
        P.fill("bob", "Invitation, team link or four words", msg)
        P.see("bob", "alice invites you into Claude Code.", ms=30000)
        P.fill("bob", "Your name", "bob")
        P.click("bob", "Join as bob")
        send = lambda: ev(P, "bob", "document.querySelector('#send')?.getAttribute('aria-label')") or ""
        P.check("bob is in, and suggests: no hook of Claude Code was heard yet",
                until(lambda: send().startswith("Suggest"), 90) and writes(P) is False, [send(), P.text("bob")[:900]])
        band = lambda who: ev(P, who, "[...document.querySelectorAll('#ends .end[data-p=bob] .sd')].map(e=>e.textContent).join()")
        for w in ("alice", "bob"):
            P.check(f"{w}'s page says what bob's writing waits for", until(lambda: band(w) == "Writes after the first prompt", 15), band(w))
            P.shot(w, f"waits-{w}")
        n = P.n["alice"]["presses"]
        ask(P, "alice", "alice asks first")
        P.check("after the first prompt bob writes, with no press and no window", until(lambda: writes(P) and send().startswith("Send to"), 30)
                and P.n["alice"]["windows"] == 1 and P.n["alice"]["presses"] == n + 2, [send(), band("alice"), P.n])
        ask(P, "bob", "bob asks next")
        P.check("... and what bob writes goes to Claude", until(lambda: "fake reply to: bob asks" in P.text("alice"), 40), P.text("alice")[:1500])
        for w in ("alice", "bob"):
            P.says_true(w, "a rule's first prompt")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def part_no():
    P = Counted("no", {"alice": "mbp", "carol": "x1"})
    try:
        code = checkout(P, "alice")
        claude_was_here(P, "alice", code)
        start_session(P)
        P.click("alice", "Copy the invitation")
        msg = P.do("alice", "clipboard") or ""
        line = re.search(r"hd2-[A-Za-z0-9_-]+", msg).group(0)
        P.open_huddle("carol")
        P.click("carol", "Open an invitation", loose=True)
        P.shot("carol", "paste")
        P.fill("carol", "Invitation, team link or four words", "hd2-" + "A" * 30)
        P.see("carol", "That is not an invitation.", ms=30000)
        P.check("a line that is no invitation says so, and what to paste", "starts with hd2-" in P.text("carol"), P.text("carol")[:800])
        P.shot("carol", "bad")
        P.click("carol", "Back")
        P.fill("carol", "Invitation, team link or four words", line)
        P.see("carol", "alice invites you into Claude Code.", ms=30000)
        P.check("reading it used nothing up: alice's row still waits", "Has not opened it yet." in P.text("alice"), P.text("alice")[:800])
        P.click("carol", "Not now")
        P.click("alice", "Take it back")
        P.see("alice", "Invite someone", ms=20000)
        P.check("taking it back is one press, at once, with no window", P.n["alice"]["windows"] == 1, P.n)
        P.fill("carol", "Invitation, team link or four words", line)
        P.see("carol", "This invitation was taken back.", ms=30000)
        P.check("carol is told it was taken back, and what to do", "Ask them for a new one" in P.text("carol"), P.text("carol")[:800])
        P.shot("carol", "taken-back")
        P.says_true("carol", "refusals")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def part_old():
    """alice's Huddle does not take an invitation's question, as one from before invitations: carol reads that it is too
    old, and is not sent to ask whether alice's computer is on."""
    P = Counted("old", {"alice": "mbp", "carol": "x1"})
    P.extra = {"alice": {"HUDDLE_TEST_NO_FEATURE": "invitations"}}
    try:
        code = checkout(P, "alice")
        claude_was_here(P, "alice", code)
        start_session(P)
        P.click("alice", "Copy the invitation")
        msg = P.do("alice", "clipboard") or ""
        P.open_huddle("carol")
        # a computer with Codex and no Claude Code: the start says what Huddle starts, and the way a Codex session takes
        ev(P, "carol", "(()=>{const f=window.fetch;window.fetch=async(u,...a)=>{const r=await f(u,...a);"
                       "if(!/^\\/api\\/invited\\/start/.test(String(u)))return r;const v=await r.json();"
                       "return new Response(JSON.stringify({...v,claude:{found:false,connected:false}}),{headers:{'Content-Type':'application/json'}})};"
                       "window.__f=()=>{window.fetch=f};return 1})()")
        P.click("carol", "Start a session", loose=True)
        P.see("carol", "Claude Code is not on this computer.")
        ev(P, "carol", "HUD.state.agentsFound=['codex'];HUD.core.redraw();1")
        P.check("without Claude Code, a computer with Codex is told how a Codex session goes live",
                until(lambda: "Codex is here, and starts in its own terminal" in P.text("carol"), 10), P.text("carol")[:800])
        P.shot("carol", "codex-only")
        ev(P, "carol", "__f();1")
        P.click("carol", "Back")
        P.click("carol", "Open an invitation", loose=True)
        P.fill("carol", "Invitation, team link or four words", msg)
        P.see("carol", "Their Huddle is too old for this.", ms=30000)
        t = P.text("carol")
        P.check("a maker whose Huddle is too old is said to be that, and not to be away", "did not answer" not in t, t[:800])
        P.shot("carol", "too-old")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def part_remote():
    """A repository without a remote: what is missing is said, its address is taken in the page and named in the one
    window, and the repository is changed only after it. A folder in no repository has another way on."""
    P = Counted("remote", {"alice": "mbp"})
    label = "The repository's address".replace("'", "\u2019")
    try:
        code = checkout(P, "alice")
        git = lambda *a: subprocess.run(["git", "-C", code, *a], capture_output=True, text=True).stdout.strip()
        git("remote", "remove", "origin")
        claude_was_here(P, "alice", code)
        notes = os.path.join(P.home("alice"), "notes")
        os.makedirs(notes)
        P.open_huddle("alice")
        P.fill("alice", "Your name", "alice")
        P.click("alice", "Start a session", loose=True)
        P.see("alice", "This repository has no address yet.")
        off = "document.querySelector('[data-k=way-start]')?.disabled"
        P.check("a repository without a remote: the page says what is missing, and Start waits for it", ev(P, "alice", off))
        P.shot("alice", "missing")
        P.fill("alice", label, "https://me:secret@github.com/acme/api")
        P.click("alice", "Start, and get the invitation")
        P.see("alice", "Leave out what stands before the @")
        P.check("an address with a password in it is refused, and nothing was added", git("remote") == "", git("remote"))
        P.fill("alice", label, "github.com/acme/api")
        P.click("alice", "Start, and get the invitation")
        P.code_shown("alice")
        P.check("before the window is answered the repository is as it was", git("remote") == "", git("remote"))
        w = P.confirm("alice", cancel=True)
        P.check("the one window names the address and the repository",
                "adds the remote origin, https://github.com/acme/api, to the git repository in ~/code/api" in w, w)
        P.see("alice", "Start, and get the invitation", ms=20000)
        P.check("cancelled there, nothing was added", git("remote") == "", git("remote"))

        P.click("alice", "~/code/api", loose=True)
        P.click("alice", "another folder")
        P.fill("alice", "Folder, as its full path", "~/notes")
        P.see("alice", "There is no git repository in this folder.")
        P.check("a folder in no repository says so, and Start is held", ev(P, "alice", off))
        P.shot("alice", "no-repository")
        P.fill("alice", "Folder, as its full path", "~/code/api/src")
        P.see("alice", "This repository has no address yet.")
        P.fill("alice", label, "git@github.com:acme/api.git")
        P.click("alice", "Start, and get the invitation")
        P.code_shown("alice")
        P.confirm("alice")
        P.see("alice", "The person you invited", ms=90000)
        P.check("confirmed, the repository has its address and the session its project",
                git("config", "--get", "remote.origin.url") == "git@github.com:acme/api.git"
                and "api" in P.cli("alice", "project"), P.cli("alice", "project"))
        P.shot("alice", "in")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def part_project():
    P = Counted("project", {"alice": "mbp"})
    try:
        P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json")
        P.cli("alice", "setup", "--no-service")
        code = checkout(P, "alice")
        claude_was_here(P, "alice", code)
        P.in_terminal("alice", "project", "create", "api", "--repo", "acme/api")
        P.open_huddle("alice")
        P.click("alice", "Start a session", loose=True, ms=30000)
        P.see("alice", "Start a session.", ms=20000)
        until(lambda: "code/api" in P.text("alice"), 10)
        toapi = until(lambda: ev(P, "alice", "document.querySelector('#start .mark button')?.getAttribute('aria-label')") == "Back to api", 20)
        t = P.text("alice")
        P.check("someone with a team already: the project's Start a session opens the same screen, its folder filled in",
                "~/code/api" in t and "Start a team without a session" not in t and toapi, t[:1200])
        P.shot("alice", "from-project")
        P.click("alice", "Start, and get the invitation")
        P.confirm("alice")
        P.see("alice", "The person you invited", ms=90000)
        P.check("... and it starts the session with an invitation in it, through one window",
                P.n["alice"]["windows"] == 1, P.n)
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def start_again(P, who):
    P.see(who, "~/code/api", ms=20000)
    P.click(who, "Start, and get the invitation")
    P.code_shown(who)
    P.confirm(who)


def part_again():
    """A session started, its team deleted, and another started on the same page: the screen holds nothing of the first.
    Then once more with a Huddle that is slow to answer: the session opens all the same, and a person is never held."""
    P = Counted("again", {"alice": "mbp"})
    delete = "[...document.querySelectorAll('button.k')].filter(e=>/^(Delete|Leave anyway)/.test(e.innerText.trim())).pop()"
    try:
        code = checkout(P, "alice")
        claude_was_here(P, "alice", code)
        start_session(P)
        ev(P, "alice", "HUD.nav.place('computer');1")
        P.see("alice", "Agents on this computer")
        time.sleep(1.5)
        t = P.text("alice")
        P.check("right after the start, This computer says Claude Code is connected, not that its entries are gone",
                "entries are gone" not in t and "Connect it again" not in t, t[:900])

        def team_gone():
            ev(P, "alice", "HUD.nav.place('computer');1")
            P.click("alice", "Network, storage, leaving")
            P.click("alice", "Delete alice's team", loose=True, ms=20000)
            for _ in range(2):  # sure, and sure that the live session ends with it
                until(lambda: ev(P, "alice", f"!!{delete}"), 10)
                ev(P, "alice", f"{delete}?.click();1")
                if until(lambda: "is deleted." in P.text("alice"), 8):
                    break
            P.see("alice", "is deleted.", ms=20000)
            P.fill("alice", "Your name", "alice")
            P.click("alice", "Start a session", loose=True)
            P.see("alice", "Start a session.")

        team_gone()
        P.check("started from again, the screen shows nothing of the session before",
                until(lambda: "Start, and get the invitation" in P.text("alice"), 10)
                and "Opening the session." not in P.text("alice"), P.text("alice")[:900])
        P.shot("alice", "again")
        start_again(P, "alice")
        P.see("alice", "The person you invited", ms=60000)
        P.check("... and a second session starts from it", True)

        team_gone()
        # from here on Huddle never answers what the page reads before it opens the session
        ev(P, "alice", "(()=>{const f=fetch;const slow=u=>/^\\/api\\/(view|people|agents)/.test(u);"
           "window.fetch=(u,...a)=>window.__slow&&slow(String(u))?new Promise(()=>{}):f(u,...a);return 1})()")
        P.see("alice", "~/code/api", ms=20000)
        P.click("alice", "Start, and get the invitation")
        P.code_shown("alice")
        ev(P, "alice", "window.__slow=1")
        P.confirm("alice")
        P.see("alice", "Open it now", ms=40000)
        P.check("slow to open: it says so, with the session and the way back to press",
                "slow to open here" in P.text("alice") and ev(P, "alice", "!!document.querySelector('#start .mark button[aria-label=Back]')"), P.text("alice")[:900])
        P.shot("alice", "slow")
        P.check("... and it opens by itself without the answers",
                until(lambda: ev(P, "alice", "HUD.nav.where()===null"), 8), P.text("alice")[:900])
        ev(P, "alice", "window.__slow=0")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


STAND = """JSON.stringify(['#braid','#ends','#map .ask','#map .row'].map(q=>{const r=document.querySelector(q).getBoundingClientRect();
return[Math.round(r.left),Math.round(r.top)]}))"""


def part_side():
    """The session's three parts: nothing done in the box or in the side moves the drawing; the side can be hidden, and what
    waits is then said over the box; a way back stands first in the header, and the tabs never move."""
    P = Counted("side", {"alice": "mbp"})
    tabs = "JSON.stringify([...document.querySelectorAll('#zoom button')].map(b=>Math.round(b.getBoundingClientRect().left)))"
    back = "document.querySelector('#goback')?.getAttribute('aria-label')"
    try:
        code = checkout(P, "alice")
        claude_was_here(P, "alice", code)
        start_session(P)
        P.check("the first session of a team made here has a way back at once",
                until(lambda: ev(P, "alice", back) == "Back to api", 5), ev(P, "alice", back))
        P.fill("alice", "What should Claude do?", "Read the README")
        P.click("alice", "Send to Claude")
        P.see("alice", "fake reply to: Read the README", ms=30000)
        time.sleep(1.5)
        was = ev(P, "alice", STAND)
        P.fill("alice", "What should Claude do?", "A long draft that goes on for a good while. " * 12)
        P.check("a long draft moves nothing in the drawing", ev(P, "alice", STAND) == was, (was, ev(P, "alice", STAND)))
        P.fill("alice", "What should Claude do?", "")
        P.click("alice", "Write down a decision")
        time.sleep(0.8)
        P.check("a form opened in the side moves nothing either", ev(P, "alice", STAND) == was, (was, ev(P, "alice", STAND)))
        box = ("(()=>{const a=document.querySelector('#msg').getBoundingClientRect(),t=document.querySelector('#todo')"
               ".getBoundingClientRect();return a.bottom<=innerHeight&&t.bottom<=a.top})()")
        P.check("... and the side ends over the box, which stays in the window", ev(P, "alice", box))
        P.check("... and the whole form, with its button, stands over the box", ev(P, "alice",
                "(()=>{const r=document.querySelector('#todo .ask9').getBoundingClientRect(),t=document.querySelector('#todo')"
                ".getBoundingClientRect();return r.top>=t.top&&r.bottom<=t.bottom})()"))
        P.shot("alice", "side-form")

        P.click("alice", "Hide the side")
        time.sleep(1)
        P.check("the side is hidden, and the box stays", ev(P, "alice", "getComputedStyle(document.querySelector('#todo'))"
                ".visibility==='hidden'&&document.querySelector('#msg').checkVisibility()"))
        P.fill("alice", "What should Claude do?", "RUN: ls -la")
        P.click("alice", "Send to Claude")
        P.see("alice", "Claude waits for an answer", ms=30000)
        P.shot("alice", "side-hidden-asks")
        P.B("reload", "alice")
        P.see("alice", "Claude waits for an answer", ms=30000)
        P.check("it stays hidden after a reload", ev(P, "alice", "!!document.querySelector('#side9b[aria-expanded=false]')"))
        P.click("alice", "Look")
        P.click("alice", "Allow once", ms=20000)
        P.see("alice", "fake reply to: RUN: ls -la", ms=30000)

        P.click("alice", "Hide the side")
        time.sleep(0.5)
        P.click("alice", "End session")
        P.see("alice", "End the live session?")
        P.check("End, pressed with the side hidden, brings the side back with its question", ev(P, "alice",
                "document.querySelector('#endno').checkVisibility({visibilityProperty:true})&&document.activeElement.id==='endno'"))
        P.click("alice", "Keep it")

        at = ev(P, "alice", tabs)
        P.click("alice", "Turn")
        time.sleep(0.6)
        P.check("from a turn, the way back names the session", ev(P, "alice", back) == "Back to api-claude", ev(P, "alice", back))
        P.click("alice", "Back to api-claude")
        time.sleep(0.6)
        P.check("... and goes there", ev(P, "alice", "HUD.pointCtx.here().level") == "session")
        P.click("alice", "Project")
        time.sleep(0.8)
        P.check("the tabs stand where they stood", ev(P, "alice", tabs) == at, (at, ev(P, "alice", tabs)))
        P.click("alice", "Team")
        time.sleep(0.6)
        P.click("alice", "Who may do what")
        time.sleep(0.6)
        P.check("from a screen of the team, back to Team", ev(P, "alice", back) == "Back to Team", ev(P, "alice", back))
        P.click("alice", "Back to Team")
        P.see("alice", "Only you are in")
        P.check("... which is there again", True)
    except (S.Step, Exception) as e:
        P.check("the round ran to its end", False, f"{type(e).__name__}: {e}")
        P.shot("alice", "failed-alice")
    finally:
        P.finish()
    return P


PARTS = {"side": part_side, "again": part_again, "way": part_way, "rule": part_rule, "no": part_no, "old": part_old, "remote": part_remote, "project": part_project}

if __name__ == "__main__":
    want = sys.argv[1:] or list(PARTS)
    done = []
    threads = [threading.Thread(target=lambda n=n: done.append(PARTS[n]())) for n in want]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    res = [r for P in done for r in P.results]
    bad = [f"{P.name}: {n}" for P in done for n, ok in P.results if not ok]
    print(f"{len(res) - len(bad)}/{len(res)} checks passed in {time.time() - S.T0:.0f} s")
    if bad or len(done) < len(want):
        print("Failed:\n  " + "\n  ".join(bad))
        sys.exit(1)
    if os.environ.get("HUDDLE_E2E_KEEP") != "1":
        import shutil
        shutil.rmtree(S.TOP, ignore_errors=True)
