"""Coming back, in a live session of two people, against real daemons (page_story's Part: a HOME and a HUDDLE_HOME of
their own per person, Chromium through page_story_browser.js). alice starts a live Claude Code session from her page
(Huddle's stand-in for Claude Code, as page_live.py), bob joins it from his, and then something goes wrong:

    build && clean python3 tests/e2e/page_back_live.py [part ...]

Each part sets up the same two people and session (the team, the project and bob's rights through the command line,
the session started and joined in the pages), then does its one thing, and checks what each page says, that it is
true, that it comes back by itself or says what to press, that nothing is lost or doubled and that no right stays
longer than it should.
"""
import json, os, re, signal, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
from page_story import BIN, Step, until, text_of, team_cli, checkout

SHOTS = S.SHOTS


def ev(P, who, js):
    return P.B("eval", who, js=js).get("value")


def api(P, who, call):
    return ev(P, who, "(async()=>{try{return await HUD.api.%s}catch(e){return {error:e.message,why:e.why||null}}})()" % call)


def settle(P, w, s=8):
    time.sleep(0.3)
    until(lambda: ev(P, w, "!!(window.HUD&&HUD.settled&&HUD.settled())"), s)


def send(P, who, text, suggest=False):
    P.fill(who, "Suggest something to alice" if suggest else "What should Claude do?", text)
    P.click(who, "Suggest to alice" if suggest else "Send to Claude")


# BACK_SCALE=2: pages drawn at twice the pixels, for the owner's pictures.
SCALE = int(os.environ.get("BACK_SCALE", "1"))


def shot(P, who, what):
    P.shot(who, what)
    return os.path.join(SHOTS, f"{P.name}-{what}.png")


def look(P, who, what):
    """BACK_LOOK=1: the page as it is now at 1440 and at 720, light and dark, for the eye (then back to 1440 light)."""
    if not os.environ.get("BACK_LOOK"):
        return
    for w, dark in ((1440, True), (720, False), (720, True)):
        P.B("size", who, width=w, height=900)
        P.B("dark", who, dark=dark)
        time.sleep(0.8)
        P.shot(who, f"{what}-{w}{'-dark' if dark else ''}")
    P.B("size", who, width=1440, height=900)
    P.B("dark", who, dark=False)
    time.sleep(0.5)


def marks_of(P, who):
    """Who joined, left and drove, as `who`'s Huddle keeps it: (at, kind, person)."""
    import sqlite3
    db = sqlite3.connect(f"file:{os.path.join(P.hh(who), 'history', 'history.db')}?mode=ro", uri=True)
    try:
        return db.execute("SELECT at, kind, person FROM marks ORDER BY at").fetchall()
    finally:
        db.close()


def body(P, who):
    return P.text(who)


def live_pair(P, drive=True, drive_for="1h", after_team=None, join=True, guests=("bob",)):
    """alice's live session with bob in it, both pages open on it. Returns the checkout."""
    team_cli(P)
    if after_team:
        after_team(P)
    P.cli("alice", "setup", "--no-service")
    code = checkout(P, "alice")
    P.cli("alice", "project", "create", "api", "--repo", "acme/api")
    for g in guests:
        P.cli("alice", "project", "add", "api", g)
        if not until(lambda: "api" in P.cli(g, "project"), 30):
            raise Step(f"{g} is not in api: " + P.cli(g, "project"))
        for right in ("watch-full",) + (("drive",) if drive else ()):
            out = P.in_terminal("alice", "grant", g, right, "--project", "api", "--for", drive_for if right == "drive" else "1h")
            if f"Gave {g}" not in out:
                raise Step(f"alice could not give {g} {right}: " + out[-400:])
    P.open_huddle("alice", scale=SCALE)
    P.click("alice", "Start a session", ms=30000)
    P.click("alice", "a folder")
    P.fill("alice", "Another folder, as its full path", code)
    P.click("alice", "Check it")
    P.click("alice", "Start in ~/code/api")  # it starts (Huddle's window first)
    w = P.confirm("alice")
    if "code/api" not in w:
        raise Step("Huddle's window for the new session does not name its folder: " + w[:400])
    P.see("alice", "You drive", ms=60000)
    P.click("alice", "Open")
    send(P, "alice", "Say hello")
    P.see("alice", "fake reply to: Say hello", ms=30000)
    if not join:
        settle(P, "alice")
        return code
    P.open_huddle("bob", scale=SCALE)
    P.click("bob", "Join", ms=30000)
    P.click("bob", "Open", ms=30000)
    P.see("bob", "fake reply to: Say hello", ms=30000)
    settle(P, "alice")
    settle(P, "bob")
    return code


def part_look():
    P = S.Part("look", {"alice": "mbp", "bob": "xps"})
    try:
        live_pair(P)
        shot(P, "alice", "a")
        shot(P, "bob", "b")
        print("ALICE:\n", body(P, "alice")[:3000])
        print("BOB:\n", body(P, "bob")[:3000])
    except Exception as e:
        P.check("the part went through", False, repr(e)[:800])
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def observe(P, tag, who=("alice", "bob"), n=900):
    for w in who:
        shot(P, w, f"{tag}-{w}")
        t = body(P, w)
        le = ev(P, w, "(async()=>{const s=HUD.nav.shown();if(!s)return null;let r=null;try{r=(await HUD.api.view(0)).ready[s]}catch(e){}return [HUD.core.liveEnd(s),r]})()")
        print(f"--- {P.name} {tag} {w} [{time.strftime('%H:%M:%S')}] liveEnd={le}:\n" + t[:n], flush=True)


def not_ended_by_her(P, how):
    """bob's page says the live session ended, and not that alice ended it: she did not."""
    t = body(P, "bob")
    P.check(f"bob reads that the live session ended, not that alice ended it ({how})",
            "alice ended this session" not in t and "alice ended it" not in t and ("ended" in t or "stopped" in t or "Lost connection to alice\u2019s machine" in t),
            t[:1200])


def claude_pids(P, code):
    out = []
    for p in os.listdir("/proc"):
        if p.isdigit() and "fake-claude-stream" in text_of(f"/proc/{p}/cmdline").replace("\0", " "):
            try:
                if os.readlink(f"/proc/{p}/cwd") == code:
                    out.append(int(p))
            except OSError:
                pass
    return out


def run(name, people, body_, kind=None):
    P = (kind or S.Part)(name, people)
    try:
        body_(P)
    except Exception as e:
        P.check("the part went through", False, repr(e)[:1500])
        for w in P.opened:
            try:
                P.shot(w, f"failed-{w}")
                print(f"--- failed {w}:\n{P.text(w)[:1500]}", flush=True)
            except Exception:
                pass
    finally:
        P.finish()
    return P


def part_hoststop():
    def go(P):
        live_pair(P)
        said = P.cli("alice", "stop")
        P.check("huddle stop says who starts it again", "when a connected agent needs it" in said, said)
        time.sleep(4)
        observe(P, "stopped4")
        time.sleep(25)
        observe(P, "stopped30")
        # the live Claude Code it closed does not start it again on its way out
        a = body(P, "alice")
        P.check("alice's Huddle stays stopped after huddle stop", "Huddle on this machine has stopped" in a
                and "Huddle is back" not in a.replace("when Huddle is back", "") and "Go live again" not in a, a[:800])
        not_ended_by_her(P, "her Huddle was stopped")
        back_at = time.time() * 1000
        P.cli("alice", "team")
        time.sleep(12)
        observe(P, "started")
        time.sleep(20)
        observe(P, "started30")
        # she goes live again: her record has bob leave when her Huddle stopped, not when it started again
        P.click("alice", "Go live again")
        code = P.code_shown("alice")
        P.answer_window("alice", code)
        P.see("alice", "Send to Claude", ms=60000)
        time.sleep(2)
        left = [(at, p) for at, k, p in marks_of(P, "alice") if k == "left"]
        print("alice's leaves, s after she started again:", [(round((at - back_at) / 1000), p) for at, p in left], flush=True)
        P.check("alice's record has bob leave when her Huddle stopped, not when it started again",
                any(p == "bob" for at, p in left) and all(at < back_at - 20000 for at, p in left if p == "bob"), left)
    return run("hoststop", {"alice": "mbp", "bob": "xps"}, go)


def part_hostkill():
    def go(P):
        code = live_pair(P)
        send(P, "alice", "Think\nSLEEP: 6000")
        time.sleep(1.5)
        os.kill(P.pid("alice"), signal.SIGKILL)
        time.sleep(4)
        observe(P, "killed4")
        time.sleep(25)
        observe(P, "killed30")
        not_ended_by_her(P, "her Huddle was killed")
        print("claude left:", claude_pids(P, code), flush=True)
        P.cli("alice", "team")
        time.sleep(12)
        observe(P, "started")
        time.sleep(20)
        observe(P, "started30")
    return run("hostkill", {"alice": "mbp", "bob": "xps"}, go)


def part_guestkill():
    def go(P):
        live_pair(P)
        P.fill("bob", "Suggest something to alice", "Unsent words of bob")
        os.kill(P.pid("bob"), signal.SIGKILL)
        time.sleep(4)
        observe(P, "killed4")
        time.sleep(30)
        observe(P, "killed35")
        back_at = time.time() * 1000
        P.cli("bob", "team")
        time.sleep(12)
        observe(P, "started")
        time.sleep(20)
        observe(P, "started30")
        # bob's own record: if it says he left, he left when his Huddle stopped, not 35 s later when it started again
        marks = marks_of(P, "bob")
        print("bob's marks:", [(round((at - back_at) / 1000), k, p) for at, k, p in marks], flush=True)
        P.check("bob's record does not have him leave when his Huddle started again",
                all(at < back_at - 20000 for at, k, p in marks if k == "left" and p == "bob"), marks)
    return run("guestkill", {"alice": "mbp", "bob": "xps"}, go)


def part_crash():
    def go(P):
        code = live_pair(P)
        send(P, "alice", "Think a while\nSLEEP: 8000")
        time.sleep(2)
        pids = claude_pids(P, code)
        print("claude pids:", pids, flush=True)
        for p in pids:
            os.kill(p, signal.SIGKILL)
        time.sleep(3)
        observe(P, "crashed3", n=1500)
        time.sleep(15)
        observe(P, "crashed18", n=1500)
        b, tells = body(P, "bob"), [ev(P, w, "document.getElementById('tell')?.textContent||''") for w in ("alice", "bob")]
        P.check("bob is not offered to follow a session whose Claude Code stopped", "Follow it" not in b, b[:1500])
        P.check("neither page says Claude finished a turn that was cut", not any("finished" in t for t in tells), tells)
    return run("crash", {"alice": "mbp", "bob": "xps"}, go)


def let_drive(P):
    """alice lets bob drive and bob takes it. Huddle's window asks once per person and session (wheel.py checks that), so
    a later time, unless Huddle restarted, no code comes and the offer goes at once."""
    P.click("alice", "Let drive", ms=30000)
    code = P.code_shown("alice", ms=6000)
    if code:
        P.answer_window("alice", code)
    P.take_wheel("bob")
    time.sleep(1)


def part_nowin():
    def go(P):
        team_cli(P)
        P.cli("alice", "setup", "--no-service")
        code = checkout(P, "alice")
        P.cli("alice", "project", "create", "api", "--repo", "acme/api")
        P.cli("alice", "stop")
        env0 = P.env
        def env(who):
            e = env0(who)
            if who == "alice":
                e.pop("HUDDLE_CONFIRM_BIN", None)
                e["DISPLAY"] = ":77"
            return e
        P.env = env
        P.open_huddle("alice", scale=SCALE)
        P.click("alice", "Start a session", ms=30000)
        P.click("alice", "a folder")
        P.fill("alice", "Another folder, as its full path", code)
        P.click("alice", "Check it")
        P.click("alice", "Start in ~/code/api")
        time.sleep(2)
        observe(P, "start", ("alice",), 2500)
        P.check("Start it cannot be pressed, and the page says why once",
                ev(P, "alice", "document.querySelector('#nw9')?.innerText||''").startswith("Huddle can\u2019t open its confirmation dialog"),
                body(P, "alice")[:1500])
        P.says_true("alice", "no window")
    return run("nowin", {"alice": "mbp", "bob": "xps"}, go)


