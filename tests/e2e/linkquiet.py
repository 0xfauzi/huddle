"""How soon a guest of a live session reads that the host's computer no longer answers, and that they never read it while
that computer is only busy or the link between them is slow (about a minute and a half; Linux, with a C compiler).

    linkquiet.py [link ...] [--secs N]

Each link is a pair of its own, alice's live session with bob in it, over a line made slow by slow_link.c: `good`, `far`
(300 ms each way, give or take 200), `thin` (32 KB a second with 2 s of data held on the way, and alice sends more than
goes through), `lossy` (one packet of ten lost each way), `busy` (three programs a core take the whole computer). For N
seconds (25) bob's page may not say it. Then alice's Huddle stops dead, as in a crash: the page has to say so within
three seconds, and to be back in the session once alice's computer is."""
import os, re, signal, struct, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_back_live as L
import page_story as S
from page_story import until

HERE = os.path.dirname(os.path.abspath(__file__))
# bytes a second, delay ms, jitter ms, lost in 1000, ms of data held
LINKS = {"good": (0, 0, 0, 0, 0), "far": (0, 300, 200, 0, 0), "thin": (32000, 40, 10, 0, 2000), "lossy": (0, 40, 20, 100, 0),
         "busy": (0, 0, 0, 0, 0)}
SAYS = "alice\u2019s machine isn\u2019t responding."


class Part(S.Part):
    def __init__(self, name, people, so):
        self.line = {w: os.path.join(S.TOP, f"line-{name}-{w}") for w in people}
        for w in people:
            open(self.line[w], "wb").write(struct.pack("5i", 0, 0, 0, 0, 0))
        self.extra = {w: {"LD_PRELOAD": so, "HUDDLE_SLOW_LINK": self.line[w]} for w in people}
        super().__init__(name, people)

    def link(self, how):
        for w in self.people:
            with open(self.line[w], "r+b") as f:
                f.write(struct.pack("5i", *LINKS[how]))


def quiet_said(P):
    return [x.split()[0] for x in open(os.path.join(P.hh("bob"), "daemon.log"), errors="replace") if "does not answer" in x]


def one(how, so, secs, done, ready, parts):
    P = Part(how, {"alice": "mbp", "bob": "xps"}, so)
    parts.append(P)
    load, on = [], threading.Event()
    try:
        L.live_pair(P, drive=False)
        ready.wait(120)
        on.set()
        P.link(how)
        if how == "busy":
            load = [subprocess.Popen([sys.executable, "-c", "while 1: pass"]) for _ in range(3 * os.cpu_count())]
        if how == "thin":
            def pour():
                n = 0
                while on.is_set():
                    n += 1
                    P.cli("alice", "send", "bob", f"{n} " + "word " * 5000)
            for _ in range(3):
                threading.Thread(target=pour, daemon=True).start()
        time.sleep(secs)
        before = quiet_said(P)
        P.check(f"{how}: {secs} s, and bob's page never said that alice's computer does not answer", not before and SAYS not in P.text("bob"),
                f"{len(before)} times; {P.text('bob')[:300]}")
        on.clear()
        done.wait(120)  # (the crash is timed on a computer that is not busy with another link's check)
        for p in load:
            p.kill()
        pid = int(P.pid("alice"))
        os.kill(pid, signal.SIGSTOP)
        t = time.time()
        said = until(lambda: SAYS in P.text("bob"), 12, step=0.05)
        took = time.time() - t
        P.check(f"{how}: alice's Huddle stopped dead, and bob read it within three seconds", said and took <= 3, f"{took:.1f} s")
        print(f"  {how}: read after {took:.2f} s", flush=True)
        P.check(f"{how}: bob is not offered to join again meanwhile", "Join again" not in P.text("bob"), P.text("bob")[:600])
        time.sleep(2)
        os.kill(pid, signal.SIGCONT)
        P.check(f"{how}: once alice's computer answers, bob is in the session again", until(lambda: SAYS not in P.text("bob") and "Suggest" in P.text("bob"), 20),
                P.text("bob")[:600])
    except Exception as e:
        P.check(f"{how}: the part went through", False, repr(e)[:800])
        for b in (ready, done):
            b.abort()
    finally:
        on.clear()
        for p in load:
            p.kill()
        P.finish()


def main():
    if sys.platform != "linux":
        print("SKIP: this needs Linux")
        return 0
    secs = int(sys.argv[sys.argv.index("--secs") + 1]) if "--secs" in sys.argv else 25
    which = [a for a in sys.argv[1:] if a in LINKS] or ["good", "far", "thin", "lossy"]
    so = os.path.join(S.TOP, "slow_link.so")
    subprocess.run(["cc", "-O2", "-shared", "-fPIC", "-o", so, os.path.join(HERE, "slow_link.c"), "-ldl", "-lpthread"], check=True)
    parts, ready, done = [], threading.Barrier(len(which)), threading.Barrier(len(which))
    ts = [threading.Thread(target=one, args=(h, so, secs, done, ready, parts)) for h in which]
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    bad = [n for P in parts for n, ok, *_ in P.results if not ok]
    print(f"{sum(len(P.results) for P in parts) - len(bad)} passed, {len(bad)} failed" + "".join("\n  " + b for b in bad))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
