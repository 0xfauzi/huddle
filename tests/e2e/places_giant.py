"""A giant project for places: a repository of many thousand files and the sessions of several people in it, made the
way real sessions make them, by running Huddle's own Claude Code hooks (`huddle hook claude-code ...`) with each
person's HOME, never by writing the database. Used by tests/e2e/places.py and by hand in the lab:

    lab x 'exec(open("tests/e2e/places_giant.py").read()); tree_all(P); play(P)'

`tree(root)` writes the files and a git history of several authors (for the folder page's "in git"); `play(P)` runs the
sessions, staggered, some still open at the end. Everything is made up: folder and file names come from word lists.
"""
import json, os, random, subprocess, time

R = random.Random(7)
VIEWS = ["dashboards", "alerts", "issues", "inbox", "settings", "explore", "replays", "performance", "seer",
         "onboarding", "releases", "discover", "monitors", "insights", "profiling", "traces", "billing", "teams",
         "projects", "auth"]
PARTS = ["components", "hooks", "utils", "queries", "styles"]
NOUNS = ["Widget", "Panel", "Chart", "Header", "Filter", "Table", "Modal", "Form", "Token", "Query", "Search", "Field",
         "Banner", "Badge", "Picker", "Editor", "Toolbar", "Row", "Card", "Detail", "Summary", "Viewer", "Builder",
         "Selector", "List", "Grid", "Legend", "Tooltip", "Layout", "Sidebar"]
ADJ = ["", "Event", "Issue", "Alert", "Group", "Metric", "Span", "Trace", "Release", "Team", "Project", "Saved", "Quick",
       "Inline", "Bulk", "Access", "Usage", "Error", "Status", "Owner"]
SERVICES = ["identity", "billing", "ledger", "payments", "search", "notify", "ingest", "export", "quotas", "audit"]
SVC_PARTS = ["api", "handlers", "models", "token", "store", "rules", "jobs", "schemas"]
SVC_FILES = ["limits", "rules", "handler", "session", "client", "retry", "parser", "schema", "views", "tasks", "cache",
             "policy", "errors", "fields", "service", "events", "queue", "worker", "router", "settings"]
PKGS = ["server", "storage", "queue", "auth", "cache", "telemetry", "config", "router", "metrics", "rpc"]


def tree_paths():
    """About 9,000 paths: a frontend of many views, services in Python, packages in Go, docs, CI and manifests."""
    out = ["package.json", "pyproject.toml", "go.mod", "README.md", "CLAUDE.md", ".github/CODEOWNERS",
           ".github/workflows/ci.yml", ".github/workflows/release.yml"]
    for v in VIEWS:
        out.append(f"web/src/views/{v}/index.tsx")
        out.append(f"web/src/views/{v}/README.md")
        for p in PARTS:
            for i in range(R.randint(14, 30)):
                name = R.choice(ADJ) + R.choice(NOUNS) + (str(i) if R.random() < .15 else "")
                ext = ".tsx" if p in ("components",) else ".ts"
                out.append(f"web/src/views/{v}/{p}/{name[0].lower() + name[1:] if p != 'components' else name}{ext}")
                if p == "components" and R.random() < .5:
                    out.append(f"web/src/views/{v}/{p}/{name}.spec.tsx")
    for c in ["charts", "forms", "modals", "tables", "search", "layout", "menus", "avatars", "toasts", "editors"]:
        for i in range(R.randint(30, 60)):
            n = R.choice(ADJ) + R.choice(NOUNS)
            out += [f"web/src/components/{c}/{n}.tsx", f"web/src/components/{c}/{n}.spec.tsx"]
    for s in SERVICES:
        out.append(f"services/{s}/README.md")
        if R.random() < .5:
            out.append(f"services/{s}/CLAUDE.md")
        for p in SVC_PARTS:
            for i in range(R.randint(12, 28)):
                f = R.choice(SVC_FILES) + ("_" + R.choice(SVC_FILES) if R.random() < .5 else "")
                out += [f"services/{s}/{p}/{f}.py", f"services/{s}/tests/{p}/test_{f}.py"]
    for g in PKGS:
        for i in range(R.randint(40, 80)):
            f = R.choice(SVC_FILES) + ("_" + R.choice(SVC_FILES) if R.random() < .6 else "")
            out += [f"pkg/{g}/{f}.go", f"pkg/{g}/{f}_test.go"]
        out.append(f"pkg/{g}/BUILD.bazel")
        for sub in ["internal", "v2"]:
            for i in range(R.randint(10, 25)):
                f = R.choice(SVC_FILES)
                out.append(f"pkg/{g}/{sub}/{f}.go")
            out.append(f"pkg/{g}/{sub}/BUILD.bazel")
    for i in range(400):
        out.append(f"web/src/locales/{R.choice(['en', 'de', 'fr', 'ja', 'pt'])}/{R.choice(VIEWS)}{i}.json")
    for d in ["guide", "api", "runbooks", "design"]:
        for i in range(30):
            out.append(f"docs/{d}/{R.choice(SVC_FILES)}-{i}.md")
    return sorted(set(out))