def part_fourth():
    def go(P):
        live_pair(P)
        for i in range(3):
            P.click("alice", "Let drive", ms=30000)
            c = P.code_shown("alice")
            P.answer_window("alice", "ZZZZ" if c != "ZZZZ" else "YYYY")
            time.sleep(2)
            observe(P, f"wrong{i}", ("alice",), 1500)
        P.click("alice", "Let drive", ms=30000)
        time.sleep(2)
        observe(P, "fourth", n=2500)
        P.says_true("alice", "fourth")
    return run("fourth", {"alice": "mbp", "bob": "xps"}, go)


def part_runout():
    def go(P):
        t0 = time.time()
        live_pair(P, drive_for="2m")
        let_drive(P)
        send(P, "bob", "Think long\nSLEEP: 90000")
        time.sleep(3)
        observe(P, "driving")
        left = 125 - (time.time() - t0)
        print("grant ends in about", round(left), "s", flush=True)
        time.sleep(max(0, left))
        observe(P, "ran-out")
        time.sleep(10)
        observe(P, "ran-out10", n=2000)
        P.says_true("bob", "ran out")
    return run("runout", {"alice": "mbp", "bob": "xps"}, go)


def part_removed():
    def go(P):
        live_pair(P)
        let_drive(P)
        P.fill("bob", "What should Claude do?", "Unsent words of bob")
        # the first read of the team after the removal is one made a moment before it: it must be read once more
        ev(P, "alice", "(async()=>{const f=window.fetch,at=u=>String(u?.url||u);let was=null;window.fetch=async(...a)=>{const r=await f(...a);"
                       "if(!/\\/api\\/people/.test(at(a[0]))||!r.ok)return r;const t=await r.clone().text(),has=(t.match(/active.{0,3}:true/g)||[]).length>1;"
                       "if(has)was=t;else if(was&&!window.__late){window.__late=1;/* what a removal always brings after it: Huddle says something changed */HUD.core.refetch(300);return new Response(was,{status:200,headers:r.headers})}return r};await HUD.api.people();return was?1:0})()")
        out = P.in_terminal("alice", "remove", "bob")
        print("remove:", out[-300:], flush=True)
        time.sleep(4)
        observe(P, "removed4", n=2000)
        time.sleep(15)
        observe(P, "removed20", n=2000)
        print("alice grants:", P.cli("alice", "grants"), flush=True)
        a = body(P, "alice")
        P.check("alice reads that bob was taken out of the team, not that he left or that a right ended",
                "bob was taken out of acme" in a and "taken out" in a and "bob\nleft" not in a
                and "right to drive ended" not in a, a[:2000])
        b = body(P, "bob")
        P.check("bob's page says his computer is out of acme and keeps what he wrote",
                "was removed from acme" in b and "Unsent words of bob" in b, b[:1500])
        tab(P, "alice", "Project")
        time.sleep(3)
        observe(P, "removed-project", ("alice",), 2500)
        look(P, "alice", "removed-project")
        a = body(P, "alice")
        P.check("the page read the team a moment before the removal, and once more after", ev(P, "alice", "window.__late") == 1)
        P.check("alice's Project day no longer counts bob among the people who may join (he is out of acme)",
                "bob away" not in a and "so that bob can join" not in a and "bob may watch" not in a
                and "bob can drive" not in a, a[:2500])
        P.says_true("alice", "removed")
        P.says_true("bob", "removed")
    return run("removed", {"alice": "mbp", "bob": "xps"}, go)


SLOW = ("(()=>{const f=window.fetch;window.fetch=async(...a)=>{const r=await f(...a);if(/\\/api\\/(act|guest\\/suggest)$/.test(String(a[0]?.url||a[0])))"
        "await new Promise(k=>setTimeout(k,window.__slow||0));return r};return 1})()")


def part_typeon():
    """What a person writes while Huddle still answers their last send stays in its box, and goes when it is sent."""
    def go(P):
        live_pair(P, drive=False)
        for w in ("alice", "bob"):
            ev(P, w, SLOW + ";window.__slow=2500")
        val = lambda w: ev(P, w, "document.querySelector('#msg').value")
        for w, label, to in (("alice", "What should Claude do?", "Send to Claude"), ("bob", "Suggest something to alice", "Suggest to alice")):
            P.fill(w, label, f"First of {w}")
            P.click(w, to)
            P.fill(w, label, f"Second of {w}")
            time.sleep(4)
            P.check(f"{w} wrote something else before the send was answered: it is still there", val(w) == f"Second of {w}", val(w))
            P.click(w, to)
            time.sleep(4)
            P.check(f"... and once sent it leaves the box", val(w) == "", val(w))
        P.fill("alice", "What should Claude do?", "Third of alice")
        P.click("alice", "Send to Claude")
        ev(P, "alice", "(()=>{const t=document.querySelector('#msg');t.focus();t.setSelectionRange(1e6,1e6);document.execCommand('insertText',false,' and more');return 1})()")
        time.sleep(4)
        P.check("words added after what was sent stay, and what was sent goes", val("alice") == "and more", val("alice"))
        P.do("alice", "reload")
        P.see("alice", "Send to Claude", ms=30000)
        time.sleep(2)
        P.check("... and are there after a reload", val("alice") == "and more", val("alice"))
        P.see("bob", "First of alice", ms=20000)
        t = body(P, "alice")
        P.check("Claude got each of alice's prompts, bob's two suggestions wait for her",
                all(x in t for x in ("First of alice", "Second of alice", "Third of alice", "First of bob", "Second of bob")), t[:1500])
    return run("typeon", {"alice": "mbp", "bob": "xps"}, go)


def part_caret():
    """The page draws itself again often while Claude works: whoever edits the middle of their words keeps their place."""
    def go(P):
        live_pair(P, drive=False)
        for w, label in (("alice", "What should Claude do?"), ("bob", "Suggest something to alice")):
            P.fill(w, label, "Read the notes and the tests")
            ev(P, w, "(()=>{const t=document.querySelector('#msg');t.focus();t.setSelectionRange(5,8);return 1})()")
            ev(P, w, "(async()=>{for(let i=0;i<3;i++){HUD.core.redraw();await new Promise(k=>setTimeout(k,120))}return 1})()")
            at = ev(P, w, "[document.querySelector('#msg').selectionStart,document.querySelector('#msg').selectionEnd,document.activeElement.id]")
            P.check(f"{w}'s choice of a word outlives a redraw", at == [5, 8, "msg"], at)
            for ch in "both ":
                P.do(w, "press", key="Space" if ch == " " else ch)
                ev(P, w, "(async()=>{HUD.core.redraw();await new Promise(k=>setTimeout(k,60));return 1})()")
            v = ev(P, w, "document.querySelector('#msg').value")
            P.check(f"{w} types over it, letter by letter through redraws, where it stood", v == "Read both  notes and the tests", v)
    return run("caret", {"alice": "mbp", "bob": "xps"}, go)


BOXES = """(async()=>{const vis=e=>e.checkVisibility?.()!==false&&!e.disabled&&!e.readOnly,name=e=>e.getAttribute('aria-label')||(e.labels?.[0]?.textContent||'').trim()||e.placeholder||e.id;
 const all=()=>[...document.querySelectorAll('textarea,input:not([type]),input[type=text],input[type=search]')].filter(vis),out=[];
 for(const nm of all().map(name)){const e=all().find(x=>name(x)===nm);if(!e)continue;const was=e.value;e.focus();e.select();document.execCommand('insertText',false,'one two three');e.setSelectionRange(4,7);
  for(let i=0;i<3;i++){HUD.core.redraw();await new Promise(k=>setTimeout(k,90))}HUD.core.refetch(0);await new Promise(k=>setTimeout(k,700));
  const a=document.activeElement,ok=name(a)===nm&&a.value==='one two three'&&a.selectionStart===4&&a.selectionEnd===7;
  out.push([nm,ok,ok?'':`focus ${a.tagName} ${name(a)||''}; value ${JSON.stringify(a.value??all().find(x=>name(x)===nm)?.value??null)}; at ${a.selectionStart},${a.selectionEnd}`]);
  const z=all().find(x=>name(x)===nm);if(z){z.focus();z.select();document.execCommand('insertText',false,was)||(z.value=was,z.dispatchEvent(new Event('input',{bubbles:true})))}}
 return out})()"""


def part_boxes():
    """Every box a person can write in, on every screen reached here, keeps their words, the focus and the cursor through a redraw."""
    def go(P):
        live_pair(P)
        seen = set()

        def sweep(w, where):
            time.sleep(1.2)
            for nm, ok, why in ev(P, w, BOXES) or []:
                seen.add(nm)
                P.check(f"{w}, {where}: \"{nm}\" keeps words, focus and cursor", ok, why)

        def opens(w, *names):
            for n in names:
                P.click(w, n, ms=8000)
        send(P, "bob", "A thought of bob", suggest=True)
        P.see("alice", "A thought of bob", ms=20000)
        sweep("alice", "session")
        for link in ("Reply to bob", "Record a decision", "Invite someone", "Message bob"):
            try:
                P.click("alice", link, ms=6000)
            except S.Step as e:
                P.check(f"alice can press {link}", False, str(e)[:200])
                continue
            sweep("alice", link)
            P.do("alice", "press", key="Escape")
            tab(P, "alice", "Session")
        for w in ("alice", "bob"):
            for t in ("Team", "Project"):
                tab(P, w, t)
                sweep(w, t)
        P.click("alice", "Session", within="Navigation", withinRole="navigation")
        send(P, "alice", "RUN: ls src")
        P.see("alice", "Deny", ms=20000)
        sweep("bob", "Project while a request waits")
        tab(P, "bob", "Session")
        P.click("bob", "Add a note for alice", ms=8000)
        sweep("bob", "a request")
        P.click("alice", "Add reason", ms=8000)
        sweep("alice", "Add reason")
        for w in ("alice", "bob"):
            P.click(w, "Team", within="Navigation", withinRole="navigation")
            P.click(w, "This machine", ms=8000)
            sweep(w, "This machine")
        print("boxes:", sorted(seen), flush=True)
        P.check("the sweep met at least seven boxes", len(seen) >= 7, sorted(seen))
    return run("boxes", {"alice": "mbp", "bob": "xps"}, go)


def part_codereload():
    """The page is loaded again while Huddle's window stands open: it still shows the code that window asks for."""
    def go(P):
        live_pair(P)
        P.click("alice", "Let drive", ms=30000)
        code = P.code_shown("alice")
        P.do("alice", "reload")
        P.see("alice", "End session", ms=20000)
        time.sleep(2)
        again = P.code_shown("alice", ms=8000)
        P.check("after a reload the page shows the same code", code and again == code, (code, again))
        look(P, "alice", "codereload")
        P.answer_window("alice", code)
        P.take_wheel("bob")
        P.check("... and typed into the window it does what was asked: bob drives", True)
        P.check("... and the code is gone from the page", S.until(lambda: code not in body(P, "alice"), 10), body(P, "alice")[:600])
        P.do("alice", "reload")
        P.see("alice", "End session", ms=20000)
        time.sleep(2)
        P.check("a later reload brings no old code back", code not in body(P, "alice"))
    return run("codereload", {"alice": "mbp", "bob": "xps"}, go)


