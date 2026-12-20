"""Measures what the activity log costs and how fast it travels, on this machine. Nothing here is an estimate: every
number it prints was timed in this run.

    cargo build && python3 tests/e2e/activity_bench.py [path/to/huddle]

1. Hook overhead: one machine, no team. A daemon is started, a Claude Code session is registered with one hook, then
   `sh -c '<bin> hook claude-code post-tool-use'` runs N times with a PostToolUse Write payload on stdin, each run
   timed from start to exit. Measured twice: with `[activity] capture = true`, then with `capture = false` (the
   daemon restarted between the runs so it reads the config again).
2. Delivery delay: two machines (alex and bob) in one team, project core with both, repository acme/api, found on the
   local network with no relay. Bob runs `huddle watch --json`; alex's hook logs a Write of src/bench_<i>.rs; the
   delay is from just before alex's hook starts to the moment bob's watch prints that event. Both machines run here on
   one clock, so no clock offset applies. The delay includes the hook process's own time and the watch long-poll
   wake.
"""
import fcntl, json, os, platform, signal, socket, statistics, subprocess, sys, tempfile, threading, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(ROOT, "target", "debug", "huddle")
N_HOOK = 200
N_DELIVERY = 50
DELIVERY_WAIT = 30.0
# Short, so each home's socket path stays under the Unix limit.
D = tempfile.mkdtemp(prefix="hd-bench-")
started = []  # Popen objects started here
lock_pids = {}  # home -> pid its daemon.lock named while this script ran


def machine():
    cpu = "not read"
    try:
        for line in open("/proc/cpuinfo"):
            if line.startswith("model name"):
                cpu = line.split(":", 1)[1].strip()
                break
    except OSError:
        pass
    return f"{platform.system()} {platform.release()} {platform.machine()}, {os.cpu_count()} CPUs, {cpu}"


def env_for(home, machine_name, lan):
    e = {k: v for k, v in os.environ.items() if not k.startswith("CLAUDE") and not k.startswith("HUDDLE")}
    e.update(HUDDLE_HOME=home, HUDDLE_MACHINE=machine_name, HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", CLAUDE_CONFIG_DIR=os.path.join(home, "claude-config"), DO_NOT_TRACK="1",
             HOME=os.path.join(D, "home"), PATH=os.path.join(D, "bin") + os.pathsep + os.environ["PATH"])
    # No relay answers: machines find each other on the local network only.
    e["HUDDLE_RELAYS_URL"] = "http://127.0.0.1:9/none.json"
    if not lan:
        e["HUDDLE_NO_MDNS"] = "1"
    return e


def note_lock(home):
    try:
        lock_pids[home] = int(open(os.path.join(home, "daemon.lock")).read().strip())
    except (OSError, ValueError):
        pass


def lock_held(home):
    try:
        with open(os.path.join(home, "daemon.lock")) as f:
            fcntl.flock(f, fcntl.LOCK_SH | fcntl.LOCK_NB)
            fcntl.flock(f, fcntl.LOCK_UN)
            return False
    except BlockingIOError:
        return True
    except OSError:
        return False


def cli(env, *args, cwd=None):
    r = subprocess.run([BIN, *args], env=env, capture_output=True, text=True, timeout=120, cwd=cwd)
    note_lock(env["HUDDLE_HOME"])
    return (r.stdout + r.stderr).strip()


def repo(path):
    os.makedirs(os.path.join(path, "src"))
    for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/api.git"]):
        subprocess.run(["git", "-C", path, *args], check=True, capture_output=True)
    return path


def summary(name, samples_s, unit="ms"):
    ms = [x * 1000 for x in samples_s]
    if not ms:
        print(f"{name}: no samples")
        return None
    med = statistics.median(ms)
    print(f"{name}: min {min(ms):.2f} {unit}, median {med:.2f} {unit}, max {max(ms):.2f} {unit}, n = {len(ms)}")
    return med