PATHS = tree_paths()
RUN = str(int(time.time()) % 100000)


def tree(root, authors=("Ann Lee", "Bea Ortiz", "Cy Novak", "Dee Park")):
    """Writes the files under `root` (a git checkout) and commits them in a few changes by several authors."""
    for p in PATHS:
        f = os.path.join(root, p)
        os.makedirs(os.path.dirname(f), exist_ok=True)
        if not os.path.exists(f):
            with open(f, "w") as o:
                o.write(f"// {p}\n" if not p.endswith((".md", ".json", ".yml")) else f"{p}\n")
    with open(os.path.join(root, ".github", "CODEOWNERS"), "w") as o:
        o.write("# who looks after what\n* @acme/everyone\n/services/ledger/ @acme/ledger-team\n"
                "/web/src/views/dashboards/ @acme/dash-team\n/pkg/storage/ @acme/storage-team\n")
    g = lambda *a, **kw: subprocess.run(["git", "-C", root, *a], check=True, capture_output=True, **kw)
    g("add", "-A")
    g("-c", "user.email=ann@example.invalid", "-c", "user.name=Ann Lee", "commit", "-qm", "giant tree")
    # a little history per folder, so "in git" has regulars to name
    for i, (who, where) in enumerate([(authors[1], "services/ledger/rules"), (authors[1], "services/ledger/rules"),
                                      (authors[2], "web/src/views/dashboards/components"),
                                      (authors[2], "web/src/views/dashboards/components"), (authors[3], "pkg/storage"),
                                      (authors[3], "pkg/storage"), (authors[0], "services/ledger/api"),
                                      (authors[0], "services/ledger/api")]):
        f = os.path.join(root, where, f"history_{i}.txt")
        open(f, "w").write(str(i))
        mail = who.split()[0].lower() + "@example.invalid"
        g("add", "-A")
        g("-c", f"user.email={mail}", "-c", f"user.name={who}", "commit", "-qm", f"change {i}")


def tree_all(P, people=None):
    for w in people or list(P.people):
        root = os.path.join(P.home(w), "code", "web")
        tree(root)
        print(w, "tree", len(PATHS), "files in", root)


def hook(P, who, event, payload):
    r = subprocess.run([P.BIN if hasattr(P, "BIN") else BIN, "hook", "claude-code", event], env=P.env(who),
                       input=json.dumps(payload).encode(), capture_output=True, timeout=60)
    return r.returncode


def pick(prefix, n, rng=R):
    xs = [p for p in PATHS if p.startswith(prefix)]
    rng.shuffle(xs)
    return sorted(xs[:n])


def register(P, who, sid, name, cwd):
    """Names the session as Huddle's MCP server does when Claude Code starts (the `register` request on the daemon's
    socket), so that its rows carry a name and not only "Claude Code"."""
    import socket
    s = socket.socket(socket.AF_UNIX)
    s.connect(os.path.join(P.hh(who), "network.sock"))
    req = {"id": 1, "op": "register", "session": {"key": f"claude-code:{sid}", "agent": "claude-code", "cwd": cwd,
                                                   "agent_session_id": sid, "tier": "turn", "name": name}}
    s.sendall((json.dumps(req) + "\n").encode())
    s.settimeout(10)
    got = b""
    while not got.endswith(b"\n"):
        c = s.recv(65536)
        if not c:
            break
        got += c
    s.close()
    return got.decode(errors="replace")


