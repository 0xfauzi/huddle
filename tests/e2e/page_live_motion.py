"""What the live session shows on its way from one state to the next, read in every frame (docs/page.md, "In motion").
Two people against real daemons, with Huddle's stand-in for Claude Code:

    build && clean python3 tests/e2e/page_live_motion.py

bob watches alice's live session and suggests something: his words leave the box, go to the side and are never read in
two places at once. He leaves, and leaves again after the next turn: on alice's page his strand breaks off and does not first fall together to a dot. He
joins again and alice ends it: bob's page says how it ended once, never first in other words, and never that the
session runs live again; alice's page has nothing under the end's words that is pushed down later.
"""
import os, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
import page_back_live as L
from page_story import until

WORDS = "Could we log every retry"

# every frame: how often the words are read, where they are, and what the column says
WATCH = """(()=>{const F=window.frames9=[];window.stop9=0;const vis=e=>{for(let x=e;x&&x!==document;x=x.parentNode){const c=getComputedStyle(x);
if(c.visibility==='hidden'||c.display==='none'||+c.opacity<.5)return false}return true};
const read=()=>{const it=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n=0;while(it.nextNode()){const t=it.currentNode;if(t.data.includes(%r)&&!t.parentNode.closest('[aria-live],.sr')&&vis(t.parentNode))n++}
if(document.querySelector('#msg')?.value.includes(%r))n++;
const big=document.querySelector('#next .big'),go=[...document.querySelectorAll('#todo button')].find(b=>b.textContent==='Go live again');
F.push({n,big:big&&vis(big)?big.textContent:null,all:document.querySelector('#map').innerText.includes('live again.'),go:go&&vis(go)?Math.round(go.getBoundingClientRect().top-document.querySelector('#ends').getBoundingClientRect().bottom):null});
if(!stop9)requestAnimationFrame(read)};requestAnimationFrame(read)})(),1""" % (WORDS, WORDS)

# every frame: the length of bob's strand on alice's page (the widest thing drawn in his colour)
STRAND = """(()=>{const F=window.frames9=[];window.stop9=0;const p=document.createElement('i');p.style.color=HUD.core.col('bob');document.body.append(p);
const c=getComputedStyle(p).color;p.remove();const read=()=>{let a=1e9,b=0;for(const e of document.querySelectorAll('#braid path')){const s=getComputedStyle(e);
if(s.fill===c||s.stroke===c&&!e.matches('.aw8,.sg9l,.sw9')){const r=e.getBBox();a=Math.min(a,r.x);b=Math.max(b,r.x+r.width)}}
F.push(Math.round(Math.max(0,b-a)));if(!stop9)requestAnimationFrame(read)};requestAnimationFrame(read)})(),1"""


def frames(P, who):
    return L.ev(P, who, "(window.stop9=1,window.frames9)") or []


def spread(xs):
    out = []
    for x in xs:
        if x is not None and (not out or out[-1] != x):
            out.append(x)
    return out


def run():
    P = S.Part("page_live_motion", {"alice": "mbp", "bob": "xps"})
    try:
        L.live_pair(P, drive=False)
        time.sleep(1)

        P.fill("bob", "Suggest something to alice", WORDS)
        L.ev(P, "bob", WATCH)
        L.ev(P, "bob", "document.querySelector('#send').click(),1")
        P.see("alice", WORDS, ms=20000)
        time.sleep(1.5)
        n = [f["n"] for f in frames(P, "bob")]
        P.check("what bob suggests is read in one place in every frame", n and max(n) == 1, f"{len(n)} frames: {spread(n)}")
        P.check("and it is there when it has arrived", n and n[-1] == 1, spread(n))

        for when in ("in the newest turn", "before it"):
            if when == "before it":
                L.send(P, "alice", "Say something")
                P.see("alice", "fake reply to: Say something", ms=30000)
            time.sleep(1)
            L.ev(P, "alice", STRAND)
            P.click("bob", "Leave")
            P.see("bob", "You left at", ms=15000)
            time.sleep(4)
            w = frames(P, "alice")
            P.check(f"bob's strand, who came {when}, breaks off where he left, never first a dot",
                    w and w[0] > 0 and min(w) >= min(w[0], w[-1]) - 3, spread(w))
            P.click("bob", "Join again", ms=15000)
            until(lambda: "Leave" in P.text("bob"), 20)
            time.sleep(2)
        P.click("alice", "End session")
        for x in ("alice", "bob"):
            L.ev(P, x, WATCH)
        P.click("alice", "End it")
        P.see("bob", "alice ended it", ms=15000)
        time.sleep(3)
        a, b = frames(P, "alice"), frames(P, "bob")
        said = spread(f["big"] for f in b)
        P.check("bob reads how it ended once, in the words that stay", len(said) == 1 and said[0].startswith("alice ended it"), said)
        P.check("and never that it runs live again", not any(f["all"] for f in b))
        go = spread(f["go"] for f in a)
        P.check("alice's Go live again comes where it stays", go and max(go) - min(go) <= 24, go)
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
