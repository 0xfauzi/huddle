"""A guest's own suggestions after their Huddle started again, on real Huddles (page_story's Part; the session as
page_back_live.live_pair: alice hosts, bob is in it and suggests):

    build && clean python3 tests/e2e/suggestion_back.py [waits oldhost oldguest]     (BACK_SHOTS=1: the pictures too)

- waits: bob suggests four things and his computer goes off. alice sends one, turns one down with why; two wait on. bob
  is back and joins again: his page shows the two that wait, each with Take back, and what became of the turned-down
  one. Take back takes one out of alice's page; the other alice sends. His Huddle restarts once more: what he took out
  is not back as waiting, and nothing is there twice.
- oldhost, oldguest (HUDDLE_OLD_BIN, a build of main, say; skipped, and said, without it): with the other side on the
  older build bob joins again, suggests, and alice sends it; an older host is offered no Take back.
The parts run at the same time.
"""
import os, signal, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S, page_back_live as L
from page_story import until

OLD = os.environ.get("HUDDLE_OLD_BIN", "")


def notes(P, who):
    """The suggestions and what is said of them in `who`'s column, each as one line."""
    return L.ev(P, who, "[...document.querySelectorAll('#todo .q,#todo .wh9')].map(e=>e.innerText.replace(/\\s*\\n\\s*/g,' | '))") or []


def shots(P, tag):
    if not os.environ.get("BACK_SHOTS"):
        return
    for dark in (False, True):
        for wd, ht in ((1440, 900), (1280, 640), (720, 1100)):
            P.B("size", "bob", width=wd, height=ht)
            P.B("dark", "bob", dark=dark)
            time.sleep(0.8)
            P.shot("bob", f"{tag}-bob-{wd}-{'dark' if dark else 'light'}")
    P.B("size", "bob", width=1440, height=900)
    P.B("dark", "bob", dark=False)


def off(P):
    """bob's computer goes off: his browser and his Huddle at once."""
    pid = P.pid("bob")
    P.B("close", "bob")
    P.opened.pop("bob", None)
    os.kill(pid, signal.SIGKILL)


def on(P):
    P.cli("bob", "team")
    P.open_huddle("bob")
    P.click("bob", "Join", ms=40000)
    P.click("bob", "Open", ms=30000)
    P.see("bob", "Your suggestion", ms=30000)


def part_waits(P):
    L.live_pair(P, drive=False)
    for t in ("Say one", "Try two", "Try three", "Try four"):
        L.send(P, "bob", t, suggest=True)
        P.see("alice", t, ms=20000)
    P.check("each of bob's waits, with Take back", until(lambda: len([n for n in notes(P, "bob") if "It waits for alice" in n and "Take back" in n]) == 4, 10), notes(P, "bob"))
    off(P)
    until(lambda: "unreachable" in P.text("alice") or "stopped answering" in P.text("alice"), 30)
    P.click("alice", "Send bob\u2019s suggestion to Claude")  # (the first)
    P.see("alice", "with bob\u2019s words\nSay one", ms=30000)
    P.click("alice", "Decline bob\u2019s suggestion")
    P.fill("alice", "Reason (shown to bob)", "not this week")
    P.click("alice", "Decline")
    P.check("two wait on alice's page", until(lambda: len([n for n in notes(P, "alice") if "bob suggests" in n]) == 2, 10), notes(P, "alice"))
    on(P)
    waits = lambda: [n for n in notes(P, "bob") if "It waits for alice" in n]
    P.check("bob's page shows the two that wait, each with Take back",
            until(lambda: len(waits()) == 2 and all("Take back" in n for n in waits()), 20)
            and "Try three" in waits()[0] and "Try four" in waits()[1], notes(P, "bob"))
    P.check("and what became of the one alice turned down",
            until(lambda: any("alice declined your suggestion: not this week" in n for n in notes(P, "bob")), 5), notes(P, "bob"))
    P.check("the one she sent is a turn, with his words, and waits no more",
            "with your words\nSay one" in P.text("bob") and not any("Say one" in n for n in waits()), P.text("bob")[:900])
    shots(P, "back")
    P.click("bob", "Withdraw your suggestion")  # (the first: three)
    P.check("Take back takes it out of alice's page", until(lambda: not any("Try three" in n for n in notes(P, "alice")), 10), notes(P, "alice"))
    P.check("bob reads that it did not go", until(lambda: any("Try three" in n and "you took it out" in n for n in notes(P, "bob")), 10), notes(P, "bob"))
    shots(P, "taken-back")
    off(P)
    until(lambda: "unreachable" in P.text("alice"), 30)
    on(P)
    P.check("back once more: only the fourth waits, once", until(lambda: len(waits()) == 1, 15) and "Try four" in waits()[0], notes(P, "bob"))
    P.click("alice", "Send bob\u2019s suggestion to Claude")
    P.check("alice sends it, and it waits no more on bob's page",
            until(lambda: "with your words\nTry four" in P.text("bob") and not waits(), 30), P.text("bob")[-900:])
    P.check("what bob took back never reached Claude", "Try three" not in S.text_of(os.path.join(P.D, "stream-alice.log")))


def part_old(P):
    L.live_pair(P, drive=False)
    L.send(P, "bob", "Say before", suggest=True)
    P.see("alice", "Say before", ms=20000)
    P.check("an older Huddle on either side: no Take back is offered", not any("Take back" in n for n in notes(P, "bob")), notes(P, "bob"))
    off(P)
    until(lambda: "unreachable" in P.text("alice"), 30)
    on(P)
    L.send(P, "bob", "Say after", suggest=True)
    P.see("alice", "Say after", ms=20000)
    P.click("alice", "Send bob\u2019s suggestion to Claude")
    P.check("the first still goes in", until(lambda: "with your words\nSay before" in P.text("bob"), 30), P.text("bob")[-900:])
    P.click("alice", "Send bob\u2019s suggestion to Claude")
    P.check("and so does the one after", until(lambda: "with your words\nSay after" in P.text("bob"), 30), P.text("bob")[-900:])


PARTS = {"waits": (part_waits, None), "oldhost": (part_old, "alice"), "oldguest": (part_old, "bob")}


def one(name, out):
    f, old = PARTS[name]
    P = S.Part("sugback-" + name, {"alice": "mbp", "bob": "xps"})
    if old:
        P.bins[old] = OLD
    out[name] = P
    try:
        f(P)
    except Exception as e:
        P.check("the part went through", False, repr(e)[:900])
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()


if __name__ == "__main__":
    names = sys.argv[1:] or [n for n in PARTS if OLD or not PARTS[n][1]]
    if not OLD:
        print("skipped: no older build (HUDDLE_OLD_BIN) for oldhost and oldguest", flush=True)
    out = {}
    ts = [threading.Thread(target=one, args=(n, out)) for n in names]
    [t.start() for t in ts]
    [t.join() for t in ts]
    bad = [(n, r[0]) for n, P in out.items() for r in P.results if not r[1]]
    print(f"\n{sum(len(P.results) for P in out.values())} checks, failed: {bad}", flush=True)
    sys.exit(1 if bad else 0)
