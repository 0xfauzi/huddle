"""How long a frame takes between two linked Huddles (a measurement, not a check in the list of runs).

    linklag.py [SECONDS] [PAIRS]
PAIRS teams of two run side by side. In each, alice writes to bob four times a second. Both Huddles keep every frame
they send and read with the time (HUDDLE_WIRE_TAP, debug builds); one stream carries them in order, so the n-th
frame written on a link is the n-th read. Prints how long they took, and each stall over a second with when it began.
Exits 1 when a frame took more than two seconds."""
import json, os, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S

SECS, PAIRS = 60, 3
DEBUG = os.environ.get("LINKLAG_DEBUG")


class Part(S.Part):
    def env(self, who):
        return {**super().env(who), "HUDDLE_WIRE_TAP": os.path.join(self.D, f"tap-{who}")}


def frames(P, who, way):
    """Per peer, the times of the message frames `who` wrote or read, by message id."""
    out = {}
    for line in open(os.path.join(P.D, f"tap-{who}"), errors="replace"):
        try:
            o = json.loads(line)
        except ValueError:
            continue
        f = o["frame"]
        if o["dir"] == way and "msg" in json.dumps(f)[:200]:
            m = f.get("msg") or (f.get("Msg") or {}).get("msg") or {}
            if m.get("id"):
                out.setdefault(m["id"], o["at"])
    return out


def pair(n, res):
    P = Part(f"lag{n}", {"alice": "mbp", "bob": "xps"})
    try:
        if DEBUG:
            for w in P.people:
                os.makedirs(P.hh(w), exist_ok=True)
                open(os.path.join(P.hh(w), "config.toml"), "a").write("debug_log = true\n")
        S.team_cli(P)
        end, i = time.time() + SECS, 0
        while time.time() < end:
            t = time.time()
            subprocess.run([S.BIN, "send", "bob", f"n{i}"], env=P.env("alice"), capture_output=True, stdin=subprocess.DEVNULL)
            i += 1
            time.sleep(max(0, .25 - (time.time() - t)))
        time.sleep(3)
        o, r = frames(P, "alice", "out"), frames(P, "bob", "in")
        res[n] = [(at, (r[k] - at) if k in r else None) for k, at in sorted(o.items(), key=lambda x: x[1])]
        print(f"pair {n}: {P.D}", flush=True)
    finally:
        for w in P.people:
            P.cli(w, "stop")
        P.finish()


if __name__ == "__main__":
    SECS, PAIRS = ([int(a) for a in sys.argv[1:]] + [SECS, PAIRS][len(sys.argv) - 1:])[:2]
    res = {}
    ts = [threading.Thread(target=pair, args=(n, res)) for n in range(PAIRS)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    worst = 0
    for n, xs in sorted(res.items()):
        got = sorted(d for _, d in xs if d is not None)
        if not got:
            print(f"pair {n}: nothing measured ({len(xs)} written)")
            worst = 9e9
            continue
        t0 = xs[0][0]
        print(f"pair {n}: {len(xs)} frames, {len(xs) - len(got)} never read; median {got[len(got) // 2]} ms, "
              f"99% {got[int(len(got) * .99)]} ms, worst {got[-1]} ms")
        last = -9e9
        for at, d in xs:
            if (d is None or d > 1000) and at - last > 500:
                print(f"    {(at - t0) / 1000:6.1f} s in: {d} ms")
            if d is None or d > 1000:
                last = at
        worst = max(worst, got[-1], 9e9 if len(got) < len(xs) else 0)
    sys.exit(worst > 2000)
