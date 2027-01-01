"""Rights that run out while a live session goes on, on two real Huddles and the stand-in for Claude Code
(docs/together.md, "When the time runs out").

    cargo build && python3 tests/e2e/rights_end.py [goes|out|old|several|away|slept]

- goes: bob is in alice's session, writes, and his time ends soon. alice reads until when at his row; bob reads it too,
  with what he can do after, and asks to go on; alice says not now, and he reads that; he asks again, and one press and
  one window let him go on. What he was writing is still in his box.
- out: bob came in by an invitation, and its time runs out while he writes and a prompt of his waits. His page says so
  without a word of blame, keeps both, and asks alice; one press and one window of hers, and he joins again and writes,
  though the two never compared words. The rights end with the session.
- old: the same with an older Huddle on alice's computer: bob reads until when, and is told to ask alice himself.
- away: bob's computer sleeps for a moment, and alice lets him go on meanwhile: awake, he writes as before, for longer,
  with nobody asked (src/daemon/away.rs holds what he had, and the two do not get in each other's way).
- slept: his time, given by an invitation, runs out while his computer sleeps: alice reads that and can let him back in;
  awake he reads it too, keeps what he was writing, asks, and joins and writes again.
- several: on the Team page, three rights given at once ask one window that names all three; taking back is at once.
"""
import json, os, re, signal, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S, page_back_live as L, page_invited as I
from page_story import Step, until, checkout

SIZES = ((1440, 900), (1280, 640), (720, 1000))


# bob's end and what lets him go on are drawn, and touch neither the band, its words nor his name
CLEAR = """(()=>{const g=document.querySelector('#ends .lg9');if(!g)return false;const R=e=>e.getBoundingClientRect(),a=R(g),
 e=g.closest('.end'),hit=b=>b.width&&a.left<b.right&&b.left<a.right&&a.top+4<b.bottom&&b.top<a.bottom-4,W=[];
 // the words themselves, wherever they stand in a row (a box may be wider than its words)
 const t=document.createTreeWalker(document.querySelector('#ends'),NodeFilter.SHOW_TEXT);
 for(let n;n=t.nextNode();){const p=n.parentElement;if(!n.data.trim()||p.closest('.lg9')||!p.checkVisibility({visibilityProperty:true,opacityProperty:true}))continue;const r=document.createRange();r.selectNodeContents(n);W.push(...r.getClientRects())}
 const n=e.querySelector('b'),tr=e.querySelector('.kn9 .tr');
 return a.width>60&&a.right<=innerWidth&&n.scrollWidth<=n.clientWidth+1&&!W.some(hit)&&!(tr&&hit(R(tr)))})()"""


# no two of these overlap: each person's row, and each line and press in the column under them
APART = """(()=>{const r=[...document.querySelectorAll('#ends .end,#todo>*')].map(e=>e.getBoundingClientRect()).filter(b=>b.width&&b.height);
 return !document.querySelector('#ends .lg9')&&r.length>2&&r.every((a,i)=>a.right<=innerWidth+1&&r.every((b,j)=>j<=i||!(a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1)))})()"""


def seam(P, who, name, value):
    """A debug build's test seam: a file in that Huddle's folder (src/daemon/longer.rs, invited.rs); None takes it away."""
    p = os.path.join(P.hh(who), name)
    if value is None:
        if os.path.exists(p):
            os.remove(p)
        return
    os.makedirs(P.hh(who), exist_ok=True)
    with open(p, "w") as f:
        f.write(str(value))


def shots(P, tag, who=("alice", "bob")):
    if not os.environ.get("ENDS_SHOTS"):
        return
    for w in who:
        for dark in (False, True):
            P.do(w, "dark", dark=dark)
            for wd, ht in SIZES:
                P.B("size", w, width=wd, height=ht)
                time.sleep(1)
                if tag == "asleep":  # his row says until when it is kept for him, and nothing stands on it or on the next row
                    P.check(f"at {wd} bob's row and what is under it touch nothing", until(lambda: L.ev(P, w, APART), 5), L.ev(P, w, "document.querySelector('#ends').innerText"))
                if tag == "soon" and w == "alice":  # what is in the drawing is in the picture
                    P.check(f"at {wd} the end and Go on stand at bob's row, clear of the band and its words", until(lambda: L.ev(P, w, CLEAR), 5), L.ev(P, w, CLEAR))
                P.shot(w, f"{tag}-{w}-{wd}-{'dark' if dark else 'light'}")
        P.do(w, "dark", dark=False)
        P.B("size", w, width=1440, height=900)
        time.sleep(0.4)


