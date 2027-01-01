"""What a day or a week came to, and what the page does of the program, against real daemons (lane "cover";
imports Part from page_story.py).

    cargo build && python3 tests/e2e/page_cover.py [part ...]

A week of real work is needed to look at a week, and hooks log an event at the time Huddle receives it. So each
person's Huddle runs with its clock moved (a small LD_PRELOAD library, built here with cc, moves CLOCK_REALTIME by the
seconds in a file that the script changes): alice's week first, then bob's and carol's side by side while alice's
clock is back at now, so their events reach her as they would have. Every session is made by the hook calls Claude
Code makes (`huddle hook claude-code ...`), in git checkouts: prompts, reads, edits, commands, and an edit of the same
file by two people within the hour (a collision). Yesterday alice's agent asks bob three times through the approval
gate: he allows, refuses with a note, and lets one time out. Nothing is written into Huddle's files by hand.

- week: alice's page asks `GET /api/sum` (through the page's own api.js, with its token) for the week and for each day:
  bob's and carol's sessions came from their own computers; who changed which file how often; the collision; the
  three requests and how each ended; up to when each computer was heard from. A week older than what Huddle keeps,
  a project alice is not in, and requests the route must refuse say so in plain words. carol's computer stops: alice's
  summary says up to when it was heard from.
- tour: every row of docs/page-coverage.md whose last column is a walk through the page is walked, with clicks, on
  alice's page (and dave's, a computer in no team, for the start page); each place's words keep the page's rules.
- words: errors provoked on purpose through the page's own calls (a teammate who is not there, words compared
  against computers that changed, joining a team while in one, a copy of the record with a gate entry changed, and
  more): no answer names a command or sends a person to a terminal.

`HUDDLE_COVER_SERVE=1 python3 tests/e2e/page_cover.py` builds the week and leaves the daemons running, printing
how to run each person's commands, until the file it names is deleted (for looking at the page by hand).
"""
import datetime, functools, json, os, pty, random, re, select, shutil, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S  # noqa: E402
from page_story import Part, Step, until, text_of  # noqa: E402

SHIFT_C = r"""
#define _GNU_SOURCE
#include <dlfcn.h>
#include <time.h>
#include <sys/time.h>
#include <stdio.h>
#include <stdlib.h>
static int (*real_cg)(clockid_t, struct timespec *);
static long long shift_s, last_ns = -1000000000LL;
static long long mono(void){struct timespec t; real_cg(CLOCK_MONOTONIC,&t); return (long long)t.tv_sec*1000000000LL+t.tv_nsec;}
static void refresh(void){long long n=mono(); if(n-last_ns<50000000LL) return; last_ns=n;
  const char*f=getenv("HUDDLE_TEST_CLOCK_FILE"); if(!f) return; FILE*fp=fopen(f,"r"); if(!fp) return;
  long long v=0; if(fscanf(fp,"%lld",&v)==1) shift_s=v; fclose(fp);}
int clock_gettime(clockid_t c, struct timespec *t){ if(!real_cg) real_cg=dlsym(RTLD_NEXT,"clock_gettime");
  int r=real_cg(c,t); if(r==0&&(c==CLOCK_REALTIME||c==CLOCK_REALTIME_COARSE)){refresh(); t->tv_sec+=shift_s;} return r;}
int gettimeofday(struct timeval *tv, void *tz){struct timespec t; int r=clock_gettime(CLOCK_REALTIME,&t);
  if(tv){tv->tv_sec=t.tv_sec; tv->tv_usec=t.tv_nsec/1000;} return r;}
time_t time(time_t *o){struct timespec t; clock_gettime(CLOCK_REALTIME,&t); if(o)*o=t.tv_sec; return t.tv_sec;}
"""


class Shifted(Part):
    """A part whose people's Huddles each read the time from a clock that the script can move."""

    def __init__(self, name, people):
        super().__init__(name, people)
        src = os.path.join(self.D, "shift.c")
        open(src, "w").write(SHIFT_C)
        self.so = os.path.join(self.D, "shift.so")
        subprocess.run(["cc", "-shared", "-fPIC", "-O2", "-o", self.so, src, "-ldl"], check=True)
        for who in people:
            self.set_clock(who, 0)

    def clock(self, who):
        return os.path.join(self.D, f"clock-{who}")

    def set_clock(self, who, at):
        """Moves `who`'s clock so that it reads `at` (seconds since the epoch) now; 0 puts it back."""
        shift = 0 if not at else int(at - time.time())
        tmp = self.clock(who) + ".t"
        open(tmp, "w").write(str(shift))
        os.replace(tmp, self.clock(who))
        time.sleep(0.07)

    def env(self, who):
        e = super().env(who)
        e.update(LD_PRELOAD=self.so, HUDDLE_TEST_CLOCK_FILE=self.clock(who), HUDDLE_TEST_GATE_WAIT_MS="25000")
        return e

    def hook(self, who, event, payload):
        r = subprocess.run([S.BIN, "hook", "claude-code", event], env=self.env(who), capture_output=True,
                           timeout=60, input=json.dumps(payload).encode())
        return r.returncode


def term(P, who, args, answer=None):
    """The command line on a terminal, for setting up the world: once it shows the code for Huddle's window, the
    window is answered with `answer(code)` (by default: confirmed with the code)."""
    pid, fd = pty.fork()
    if pid == 0:
        os.execve(S.BIN, [S.BIN, *args], P.env(who))
    out, answered, end = b"", False, time.time() + 120
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.2)
        if r:
            try:
                chunk = os.read(fd, 65536)
            except OSError:
                break
            if not chunk:
                break
            out += chunk
        m = re.search(rb"(?:type this code into it(?: to allow)?|[Ee]nter this code(?: to (?:confirm|approve))?): (\w+)", out)
        if m and not answered:
            answered = True
            part = os.path.join(P.hh(who), "confirm-answer.part")
            with open(part, "w") as f:
                f.write((answer or (lambda c: "confirm\n" + c))(m.group(1).decode()))
            os.replace(part, os.path.join(P.hh(who), "confirm-answer"))
    try:
        os.waitpid(pid, 0)
    except ChildProcessError:
        pass
    return re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", out.decode(errors="replace"))


