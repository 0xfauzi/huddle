#!/usr/bin/env python3
"""Wherever the pointer stands on a live session's page, nothing is drawn over its words (about a minute): a stroke used to
run through the last line of a turn's heading while the pointer stood in that turn.

    build && clean python3 tests/e2e/page_pointer.py

alice hosts and bob is in it, his strand above hers (the place the old stroke met the heading in). The newest turn's heading is three lines
long and has bob's words. The pointer is taken over the whole drawing, at 1440, 1280x640 and 720; at each place every stroke of the drawing is held against every heading and name.
"""
import os, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import live_look as W
from page_story import until

LONG = ("Explain backoff to me in the way you would to somebody who has never had to call a service that goes down, and say "
        "what the chance added to every wait is for, please")
# what of the drawing lies over a heading or a name now: [its words, where, what]
OVER = """(()=>{const R=[],out=[];for(const t of document.querySelectorAll('#map button.ask')){const w=document.createTreeWalker(t,4);let n;
while(n=w.nextNode()){if(!n.data.trim())continue;const r=document.createRange();r.selectNodeContents(n);for(const q of r.getClientRects())if(q.width>4)R.push([q.left,q.top+2,q.right,q.bottom-2,n.data.slice(0,30)])}}
for(const e of document.querySelectorAll('#braid path,#braid line,#braid circle,#braid rect')){const s=getComputedStyle(e);
if(s.visibility==='hidden'||s.display==='none'||+s.opacity===0||s.stroke==='none'&&s.fill==='none')continue;const M=e.getScreenCTM();let L=0;try{L=e.getTotalLength()}catch(x){}if(!M||!L)continue;
for(let i=0;i<=200;i++){const p=e.getPointAtLength(L*i/200).matrixTransform(M),h=R.find(q=>p.x>q[0]&&p.x<q[2]&&p.y>q[1]&&p.y<q[3]);if(h){out.push([h[4],Math.round(p.x),Math.round(p.y),e.tagName]);break}}}
return{n:R.length,hot:document.querySelectorAll('#map .c.hot').length,out}})()"""


def main():
    P = W.P = W.Part("look", {w: W.MACHINES[w] for w in ("alice", "bob")}, write=True)
    try:
        W.HOLDS = os.path.join(P.D, "holds")
        os.makedirs(W.HOLDS)
        P.extra = {"alice": {"HUDDLE_FAKE_HOLD_DIR": W.HOLDS}}
        W.build(["bob"], False)
        W.say("bob", LONG)
        P.see("alice", "bob suggests", ms=20000)
        W.js("alice", "[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Send').click()")
        until(lambda: "bob\u2019s words" in P.text("alice"), 20)
        for who in ("bob", "alice"):
            until(lambda: "Explain backoff to me" in P.text(who), 20)
        time.sleep(1)
        for who in ("alice", "bob"):
            for w, h in ((1440, 900), (1280, 640), (720, 900)):
                P.B("size", who, width=w, height=h)
                time.sleep(0.5)
                box = W.js(who, "(()=>{const r=document.getElementById('map').getBoundingClientRect();return[r.left,r.top,r.right,r.bottom]})()")
                bad, hot, n = {}, 0, 0
                tall = min(box[3], h - 110) - max(box[1], 64)
                # (what the drawing does goes by the turn the pointer is in, and by heading, strands or words)
                for y in (max(box[1], 64) + tall * f for f in (0.1, 0.45, 0.85)):
                    x = box[0] + 20
                    while x < min(box[2], w - 4):
                        P.B("point", who, x=x, y=y)
                        r = W.js(who, OVER)
                        hot, n = hot + r["hot"], max(n, r["n"])
                        for o in r["out"]:
                            bad.setdefault((o[0], o[3]), [round(x), round(y), o])
                        x += 70
                P.check(f"{who} at {w}x{h}: the pointer anywhere on the drawing, and nothing is drawn over a heading",
                        not bad and hot > 0 and n > 0, [list(bad.values())[:4], hot, n])
                P.B("point", who, x=2, y=2)
            P.B("size", who, width=1440, height=900)
        P.B("point", "alice", x=560, y=420)
        P.shot("alice", "pointer-in-a-turn")
        P.B("point", "alice", x=2, y=2)
    finally:
        P.finish()
    sys.exit(0 if all(ok for _, ok in P.results) else 1)


if __name__ == "__main__":
    main()