def side(P, who):
    return L.ev(P, who, "['#map','#dock'].map(q=>document.querySelector(q)?.innerText||'').join('\\n')") or ""


def says(P, who, text, s=15):
    return until(lambda: re.search(text, side(P, who)), s)


def box(P, who):
    return L.ev(P, who, "document.querySelector('#msg')?.value??null")


def label(P, who):
    return L.ev(P, who, "document.querySelector('#send')?.getAttribute('aria-label')") or ""


def grants(P, who="alice", to="bob"):
    return [g for g in json.loads(P.cli(who, "grants", "--json")) if g["grantee"] == to and g["state"] == "live"]


def part_goes(old=False):
    P = S.Part("old" if old else "goes", {"alice": "mbp", "bob": "xps"}, write=True)
    if old:
        P.extra = {"alice": {"HUDDLE_TEST_NO_FEATURE": "longer-v1"}}
    try:
        L.live_pair(P, drive=False)
        P.click("alice", "bob: Writes to Claude")
        P.confirm("alice")
        P.check("bob writes", until(lambda: label(P, "bob") == "Send to Claude", 20), side(P, "bob")[:900])
        P.check("while there is time, no page says anything of it",
                not re.search(r"until \d\d:\d\d|extend", side(P, "alice") + side(P, "bob"), re.I), side(P, "alice")[:1200])
        P.fill("bob", "What should Claude do?", "half a thought of bob's")
        for w in ("alice", "bob"):
            seam(P, w, "longer-soon-secs", 5 * 3600)
        P.check("bob reads until when, and that what he writes stays", says(P, "bob", r"Your access expires at \d\d:\d\d\. Everything you\u2019ve seen and drafted stays with you\."), side(P, "bob")[:1500])
        if old:
            P.check("an older Huddle on alice's computer: he is told to ask her himself, and nothing is offered that cannot work",
                    says(P, "bob", "Ask alice directly to extend") and "Ask alice to extend" not in side(P, "bob"), side(P, "bob")[:1500])
            return P
        P.check("alice reads it at his row", says(P, "alice", r"until \d\d:\d\d"), side(P, "alice")[:1500])
        shots(P, "soon")
        # he asks, she says not now
        P.click("bob", "Ask alice to extend")
        P.check("bob reads that he asked", says(P, "bob", r"Asked alice to extend at"), side(P, "bob")[:1500])
        P.check("alice reads that he asks", says(P, "alice", r"bob asked to extend access in"), side(P, "alice")[:1500])
        shots(P, "asks")
        P.click("alice", "Not now")
        P.check("bob reads not now, and may ask again", says(P, "bob", r"alice declined for now") and says(P, "bob", "Ask again"), side(P, "bob")[:1500])
        P.check("... and alice's page no longer asks", until(lambda: "asked to extend" not in side(P, "alice"), 10), side(P, "alice")[:1500])
        had = {g["right"]: g["expires_at"] for g in grants(P) if not g.get("session") or g["right"] == "drive"}
        P.click("bob", "Ask again")
        P.check("alice is asked again", says(P, "alice", r"bob asked to extend access in"), side(P, "alice")[:1500])
        P.click("alice", "Extend bob\u2019s access", loose=True)
        w = P.confirm("alice")
        P.check("one window names what runs out, and until when: not the right to write, which lasts longer than that",
                "Watch in full" in w and "Drive" not in w and re.search(r"until \d\d:\d\d", w), w)
        for x in ("alice", "bob"):
            seam(P, x, "longer-soon-secs", 1800)
        P.check("bob's line and alice's are gone", until(lambda: not re.search(r"until \d\d:\d\d|extend", side(P, "bob") + side(P, "alice"), re.I), 20),
                side(P, "alice")[:1200] + side(P, "bob")[:1200])
        now = {}
        for g in grants(P):
            now[g["right"]] = max(now.get(g["right"], 0), g["expires_at"])
        P.check("it lasts longer now, and the other stands", now["watch-full"] > had["watch-full"] and now["drive"] == had["drive"], [had, now])
        P.check("what bob was writing is still in his box, and he still writes",
                box(P, "bob") == "half a thought of bob's" and label(P, "bob") == "Send to Claude", [box(P, "bob"), label(P, "bob")])
        P.click("bob", "Send to Claude")
        P.see("alice", "fake reply to: half a thought", ms=30000)
        # she sees it coming and lets him go on without being asked: the press at his row
        for x in ("alice", "bob"):
            seam(P, x, "longer-soon-secs", 9 * 3600)
        P.check("alice reads it at his row again", says(P, "alice", r"until \d\d:\d\d"), side(P, "alice")[:1200])
        time.sleep(1)
        P.click("alice", "bob: Sees")
        P.check("taking back is still at once, with no window", until(lambda: label(P, "bob").startswith("Suggest"), 15), label(P, "bob"))
        for w in ("alice", "bob"):
            P.says_true(w, "goes")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def part_old():
    return part_goes(old=True)