def approvals(P, cwd, sid, at):
    """Yesterday, from `at`: alice lets bob approve in api, makes commands wait for him, and her agent asks three
    times: bob allows the first, refuses the second with a note, and lets the third time out. alice's and bob's
    clocks read the same time throughout, as two computers' clocks do."""
    for w in ("alice", "bob"):
        P.set_clock(w, at)
    for a, b in (("alice", "bob"), ("bob", "alice")):
        out = term(P, a, ["verify", b])
        if "keys verified" not in P.cli(a, "team").split(f"  {b} ", 1)[-1][:300]:
            raise Step(f"{a} could not compare words with {b}: {out[-400:]}")
    out = term(P, "alice", ["grant", "bob", "approve", "--project", "api", "--for", "8h"])
    if not re.search(r"grant [0-9A-Z]{26}", out):
        raise Step("alice could not let bob approve: " + out[-400:])
    out = term(P, "alice", ["gate", "set", "api", "class:shell", "--approver", "bob"])
    if "bob" not in out:
        raise Step("alice could not make commands wait for bob: " + out[-400:])
    answers = [lambda c: f"allow\n{c}\nlooks fine", lambda c: "refuse\n\nnot on main, open a branch", None]
    cmds = ["cargo test --all", "git push origin main", "rm -rf target"]
    for i, (cmd, ans) in enumerate(zip(cmds, answers)):
        for w in ("alice", "bob"):
            P.set_clock(w, at + 600 + i * 1500)
        p = {"session_id": sid, "cwd": cwd, "permission_mode": "default", "hook_event_name": "PreToolUse",
             "tool_name": "Bash", "tool_input": {"command": cmd}, "tool_use_id": f"toolu_{i:03d}"}
        g = subprocess.Popen([S.BIN, "gate-hook", "claude-code", "--budget", "30"], env=P.env("alice"),
                             stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        g.stdin.write(json.dumps(p).encode())
        g.stdin.close()
        def inbound():
            try:
                return [x["id"] for x in json.loads(P.cli("bob", "approvals", "--json")).get("inbound", [])]
            except ValueError:
                return None
        ids = until(inbound, 20)
        if ans and ids:
            term(P, "bob", ["approvals", "answer", ids[0]], ans)
        g.wait(60)
    for w in ("alice", "bob"):
        P.set_clock(w, 0)


def checkout(P, who, name):
    path = os.path.join(P.home(who), "code", name)
    os.makedirs(os.path.join(path, "src"), exist_ok=True)
    for args in (["init", "-q"], ["remote", "add", "origin", f"git@github.com:acme/{name}.git"]):
        subprocess.run(["git", "-C", path, *args], capture_output=True)
    return path


def midnight(days_ago):
    """Local midnight `days_ago` days before today, in seconds."""
    d = datetime.date.today() - datetime.timedelta(days=days_ago)
    return time.mktime(datetime.datetime(d.year, d.month, d.day).timetuple())


FILES = ["src/auth/session.rs", "src/auth/token.rs", "src/routes/login.rs", "src/db/users.rs", "src/lib.rs",
         "tests/login.rs", "src/routes/billing.rs", "README.md", "src/db/migrate.rs", "Cargo.toml"]
COMMANDS = ["cargo test", "cargo build", "git status", "git diff", "cargo clippy", "git commit -m wip", "ls src"]
PROMPTS = ["make login keep the session for 30 days", "why does the token test fail", "add a users table index",
           "split billing routes out of lib.rs", "tidy the README", "fix the clippy warnings", "write a test for logout"]


def session(P, who, sid, cwd, at, minutes, prompts, files, rng, ended=True):
    """One Claude Code session by its hooks, from `at` (seconds) for `minutes`: each prompt followed by a burst of
    reads, edits of `files` and commands a minute or two apart, then quiet until the next prompt, as people work."""
    base = {"session_id": sid, "cwd": cwd}
    steps = []
    for i in range(prompts):
        t = at + minutes * 60 * (i / prompts) + rng.uniform(0, 0.15) * minutes * 60 / prompts
        steps.append((t, "user-prompt-submit", {"hook_event_name": "UserPromptSubmit", "prompt": rng.choice(PROMPTS)}))
        for _ in range(rng.randint(3, 9)):
            t += rng.uniform(20, 150)
            k = rng.random()
            f = rng.choice(files)
            if k < 0.45:
                ev = {"tool_name": "Edit", "tool_input": {"file_path": os.path.join(cwd, f), "old_string": "a",
                                                          "new_string": "b"}}
            elif k < 0.7:
                ev = {"tool_name": "Read", "tool_input": {"file_path": os.path.join(cwd, f)}}
            else:
                ev = {"tool_name": "Bash", "tool_input": {"command": rng.choice(COMMANDS)}}
            steps.append((t, "post-tool-use", {"hook_event_name": "PostToolUse", **ev}))
        steps.append((t + 30, "stop", {"hook_event_name": "Stop"}))
    end = max(at + minutes * 60, steps[-1][0] + 60)
    P.set_clock(who, at)
    P.hook(who, "session-start", {**base, "hook_event_name": "SessionStart", "source": "startup"})
    for t, ev, p in steps:
        P.set_clock(who, t)
        P.hook(who, ev, {**base, **p})
    if ended:
        P.set_clock(who, end)
        P.hook(who, "session-end", {**base, "hook_event_name": "SessionEnd", "reason": "exit"})


# Each person's week in api: (days ago, start hour, minutes, prompts, files they touch most). Days 2 and 3 are left
# quiet on purpose (a weekend in the week of the run, or not: it is just two days nobody worked).
WEEK = {
    "alice": [(6, 9.5, 150, 4, [0, 1, 2]), (5, 10, 90, 3, [1, 5]), (4, 14, 120, 3, [3, 8]), (1, 9.25, 200, 5, [0, 2, 5]),
              (0, 8.5, 60, 2, [0, 4])],
    "bob": [(6, 13, 80, 2, [6, 4]), (5, 9, 240, 5, [6, 4, 9]), (1, 9.75, 120, 3, [0, 6]), (1, 15, 60, 2, [7]),
            (0, 9, 45, 1, [6])],
    "carol": [(5, 16, 50, 2, [7]), (4, 9, 180, 4, [3, 8, 5]), (1, 11, 90, 3, [3, 1]), (0, 10, 30, 1, [5])],
}


def world(P, people=("alice", "bob", "carol"), before=False):
    """acme with alice, bob and carol; project api with all three; a week of their sessions in it. With `before`, alice
    also worked seven days ago: always in the last calendar week, which the six days of WEEK do not reach on a Sunday."""
    link = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json"))["link"]
    for w in people[1:]:
        out = P.cli(w, "join", link, "--as", w, "--no-setup")
        if w not in P.cli(w, "team"):
            raise Step(f"{w} could not join: {out}")
    for w in people[1:]:
        until(lambda: w in P.cli("alice", "team"), 30)
    P.cli("alice", "project", "create", "api", "--repo", "acme/api")
    for w in people[1:]:
        out = P.in_terminal("alice", "project", "add", "api", w)
        if not until(lambda: "api" in P.cli(w, "project"), 30):
            raise Step(f"{w} is not in api: {out[-400:]}")
    dirs = {w: checkout(P, w, "api") for w in people}
    rng = random.Random(7)
    plan = {w: [(d, h, m, n, [FILES[i] for i in fs]) for d, h, m, n, fs in WEEK[w]] for w in people}
    if before:
        plan["alice"].insert(0, (7, 10, 150, 5, [FILES[i] for i in (0, 1, 2, 5)]))

    def run(w):
        for i, (d, hr, mins, n, fs) in enumerate(plan[w]):
            at = midnight(d) + hr * 3600
            # today's sessions only up to now; the last one of today is still running
            if at + mins * 60 > time.time():
                at = time.time() - mins * 60 - 1800
            today = d == 0
            # and never before today's midnight: a run soon after midnight has only that much of today, so a session
            # of today is made shorter to fit it (its last tool calls come up to 25 minutes after its last prompt)
            if today and at < midnight(0):
                at = midnight(0) + 60
                mins = max(2, min(mins, int((time.time() - at) / 60) - 25))
            session(P, w, f"{w}-{i}", dirs[w], at, mins, n, fs, random.Random(f"{w}{i}"), ended=not today)
        P.set_clock(w, 0)

    run("alice")
    ts = [threading.Thread(target=run, args=(w,)) for w in people[1:]]
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    approvals(P, dirs["alice"], "alice-4" if before else "alice-3", midnight(1) + 10.5 * 3600)
    return dirs


def serve():
    P = Shifted("world", {"alice": "mbp", "bob": "xps", "carol": "nuc"})
    world(P)
    stop = os.path.join(P.D, "STOP")
    open(stop, "w").write("delete me to stop\n")
    print(json.dumps({"bin": S.BIN, "envs": {w: P.env(w) for w in P.people}, "stop": stop}), flush=True)
    with open(os.path.join(P.D, "envs.json"), "w") as f:
        json.dump({"bin": S.BIN, "envs": {w: P.env(w) for w in P.people}, "stop": stop}, f)
    print("SERVING", os.path.join(P.D, "envs.json"), flush=True)
    while os.path.exists(stop):
        time.sleep(1)
    P.finish()


ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# A sentence that sends a person to a command: a command of Huddle's in backticks, or one to type.
# a command is written as typed, in lower case: "bob's Huddle page" is the page, not `huddle page`
COMMAND = re.compile(r"`huddle\b|(?-i:\bhuddle )(init|join|leave|link|invite|team|who|verify|grant|grants|revoke|approvals|"
                     r"gate|remove|relay|folder|held|approve|reject|setup|watch|digest|host|join-session|turn|ignore|"
                     r"pass|take|page|live|resume|doctor|stop|project|history|send|listen|status)\b|--force|\bterminal\b",
                     re.I)


def api(P, who, call):
    """`call` made by `who`'s page through its own api.js (HUD.api), as the page makes it: its answer, or
    {"error": what the page would show}."""
    js = f"(async()=>{{try{{return {{ok:await {call}}}}}catch(e){{return {{error:e.message}}}}}})()"
    r = P.B("eval", who, js=js)
    if not r.get("ok"):
        raise Step(f"{who}: {call}: {r.get('error')}")
    return r.get("value") or {}


def days_js(back, span):
    """The page's own day: local midnight `back` days ago, and `span` days after it, in ms (as the page cuts days)."""
    return (f"(()=>{{const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-{back});const f=d.getTime();"
            f"d.setDate(d.getDate()+{span});return [f,d.getTime()]}})()")


def check_week(P):
    """The summary of the week and of each day, from alice's page."""
    f, t = P.B("eval", "alice", js=days_js(6, 7))["value"]
    v = api(P, "alice", f"HUD.api.sum('api',{f},{t})").get("ok") or {}
    people = {p["person"]: p for p in v.get("people", [])}
    P.check("alice's week of api names alice, bob and carol", sorted(people) == ["alice", "bob", "carol"], list(people))
    of = lambda v, who: [s for s in v.get("sessions", []) if s["person"] == who]
    for who, n in (("alice", 5), ("bob", 5), ("carol", 4)):
        ss = of(v, who)
        P.check(f"{who}'s {n} sessions of the week are in it, each with when it was busy",
                len(ss) == n and all(s["stretches"] and s["beats"] and s["busy_ms"] > 0 for s in ss),
                [(s["first"], len(s["stretches"])) for s in ss])
    theirs = of(v, "bob")
    P.check("bob's sessions came from bob's computer (xps), not alice's",
            theirs and all(s["machine"] == "xps" and not s["here"] for s in theirs), theirs[:1])
    P.check("alice's own sessions say what each was first asked; bob's, kept on bob's computer, do not",
            all(s["text"] in PROMPTS for s in of(v, "alice")) and all(s["text"] is None for s in theirs),
            [s["text"] for s in of(v, "alice")])
    files = v.get("files", [])
    top = files[0] if files else {}
    P.check("the files that changed most come first, with who changed them and when",
            files and top["total"] == sum(top["by"].values()) == len(top["at"])
            and all(files[i]["total"] >= files[i + 1]["total"] for i in range(len(files) - 1)), files[:2])
    both = [x for x in files if len(x["by"]) > 1]
    P.check("files two people changed say so", both, [(x["file"], x["by"]) for x in files])
    ov = v.get("overlaps", [])
    P.check("the collision: two people changed one file close together",
            ov and {ov[0]["a"]["person"], ov[0]["b"]["person"]} <= {"alice", "bob", "carol"}
            and ov[0]["a"]["person"] != ov[0]["b"]["person"], ov)
    P.check("each side of the collision says when it changed the file, the later one at the collision",
            ov and ov[0]["a"]["at"] and ov[0]["b"]["at"] and max(ov[0]["a"]["at"], ov[0]["b"]["at"]) == ov[0]["at"]
            and abs(ov[0]["a"]["at"] - ov[0]["b"]["at"]) <= v["overlap_minutes"] * 60000, ov[:1])
    ch = [c for s in v.get("sessions", []) for c in s["changes"]]
    P.check("each session lists the files it changed and when, and they add up to the files changed most",
            ch and all(sum(1 for c in ch if c[2] == x["file"]) == x["total"] for x in files), len(ch))
    asked = v.get("asked", [])
    P.check("what alice's agent asked yesterday, and how each ended: allowed, refused with a note, no answer",
            [(a["answer"], a["by"]) for a in asked] == [("allowed", "bob"), ("refused", "bob"), ("timeout", None)]
            and asked[1]["note"] == "not on main, open a branch", asked)
    P.check("it says from when this computer keeps anything (14 days)",
            v.get("keep_days") == 14 and abs(v.get("kept_from", 0) - (v["now"] - 14 * 86400000)) < 120000,
            (v.get("keep_days"), v.get("kept_from")))
    comp = {c["machine"]: c for p in people.values() for c in p["computers"]}
    P.check("each computer of the project, and up to when it was heard from",
            set(comp) == {"mbp", "xps", "nuc"} and all(c["heard_until"] for c in comp.values()), comp)
    # one day: yesterday
    f, t = P.B("eval", "alice", js=days_js(1, 1))["value"]
    y = api(P, "alice", f"HUD.api.sum('api',{f},{t})").get("ok") or {}
    n = len(y.get("sessions", []))
    P.check("yesterday alone: its 4 sessions, and the three requests", n == 4 and len(y.get("asked", [])) == 3,
            [(s["person"], s["label"]) for s in y.get("sessions", [])])
    P.check("a day's sessions that went on the next day say when", all(
        s["next"] is None or s["next"] >= t for s in y.get("sessions", [])), [s["next"] for s in y.get("sessions", [])])
    # two quiet days: everyone still listed, with nothing
    f, t = P.B("eval", "alice", js=days_js(3, 2))["value"]
    q = api(P, "alice", f"HUD.api.sum('api',{f},{t})").get("ok") or {}
    P.check("two days nobody worked: everyone in the project, with no session",
            len(q.get("people", [])) == 3 and not q.get("sessions"), q.get("sessions"))
    # a week this computer cannot know
    f, t = P.B("eval", "alice", js=days_js(27, 7))["value"]
    o = api(P, "alice", f"HUD.api.sum('api',{f},{t})").get("ok") or {}
    P.check("a week older than what is kept: the answer says this computer keeps nothing from then",
            o.get("kept_from", 0) > o.get("to", 1), o.get("kept_from"))
    # one person across the projects alice shares with them, and every project
    f, t = P.B("eval", "alice", js=days_js(6, 7))["value"]
    b = api(P, "alice", f"HUD.api.sum({{person:'bob'}},{f},{t})").get("ok") or {}
    P.check("bob's week, from alice's page: the projects alice and bob share, with bob's sessions in them",
            b.get("scope", {}).get("kind") == "person" and list(b.get("projects", {})) == ["api"]
            and len([s for s in b["projects"]["api"]["sessions"] if s["person"] == "bob"]) == 5, b.get("scope"))
    al = api(P, "alice", f"HUD.api.sum({{all:1}},{f},{t})").get("ok") or {}
    P.check("every project alice is in, each on its own", al.get("scope", {}).get("kind") == "all"
            and "api" in al.get("projects", {}) and len(al["projects"]["api"]["sessions"]) == 14,
            list(al.get("projects", {})))
    # refusals, in plain words
    for call, want in ((f"HUD.api.sum('api',{t},{f})", "Summary range"),
                       (f"HUD.api.sum('api',{f},{f}+40*864e5)", "Summary range"),
                       (f"HUD.api.sum('nope',{f},{t})", "Project nope doesn't exist"),
                       (f"HUD.api.sum({{person:'zed'}},{f},{t})", "zed isn't in your team")):
        e = api(P, "alice", call).get("error") or ""
        P.check(f"refused in plain words: {want}", want in e and not COMMAND.search(e), e)
    # carol's computer stops: alice's summary says up to when it was heard from
    P.cli("carol", "stop", timeout=60)
    def heard():
        f, t = P.B("eval", "alice", js=days_js(6, 7))["value"]
        v = api(P, "alice", f"HUD.api.sum('api',{f},{t})").get("ok") or {}
        c = [c for p in v.get("people", []) for c in p["computers"] if c["machine"] == "nuc"]
        return c and not c[0]["online"] and c[0]["heard_until"] and c[0]["heard_until"] < v["now"] and (c[0], v)
    h = until(heard, 40)
    P.check("carol's computer stopped: alice's summary says it was last heard from before now", h, h)
    P.shot("alice", "week-day")


def part_week():
    P = Shifted("week", {"alice": "mbp", "bob": "xps", "carol": "nuc", "dave": "air"})
    try:
        world(P)
        P.open_huddle("alice")
        P.see("alice", "Before today", ms=30000)
        check_week(P)
        # dave is in the team but not in api
        link = re.search(r"hd1-\S+", P.cli("alice", "link"))
        P.cli("dave", "join", link.group(0), "--as", "dave", "--no-setup")
        P.open_huddle("dave")
        f, t = P.B("eval", "dave", js=days_js(6, 7))["value"]
        e = until(lambda: (api(P, "dave", f"HUD.api.sum('api',{f},{t})").get("error") or "") if "dave" in
                  P.cli("dave", "team") else None, 30) or ""
        P.check("someone in the team but not in api is not shown what it came to", "not a member of api" in e, e)
    except Step as e:
        P.check("the week goes on in the page", False, e)
    P.finish()
    return P


def part_record():
    """A record of approvals begun nine days ago: how far back it shows is a choice, and each shows what it holds."""
    P = Shifted("record", {"alice": "mbp", "bob": "xps"})
    try:
        link = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json"))["link"]
        P.cli("bob", "join", link, "--as", "bob", "--no-setup")
        until(lambda: "bob" in P.cli("alice", "team"), 30)
        P.cli("alice", "project", "create", "api", "--repo", "acme/api")
        P.in_terminal("alice", "project", "add", "api", "bob")
        if not until(lambda: "api" in P.cli("bob", "project"), 30):
            raise Step("bob is not in api")
        at, cwd = midnight(9) + 10 * 3600, checkout(P, "alice", "api")
        session(P, "alice", "alice-old", cwd, at, 20, 2, FILES[:2], random.Random(1))
        approvals(P, cwd, "alice-old", at + 1800)
        for w in P.people:
            P.set_clock(w, 0)
        P.open_huddle("alice")
        go(P, "alice", "record")
        P.see("alice", "3 requests since", ms=20000)
        none = "Nothing asked in this time."
        for span, empty in (("This week", True), ("Everything", False), ("Today and yesterday", True)):
            P.click("alice", span, role="radio")
            P.check(f"{span}: " + ("nothing was asked then" if empty else "the three requests of nine days ago"),
                    until(lambda: (none in P.text("alice")) == empty, 15), P.text("alice")[-1200:])
    except Step as e:
        P.check("the record goes on in the page", False, e)
    P.finish()
    return P


# ---------------------------------------------------------------- the tour of docs/page-coverage.md

def rows():
    """(key, walk) of each row of docs/page-coverage.md whose last column is a walk through the page."""
    out = []
    for line in open(os.path.join(ROOT, "docs", "page-coverage.md")):
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) >= 3 and cells[-1].startswith("`") and cells[-1].endswith("`") and "tests/e2e/" not in cells[-1]:
            out.append((cells[0].strip("`"), cells[-1].strip("`")))
    return out


