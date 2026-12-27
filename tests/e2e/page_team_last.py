"""The team lane's moments, as pictures beside the agreed drawings (moments 1, 3, 6; the team page; held mail):
    build && python3 tests/e2e/page_team_last.py [one|three|six|team]
Each part brings two Huddles into the moment's state and takes pictures at 1440 light, 1440 dark and 720."""
import os, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_back_live as L
import page_day as pd
import page_rights
import page_story as S
from page_story import until


def three_ways(P, who, what):
    P.do(who, "size", width=1440, height=900)
    time.sleep(1)
    P.shot(who, what)
    for name, width, dark in (("dark", 1440, True), ("720", 720, False)):
        P.do(who, "size", width=width, height=900)
        P.do(who, "dark", dark=dark)
        time.sleep(1)
        P.shot(who, f"{what}-{name}")
    P.do(who, "dark", dark=False)
    P.do(who, "size", width=1440, height=900)
    time.sleep(.5)


def one_six():
    """1: bob, in web-bob, asks alice in; alice, in her own live session, reads the knock. 6: bob's Claude asks alice."""
    P = S.Part("tl-one", {"alice": "mbp", "bob": "xps"})
    m = None
    try:
        L.live_pair(P, join=False)
        cb = L.checkout(P, "bob")
        page_rights.session(P, "bob", "web-bob", cb, "Why does test_retry.py take so long when every call fails?")
        P.open_huddle("bob")
        time.sleep(3)
        # bob's own live session, as alice started hers
        P.click("bob", "Start it", ms=30000)
        time.sleep(1)
        if "Start in ~/code/api" in P.text("bob"):
            P.click("bob", "Start in ~/code/api")
        P.confirm("bob")
        P.see("bob", "You drive", ms=60000)
        P.click("bob", "Open")
        L.send(P, "bob", "Why does test_retry.py take so long when every call fails?")
        P.see("bob", "fake reply to:", ms=30000)
        P.click("bob", "Ask someone in", ms=15000)
        P.fill("bob", "Why (they read it first)", "the last retry calls twice, why?")
        P.click("bob", "Ask alice")
        time.sleep(2)
        if P.code_shown("bob", ms=4000):
            P.confirm("bob")
        P.see("alice", "asks you to look at", ms=30000)
        time.sleep(1.5)
        three_ways(P, "alice", "m1-alice")
        three_ways(P, "bob", "m1-bob")
        print("alice text:", P.text("alice")[:1500], flush=True)

        class W:
            env, bg = P.env, []
        P.click("alice", "Not now", within="asks you to look at", ms=10000)
        time.sleep(1)
        sid = L.ev(P, "bob", "(HUD.core.view().sessions.find(s=>s.mine&&s.live&&!s.end)||{}).id") or "web-bob"
        print("bob's live session:", sid, flush=True)
        m = pd.mcp(W, "bob", sid, cb)
        m.call(7, "tools/call", {"name": "ask_person", "arguments": {
            "person": "alice", "question": "How many retries does the team allow at most?"}})
        P.see("bob", "wants to ask alice", ms=20000)
        time.sleep(1)
        P.shot("bob", "m6-bob-sends")
        P.click("bob", "Send to alice")
        P.see("alice", "asks you, for bob", ms=20000)
        time.sleep(1.5)
        three_ways(P, "alice", "m6-alice")
        three_ways(P, "bob", "m6-bob")
        P.do("alice", "eval", js="HUD.nav.place('team')")
        time.sleep(2)
        three_ways(P, "alice", "team-alice")
        P.do("bob", "eval", js="HUD.nav.place('team')")
        time.sleep(2)
        three_ways(P, "bob", "team-bob")
    except S.Step as e:
        P.check("the part ran to its end", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        if m:
            m.kill()
        P.finish()
    return P


def three():
    """3: bob follows alice's live session, suggests; alice sends it with his words."""
    P = S.Part("tl-three", {"alice": "mbp", "bob": "xps"})
    try:
        L.live_pair(P, drive=False)
        L.send(P, "bob", "Fix line 11 so it re-raises the last error instead of calling again", suggest=True)
        time.sleep(1.5)
        three_ways(P, "alice", "m3-alice-offered")
        P.click("alice", "Send bob\u2019s to Claude", within="Fix line 11", ms=20000)
        P.see("bob", "fake reply to:", ms=30000)
        time.sleep(2)
        three_ways(P, "alice", "m3-alice")
        three_ways(P, "bob", "m3-bob")
    except S.Step as e:
        P.check("the part ran to its end", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


if __name__ == "__main__":
    want = sys.argv[1:] or ["one", "three"]
    ok = True
    for w in want:
        P = {"one": one_six, "three": three}[w]()
        ok = ok and all(o for _, o in P.results)
    sys.exit(0 if ok else 1)
