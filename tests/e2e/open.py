"""Opening Huddle without a terminal, on Linux: the app entry, the program's fixed place, the message shown when the
page cannot open, keeping Huddle running from the page, and taking it all away.

    cargo build && python3 tests/e2e/open.py

Runs in a temporary HOME with HUDDLE_HOME set, so the entry and the service have names of their own and nothing of
this computer's own setup is read or changed. A stand-in `xdg-open` records the file it is given (or fails, when told
to), and the debug build's stand-in for the message window (`HUDDLE_ALERT_BIN`) records what the message says. Checks:
- `setup --app --dry-run` says what it would write and writes nothing; `setup --app` writes a .desktop file whose Exec
  runs `huddle page --app` for this HUDDLE_HOME; again, it is unchanged; XDG_DATA_HOME moves it;
- running that Exec line starts Huddle and hands the page's launch file to the opener;
- the program run from ~/Downloads is copied to ~/.local/bin and the entry points at the copy;
- when no browser takes the page, and when Huddle cannot start, a message says so, with the file, the log and a report;
- from the page, keeping Huddle running is refused with the reason when there is no user systemd here;
- from the page, taking Huddle off removes the entry and the copy setup made, and Huddle stops;
- `setup --remove` takes the entry away, and leaves a program in ~/.local/bin that setup did not put there, or that an
  installer updated since setup did.
Not covered: a real desktop (no display here), macOS and Windows, and a working systemd user session.
"""
import hashlib, http.client, json, os, re, shlex, shutil, subprocess, sys, tempfile, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-open-")
HOME = os.path.join(D, "home")
HH = os.path.join(D, "state")
FAKE_BIN = os.path.join(D, "bin")
OPENED = os.path.join(D, "opened.txt")
ALERTS = os.path.join(D, "alerts.txt")
results = []
T0 = time.time()
print(f"Working folder (kept if a check fails): {D}", flush=True)


def check(name, ok, detail=""):
    ok = bool(ok)
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}: [{time.time() - T0:5.1f}s] {name}" + ("" if ok else f"\n      {detail}"),
          flush=True)
    return ok


