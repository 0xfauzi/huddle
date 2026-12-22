"""A private team: no public relay or address lookup, ever (DESIGN.md, "Relays").

    cargo build && python3 tests/e2e/private.py [RELAY_URL]

Three machines on this one computer, each in a temporary home, with local-network discovery off (HUDDLE_NO_MDNS), so
the only ways they find each other are the ones a team without a relay has: the addresses in the team link, those a
connection shows, and those teammates pass on. Checks that:
- `init --no-relay` says the team has no relay, what that means, and how to add one; `team` and `doctor` say so too,
  and `doctor` names no public lookup service;
- bob and carol join with links alex made (each names only alex's addresses) and then reach each other, which only
  addresses alex's machine passed on make possible;
- bob's machine comes back on another UDP port (an address change): carol's and alex's machines reach it again, and
  carol's keeps the new address first;
- with alex's machine stopped, bob's comes back on yet another port and still reaches carol's: it dials carol where it
  last was, and carol's learns the new address from the connection;
- `huddle relay default` (Reason's relays, before) is refused; a relay that does not answer is refused, and kept with
  `--anyway` with a warning; `huddle relay none` goes back;
- with RELAY_URL (a relay this computer reaches), the team switches to it and every machine's doctor shows it.
Not covered: two computers, a VPN, a network without multicast (mDNS is simply off here), both sides of a link
changing address while apart (then they meet again only through a relay or on the same network: see DESIGN.md).
"""
import json, os, re, subprocess, sys, tempfile, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.environ.get("HUDDLE_BIN", os.path.join(ROOT, "target", "debug", "huddle"))
RELAY = sys.argv[1] if len(sys.argv) > 1 else None
D = tempfile.mkdtemp(prefix="huddle-private-")
PEOPLE = {"alex": "mbp", "bob": "xps", "carol": "nuc"}
H = {who: os.path.join(D, who) for who in PEOPLE}
results = []
T0 = time.time()
print(f"Working folder: {D}", flush=True)


def check(name, ok, detail=""):
    results.append(bool(ok))
    print(f"{'PASS' if ok else 'FAIL'}: [{time.time() - T0:5.1f}s] {name}" + ("" if ok else f"\n      {detail}"), flush=True)


def env(who):
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE", "TINCAN", "CURSOR", "GEMINI", "COPILOT")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish)}
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=PEOPLE[who], HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HUDDLE_NO_MDNS="1", HOME=os.path.join(D, "home-" + who),
             CLAUDE_CONFIG_DIR=os.path.join(D, "home-" + who, ".claude"), DO_NOT_TRACK="1", TERM="xterm")
    return e


def cli(who, *args, timeout=90):
    r = subprocess.run([BIN, *args], env=env(who), capture_output=True, text=True, timeout=timeout,
                       stdin=subprocess.DEVNULL)
    return (r.stdout + r.stderr).strip()


def until(who, args, ok, secs=60):
    out = ""
    for _ in range(secs):
        out = cli(who, *args)
        if ok(out):
            return out
        time.sleep(1)
    return out


def connected(out, person, machine):
    return re.search(rf"{person}\s+{machine}\s+direct", out) is not None


def book(who):
    p = os.path.join(H[who], "addrs.json")
    return json.load(open(p)) if os.path.exists(p) else {}


def set_port(who, port):
    with open(os.path.join(H[who], "config.toml"), "w") as f:
        f.write(f"port = {port}\n")


for who in PEOPLE:
    os.makedirs(H[who], exist_ok=True)
    os.makedirs(os.path.join(D, "home-" + who), exist_ok=True)