def go(P, who, place):
    """`who`'s page at `place`, reached by clicking as a person does."""
    zoom = lambda name: P.click(who, name, within="Navigation", withinRole="navigation")
    if place in ("day", "newproj"):
        zoom("Project")
        # the day whole: the project's panel, open from a row before, is closed
        if P.B("count", who, text="Approval rules", exact=True).get("value"):
            P.click(who, "Close")
            P.see(who, "Approval rules", not_=True, ms=10000)
        if place == "newproj":
            P.click(who, "New project")
    elif place == "proj":
        zoom("Project")
        # the panel read afresh: closed first when it is open (its button opens and closes it)
        if P.B("count", who, text="Approval rules", exact=True).get("value"):
            P.click(who, "Close")
            P.see(who, "Approval rules", not_=True, ms=10000)
        P.click(who, "api settings: members, repositories, approval rules")
        P.see(who, "Approval rules", ms=20000)
    elif place in ("team", "invite", "person", "who"):
        zoom("Team")
        if place == "invite":
            P.click(who, "Invite someone")
        if place == "person":
            P.click(who, "bob")
        if place == "who":
            # (Team is drawn: This computer is an icon there, found by its name)
            if not S.until(lambda: P.B("count", who, role="button", name="This machine").get("value"), 20):
                raise S.Step(f"{who}: Team has no This computer")
            P.click(who, "Permissions")
    elif place in ("computer", "more", "record", "health"):
        zoom("Team")
        P.click(who, "This machine")
        P.see(who, "Agents on this machine", ms=20000)
        if place in ("more", "record"):
            P.click(who, "Network, storage & leaving")
        if place == "record":
            P.click(who, "Approval log")
        if place == "health":
            P.see(who, "Checked ", ms=60000)
    elif place == "start":
        # each row from the first screen again: the start page keeps the step a person is on
        P.open_huddle(who)
        P.see(who, "Pair with teammates in Claude Code.", ms=30000)
    else:
        raise Step(f"no place called {place}")


