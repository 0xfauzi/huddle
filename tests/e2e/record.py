"""Leaving, coming back and the record, in a live session of two people, against real daemons (page_story's Part;
the session as page_back_live.live_pair: alice hosts, bob joins). In about a minute:

    build && clean python3 tests/e2e/record.py

alice writes a decision and bob sees it; bob closes his page and alice's page says "left" within a few seconds (the
page's goodbye, not the half minute a lost page waits); bob comes back and is told what happened since he left;
alice ends the session and both read the record, whose text names the turns, the decision and the computer it was
counted on. Text a person writes is shown as text, never as markup.
"""
import re
import os, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
import page_back_live as L
from page_story import until

DECIDED = "Keep tries at 5 <b>today</b>"  # markup, to see it shown as text


def ends(P, who):
    return L.ev(P, who, "[...document.querySelectorAll('#ends .end')].map(e=>e.innerText.replace(/\\n/g,' ')).join('|')") or ""


def run():
    P = S.Part("record", {"alice": "mbp", "bob": "xps"})
    try:
        L.live_pair(P)
        P.click("alice", "Record a decision")
        P.fill("alice", "What did you decide?", DECIDED)
        P.click("alice", "Record decision")
        P.check("bob sees the decision as text", until(lambda: re.search(r"alice decided at \d\d:\d\d: " + re.escape(DECIDED), P.text("bob")), 15) is not None, P.text("bob")[-900:])
        P.check("no markup from the decision",
                not L.ev(P, "bob", "[...document.querySelectorAll('#todo b')].some(e=>e.textContent==='today')"))
        t0 = time.time()
        L.ev(P, "bob", "setTimeout(()=>location.href='about:blank',0),1")  # leaving the page, as closing its tab does
        time.sleep(0.5)
        P.B("close", "bob")
        P.check("alice sees bob left soon after his page closed", until(lambda: "bob left" in ends(P, "alice"), 10),
                f"{time.time() - t0:.1f}s: {ends(P, 'alice')}")
        L.send(P, "alice", "Say more")
        P.see("alice", "fake reply to: Say more", ms=30000)
        P.open_huddle("bob")
        P.click("bob", "Join", ms=30000)
        P.click("bob", "Open", ms=30000)
        P.check("bob is told what happened since he left",
                until(lambda: re.search(r"While you were away(, at | \()\d\d:\d\d", P.text("bob")) and "alice drove 1 turn." in P.text("bob"), 15))
        P.B("reload", "bob")
        time.sleep(4)
        P.check("a reload is not a leave", "bob left" not in ends(P, "alice") and "Leave" in P.text("bob"), ends(P, "alice"))
        P.click("alice", "End session")
        P.click("alice", "End session", within="End this live session?")
        for who in ("alice", "bob"):
            P.click(who, "View summary", ms=20000)
            P.check(f"{who} reads the record", until(lambda: "Generated from session events" in P.text(who), 10))
        rec = L.ev(P, "bob", "[...HUD.rec9.recs.values()].map(v=>v.rec&&v.rec.text).filter(Boolean)[0]||''")
        P.check("the record's text names turns, decision and computer",
                all(w in rec for w in ("Turns: alice 2", f"Decided: {DECIDED} (alice", "kept on xps.")), rec)
    except Exception as e:
        P.check("no step failed", False, f"{type(e).__name__}: {e}")
        for w in P.opened:
            P.shot(w, "failed")
    P.finish()
    return P


if __name__ == "__main__":
    P = run()
    bad = [n for n, ok, *_ in P.results if not ok]
    print(f"\n{len(P.results) - len(bad)}/{len(P.results)} checks passed" + (f"; failed: {bad}" if bad else ""))
    if not bad and os.environ.get("HUDDLE_E2E_KEEP") != "1":
        import shutil
        shutil.rmtree(S.TOP, ignore_errors=True)
    sys.exit(1 if bad else 0)