def part_heldprompt():
    """alice hands the wheel over while Claude works, with a prompt of hers still to go: the page says when it goes, and it does.
    (A session written together with an older Huddle: her prompt goes next in the one queue.)"""
    def go(P):
        live_pair(P)
        send(P, "alice", "RUN: echo one")
        P.see("alice", "Deny", ms=20000)
        P.fill("alice", "What should Claude do?", "Then look at the tests")
        P.click("alice", "Send to Claude")
        P.see("alice", "Queued next for Claude", ms=10000)
        P.check("while alice drives it goes next", True)
        P.click("alice", "Let drive")
        P.answer_window("alice", P.code_shown("alice"))
        P.see("bob", "offers you the wheel", ms=20000)
        P.click("bob", "Take it")
        P.see("alice", "bob takes the wheel when this turn ends.", ms=15000)
        # (bob's Huddle here is older: alice's session is written together, so her prompt is not held for the wheel.
        # It stays in the one queue and goes next, as DESIGN.md "Older guests, and a mixed session" says, and the
        # page says so; it never claims to wait for a wheel it does not wait for)
        t = body(P, "alice")
        P.check("bob is to drive: her prompt is said to go next, as it does", "Queued next for Claude" in t
                and "Queued until you\u2019re driving again" not in t and "Then look at the tests" in t, t[:900])
        P.click("alice", "Allow once")
        P.see("bob", "Send to Claude", ms=30000)
        P.see("alice", "fake reply to: Then look at the tests", ms=20000)
        P.shot("alice", "heldprompt")
        P.check("it went in while bob drives, and nothing says it waits", "Queued until you\u2019re driving again" not in body(P, "alice")
                and "bob" in " ".join(body(P, "alice").split()))
        P.click("alice", "Take back")
        P.check("she takes the wheel back", S.until(lambda: "Send to Claude" not in body(P, "bob"), 20), body(P, "bob")[:600])
    return run("heldprompt", {"alice": "mbp", "bob": "xps"}, go)


def part_answerseen():
    """alice has a long draft in her box when Claude asks her something: both answers stay in the window, without scrolling."""
    LONG = "read the tests again and say what fails " * 14
    AT = ("(()=>{const r=q=>{const e=document.querySelector(q);if(!e)return null;const b=e.getBoundingClientRect();return [Math.round(b.top),Math.round(b.bottom)]};"
          "const m=document.querySelector('#msg');return {off:Math.round(m.scrollTop%parseFloat(getComputedStyle(m).lineHeight)),win:innerHeight,box:r('#msg'),stop:r('#stop'),cmd:r('#stop .cmd'),yes:r('#yes'),no:r('#no'),scroll:scrollY}})()")
    def go(P):
        live_pair(P)
        for n, cmd in enumerate(("RUN: echo one", "RUN: echo one" + " and more of it" * 12)):
            P.do("alice", "size", width=1440, height=900)
            send(P, "alice", cmd)
            P.see("alice", "Deny", ms=20000)
            P.fill("alice", "What should Claude do?", LONG)
            for w, h in ((1440, 900), (1440, 760), (1100, 760), (1280, 720), (1280, 640), (720, 900)):
                P.do("alice", "size", width=w, height=h)
                time.sleep(2)
                a = P.do("alice", "eval", js=AT)
                P.shot("alice", f"answerseen-{n}-{w}-{h}")
                P.check(f"{'a long' if n else 'a short'} command at {w} by {h}: both answers are in the window",
                        a["yes"] and a["no"] and a["yes"][0] >= 0 and max(a["yes"][1], a["no"][1]) <= a["win"], a)
            P.check("the draft rests on a whole line", a["off"] in (0, 1, 21, 25), a)
            P.do("alice", "size", width=1440, height=900)
            time.sleep(1)
            P.click("alice", "Deny")
            P.gone("alice", "Deny", ms=20000) if hasattr(P, "gone") else time.sleep(3)
            P.check("her draft is whole", P.do("alice", "eval", js="document.querySelector('#msg').value") == LONG)
    return run("answerseen", {"alice": "mbp", "bob": "xps"}, go)


def part_sentback():
    """A busy computer: the save of what alice typed arrives after her send has cleared it. Loaded again, her box is empty:
    what was sent does not come back to be sent twice."""
    LATE = ("(()=>{const f=window.fetch;window.fetch=(u,o)=>String(u).endsWith('/api/drafts')&&o?.body&&JSON.parse(o.body).text"
            "?new Promise(r=>setTimeout(r,2500)).then(()=>f(u,o)):f(u,o);return 1})()")
    def go(P):
        live_pair(P)
        P.do("alice", "eval", js=LATE)
        P.fill("alice", "What should Claude do?", "Read the retry code")
        time.sleep(1)  # (saved 0.6 s after the last key: now on its way)
        P.click("alice", "Send to Claude")
        P.see("alice", "fake reply to: Read the retry code", ms=20000)
        time.sleep(3.5)
        P.do("alice", "reload")
        P.see("alice", "Send to Claude", ms=20000)
        time.sleep(1.5)
        v = P.do("alice", "eval", js="document.querySelector('#msg').value")
        P.check("what was sent is not back in the box", v == "", v)
        P.fill("alice", "What should Claude do?", "And the tests")
        time.sleep(4)
        P.do("alice", "reload")
        P.see("alice", "Send to Claude", ms=20000)
        time.sleep(1.5)
        v = P.do("alice", "eval", js="document.querySelector('#msg').value")
        P.check("what was not sent is", v == "And the tests", v)
    return run("sentback", {"alice": "mbp", "bob": "xps"}, go)


def part_saidonce():
    """What happens once and waits for nothing is told once to a screen reader, also when bob loads his page again before it
    was said, or his page missed it: alice sets three suggestions of his aside, each with her reason."""
    SAID = "(()=>{const t=document.getElementById('tell');window.L9=[];new MutationObserver(()=>{t.textContent&&L9.push(t.textContent)}).observe(t,{childList:true,characterData:true,subtree:true});return 1})()"

    def go(P):
        live_pair(P, drive=False)
        for w in ("The names are too long", "Cache the lexer", "Drop the old flag"):
            send(P, "bob", w, suggest=True)
            until(lambda: w in P.text("alice"), 15)
        ev(P, "bob", "HUD.nav.place('team');1")
        codes = until(lambda: (lambda l: l if len(l) == 3 else None)(ev(P, "alice", "[...document.querySelectorAll('[data-k^=\"sg:\"][data-k$=\":down\"]')].map(b=>b.dataset.k.split(':')[1])")), 15) or []
        why = ["They are short now.", "It is cached already.", "The flag stays a week."]

        def aside(n):
            r = api(P, "alice", "act(HUD.nav.shown(),{act:'dismiss',code:%s,why:%s})" % (json.dumps(codes[n]), json.dumps(why[n])))
            if not r or r.get("error"):
                raise Step(f"alice could not set it aside: {r}")
            return until(lambda: any(why[n] in (t.get("body") or "") for t in api(P, "bob", "foryou(0)").get("new", [])), 10)
        time.sleep(5)  # (the line before is said: the first of these comes at once, the second waits five seconds for it)
        ev(P, "bob", SAID)
        told = aside(0) and until(lambda: any(why[0] in l for l in ev(P, "bob", "L9")), 10)
        P.check("bob hears what became of his suggestion", told, ev(P, "bob", "L9"))
        aside(1)
        P.check("the second is not said yet as he loads his page again", not any(why[1] in l for l in ev(P, "bob", "L9")), ev(P, "bob", "L9"))
        P.do("bob", "reload")
        ev(P, "bob", SAID)
        P.check("loaded again, it is said", until(lambda: any(why[1] in l for l in ev(P, "bob", "L9")), 12), ev(P, "bob", "L9"))
        # (his link to Huddle breaks as the third comes: the page is not told it)
        ev(P, "bob", "(()=>{const g=HUD.told.got;let n=1;HUD.told.got=m=>{if((m.new||[]).length&&n-->0)return;g(m)};return 1})()")
        aside(2)
        time.sleep(1)
        ev(P, "bob", "HUD.api.foryou(1e15).then(r=>HUD.told.got(r)),1")
        P.check("what came while the link was broken is said", until(lambda: any(why[2] in l for l in ev(P, "bob", "L9")), 12), ev(P, "bob", "L9"))
        time.sleep(6)
        L = ev(P, "bob", "L9")
        P.check("each once, and the first not again", [sum(w in l for l in L) for w in why] == [0, 1, 1], L)
    return run("saidonce", {"alice": "mbp", "bob": "xps"}, go)


def part_cutallow():
    """A long command waits while bob drives; alice's page, half a screen wide with a long draft, is loaded again: whenever the
    command is cut, Allow once waits until its end was seen."""
    LONG = "read the tests again and say what fails " * 9
    CUT = ("(()=>{const c=document.querySelector('#stop .cmd'),y=document.querySelector('#yes');if(!c||!y)return null;const b=y.getBoundingClientRect(),n=document.querySelector('#no').getBoundingClientRect();"
           "return {cut:c.scrollHeight>c.clientHeight+6,open:!y.disabled,yes:y.textContent,in:n.bottom<=innerHeight&&b.bottom<=innerHeight,win:innerHeight,no:Math.round(n.bottom)}})()")
    def go(P):
        live_pair(P)
        P.click("alice", "Let drive")
        P.answer_window("alice", P.code_shown("alice"))
        P.see("bob", "offers you the wheel", ms=20000)
        P.click("bob", "Take it")
        P.see("bob", "Send to Claude", ms=20000)
        send(P, "bob", "RUN: echo one" + " and more of it" * 24)
        P.see("alice", "Deny", ms=20000)
        P.fill("alice", "What should Claude do?", LONG)
        time.sleep(1.5)
        for w, h in ((720, 900), (1100, 760), (1280, 640), (1440, 900)):
            P.do("alice", "size", width=w, height=h)
            P.do("alice", "reload")
            seen, bad = [], None
            for _ in range(24):  # (as it comes in, and once it stands)
                time.sleep(0.25)
                a = P.do("alice", "eval", js=CUT)
                if a:
                    seen.append(a)
                    if a["cut"] and a["open"]:
                        bad = bad or a
            P.shot("alice", f"cutallow-{w}")
            P.check(f"at {w} by {h}, loaded again: a command that is cut cannot be allowed", bool(seen) and not bad, bad or seen[-1:])
            P.check(f"at {w} by {h}: both answers are in the window", bool(seen) and seen[-1]["in"], seen[-1:])
        P.do("alice", "eval", js="(()=>{const c=document.querySelector('#stop .cmd');c.scrollTop=c.scrollHeight;return 1})()")
        time.sleep(1)
        a = P.do("alice", "eval", js=CUT)
        P.check("read to its end, it can be allowed", a and a["open"] and a["yes"] == "Allow once", a)
        P.click("alice", "Deny")
        P.check("and one press on Do not allow is enough", S.until(lambda: not P.do("alice", "eval", js="!!document.querySelector('#stop #yes')"), 10))
    return run("cutallow", {"alice": "mbp", "bob": "xps"}, go)


def part_slowreload():
    """bob reloads his page on a busy computer (it comes back after five seconds): he never left. He closes it: he did."""
    def go(P):
        live_pair(P)
        P.do("bob", "reload", slow=5000, ms=20000)
        P.see("bob", "Suggest", ms=20000)
        t = body(P, "bob")
        P.check("bob's page came back as it was: he is in the session", "You left" not in t and "Join again" not in t, t[:600])
        t = body(P, "alice")
        P.check("alice's page still has him in it", "bob follows" in " ".join(t.split()), t[:600])
        t0 = time.time()
        P.do("bob", "eval", js="setTimeout(()=>location.href='about:blank',0),1")  # (as closing its tab does)
        S.until(lambda: "bob follows" not in " ".join(body(P, "alice").split()), 12)
        P.check("he closes the page: alice sees that he left within five seconds", time.time() - t0 < 5, f"{time.time() - t0:.1f} s; {body(P, 'alice')[:900]}")
    return run("slowreload", {"alice": "mbp", "bob": "xps"}, go)


