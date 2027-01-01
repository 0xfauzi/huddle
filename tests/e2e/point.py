"""Pointing at a line, and following a person (docs/page.md, "Pointing" and "Following"; docs/together.md, "Points").
Three people against real daemons, with Huddle's stand-in for Claude Code:

    build && clean python3 tests/e2e/point.py

alice hosts a live session; bob and carol are in it. bob points at line 11 of the code in Claude's answer and says
why: alice and carol read it in the session's column, the line marked in bob's colour; Put in my prompt only fills
alice's box. carol follows bob: bob opens the turn and carol's page goes there; carol's own key ends it, in words.
carol follows again and her Huddle restarts: bob no longer reads that she follows. bob points again with carol's
Huddle restarted as an older one (no point-v1): bob's page says so. alice's next turn fades bob's point; bob points
again and leaves: his point goes from alice's page. Neither daemon log holds the words.
"""
import os, sys, subprocess, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
import page_back_live as L
from page_story import until

WHY = "this return runs after the last sleep"
CODE = ("WRITE: Here is `retry.py`:\\n\\n```python\\n1  import time\\n2\\n3\\n4  def retry(call, tries=5, base=0.1):\\n"
        "5      for n in range(tries):\\n6          try:\\n7              return call()\\n8          except Exception:\\n"
        "9              time.sleep(base * 2 ** n)\\n10\\n11      return call()\\n```\\n\\nLine 11 makes the extra call.")


def ev(P, w, js):
    return L.ev(P, w, js)


def here(P, w):
    return ev(P, w, "JSON.stringify(HUD.pointCtx&&HUD.pointCtx.here())") or ""


def point(P, w, line, words):
    """w opens the turn, points at `line` of the code in Claude's answer, and says why."""
    P.click(w, "Turn")
    ok = until(lambda: ev(P, w, f"!![...document.querySelectorAll('#map pre.cb .pl9')].find(e=>e.dataset.n==='{line}')"), 15)
    if not ok:
        raise S.Step(f"{w}'s Turn view shows no line {line} to point at:\n" + P.text(w)[-800:])
    ev(P, w, f"(()=>{{const l=[...document.querySelectorAll('#map pre.cb .pl9')].find(e=>e.dataset.n==='{line}');"
             "l.scrollIntoView({block:'center'});l.dispatchEvent(new MouseEvent('mouseover',{bubbles:true}))})()")
    P.click(w, "Point here", ms=5000)
    P.fill(w, f"Why you\u2019re pointing at line {line}", words)
    P.click(w, "Point")


def follow_link(P, w, of, text):
    return ev(P, w, f"(()=>{{const a=[...document.querySelectorAll('#ends .end[data-p={of}] .pfw9 button')].find(b=>b.textContent==='{text}');"
                    "if(!a)return false;a.click();return true})()")


def restart(P, w, **env):
    P.cli(w, "stop")
    time.sleep(1)
    subprocess.run([S.BIN, "team"], env={**P.env(w), **env}, capture_output=True, timeout=120, stdin=subprocess.DEVNULL)
    P.check(f"{w}'s Huddle is back", until(lambda: "direct" in P.cli(w, "team"), 60), P.cli(w, "team"))


def team3(P, a="alice", b="bob", team="acme"):
    """The team of three, with the command line (page_story.team_cli, and carol)."""
    import json, re
    link = json.loads(P.cli(a, "init", team, "--as", a, "--no-setup", "--json"))["link"]
    for w in ("bob", "carol"):
        out = P.cli(w, "join", link, "--as", w, "--no-setup")
        if w not in P.cli(w, "team"):
            raise S.Step(f"{w} could not join: " + out)
    for x in ("alice", "bob", "carol"):
        for y in ("alice", "bob", "carol"):
            if x != y:
                until(lambda: re.search(r"direct \d|relay \d", P.cli(x, "team").split(f"  {y} ", 1)[-1][:200]), 30)
                P.in_terminal(x, "verify", y)


