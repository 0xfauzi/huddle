"""A session opens whole, and a project stands with its words at once (about 40 seconds): the page's reading is made slow
here (300 ms for each), as on a computer with a long history, and each frame after the press is looked at.
"""
import os, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_day as D
import page_story as S

# Each frame for 1.5 s after `go`: which of the two is shown, how many turns stand in the session, and how much of the
# project's words can be read (the names beside the strands, and what stands at their right).
FRAMES = """(()=>{const F=window.__f=[],t0=performance.now(),op=e=>{let o=1;for(let q=e;q&&q!==document.body;q=q.parentElement)o*=+getComputedStyle(q).opacity;return o};
 const see=()=>{const m=document.querySelector('#map'),W=[...document.querySelectorAll('#proj .sess .lb,#proj .sess .en')];
  F.push({t:Math.round(performance.now()-t0),at:m.hidden?'proj':'map',turns:m.querySelectorAll('.ask[data-id]').length,words:W.length?Math.min(...W.map(op)):0});
  if(performance.now()-t0<1500)requestAnimationFrame(see)};%s;requestAnimationFrame(see);return 1})()"""
SLOW = """(()=>{const f=window.fetch;window.fetch=async(...a)=>{if(/view/.test(String(a[0]?.url||a[0])))await new Promise(r=>setTimeout(r,300));return f(...a)};return 1})()"""


def frames(P, go):
    P.do("alice", "eval", js=FRAMES % go)
    time.sleep(1.9)
    return P.do("alice", "eval", js="window.__f")


def main():
    P = D.World("open", {"alice": "mbp", "bob": "xps"})
    try:
        D.team(P, ["alice", "bob"])
        D.project(P, "alice", "tools", ["acme/tools"], ["bob"])
        P.cli("alice", "setup", "--no-service")
        for i, n in enumerate(("release-script", "retry-loop")):
            s = D.Session(P, "alice", "claude-code", f"o-{i}", "tools", n).start()
            for k in range(3):
                s.prompt(f"{n}, step {k}").edit(f"src/{n}{k}.md").stop()
        P.open_huddle("alice")
        P.see("alice", "Today\u2019s activity", ms=20000)
        time.sleep(2)
        P.do("alice", "eval", js=SLOW)
        row = "document.querySelector('#proj section.sess[aria-label=\"%s\"] .lb button')"
        for name, waits in (("release-script", True), ("retry-loop", False)):
            if waits:
                P.do("alice", "eval", js=f"{row % name}.dispatchEvent(new PointerEvent('pointerover',{{bubbles:true}}))")
                time.sleep(0.6)
            F = frames(P, f"{row % name}.click()")
            shown = [f for f in F if f["at"] == "map"]
            if waits:
                P.check("pointed at first: the session opens with its turns in its first frame",
                        shown and shown[0]["turns"] >= 3 and shown[0]["t"] < 250, F[:12])
            else:
                P.check("pressed at once: it answers within 250 ms, and its turns come", shown and shown[0]["t"] < 250
                        and shown[-1]["turns"] >= 3, F[:12] + F[-1:])
            F = frames(P, "document.querySelector('#zoom [data-z=project]').click()")
            read = next((f["t"] for f in F if f["at"] == "proj" and f["words"] > .9), None)
            P.check(f"back on the project, every row's words can be read within 450 ms ({read} ms)",
                    read is not None and read < 450, F[:30])
    except S.Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


if __name__ == "__main__":
    sys.exit(0 if all(ok for _, ok in main().results) else 1)