def part_twicereload():
    """bob drives and reloads his page twice, the second time before, while and after the first comes back: he still drives."""
    def go(P):
        live_pair(P)
        let_drive(P)
        for gap in (0, 0.05, 0.15, 0.3, 0.6, 1, 2):
            for _ in range(2):
                try:
                    P.do("bob", "eval", js=f"setTimeout(()=>location.reload(),{int(gap * 1000) + 30}),1")
                except S.Step as e:  # (asked while the page of the reload before was just going: that one counts)
                    if "context was destroyed" not in str(e):
                        raise
                time.sleep(gap + 0.1)
            try:
                P.do("bob", "reload")
            except S.Step as e:  # (the page's own reload took this one's place: reloaded all the same)
                if "ERR_ABORTED" not in str(e) and "Not attached to an active page" not in str(e):
                    raise
            ok = S.until(lambda: "Send to Claude" in body(P, "bob"), 20)
            time.sleep(4)  # (a page taken for closed is let go of within three seconds)
            t = body(P, "bob")
            P.check(f"reloaded three times, {gap} s apart: he is in it and drives", ok and "Send to Claude" in t and "bob drives" in " ".join(body(P, "alice").split()), t[:500])
            if "Send to Claude" not in t:
                P.shot("bob", f"twicereload-{gap}")
                break
    return run("twicereload", {"alice": "mbp", "bob": "xps"}, go)


def part_boxstays():
    """bob loads his page again and types at once, while it still comes in: the box grows for his words and never falls back,
    so the buttons under it do not jump."""
    LONG = "read the tests again and say what fails " * 15  # (six lines and more in the box under the drawing)
    WATCH = ("new Promise(res=>{const H=[],t0=performance.now();let typed=0;const g=()=>{const n=performance.now(),t=document.querySelector('#msg'),s=document.querySelector('#send');"
             "if(t&&!typed&&n>%d){typed=1;t.focus();t.select();document.execCommand('insertText',false,%s)}"
             "if(typed&&t)H.push([Math.round(n),t.offsetHeight,Math.round(s.getBoundingClientRect().top)]);if(n-t0<2500)requestAnimationFrame(g);else res(H)};g()})")
    def go(P):
        live_pair(P)
        let_drive(P)
        P.do("bob", "size", width=1440, height=900)
        for d in (100, 250, 400, 550, 700, 900):
            P.do("bob", "reload")
            H = P.do("bob", "eval", js=WATCH % (d, json.dumps(LONG)))
            fell = [(a, b) for a, b in zip(H, H[1:]) if b[1] < a[1] - 8 or b[2] < a[2] - 8]
            P.check(f"typed {d} ms after a reload: the box grows and does not fall back", H and H[-1][1] > 150 and not fell, (fell[:3], H[-1:]))
            P.do("bob", "eval", js="(()=>{const t=document.querySelector('#msg');t.focus();t.select();document.execCommand('delete');return 1})()")
            time.sleep(1.5)
    return run("boxstays", {"alice": "mbp", "bob": "xps"}, go)


def part_slidepress():
    """bob drives. "Give back" stands in the side and Send at the box's foot: whatever is written, neither moves, so a press
    meant for one never lands on the other. A press on Give back counts, also right after he scrolled."""
    def go(P):
        live_pair(P)
        let_drive(P)
        mid = lambda q: P.do("bob", "eval", js=f"(()=>{{const b=document.querySelector('{q}').getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]}})()")
        put = lambda n: P.do("bob", "eval", js=f"(()=>{{const t=document.querySelector('#msg');t.focus();t.select();document.execCommand('insertText',false,Array.from({{length:{n}}},()=>'line').join('\\n'));return 1}})()")
        drives = lambda: "bob drives" in " ".join(body(P, "alice").split())
        P.do("bob", "size", width=1440, height=700)
        time.sleep(1)
        at = [(mid("#send"), mid("#give"))]
        for n in (9, 5, 2, 9, 1):
            put(n)
            time.sleep(0.6)
            at.append((mid("#send"), mid("#give")))
        near = lambda a, b: abs(a[0] - b[0]) < 1 and abs(a[1] - b[1]) < 1
        P.check("however much is written, Send and Give back stand where they stood",
                all(near(a[0], at[0][0]) and near(a[1], at[0][1]) for a in at), at)
        P.check("... and far from each other", abs(at[0][0][1] - at[0][1][1]) > 100, at[0])
        put(9)
        P.do("bob", "mouse", x=at[0][0][0], y=at[0][0][1])
        time.sleep(2)
        P.check("a press on Send does not give the wheel back", drives(), body(P, "bob")[:500])
        P.do("bob", "eval", js="scrollTo(0,60),1")
        time.sleep(0.05)
        x, y = mid("#give")
        P.do("bob", "mouse", x=x, y=y)
        P.check("pressed where it stands, right after a scroll, it does", S.until(lambda: not drives(), 10), body(P, "bob")[:500])
    return run("slidepress", {"alice": "mbp", "bob": "xps"}, go)


def reload_soon(P, who):
    """The page loads itself again in a moment. Asked while it was just going from the one before, that one counts.
    Not before the page's first script ran (it takes the form out of the address): from there a script's reload would send the
    form again, which the page's policy stops, and no reload of a person's goes that way."""
    try:
        P.do(who, "eval", js="setTimeout(()=>{if(document.scripts.length>2||document.querySelector('form#f'))location.reload()},30),1")
    except S.Step as e:
        if "context was destroyed" not in str(e):
            raise


def part_heirless():
    """bob's browser crashes while he drives; he opens Huddle again and is back in. Half a minute after the crash Huddle lets go
    of the crashed page: that this happens while the new page is being loaded again takes nothing from him."""
    def go(P):
        live_pair(P)
        let_drive(P)
        P.do("bob", "close")
        t0 = time.time()
        P.open_huddle("bob")
        if not S.until(lambda: "Send to Claude" in body(P, "bob"), 10):
            P.click("bob", "Open")
        P.see("bob", "Send to Claude", ms=20000)
        time.sleep(max(0, 25 - (time.time() - t0)))
        n = 0
        while time.time() - t0 < 36:
            reload_soon(P, "bob")
            time.sleep(0.35)
            n += 1
        time.sleep(5)
        t = body(P, "bob")
        P.check(f"loaded again {n} times as the crashed page is let go of: he drives", "Send to Claude" in t and "bob drives" in " ".join(body(P, "alice").split()), t[:500])
        P.do("alice", "close")  # (the same for the host: her session goes on for both)
        t0 = time.time()
        P.open_huddle("alice")
        time.sleep(max(0, 25 - (time.time() - t0)))
        while time.time() - t0 < 36:
            reload_soon(P, "alice")
            time.sleep(0.35)
        time.sleep(5)
        t = body(P, "bob")
        P.check("the same with the host's page: the session goes on for bob", "alice’s computer" in t and ("Suggest" in t or "Send to Claude" in t), t[:500])
    return run("heirless", {"alice": "mbp", "bob": "xps"}, go)


def part_portagain():
    """alice closes Huddle's page, and later opens it again: it has the address it had (a fixed one in a workspace, where
    another cannot be reached at all), and between the two nothing holds that address."""
    def go(P):
        P.open_huddle("alice")
        port = lambda: open(os.path.join(P.hh("alice"), "live", "port")).read().strip()
        a = port()

        def free():
            import socket
            with socket.socket() as s:
                s.settimeout(1)
                return s.connect_ex(("127.0.0.1", int(a))) != 0
        for n in ("once", "twice"):
            P.do("alice", "eval", js="setTimeout(()=>location.href='about:blank',0),1")
            P.check(f"closed {n}: Huddle lets go of the page's address", S.until(free, 90, 1), a)
            P.open_huddle("alice")
            P.check(f"opened again after closing {n}: the same address", port() == a, (a, port()))
    return run("portagain", {"alice": "mbp"}, go)


def at_once(P, who_js):
    """Each page presses its button at the same moment (a shared clock, 1.5 s from now)."""
    t = int(time.time() * 1000) + 1500
    for who, js in who_js:
        ev(P, who, f"(()=>{{setTimeout(()=>{{{js}}},{t}-Date.now());return true}})()")
    time.sleep(2.5)


def click_js(text):
    return f"const b=[...document.querySelectorAll('button')].filter(b=>b.textContent.trim()==={json.dumps(text)});b.at(-1)?.click()"


def part_race():
    def go(P):
        live_pair(P)
        let_drive(P)
        at_once(P, [("alice", click_js("Take back")), ("bob", click_js("Give back"))])
        time.sleep(3)
        observe(P, "take-give", n=2000)
        let_drive(P)
        send(P, "bob", "Long one\nSLEEP: 6000")
        time.sleep(1)
        at_once(P, [("alice", click_js("Take back")), ("bob", click_js("Give back"))])
        time.sleep(3)
        observe(P, "take-give-turn", n=2000)
    return run("race", {"alice": "mbp", "bob": "xps"}, go)


def part_twice():
    def go(P):
        live_pair(P)
        f = os.path.join(P.D, "opened-alice")
        before = len(text_of(f).split())
        subprocess.run([BIN, "page", "--app"], env=P.env("alice"), capture_output=True, timeout=120, stdin=subprocess.DEVNULL)
        files = until(lambda: text_of(f).split()[before:] or None, 30) or []
        P.B("open", "alice2", file=files[-1], width=1440, height=900, scale=SCALE)
        P.opened["alice2"] = True
        P.people = dict(P.people)
        P.click("alice2", "Open", ms=30000)
        settle(P, "alice2")
        time.sleep(2)
        observe(P, "two", ("alice", "alice2"), 1500)
        send(P, "alice", "From the first page")
        time.sleep(3)
        observe(P, "first-sends", ("alice", "alice2", "bob"), 1500)
        # A reload posts the page's launch form again: the same code. The helper browser says no to the page's
        # question before leaving, so the reload is made the way the browser makes it: the launch file kept and
        # opened again in a tab of its own (alice3), after the first opening (alice2b).
        out = subprocess.run([BIN, "page", "--print"], env=P.env("alice"), capture_output=True, text=True, timeout=60,
                             stdin=subprocess.DEVNULL).stdout
        launch = next((w for w in out.split() if w.endswith(".html") and os.path.exists(w)), None)
        print("launch file:", launch, flush=True)
        if launch:
            keep = os.path.join(P.D, "kept-launch.html")
            with open(launch) as a, open(keep, "w") as b:
                b.write(a.read())
            P.B("open", "alice2b", file=launch, width=1440, height=900, scale=SCALE)
            P.opened["alice2b"] = True
            time.sleep(4)
            observe(P, "reload-first", ("alice2b",), 1500)
            P.B("open", "alice3", file=keep, width=1440, height=900, scale=SCALE)
            P.opened["alice3"] = True
            time.sleep(4)
            observe(P, "reloaded", ("alice", "alice2b", "alice3"), 1500)
    return run("twice", {"alice": "mbp", "bob": "xps"}, go)


def ports_of(pid, but):
    """The ports a daemon listens or receives on, but the page's own."""
    out = subprocess.run(["ss", "-Htunlp"], capture_output=True, text=True).stdout
    ports = set()
    for line in out.splitlines():
        if f"pid={pid}," in line:
            local = line.split()[4]
            port = int(local.rsplit(":", 1)[1])
            if port != but:
                ports.add((line.split()[0], port))
    return sorted(ports)


def block(rules, on):
    for proto, port in rules:
        spec = ["INPUT", "-i", "lo", "-p", proto, "--dport", str(port), "-m", "comment", "--comment", "huddle-back-lane",
                "-j", "DROP"]
        subprocess.run(["iptables", "-I" if on else "-D", *spec], check=False)


