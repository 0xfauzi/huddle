"""A team that connects over a VPN such as Tailscale, on the page, against two real daemons.

    cargo build && sudo python3 tests/e2e/page_vpn.py [--cut]

Two network namespaces stand for two computers at two homes: each has a home network of its own (with the same address,
as homes do) and they can reach each other only over an interface called tailscale0 with addresses of 100.64.0.0/10,
packets of 1280 bytes and no multicast, as Tailscale gives them. No relay, no other server. It is not Tailscale itself.
alice chooses "Mesh VPN" with none on, turns it on, looks again and starts the team; bob reads the link before the
VPN is on (the page says so), turns it on and joins. `--cut` also takes the VPN away and gives it back, and says how
long each took to show (about a minute more). Needs Linux, root and `ip`. Pictures: HUDDLE_STORY_SHOTS.
"""
import json, os, re, shutil, subprocess, sys, time

if not sys.platform.startswith("linux") or os.geteuid() or not shutil.which("ip"):
    sys.exit("page_vpn.py needs Linux, root and the `ip` command: not run")
import page_story as ps

NS = {"alice": (f"hv{os.getpid()}a", "100.101.7.1"), "bob": (f"hv{os.getpid()}b", "100.88.200.9")}
run, popen, Browser = subprocess.run, subprocess.Popen, ps.Browser


def ip(line):
    r = run("ip " + line, shell=True, capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(f"ip {line}: {r.stderr}")


def vpn(who, on):
    n, addr = NS[who]
    if on:
        ip(f"-n {n} addr replace {addr}/32 dev tailscale0")
        ip(f"-n {n} link set tailscale0 mtu 1280 multicast off up")
        ip(f"-n {n} route replace 100.64.0.0/10 dev tailscale0")
    else:
        ip(f"-n {n} link set tailscale0 down")


def inside(args, **kw):
    """Huddle's program runs in the namespace of the person it is for."""
    who = (kw.get("env") or {}).get("USER")
    at = ["ip", "netns", "exec", NS[who][0]] if who in NS and isinstance(args, list) and args[0] == ps.BIN else []
    return run(at + args if at else args, **kw)


class Browsers:
    """One browser for each person, in their namespace: a page is served on 127.0.0.1 there."""

    def __init__(self, d):
        self.of = {}
        for who, (n, _) in NS.items():
            ps.subprocess.Popen = lambda a, n=n, **kw: popen(["ip", "netns", "exec", n, *a], **kw)
            self.of[who] = Browser(d)
        ps.subprocess.Popen = popen

    def __call__(self, cmd, page=None, **kw):
        return [b(cmd, page, **kw) for w, b in self.of.items() if page in (None, w)][-1]

    def close(self):
        for b in self.of.values():
            b.close()


def main():
    P = None
    try:
        for n, _ in NS.values():
            ip(f"netns add {n}")
            ip(f"-n {n} link set lo up")
            ip(f"-n {n} link add eth0 type veth peer name eth0p")
            ip(f"-n {n} addr add 192.168.1.20/24 dev eth0")
            for dev in ("eth0p", "eth0"):
                ip(f"-n {n} link set {dev} up")
        ip(f"-n {NS['alice'][0]} link add tailscale0 type veth peer name tailscale0 netns {NS['bob'][0]}")
        ps.subprocess.run, ps.Browser = inside, Browsers
        P = ps.Part("vpn", {"alice": "mbp", "bob": "xps"})
        P.open_huddle("alice")
        P.see("alice", "Pair with teammates in Claude Code.")
        P.fill("alice", "Your name", "alice")
        P.click("alice", "Start a session", loose=True)
        P.click("alice", "Start a team without a session")
        P.fill("alice", "Team name", "acme")
        P.click("alice", "Next")
        P.click("alice", "Mesh VPN", loose=True)
        P.see("alice", "No VPN detected on this machine.")
        P.shot("alice", "vpn-none")
        vpn("alice", True)
        P.click("alice", "Look again")
        P.see("alice", "This computer is on a VPN, at 100.101.7.1")
        P.shot("alice", "vpn-found")
        P.B("size", "alice", width=400, height=1750)
        P.shot("alice", "vpn-found-400")
        P.B("size", "alice", width=1440, height=900)
        P.click("alice", "Start acme")
        P.see("alice", "acme has started.", ms=60000)
        P.see("alice", "They\u2019ll need your VPN connected first.")
        link = re.search(r"hd1-\S+", P.cli("alice", "link"))[0]
        P.open_huddle("bob")
        P.fill("bob", "Your name", "bob")
        P.click("bob", "Open an invitation", loose=True)
        P.fill("bob", "Invite, team link, or four words", link)
        P.see("bob", "acme connects over a VPN, and Huddle sees none on this computer.")
        P.shot("bob", "vpn-join")
        vpn("bob", True)
        P.click("bob", "Join acme as bob", loose=True)
        P.see("bob", "You are in acme.", ms=60000)
        here = lambda: re.search(r"bob +xps +(direct|relay|offline)[^\n]*", P.cli("alice", "team"))
        ps.until(lambda: here() and here()[1] == "direct", 30)
        P.check("alice and bob are connected directly, over the VPN", here() and here()[1] == "direct", str(here()))
        if "--cut" in sys.argv:
            for on, want in ((False, "offline"), (True, "direct")):
                vpn("alice", on)
                t = time.time()
                ps.until(lambda: here() and here()[1] == want, 90)
                P.check(f"VPN {'back' if on else 'gone'}: alice sees bob {want}", here()[1] == want,
                        f"{time.time() - t:.0f} s")
    except ps.Step as e:
        P.check(str(e), False)
    finally:
        if P:
            P.finish()
        for n, _ in NS.values():
            for pid in run(["ip", "netns", "pids", n], capture_output=True, text=True).stdout.split():
                run(["kill", pid])
            run(["ip", "netns", "del", n], capture_output=True)
    ok = bool(P) and all(good for _, good in P.results)
    if ok:
        shutil.rmtree(ps.TOP, ignore_errors=True)
    return ok


if __name__ == "__main__":
    sys.exit(0 if main() else 1)