def week_of(P, who, other):
    """Last week, as a person opens it from a teammate on Team (bob's last week); Of what then names the project."""
    P.click(who, "Team", within="Navigation", withinRole="navigation")
    P.click(who, other)
    P.click(who, f"{other}\u2019s last week")
    until(lambda: "Reading " not in P.text(who) and "last week" in P.text(who), 40)


def press(P, who, name):
    """What a person presses by its words: a button, a link, a switch or one of a few (the kit's), else the words themselves."""
    for kw in ({"role": "button", "name": name}, {"role": "link", "name": name}, {"role": "switch", "name": name, "loose": True},
               {"role": "radio", "name": name}, {"text": name, "exact": True}):
        if P.B("count", who, **kw).get("value"):
            return P.do(who, "click", **kw)
    try:
        return P.click(who, name, loose=True)
    except Step:
        raise Step(f"{who}: nothing to press called {name}")


def context(t, m):
    return t[max(0, m.start() - 120):m.end() + 80].replace("\n", " / ")


def tour(P, before=None):
    seen = {}
    for key, walk in rows():
        steps, _, want = walk.partition(" = ")
        place, *clicks = [x.strip() for x in steps.split(" > ")]
        who = "dave" if place == "start" else "alice"
        try:
            if before and key in before:
                before[key]()
            go(P, who, place)
            for c in clicks:
                press(P, who, c)
            try:
                P.see(who, want, ms=15000)
            except Step:
                # a field's words are its label: there to fill in, not text on the page; an icon's are its name,
                # said on hover and focus (docs/look.md): the same words, exactly
                if not P.B("count", who, role="textbox", name=want).get("value") and not P.do(who, "eval", js=(
                        "(w=>[...document.querySelectorAll('button,a')].some(b=>b.offsetParent&&(b.getAttribute('aria-label')===w||b.dataset.tip===w)))(%s)" % json.dumps(want))):
                    raise
            ok, why = True, ""
        except Step as e:
            ok, why = False, e
        t = P.text(who)
        seen[walk] = t
        P.check(f"{key}: {walk}", ok, f"{why}\n{t[:1500]}")
    # rows done by another script's part: the part is there, and it clicks through the page
    for line in open(os.path.join(ROOT, "docs", "page-coverage.md")):
        # a script of its own: it is there, clicks, and is one of those the full run on GitHub runs (runs.txt), or of
        # those that need the real Claude Code and an account (runs-real.txt), which a person starts
        own = re.search(r"`tests/e2e/(\w+\.py)[^`]*`(?: \([^|]*\))? \|\s*$", line)
        if own:
            src = text_of(os.path.join(ROOT, "tests", "e2e", own.group(1))) or ""
            ran = {r.split()[0] for f in ("runs.txt", "runs-real.txt")
                   for r in (text_of(os.path.join(ROOT, "tests", "e2e", f)) or "").splitlines() if r.strip()}
            P.check(f"{line.split('|')[1].strip()}: {own.group(1)} clicks through the page and is run",
                    re.search(r"\b[PW]\.click\(|B\(\"click\"|\.click\(", src) and own.group(1) in ran, own.group(1))
            continue
        m = re.search(r"\| e2e:(\w+) (\w+) \|\s*$", line)
        if not m:
            continue
        src = text_of(os.path.join(ROOT, "tests", "e2e", m.group(1) + ".py")) or ""
        body = re.search(rf"^def part_{m.group(2)}\(\):\n(.*?)(?=^def |\Z)", src, re.S | re.M)
        P.check(f"{line.split('|')[1].strip()}: e2e:{m.group(1)} {m.group(2)} clicks through the page",
                body and re.search(r"\b[PW]\.click\(", body.group(1)), m.group(0))
    # the words of every place walked keep the page's rules; the two sentences of the agreed prototypes that name a
    # terminal because it is the only true way are kept out (as page_story.says_true does)
    agreed = ("Codex runs in its own terminal—open one in this folder and run codex.",
              "Open in a terminal. Type /exit there to go live.")
    clean = lambda t: functools.reduce(lambda a, x: a.replace(x, ""), agreed, t)
    bad = sorted({context(t, m) for t in map(clean, seen.values()) for m in [COMMAND.search(t)] if m})
    P.check("no place walked names a command or sends a person to a terminal", not bad, bad)


