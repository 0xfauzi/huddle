"""Huddle's Claude Code add-on (integrations/claude-code): setup puts it in, doctor sees it, the band's socket answers.

    cargo build && python3 tests/e2e/mod.py

Needs a real Claude Code on PATH (or HUDDLE_E2E_CLAUDE naming one), 2.1.357 or newer: the add-on is installed with its
own `claude plugin` commands, from a folder, without the internet. One person, a HOME and CLAUDE_CONFIG_DIR of their
own: no one's real settings are read or written. Takes well under a minute.

Checks:
- `huddle setup` says in one line what it adds, and Claude Code lists the plugin as installed, at this Huddle's version;
- `huddle doctor` says it is sound; then broken (a module Claude Code would load without a word), then too old (a
  Claude Code that says 2.1.42), each in plain words;
- `huddle setup` writes it again; `--without-claude-addon` takes it out and keeps it out; `huddle setup` puts it back;
  `--remove` takes it out, with Huddle's folder and Claude Code's copy;
- the band's socket: a band frame for no session, with this Huddle's version; a command from this process (an agent
  started it) is refused in plain words and logged.
Two people using it in real Claude Code is not here: that is shown with the lab (docs/claude-code-addon.md).
"""
import http.client as hc
import json, os, shutil, socket, subprocess, sys, tempfile, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(os.environ.get("CARGO_TARGET_DIR") or os.path.join(ROOT, "target"), "debug", "huddle")
CLAUDE = os.environ.get("HUDDLE_E2E_CLAUDE") or shutil.which("claude")
if not CLAUDE:
    print("SKIP: no Claude Code here (set HUDDLE_E2E_CLAUDE)")
    sys.exit(0)
if not os.environ.get("HUDDLE_MOD_INSIDE"):  # one check is about programs an agent started: this one is, wherever it runs
    sys.exit(subprocess.run(["sh", "-c", 'env -u AI_AGENT HUDDLE_MOD_INSIDE=1 "$0" "$1"; exit $?', sys.executable,
                             os.path.abspath(__file__)], env=dict(os.environ, AI_AGENT="test")).returncode)
D = tempfile.mkdtemp(prefix="huddle-mod-")
HH, HOME, FAKE = (os.path.join(D, x) for x in ("huddle", "home", "bin"))
for p in (HOME, FAKE):
    os.makedirs(p)
results = []


def check(name, ok, detail=""):
    ok = bool(ok)
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}: {name}" + ("" if ok else f"\n      {detail}"), flush=True)


def claude_as(version=None):
    """`claude` on PATH: the real one, or one that says `version` and does the rest as the real one."""
    p = os.path.join(FAKE, "claude")
    if version:
        body = f'[ "$1" = --version ] && {{ echo "{version} (Claude Code)"; exit 0; }}\nexec "{CLAUDE}" "$@"\n'
    else:
        body = f'exec "{CLAUDE}" "$@"\n'
    with open(p, "w") as f:
        f.write("#!/bin/sh\n" + body)
    os.chmod(p, 0o755)


def env():
    agentish = ("CLAUDE", "CODEX", "GEMINI", "HUDDLE_", "TERM_PROGRAM")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish)}
    e.update(HUDDLE_HOME=HH, HUDDLE_MACHINE="laptop", HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1", HUDDLE_NO_TRAY="1",
             HOME=HOME, CLAUDE_CONFIG_DIR=os.path.join(HOME, ".claude"), DO_NOT_TRACK="1",
             DISABLE_AUTOUPDATER="1", HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json",
             PATH=FAKE + os.pathsep + os.path.dirname(os.path.realpath(CLAUDE)) + os.pathsep + "/usr/bin:/bin")
    return e


def cli(*args, timeout=120):
    r = subprocess.run([BIN, *args], env=env(), capture_output=True, text=True, timeout=timeout,
                       stdin=subprocess.DEVNULL)
    return (r.stdout + r.stderr).strip()


