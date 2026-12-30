"""How long a search takes on a large kept history, and whether it needs an index (issue 20).

    cargo build && python3 tests/e2e/find_bench.py [turns] [events] [messages]

One computer (a team of one is enough: search reads only this computer's files). Huddle starts once in a new home so
that its own schemas are made, stops, and the script fills them with a history as large as Huddle keeps for a person
who works with agents all day: by default 9,000 turns over 30 days (300 a day; prompts of 40 to 600 characters,
replies of a few hundred characters to 64 KB, the cap, with a long tail), with their changed files; 100,000 activity
events (Huddle keeps 50,000 of this computer's at most, and as many of teammates': a team of one keeps only its own, so
the store is cut to 50,000 at start; a teammate's event costs a search what one of this computer's does); and 5,000 kept messages. The words
come from a fixed list with a seed, so every run builds the same history. Rows are written with Python's sqlite3, in
the columns Huddle's own code writes (the shape matters for timing, not who wrote it).

Then, with Huddle running again, `huddle find` is timed from the start of its process to its end, as a person waits for
it, for a rare word, a common word, two words, a file path, a person and a narrowed search, each 15 times. The same
scan is also timed inside Python's sqlite3, so the cost of the scan is told apart from the process around it.
Prints n, minimum, median and maximum in ms, the sizes of the files, and how many rows each search found.
"""
import json, os, random, sqlite3, statistics, subprocess, sys, tempfile, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.environ.get("HUDDLE_BENCH_BIN") or os.path.join(os.environ.get("CARGO_TARGET_DIR") or os.path.join(ROOT, "target"),
                                                         "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-find-bench-")
TURNS = int(sys.argv[1]) if len(sys.argv) > 1 else 9000
EVENTS = int(sys.argv[2]) if len(sys.argv) > 2 else 50_000
MESSAGES = int(sys.argv[3]) if len(sys.argv) > 3 else 5000
DAY = 86_400_000
NOW = int(time.time() * 1000)
HOME = os.path.join(D, "hh")

WORDS = ("the a to of and in is it that for on with this as be are by or not can we at from an was will if so but "
         "test function error value file return type check list map query index cache token session request "
         "response handler server client config build release branch commit merge review deploy retry timeout "
         "parse format write read open close start stop update delete create insert select table column row "
         "user login password hash key secret store load save path folder module crate struct enum trait impl "
         "async await future stream lock mutex thread spawn channel send receive message queue worker job").split()
RARE = "zephyrine"  # in 3 turns only
FILES = [f"src/{d}/{n}.rs" for d in ("api", "db", "net", "web", "auth", "cli", "store", "jobs")
         for n in ("mod", "lib", "routes", "login", "session", "token", "users", "billing", "retry", "cache",
                   "queue", "worker", "config", "errors", "types", "tests", "parse", "format", "index", "hash")]
FILES += [f"docs/{n}.md" for n in ("README", "DESIGN", "API", "CHANGES")] + ["Cargo.toml", "Cargo.lock"]
PEOPLE = ["alex", "bob", "carol", "dana"]
REPOS = ["acme/api", "acme/web", "acme/infra"]


