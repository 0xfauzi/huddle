"""What history adds to a turn, and how big its store gets: one machine (a team of one), a Claude Code session's hooks
called by hand in a generated git repository, with history on (`keep_days` 30) and off (0).

    cargo build && python3 tests/e2e/history_bench.py [turns]

For each turn: the prompt hook (which waits for the snapshot before the turn, up to 2 s), one tool hook, and the stop
hook (whose snapshot after runs in the background), each timed as the agent would wait for it, from the start of the
`huddle hook` process to its end. Between the prompt and the stop, the turn edits 3 files. Reports for each, with
history on and off: n, minimum, median and maximum; the snapshot times history recorded per turn; and the size of
history's database and snapshot stores after each turn. Two repositories (choices): one the size of Huddle's own
tracked tree (127 files, about 4 MB), and a larger one (2,000 files, about 40 MB).
"""
import json, os, random, sqlite3, statistics, subprocess, sys, tempfile, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-history-bench-")
TURNS = int(sys.argv[1]) if len(sys.argv) > 1 else 20


def env(home):
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE", "TINCAN", "CURSOR", "GEMINI", "COPILOT", "GIT_")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish)}
    e.update(HUDDLE_HOME=home, HUDDLE_MACHINE="bench", HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HOME=os.path.join(D, "home"), DO_NOT_TRACK="1",
             HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json")
    return e


def cli(home, *args):
    r = subprocess.run([BIN, *args], env=env(home), capture_output=True, text=True, timeout=120)
    return (r.stdout + r.stderr).strip()


def hook(home, event, payload):
    t0 = time.perf_counter()
    subprocess.run([BIN, "hook", "claude-code", event], env=env(home), capture_output=True, timeout=60,
                   input=json.dumps(payload).encode())
    return (time.perf_counter() - t0) * 1000


def git(path, *args):
    e = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    e.update(GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@example.invalid", GIT_COMMITTER_NAME="t",
             GIT_COMMITTER_EMAIL="t@example.invalid")
    subprocess.run(["git", "-C", path, *args], check=True, capture_output=True, env=e)


def make_repo(name, files, size):
    path = os.path.join(D, "work", name)
    rng = random.Random(name)
    for i in range(files):
        d = os.path.join(path, "src", f"m{i % 20}")
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, f"f{i}.rs"), "w") as f:
            line = 0
            while f.tell() < size:
                f.write(f"// line {line} {rng.random()}\n")
                line += 1
    git(path, "init", "-q")
    git(path, "remote", "add", "origin", f"git@github.com:acme/{name}.git")
    git(path, "add", "-A")
    git(path, "commit", "-qm", "first")
    return path


def du(path):
    total = 0
    for dp, _, fs in os.walk(path):
        for f in fs:
            try:
                total += os.path.getsize(os.path.join(dp, f))
            except OSError:
                pass
    return total


def stats(xs):
    if not xs:
        return "n=0"
    return f"n={len(xs)} min={min(xs):.0f} median={statistics.median(xs):.0f} max={max(xs):.0f}"


def run(label, repo, keep):
    home = os.path.join(D, f"{label}-{keep}")
    cli(home, "init", "bench", "--as", "bench", "--no-setup", "--json")
    cfg = os.path.join(home, "config.toml")
    text = open(cfg).read()
    import re
    text = re.sub(r"(^\[history\][^\[]*?^)keep_days\s*=\s*\d+", rf"\g<1>keep_days = {keep}", text, count=1,
                  flags=re.M | re.S)
    open(cfg, "w").write(text)
    cli(home, "stop")
    cli(home, "who")
    sid = f"b-{label}-{keep}"
    times = {"prompt": [], "tool": [], "stop": [], "turn": []}
    sizes = []
    hook(home, "session-start", {"session_id": sid, "cwd": repo, "hook_event_name": "SessionStart"})
    rng = random.Random(1)
    for n in range(TURNS):
        p = hook(home, "user-prompt-submit", {"session_id": sid, "cwd": repo, "hook_event_name": "UserPromptSubmit",
                                              "prompt": f"turn {n}"})
        for i in rng.sample(range(100), 3):
            f = os.path.join(repo, "src", f"m{i % 20}", f"f{i}.rs")
            with open(f, "a") as fh:
                fh.write(f"// turn {n} {keep}\n")
        t = hook(home, "post-tool-use", {"session_id": sid, "cwd": repo, "hook_event_name": "PostToolUse",
                                         "tool_name": "Edit", "tool_use_id": f"toolu_{n}",
                                         "tool_input": {"file_path": f, "old_string": "a", "new_string": "b"}})
        s = hook(home, "stop", {"session_id": sid, "cwd": repo, "hook_event_name": "Stop", "stop_hook_active": False,
                                "last_assistant_message": f"done {n}"})
        times["prompt"].append(p)
        times["tool"].append(t)
        times["stop"].append(s)
        times["turn"].append(p + t + s)
        if keep:
            # Waits for the snapshot after (in the background) before the next turn, so sizes are per turn.
            db = os.path.join(home, "history", "history.db")
            end = time.time() + 30
            while time.time() < end:
                con = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=10)
                pending = con.execute("SELECT count(*) FROM turns WHERE lines = 'pending'").fetchone()[0]
                con.close()
                if not pending:
                    break
                time.sleep(0.05)
            sizes.append(du(os.path.join(home, "history")))
    snap = []
    lines = {}
    if keep:
        con = sqlite3.connect(f"file:{os.path.join(home, 'history', 'history.db')}?mode=ro", uri=True, timeout=10)
        for ms, state in con.execute("SELECT snap_ms, lines FROM turns"):
            lines[state] = lines.get(state, 0) + 1
            if ms is not None and state == "counted":
                snap.append(ms)
        con.close()
    cli(home, "stop")
    return times, snap, sizes, lines


os.makedirs(os.path.join(D, "home"))
try:
    out = {}
    for label, files, size in (("huddle-size", 127, 32 * 1024), ("larger", 2000, 20 * 1024)):
        repo = make_repo(label, files, size)
        print(f"\n{label}: {files} files, {du(repo) - du(os.path.join(repo, '.git'))} bytes in the work tree, "
              f"{TURNS} turns each")
        for keep in (0, 30):
            times, snap, sizes, lines = run(label, repo, keep)
            name = "on " if keep else "off"
            for k in ("prompt", "tool", "stop", "turn"):
                print(f"  history {name} {k:6} hook ms: {stats(times[k])}")
            if keep:
                print(f"  snapshots before + after, per turn, ms: {stats(snap)}  (turns by lines: {lines})")
                print(f"  history folder bytes after each turn: {stats(sizes)}; "
                      f"first {sizes[0] if sizes else 0}, last {sizes[-1] if sizes else 0}")
            out[(label, keep)] = times
        on, off = out[(label, 30)]["turn"], out[(label, 0)]["turn"]
        print(f"  added per turn (median on - median off): {statistics.median(on) - statistics.median(off):.0f} ms")
finally:
    subprocess.run(["rm", "-rf", D])
