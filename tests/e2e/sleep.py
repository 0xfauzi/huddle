"""A computer that sleeps in the middle of a turn (kill -STOP, then -CONT), on either side of a live session, against
real daemons (page_story's Part; the session as page_back_live.live_pair: alice hosts, bob joins and may drive). In
under three minutes with the default sleep:

    build && clean python3 tests/e2e/sleep.py          (SLEEP_S=240 for the four-minute sleep;
    SLEEP_CASES=hostdrive,both for alice asleep while bob drives, and both asleep at once)

1. alice's computer sleeps while a command of hers waits for her to allow it. bob's page never says it ran, never
   calls alice's Huddle too old, and, once the link is said lost, says the command had no answer yet. After alice's
   computer wakes, the together link is announced again within seconds (measured: the word to the host is offered
   again), alice allows it and both pages say it worked.
2. bob's computer sleeps while he drives a turn. Neither page calls the other's Huddle too old; once bob's computer
   wakes, bob's page does not say he left.
Each page is read every few seconds throughout; what it said is printed with the time.
"""
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S  # noqa: E402
import page_back_live as L  # noqa: E402
from page_story import until  # noqa: E402

SLEEP = int(os.environ.get("SLEEP_S", "45"))
FALSE_RAN = re.compile(r"cat src/lib\.rs\s*(ran|worked)")


def fine_wait(P, who):
    return L.ev(P, who, "(()=>{const w=(HUD.room?.strip?.waits||[]).find(w=>w.kind==='fine');return w?{old:!!w.old,away:!!w.away}:null})()")


def watch(P, who, secs, bad, seen, step=3):
    """Reads `who`'s page every `step` seconds for `secs`; each text that `bad` finds is kept in `seen`."""
    end = time.time() + secs
    while time.time() < end:
        t = P.text(who)
        for name, rx in bad.items():
            m = rx.search(t)
            if m:
                seen.setdefault(name, f"{time.strftime('%H:%M:%S')} {who}: {m.group(0)}")
        time.sleep(step)


def host_asleep(P):
    L.send(P, "alice", "Read the library\nRUN: cat src/lib.rs")
    P.see("alice", "It wants to run this on your computer", ms=30000)
    P.check("bob is offered to tell alice", until(lambda: (fine_wait(P, "bob") or {}).get("away") is False, 20), fine_wait(P, "bob"))
    pid = P.pid("alice")
    bad = {"ran": FALSE_RAN, "too old": re.compile(r"too old[^.\n]*")}
    seen = {}
    os.kill(pid, 19)  # SIGSTOP: alice's computer sleeps
    try:
        watch(P, "bob", SLEEP, bad, seen)
        asleep = P.text("bob")
    finally:
        os.kill(pid, 18)  # SIGCONT
    t0 = time.time()
    P.check("bob's page never said the command ran while alice slept", "ran" not in seen, seen.get("ran"))
    P.check("bob's page never called alice's Huddle too old while it slept", "too old" not in seen, seen.get("too old"))
    if "link to alice" in asleep or "lost" in asleep:
        P.check("once the link is said lost, the command had no answer yet", "no response yet" in asleep, asleep[-1200:])
    back = until(lambda: (fine_wait(P, "bob") or {}).get("away") is False or "no response yet" not in P.text("bob"), 60)
    took = time.time() - t0
    print(f"together link back on bob's side {took:.1f}s after alice's computer woke", flush=True)
    watch(P, "bob", 6, bad, seen, step=2)
    P.check("after waking: the link that takes bob's word is back within 15 s", back and took < 15, f"{took:.1f}s {fine_wait(P, 'bob')}")
    P.check("after waking: nothing calls alice's Huddle too old", "too old" not in seen, seen.get("too old"))
    L.settle(P, "alice")
    P.click("alice", "Allow once", ms=20000)
    P.check("both pages say it worked once alice allowed it",
            until(lambda: all("cat src/lib.rs" in P.text(w) and "worked" in P.text(w) for w in ("alice", "bob")), 30),
            P.text("bob")[-800:])


