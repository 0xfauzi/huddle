"""Huddle's own relay (DESIGN.md, "Huddle's own relay"): on one of the team's computers, and alone on a server.

    cargo build && python3 tests/e2e/ownrelay.py

Four machines on this one computer, each in a temporary home, with local-network discovery off (HUDDLE_NO_MDNS).
alex, bob and carol are one team; dave starts another. Checks that:
- `relay key` gives the team's key (the founding computer's id);
- `relay host` with an address that does not reach this computer says so, and the team does not use it;
- `relay host` at 127.0.0.1: tested from bob's and carol's computers (each says it reached it), then the team uses it,
  every computer gets on it, and `relay` on alex's says three computers are connected;
- carol taken out of the team: the relay here has two connected;
- `relay serve` alone (no state folder: its HOME and HUDDLE_HOME are empty folders and stay empty) answers its health
  check, and the team switches to it; alex's and bob's computers get on it; its log names nothing but short ids;
- the server restarts while both are on it: both get on it again (the time it takes is printed);
- dave's team, which the server does not serve, is refused with the command that adds it;
- `relay host --off` stops the relay on alex's computer.
Not covered: two computers, a firewall, a router, a computer that sleeps (see DESIGN.md).
"""
import os, re, signal, socket, subprocess, sys, tempfile, time, urllib.request

import person

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.environ.get("HUDDLE_BIN", os.path.join(ROOT, "target", "debug", "huddle"))
D = tempfile.mkdtemp(prefix="huddle-ownrelay-")
WINDOW = person.window(D)
PEOPLE = {"alex": "mbp", "bob": "xps", "carol": "nuc", "dave": "box"}
H = {who: os.path.join(D, who) for who in PEOPLE}
results = []
T0 = time.time()
print(f"Working folder: {D}", flush=True)


def check(name, ok, detail=""):
    results.append(bool(ok))
    print(f"{'PASS' if ok else 'FAIL'}: [{time.time() - T0:5.1f}s] {name}" + ("" if ok else f"\n      {detail}"), flush=True)


def clean_env():
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE", "TINCAN", "CURSOR", "GEMINI", "COPILOT")
    return {k: v for k, v in os.environ.items() if not k.startswith(agentish)}


def env(who):
    e = clean_env()
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=PEOPLE[who], HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HUDDLE_NO_MDNS="1", HOME=os.path.join(D, "home-" + who),
             CLAUDE_CONFIG_DIR=os.path.join(D, "home-" + who, ".claude"), DO_NOT_TRACK="1", TERM="xterm",
             HUDDLE_CONFIRM_BIN=WINDOW)
    return e


def cli(who, *args, timeout=120):
    return person.confirming([BIN, *args], env(who), timeout)


def is_on(who, url=""):
    return f"The team's relay: {url}" in (o := cli(who, "relay")) and "This computer is on it now." in o


def on_relay(who, url, secs=90):
    t = time.time()
    while time.time() - t < secs:
        if is_on(who, url):
            return round(time.time() - t, 1)
        time.sleep(0.5)
    return None


def until(who, args, ok, secs=60):
    out = ""
    for _ in range(secs * 2):
        out = cli(who, *args)
        if ok(out):
            return out
        time.sleep(0.5)
    return out


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def connected(person, machine):
    return lambda o: re.search(rf"{person}\s+{machine}\s+direct", o) is not None


for who in PEOPLE:
    os.makedirs(H[who], exist_ok=True)
    os.makedirs(os.path.join(D, "home-" + who), exist_ok=True)

server = None
SRV_HOME = os.path.join(D, "server-home")
os.makedirs(SRV_HOME)


def serve(port, *teams):
    e = clean_env()
    e.update(HOME=SRV_HOME, HUDDLE_HOME=os.path.join(SRV_HOME, "huddle"))
    args = [BIN, "relay", "serve", "--listen", f"127.0.0.1:{port}"]
    for t in teams:
        args += ["--team", t]
    return subprocess.Popen(args, env=e, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                            stdin=subprocess.DEVNULL)