def part_out():
    P = I.Counted("out", {"alice": "mbp", "bob": "xps"})
    holds = os.path.join(P.D, "holds")
    os.makedirs(holds)
    P.extra = {"alice": {"HUDDLE_FAKE_HOLD_DIR": holds}}
    try:
        code = checkout(P, "alice")
        I.claude_was_here(P, "alice", code)
        seam(P, "alice", "invited-gives-mins", 1)
        for w in ("alice", "bob"):
            seam(P, w, "longer-soon-secs", 50)
        I.start_session(P)
        P.click("alice", "Copy the invitation")
        msg = P.do("alice", "clipboard") or ""
        P.open_huddle("bob")
        P.click("bob", "Open an invitation", loose=True)
        P.fill("bob", "Invite, team link, or four words", msg)
        P.see("bob", "alice invites you into Claude Code.", ms=30000)
        P.fill("bob", "Your name", "bob")
        P.click("bob", "Join as bob")
        P.check("bob is in it and writes", until(lambda: label(P, "bob").startswith("Send to"), 60), P.text("bob")[:1200])
        I.ask(P, "alice", "HOLD: a")
        I.ask(P, "bob", "a prompt of bob's that waits")
        P.check("bob's prompt waits", says(P, "alice", "a prompt of bob.s that waits"), side(P, "alice")[:1200])
        P.fill("bob", "What should Claude do?", "half a thought of bob's")
        P.check("bob reads until when", says(P, "bob", r"Your access expires at \d\d:\d\d", 40), side(P, "bob")[:1200])
        P.check("bob's time runs out: his page says so", until(lambda: "with you for is over" in side(P, "bob") or "access expired" in side(P, "bob"), 80), side(P, "bob")[:1500])
        t = side(P, "bob")
        P.check("... keeps what he was writing, and the prompt of his that had not gone in",
                "half a thought of bob's" in t and "a prompt of bob's that waits" in t, t[:2000])
        P.check("alice reads whose time ran out, and can let him back in", says(P, "alice", r"bob.s access expired at") and "Let bob back in" in side(P, "alice"), side(P, "alice")[:1500])
        P.check("... and why it did not go in: his time ended, not the session", "The session ended" not in t and "Your time to write ended" in t, t[:2000])
        P.check("alice's page does not say he left", "bob\nleft" not in side(P, "alice") and "bob left" not in side(P, "alice"), side(P, "alice")[:1500])
        gap = "(()=>{const R=l=>[...document.querySelectorAll('#todo button')].find(b=>b.textContent.trim()===l)?.getBoundingClientRect(),a=R('Let bob back in'),b=R('Not now');return a&&b?(b.top>=a.bottom-1?99:b.left-a.right):null})()"
        P.check("... its two presses stand apart", (L.ev(P, "alice", gap) or 0) >= 10, L.ev(P, "alice", gap))
        shots(P, "over")
        seam(P, "alice", "invited-gives-mins", None)
        for w in ("alice", "bob"):
            seam(P, w, "longer-soon-secs", None)
        P.click("bob", "Ask alice to extend")
        P.check("alice reads that he asks", says(P, "alice", r"bob asked to extend access in"), side(P, "alice")[:1500])
        n = dict(P.n["alice"])
        P.click("alice", "Extend bob\u2019s access", loose=True)
        w = P.confirm("alice")
        P.check("one press and one window, which names both rights", P.n["alice"]["presses"] == n["presses"] + 1
                and P.n["alice"]["windows"] == n["windows"] + 1 and "Watch in full" in w and "Drive" in w, w)
        P.check("bob reads that he can join again", says(P, "bob", r"alice extended your access until"), side(P, "bob")[:1500])
        P.click("bob", "Rejoin", loose=True)
        P.check("in again, he writes at once, with nothing more for alice to press", until(lambda: label(P, "bob").startswith("Send to"), 30), side(P, "bob")[:1500])
        P.check("... with what he was writing in his box", "half a thought of bob's" in (box(P, "bob") or ""), box(P, "bob"))
        P.check("alice's page says nothing of it any more", until(lambda: not re.search("expired|extend|rejoin", side(P, "alice"), re.I), 15), side(P, "alice")[:1500])
        shots(P, "again", ("bob",))
        P.click("bob", "Restore to prompt box", loose=True)
        P.check("the prompt that waited is one press from his box, after what he was writing",
                until(lambda: (box(P, "bob") or "").split("\n\n") == ["half a thought of bob's", "a prompt of bob's that waits"], 5), box(P, "bob"))
        gs = grants(P)
        P.check("the rights are for this session and bob's one computer alone", len(gs) == 2 and all(g.get("session") for g in gs), gs)
        open(os.path.join(holds, "a"), "w").close()
        time.sleep(2)
        P.click("bob", "Send to Claude")
        P.check("what he sends goes in", says(P, "alice", "fake reply to: ", 30) and says(P, "alice", "half a thought", 20), side(P, "alice")[:1500])
        sid = L.ev(P, "alice", "HUD.nav.shown()")
        L.api(P, "alice", f"act({json.dumps(sid)},{{act:'end'}})")
        P.check("the session ends, and the rights given again end with it", until(lambda: not grants(P), 20), grants(P))
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def part_several():
    P = S.Part("several", {"alice": "mbp", "bob": "xps"}, write=True)
    try:
        S.team_cli(P)
        P.cli("alice", "setup", "--no-service")
        P.cli("alice", "project", "create", "api", "--repo", "acme/api")
        P.cli("alice", "project", "add", "api", "bob")
        until(lambda: "api" in P.cli("bob", "project"), 30)
        P.open_huddle("alice")
        P.click("alice", "Team")
        P.click("alice", "bob", loose=True)
        P.click("alice", "Drive when handed the wheel", role="switch", loose=True)
        w = P.confirm("alice")
        P.check("one window names both rights, and until when", "Watch in full:" in w and "Drive:" in w and "Approve commands:" not in w
                and re.search(r"until \d\d:\d\d", w), w)
        rights = lambda: {g["right"] for g in grants(P)}
        P.check("one answer gives the two, each a right of its own", until(lambda: rights() == {"watch-full", "drive"}, 10), rights())
        P.check("bob's computer holds the two", until(lambda: len(grants(P, "bob")) == 2, 15), grants(P, "bob"))
        P.check("no second window comes", not until(lambda: P.B("eval", "alice", js="document.querySelector('.cw9b strong,.cwin strong')?.textContent||null").get("value"), 3))
        shots(P, "several", ("alice",))
        P.click("alice", "Approve commands", role="switch", loose=True)
        w = P.confirm("alice")
        P.check("approving stands apart: its window names it alone", "approve commands" in w and "Watch in full:" not in w and "Drive:" not in w, w)
        P.check("bob holds the three", until(lambda: rights() == {"watch-full", "drive", "approve"}, 10), rights())
        P.click("alice", "2 h", role="radio")
        P.click("alice", "Let bob go on until", loose=True)
        w = P.confirm("alice")
        P.check("a longer time for what bob holds: one window names all three rights", all(x in w for x in ("Watch in full:", "Drive:", "Approve commands:")), w)
        P.click("alice", "Watch in full", role="switch", loose=True)
        P.check("watching taken back: driving, which needs it, goes with it, at once and with no window; approving stays",
                until(lambda: rights() == {"approve"}, 10), rights())
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def row(P, who, p="bob"):
    return L.ev(P, who, f"document.querySelector('.end[data-p=\"{p}\"]')?.innerText||''") or ""


