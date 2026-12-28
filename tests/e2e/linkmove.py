"""The address a link uses goes away (a VPN switched off, a dock unplugged) while other addresses still work: what
teammates send must go on arriving (about a minute). Runs in a network of its own (`unshare`), which needs Linux
and root, or a system that lets anyone make one; says so and skips without it.

Six interfaces are there before two Huddles connect. Four times, the interface whose address the link uses is
taken away. No message may take longer than 12 seconds: 8 of silence (`net.rs`, SILENT), and the new link.
"""
import os, re, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import linklag
import page_story as S

IFS = range(0, 12, 2)
OWN = ["unshare", "-n"] if hasattr(os, "geteuid") and os.geteuid() == 0 else ["unshare", "-r", "-n"]


def ip(*a):
    return subprocess.run(["ip", *a], capture_output=True, text=True)


def used(P):
    """The number of the interface whose address alice's link uses now."""
    sel = [x for x in open(os.path.join(P.hh("alice"), "debug.log"), errors="replace") if "path::selected" in x]
    m = re.search(r" network_path=Ip\((?:\[::ffff:)?10\.251\.(\d+)\.1", sel[-1]) if sel else None
    return m and m[1]


def main():
    if "--own" not in sys.argv:
        if sys.platform != "linux" or subprocess.run([*OWN, "ip", "link", "set", "lo", "up"]).returncode:
            print("SKIP: this needs Linux and the right to make a network of its own")
            return 0
        return subprocess.run([*OWN, sys.executable, os.path.abspath(__file__), "--own"]).returncode
    ip("link", "set", "lo", "up")
    P = linklag.Part("linkmove", {"alice": "mbp", "bob": "xps"})
    try:
        for i in IFS:
            ip("link", "add", f"hmv{i}", "type", "veth", "peer", "name", f"hmv{i + 1}")
            ip("addr", "add", f"10.251.{i}.1/24", "dev", f"hmv{i}")
            ip("link", "set", f"hmv{i}", "up"), ip("link", "set", f"hmv{i + 1}", "up")
        for w in P.people:
            os.makedirs(P.hh(w), exist_ok=True)
            with open(os.path.join(P.hh(w), "config.toml"), "a") as f:
                f.write("debug_log = true\n")
        S.team_cli(P)
        gone, sent, end, due = 0, 0, time.time() + 66, time.time() + 6
        while time.time() < end:
            t = time.time()
            if gone < 4 and t > due:
                n = used(P)
                if n and ip("link", "del", f"hmv{n}").returncode == 0:
                    gone += 1
                    due = t + 13
                    print(f"  took away the address in use, 10.251.{n}.1", flush=True)
            subprocess.run([S.BIN, "send", "bob", f"n{sent}"], env=P.env("alice"), capture_output=True,
                           stdin=subprocess.DEVNULL)
            sent += 1
            time.sleep(max(0, .25 - (time.time() - t)))
        time.sleep(3)
        o, r = linklag.frames(P, "alice", "out"), linklag.frames(P, "bob", "in")
        late = {k: (r[k] - at) if k in r else None for k, at in o.items()}
        worst = max((d for d in late.values() if d is not None), default=None)
        P.check("the address in use was taken away four times", gone == 4, gone)
        P.check(f"every message arrived ({len(o)}, {gone} times without its address)",
                o and None not in late.values(), [k for k, d in late.items() if d is None])
        P.check(f"none took longer than 12 s (the longest: {(worst or 0) / 1000:.1f} s)",
                worst is not None and worst < 12000, sorted(d for d in late.values() if d)[-8:])
    except S.Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return 0 if all(ok for _, ok in P.results) else 1


if __name__ == "__main__":
    sys.exit(main())