def go(P):
    L.team_cli = team3
    L.live_pair(P, drive=False, guests=("bob", "carol"))
    if ev(P, "alice", "!HUD.point"):
        P.check("this Huddle has pointing (point.js)", False, "HUD.point is missing")
        return
    L.send(P, "alice", CODE)
    P.see("alice", "Line 11 makes the extra call.", ms=30000)
    P.open_huddle("carol", scale=L.SCALE)
    P.click("carol", "Join", ms=30000)
    P.click("carol", "Open", ms=30000)
    P.see("bob", "Line 11 makes the extra call.", ms=30000)
    P.see("carol", "Line 11 makes the extra call.", ms=30000)

    # ---- bob points; alice and carol read it ----
    point(P, "bob", 11, WHY)
    P.check("bob reads his point and who sees it", until(lambda: "Pointing at line 11" in P.text("bob"), 15), P.text("bob")[-600:])
    for w in ("alice", "carol"):
        P.check(f"{w} reads bob's point in the session's column",
                until(lambda: "bob points at retry.py, line 11" in P.text(w) and WHY in P.text(w), 15), P.text(w)[-900:])
    P.click("alice", "Turn")
    P.check("alice's Turn view marks line 11 in bob's colour",
            until(lambda: ev(P, "alice", "(()=>{const e=document.querySelector('#map .pl9.pt9');return !!e&&e.dataset.n==='11'})()"), 10), "")
    L.shot(P, "alice", "pointed")
    P.click("alice", "Add to prompt")
    box = ev(P, "alice", "document.querySelector('#msg')?.value||''")
    P.check("Put in my prompt only fills alice's box", box.startswith("retry.py line 11 (return call()): "), box)
    ev(P, "alice", "(()=>{const t=document.querySelector('#msg');t.focus();t.select();document.execCommand('delete')})()")

    # ---- carol follows bob; her own key ends it ----
    P.click("bob", "Session")
    P.check("carol finds Follow at bob's strand", follow_link(P, "carol", "bob", "Follow"), "")
    P.check("bob reads that carol follows him", until(lambda: "carol follows you" in P.text("bob"), 15), P.text("bob")[-600:])
    P.click("bob", "Turn")
    P.check("carol's page goes where bob's goes", until(lambda: '"level":"turn"' in here(P, "carol"), 10), here(P, "carol"))
    time.sleep(1)
    P.do("carol", "press", key="PageDown")
    P.check("carol's own key ends it, in words", until(lambda: "You stopped following bob." in P.text("carol"), 10), P.text("carol")[-500:])
    P.check("bob reads that nobody follows", until(lambda: "carol follows you" not in P.text("bob"), 10), "")

    # ---- carol follows again; her Huddle restarts: bob no longer reads that she follows ----
    follow_link(P, "carol", "bob", "Follow")
    until(lambda: "carol follows you" in P.text("bob"), 15)
    restart(P, "carol")
    P.check("after carol's Huddle restarts, bob does not read that she follows",
            until(lambda: "carol follows you" not in P.text("bob"), 30), P.text("bob")[-500:])

    # ---- carol's Huddle as an older one: bob's page says so ----
    restart(P, "carol", HUDDLE_TEST_NO_FEATURE="point-v1")
    P.open_huddle("carol", scale=L.SCALE)
    P.click("carol", "Join", ms=30000)
    P.click("carol", "Open", ms=30000)
    time.sleep(3)
    point(P, "bob", 7, "and this one inside the loop")
    P.check("bob reads that carol's Huddle is too old to see points",
            until(lambda: "carol\u2019s Huddle version is too old to see points." in P.text("bob"), 15), P.text("bob")[-700:])
    P.check("alice reads bob's new point, and only it", until(lambda: "bob points at retry.py, line 7" in P.text("alice"), 15)
            and "line 11, in Claude" not in P.text("alice"), P.text("alice")[-700:])

    # ---- alice's next turn fades it; what bob is just writing at another line stays in sight, on its turn ----
    ev(P, "bob", "(()=>{const l=[...document.querySelectorAll('#map pre.cb .pl9')].find(e=>e.dataset.n==='9');"
                 "l.scrollIntoView({block:'center'});l.dispatchEvent(new MouseEvent('mouseover',{bubbles:true}))})()")
    P.click("bob", "Point here", ms=5000)
    P.fill("bob", "Why you\u2019re pointing at line 9", "half a thought")
    L.send(P, "alice", "Say thanks")
    P.check("the point fades when the next turn ends",
            until(lambda: "bob points at" not in P.text("alice") and "faded when the next turn ended" in P.text("bob"), 30), P.text("bob")[-500:])
    left = ev(P, "bob", "(()=>{const i=document.querySelector('.pi9');return i&&i.offsetParent?i.value:null})()")
    P.check("the point bob is writing is still in sight once the next turn came", left == "half a thought", left)
    P.do("bob", "press", key="Escape")

    # ---- bob points again and leaves: his point goes ----
    point(P, "bob", 11, "one more time")
    until(lambda: "one more time" in P.text("alice"), 15)
    P.click("bob", "Leave", role="button", ms=10000)
    P.check("bob leaves, and his point goes from alice's page", until(lambda: "one more time" not in P.text("alice"), 30), P.text("alice")[-500:])
    L.shot(P, "alice", "after")

    for w in ("alice", "bob", "carol"):
        log = S.text_of(os.path.join(P.D, w, "daemon.log"))
        P.check(f"{w}'s log holds no words of a point", WHY not in log and "inside the loop" not in log, "")


if __name__ == "__main__":
    P = L.run("point", {"alice": "mbp", "bob": "xps", "carol": "fw"}, go)
    bad = [n for n, ok in P.results if not ok]
    print(f"\n{len(P.results) - len(bad)}/{len(P.results)} checks passed" + (f"; failed: {bad}" if bad else ""), flush=True)
    sys.exit(1 if bad else 0)