def part_away():
    P = S.Part("away", {"alice": "mbp", "bob": "xps"}, write=True)
    pid = None
    try:
        L.live_pair(P, drive=False)
        P.click("alice", "bob: Writes to Claude")
        P.confirm("alice")
        P.check("bob writes", until(lambda: label(P, "bob") == "Send to Claude", 20), side(P, "bob")[:900])
        P.fill("bob", "What should Claude do?", "half a thought of bob's")
        had = {g["right"]: g["expires_at"] for g in grants(P)}
        seam(P, "alice", "longer-soon-secs", 5 * 3600)
        pid = P.pid("bob")
        os.kill(pid, signal.SIGSTOP)
        P.check("alice's page says bob is away with Take back at his row, and when his time runs out under the people",
                until(lambda: "away" in row(P, "alice") and "Take back" in row(P, "alice") and re.search(r"What you let bob do here runs out at \d\d:\d\d", side(P, "alice")), 30), side(P, "alice")[:900])
        shots(P, "asleep", ("alice",))
        P.click("alice", "Let bob go on", loose=True)
        P.confirm("alice")
        P.check("carried on, what is held for him is as it was", until(lambda: max(g["expires_at"] for g in grants(P) if g["right"] == "watch-full") > had["watch-full"], 10)
                and "away" in row(P, "alice"), row(P, "alice"))
        os.kill(pid, signal.SIGCONT)
        pid = None
        P.check("awake, he writes again, and nobody was asked", until(lambda: "away" not in row(P, "alice") and label(P, "bob") == "Send to Claude", 40), side(P, "bob")[:1200])
        P.check("... with what he was writing in his box", box(P, "bob") == "half a thought of bob's", box(P, "bob"))
        P.check("... and his computer holds the later end", until(lambda: max([g["expires_at"] for g in grants(P, "bob") if g["right"] == "watch-full"] or [0]) > had["watch-full"], 20), grants(P, "bob"))
        P.click("bob", "Send to Claude")
        P.see("alice", "fake reply to: half a thought", ms=30000)
    except Exception as e:
        P.check("the story goes on in the page", False, repr(e)[:900])
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        if pid:
            os.kill(pid, signal.SIGCONT)
        P.finish()
    return P


