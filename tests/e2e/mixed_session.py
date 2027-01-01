#!/usr/bin/env python3
"""Two friends, one of whom has not updated Huddle yet: the main things they do together still work, both ways round.

    HUDDLE_OLD=/path/to/an/older/huddle python3 tests/e2e/mixed_session.py [bob|alice]     # who has the older one

Both are real programs with real pages. What the older one cannot do may be missing or said; nothing may break, hang or
be lost. (mixed_versions.py is the other half: a whole team, upgraded one computer at a time.) The newer page has offers for the wheel, an older one may pass it at once: both ways are taken here.
"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
from page_back_live import live_pair, send, body

OLD = os.environ.get("HUDDLE_OLD") or sys.exit("HUDDLE_OLD=/path/to/an/older/huddle, please")


def flat(P, who):
    return " ".join(body(P, who).split())


def follows(P):
    """bob's page says he does not hold the wheel: alice drives, or (both Huddles write together) he follows."""
    t = flat(P, "bob")
    return ("alice drives" in t or "You follow" in t) and "You drive" not in t


def heard(P, words):
    return words in S.text_of(os.path.join(P.D, "stream-alice.log"))


def walk(old):
    os.environ["HUDDLE_BIN_" + old.upper()] = OLD
    P = S.Part(f"mixed-{old}", {"alice": "mbp", "bob": "xps"})
    del os.environ["HUDDLE_BIN_" + old.upper()]
    new = "alice" if old == "bob" else "bob"
    try:
        P.check(f"{old} has the older Huddle, {new} this one", P.bins[old] == OLD and P.bins[new] == S.BIN, P.bins)
        live_pair(P, join=False)
        P.open_huddle("bob")
        P.click("bob", "Join", ms=30000)
        if not S.until(lambda: "\nOpen\n" in body(P, "bob") or "fake reply to: Say hello" in body(P, "bob"), 10):
            P.click("bob", "Join")  # (an older page: the first opens what stands beside the session, with its own)
        if S.until(lambda: "\nOpen\n" in body(P, "bob"), 10):
            P.click("bob", "Open")
        P.see("bob", "fake reply to: Say hello", ms=30000)
        P.check("bob joins alice's session", True)
        send(P, "alice", "Read the retry code")
        P.see("bob", "fake reply to: Read the retry code", ms=20000)
        P.check("bob sees what alice asks and what Claude says", "Read the retry code" in body(P, "bob"))

        send(P, "bob", "Look at the timeout first", suggest=True)
        P.see("alice", "Look at the timeout first", ms=20000)
        P.check("alice sees what bob suggests", True)
        P.check("a suggestion does not reach Claude by itself", not heard(P, "Look at the timeout first"))

        P.click("alice", "Let drive")
        code = P.code_shown("alice") if old != "alice" else None
        P.answer_window("alice", code) if code else P.confirm("alice")
        if S.until(lambda: "offers you the wheel" in flat(P, "bob") or "You drive" in flat(P, "bob"), 20) and "offers you the wheel" in flat(P, "bob"):
            P.click("bob", "Take it")
        P.check("the wheel passes to bob, and both pages say so",
                S.until(lambda: "You drive" in flat(P, "bob") and "bob drives" in flat(P, "alice"), 20), flat(P, "bob")[:500])
        time.sleep(1)  # (a press just after a change of driver is not taken)

        send(P, "bob", "RUN: echo from-bob")
        P.see("alice", "Do not allow", ms=20000)
        P.check("what bob asks for waits for alice", "echo from-bob" in body(P, "alice"))
        time.sleep(1)
        P.click("alice", "Allow once")
        P.see("bob", "fake reply to: RUN: echo from-bob", ms=20000)
        P.check("she allows it, and bob sees what came of it", True)

        P.click("alice", "Take back")
        P.check("she takes the wheel back, and both pages say so",
                S.until(lambda: "Take back" not in flat(P, "alice") and follows(P), 20), flat(P, "bob")[:500])
        time.sleep(1)
        send(P, "alice", "Thanks, that is all")
        P.see("bob", "fake reply to: Thanks, that is all", ms=20000)
        P.check("and goes on", heard(P, "Thanks, that is all"))

        P.do("bob", "reload")
        P.check("bob loads his page again and is still in it",
                S.until(lambda: follows(P) and "Thanks, that is all" in flat(P, "bob"), 20), flat(P, "bob")[:500])

        for a, b in (("alice", "bob"), ("bob", "alice")):
            said = P.cli(a, "send", b, f"a word from {a}")
            P.check(f"a message from {a} reaches {b}", S.until(lambda: f"a word from {a}" in flat(P, b) or f"a word from {a}" in P.cli(b, "inbox"), 20), said)

        P.click("alice", "End session")
        time.sleep(1)
        if any(t in flat(P, "alice") for t in ("End session", "End this live session?")):
            P.do("alice", "eval", js="(()=>{const b=[...document.querySelectorAll('button')].filter(b=>/^End( the| this)? session$|^End it$/.test(b.textContent.trim())).pop();b&&b.click();return 1})()")
        P.check("alice ends it, and bob is told", S.until(lambda: "ended" in flat(P, "bob").lower(), 20), flat(P, "bob")[:500])
    except Exception as e:
        P.check("the walk went through", False, f"{type(e).__name__}: {str(e)[:900]}")
        for w in P.opened:
            P.shot(w, "failed")
    P.finish()
    return all(r[1] for r in P.results if isinstance(r, tuple))


if __name__ == "__main__":
    who = sys.argv[1:] or ["bob", "alice"]
    ok = [walk(w) for w in who]
    sys.exit(0 if all(ok) else 1)