def part_net():
    def go(P):
        live_pair(P)
        rules = []
        for w in ("alice", "bob"):
            web = int(ev(P, w, "location.port") or 0)
            rules += ports_of(P.pid(w), web)
        print("blocking", rules, flush=True)
        P.fill("bob", "Suggest something to alice", "Written while the network was gone")
        block(rules, True)
        try:
            for t in (10, 25, 30):
                time.sleep(t)
                observe(P, f"cut{t}", n=1500)
        finally:
            block(rules, False)
        for t in (10, 30):
            time.sleep(t)
            observe(P, f"back{t}", n=1500)
    return run("net", {"alice": "mbp", "bob": "xps"}, go)


def part_relay():
    serve = []
    def move(P):
        key = P.cli("alice", "relay", "key").split()[-1]
        sk = __import__("socket").socket()
        sk.bind(("127.0.0.1", 0))
        port = sk.getsockname()[1]
        sk.close()
        serve.append(subprocess.Popen([BIN, "relay", "serve", "--listen", f"127.0.0.1:{port}", "--team", key],
                                      env=P.env("alice"), stdout=open(os.path.join(P.D, "serve.log"), "w"),
                                      stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL))
        until(lambda: "listen" in text_of(os.path.join(P.D, "serve.log")).lower() or None, 10)
        out = P.in_terminal("alice", "relay", f"http://127.0.0.1:{port}")
        print("relay:", out[-300:], flush=True)
        until(lambda: re.search(r"(direct|relay) \d", P.cli("alice", "team").split("  bob ", 1)[-1][:200]), 60)
        print("team:", P.cli("alice", "team"), flush=True)
    def go(P):
        try:
            live_pair(P, after_team=move)
            serve[0].kill()
            serve[0].wait()
            P.fill("bob", "Suggest something to alice", "After the relay went")
            P.click("bob", "Suggest to alice")
            for t in (10, 50):
                time.sleep(t)
                observe(P, f"relay-gone{t}", n=1500)
            print("team:", P.cli("alice", "team"), flush=True)
        finally:
            for x in serve:
                x.kill()
    return run("relay", {"alice": "mbp", "bob": "xps"}, go)


def part_update():
    """A page left open while Huddle is updated: the page's build is made older, then Huddle starts again."""
    def go(P):
        live_pair(P)
        ev(P, "alice", "HUD.state.version='0.0.1';true")
        P.cli("alice", "stop")
        time.sleep(4)
        P.cli("alice", "team")
        time.sleep(10)
        observe(P, "updated", ("alice",), 1500)
        P.check("the page says Huddle was updated", "Huddle updated while this tab was open" in body(P, "alice"),
                body(P, "alice")[:800])
        P.click("alice", "Continue anyway")
        time.sleep(1)
        observe(P, "went-on", ("alice", "bob"), 1500)
    return run("update", {"alice": "mbp", "bob": "xps"}, go)


def part_join2():
    """bob and carol press Join at the same moment; then alice lets bob drive while carol presses Leave."""
    def carol(P):
        link = json.loads(P.cli("alice", "link", "--json"))["link"]
        P.cli("carol", "join", link, "--as", "carol", "--no-setup")
        until(lambda: "carol" in P.cli("alice", "team"), 30)
        for x, y in (("alice", "carol"), ("carol", "alice")):
            P.in_terminal(x, "verify", y)
    def go(P):
        live_pair(P, after_team=carol, join=False, guests=("bob", "carol"))
        for g in ("bob", "carol"):
            P.open_huddle(g, scale=SCALE)
            P.see(g, "Join", ms=30000)
        at_once(P, [("bob", click_js("Join")), ("carol", click_js("Join"))])
        time.sleep(4)
        observe(P, "joined-at-once", ("alice", "bob", "carol"), 1500)
        for g in ("bob", "carol"):
            try:
                P.click(g, "Open", ms=15000)
            except Exception:
                pass
        time.sleep(3)
        observe(P, "opened", ("alice", "bob", "carol"), 1500)
        P.check("alice sees both in the session",
                all(f"{g}\n" in body(P, "alice") for g in ("bob", "carol")), body(P, "alice")[:800])
    return run("join2", {"alice": "mbp", "bob": "xps", "carol": "nuc"}, go)


def draft_of(P, who):
    return ev(P, who, "[...document.querySelectorAll('textarea')].map(t=>t.value).join('|')") or ""


def part_rejoin():
    """bob's Huddle is killed while he drives: alice reads that his computer stopped answering (he did not leave);
    his Huddle starts again, his page says his link was lost and keeps what he saw and typed, he joins again from the
    page, alice lets him drive again, and his prompt runs."""
    def go(P):
        live_pair(P)
        let_drive(P)
        P.fill("bob", "What should Claude do?", "Unsent words of bob")
        os.kill(P.pid("bob"), signal.SIGKILL)
        until(lambda: "stopped answering" in body(P, "alice"), 40)
        observe(P, "killed", n=1500)
        a = body(P, "alice")
        P.check("alice reads that bob's computer stopped answering, not that he left",
                "stopped answering" in a and "bob left" not in a and "left while driving" not in a
                and re.search(r"\nbob\n(not reached|away)", a) is not None, a[:1500])
        P.cli("bob", "team")
        P.see("bob", "Join again", ms=40000)
        observe(P, "back", n=1500)
        b = body(P, "bob")
        P.check("bob reads that his link was lost, not that he left", "Lost connection to" in b and "You left" not in b, b[:1500])
        P.check("bob keeps what he saw and what he typed", "fake reply to: Say hello" in b and "Unsent words of bob" in b,
                b[:1500])
        P.click("bob", "Join again")
        P.see("bob", "Your suggestion", ms=30000)
        observe(P, "rejoined", n=1500)
        P.check("bob's page is live again with his draft in the box", "Unsent words of bob" in draft_of(P, "bob"),
                body(P, "bob")[:1500])
        let_drive(P)
        send(P, "bob", "From bob after the restart")
        # the stand-in answers the prompt as it reached it: in the drive frame bob's Huddle signed
        for w in ("alice", "bob"):
            P.see(w, 'fake reply to: From bob after the restart', ms=30000)
            P.check(f"{w} sees bob's prompt as bob's turn", "bob" in body(P, w) and "From bob after the restart" in body(P, w),
                    body(P, w)[:1500])
        observe(P, "drove-again", n=1500)
        P.says_true("alice", "rejoin")
        P.says_true("bob", "rejoin")
    return run("rejoin", {"alice": "mbp", "bob": "xps"}, go)


def part_hostback():
    """alice's Huddle is killed in the middle of a turn: once it is back and Claude Code has ended, her page offers to
    go live again, with no terminal command; she does, bob joins again from his page, and drives."""
    def go(P):
        code = live_pair(P)
        send(P, "alice", "Think\nSLEEP: 6000")
        time.sleep(1.5)
        os.kill(P.pid("alice"), signal.SIGKILL)
        time.sleep(3)
        observe(P, "killed", n=1500)
        P.cli("alice", "team")
        until(lambda: not claude_pids(P, code), 40)
        P.see("alice", "Go live again", ms=40000)
        observe(P, "ended", n=1800)
        a, b = body(P, "alice"), body(P, "bob")
        P.check("alice's page gives no terminal command", "claude --resume" not in a and "Copy" not in a.replace("Copy address", ""), a[:1500])
        P.check("bob is not offered to follow a session that does not run", "Follow it" not in b, b[:1500])
        P.click("alice", "Go live again")
        code = P.code_shown("alice")
        P.check("going live again shows the code of Huddle's window", bool(code), body(P, "alice")[:800])
        P.shot("alice", "going-live")
        look(P, "alice", "going-live")
        P.answer_window("alice", code)
        P.see("alice", "Send to Claude", ms=60000)
        P.see("bob", "Join again", ms=40000)
        observe(P, "live-again", n=1500)
        look(P, "bob", "live-again")
        b = body(P, "bob")
        P.check("once alice is live again, bob's headline says so, not that her Huddle stopped",
                not re.search(r"machine stopped at \d\d:\d\d\.\n", b) and re.search(r"alice runs \S+ live again", b) is not None, b[:1500])
        P.click("bob", "Join again")
        P.see("bob", "Your suggestion", ms=30000)
        let_drive(P)
        send(P, "bob", "From bob in the session again")
        P.see("alice", 'fake reply to: From bob in the session again', ms=30000)
        P.see("bob", "From bob in the session again", ms=30000)
        observe(P, "drove", n=1500)
        P.says_true("alice", "hostback")
        P.says_true("bob", "hostback")
    return run("hostback", {"alice": "mbp", "bob": "xps"}, go)


def tab(P, who, name):
    ev(P, who, "(()=>{const a=[...document.querySelectorAll('a,button')].find(x=>x.textContent.trim()===%s);a?.click();return !!a})()" % json.dumps(name))
    time.sleep(2)


def part_drivekill():
    """bob drives a long turn when alice's Huddle is killed. It starts again; once Claude Code has ended, nothing on
    either page says it runs, asks for permission, or stops at each tool call: Session, Project and Team."""
    def go(P):
        code = live_pair(P)
        let_drive(P)
        send(P, "bob", "Think long\nSLEEP: 6000")
        time.sleep(1.5)
        os.kill(P.pid("alice"), signal.SIGKILL)
        time.sleep(3)
        observe(P, "killed", n=1500)
        P.cli("alice", "team")
        until(lambda: not claude_pids(P, code), 40)
        time.sleep(8)
        observe(P, "ended", n=1800)
        for w in ("alice", "bob"):
            tab(P, w, "Project")
            observe(P, "project", (w,), 1800)
            t = body(P, w)
            P.check(f"{w}'s project page does not offer to join a session whose Claude Code ended",
                    "Running" not in t and "Join" not in t.split("Earlier")[0], t[:1800])
            tab(P, w, "Team")
            observe(P, "team", (w,), 1800)
            t = body(P, w)
            P.check(f"{w}'s team page has no wait for a session that does not run",
                    "asks for permission" not in t and "stops at each tool call" not in t, t[:1800])
        P.says_true("alice", "drivekill")
        P.says_true("bob", "drivekill")
    return run("drivekill", {"alice": "mbp", "bob": "xps"}, go)


def part_twogrants():
    """bob holds two rights to drive alice's session: the project's, and one for this session. He drives; alice takes
    back the project's: he keeps the wheel under the other, nobody reads that his right ended, and his prompt runs.
    Then she takes the wheel back on her page: both pages say she took the wheel, and bob may still drive later."""
    def go(P):
        live_pair(P)
        let_drive(P)
        # given once he drives under the project's: taking that one back leaves him the one he does not drive under yet
        out = P.in_terminal("alice", "grant", "bob", "drive", "--session", "api-claude", "--project", "api", "--for", "30m")
        P.check("alice gives bob a second right to drive, for this session", "Gave bob" in out, out[-400:])
        gs = json.loads(P.cli("alice", "grants", "--json"))
        proj = [g["id"] for g in gs if g["right"] == "drive" and not g.get("session") and g["grantee"] == "bob"]
        print("revoking the project's drive grant:", proj, flush=True)
        print(P.in_terminal("alice", "revoke", proj[0]), flush=True)
        time.sleep(4)
        observe(P, "one-revoked", n=1500)
        a, b = body(P, "alice"), body(P, "bob")
        P.check("bob still drives under his other right", "Send to Claude" in b and "drives" in a, b[:1500])
        P.check("no page says bob's right to drive ended", "right to drive ended" not in a + b, (a + b)[:2500])
        send(P, "bob", "Still driving")
        P.see("alice", "Still driving", ms=30000)
        P.see("bob", 'fake reply to: Still driving', ms=30000)
        time.sleep(1)
        P.click("alice", "Take back")
        time.sleep(3)
        observe(P, "taken", n=1500)
        a, b = body(P, "alice"), body(P, "bob")
        P.check("alice reads that she took the wheel back, not the right", "re driving again." in a
                and "took back the right" not in a, a[:1500])
        P.check("bob reads that alice took the wheel back, not his right", "took the wheel back" in b
                and "took back the right" not in b, b[:1500])
        left = [g for g in json.loads(P.cli("alice", "grants", "--json")) if g["right"] == "drive" and g["grantee"] == "bob"]
        P.check("bob's right to drive this session stands after the wheel went back", bool(left), left)
        P.says_true("alice", "twogrants")
        P.says_true("bob", "twogrants")
    return run("twogrants", {"alice": "mbp", "bob": "xps"}, go)