def asleep_with_request(P, sleepers, driver):
    """`driver` sends a command that waits for alice to allow it; `sleepers` stop for SLEEP seconds. bob's page never
    says it ran nor calls alice's Huddle too old; after waking it is allowed and both pages say it worked."""
    if driver == "bob":
        L.let_drive(P)
    L.send(P, driver, "Read the library\nRUN: cat src/lib.rs")
    P.see("alice", "It wants to run this on your computer", ms=30000)
    pids = [P.pid(w) for w in sleepers]
    bad = {"ran": FALSE_RAN, "too old": re.compile(r"too old[^.\n]*")}
    seen = {}
    for p in pids:
        os.kill(p, 19)
    try:
        watch(P, "bob", SLEEP, bad, seen, step=5) if "bob" not in sleepers else time.sleep(SLEEP)
    finally:
        for p in pids:
            os.kill(p, 18)
    t0 = time.time()
    # The request comes back, or, when the link closed as alice's computer woke while bob drove, the wheel came back
    # to alice and bob's turn stopped: then what is said must not put it on bob's computer.
    back = until(lambda: "It wants to run this on your computer" in P.text("alice") or "stopped answering" in P.text("alice"), 60)
    print(f"{'+'.join(sleepers)} asleep {SLEEP}s, {driver} driving: pages settled {time.time() - t0:.1f}s after waking", flush=True)
    watch(P, "bob", 10, bad, seen, step=2)
    tag = f"{'+'.join(sleepers)} asleep, {driver} driving"
    P.check(f"{tag}: bob's page never said the command ran", "ran" not in seen, seen.get("ran"))
    P.check(f"{tag}: nothing called alice's Huddle too old", "too old" not in seen, seen.get("too old"))
    P.check(f"{tag}: the pages settle after waking", back, P.text("alice")[-600:])
    if "bob" not in sleepers:
        P.check(f"{tag}: alice's page does not say bob's computer stopped answering",
                "bob\u2019s computer stopped answering" not in P.text("alice") and "bob's computer stopped answering" not in P.text("alice"),
                P.text("alice")[-900:])
    if "It wants to run this on your computer" not in P.text("alice"):
        P.shot("alice", f"{'-'.join(sleepers)}-after")
        return
    L.settle(P, "alice")
    P.click("alice", "Allow once", ms=20000)
    P.check(f"{tag}: both pages say it worked once alice allowed it",
            until(lambda: all("cat src/lib.rs" in P.text(w) and "worked" in P.text(w) for w in ("alice", "bob")), 40),
            P.text("bob")[-800:])


def guest_asleep(P):
    L.let_drive(P)
    L.send(P, "bob", "Think a while\nSLEEP: 6000")
    time.sleep(1.5)
    pid = P.pid("bob")
    bad = {"too old": re.compile(r"too old[^.\n]*")}
    seen = {}
    os.kill(pid, 19)
    try:
        watch(P, "alice", SLEEP, bad, seen)
    finally:
        os.kill(pid, 18)
    watch(P, "bob", 15, {**bad, "left": re.compile(r"(?:Since you|You) left[^\n]*")}, seen)
    P.check("no page called a Huddle too old while bob's computer slept", "too old" not in seen, seen.get("too old"))
    P.check("bob's page does not say he left, after a sleep", "left" not in seen, seen.get("left"))
    P.check("alice's page says what happened to bob's turn",
            re.search(r"bob|stopped answering|not reached", P.text("alice")) is not None, P.text("alice")[-800:])


def run():
    P = S.Part("sleep", {"alice": "mbp", "bob": "xps"})
    try:
        L.live_pair(P)
        cases = os.environ.get("SLEEP_CASES", "host,guest").split(",")
        if "host" in cases:
            host_asleep(P)
        if "guest" in cases:
            guest_asleep(P)
        if "hostdrive" in cases:  # alice's computer sleeps while bob drives
            asleep_with_request(P, ["alice"], "bob")
        if "both" in cases:
            asleep_with_request(P, ["alice", "bob"], "alice")
    except Exception as e:
        P.check("no step failed", False, f"{type(e).__name__}: {e}")
    return P.finish()


if __name__ == "__main__":
    sys.exit(run())