def part_slept():
    P = I.Counted("slept", {"alice": "mbp", "bob": "xps"})
    pid = None
    try:
        code = checkout(P, "alice")
        I.claude_was_here(P, "alice", code)
        seam(P, "alice", "invited-gives-mins", 1)
        I.start_session(P)
        P.click("alice", "Copy the invitation")
        msg = P.do("alice", "clipboard") or ""
        P.open_huddle("bob")
        P.click("bob", "Open an invitation", loose=True)
        P.fill("bob", "Invitation, team link or four words", msg)
        P.see("bob", "alice invites you into Claude Code.", ms=30000)
        P.fill("bob", "Your name", "bob")
        P.click("bob", "Join as bob")
        P.check("bob is in it and writes", until(lambda: label(P, "bob").startswith("Send to"), 40), P.text("bob")[:1200])
        P.fill("bob", "What should Claude do?", "half a thought of bob's")
        pid = P.pid("bob")
        os.kill(pid, signal.SIGSTOP)
        P.check("bob's computer sleeps: alice's page says he is away", until(lambda: "away" in row(P, "alice"), 25), row(P, "alice"))
        P.check("his time runs out meanwhile: alice reads it, with nothing held any more, and can let him back in",
                says(P, "alice", r"bob.s time here ran out at", 70) and "Let bob back in" in side(P, "alice") and "Take back" not in row(P, "alice"), side(P, "alice")[:1500])
        seam(P, "alice", "invited-gives-mins", None)
        os.kill(pid, signal.SIGCONT)
        pid = None
        P.check("awake, bob reads that it is over, and can ask", says(P, "bob", "Ask alice to go on", 60), side(P, "bob")[:1500])
        P.check("... what he was writing is kept, and he does not write", "half a thought of bob's" in side(P, "bob") and not label(P, "bob").startswith("Send to"), side(P, "bob")[:1500])
        shots(P, "awake", ("bob",))
        P.click("bob", "Ask alice to go on")
        P.check("alice reads that he asks", says(P, "alice", r"bob asks to go on in"), side(P, "alice")[:1500])
        P.click("alice", "Let bob go on", loose=True)
        w = P.confirm("alice")
        P.check("one window names both rights", "Watch in full" in w and "Drive" in w, w)
        P.click("bob", "Join again", loose=True, ms=20000)
        P.check("in again, he writes at once", until(lambda: label(P, "bob").startswith("Send to"), 30), side(P, "bob")[:1500])
        P.check("... with what he was writing in his box", "half a thought of bob's" in (box(P, "bob") or ""), box(P, "bob"))
    except Exception as e:
        P.check("the story goes on in the page", False, repr(e)[:900])
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        if pid:
            os.kill(pid, signal.SIGCONT)
        P.finish()
    return P