def installed():
    try:
        with open(os.path.join(HOME, ".claude", "plugins", "installed_plugins.json")) as f:
            return json.load(f)["plugins"].get("huddle@huddle")
    except (OSError, ValueError, KeyError):
        return None


def addon_line(out):
    return next((l for l in out.splitlines() if "beside the prompt" in l), "")


class Unix(hc.HTTPConnection):
    def __init__(self, path):
        super().__init__("huddle", timeout=10)
        self.path = path

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.connect(self.path)


def band(method, path, body=None):
    sock = next((os.path.join(HH, f) for f in os.listdir(HH) if f.endswith("-together.sock")), None)
    c = Unix(sock)
    c.request(method, path, body=json.dumps(body) if body is not None else None,
              headers={"content-type": "application/json"})
    r = c.getresponse()
    return r.status, json.loads(r.read().decode() or "null")


start = time.time()
try:
    claude_as()
    out = cli("init", "acme", "--as", "alex", "--no-setup", "--json")
    check("a team of one", "link" in out, out)
    out = cli("setup", "--no-service")
    line = addon_line(out)
    check("setup says in one line what the add-on adds, and how to leave it out",
          "added Huddle beside the prompt" in line and "--without-claude-addon" in line, out)
    got = installed()
    check("Claude Code lists it as installed, for this person", bool(got) and got[0].get("scope") == "user", got)
    version = (got or [{}])[0].get("version", "")
    check("at this Huddle's version", version.startswith(cli("--version").split()[-1]), (version, cli("--version")))

    out = cli("doctor")
    check("doctor: sound", "Huddle beside the prompt: installed and sound" in out, out)

    module = os.path.join(HH, "claude-addon", "plugins", "huddle", "hooks", "register.tsx")
    with open(module, "a") as f:
        f.write("\nexport const = ;\n")
    out = cli("doctor")
    check("doctor: a broken module is said, which Claude Code itself never says",
          "is broken, and Claude Code shows no band" in out, out)
    out = cli("setup", "--no-service")
    check("setup writes it again", "updated Huddle beside the prompt" in addon_line(out), out)
    check("and doctor is content", "installed and sound" in cli("doctor"))

    claude_as("2.1.42")
    out = cli("doctor")
    check("doctor: a Claude Code too old for it", "Claude Code 2.1.42 is too old" in out, out)
    claude_as()

    out = cli("setup", "--no-service", "--without-claude-addon")
    check("--without-claude-addon takes it out", "took Huddle away from beside the prompt" in out and not installed(),
          out)
    out = cli("setup", "--no-service", "--without-claude-addon")
    check("and keeps it out", not installed() and "added Huddle" not in out, out)
    check("doctor says it is left out", "left out" in cli("doctor"))
    out = cli("setup", "--no-service")
    check("huddle setup puts it back", "added Huddle beside the prompt" in out and installed(), out)

    st, v = band("GET", "/band")
    check("the band's socket: a band frame with this Huddle's add-on version",
          st == 200 and v.get("k") == "band" and v.get("version") == version, (st, v))
    st, v = band("POST", "/band/cmd", {"cmd": "knock", "args": "bob why?", "session": "none"})
    log = open(os.path.join(HH, "daemon.log")).read()
    check("a command from a program an agent started is refused, in words",
          v.get("ok") is False and "your own keys" in (v.get("words") or ""), (st, v))
    check("and logged", "the add-on's socket refused a knock from a program an agent started" in log)

    out = cli("setup", "--remove", "--no-service")
    check("--remove takes it out, with its folder and Claude Code's copy",
          not installed() and not os.path.exists(os.path.join(HH, "claude-addon"))
          and not os.path.exists(os.path.join(HOME, ".claude", "plugins", "cache", "huddle")), out)
finally:
    cli("stop")
    shutil.rmtree(D, ignore_errors=True)
print(f"{sum(results)}/{len(results)} passed in {time.time() - start:.0f} s")
sys.exit(0 if all(results) else 1)
