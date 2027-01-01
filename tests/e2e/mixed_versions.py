"""This build and an older one (the build at main, from before the relay question) in one team: a team made with the
older build, joined by this one, then upgraded one computer at a time.

    cargo build && HUDDLE_OLD_BIN=<an older huddle, e.g. main's target/debug/huddle> python3 tests/e2e/mixed_versions.py

Runs in a network namespace of its own that holds only the loopback (`unshare -n`, so it needs root): the older build
looks up addresses on n0's public servers and uses Reason's relays when a team has no relay of its own, and here it
can reach no public server at all, by construction. The computers find each other on that network (mDNS on the
loopback) and at the addresses in the team link. Chromium opens alex's page once alex has upgraded.

alex and olga start on the older build, nina on this one. Checks:
- alex (older) starts a team with no relay (before Phase 9: Reason's relays), olga (older) joins; nina (this build) joins with
  olga's link, an older build's link; each sees the others connected; nina is told that the older computers still
  use Reason's relays from their side;
- a project of alex's (older) with olga and nina in it reaches nina; messages go both ways between the builds;
- alex upgrades (the older daemon stops, this build starts on the same state folder): the team, its people, the
  project and its people are all still there; the team now says it has no relay, and nothing names Reason's or n0's;
  the older olga and this nina still reach alex, and messages go both ways; alex's page shows the team with both;
- olga upgrades: nobody is told of an older computer any more, and messages still go.
"""
import json, os, re, shutil, subprocess, sys, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
NEW = os.path.join(os.environ.get("CARGO_TARGET_DIR") or os.path.join(ROOT, "target"), "debug", "huddle")
OLD = os.environ.get("HUDDLE_OLD_BIN", "")
SHOTS = os.environ.get("HUDDLE_MIXED_SHOTS")

if os.environ.get("HUDDLE_MIXED_NETNS") != "1":
    if not OLD or not os.access(OLD, os.X_OK):
        print("HUDDLE_OLD_BIN must name an older huddle (a build of main, say): see the top of this file")
        sys.exit(2)
    if os.geteuid() != 0 or not shutil.which("unshare"):
        print("SKIP: needs root and unshare, for a network namespace that reaches no public server")
        sys.exit(0)
    script = ("ip link set lo up && ip link set lo multicast on && ip route add 224.0.0.0/4 dev lo && exec \"$@\"")
    r = subprocess.run(["unshare", "-n", "sh", "-c", script, "sh", sys.executable, os.path.abspath(__file__),
                        *sys.argv[1:]], env=dict(os.environ, HUDDLE_MIXED_NETNS="1"))
    sys.exit(r.returncode)

sys.path.insert(0, HERE)
from proofs import TRUST, relay_list, serve_relay_lists  # noqa: E402
import proofs  # noqa: E402

D = tempfile.mkdtemp(prefix="huddle-mixed-")
FAKE_BIN = os.path.join(D, "bin")
UNEXPECTED = os.path.join(D, "unexpected.log")
# The older build takes Reason's relay list (signed; debug builds trust the tests' key): here one relay on the
# loopback, where nothing answers. It is never asked for the real list.
proofs.RELAY["here"] = "https://127.0.0.1:9"
RELAYS_URL = serve_relay_lists({"here": ["here"]}) + "/here.json"
BIN = {"alex": OLD, "olga": OLD, "nina": NEW}
MACHINE = {"alex": "laptop", "olga": "oldbox", "nina": "desk"}
T0 = time.time()
results = []
print(f"Working folder (kept if a check fails): {D}", flush=True)


def check(name, ok, detail=""):
    ok = bool(ok)
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}: [{time.time() - T0:5.1f}s] {name}" + ("" if ok else f"\n      {str(detail)[:1500]}"),
          flush=True)
    return ok


def env(who):
    e = {k: v for k, v in os.environ.items()
         if not k.startswith(("CLAUDE", "CODEX", "HUDDLE", "AI_AGENT")) and "proxy" not in k.lower()}
    e.update(HOME=os.path.join(D, "home-" + who), PATH=FAKE_BIN + os.pathsep + "/usr/local/bin:/usr/bin:/bin",
             CLAUDE_CONFIG_DIR=os.path.join(D, "home-" + who, ".claude"), HUDDLE_HOME=os.path.join(D, who),
             HUDDLE_MACHINE=MACHINE[who], HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1", HUDDLE_NO_TRAY="1",
             HUDDLE_TRUST_KEYS=TRUST, HUDDLE_RELAYS_URL=RELAYS_URL, USER=who,
             HUDDLE_CONFIRM_BIN=os.path.join(FAKE_BIN, "fake-confirm"))
    if os.environ.get("HUDDLE_PAGE_FILES"):
        e["HUDDLE_PAGE_FILES"] = os.environ["HUDDLE_PAGE_FILES"]
    return e