def session(P, who, sid, turns, end=True, pause=0.0, name=None):
    """Runs one session: start, then per turn a prompt and an Edit or Write per file, a stop; an end if `end`."""
    cwd = os.path.join(P.home(who), "code", "web")
    if name:
        register(P, who, sid, name, cwd)
    hook(P, who, "session-start", {"session_id": sid, "cwd": cwd, "hook_event_name": "SessionStart", "source": "startup"})
    for prompt, files in turns:
        hook(P, who, "user-prompt-submit", {"session_id": sid, "cwd": cwd, "hook_event_name": "UserPromptSubmit",
                                            "prompt": prompt})
        for f in files:
            tool = "Edit" if R.random() < .7 else "Write"
            inp = {"file_path": os.path.join(cwd, f)}
            inp.update({"old_string": "a", "new_string": "b"} if tool == "Edit" else {"content": "x"})
            hook(P, who, "post-tool-use", {"session_id": sid, "cwd": cwd, "hook_event_name": "PostToolUse",
                                           "tool_name": tool, "tool_input": inp})
            if pause:
                time.sleep(pause)
        hook(P, who, "stop", {"session_id": sid, "cwd": cwd, "hook_event_name": "Stop", "stop_hook_active": False})
    if end:
        hook(P, who, "session-end", {"session_id": sid, "cwd": cwd, "hook_event_name": "SessionEnd", "reason": "exit"})


def plan(people):
    """Who works where: the sessions of the giant day, each [who, id, [(prompt, files)], ends]."""
    a, b, c, d = (people + ["alice", "bob", "carol", "dana"])[:4]
    rng = random.Random(11)
    p = lambda pre, n: pick(pre, n, rng)
    limits = "services/ledger/rules/limits.py" if "services/ledger/rules/limits.py" in PATHS else p("services/ledger/rules", 1)[0]
    s = []
    # small ended sessions first, all over the code, so the day is long
    for i, (w, pre) in enumerate([(b, "pkg/queue"), (c, "web/src/views/inbox"), (d, "services/search"),
                                   (b, "web/src/components/forms"), (c, "pkg/telemetry"), (d, "docs/runbooks"),
                                   (b, "services/notify"), (c, "web/src/views/releases"), (d, "pkg/rpc"),
                                   (b, "web/src/views/profiling"), (c, "services/export"), (d, "web/src/views/traces")]):
        s.append([w, f"small-{i}", [("Tidy up " + pre.split("/")[-1], p(pre, rng.randint(2, 9))),
                                     ("And its tests", p(pre, rng.randint(1, 4)))], True])
    # the big ones: a sweep of one name in many folders, and a session of over a thousand files in one part
    s.append([d, "rename-build", [("Rename the build rule in every package", [x for x in PATHS if x.endswith("BUILD.bazel")] + p("pkg/", 2600))], True])
    s.append([b, "spec-codemod", [("Move every component spec to the new test helpers", [x for x in PATHS if x.startswith("web/src/components/") and x.endswith(".spec.tsx")])], True])
    s.append([c, "dashboards-widgets", [("Move every dashboard widget to the new grid", p("web/src/views/dashboards", 150) + p("web/src/components/charts", 90)),
                                        ("Do the same in alerts and monitors", p("web/src/views/alerts", 120) + p("web/src/views/monitors", 110) + p("web/src/components/", 500)),
                                        ("Fix the specs", p("web/src/views/dashboards/components", 30))], True])
    s.append([a, "seer-content", [("What does this part of the code do?", []),
                                  ("Do the same change in every file under web/src/views/seer", p("web/src/views/seer", 140) + p("web/src/components/", 300)),
                                  ("Now the hooks", p("web/src/views/seer/hooks", 12))], True])
    # open now: alice and bob in the ledger, one same file; carol in inbox; dana in dashboards
    s.append([a, "ledger-limits", [("Cap daily limits per account", [limits] + p("services/ledger/rules", 6)),
                                   ("Add tests", p("services/ledger/tests/rules", 5))], False])
    s.append([b, "ledger-rules", [("Make rules read limits from config", [limits] + p("services/ledger/rules", 4))], False])
    s.append([c, "inbox-filters", [("Saved filters in the inbox", p("web/src/views/inbox/components", 7))], False])
    s.append([d, "dash-grid", [("Grid snapping for widgets", p("web/src/views/dashboards/components", 5))], False])
    return s


def play(P, people=None, gap=2.0):
    import threading
    people = people or list(P.people)
    by = {}
    for w, sid, turns, end in plan(people):
        by.setdefault(w, []).append((sid, turns, end))
    t0 = time.time()

    def run(w):
        for sid, turns, end in by[w]:
            session(P, w, f"giant-{w}-{sid}-{RUN}", turns, end, name=sid)
            time.sleep(gap)
    ts = [threading.Thread(target=run, args=(w,)) for w in by]
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    n = sum(len(f) for _, _, turns, _ in plan(people) for _, f in turns)
    print(f"played {sum(len(v) for v in by.values())} sessions, {n} file events, in {time.time() - t0:.0f} s")
