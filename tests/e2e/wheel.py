"""The wheel, on two real Huddles and the stand-in for Claude Code, in under a minute.

    build && python3 tests/e2e/wheel.py

alice hosts a live session, bob is in it with watch-full and drive. Checks that:
- alice's Let drive while her turn runs says on both pages that bob drives when this turn ends, and the wheel changes
  hands only when it ends;
- Take back gives alice the wheel at once and stops bob's running turn; alice's why reaches bob in her words;
- a second Let drive in the same session needs no window;
- bob's "Send this, then give the wheel back" sends his prompt, which runs to its end, and alice drives again;
- a pass for one counted turn gives the wheel back by itself after bob's turn;
- the daemon logs hold no panic.
"""
import os, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S, page_back_live as L
from page_story import until

P = S.Part("wheel", {"alice": "mbp", "bob": "xps"})


check = P.check


def take():
    """bob says yes to the wheel alice offers him."""
    P.see("bob", "offers you the wheel", ms=15000)
    P.click("bob", "Take it", ms=10000)


try:
    L.live_pair(P)
    # 1. Let drive while a turn runs: the wheel changes hands when it ends.
    L.send(P, "alice", "SLEEP: 4000")
    time.sleep(1)
    P.click("alice", "Let drive")
    P.confirm("alice")
    take()
    check("alice reads who drives when this turn ends", until(lambda: "bob drives when this turn ends." in P.text("alice"), 8))
    check("bob reads he drives when this turn ends", until(lambda: "You drive when this turn ends." in P.text("bob"), 8))
    check("bob does not drive while alice's turn runs", "Send to Claude" not in P.text("bob"))
    check("bob drives once the turn ended", until(lambda: "Give back" in P.text("bob"), 15))
    time.sleep(1)  # a press as the wheel changes hands is not sent (page.js RW, 0.7 s): a person looks first
    # 2. Take back while bob's turn runs; the why line.
    L.send(P, "bob", "SLEEP: 8000")
    time.sleep(1.5)
    P.click("alice", "Take back")
    check("bob's turn is stopped by the take-back", until(lambda: "alice took the wheel back. Your turn stopped; what was changed stays." in P.text("bob"), 8), P.text("bob")[-900:])
    P.fill("alice", "Why, for bob (optional)", "I want to read the change first")
    P.click("alice", "Send to bob")
    check("bob reads alice's why", until(lambda: "alice says why" in P.text("bob") and "I want to read the change first" in P.text("bob"), 8))
    # 3. A second Let drive: no window.
    P.click("alice", "Let drive")
    take()
    check("the second Let drive needs no window", until(lambda: "Give back" in P.text("bob"), 8))
    # 4. Send this, then give the wheel back: the prompt runs to its end.
    P.fill("bob", "What should Claude do?", "Say goodbye")
    P.click("bob", "Send this, then give the wheel back")
    check("bob's last prompt runs to its end", until(lambda: "fake reply to: Say goodbye" in P.text("alice"), 15))
    check("bob's own prompt is not called a suggestion of his", "with your words" not in P.text("bob"), P.text("bob")[-900:])
    check("alice drives again", until(lambda: "Let drive" in P.text("alice") and "Give back" not in P.text("bob"), 10))
    # 5. One counted turn.
    # bob gave the right back with the wheel: alice gives it again, then passes for one turn
    P.in_terminal("alice", "grant", "bob", "drive", "--project", "api", "--for", "1h")
    r = L.api(P, "alice", "act(HUD.wheelCtx.sid(),{act:'pass',person:'bob',turns:1})")
    print("counted pass:", str(r)[:300])
    if isinstance(r, dict) and r.get("confirm"):
        P.confirm("alice")
    take()
    until(lambda: "Give back" in P.text("bob"), 8)
    # sent at once: told to look first; sent again, it goes
    P.do("bob", "eval", js="(()=>{const t=document.querySelector('#msg');t.focus();document.execCommand('insertText',false,'Say one');document.querySelector('#send').click();return 1})()")
    check("a prompt sent as the wheel changes hands waits for a second look",
          until(lambda: "You just took the wheel: check where this goes" in P.text("bob"), 3), P.text("bob")[-900:])
    time.sleep(1)
    L.send(P, "bob", "Say one")
    check("the wheel comes back after bob's one counted turn",
          until(lambda: "counted turns are done" in P.text("alice") or "turns are done" in P.text("bob"), 15),
          P.text("alice")[-900:] + "\n--bob--\n" + P.text("bob")[-900:])
except Exception as e:
    check("no step failed", False, f"{type(e).__name__}: {e}")
    for w in P.opened:
        P.shot(w, "failed")
P.finish()
import glob
for f in glob.glob(P.D + "/**/daemon.log", recursive=True):
    print(f"no panic in {os.path.relpath(f, P.D)}:", "panicked" not in S.text_of(f))
    if "panicked" in S.text_of(f):
        P.results.append(("no panic", False))
bad = [r for r in P.results if not r[1]]
sys.exit(1 if bad else 0)
