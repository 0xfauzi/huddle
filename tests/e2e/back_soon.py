"""A guest whose computer sleeps for a short while (kill -STOP, then -CONT) has back what they had in a live session,
on real Huddles (page_story's Part; the session as page_back_live.live_pair: alice hosts, bob is in it):

    build && clean python3 tests/e2e/back_soon.py [write wheel given over]     (BACK_SHOTS=1: the pictures too)

- write: bob may write to Claude and sleeps while a turn of his runs and a prompt of his waits. alice's page says he is
  away; his turn is stopped and the waiting prompt never goes in; awake, he writes again without asking, and what he
  sends goes in. Asleep once more, alice takes it back in one press: awake, he only watches. Asleep once more, the right
  he had it under is revoked: awake, he only watches.
- wheel: the same for the wheel, which a guest with an older Huddle has: he drives again; taken back, he follows.
- given: alice gives the wheel to carol while bob is away: awake, bob follows, and carol keeps it.
- over: away for longer than Huddle holds it (HUDDLE_TEST_AWAY_MS here, five minutes otherwise): he only watches.
The parts run at the same time.
"""
import json, os, re, signal, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S, page_back_live as L
from page_story import until

# Longer than the eight seconds after which a link to a silent computer closes.
SLEEP = float(os.environ.get("BACK_SLEEP_S", "14"))


def stream(P):
    return S.text_of(os.path.join(P.D, "stream-alice.log"))


def row(P, who, p="bob"):
    """What `who`'s page says at p's row."""
    return L.ev(P, who, f"document.querySelector('.end[data-p=\"{p}\"]')?.innerText||''") or ""


def writes(P):
    return L.ev(P, "bob", "document.querySelector('#send')?.getAttribute('aria-label')||''") == "Send to Claude"


def suggests(P):
    t = L.ev(P, "bob", "document.querySelector('#send')?.getAttribute('aria-label')||''")
    return t == "Suggest to alice"


def says(P, who, text):
    P.fill(who, "What should Claude do?", text)
    P.click(who, "Send to Claude")


def shots(P, tag):
    if not os.environ.get("BACK_SHOTS"):
        return
    for w in ("alice", "bob"):
        for dark in (False, True):
            for wd, ht in ((1440, 900), (1280, 640), (720, 1100)):
                P.B("size", w, width=wd, height=ht)
                P.B("dark", w, dark=dark)
                time.sleep(0.8)
                P.shot(w, f"{tag}-{w}-{wd}-{'dark' if dark else 'light'}")
        P.B("size", w, width=1440, height=900)
        P.B("dark", w, dark=False)


def asleep(P, tag, meanwhile=None, secs=SLEEP):
    """bob's computer sleeps; alice's page says he is away; `meanwhile`; it wakes and bob is in the session again."""
    pid = P.pid("bob")
    os.kill(pid, signal.SIGSTOP)
    t0 = time.time()
    try:
        P.check(f"{tag}: alice's page says bob is away, with Take back beside it",
                until(lambda: "away" in row(P, "alice") and "Take back" in row(P, "alice"), 25), row(P, "alice"))
        if meanwhile:
            meanwhile()
        time.sleep(max(0, secs - (time.time() - t0)))
    finally:
        os.kill(pid, signal.SIGCONT)
    woke = time.time()
    P.check(f"{tag}: bob is in the session again by himself",
            until(lambda: not re.search("away|not reached", row(P, "alice")), 40), row(P, "alice"))
    print(f"[{P.name}] {tag}: in again {time.time() - woke:.1f}s after waking", flush=True)


def stays_watching(P, tag):
    time.sleep(3)
    P.check(f"{tag}: bob only watches", until(lambda: suggests(P), 15) and not writes(P), P.text("bob")[-900:])


def base(P, holds):
    os.makedirs(holds, exist_ok=True)
    P.extra = {"alice": {"HUDDLE_FAKE_HOLD_DIR": holds, **getattr(P, "more", {})}}


def part_write(P):
    holds = os.path.join(P.D, "holds")
    base(P, holds)
    L.live_pair(P, drive=False)
    P.click("alice", "bob: Writes to Claude", ms=20000)
    P.confirm("alice")
    P.check("bob writes", until(lambda: writes(P), 20), P.text("bob")[-600:])
    says(P, "bob", "HOLD: one")
    P.check("bob's turn runs", until(lambda: "HOLD: one" in stream(P), 15), stream(P)[-400:])
    says(P, "bob", "Say b-waits")

    def then():
        P.check("bob's turn stopped as his computer went quiet",
                until(lambda: "Stopped" in P.text("alice"), 10), P.text("alice")[-900:])
        shots(P, "away")
        t = L.ev(P, "alice", "document.querySelector('.end[data-p=\"bob\"] span')?.title||''") or ""
        P.check("alice reads until when it is held", re.fullmatch(r"Back by \d\d:\d\d, bob can write again", t) is not None, t)
        says(P, "alice", "Say a-meanwhile")
        P.check("alice writes on meanwhile", until(lambda: "fake reply to: Say a-meanwhile" in P.text("alice"), 20), stream(P)[-500:])
    asleep(P, "asleep once", then)
    P.check("bob writes again, and nobody was asked", until(lambda: writes(P), 15), P.text("bob")[-900:])
    P.check("alice's page has him at Writes again", until(lambda: L.ev(P, "alice", "document.querySelectorAll('.kn9[aria-label=\"bob\"] button[aria-pressed=true]').length") == 2, 10), row(P, "alice"))
    shots(P, "back")
    P.check("the prompt that waited as he went never went in", "b-waits" not in stream(P), stream(P)[-600:])
    P.fill("bob", "What should Claude do?", "Say b-after")
    P.click("bob", "Send to Claude")
    P.check("what he sends now goes in", until(lambda: "fake reply to: Say b-after" in P.text("alice"), 20), stream(P)[-600:])
    # taken back while he is away
    asleep(P, "taken back", lambda: (P.click("alice", "Take back what bob may do"), P.check(
        "Take back works at once", until(lambda: "away" not in row(P, "alice"), 5), row(P, "alice"))))
    stays_watching(P, "taken back")
    # the right revoked while he is away
    P.click("alice", "bob: Writes to Claude")
    P.check("let write again, bob writes", until(lambda: writes(P), 20), P.text("bob")[-600:])
    asleep(P, "revoked", lambda: (P.in_terminal("alice", "revoke", "--to", "bob", "--right", "drive"), P.check(
        "a right that ended is not held", until(lambda: "away" not in row(P, "alice"), 6), row(P, "alice"))))
    stays_watching(P, "revoked")