def cli(who, *args, timeout=90, cwd=None):
    # From the person's home folder: never this checkout, whose remote a project would take as its repository.
    r = subprocess.run([BIN[who], *args], env=env(who), capture_output=True, text=True, timeout=timeout,
                       stdin=subprocess.DEVNULL, cwd=cwd or os.path.join(D, "home-" + who))
    return (r.stdout + r.stderr).strip()


def until(who, args, ok, secs=40):
    """Runs the command until its output passes `ok` (computers find each other in their own time); the last output."""
    end = time.time() + secs
    while True:
        out = cli(who, *args)
        if ok(out) or time.time() > end:
            return out
        time.sleep(0.5)


def link_of(out):
    m = re.search(r"hd1-[A-Za-z0-9_-]+", out)
    return m.group(0) if m else ""


def sees(who, other):
    return lambda o: re.search(rf"\b{other}\s+{MACHINE[other]}\s+direct", o) is not None


def message(a, b, text):
    """a's session `t` writes to b's session `t`; what b's session reads."""
    sent = until(a, ["send", f"{b}/t", "--from", f"{a}/t", text], lambda o: f"→ {b}/t" in o and "no session" not in o, 30)
    return sent + "\n" + cli(b, "listen", "--as", "t", "--wait", "10")


def upgrade(who):
    cli(who, "stop")
    BIN[who] = NEW
    out = cli(who, "team")
    # A session's name lives in the daemon: a real agent's Huddle server names it again when it reconnects.
    cli(who, "listen", "--as", "t", "--wait", "0")
    return out


os.makedirs(FAKE_BIN)
for who in BIN:
    os.makedirs(os.path.join(D, "home-" + who, ".claude"))
    os.makedirs(os.path.join(D, who))
    with open(os.path.join(D, who, "config.toml"), "w") as f:  # Teammates' mail reaches these agents (held by default).
        f.write('[inbound]\ndefault = "accept"\n')
for name in ("open", "xdg-open", "osascript", "notify-send"):
    with open(os.path.join(FAKE_BIN, name), "w") as f:
        f.write(f'#!/bin/sh\nprintf "{name} %s\\n" "$*" >> {UNEXPECTED}\n')
with open(os.path.join(FAKE_BIN, "fake-confirm"), "w") as f:
    f.write('#!/bin/sh\nprintf "confirm %s\\n" "$HUDDLE_CONFIRM_TITLE" >> ' + UNEXPECTED + '\n')
for n in os.listdir(FAKE_BIN):
    os.chmod(os.path.join(FAKE_BIN, n), 0o755)

