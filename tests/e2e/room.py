"""The page as the room (docs/page.md, "The room"): alice asks bob in from her live session's page, bob reads the
knock on the header's black line, presses Look once and is in the session; alice reads that bob follows, then that
he is writing (the mark, never the words). Against real daemons, with Huddle's stand-in for Claude Code:

    build && clean python3 tests/e2e/room.py

Needs the strip of working together (src/daemon/web/strip.rs); a Huddle without it draws none of this, and the
script says so and stops.
"""
import os, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
import page_back_live as L

from page_story import until

# every state the side of bob's page stands in, from a press on
SIDE = """(()=>{window.SIDE=[];const f=()=>{const t=document.querySelector('#todo')?.innerText.replace(/\\s*\\n\\s*/g,' | ')||'';
 if(SIDE.at(-1)!==t)SIDE.push(t);requestAnimationFrame(f)};f()})()"""


ASKED = [0.0]


def ask_bob(P, words):
    """Alice asks bob in; not within ten seconds of the last time, which Huddle does not send."""
    time.sleep(max(0, ASKED[0] + 10.5 - time.time()))
    P.click("alice", "Ask someone in", ms=15000)
    P.fill("alice", "Why (they read it first)", words)
    time.sleep(0.5)
    P.click("alice", "Ask bob")
    ASKED[0] = time.time()
    return until(lambda: words in L.ev(P, "bob", "document.querySelector('#todo').innerText"), 15)


def asked_back(P):
    """One who left and is asked in again has one way back in, and either way of joining answers who asked."""
    for n, way in enumerate(("Look", "Join again")):
        words = f"once more, {n + 1}"
        P.click("bob", "Leave")
        P.see("bob", "You left at", ms=15000)
        P.check("bob left: Join again is the way back in", until(lambda: "Join again" in P.text("bob"), 15), P.text("bob")[:600])
        P.check("bob reads in the side that alice asks again", ask_bob(P, words), P.text("bob")[:600])
        side = L.ev(P, "bob", "document.querySelector('#todo').innerText")
        P.check("asked in again: Look, and no Join again beside it", "Look" in side and "Join again" not in side, side)
        if way == "Join again":
            P.click("bob", "In 10 minutes", ms=10000)
            P.check("put off: Join again is there", until(lambda: "Join again" in P.text("bob"), 15), P.text("bob")[:600])
        L.ev(P, "bob", SIDE)
        P.click("bob", way, within=words if way == "Look" else None)
        P.check(f"{way} puts bob back in", until(lambda: "Your suggestion" in P.text("bob"), 30), P.text("bob")[:800])
        seen = L.ev(P, "bob", "SIDE.slice(SIDE.findIndex(t=>t.includes('Joining again')))")
        P.check(f"... and from the press on no other way in was offered ({way})",
                "Joining again" in seen[0] and not [t for t in seen if "Join again" in t or "asks you to look" in t], seen)
        P.check(f"alice's question is answered by {way}", until(lambda: L.ev(P, "bob", "HUD.room.waits().length") == 0
                and L.ev(P, "alice", "HUD.room.strip.asked.find(o=>o.kind==='knock').stage") == "looking", 15),
                L.ev(P, "alice", "JSON.stringify(HUD.room.strip.asked)"))


def go(P):
    L.live_pair(P, drive=False, join=False)
    P.open_huddle("bob", scale=L.SCALE)
    if L.ev(P, "alice", "HUD.room&&HUD.room.gone"):
        P.check("this Huddle has the strip of working together", False, "GET /api/together/strip is missing")
        return
    P.click("alice", "Ask someone in", ms=15000)
    P.fill("alice", "Note (shown to them first)", "the retry calls twice, why?")
    # "Write to bob" comes in above the form when bob's link is heard, and moves it: a press within a quarter of a second of
    # that is left out on purpose (page.js, SLID), and no person reads and presses that fast
    until(lambda: "Write to bob" in P.text("alice"), 15)
    time.sleep(0.5)
    P.click("alice", "Ask bob")
    ASKED[0] = time.time()
    P.check("alice reads where her knock is", until(lambda: "Asked bob to look at" in P.text("alice"), 15), P.text("alice")[-600:])
    P.check("bob's tab counts it", until(lambda: L.ev(P, "bob", "document.title").startswith("(1)"), 15), L.ev(P, "bob", "document.title"))
    P.check("bob reads the knock and its words", until(lambda: "the retry calls twice, why?" in P.text("bob"), 15), P.text("bob")[:600])
    L.shot(P, "bob", "knock")
    L.ev(P, "bob", "document.querySelector('#waits .kl9').click()")
    P.check("Look puts bob in the session", until(lambda: "Your suggestion" in P.text("bob"), 30), P.text("bob")[:800])
    P.check("alice reads that bob follows", until(lambda: "follows" in P.text("alice"), 15), P.text("alice")[-800:])
    seen = False
    for i in range(16):  # bob types, as a person does, for a few seconds
        L.ev(P, "bob", f"(()=>{{const t=document.getElementById('msg');t.focus();t.value='the second call'+'.'.repeat({i});t.dispatchEvent(new Event('input',{{bubbles:true}}))}})()")
        time.sleep(.4)
        if "is writing" in P.text("alice"):
            seen = True
            break
    P.check("alice reads that bob is writing", seen, L.ev(P, "alice", "JSON.stringify(HUD.room.strip.sessions)") + P.text("alice")[-300:])
    P.check("and never his words", "the second call" not in P.text("alice"), "")
    P.check("bob reads who sees that he writes", "alice sees that you are writing" in P.text("bob"), P.text("bob")[:800])
    L.shot(P, "alice", "follows-writing")
    asked_back(P)
    for w in ("alice", "bob"):
        log = S.text_of(os.path.join(P.D, w, "daemon.log"))
        P.check(f"{w}'s log holds neither the knock's words nor a draft", "retry calls twice" not in log and "second call" not in log, "")


if __name__ == "__main__":
    P = L.run("room", {"alice": "mbp", "bob": "xps"}, go)
    bad = [n for n, ok in P.results if not ok]
    print(f"\n{len(P.results) - len(bad)}/{len(P.results)} checks passed" + (f"; failed: {bad}" if bad else ""), flush=True)
    sys.exit(1 if bad else 0)