def part_watchagain():
    """alice takes back bob's right to watch, gives it again, bob joins again, and she takes it back again: bob's page
    gives the time of the second taking back, not the first (his Huddle must not keep the first run's ending)."""
    def end_at(P):
        return ev(P, "bob", "(()=>{const s=HUD.nav.shown();const e=s&&HUD.core.liveEnd(s);return e?e.at:null})()")

    def go(P):
        live_pair(P, drive=False)
        print(P.in_terminal("alice", "revoke", "--to", "bob", "--right", "watch-full"), flush=True)
        P.see("bob", "alice stopped sharing", ms=30000)
        first = end_at(P)
        observe(P, "taken1", n=900)
        time.sleep(3)
        out = P.in_terminal("alice", "grant", "bob", "watch-full", "--project", "api", "--for", "1h")
        P.check("alice gives bob the right to watch again", "Gave bob" in out, out[-400:])
        P.click("bob", "Join again", ms=40000)
        P.see("bob", "Your suggestion", ms=30000)
        time.sleep(2)
        print(P.in_terminal("alice", "revoke", "--to", "bob", "--right", "watch-full"), flush=True)
        time.sleep(5)
        second = end_at(P)
        observe(P, "taken2", n=900)
        print("ended at:", first, second, flush=True)
        P.check("bob's page dates the second taking back by its own time", bool(first and second and second > first + 4000),
                (first, second))
        b = body(P, "bob")
        P.check("bob reads again that alice took back his right to watch, and is offered nothing it no longer allows",
                "alice stopped sharing" in b and "live session ended" not in b and "Join again" not in b
                and "You still follow it" not in b and "You\nfollow" not in b, b[:1500])
        P.says_true("bob", "watchagain")
    return run("watchagain", {"alice": "mbp", "bob": "xps"}, go)


def crash_page(P, who):
    """The computer of `who` goes off: its Huddle is killed, and its page with the browser."""
    os.kill(P.pid(who), signal.SIGKILL)
    P.B("close", who)
    P.opened.pop(who, None)


def part_guestcrash():
    """bob drives; Claude Code asks alice to allow a call of bob's turn; bob had typed more; bob's computer goes off
    (Huddle and browser). alice reads what became of the question, and her Session and Turn agree. bob's Huddle starts
    again, he opens the page, joins again: what he had typed is in the box, and the page says so."""
    def go(P):
        live_pair(P)
        let_drive(P)
        send(P, "bob", "Write the test\nRUN: touch test_retry.py")
        P.see("alice", "Wants to run on your machine", ms=30000)
        P.fill("bob", "What should Claude do?", "Then also check that base is used for the wait")
        time.sleep(1.5)
        observe(P, "asked", n=1500)
        crash_page(P, "bob")
        until(lambda: "stopped answering" in body(P, "alice"), 40)
        time.sleep(3)
        observe(P, "crashed", ("alice",), 2500)
        look(P, "alice", "crashed")
        a = body(P, "alice")
        P.check("alice reads what became of the question bob's turn asked her",
                "was waiting for you to allow touch test_retry.py in bob\u2019s turn" in a
                and "nothing waits for an answer now" in a and "Allow once" not in a, a[:2000])
        P.check("alice's Session says the command was not run, and why",
                "Not run: bob\u2019s computer stopped answering" in a, a[:2000])
        tab(P, "alice", "Turn")
        observe(P, "crashed-turn", ("alice",), 2500)
        look(P, "alice", "crashed-turn")
        a = body(P, "alice")
        P.check("alice's Turn says the same of the command, not that it failed",
                "not run: bob\u2019s computer stopped answering" in a and "failed" not in a, a[:2000])
        tab(P, "alice", "Session")
        P.cli("bob", "team")
        P.open_huddle("bob", scale=SCALE)
        P.click("bob", "Join", ms=30000)
        P.click("bob", "Open", ms=30000)
        P.see("bob", "Your suggestion", ms=30000)
        time.sleep(2)
        observe(P, "bob-back", ("alice", "bob"), 2500)
        look(P, "bob", "bob-back")
        b = body(P, "bob")
        # Words not sent are held in memory only, never on disk: they go with the computer, and nothing says they are back.
        P.check("what bob had typed before his computer went off was kept nowhere, and his page claims nothing else",
                "Then also check" not in draft_of(P, "bob") and "Restored your previous draft" not in b,
                (draft_of(P, "bob"), b[:1500]))
        P.check("bob reads the question was his turn's, in his words", "in your turn" in b
                and "Not run: your computer stopped answering" in b, b[:1500])
        send(P, "bob", "Then also check that base is used for the wait", suggest=True)
        P.see("alice", "Then also check that base is used for the wait", ms=30000)
        P.see("bob", "Restored your previous draft", not_=True, ms=10000)
        P.says_true("alice", "guestcrash")
        P.says_true("bob", "guestcrash")
    return run("guestcrash", {"alice": "mbp", "bob": "xps"}, go)


def part_crashwhy():
    """bob drives a turn that ran a command and then asks alice to allow an edit of a file with a long path; bob's
    computer goes off. alice reads which file the question was for, by its name in the session's folder, whole (no
    path of her disk, no word cut half way). bob comes back, alice lets him drive again, and he gives the right back:
    the turn his crash stopped still says his computer stopped answering, on both pages, and not that anybody took the
    wheel back or gave a right back. Then alice's Huddle stops with the session live and starts again: the session,
    not live now, says the same of that turn, on both pages."""
    LONG = "tests/integration/test_retry_with_backoff_and_a_rather_long_name.py"

    def why_row(P, who, whose):
        t = body(P, who)
        return f"Stopped: {whose} computer stopped answering" in t and "took the wheel back" not in t \
            and "gave the right to drive back\n" not in t.split("What was run", 1)[-1][:400], t

    def go(P):
        code = live_pair(P)
        let_drive(P)
        send(P, "bob", f"Write the test\nRUN: echo ready\nEDIT: {LONG} 12")
        P.see("alice", "Wants to run on your machine", ms=30000)
        settle(P, "alice")
        P.click("alice", "Allow once")
        until(lambda: "Wants to run on your machine" not in body(P, "alice"), 30)
        P.see("alice", "Claude has been waiting for your response", ms=30000)
        time.sleep(1.5)
        observe(P, "asked", n=1500)
        crash_page(P, "bob")
        until(lambda: "stopped answering" in body(P, "alice"), 40)
        time.sleep(3)
        observe(P, "crashed", ("alice",), 2500)
        look(P, "alice", "crashed")
        a = body(P, "alice")
        P.check("alice reads which file the question was for, by its name in the folder, whole",
                f"was waiting for you to allow it to edit {LONG} in bob\u2019s turn" in a and code not in a, a[:2500])
        ok, a = why_row(P, "alice", "bob\u2019s")
        P.check("alice's Session says bob's turn stopped as his computer stopped answering", ok, a[:2500])
        P.check("nothing of the words runs past the right edge of alice's page",
                ev(P, "alice", "[...document.querySelectorAll('main p, main span, main div')].every(e=>e.getBoundingClientRect().right<=innerWidth+1)"),
                "")
        P.cli("bob", "team")
        P.open_huddle("bob", scale=SCALE)
        P.see("bob", "Join api-claude again", ms=30000)
        time.sleep(2)
        observe(P, "bob-opens", ("bob",), 1500)
        look(P, "bob", "bob-opens")
        title = ev(P, "bob", "document.title")
        P.check("what waits for bob after his crash says what it is, where its black bar and Join are",
                title == "(1) Huddle" and "Join api-claude again" in body(P, "bob"), (title, body(P, "bob")[:1200]))
        P.click("bob", "Join", ms=30000)
        P.click("bob", "Open", ms=30000)
        P.see("bob", "Your suggestion", ms=30000)
        time.sleep(2)
        observe(P, "bob-back", ("alice", "bob"), 2500)
        P.check("once bob is back in, nothing waits for him", ev(P, "bob", "document.title") == "Huddle",
                ev(P, "bob", "document.title"))
        let_drive(P)
        P.click("bob", "Give back", ms=30000)
        P.see("alice", "bob gave the right to drive back", ms=30000)
        time.sleep(2)
        observe(P, "given-back", ("alice", "bob"), 2500)
        look(P, "alice", "given-back")
        ok, a = why_row(P, "alice", "bob\u2019s")
        P.check("after bob gave the right back, alice's row still says why his turn stopped", ok, a[:2500])
        ok, b = why_row(P, "bob", "your")
        P.check("and bob's says it in his words", ok, b[:2500])
        # alice's computer restarts with the session live: Huddle and Claude Code go, and Huddle starts again
        crash_page(P, "alice")
        for p in claude_pids(P, code):
            os.kill(p, signal.SIGKILL)
        time.sleep(2)
        P.cli("alice", "team")
        P.open_huddle("alice", scale=SCALE)
        time.sleep(3)
        tab(P, "alice", "Session")
        P.see("alice", "Write the test", ms=30000)
        time.sleep(3)
        observe(P, "restarted", ("alice", "bob"), 2500)
        look(P, "alice", "restarted")
        ok, a = why_row(P, "alice", "bob\u2019s")
        P.check("after the restart, alice's session that is not live says the same of bob's turn", ok, a[:2500])
        tab(P, "bob", "Session")
        P.see("bob", "Write the test", ms=30000)
        ok, b = why_row(P, "bob", "your")
        P.check("and so does bob's", ok, b[:2500])
        P.says_true("alice", "crashwhy")
        P.says_true("bob", "crashwhy")
    return run("crashwhy", {"alice": "mbp", "bob": "xps"}, go)


def part_outreload(away=False):
    """alice takes bob out of acme while his page is open (with `away`: while his Huddle is stopped, which starts
    again after). His Huddle starts again by itself, and his page says he is
    out. A minute later he presses F5, and later still opens the page he was given before: each time the page comes
    back (never the browser's error page), and says how to go on."""
    def go(P):
        team_cli(P)
        P.open_huddle("bob", scale=SCALE)
        time.sleep(3)
        if away == "kill":
            os.kill(P.pid("bob"), signal.SIGKILL)
            time.sleep(3)
        elif away:
            P.cli("bob", "stop")
            time.sleep(3)
        out = P.in_terminal("alice", "remove", "bob")
        print("remove:", out[-300:], flush=True)
        if away:
            time.sleep(3)
            P.cli("bob", "team")
        P.see("bob", "was removed from acme", ms=40000)
        observe(P, "out", ("bob",), 1200)
        port = ev(P, "bob", "location.port")
        for i in range(int(os.environ.get("BACK_OUT_WAIT", "8"))):
            time.sleep(10)
            alive = subprocess.run(["curl", "-s", "-o", "/dev/null", "-w", "%{http_code}", f"http://127.0.0.1:{port}/"],
                                   capture_output=True, text=True).stdout
            print(f"after {10 * (i + 1)} s: port {port} answers {alive!r}; streams:",
                  ev(P, "bob", "document.title"), flush=True)
        url = P.B("reload", "bob")
        time.sleep(4)
        observe(P, "reloaded", ("bob",), 1200)
        b = body(P, "bob")
        P.check("F5 a minute after bob was taken out brings the page back, saying he is out",
                "chrome-error" not in str(url) and "was removed from acme" in b, (url, b[:800]))
        P.says_true("bob", "outreload")
    return run("outreload" + {False: "", True: "2", "kill": "3"}[away], {"alice": "mbp", "bob": "xps"}, go)