browser = None
try:
    print(f"older: {OLD}\nthis build: {NEW}", flush=True)
    # ---- a team on the older build ----
    out = cli("alex", "init", "mixed", "--as", "alex", "--no-setup")
    check("the older build starts a team", "You are alex on laptop." in out, out)
    out = cli("alex", "team")
    # Only a build from before the relay question (up to Phase 8) uses Reason's relays and is named as older for it.
    before_relays = "Reason's" in out
    print(f"   the older build is from {'before' if before_relays else 'after'} the relay question", flush=True)
    out = cli("olga", "join", link_of(cli("alex", "link")), "--as", "olga", "--no-setup")
    check("another computer on the older build joins", "Joined team mixed as olga on oldbox." in out, out)
    for w in ("alex", "olga"):
        cli(w, "listen", "--as", "t", "--wait", "0")
    cli("nina", "endpoint")
    proj = os.path.join(D, "home-alex", "api")
    os.makedirs(proj)
    subprocess.run(["git", "init", "-q", proj], check=True)
    out = cli("alex", "project", "create", "api", cwd=proj)
    out += cli("alex", "project", "add", "api", "olga")
    check("alex makes a project with olga in it (older build)", "olga" in cli("alex", "project"), out)

    # ---- this build joins, with an older computer's link ----
    old_link = link_of(cli("olga", "link"))
    t = time.time()
    out = cli("nina", "join", old_link, "--as", "nina", "--no-setup")
    check(f"this build joins with an older computer's link ({time.time() - t:.1f} s)",
          "Joined team mixed as nina on desk." in out, out)
    cli("nina", "listen", "--as", "t", "--wait", "0")
    out = until("nina", ["team"], lambda o: sees("nina", "alex")(o) and sees("nina", "olga")(o))
    check("nina sees alex and olga connected", sees("nina", "alex")(out) and sees("nina", "olga")(out), out)
    check("…the team with no relay on this build, and the older computers named as still on Reason's",
          "relay: none configured" in out
          and (not before_relays or re.search(r"(alex/laptop|olga/oldbox).*older Huddle", out)), out)
    out = until("olga", ["team"], sees("olga", "nina"))
    check("the older olga sees nina connected", sees("olga", "nina")(out), out)
    out = until("alex", ["team"], sees("alex", "nina"))
    check("the older alex sees nina connected", sees("alex", "nina")(out), out)
    out = cli("alex", "project", "add", "api", "nina")
    out = until("nina", ["project"], lambda o: "api" in o and "nina" in o)
    check("alex (older) adds nina to the project, and nina's computer has it", "api" in out and "olga" in out, out)
    check("a message from the older build reaches this one", "from olga" in message("olga", "nina", "from olga")
          or "from olga" in cli("nina", "listen", "--as", "t", "--wait", "5"))
    check("…and one from this build the older one", "from nina" in message("nina", "alex", "from nina"))

    # This build closes a link that falls silent, but only to a Huddle that sends beats: an older one sends none.
    logs = lambda: {w: open(os.path.join(D, w, "daemon.log")).read() for w in BIN}  # noqa: E731
    was = {w: len(x) for w, x in logs().items()}
    time.sleep(20)
    gone = {w: [l for l in x[was[w]:].splitlines() if "disconnected" in l or "silent" in l] for w, x in logs().items()}
    check("20 s with nothing to say: no link between the builds closes", not any(gone.values()), gone)

    # ---- alex upgrades ----
    out = upgrade("alex")
    check("alex upgrades: this build starts on the older one's state, in the same team",
          "team mixed" in out and "alex  laptop  this machine" in out, out)
    check("…which now says it has no relay, and names nothing of Reason's or n0's",
          "relay: none configured" in out and "Reason" not in out.split("\n")[0], out)
    out = until("alex", ["team"], lambda o: sees("alex", "olga")(o) and sees("alex", "nina")(o))
    check("the upgraded alex reaches the older olga and nina", sees("alex", "olga")(out) and sees("alex", "nina")(out),
          out)
    if before_relays:
        check("…and is told olga is on an older Huddle", re.search(r"olga/oldbox.*older Huddle", out), out)
    out = cli("alex", "project")
    check("the project and its people are still there", "api" in out and "olga" in out and "nina" in out, out)
    check("the older olga reaches the upgraded alex", sees("olga", "alex")(until("olga", ["team"], sees("olga", "alex"))))
    check("messages from the older build to the upgraded one", "to the new alex" in message("olga", "alex",
                                                                                            "to the new alex"))
    check("…and back", "back to olga" in message("alex", "olga", "back to olga"))

    # ---- alex's page, on the upgraded computer ----
    sys.path.insert(0, HERE)
    os.environ["HUDDLE_STORY_SHOTS"] = SHOTS or D
    from page_story import Browser  # noqa: E402
    browser = Browser(D)
    f = cli("alex", "page", "--print").split()[-1]
    o = browser("open", "alex", file=f, width=1440, height=900, scale=2)
    check("alex's page opens", o.get("ok"), o)
    r = browser("click", "alex", role="button", name="Team")
    check("the Team screen opens", r.get("ok"), r)
    browser("see", "alex", text="olga", ms=15000)  # (Team is drawn: its people; This computer is an icon now)
    text = browser("text", "alex").get("value") or ""
    check("alex's page shows the team with olga and nina", "olga" in text and "nina" in text, text[:1500])
    check("…and nothing of Reason's or n0's relays", not re.search(r"Reason|n0", text), text[:1500])
    shot = os.path.join(SHOTS or D, "loose-mixed-team.png")
    browser("shot", "alex", path=shot)
    print(f"alex's team, upgraded, beside an older olga: {shot}", flush=True)

    # ---- olga upgrades too ----
    upgrade("olga")
    out = until("nina", ["team"], lambda o: sees("nina", "olga")(o) and sees("nina", "alex")(o)
                and "older Huddle" not in o)
    check("olga upgrades: nobody is told of an older computer any more", "older Huddle" not in out
          and sees("nina", "olga")(out), out)
    out = message("olga", "nina", "all new")
    check("messages still go", "all new" in out.split("\n", 1)[-1], out)
finally:
    if browser:
        try:
            log = browser("log", "alex").get("value") or {}
            check("alex's page: no script error, no request to another host",
                  not [x for x in log.get("log", []) if "pageerror" in x] and not log.get("requests"), log)
        except Exception as e:
            check("the browser answered at the end", False, e)
        browser.close()
    for w in BIN:
        for b in {OLD, NEW}:
            subprocess.run([b, "stop"], env=env(w), capture_output=True, timeout=30)
log = open(UNEXPECTED).read() if os.path.exists(UNEXPECTED) else ""
check("nothing opened a browser, a window or the real notifications", log == "", log)
print(f"\n{sum(results)}/{len(results)} checks passed in {time.time() - T0:.0f} s")
if all(results) and os.environ.get("HUDDLE_E2E_KEEP") != "1":
    shutil.rmtree(D, ignore_errors=True)
raise SystemExit(0 if all(results) else 1)