def env(**extra):
    # Nothing of an agent's session this may run in reaches the programs it starts, nor this computer's desktop.
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE", "TINCAN", "CURSOR", "GEMINI", "COPILOT", "XDG_", "DISPLAY",
                "WAYLAND_DISPLAY", "DBUS_")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish)}
    for k in ("HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY", "https_proxy", "http_proxy", "all_proxy"):
        e.pop(k, None)
    e.update(HOME=HOME, HUDDLE_HOME=HH, PATH=FAKE_BIN + os.pathsep + "/usr/bin:/bin", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HUDDLE_MACHINE="box", USER="ann", DO_NOT_TRACK="1",
             HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json", HUDDLE_ALERT_BIN=os.path.join(FAKE_BIN, "fake-alert"))
    e.update(extra)
    return {k: v for k, v in e.items() if v is not None}


def run(*args, exe=BIN, timeout=120, **extra):
    r = subprocess.run([exe, *args], env=env(**extra), capture_output=True, text=True, timeout=timeout,
                       stdin=subprocess.DEVNULL)
    return r.returncode, (r.stdout + r.stderr).strip()


def text_of(path):
    return open(path, errors="replace").read() if os.path.exists(path) else ""


def until(what, limit=30, step=0.2):
    end = time.time() + limit
    while time.time() < end:
        v = what()
        if v:
            return v
        time.sleep(step)
    return what()


def alerts():
    return [json.loads(l) for l in text_of(ALERTS).splitlines() if l.strip()]


def daemon_pid():
    try:
        p = int(text_of(os.path.join(HH, "daemon.lock")).strip() or 0)
    except ValueError:
        return 0
    try:
        st = open(f"/proc/{p}/stat").read().rsplit(")", 1)[1].split()[0]
        return p if st != "Z" else 0
    except OSError:
        return 0


def sha(path):
    return hashlib.sha256(open(path, "rb").read()).hexdigest() if os.path.exists(path) else None


def ours():
    """Every process started under this test's folder: the daemons, and anything they started."""
    found = []
    for p in os.listdir("/proc"):
        if not p.isdigit() or int(p) == os.getpid():
            continue
        try:
            environ = open(f"/proc/{p}/environ", "rb").read().split(b"\0")
        except OSError:
            continue
        if f"HUDDLE_HOME={HH}".encode() in environ or any(e.startswith(f"HUDDLE_HOME={D}".encode()) for e in environ):
            found.append(int(p))
    return found


def stop_all():
    run("stop", timeout=30)
    for p in ours():
        try:
            os.kill(p, 9)
        except OSError:
            pass


os.makedirs(FAKE_BIN)
os.makedirs(HOME)
with open(os.path.join(FAKE_BIN, "xdg-open"), "w") as f:
    f.write(f"#!/bin/sh\nprintf '%s\\n' \"$1\" >> '{OPENED}'\n"
            f"if [ -n \"$FAKE_OPEN_FAILS\" ]; then exit 3; fi\nexit 0\n")
with open(os.path.join(FAKE_BIN, "fake-alert"), "w") as f:
    f.write("#!/usr/bin/env python3\nimport json, os\n"
            f"open({ALERTS!r}, 'a').write(json.dumps({{'title': os.environ.get('HUDDLE_ALERT_TITLE'), "
            "'text': os.environ.get('HUDDLE_ALERT_TEXT')}) + '\\n')\n")
for n in ("xdg-open", "fake-alert"):
    os.chmod(os.path.join(FAKE_BIN, n), 0o755)

APPS = os.path.join(HOME, ".local", "share", "applications")
try:
    # The entry, dry and for real.
    code, out = run("setup", "--app", "--dry-run")
    check("setup --app --dry-run says what it would write and writes nothing",
          code == 0 and "would be written" in out and not os.path.exists(APPS), out)
    code, out = run("setup", "--app")
    entries = [f for f in os.listdir(APPS)] if os.path.isdir(APPS) else []
    entry = os.path.join(APPS, entries[0]) if entries else ""
    text = text_of(entry)
    check("setup --app writes one .desktop file, named for this HUDDLE_HOME",
          code == 0 and len(entries) == 1 and re.fullmatch(r"huddle\.[0-9a-f]{8}\.desktop", entries[0]) and "written" in out,
          f"{code} {out} {entries}")
    exec_line = next((l[5:] for l in text.splitlines() if l.startswith("Exec=")), "")
    check("its Exec runs `huddle page --app` for this HUDDLE_HOME, and it marks the file as Huddle's",
          shlex.split(exec_line) == ["env", f"HUDDLE_HOME={HH}", BIN, "page", "--app"]
          and "\nX-Huddle-Entry=true\n" in text and "\nTerminal=false\n" in text and "\nType=Application\n" in text,
          text)
    check("desktop-file-validate finds nothing wrong (when it is installed)",
          not shutil.which("desktop-file-validate")
          or subprocess.run(["desktop-file-validate", entry], capture_output=True).returncode == 0)
    code, out = run("setup", "--app")
    check("again: unchanged", code == 0 and "unchanged" in out, out)
    xdg = os.path.join(D, "xdg")
    code, out = run("setup", "--app", XDG_DATA_HOME=xdg)
    check("XDG_DATA_HOME moves it", code == 0 and os.path.exists(os.path.join(xdg, "applications", entries[0])), out)
    shutil.rmtree(xdg)

    # The entry as a desktop runs it: Huddle starts and the page's launch file goes to the opener.
    t = time.time()
    r = subprocess.run(shlex.split(exec_line), env=env(), capture_output=True, text=True, timeout=120,
                       stdin=subprocess.DEVNULL)
    took = time.time() - t
    opened = text_of(OPENED).split()
    launch = text_of(opened[-1]) if opened else ""
    check(f"running the entry starts Huddle and opens the page ({took:.1f} s)",
          r.returncode == 0 and daemon_pid() and opened and "/claim" in launch and not alerts(),
          f"{r.returncode} {r.stdout} {r.stderr} {opened}")

    # No browser took it: a message with the file.
    code, out = run("page", "--app", FAKE_OPEN_FAILS="1")
    a = alerts()
    check("when no browser takes the page, a message says so and names the file to open",
          code == 1 and len(a) == 1 and a[0]["title"] == "Couldn't open Huddle page"
          and text_of(OPENED).split()[-1] in a[0]["text"], f"{code} {out} {a}")

    # From the page: keeping Huddle running, where no user systemd is.
    f = text_of(OPENED).split()[-1]
    port = int(re.search(r"http://127\.0\.0\.1:(\d+)/claim", text_of(f)).group(1))
    code_ = re.search(r'name="code" value="([0-9a-f]+)"', text_of(f)).group(1)

    def request(method, path, headers=None, body=b""):
        c = http.client.HTTPConnection("127.0.0.1", port, timeout=120)
        try:
            c.request(method, path, body=body, headers={"Host": f"127.0.0.1:{port}", **(headers or {})})
            r = c.getresponse()
            return r.status, r.read()
        except OSError:
            return 0, b""
        finally:
            c.close()

    s, b = request("POST", "/claim", {"Origin": "null", "Content-Type": "application/x-www-form-urlencoded"},
                   f"code={code_}".encode())
    token = (re.search(rb'"token":"([0-9a-f]{32})"', b) or [None, b""])[1].decode()

    def post(path, obj):
        s, b = request("POST", path, {"X-Huddle-Token": token, "Sec-Fetch-Site": "same-origin",
                                      "Origin": f"http://127.0.0.1:{port}", "Content-Type": "application/json"},
                       json.dumps(obj).encode())
        try:
            return s, json.loads(b or b"null")
        except ValueError:
            return s, b

    s, j = post("/api/agents", {"service": True})
    user_systemd = subprocess.run(["systemctl", "--user", "show-environment"], capture_output=True,
                                  env=env()).returncode == 0 if shutil.which("systemctl") else False
    if user_systemd:
        check("(a user systemd is here: keeping Huddle running opens a window; not checked further)",
              s == 200 and "confirm" in j, f"{s} {j}")
    else:
        check("keeping Huddle running from the page is refused with the reason, before any window",
              s == 200 and "confirm" not in j and "can't run as a background service here" in j.get("error", ""),
              f"{s} {j}")
    s, j = post("/api/agents", {"service": True, "extra": 1})
    check("an unknown field is refused", s == 400, f"{s} {j}")

    # The program in a download folder: copied to its fixed place, and the entry points at the copy.
    downloads = os.path.join(HOME, "Downloads", "huddle-x86_64")
    os.makedirs(downloads)
    dl = os.path.join(downloads, "huddle")
    shutil.copy(BIN, dl)
    fixed = os.path.join(HOME, ".local", "bin", "huddle")
    code, out = run("setup", "--app", exe=dl)
    exec_line = next((l[5:] for l in text_of(entry).splitlines() if l.startswith("Exec=")), "")
    check("run from ~/Downloads, setup --app copies the program to ~/.local/bin and the entry runs that copy",
          code == 0 and "copied" in out and sha(fixed) == sha(BIN) and os.access(fixed, os.X_OK)
          and shlex.split(exec_line)[2:3] == [fixed] and text_of(os.path.join(HH, "program-copy")).splitlines()[:1] == [fixed],
          f"{code} {out} {exec_line}")
    code, out = run("setup", "--app", exe=dl)
    check("again from ~/Downloads: nothing copied, unchanged", code == 0 and "copied" not in out and "unchanged" in out,
          out)

    # Taking Huddle off from the page: the entry and setup's copy go, and Huddle stops.
    before = daemon_pid()
    s, j = post("/api/agents/take-off", {})
    gone = until(lambda: not os.path.exists(entry) and not os.path.exists(fixed) and not daemon_pid(), 20)
    check("taking Huddle off from the page removes the entry and setup's copy, and Huddle stops",
          s == 200 and j.get("stopping") is True and "tab will close" in j.get("next", "") and before and gone,
          f"{s} {j} entry={os.path.exists(entry)} copy={os.path.exists(fixed)} pid={daemon_pid()}")
    check("the record of the copy goes with it", not os.path.exists(os.path.join(HH, "program-copy")))

    # setup --remove: the entry goes; a program setup did not put in ~/.local/bin stays.
    code, out = run("setup", "--app")
    os.makedirs(os.path.dirname(fixed), exist_ok=True)
    shutil.copy(BIN, fixed)
    code, out = run("setup", "--remove", HUDDLE_NO_SERVICE="1")
    check("setup --remove takes the entry away and leaves a program it did not copy",
          code == 0 and not os.path.exists(entry) and os.path.exists(fixed) and "removed" in out, out)
    os.remove(fixed)
    code, out = run("setup", "--app", exe=dl)
    copied = "copied" in out and os.path.exists(fixed)
    # As install.sh does it: another version, beside the old one and then renamed over it.
    shutil.copy(BIN, fixed + ".new")
    with open(fixed + ".new", "ab") as f:
        f.write(b"a later version")
    os.replace(fixed + ".new", fixed)
    code, out = run("setup", "--remove", HUDDLE_NO_SERVICE="1")
    check("setup --remove leaves the copy setup made once an installer updated it",
          copied and code == 0 and os.path.exists(fixed) and "is left" in out
          and not os.path.exists(os.path.join(HH, "program-copy")), out)
    stop_all()

    # Huddle cannot start: a message with the log and a report.
    blocked = os.path.join(D, "a-file")
    open(blocked, "w").write("not a folder\n")
    t = time.time()
    code, out = run("page", "--app", HUDDLE_HOME=os.path.join(blocked, "state"), timeout=180)
    took = time.time() - t
    a = alerts()
    report = os.path.join(HOME, "huddle-doctor.txt")
    check(f"when Huddle cannot start, a message says so, with the log and the report ({took:.1f} s)",
          code == 1 and a and a[-1]["title"] == "Couldn't open Huddle" and "daemon.log" in a[-1]["text"]
          and "huddle-doctor.txt" in a[-1]["text"] and os.path.exists(report) and "huddle doctor" in a[-1]["text"],
          f"{code} {out} {a[-1:] if a else a}")
finally:
    stop_all()
    left = ours()
    check("no process of this test is left", not left, str(left))

print(f"\n{sum(results)}/{len(results)} passed in {time.time() - T0:.0f} s")
if all(results):
    shutil.rmtree(D, ignore_errors=True)
sys.exit(0 if all(results) else 1)