def start_daemon(env):
    sock = os.path.join(env["HUDDLE_HOME"], "network.sock")
    p = subprocess.Popen([BIN, "daemon"], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    started.append(p)
    end = time.time() + 30
    while time.time() < end:
        if os.path.exists(sock):
            try:
                s = socket.socket(socket.AF_UNIX)
                s.connect(sock)
                s.close()
                return p
            except OSError:
                pass
        time.sleep(0.05)
    raise SystemExit("the daemon's socket never appeared")


def stop_daemon(p):
    p.send_signal(signal.SIGTERM)
    try:
        p.wait(timeout=20)
    except subprocess.TimeoutExpired:
        p.kill()
        p.wait()


def hook_overhead():
    home = os.path.join(D, "solo")
    os.makedirs(home)
    env = env_for(home, "bench", lan=False)
    work = repo(os.path.join(D, "work", "solo"))
    payload = json.dumps({"session_id": "bench", "cwd": work, "hook_event_name": "PostToolUse", "tool_name": "Write",
                          "tool_input": {"file_path": os.path.join(work, "src", "bench.rs"), "content": "x"}})
    cmd = f"'{BIN}' hook claude-code post-tool-use"
    medians = {}
    for capture in ("true", "false"):
        with open(os.path.join(home, "config.toml"), "w") as f:
            f.write(f"[activity]\ncapture = {capture}\n")
        p = start_daemon(env)
        before = len(events(env))
        start = json.dumps({"session_id": "bench", "cwd": work, "hook_event_name": "SessionStart"})
        subprocess.run([BIN, "hook", "claude-code", "session-start"], env=env, input=start.encode(),
                       capture_output=True, timeout=60)
        times = []
        for _ in range(N_HOOK):
            t0 = time.perf_counter()
            r = subprocess.run(["sh", "-c", cmd], env=env, input=payload.encode(), capture_output=True, timeout=60)
            times.append(time.perf_counter() - t0)
            if r.returncode != 0 or r.stdout:
                print(f"hook exited {r.returncode} and printed {len(r.stdout)} bytes")
        logged = len(events(env)) - before
        medians[capture] = summary(f"hook overhead, capture = {capture}", times)
        print(f"  events logged during this run: {logged} (counted with huddle watch --once)")
        stop_daemon(p)
    if medians["true"] is not None and medians["false"] is not None:
        print(f"difference of medians (calculated, capture on minus off): {medians['true'] - medians['false']:.2f} ms")


def events(env):
    out = subprocess.run([BIN, "watch", "--once", "--json", "--since", "1w"], env=env, capture_output=True,
                         text=True, timeout=60).stdout
    return [line for line in out.splitlines() if line.startswith('{"type":"event"')]


def delivery_delay():
    homes = {w: os.path.join(D, w) for w in ("alex", "bob")}
    envs = {"alex": env_for(homes["alex"], "laptop", lan=True), "bob": env_for(homes["bob"], "xps", lan=True)}
    out = cli(envs["alex"], "init", "acme", "--as", "alex", "--no-setup", "--json")
    link = json.loads(out)["link"]
    cli(envs["bob"], "join", link, "--as", "bob", "--no-setup")

    def online():
        try:
            return all(sum(1 for x in json.loads(cli(envs[w], "team", "--json")).get("members", []) if x.get("online"))
                       == 2 for w in envs)
        except ValueError:
            return False
    end = time.time() + 90
    while not online() and time.time() < end:
        time.sleep(1)
    if not online():
        print("delivery delay: the two machines never connected; not measured")
        return
    work = repo(os.path.join(D, "work", "alex"))
    cli(envs["alex"], "project", "create", "core", "--repo", "acme/api")
    cli(envs["alex"], "project", "add", "core", "bob")

    seen = {}
    cond = threading.Condition()
    watch = subprocess.Popen([BIN, "watch", "--json", "--since", "1m"], env=envs["bob"], stdout=subprocess.PIPE,
                             stderr=subprocess.DEVNULL, text=True, bufsize=1)
    started.append(watch)

    def read():
        for line in watch.stdout:
            t = time.perf_counter()
            try:
                target = json.loads(line).get("target")
            except ValueError:
                continue
            if target:
                with cond:
                    seen.setdefault(target, t)
                    cond.notify_all()
    threading.Thread(target=read, daemon=True).start()

    def write(name):
        payload = {"session_id": "bench", "cwd": work, "hook_event_name": "PostToolUse", "tool_name": "Write",
                   "tool_input": {"file_path": os.path.join(work, "src", name), "content": "x"}}
        subprocess.run([BIN, "hook", "claude-code", "post-tool-use"], env=envs["alex"],
                       input=json.dumps(payload).encode(), capture_output=True, timeout=60)

    def wait_for(target, limit):
        with cond:
            cond.wait_for(lambda: target in seen, timeout=limit)
            return seen.get(target)

    # Not counted: the first event waits for bob's machine to learn of the project and pull history.
    write("bench_warmup.rs")
    if wait_for("src/bench_warmup.rs", 90) is None:
        print("delivery delay: the warm-up event never reached bob's watch; not measured")
        return
    delays, timeouts = [], 0
    for i in range(N_DELIVERY):
        t0 = time.perf_counter()
        write(f"bench_{i}.rs")
        t = wait_for(f"src/bench_{i}.rs", DELIVERY_WAIT)
        if t is None:
            timeouts += 1
        else:
            delays.append(t - t0)
    summary("delivery delay (alex's hook start to bob's watch line)", delays)
    print(f"  timeouts (no line within {DELIVERY_WAIT:.0f} s): {timeouts}")
    print("  includes the hook process's own time and the watch long-poll wake; one clock, no offset")


os.makedirs(os.path.join(D, "bin"))
os.makedirs(os.path.join(D, "home"))
for name in ("open", "xdg-open", "osascript", "notify-send"):
    with open(os.path.join(D, "bin", name), "w") as f:
        f.write("#!/bin/sh\n")
    os.chmod(os.path.join(D, "bin", name), 0o755)

print(f"build: {BIN}")
print(f"machine: {machine()}")
print(f"date: {time.strftime('%Y-%m-%d')}")
print("earlier figure, not measured by this script: the capture map gave a release-build hook median of 14.51 ms "
      "before the activity log")
try:
    hook_overhead()
    delivery_delay()
finally:
    for p in started:
        if p.poll() is None:
            p.terminate()
            try:
                p.wait(timeout=20)
            except subprocess.TimeoutExpired:
                p.kill()
    for w in ("solo", "alex", "bob"):
        home = os.path.join(D, w)
        if os.path.isdir(home):
            subprocess.run([BIN, "stop"], env=env_for(home, w, lan=False), capture_output=True, timeout=30)
    for home, pid in lock_pids.items():
        if lock_held(home):
            print(f"daemon {pid} in {home} still running after `huddle stop`: stopping it")
            os.kill(pid, signal.SIGTERM)