def env():
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE", "TINCAN", "CURSOR", "GEMINI", "COPILOT")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish)}
    e.update(HUDDLE_HOME=HOME, HUDDLE_MACHINE="bench", HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HOME=os.path.join(D, "home"), DO_NOT_TRACK="1", USER="alex",
             HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json")
    return e


def cli(*args, timeout=120):
    t0 = time.perf_counter()
    r = subprocess.run([BIN, *args], env=env(), capture_output=True, text=True, timeout=timeout,
                       stdin=subprocess.DEVNULL)
    return (time.perf_counter() - t0) * 1000, (r.stdout + r.stderr).strip()


CROCK = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"


def ulid(rng, at):
    t = "".join(CROCK[(at >> (5 * (9 - i))) & 31] for i in range(10))
    return t + "".join(rng.choice(CROCK) for _ in range(16))


def text(rng, n):
    out, size = [], 0
    while size < n:
        w = rng.choice(WORDS)
        out.append(w)
        size += len(w) + 1
        if rng.random() < 0.06:
            out.append("\n")
    return " ".join(out)[:n]


def reply_len(rng):
    # A long tail: most replies are short, a few are near the 64 KB cap.
    return min(65536, int(rng.lognormvariate(7.6, 1.1)))


def fill(me):
    rng = random.Random(20)
    h = sqlite3.connect(os.path.join(HOME, "history", "history.db"))
    s = sqlite3.connect(os.path.join(HOME, "network.db"))
    sessions = []
    for i in range(max(1, TURNS // 25)):
        at = NOW - rng.randint(0, 30 * DAY - 3_600_000)
        sid = ulid(rng, at)
        repo = rng.choice(REPOS)
        sessions.append((sid, at, repo, f"{repo.split('/')[1]}-claude-{i}"))
        h.execute("INSERT INTO sessions (session, role, host, label, agent, repo, work, first_at, last_at) "
                  "VALUES (?, 'own', 'alex', ?, 'claude-code', ?, NULL, ?, ?)", (sid, sessions[-1][3], repo, at, at))
    rare = set(rng.sample(range(TURNS), 3))
    chars = 0
    for i in range(TURNS):
        sid, at0, repo, label = rng.choice(sessions)
        at = NOW - rng.randint(0, 30 * DAY - 60_000)
        prompt = text(rng, rng.randint(40, 600))
        reply = text(rng, reply_len(rng))
        if i in rare:
            reply = reply[:200] + f" the {RARE} cache " + reply[200:]
        chars += len(prompt) + len(reply)
        cur = h.execute("INSERT OR IGNORE INTO turns (session, source, by, started_at, ended_at, how, prompt, reply, "
                        "lines) VALUES (?, 'own', 'alex', ?, ?, 'done', ?, ?, 'git')",
                        (sid, at, at + rng.randint(5_000, 600_000), prompt, reply))
        for f in rng.sample(FILES, rng.randint(0, 6)):
            h.execute("INSERT OR IGNORE INTO files (turn, path, added, removed) VALUES (?, ?, ?, ?)",
                      (cur.lastrowid, f, rng.randint(0, 80), rng.randint(0, 40)))
    h.commit()
    rows = []
    for i in range(EVENTS):
        mine = True  # a team of one keeps only its own: teammates' events cost the same per row
        sid, at0, repo, label = rng.choice(sessions) if mine else (ulid(rng, NOW), 0, rng.choice(REPOS),
                                                                    f"web-codex-{rng.randint(0, 300)}")
        at = NOW - rng.randint(0, 14 * DAY - 60_000)
        kind = rng.choices(["tool", "prompt", "stop", "start", "end"], [80, 8, 8, 2, 2])[0]
        cls = rng.choice(["read", "edit", "write", "shell", "search"]) if kind == "tool" else None
        target = (rng.choice(FILES) if cls in ("read", "edit", "write") else
                  rng.choice(["cargo test", "git push", "git status", "other"]) if cls == "shell" else None)
        tool = {"read": "Read", "edit": "Edit", "write": "Write", "shell": "Bash", "search": "Grep"}.get(cls)
        rows.append((me if mine else f"peer-{rng.randint(0, 2)}", sid, i + 1, at, "alex" if mine else rng.choice(PEOPLE[1:]),
                     label, "claude-code", repo, kind, tool, cls, target, at))
    s.executemany("INSERT OR IGNORE INTO activity (origin, session, seq, at, person, label, agent, repo, kind, tool, "
                  "class, target, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", rows)
    for i in range(MESSAGES):
        at = NOW - rng.randint(0, 30 * DAY - 60_000)
        out = rng.random() < 0.5
        who = rng.choice(PEOPLE[1:])
        s.execute("INSERT OR IGNORE INTO mail_kept (id, dir, sender, recipient, body, reply_to, sent_at, stage, "
                  "updated_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)",
                  (ulid(rng, at), "sent" if out else "received", "alex/api-claude" if out else f"{who}/web-codex",
                   f"{who}/web-codex" if out else "alex/api-claude", text(rng, rng.randint(20, 600)), at,
                   "replied" if out else "given", at))
    s.commit()
    return chars


def stats(xs):
    xs = sorted(xs)
    return f"n={len(xs)} min {xs[0]:.1f} ms, median {statistics.median(xs):.1f} ms, max {xs[-1]:.1f} ms"


def du(p):
    return sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(p) for f in fs)


SEARCHES = [
    ("a rare word (3 turns)", [RARE]),
    ("a common word", ["retry"]),
    ("two words", ["retry", "timeout"]),
    ("a file path", ["src/auth/login.rs"]),
    ("a common word, one person", ["retry", "--person", "bob"]),
    ("a common word, the last 2 days", ["retry", "--since", "2d"]),
]


def sql_scan(words):
    """The plain scan alone, in Python's sqlite3: every kept text read, each word looked for in lower case."""
    h = sqlite3.connect(os.path.join(HOME, "history", "history.db"))
    w = [x.lower() for x in words if not x.startswith("--")]
    t0 = time.perf_counter()
    cond = " AND ".join("(instr(lower(prompt), ?) OR instr(lower(reply), ?))" for _ in w)
    n = h.execute(f"SELECT count(*) FROM turns WHERE started_at >= ? AND {cond}",
                  [NOW - 30 * DAY] + [x for x in w for _ in (0, 1)]).fetchone()[0]
    return (time.perf_counter() - t0) * 1000, n


def main():
    print(f"build: {BIN}\nhome: {HOME}", flush=True)
    os.makedirs(os.path.join(D, "home"), exist_ok=True)
    cli("init", "bench", "--as", "alex", "--no-setup", "--json")  # a team of one; Huddle makes its files
    for _ in range(100):
        if os.path.exists(os.path.join(HOME, "history", "history.db")) and os.path.exists(os.path.join(HOME, "network.db")):
            break
        time.sleep(0.1)
    me = cli("endpoint")[1].strip()
    cli("stop")
    time.sleep(1)
    t0 = time.perf_counter()
    chars = fill(me)
    print(f"filled in {time.perf_counter() - t0:.1f} s: {TURNS} turns ({chars / 1e6:.1f} million characters of "
          f"prompts and replies), {EVENTS} events, {MESSAGES} messages", flush=True)
    print(f"history.db {du(os.path.join(HOME, 'history')) / 1e6:.1f} MB, network.db "
          f"{os.path.getsize(os.path.join(HOME, 'network.db')) / 1e6:.1f} MB", flush=True)
    for name, words in SEARCHES:
        if any(x.startswith("--") for x in words):
            continue
        xs, n = [], 0
        for _ in range(15):
            ms, n = sql_scan(words)
            xs.append(ms)
        print(f"scan of turns alone, {name}: {stats(xs)}; {n} turns", flush=True)
    cli("who")  # starts Huddle again
    ms, out = cli("find", RARE, "--json")
    if out.startswith("error") or "unrecognized" in out:
        print("huddle find is not in this build: only the scan was timed")
        cli("stop")
        return
    for name, words in SEARCHES:
        xs, found = [], None
        for _ in range(15):
            ms, out = cli("find", *words, "--json")
            xs.append(ms)
            try:
                d = json.loads(out)
                found = (d.get("total"), d.get("took_ms"), d.get("took"))
            except ValueError:
                found = out[:200]
        print(f"huddle find, {name}: {stats(xs)}; hits, ms inside Huddle: {found}", flush=True)
    cli("stop")


if __name__ == "__main__":
    main()