def drives(P, who="bob"):
    return L.ev(P, who, "document.querySelector('#send')?.getAttribute('aria-label')||''") == "Send to Claude"


def part_wheel(P):
    base(P, os.path.join(P.D, "holds"))
    L.live_pair(P)
    L.let_drive(P)
    says(P, "bob", "HOLD: one")
    P.check("bob's turn runs", until(lambda: "HOLD: one" in stream(P), 15), stream(P)[-400:])

    def then():
        P.check("alice drives while he is away", until(lambda: drives(P, "alice"), 10), P.text("alice")[-600:])
        shots(P, "wheel-away")
    asleep(P, "asleep once", then)
    P.check("bob drives again, and nobody was asked", until(lambda: drives(P) and "drive" in row(P, "bob"), 15), P.text("bob")[-900:])
    shots(P, "wheel-back")
    P.check("he reads it as said to him", until(lambda: "you have the wheel again" in P.text("bob").lower(), 8), P.text("bob")[:900])
    says(P, "bob", "Say b-after")
    # (just after the wheel came, the page asks for a second press: "check where this goes, then send again")
    if until(lambda: "then send again" in P.text("bob"), 1.5):
        P.click("bob", "Send to Claude")
    P.check("what he sends now goes in", until(lambda: "fake reply to: Say b-after" in P.text("alice"), 20), (L.draft_of(P, "bob"), P.text("bob")[:1500], stream(P)[-300:]))
    asleep(P, "taken back", lambda: (P.click("alice", "Take back what bob may do"), P.check(
        "Take back works at once", until(lambda: "away" not in row(P, "alice"), 5), row(P, "alice"))))
    stays_watching(P, "taken back")


def carol_in(P):
    link = json.loads(P.cli("alice", "link", "--json"))["link"]
    P.cli("carol", "join", link, "--as", "carol", "--no-setup")
    until(lambda: "carol" in P.cli("alice", "team"), 30)
    for x, y in (("alice", "carol"), ("carol", "alice")):
        P.in_terminal(x, "verify", y)


def part_given(P):
    base(P, os.path.join(P.D, "holds"))
    L.live_pair(P, guests=("bob", "carol"), after_team=carol_in)
    P.open_huddle("carol")
    P.click("carol", "Join", ms=30000)
    P.click("carol", "Open", ms=30000)
    P.see("carol", "fake reply to: Say hello", ms=30000)
    P.click("alice", "Let drive", ms=30000)  # (bob's row is the first)
    P.answer_window("alice", P.code_shown("alice", ms=6000))
    P.take_wheel("bob")

    def then():
        P.click("alice", "Let drive", ms=30000)  # (only carol's row has it now)
        P.answer_window("alice", P.code_shown("alice", ms=6000))
        P.take_wheel("carol")
        P.check("nothing is held for bob any more", until(lambda: "away" not in row(P, "alice"), 6), row(P, "alice"))
    asleep(P, "given to carol", then)
    stays_watching(P, "given to carol")
    P.check("carol still drives", drives(P, "carol") and "drives" in row(P, "alice", "carol"), row(P, "alice", "carol"))


def part_over(P):
    P.more = {"HUDDLE_TEST_AWAY_MS": "6000"}
    base(P, os.path.join(P.D, "holds"))
    L.live_pair(P, drive=False)
    P.click("alice", "bob: Writes to Claude", ms=20000)
    P.confirm("alice")
    P.check("bob writes", until(lambda: writes(P), 20), P.text("bob")[-600:])
    asleep(P, "too long", lambda: P.check("the time over, alice's page says he is not reached, with nothing to take back",
                                          until(lambda: "not reached" in row(P, "alice") and "Take back" not in row(P, "alice"), 15), row(P, "alice")))
    stays_watching(P, "too long")


PARTS = {"write": (part_write, ("alice", "bob"), True), "wheel": (part_wheel, ("alice", "bob"), False),
         "given": (part_given, ("alice", "bob", "carol"), False), "over": (part_over, ("alice", "bob"), True)}
MACHINES = {"alice": "mbp", "bob": "xps", "carol": "nuc"}


def one(name, out):
    f, who, write = PARTS[name]
    P = S.Part("soon-" + name, {w: MACHINES[w] for w in who}, write=write)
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
    out = {}
    ts = [threading.Thread(target=one, args=(n, out)) for n in (sys.argv[1:] or PARTS)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    bad = [(n, r[0]) for n, P in out.items() for r in P.results if not r[1]]
    print(f"\n{sum(len(P.results) for P in out.values())} checks, failed: {bad}", flush=True)
    sys.exit(1 if bad else 0)