try:
    ep = {who: cli(who, "endpoint") for who in PEOPLE}
    out = cli("alex", "init", "acme", "--as", "alex", "--no-setup", "--no-relay")
    check("init --no-relay starts the team and says it has no relay and how to add one",
          "Created team acme. You are alex on mbp." in out and "Relay: none yet. Computers connect only directly" in out
          and "huddle relay <url>" in out and "not given" not in out, out)
    out = cli("alex", "team")
    check("team says it has no relay", "relay: none yet (direct connections only)" in out, out)

    link = re.search(r"(hd1-\S+)", cli("alex", "link")).group(1)
    out = cli("bob", "join", link, "--as", "bob", "--no-setup")
    check("bob joins with alex's link (no relay, no local discovery)", "Joined team acme as bob on xps." in out, out)
    link = re.search(r"(hd1-\S+)", cli("alex", "link")).group(1)
    out = cli("carol", "join", link, "--as", "carol", "--no-setup")
    check("carol joins with alex's link", "Joined team acme as carol on nuc." in out, out)
    b = book("carol")
    check("carol's machine keeps where alex's was reached", ep["alex"] in b, b)

    out = until("bob", ["team"], lambda o: connected(o, "carol", "nuc"), 90)
    check("bob's and carol's machines reach each other: only alex's machine told them where",
          connected(out, "carol", "nuc") and connected(out, "alex", "mbp"), out)
    check("…and each keeps the other's address", ep["carol"] in book("bob") and ep["bob"] in book("carol"),
          (book("bob"), book("carol")))
    # bob's machine moves: another UDP port, as after a network change.
    cli("bob", "stop")
    set_port("bob", 47811)
    cli("bob", "who")
    out = until("carol", ["team"], lambda o: connected(o, "bob", "xps"), 90)
    check("bob's machine back on another port: carol's reaches it again", connected(out, "bob", "xps"), out)
    out = until("alex", ["team"], lambda o: connected(o, "bob", "xps"), 60)
    check("…and alex's", connected(out, "bob", "xps"), out)
    first = book("carol").get(ep["bob"], [{}])[0].get("addr", "")
    check("…carol's keeps the new address first", first.endswith(":47811"), book("carol"))

    # With alex's machine off, nobody can pass addresses on: bob's dials carol's where it last was.
    cli("alex", "stop")
    cli("bob", "stop")
    set_port("bob", 47812)
    cli("bob", "who")
    out = until("bob", ["team"], lambda o: connected(o, "carol", "nuc"), 90)
    check("with alex's machine off, bob's moves again and still reaches carol's", connected(out, "carol", "nuc"), out)
    # The book is written as the connection's paths come in, which can be a moment after `team` shows it.
    first = ""
    for _ in range(15):
        first = book("carol").get(ep["bob"], [{}])[0].get("addr", "")
        if first.endswith(":47812"):
            break
        time.sleep(1)
    check("…which learns the new address from the connection", first.endswith(":47812"), book("carol"))

    out = cli("bob", "doctor")
    check("doctor says there is no relay, and what to do", "none yet: only computers on the same network or a VPN" in out
          and "huddle relay <url>" in out, out)
    check("…that nothing is looked up on public servers", "none on public servers" in out, out)
    check("…and names no public service", not re.search(r"iroh\.link|reasonmachines|\bn0\b", out), out)

    out = cli("bob", "relay", "default")
    check("`relay default` is refused: there are no public relays", "no longer uses Reason's" in out and "relay none" in out, out)
    out = cli("bob", "relay", "http://127.0.0.1:9", timeout=120)
    check("a relay that does not answer is refused", "couldn't reach relay http://127.0.0.1:9" in out and "now uses" not in out, out)
    out = cli("bob", "relay", "http://127.0.0.1:9", "--anyway", timeout=120)
    check("…and kept with --anyway, with a warning", "Kept without an answer from it" in out and "now uses its own relay" in out, out)
    out = until("carol", ["team"], lambda o: "relay: http://127.0.0.1:9" in o, 30)
    check("the team's machines take it", "relay: http://127.0.0.1:9" in out, out)
    cli("bob", "who")  # its daemon starts again on the new relay (the service would start it here)
    out = until("carol", ["team"], lambda o: connected(o, "bob", "xps"), 90)
    check("…and still connect directly while it does not answer", connected(out, "bob", "xps"), out)
    out = cli("bob", "relay", "none")
    check("`relay none` goes back to direct connections only", "now uses no relay" in out, out)
    for who in ("bob", "carol"):
        cli(who, "who")  # their daemons start again without the relay (the service would start them here)
    until("bob", ["team"], lambda o: connected(o, "carol", "nuc"), 90)
    if RELAY:
        out = cli("bob", "relay", RELAY, timeout=120)
        check(f"the team switches to its own relay {RELAY}", "now uses its own relay" in out, out)
        cli("bob", "who")
        for _ in range(60):
            cli("carol", "who")  # its daemon starts again on the relay (the service would start it here)
            out = cli("carol", "doctor")
            if re.search(r"ok\s+daemon's relay: on ", out):
                break
            time.sleep(1)
        check("…and carol's machine is on it", re.search(r"daemon's relay: on ", out) is not None, out)
finally:
    for who in PEOPLE:
        subprocess.run([BIN, "stop"], env=env(who), capture_output=True, timeout=60)

print(f"\n{sum(results)}/{len(results)} passed")
if all(results):
    import shutil
    shutil.rmtree(D, ignore_errors=True)
sys.exit(0 if all(results) else 1)