class Yesterday(S.Part):
    """A Part whose programs run a day behind (tests/e2e/day_clock.c preloaded) until `morning()`: then on the real
    clock, so that what they did is yesterday's."""

    def __init__(self, name, people):
        super().__init__(name, people)
        import struct
        self.so = os.path.join(self.D, "day_clock.so")
        subprocess.run(["gcc", "-shared", "-fPIC", "-O2", "-o", self.so,
                        os.path.join(S.ROOT, "tests", "e2e", "day_clock.c"), "-ldl"], check=True)
        self.clock = os.path.join(self.D, "clock")
        with open(self.clock, "wb") as f:
            f.write(struct.pack("<q", -24 * 3600 * 1000))

    def env(self, who):
        e = super().env(who)
        e.update(LD_PRELOAD=self.so, HUDDLE_DAY_CLOCK=self.clock)
        return e

    def open_huddle(self, who, width=1440, height=900, scale=1):
        """As Part's, with the page's clock where the computer's is."""
        f = os.path.join(self.D, f"opened-{who}")
        before = len(text_of(f).split())
        subprocess.run([BIN, "page", "--app"], env=self.env(who), capture_output=True, text=True, timeout=120,
                       stdin=subprocess.DEVNULL)
        files = until(lambda: text_of(f).split()[before:] or None, 30) or []
        if not files:
            raise RuntimeError(f"no page was opened for {who}")
        o = self.B("open", who, file=files[-1], width=width, height=height, scale=scale, shift=self.shift)
        if not o.get("ok"):
            raise RuntimeError(f"the page did not open for {who}: {o}")
        self.opened[who] = True
        return o

    shift = -24 * 3600 * 1000

    def morning(self):
        self.shift = 0
        import struct
        fd = os.open(self.clock, os.O_WRONLY)
        os.pwrite(fd, struct.pack("<q", 0), 0)
        os.close(fd)


def part_morning():
    """Both computers go off with the session live (Huddle, Claude Code and the browsers); the next morning they start
    Huddle again and open the page: from the page alone, alice goes on with the same session (its turns in sight, Go
    live again with the Claude Code that knows them), and bob gets back in."""
    def go(P):
        code = live_pair(P)
        let_drive(P)
        send(P, "bob", "Add a line to README")
        P.see("alice", "fake reply to: Add a line to README", ms=30000)
        P.click("alice", "Take back")
        time.sleep(2)
        for w in ("bob", "alice"):
            crash_page(P, w)
        for p in claude_pids(P, code):
            os.kill(p, signal.SIGKILL)
        time.sleep(2)
        P.morning()
        for w in ("alice", "bob"):
            P.cli(w, "team")
            P.open_huddle(w, scale=SCALE)
        time.sleep(6)
        observe(P, "morning", n=1500)
        # alice: the Earlier row opens yesterday's session, with its turns and the way to go on with it
        P.click("alice", "api-claude", ms=30000)
        P.see("alice", "Say hello", ms=30000)
        time.sleep(2)
        observe(P, "yesterday-opened", ("alice",), 2500)
        look(P, "alice", "yesterday-opened")
        a = body(P, "alice")
        P.check("alice's Earlier row opens yesterday's session, its turns and Go live in sight",
                "api-claude" in a and "Say hello" in a and "Add a line to README" in a and "Go live" in a
                and "No turns yet" not in a and "runs this session on your computer" not in a, a[:2000])
        # bob: Session opens it too, though nothing is live today
        tab(P, "bob", "Session")
        P.see("bob", "Say hello", ms=30000)
        observe(P, "bob-yesterday", ("bob",), 2500)
        look(P, "bob", "bob-yesterday")
        b = body(P, "bob")
        P.check("bob's Session opens yesterday's session and says how he gets back in",
                "api-claude" in b and "goes live with it again" in b, b[:2000])
        P.click("alice", "Go live")
        win = P.code_shown("alice")
        P.check("going live again shows the code of Huddle's window", bool(win), body(P, "alice")[:800])
        P.answer_window("alice", win)
        P.see("alice", "Send to Claude", ms=60000)
        # (the box to write in can be there a moment before Claude Code's process is)
        S.until(lambda: claude_pids(P, code), 15)
        args = [text_of(f"/proc/{p}/cmdline").replace("\0", " ") for p in claude_pids(P, code)]
        P.check("going live again resumes yesterday's Claude Code session, not a new one",
                any("--resume" in x for x in args), args)
        send(P, "alice", "Go on from yesterday")
        P.see("alice", "fake reply to: Go on from yesterday", ms=30000)
        # bob's right to watch was for an hour, yesterday: alice gives it again, and he joins from the page he has open
        out = P.in_terminal("alice", "grant", "bob", "watch-full", "--project", "api", "--for", "1h")
        P.check("alice lets bob watch again", "Gave bob" in out, out[-300:])
        P.click("bob", "Join", ms=40000)
        P.see("bob", "Your suggestion", ms=30000)
        P.see("bob", "Go on from yesterday", ms=30000)
        time.sleep(2)
        observe(P, "back-in", n=2500)
        b = body(P, "bob")
        P.check("bob is in the session again and sees yesterday's turns with today's", "Say hello" in b
                and "Go on from yesterday" in b, b[:2000])
        P.says_true("alice", "morning")
        P.says_true("bob", "morning")
    return run("morning", {"alice": "mbp", "bob": "xps"}, go, Yesterday)


def part_outstopped():
    """alice takes bob out of acme while bob's Huddle is stopped; then it starts again. bob's page, the one left open
    and a new one, says that alice took him out of acme, and when."""
    def go(P):
        team_cli(P)
        P.open_huddle("bob", scale=SCALE)
        time.sleep(3)
        P.cli("bob", "stop")
        time.sleep(3)
        out = P.in_terminal("alice", "remove", "bob")
        print("remove:", out[-300:], flush=True)
        time.sleep(3)
        P.cli("bob", "team")
        time.sleep(10)
        observe(P, "old-page", ("bob",), 1500)
        b = body(P, "bob")
        P.check("the page bob left open says that alice took his computer out of acme, and when",
                "was removed from acme" in b and re.search(r"alice removed it at \d\d:\d\d", b) is not None
                and "reopen to reconnect" not in b, b[:1200])
        P.open_huddle("bob", scale=SCALE)
        time.sleep(4)
        observe(P, "new-page", ("bob",), 1500)
        look(P, "bob", "new-page")
        b = body(P, "bob")
        P.check("a new page says it too, not only 'Pair with teammates in Claude Code.'",
                "was removed from acme" in b and re.search(r"alice removed it at \d\d:\d\d", b) is not None
                and "Pair with teammates in Claude Code." not in b, b[:1200])
        P.says_true("bob", "outstopped")
    return run("outstopped", {"alice": "mbp", "bob": "xps"}, go)


def part_outopen():
    """alice takes bob out of acme while bob's Huddle is stopped and no page of his is open; then bob opens Huddle (the
    app entry). His Huddle learns of it as it starts and starts again: the first page it opens is Huddle's, and says
    that alice took him out, and when; the terminal says it too."""
    def go(P):
        team_cli(P)
        P.cli("bob", "stop")
        time.sleep(3)
        out = P.in_terminal("alice", "remove", "bob")
        print("remove:", out[-300:], flush=True)
        time.sleep(2)
        P.open_huddle("bob", scale=SCALE)
        # by itself, with nothing pressed: on a busy computer the page may first say that Huddle stopped, as it starts again
        t0 = time.time()
        while time.time() - t0 < 30 and "was removed from acme" not in (body(P, "bob") or ""):
            time.sleep(.5)
        print(f"outopen: said after {time.time() - t0:.1f}s", flush=True)
        time.sleep(1)
        observe(P, "first-page", ("bob",), 1500)
        look(P, "bob", "first-page")
        url = ev(P, "bob", "location.href")
        b = body(P, "bob")
        P.check("the first page bob opens is Huddle's own, not the browser's error", str(url).startswith("http://127.0.0.1"), url)
        P.check("it says that alice took his computer out of acme, and when",
                "was removed from acme" in b and re.search(r"alice removed it at \d\d:\d\d", b) is not None, b[:1200])
        t = P.cli("bob")
        print("huddle:", t[-400:], flush=True)
        P.check("plain huddle in a terminal says it too", "alice took" in t and "acme" in t, t[-400:])
        P.says_true("bob", "outopen")
    return run("outopen", {"alice": "mbp", "bob": "xps"}, go)


def part_leftend():
    """bob left, then alice ends it: his page says that it ended, and not that he may join again; on alice's his strand stays as long as it was."""
    def go(P):
        live_pair(P)
        send(P, "alice", "Hello")
        P.see("bob", "fake reply to: Hello", ms=30000)
        time.sleep(3)
        P.click("bob", "Leave")
        P.see("bob", "until you rejoin", ms=15000)
        time.sleep(5)
        P.click("alice", "End session")
        time.sleep(0.5)  # (pressed once it stands)
        P.click("alice", "End session", within="End this live session?")
        P.see("bob", "Ended at ", ms=30000)
        t = body(P, "bob")
        P.check("one who left before it ended reads that it ended, with no way back into it",
                "until you rejoin" not in t and "Join again" not in t, t[:600])
        # where his strand ends on alice's page is a time in the session: an hour later it stands where it stood
        ends = """(()=>{const i=document.createElement('i');i.style.color=HUD.core.col('bob');document.body.append(i);const c=getComputedStyle(i).color;i.remove();
          return Math.round(Math.max(0,...[...document.querySelectorAll('#braid path')].filter(e=>{const s=getComputedStyle(e);return s.fill===c||s.stroke===c}).map(e=>{const r=e.getBBox();return r.x+r.width})))})()"""
        time.sleep(2)
        was = P.do("alice", "eval", js=ends)
        P.do("alice", "eval", js="(()=>{const n=Date.now.bind(Date);Date.now=()=>n()+36e5;HUD.core.redraw()})(),1")
        time.sleep(1.5)
        now = P.do("alice", "eval", js=ends)
        P.check("the strand of one who left ends where they left, also an hour after the session ended", was and abs(was - now) <= 2, [was, now])
    return run("leftend", {"alice": "mbp", "bob": "xps"}, go)


def part_endit():
    """alice ends the live session from her page. Her Session tab and her Project day say the same of it: that she
    ended it, and that she can go live again from the page; bob's says that she ended it."""
    def go(P):
        live_pair(P)
        P.click("alice", "End session")
        P.see("alice", "End this live session?")
        time.sleep(0.5)  # (pressed once it stands: where another button stood a moment before, a press is not taken)
        P.click("alice", "End session", within="End this live session?")
        P.see("bob", "alice ended it at ", ms=30000)
        gone = "!document.querySelector('#where [data-k^=\"addr:\"]')"
        P.check("its address goes from both headers as it ends", until(lambda: ev(P, "alice", gone) and ev(P, "bob", gone), 2))
        time.sleep(3)
        observe(P, "ended", n=1500)
        look(P, "alice", "ended")
        a = body(P, "alice")
        P.check("alice's Session tab says she ended it, and offers to go live again",
                re.search(r"You ended it at \d\d:\d\d", a) is not None and "Go live again" in a, a[:1500])
        P.check("alice's page gives no terminal command", "claude --resume" not in a and "Copy" not in a.replace("Copy address", ""), a[:1500])
        tab(P, "alice", "Project")
        time.sleep(2)
        observe(P, "ended-project", ("alice",), 2500)
        look(P, "alice", "ended-project")
        a = body(P, "alice")
        P.check("alice's Project day says the same of it (not 'Ready to go live' as if it never ran)",
                "Ready to go live" not in a and re.search(r"[Ee]nded (it )?at \d\d:\d\d", a) is not None, a[:2500])
        P.says_true("alice", "endit")
        P.says_true("bob", "endit")
    return run("endit", {"alice": "mbp", "bob": "xps"}, go)