def part_answers(old=False):
    """alice lets bob answer the deletes, commits and pushes of her live session; carol, who only watches, reads who
    answers them, before one is asked, while it waits and after it is taken back. With `old`, alice's Huddle is one that
    does not say it: carol's page says nothing untrue and goes on working."""
    from back_soon import carol_in
    P = S.Part("answers-old" if old else "answers", {"alice": "mbp", "bob": "xps", "carol": "nuc"}, write=True)
    if old:
        P.extra = {"alice": {"HUDDLE_TEST_NO_FEATURE": "answers-v1"}}
    band = lambda who, p: L.ev(P, who, f"(()=>{{const g=[...document.querySelectorAll('.kn9')].find(e=>e.getAttribute('aria-label')===\"{p}\");"
                               "return g?[...g.querySelectorAll('button')].map(b=>(b.getAttribute('aria-pressed')==='true'?'*':'')+b.getAttribute('aria-label')):null})()") or []
    last = "Answers deletes, commits and pushes"
    try:
        L.live_pair(P, guests=("bob", "carol"), after_team=carol_in)
        P.open_huddle("carol")
        P.click("carol", "Join", ms=30000)
        P.click("carol", "Open", ms=30000)
        P.see("carol", "fake reply to: Say hello", ms=30000)
        on = lambda who, p: [x.split(": ")[-1].lstrip("*") for x in band(who, p) if x.startswith("*")]
        if not old:
            P.check("before: carol reads that bob answers nothing", until(lambda: len(band("carol", "bob")) == 3 and on("carol", "bob") == ["Sees"], 15), band("carol", "bob"))
        P.click("alice", f"bob: {last}", loose=True, ms=20000)
        P.confirm("alice")
        P.check("alice's page: bob answers them", says(P, "alice", "bob answers the deletes, commits and pushes"), side(P, "alice")[:1500])
        if old:
            time.sleep(4)
            for who, p in (("carol", "bob"), ("bob", "You")):
                P.check(f"{who}'s page, which alice's older Huddle does not tell, leaves it out rather than say that nobody does",
                        band(who, p) and not any(last in x for x in band(who, p)), band(who, p))
        else:
            P.check("carol reads that bob answers them, though he only watches", until(lambda: on("carol", "bob") == ["Sees", last], 8), band("carol", "bob"))
            P.check("bob reads it of himself", until(lambda: on("bob", "You") == ["Sees", last], 8), band("bob", "You"))
            P.check("... and carol that she does not", on("carol", "You") == ["Sees"] and len(band("carol", "You")) == 3, band("carol", "You"))
            shots(P, "given", ("bob", "carol"))
        L.send(P, "alice", "RUN: git commit --allow-empty -m x")
        P.see("bob", "Open the window", ms=60000)
        P.check("a commit: carol reads that it waits for bob", says(P, "carol", "for bob to approve this") and "Only alice" not in side(P, "carol"), side(P, "carol")[:900])
        P.click("bob", "Deny")
        P.see("alice", "fake reply to: RUN: git commit", ms=30000)
        time.sleep(1)
        L.send(P, "alice", "RUN: ls")
        P.see("alice", "Allow once", ms=60000)
        P.check("what is none of these waits for alice, and carol reads so", says(P, "carol", "waits for alice to allow"), side(P, "carol")[:900])
        time.sleep(1)
        P.click("alice", "Allow once")
        P.see("alice", "fake reply to: RUN: ls", ms=30000)
        if not old:
            P.click("alice", "bob: Writes to Claude", loose=True)  # (he has the right to: no window)
            P.check("bob writes too: carol reads all three", until(lambda: on("carol", "bob") == ["Sees", "Writes to Claude", last], 15), band("carol", "bob"))
            P.click("alice", f"bob: {last}", loose=True)
            t0 = time.time()
            ok = until(lambda: on("carol", "bob") == ["Sees", "Writes to Claude"], 8)
            P.check("taken back: carol's page says so at once", ok and time.time() - t0 < 2, (time.time() - t0, band("carol", "bob")))
        for w in ("alice", "bob", "carol"):
            P.says_true(w, "answers")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


PARTS = {"answers": part_answers, "answers-old": lambda: part_answers(old=True), "goes": part_goes, "out": part_out, "old": part_old, "several": part_several, "away": part_away, "slept": part_slept}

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
