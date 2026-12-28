"""A press holds while the page changes under it, as two people (about 15 seconds).

A person holds a mouse button down for about a tenth of a second. A browser gives no click when the button pressed was
taken out of the page, or put back, between down and up; a redraw in that moment used to lose bob's Join without a word
(about one press in thirty on a page that had just opened). Here bob's page is told to redraw on every frame while he
holds Join, and he is in alice's session all the same; then the same with a press held for longer than the page waits.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S, page_back_live as L

DRAW = "HUD.wheelCtx.redraw()"


def go(P):
    L.live_pair(P, drive=False, join=False)
    P.open_huddle("bob")
    P.see("bob", "Join", ms=30000)
    P.do("bob", "hold", role="button", name="Join", ms=150, js=DRAW)
    P.check("bob's Join is heard, though the page was drawn again while he held it",
            S.until(lambda: P.B("count", "bob", role="button", name="Open").get("value"), 12), P.text("bob")[:800])
    P.click("bob", "Open", ms=20000)
    P.see("bob", "fake reply to: Say hello", ms=30000)
    P.do("bob", "hold", role="button", name="Session", ms=1300, js=DRAW)
    L.send(P, "alice", "Say hello again")
    P.check("a press held longer than the page waits does not stop the page from following",
            S.until(lambda: "fake reply to: Say hello again" in P.text("bob"), 15), P.text("bob")[:800])


if __name__ == "__main__":
    P = L.run("press", {"alice": "mbp", "bob": "xps"}, go)
    sys.exit(0 if P and all(ok for _, ok in P.results) else 1)