def part_guestsleep(driving=False):
    """bob drives a turn, alice takes the wheel back and works on; then bob's computer stops answering (his Huddle
    stands still, as on a computer gone to sleep). alice's Session drawing ends bob's strand whole, on his own row,
    and says he is not reached; when his computer wakes, he is back in it. `driving`: it stops answering while bob
    drives a long turn, so alice drives again at once."""
    def go(P):
        live_pair(P)
        let_drive(P)
        send(P, "bob", "From bob before the sleep")
        P.see("alice", 'fake reply to: From bob before the sleep', ms=30000)
        if driving:
            send(P, "bob", "A long one from bob\nSLEEP: 60000")
            time.sleep(3)
        else:
            P.click("alice", "Take back", ms=20000)
            time.sleep(2)
            send(P, "alice", "alice works on")
            P.see("alice", "fake reply to: alice works on", ms=30000)
        pid = P.pid("bob")
        os.kill(pid, signal.SIGSTOP)
        try:
            gone = lambda: re.search(r"\nbob\n(not reached|lost|away)", body(P, "alice"))
            until(gone, 75, step=2)
            time.sleep(3)
            observe(P, "asleep", ("alice",), 1500)
            look(P, "alice", "asleep")
            P.check("alice's page says bob is not reached", gone() is not None, body(P, "alice")[:1500])
            ends = ev(P, "alice", """(()=>{const n=document.querySelector('.nm9 .nm, .names'),out=[];
              for(const p of document.querySelectorAll('svg path')){const c=getComputedStyle(p).stroke;if(!c)continue;
               try{const b=p.getBBox();out.push([c,Math.round(b.x+b.width),Math.round(b.y),Math.round(b.height)])}catch(e){}}
              return out})()""")
            print("strands:", ends, flush=True)
        finally:
            os.kill(pid, signal.SIGCONT)
        time.sleep(15)
        observe(P, "awake", n=1500)
        P.says_true("alice", "guestsleep")
    return run("guestsleep2" if driving else "guestsleep", {"alice": "mbp", "bob": "xps"}, go)


def notifying(P):
    """The computer's own notifications, for the part: what Huddle shows is written to `notified` in each person's
    Huddle folder, and a file `press` there is a press on the one that waits for it (as a desktop's notify-send
    --wait). Before the daemons start: they read the bus's address once."""
    with open(os.path.join(P.fake, "notify-send"), "w") as f:
        f.write('''#!/bin/bash
printf '%s\\n' "$*" >> "$HUDDLE_HOME/notified"
wait=0; for a in "$@"; do [ "$a" = --wait ] && wait=1; [ "$a" = --print-id ] && echo $RANDOM; done
[ $wait = 1 ] || exit 0
trap 'exit 0' TERM
rm -f "$HUDDLE_HOME/press"
for i in $(seq 1 3000); do
  if [ -f "$HUDDLE_HOME/press" ]; then rm -f "$HUDDLE_HOME/press"; echo default; exit 0; fi
  sleep 0.2
done
''')
    os.chmod(os.path.join(P.fake, "notify-send"), 0o755)
    base = P.env

    def env(who):
        e = base(who)
        e["DBUS_SESSION_BUS_ADDRESS"] = "unix:path=" + os.path.join(P.D, "bus")
        return e
    P.env = env


def press(P, who, what, ms=40):
    """`who`'s computer shows a notification that names `what`; `who` presses it. The launch files opened before."""
    f = os.path.join(P.hh(who), "notified")
    if not until(lambda: what in text_of(f), ms):
        raise Step(f"{who} was shown no notification of {what!r}: {text_of(f)[-600:]}")
    time.sleep(0.5)
    before = len(text_of(os.path.join(P.D, f"opened-{who}")).split())
    open(os.path.join(P.hh(who), "press"), "w").close()
    return before


def part_pressacts():
    """bob suggests something while alice's browser is behind other windows; she presses her computer's notification.
    Her page acts for her in the live session, so the press brings the suggestion up there (the page asks its
    browser for the front), and no second page opens. Then her page is closed, bob suggests again, and the press
    opens a new page: it only watches, says so in one line with the one press that lets it act, and that press with
    the code of Huddle's window, a window that names the page as where its code stands, lets it send bob's
    suggestion to Claude."""
    def go(P):
        notifying(P)
        P.shows_words("alice")  # (the press finds the notification by bob's words)
        live_pair(P)
        # her browser behind other windows: the page is not in front, until it asks for the front
        ev(P, "alice", "(()=>{let f=false;window.focus=()=>{f=true};document.hasFocus=()=>f;dispatchEvent(new Event('blur'));return 1})()")
        P.click("alice", "Team")
        time.sleep(1.5)
        send(P, "bob", "Try the slower test first", suggest=True)
        before = press(P, "alice", "Try the slower test first")
        P.see("alice", "Try the slower test first", ms=15000)
        time.sleep(4)
        opened = text_of(os.path.join(P.D, "opened-alice")).split()[before:]
        P.check("the press brings bob's suggestion up on the page that acts, and opens no second page", not opened, opened)
        where = ev(P, "alice", "HUD.nav.shown()||HUD.nav.where()")
        P.check("alice's page went to the session the suggestion waits in", where and where != "team", where)
        shot(P, "alice", "brought-up")
        look(P, "alice", "brought-up")
        P.B("close", "alice")
        P.opened.pop("alice", None)
        time.sleep(2)
        send(P, "bob", "Then the quick one", suggest=True)
        before = press(P, "alice", "Then the quick one")
        files = until(lambda: text_of(os.path.join(P.D, "opened-alice")).split()[before:] or None, 30) or []
        P.check("with no page of hers open, the press opens one", bool(files), files)
        if not files:
            return
        P.B("open", "alice", file=files[-1], width=1440, height=900, scale=SCALE)
        P.opened["alice"] = True
        P.see("alice", "Read-only tab", ms=30000)
        time.sleep(1.5)
        shot(P, "alice", "opened-watching")
        look(P, "alice", "opened-watching")
        side = ev(P, "alice", "document.querySelector('#next')?.innerText||''")
        P.check("the new page says it only watches in one line, with the one press that lets it act",
                [x for x in side.splitlines() if x.strip()][:3] == ["Read-only tab", "New tabs start in read-only mode until you activate them.", "Control from this tab"], side)
        P.click("alice", "Control from this tab")
        code = P.code_shown("alice")
        w = P.window_text("alice")
        P.check("Huddle's window says the code stands on the page, not in a terminal",
                "the code Huddle's page shows" in w and "terminal shows" not in w, w[:1200])
        P.answer_window("alice", code)
        P.click("alice", "Send bob\u2019s suggestion to Claude", last=True, ms=30000)
        P.check("alice's new page sent bob's suggestion to Claude",
                until(lambda: body(P, "alice").count("fake reply to:") >= 2, 30), body(P, "alice")[:1500])
        ok = until(lambda: body(P, "bob").count("Waiting for alice") < 2 and body(P, "bob").count("fake reply to:") >= 2, 30)
        time.sleep(1.5)
        shot(P, "bob", "after-send")
        P.check("bob sees his suggestion go to Claude as a turn, and only the other one still waits", ok, body(P, "bob")[:1500])
        P.says_true("alice", "pressacts")
    return run("pressacts", {"alice": "mbp", "bob": "xps"}, go)


def part_killask():
    """Claude Code asks alice to allow an edit of a file with a long path when her Huddle is killed. Once it is back,
    her Session says which file the question was for, by its name in the folder (never the path of her disk or the
    change itself), nothing runs past the page's edge, and Go live again is in sight at 1440x900. Going live again
    opens Huddle's window, which says the code stands on her page, not in a terminal."""
    LONG = "tests/integration/test_retry_with_backoff_and_a_rather_long_name.py"

    def go(P):
        code = live_pair(P)
        send(P, "alice", f"Write the test\nEDIT: {LONG} 12")
        P.see("alice", "Deny", ms=30000)
        # (the request box fits its height for 1.2 s after it came: FOUND.md, back lane's last fix round)
        time.sleep(3)
        os.kill(P.pid("alice"), signal.SIGKILL)
        time.sleep(3)
        P.cli("alice", "team")
        until(lambda: not claude_pids(P, code), 40)
        P.see("alice", "Go live again", ms=40000)
        time.sleep(2)
        shot(P, "alice", "ended")
        look(P, "alice", "ended")
        side = ev(P, "alice", "document.querySelector('#next')?.innerText||''")
        P.check("alice reads which file the question was for, by its name in the folder, not its path or its change",
                f"was waiting for you to approve it to edit {LONG} when Huddle stopped" in side and code not in side
                and "+ " not in side, side)
        P.check("nothing of the words runs past the right edge of alice's page",
                ev(P, "alice", "[...document.querySelectorAll('#next *')].every(e=>e.getBoundingClientRect().right<=innerWidth+1)"), "")
        b = ev(P, "alice", "(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Go live again');return b?b.getBoundingClientRect().bottom:null})()")
        P.check("Go live again is in sight at 1440x900", b is not None and b <= 900, b)
        P.click("alice", "Go live again")
        c = P.code_shown("alice")
        w = P.window_text("alice")
        P.check("Huddle's window for going live again says the code stands on the page, not in a terminal",
                "the code Huddle's page shows" in w and "terminal" not in w, w[:1500])
        P.answer_window("alice", c)
        P.see("alice", "Send to Claude", ms=60000)
        P.see("bob", "Join again", ms=40000)
        time.sleep(1.5)
        shot(P, "bob", "live-again")
        look(P, "bob", "live-again")
        P.says_true("alice", "killask")
        P.says_true("bob", "killask")
    return run("killask", {"alice": "mbp", "bob": "xps"}, go)


PARTS = {"saidonce": part_saidonce, "boxstays": part_boxstays, "slidepress": part_slidepress, "heirless": part_heirless, "twicereload": part_twicereload, "portagain": part_portagain, "sentback": part_sentback, "cutallow": part_cutallow, "slowreload": part_slowreload, "answerseen": part_answerseen, "heldprompt": part_heldprompt, "codereload": part_codereload, "boxes": part_boxes, "caret": part_caret, "typeon": part_typeon, "pressacts": part_pressacts, "killask": part_killask, "guestsleep": part_guestsleep, "guestsleep2": lambda: part_guestsleep(True), "endit": part_endit, "leftend": part_leftend, "outopen": part_outopen, "outreload": part_outreload, "outreload2": lambda: part_outreload(True), "outreload3": lambda: part_outreload("kill"), "crashwhy": part_crashwhy, "guestcrash": part_guestcrash, "morning": part_morning, "outstopped": part_outstopped,
         "watchagain": part_watchagain, "twogrants": part_twogrants, "drivekill": part_drivekill, "rejoin": part_rejoin, "hostback": part_hostback, "update": part_update, "join2": part_join2, "relay": part_relay, "net": part_net, "nowin": part_nowin, "fourth": part_fourth, "runout": part_runout, "removed": part_removed, "race": part_race,
         "twice": part_twice, "look": part_look, "hoststop": part_hoststop, "hostkill": part_hostkill, "guestkill": part_guestkill,
         "crash": part_crash}

if __name__ == "__main__":
    names = sys.argv[1:] or list(PARTS)
    out = {}
    # so many parts at a time: each is two or three Huddles and browsers, and more of them measure the machine
    room = threading.Semaphore(int(os.environ.get("HUDDLE_E2E_PARTS", "8")))

    def one(n):
        with room:
            out[n] = PARTS[n]()
    ts = [threading.Thread(target=one, args=(n,)) for n in names]
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    res = [r for P in out.values() if P for r in P.results]
    bad = [n for n, ok in res if not ok]
    print(f"\n{len(res) - len(bad)}/{len(res)} checks passed" + (f"; failed: {bad}" if bad else ""), flush=True)
    if not bad and os.environ.get("HUDDLE_E2E_KEEP") != "1":
        import shutil
        shutil.rmtree(S.TOP, ignore_errors=True)
    sys.exit(1 if bad else 0)
