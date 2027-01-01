"""What the live session shows on its way from one state to the next, read in every frame (docs/page.md, "In motion").
Two people against real daemons, with Huddle's stand-in for Claude Code:

    build && clean python3 tests/e2e/page_live_motion.py

bob watches alice's live session and suggests something: his words leave the box, go to the side and are never read in
two places at once. He leaves, and leaves again after the next turn: on alice's page his strand breaks off and does not first fall together to a dot. He
joins again and alice ends it: bob's page says how it ended once, never first in other words, and never that the
session runs live again; on alice's page Go live again comes with the words that it ended, and no strand moves nearer another (also where the two write together).
"""
import os, sys, time
from concurrent.futures import ThreadPoolExecutor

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
const rows=[...document.querySelectorAll('#ends .end>b')].map(e=>{const r=e.getBoundingClientRect();return r.top+r.height/2}).sort((a,b)=>a-b);
F.push({n,rows:rows.slice(1).map((y,i)=>Math.round(y-rows[i])).join(),big:big&&vis(big)?big.textContent:null,all:document.querySelector('#map').innerText.includes('live again.'),go:go&&vis(go)?Math.round(go.getBoundingClientRect().top-document.querySelector('#ends').getBoundingClientRect().bottom):null});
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


def ended(P):
    P.click("alice", "End session")
    for x in ("alice", "bob"):
        L.ev(P, x, WATCH)
    time.sleep(0.5)  # (pressed once it stands)
    P.click("alice", "End session", within="End this live session?")
    P.see("bob", "alice ended it", ms=15000)
    time.sleep(3)
    a, b = frames(P, "alice"), frames(P, "bob")
    said = spread(f["big"] for f in b)
    P.check("bob reads how it ended once, in the words that stay", len(said) == 1 and said[0].startswith("alice ended it"), said)
    P.check("and never that it runs live again", not any(f["all"] for f in b))
    go = spread(f["go"] for f in a)
    P.check("alice's Go live again comes where it stays", go and max(go) - min(go) <= 24, go)
    P.check("and it is there in the very frame that says so", a and all(f["go"] is not None for f in a if f["big"]), [(f["big"], f["go"]) for f in a if f["big"]][:3])
    for who, fs in (("alice", a), ("bob", b)):
        rows = spread(f["rows"] for f in fs)
        P.check(f"{who}: the strands stand as far apart after it ended as before", len(rows) == 1, rows)


BAND = """(()=>{const e=document.querySelector('#ends .end[data-p=bob]'),b=[...e.querySelectorAll('.kn9 button')].map(x=>x.getBoundingClientRect()),
 w=[...e.querySelectorAll('b+span,.sd')].find(x=>x.textContent&&x.checkVisibility({visibilityProperty:true})),r=w?.getBoundingClientRect();
 return{x:b.map(q=>Math.round(q.x)),right:Math.round(b.at(-1)?.right),word:!!r&&r.top>=b[0].bottom-2&&w.textContent}})()"""


def together():
    """The end again, where the two write together: the strands stand further apart there."""
    P = S.Part("page_live_motion_both", {"alice": "mbp", "bob": "xps"}, write=True)
    # Claude Code takes its time to close: bob's page says nothing of an end before it can say how it ended
    P.extra = {"alice": {"HUDDLE_FAKE_SLOW_END": "2500"}}
    try:
        L.live_pair(P, drive=False)
        time.sleep(1)
        for w in (720, 390):
            P.B("size", "alice", width=w, height=844)
            time.sleep(0.6)
            b = L.ev(P, "alice", BAND)
            P.check(f"at {w} px the band beside bob has its three steps side by side, with its word under them, in the window",
                    b and len(b["x"]) == 3 and min(y - x for x, y in zip(b["x"], b["x"][1:])) >= 34 and b["right"] <= w and b["word"], b)
        P.B("size", "alice", width=1440, height=900)
        time.sleep(0.6)
        ended(P)
    except Exception as e:
        P.check("no step failed", False, f"{type(e).__name__}: {e}")
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    P.finish()
    return P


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
        ended(P)
    except Exception as e:
        P.check("no step failed", False, f"{type(e).__name__}: {e}")
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    P.finish()
    return P


if __name__ == "__main__":
    with ThreadPoolExecutor() as pool:
        R = [r for f in [pool.submit(run), pool.submit(together)] for r in f.result().results]
    bad = [n for n, ok, *_ in R if not ok]
    print(f"\n{len(R) - len(bad)}/{len(R)} checks passed" + (f"; failed: {bad}" if bad else ""))
    if not bad and os.environ.get("HUDDLE_E2E_KEEP") != "1":
        import shutil
        shutil.rmtree(S.TOP, ignore_errors=True)
    sys.exit(1 if bad else 0)