try:
    ep = {who: cli(who, "endpoint") for who in PEOPLE}
    cli("alex", "init", "acme", "--as", "alex", "--no-setup", "--no-relay")
    for who in ("bob", "carol"):
        link = re.search(r"(hd1-\S+)", cli("alex", "link")).group(1)
        cli(who, "join", link, "--as", who, "--no-setup")
    out = until("alex", ["team"], lambda o: connected("bob", "xps")(o) and connected("carol", "nuc")(o), 90)
    check("a team of three, no relay yet, all connected directly", connected("carol", "nuc")(out), out)

    out = cli("alex", "relay", "key")
    check("relay key is the founding computer's id", out == ep["alex"], out)

    p1 = free_port()
    out = cli("alex", "relay", "host", "--address", "203.0.113.7", "--port", str(p1), timeout=180)
    check("relay host at an address that is not this computer's: says so, and the team does not use it",
          "could not reach it at http://203.0.113.7:" in out and "The team does not use it" in out
          and "The team has no relay" in cli("alex", "relay"), out)

    url1 = f"http://127.0.0.1:{p1}"
    out = cli("alex", "relay", "host", "--address", "127.0.0.1", "--port", str(p1), timeout=180)
    check("relay host: tested from bob's and carol's computers, then the team uses it",
          "bob/xps reached it." in out and "carol/nuc reached it." in out
          and f"The team now uses its own relay {url1}" in out and "sleeps" in out, out)
    took = {who: on_relay(who, url1) for who in ("alex", "bob", "carol")}
    check("every computer of the team gets on the relay on alex's computer", all(v is not None for v in took.values()),
          took)
    print(f"      seconds until on it, after the switch: {took}", flush=True)
    out = until("alex", ["relay"], lambda o: "3 computers connected now" in o, 60)
    check("relay on alex's says it serves the team there, with three computers connected",
          f"This computer serves a relay for the team at {url1}" in out and "3 computers connected now" in out
          and ep["alex"] in out, out)

    out = cli("alex", "remove", "carol")
    out = until("alex", ["relay"], lambda o: "2 computers connected now" in o, 60)
    check("carol taken out: two computers connected to the relay", "2 computers connected now" in out, out)

    p2 = free_port()
    url2 = f"http://127.0.0.1:{p2}"
    # Any program here can ask over the socket: it gets a window, and nothing changes until a person answers it.
    text = ""
    out = person.confirming([BIN, "relay", "none"], env("bob"), 120, answer=lambda code: "cancel")
    text = open(os.path.join(H["bob"], "window-text")).read()
    check("bob asks for no relay and presses Cancel in the window: the team's relay stays",
          "uses no relay" in text and f"The team's relay: {url1}" in cli("alex", "relay")
          and f"The team's relay: {url1}" in cli("bob", "relay"), out + text)
    server = serve(p2, ep["alex"])
    time.sleep(1)
    health = urllib.request.urlopen(f"{url2}/healthz", timeout=5).read().decode()
    check("relay serve answers its health check", health == "ok\n", health)
    out = cli("alex", "relay", url2, timeout=180)
    check("the team switches to the relay server", f"The team now uses its own relay {url2}" in out, out)
    took = {who: on_relay(who, url2) for who in ("alex", "bob")}
    check("alex's and bob's computers get on the relay server", all(v is not None for v in took.values()), took)
    print(f"      seconds until on it, after the switch: {took}", flush=True)

    # The server restarts while both are on it: it knows nobody until a computer sends the team's list again.
    server.send_signal(signal.SIGTERM)
    log1, _ = server.communicate(timeout=20)
    t = time.time()
    server = serve(p2, ep["alex"])
    took = {}
    while time.time() - t < 120 and len(took) < 2:
        for who in ("alex", "bob"):
            if who not in took and is_on(who, url2):
                took[who] = round(time.time() - t, 1)
        time.sleep(0.5)
    check("server restarted: both computers get on it again", len(took) == 2, took)
    print(f"      seconds from the restart until each was on it again: {took}", flush=True)

    out = cli("dave", "init", "zeta", "--as", "dave", "--no-setup", "--relay", url2, timeout=180)
    check("dave's team, not served there, is refused with the command that adds it",
          "does not serve this team" in out and f"relay serve --team {ep['dave']}" in out, out)

    out = cli("alex", "relay", "host", "--off")
    check("relay host --off stops the relay on alex's computer", "The relay on this computer stopped." in out, out)
    try:
        urllib.request.urlopen(f"{url1}/healthz", timeout=3)
        stopped = False
    except Exception:
        stopped = True
    check("…and nothing answers there any more", stopped)

    server.send_signal(signal.SIGTERM)
    log2, _ = server.communicate(timeout=20)
    server = None
    lines = (log1 + log2).strip().splitlines()
    # each line is stamped with its UTC time (ee89af7)
    plain = re.compile(r"^\[\d{4}-\d\d-\d\d \d\d:\d\d:\d\dZ\] relay: (Huddle relay on .*|no address discovery .*|"
                       r"health check: .*|stopping|"
                       r"team [0-9a-f]{10} lets \d+ computers? in|let in [0-9a-f]{10}|"
                       r"refused [0-9a-f]{10}: .*|dropped [0-9a-f]{10}: .*)$")
    odd = [l for l in lines if not plain.match(l)]
    check("the server's log has only its start, team sizes and short ids", lines and not odd, odd or lines)
    left = [os.path.join(r, f) for r, _, fs in os.walk(SRV_HOME) for f in fs]
    check("the server wrote no file (no state folder, no team files)", not left, left)
finally:
    if server:
        server.kill()
    for who in PEOPLE:
        try:
            cli(who, "stop", timeout=30)
        except Exception:
            pass

print(f"\n{sum(results)}/{len(results)} passed", flush=True)
sys.exit(0 if all(results) else 1)
