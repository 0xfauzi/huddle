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
import os, re, signal, sys, time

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
    check("alice reads who drives when this turn ends", until(lambda: "bob takes the wheel when this turn ends." in P.text("alice"), 8))
    check("bob reads he drives when this turn ends", until(lambda: "take over when this turn ends." in P.text("bob"), 8))
    check("bob does not drive while alice's turn runs", "Send to Claude" not in P.text("bob"))
    check("bob drives once the turn ended", until(lambda: "Give back" in P.text("bob"), 15))
    time.sleep(1)  # a press as the wheel changes hands is not sent (page.js RW, 0.7 s): a person looks first
    # 2. Take back while bob's turn runs; the why line.
    L.send(P, "bob", "SLEEP: 8000")
    time.sleep(1.5)
    P.click("alice", "Take back")
    check("bob's turn is stopped by the take-back", until(lambda: "alice took back the wheel. Your turn was stopped; changes made so far are kept." in P.text("bob"), 8), P.text("bob")[-900:])
    P.fill("alice", "Reason for bob (optional)", "I want to read the change first")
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
    # 6. A yes to an offer taken back a moment before: bob is told nothing moved, not that he will drive.
    until(lambda: "Let drive" in P.text("alice") and "Give back" not in P.text("bob"), 10)
    time.sleep(1)
    r = L.api(P, "alice", "act(HUD.wheelCtx.sid(),{act:'pass',person:'bob'})")
    print("offer:", str(r)[:200])
    P.see("bob", "offers you the wheel", ms=15000)
    r = L.api(P, "alice", "act(HUD.wheelCtx.sid(),{act:'wheel',what:'withdraw'})")
    late = L.api(P, "bob", "act(HUD.wheelCtx.sid(),{act:'wheel',what:'take_it'})")
    print("bob's yes after the withdrawal:", late, flush=True)
    check("a yes to a withdrawn offer says nothing moved", isinstance(late, dict) and bool(late.get("error"))
          and "You said yes" not in str(late), late)
    time.sleep(1.5)
    check("and nothing moved", "Give back" not in P.text("bob") and "Let drive" in P.text("alice"))
    # 6b. bob's computer sleeps with a suggestion of his waiting; alice sends it while he is away: it goes, and once he
    # is back his page says it went (the receipt sent over the closed link is given again when his Huddle asks).
    L.send(P, "bob", "Suggested before the sleep", suggest=True)
    P.see("alice", "Send bob\u2019s suggestion to Claude", ms=15000)
    bp = P.pid("bob")
    os.kill(bp, signal.SIGSTOP)
    try:
        away = until(lambda: re.search(r"\nbob\n(not reached|lost)", P.text("alice")) is not None, 75, step=2)
        print("alice sees bob away:", away, flush=True)
        P.click("alice", "Send bob\u2019s suggestion to Claude")
        time.sleep(2)
        r = P.text("alice")[-700:]
        print("alice sends bob's suggestion while he sleeps:", r, flush=True)
        check("a suggestion of a guest who is away is sent, not dropped", "dropped" not in r and "may no longer send" not in r, r)
    finally:
        os.kill(bp, signal.SIGCONT)
    check("alice's session got it", until(lambda: "fake reply to:" in P.text("alice") and "Suggested before the sleep" in P.text("alice"), 20))
    bob_page = lambda: L.ev(P, "bob", "document.body.innerText") or ""
    check("back, bob's page says his suggestion went in",
          until(lambda: "alice sent your suggestion as written." in bob_page() and "dropped" not in bob_page(), 60),
          bob_page()[-1500:])
    # 6c. At 720 wide, Join on the day opens the session: there is no room beside the day to show it.
    P.click("bob", "Leave", role="button", ms=10000)
    P.B("size", "bob", width=720)
    time.sleep(2)
    P.do("bob", "eval", js="document.querySelector('#zoom [data-z=project]').click()")
    time.sleep(2)
    P.click("bob", "Join", ms=30000)
    # (bob left a moment ago and keeps what he saw: the session opens with those turns, so the first arrival's "You
    # joined at" line is not there; "You joined" under the newest turn is)
    check("at 720, Join opens the session", until(lambda: "You joined" in (L.ev(P, "bob", "document.body.innerText") or "")
                and L.ev(P, "bob", "!!document.querySelector('#msg')"), 15),
          (L.ev(P, "bob", "document.body.innerText") or "")[:900])
    P.shot("bob", "joined-720")
    P.B("size", "bob", width=1440)
    # 7. An ask for the wheel from a guest just taken out of the project: refused, in words.
    print(P.cli("alice", "project", "remove", "api", "bob")[-300:])
    time.sleep(1)
    ask = L.api(P, "bob", "act(HUD.wheelCtx.sid(),{act:'wheel',what:'ask'})")
    print("bob's ask after he was taken out:", ask, flush=True)
    check("an ask from a guest taken out of the project is not called asked",
          isinstance(ask, dict) and bool(ask.get("error")) and "You asked" not in str(ask), ask)
    # 8. An answer pressed as the request appears does not count, and the page says why; pressed again, it does.
    until(lambda: "Let drive" in P.text("alice"), 10)
    L.send(P, "alice", "RUN: echo early-press")
    early = L.ev(P, "alice", "new Promise(r=>{const t=setInterval(()=>{const y=document.querySelector('#yes');"
                             "if(y){clearInterval(t);const a=y.offsetTop;y.click();setTimeout(()=>r(`${document.body.innerText}\\nmoved by ${document.querySelector('#yes').offsetTop-a}`),200)}},20)})")
    check("an answer pressed as the request appears says why nothing happened",
          "just appeared" in (early or ""), (early or "")[-600:])
    check("and moves nothing under the pointer", (early or "").endswith("moved by 0"), (early or "")[-60:])
    time.sleep(1)
    at = L.ev(P, "alice", "document.querySelector('#stop')?.innerText")
    P.click("alice", "Allow once")
    check("said in the request itself", "just appeared" in (at or ""), at)
    check("pressed again, the answer counts", until(lambda: "early-press" in P.text("alice") and "Allow once" not in P.text("alice"), 10),
          P.text("alice")[-600:])
    check("and the line is gone with the request", until(lambda: "just appeared" not in P.text("alice"), 5), P.text("alice")[-600:])
    # 9. A prompt of alice's that waits its turn is taken back: it does not go in, and its words are in her box again.
    time.sleep(1)
    nap = 20 if os.environ.get("WHEEL_SHOTS") else 12
    L.send(P, "alice", f"SLEEP: {nap * 1000}")
    time.sleep(1)
    long = "Queued words to take back " + "and more of them " * 30 + "to the last word"
    L.send(P, "alice", long)
    P.see("alice", "Queued next for Claude", ms=8000)
    if os.environ.get("WHEEL_SHOTS"):
        for wd in (1440, 720):
            for dk in (False, True):
                P.B("size", "alice", width=wd)
                P.B("dark", "alice", dark=dk)
                P.shot("alice", f"queue-{wd}-{'dark' if dk else 'light'}")
        P.B("size", "alice", width=1440)
        P.B("dark", "alice", dark=False)
    L.ev(P, "alice", "(()=>{const t=document.querySelector('#msg');t.value='A thought begun since';"
                     "t.dispatchEvent(new Event('input',{bubbles:true}));return 1})()")
    P.click("alice", "Remove")
    check("the waiting prompt is gone from the queue", until(lambda: "Queued next for Claude" not in P.text("alice"), 5),
          P.text("alice")[-600:])
    box = L.ev(P, "alice", "document.querySelector('#msg')?.value") or ""
    check("all its words are back in alice's box, after what she was writing", box == "A thought begun since\n\n" + long, box)
    time.sleep(nap + 2)
    check("it never went to Claude", "fake reply to: Queued words to take back" not in P.text("alice")
          and f"fake reply to: SLEEP: {nap * 1000}" in P.text("alice"), P.text("alice")[-600:])
    P.shot("alice", "unqueue")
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