def rights(P, dirs):
    """What the rows of rights and projects walk past: alice gave bob two rights in api that run now and one she took
    back, and let carol change the project; bob lets alice approve his commands in api. Each through Huddle's window,
    as on a terminal. Returns what makes bob's agent ask alice, for the rows of what waits for her."""
    for args in (("watch-full", "--for", "2h"), ("approve", "--for", "2h"), ("drive", "--for", "1h")):
        out = P.in_terminal("alice", "grant", "--project", "api", "bob", *args)
        if "Gave bob" not in out:
            raise Step(f"alice could not give bob {args[0]}: {out[-400:]}")
    out = P.in_terminal("alice", "revoke", "--to", "bob", "--right", "drive")
    if "drive" not in P.cli("alice", "grants", "--all"):
        raise Step(f"no right taken back today: {out[-400:]}")
    out = P.in_terminal("alice", "project", "admin", "api", "carol")
    if not until(lambda: "carol" in P.cli("alice", "project", "--json").split('"admins"')[-1][:200], 20):
        raise Step(f"carol may not change api: {out[-400:]}")
    out = P.in_terminal("bob", "grant", "--project", "api", "alice", "approve", "--for", "2h")
    if "Gave alice" not in out:
        raise Step(f"bob could not let alice approve: {out[-400:]}")
    out = P.in_terminal("bob", "gate", "set", "api", "class:shell", "--approver", "alice")
    if "alice" not in out:
        raise Step(f"bob could not make his commands wait for alice: {out[-400:]}")
    asked = []

    def ask():
        """bob's Claude Code asks to push; it waits for alice (a short wait in this world: asked again for each row,
        once the one before has ended, so that one request waits)."""
        for g in asked:
            g.wait(90)
        # alice's day no longer shows the one before, so that what she presses is this one
        go(P, "alice", "day")
        P.see("alice", "bob requests your approval", not_=True, ms=30000)
        p = {"session_id": "bob-0", "cwd": dirs["bob"], "permission_mode": "default", "hook_event_name": "PreToolUse",
             "tool_name": "Bash", "tool_input": {"command": "git push origin main"}, "tool_use_id": f"toolu_ask{len(asked)}"}
        g = subprocess.Popen([S.BIN, "gate-hook", "claude-code", "--budget", "60"], env=P.env("bob"),
                             stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        g.stdin.write(json.dumps(p).encode())
        g.stdin.close()
        asked.append(g)
        if not until(lambda: "git push origin main" in P.cli("alice", "approvals"), 20):
            raise Step("bob's agent's call does not wait for alice")
        P.see("alice", "bob requests your approval", ms=20000)
    return ask, asked


def part_tour():
    P = Shifted("tour", {"alice": "mbp", "bob": "xps", "carol": "nuc", "dave": "air"})
    try:
        dirs = world(P, before=True)
        ask, asked = rights(P, dirs)
        P.open_huddle("alice")
        P.open_huddle("dave")
        P.see("dave", "Start a session", ms=30000)
        before = {k: ask for k in ("huddle approvals", "huddle approvals refuse", "huddle approvals refuse --note",
                                   "Approvals: waiting for you; your sessions' requests; refuse with a note")}
        # the row of turning the rules on again: they are off on alice's computer first, as from her terminal
        before["huddle gate on"] = lambda: P.in_terminal("alice", "gate", "off")
        tour(P, before=before)
        for g in asked:
            g.wait(90)
        words(P)
    except Step as e:
        P.check("the tour goes on in the page", False, e)
    P.finish()
    return P


# ---------------------------------------------------------------- errors provoked on purpose

def words(P):
    """Errors and answers the page gets, provoked on purpose: none names a command or a terminal."""
    said = {}
    said["a right for someone not in the team"] = api(P, "alice", "HUD.api.grant('zed','watch-full','api',60)")
    said["words compared against the wrong computers"] = api(P, "alice", "HUD.api.compare('carol','00'.repeat(32))")
    link = re.search(r"hd1-\S+", P.cli("alice", "link")).group(0)
    said["joining a team while in one"] = api(P, "alice", f"HUD.api.joinTeam('{link}','alice',false,false)")
    said["taking this computer out of the team"] = api(P, "alice", "HUD.api.removeFromTeam('alice','mbp')")
    said["a project made"] = api(P, "alice", "HUD.api.projectCreate('web',['acme/web'],[])")
    said["a person in no team"] = api(P, "dave", "HUD.api.grant('alice','watch-full','api',60)")
    said["the health checks"] = api(P, "alice", "HUD.api.doctor()")
    # a copy of the record whose gate entry was changed by hand
    cp = api(P, "alice", "HUD.api.approvalsExport(false)").get("ok")
    if cp:
        said["a copy of the record checked"] = api(P, "alice", f"HUD.api.approvalsCheck({json.dumps(cp)})")
    for what, v in said.items():
        t = json.dumps(v, ensure_ascii=False)
        t = t.replace("huddle-approvals", "")
        bad = [context(t, m) for m in COMMAND.finditer(t)]
        P.check(f"{what}: no command, no terminal in what the page is told", not bad, bad)


# ---------------------------------------------------------------- the main path, with the real Claude Code

def part_claude():
    """alice works with the real Claude Code in api; from her project day she opens what today came to, finds that
    session in the lane of her Claude Code, named so on every day, opens it, and goes on to the session itself. bob's
    page draws the same session as alice's Claude Code, with the files it changed: what alice asked stays on her computer."""
    import page_sessions as PS
    P = Part("claude", {"alice": "mbp", "bob": "xps"})
    cc = None
    try:
        S.team_cli(P)
        code = S.checkout(P, "alice")
        P.cli("alice", "setup", "--no-service")
        PS.project_cli(P, code)
        if not os.environ.get("REAL_CLAUDE_MODEL"):
            raise Step("set REAL_CLAUDE_MODEL to the model the real Claude Code should use")
        cc = PS.RealClaude(P, "alice", code, allow=("Bash(ls:*)", "Edit", "Write"))
        cc.start()
        ask = "Add a function named double to src/lib.rs that returns twice its i32 argument"
        out = cc.type(ask + ". Change nothing else, and run no command.", secs=150)
        lib = text_of(os.path.join(code, "src", "lib.rs")) or ""
        P.check("the real Claude Code changes lib.rs for alice", "double" in lib, out[-800:] + "\n" + lib)
        out = cc.type("Use the Bash tool to run: ls src. Then say in one short sentence what is there.", wait_for="lib.rs")
        P.check("... and runs a command for her", "lib.rs" in out, out[-600:])
        P.open_huddle("alice")
        P.click("alice", "Project", within="Navigation", withinRole="navigation")
        P.see("alice", "Before today", ms=30000)
        # Huddle on alice's computer began today: Before today says so, its links still open those days
        t = P.text("alice")
        P.check("Before today says Huddle here began today, so it knows nothing of last week or yesterday",
                "Huddle on this computer began on" in t and "so it knows nothing of last week or yesterday" in t, t[:1500])
        # (a week this computer knows nothing of is plain words there: a link would open a page that says only that)
        P.check("... and offers no link to a last week it knows nothing of",
                not P.B("count", "alice", role="button", name="last week", exact=True).get("value"), t[:1500])
        week_of(P, "alice", "bob")
        P.check("... and last week, opened from Team, says it cannot know, not that nobody worked",
                "does not know what last week came to" in P.text("alice") and "Nobody worked" not in P.text("alice"),
                P.text("alice")[:800])
        P.click("alice", "api", role="radio", within="Of what", withinRole="radiogroup")  # four answers stand open
        P.click("alice", "Today", role="radio")  # the four usual spans stand open
        until(lambda: "worked in api today" in P.text("alice"), 40)
        t = until(lambda: (lambda x: "Reading " not in x and x)(P.text("alice")), 40) or P.text("alice")
        want = "Add a function named double"
        P.check("alice's evening in api: what she asked her Claude Code stands under the lane's name (DECISIONS 32), "
                "with the file it changed", want in t and "lib.rs" in t and "Your Claude Code" in t, t[:1500])
        P.check("... busy for minutes, as Huddle logged it, not rounded up to the drawing's steps",
                re.search(r"worked in api today: [1-5] minutes?[,.]", t), t[:400])
        d = api(P, "alice", "HUD.api.sum('api',HUD.time.midnight(Date.now()),Date.now()+60000)").get("ok") or {}
        tu = [u for s in d.get("sessions", []) if s.get("here") for u in (s.get("turns") or [])]
        P.check("the route gives her kept session's turns: what was asked, what came of it, the files it changed",
                any(want in (u.get("prompt") or "") and u.get("reply") and any("lib.rs" in f[0] for f in u.get("files", []))
                    for u in tu), tu[:3])
        P.shot("alice", "today")
        # a week whose work was all today draws today, and says so; an ask leads to its session
        P.click("alice", "This week", exact=True)
        until(lambda: "worked in api this week, all of it today" in P.text("alice"), 40)
        t = P.text("alice")
        P.check("the week, all of it today, is drawn as today: the same words under the lane's name",
                want in t and "lib.rs" in t, t[:1500])
        P.shot("alice", "week")
        # all of it one press away: drawn as today, the lane of one session opens that session, as its name says
        lane = P.B("eval", "alice", js="[...document.querySelectorAll('button.cv-ln')].map(b=>b.getAttribute('aria-label'))")
        lane = (lane.get("value") or [""])[0] or ""
        P.check("the lane's name says what pressing it does", lane.startswith("Your Claude Code, " + want)
                and lane.endswith("Open the session"), lane)
        P.click("alice", "Your Claude Code, " + want, loose=True)
        P.see("alice", ask, ms=20000)
        P.check("Open the session goes to the session, with what alice asked in it", ask in P.text("alice"),
                P.text("alice")[:1200])
        # bob's page draws alice's session too, as her Claude Code with what it changed: her prompts stay on her computer
        P.open_huddle("bob")
        P.click("bob", "Project", within="Navigation", withinRole="navigation")
        P.see("bob", "Before today", ms=30000)
        week_of(P, "bob", "alice")
        P.click("bob", "api", role="radio", within="Of what", withinRole="radiogroup")  # four answers stand open
        P.click("bob", "Today", role="radio")  # the four usual spans stand open
        until(lambda: "worked in api today" in P.text("bob"), 40)
        t = until(lambda: (lambda x: "Reading " not in x and "lib.rs" in x and x)(P.text("bob")), 60) or P.text("bob")
        P.check("bob's today in api draws alice's session as her Claude Code, with the file it changed, without her prompt",
                "lib.rs" in t and "alice\u2019s Claude Code" in t and want not in t, t[:1500])
        P.shot("bob", "today-bob")
        bad = [m.group(0) for x in (P.text("alice"), t) for m in COMMAND.finditer(x)]
        P.check("no command and no terminal on either page", not bad, bad)
    except Step as e:
        P.check("the main path goes on in the page", False, e)
    finally:
        if cc:
            cc.close()
        P.finish()
    return P


PARTS = {"week": part_week, "record": part_record, "tour": part_tour, "claude": part_claude}

if __name__ == "__main__":
    if os.environ.get("HUDDLE_COVER_SERVE"):
        serve()
        sys.exit(0)
    want = sys.argv[1:] or list(PARTS)
    done = []
    threads = [threading.Thread(target=lambda n=n: done.append(PARTS[n]())) for n in want]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    bad = [n for P in done for n, ok in P.results if not ok]
    print(f"{sum(len(P.results) for P in done) - len(bad)} passed, {len(bad)} failed", flush=True)
    if bad or len(done) < len(want):  # a part that stopped with an error has no results: it failed too
        sys.exit(1)
    # the working folder goes once every check passed (it holds copies of the program), unless asked to keep it
    if os.environ.get("HUDDLE_E2E_KEEP") != "1":
        shutil.rmtree(S.TOP, ignore_errors=True)
