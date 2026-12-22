"""Team, a person and This computer, against real teams of real daemons (see page_story.py for how a part runs).

    python3 tests/e2e/page_team.py up NAME SIZE      a team of SIZE computers (2, 5 or 20) left running in /tmp/ht-NAME
    python3 tests/e2e/page_team.py down NAME         stops that team's daemons, and only those, and deletes its folder

A team here is as real as Huddle makes one: `init`, people joining by the link, a second computer of one person let in
with four words for another computer of theirs, a project with a repository, today's sessions by the agents' hooks,
someone gone offline by stopping their Huddle. The days before today are written the way Huddle's own store writes
them: a real session today, run by its hooks, is copied row for row into the activity log of each computer that would
have received it, with the time moved back and a session id of its own. Nothing the page reads is made up for it.
"""
import json, os, random, re, shutil, sqlite3, subprocess, sys, threading, time, uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story
from page_story import Part, Step, until, text_of, BIN
try:
    os.rmdir(page_story.TOP)  # its own working folder, unused here
except OSError:
    pass

DAY = 86_400_000

# Teams. Each computer: home, person, machine, how many days ago it joined, and what it does: "today" (sessions today,
# one still running), "off" (its Huddle stopped at the end), "quiet" (nothing in the days before today). A person with
# two computers has two homes; the second joins with four words for another computer of theirs.
TEAMS = {
    "new": [("alice", "alice", "alice-laptop", 1, "quiet"), ("bob", "bob", "bob-xps", 1, "quiet")],
    "2": [("alice", "alice", "alice-laptop", 13, "today"), ("bob", "bob", "bob-xps", 6, "")],
    "5": [("alice", "alice", "alice-laptop", 13, "today"), ("bob", "bob", "bob-xps", 11, "today cmp"),
          ("bob2", "bob", "bob-studio-workstation", 0, "quiet"), ("carol", "carol", "carol-mbp", 8, "cmp"),
          ("dana", "dana", "dana-desktop", 4, "off"),
          ("maxi", "maximilian-alexander", "maximilian-alexanders-thinkpad-x1-carbon", 2, "today")],
}
FIRST = ["alice", "bob", "carol", "dana", "eli", "farid", "grace", "hiro", "ines", "jon", "kemal", "lena", "mo",
         "nadia", "oskar", "priya", "quinn", "rosa", "sven"]
TEAMS["20"] = [(n, n, f"{n}-{['laptop', 'mbp', 'xps', 'desktop'][i % 4]}", [13, 12, 12, 11, 9, 9, 8, 7, 7, 6, 5, 5, 4,
                3, 3, 2, 1, 1, 0][i], ["today", "today", "", "off", "today", "", "", "off", "", "today", "", "quiet",
                                       "", "today", "", "off", "", "", "quiet"][i])
               for i, n in enumerate(FIRST)] + [("alice2", "alice", "alice-studio", 10, "")]
TEAMS["20"][14] = ("tomasz", "tomasz-wisniewski-kowalczyk", "tomasz-wisniewski-kowalczyks-workstation", 3, "today")

SHIM = r"""
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdlib.h>
#include <time.h>
#include <sys/time.h>
static long back(void){const char*s=getenv("HUDDLE_TEST_CLOCK_BACK");return s?atol(s):0;}
int clock_gettime(clockid_t c,struct timespec*t){static int(*f)(clockid_t,struct timespec*);if(!f)f=dlsym(RTLD_NEXT,"clock_gettime");
 int r=f(c,t);if(!r&&(c==CLOCK_REALTIME||c==CLOCK_REALTIME_COARSE))t->tv_sec-=back();return r;}
int gettimeofday(struct timeval*tv,void*tz){static int(*f)(struct timeval*,void*);if(!f)f=dlsym(RTLD_NEXT,"gettimeofday");
 int r=f(tv,tz);if(!r&&tv)tv->tv_sec-=back();return r;}
time_t time(time_t*t){struct timespec s;clock_gettime(CLOCK_REALTIME,&s);if(t)*t=s.tv_sec;return s.tv_sec;}
"""


def clock_back(P):
    """A team that is days old is founded with its computers' clocks moved back that far (the wall clock only, by a
    small library in front of the C library's), then every Huddle is started again on the true clock. What it signed
    then, it signed at that time: nothing is written after the fact."""
    so = os.path.join(P.D, "clock-back.so")
    if not os.path.exists(so):
        c = so[:-3] + ".c"
        open(c, "w").write(SHIM)
        subprocess.run(["cc", "-shared", "-fPIC", "-O2", "-o", so, c, "-ldl"], check=True)
    return so


def env_file(P):
    return os.path.join(P.D, "world.json")


def hook(P, who, event, payload):
    subprocess.run([BIN, "hook", "claude-code", event], env=P.env(who), capture_output=True, timeout=60,
                   input=json.dumps(payload).encode())


def checkout(P, who, repo):
    path = os.path.join(P.home(who), "code", repo.split("/")[-1])
    if not os.path.isdir(path):
        os.makedirs(os.path.join(path, "src"))
        for args in (["init", "-q"], ["remote", "add", "origin", f"git@github.com:{repo}.git"]):
            subprocess.run(["git", "-C", path, *args], check=True, capture_output=True)
    return path


def session(P, who, sid, repo, end=True, edits=("src/lib.rs",)):
    """One Claude Code session by its hooks, as Claude Code runs them."""
    cwd = checkout(P, who, repo)
    base = {"session_id": sid, "cwd": cwd}
    hook(P, who, "session-start", {**base, "hook_event_name": "SessionStart", "source": "startup"})
    hook(P, who, "user-prompt-submit", {**base, "hook_event_name": "UserPromptSubmit", "prompt": "go on"})
    for f in edits:
        hook(P, who, "post-tool-use", {**base, "hook_event_name": "PostToolUse", "tool_name": "Edit",
                                       "tool_input": {"file_path": os.path.join(cwd, f), "old_string": "a",
                                                      "new_string": "b"}})
    if end:
        hook(P, who, "stop", {**base, "hook_event_name": "Stop"})
        hook(P, who, "session-end", {**base, "hook_event_name": "SessionEnd", "reason": "exit"})


def db(P, who):
    return os.path.join(P.hh(who), "network.db")


def rows_of(P, who, origin, label=None):
    con = sqlite3.connect(db(P, who), timeout=30)
    con.row_factory = sqlite3.Row
    q = "SELECT * FROM activity WHERE origin = ?" + (" AND label = ?" if label else "") + " ORDER BY seq"
    r = [dict(x) for x in con.execute(q, (origin, label) if label else (origin,))]
    con.close()
    return r


def write_days(P, model, origin, person, viewers, days, rnd):
    """Copies a real session's rows (`model`, from the log) into the logs of `viewers`, once for each day back in
    `days`, at an hour of that day: as the activity log holds a session that reached it."""
    now = int(time.time() * 1000)
    mid = now - now % DAY  # UTC midnight; the page cuts at local midnight, and these run in UTC
    out = []
    for back in days:
        for _ in range(rnd.choice([1, 1, 1, 2])):
            start = mid - back * DAY + rnd.randint(8, 16) * 3_600_000 + rnd.randint(0, 59) * 60_000
            span = rnd.randint(10, 150) * 60_000
            sid = str(uuid.UUID(int=rnd.getrandbits(128)))
            if start + span > now - 1_800_000:
                continue
            n = len(model)
            for i, r in enumerate(model):
                x = dict(r)
                x.pop("id", None)
                x.update(origin=origin, person=person, session=sid, at=start + span * i // max(1, n - 1),
                         received_at=start + span * i // max(1, n - 1) + 300)
                out.append(x)
    for v in viewers:
        con = sqlite3.connect(db(P, v), timeout=30)
        cols = list(out[0]) if out else []
        con.executemany(f"INSERT OR IGNORE INTO activity ({','.join(cols)}) VALUES ({','.join('?' * len(cols))})",
                        [tuple(x[c] for c in cols) for x in out])
        con.commit()
        con.close()


def up(name, size, history=True):
    page_story.TOP = f"/tmp/ht-{name}"
    if os.path.exists(page_story.TOP):
        raise SystemExit(f"{page_story.TOP} exists: `down {name}` first")
    os.makedirs(page_story.TOP)
    spec = TEAMS[size]
    P = Part("w", {who: machine for who, _, machine, _, _ in spec})
    person = {w: p for w, p, _, _, _ in spec}
    age = {w: a for w, _, _, a, _ in spec}
    so = clock_back(P)
    base_env = P.env
    shift = {"s": 0}

    def env(who):
        e = base_env(who)
        if shift["s"]:
            e.update(LD_PRELOAD=so, HUDDLE_TEST_CLOCK_BACK=str(shift["s"]))
        return e
    P.env = env
    t0 = time.time()
    first = spec[0][0]
    rnd = random.Random(str(size))
    errs, inn = [], [first]

    def at_age(days, founding=False):
        """Every Huddle in the team stopped; from here on they start on a clock `days` back (an hour of that day).
        Only the computers a step needs run: joining by the link reaches the founder's computer."""
        for w in inn:
            P.cli(w, "stop", timeout=60)
        # an hour of that day that is the same for everyone who came that day: the founder an hour before them
        shift["s"] = days * 86400 + ((2 + days % 4) * 3600 + (3600 if founding else 0) if days else 0)
    ages = sorted({age[w] for w in age}, reverse=True)
    at_age(ages[0], founding=True)
    link = json.loads(P.cli(first, "init", "acme", "--as", person[first], "--no-setup", "--json"))["link"]
    project = any("today" in x[4] or "quiet" not in x[4] for x in spec)
    if project:
        P.cli(first, "project", "create", "api", "--repo", "acme/api")
    seconds = [w for i, (w, p, _, _, _) in enumerate(spec) if any(q == p for _, q, _, _, _ in spec[:i])]
    for a in ages:
        group = [w for w, _, _, x, _ in spec if x == a and w != first]
        if not group:
            continue
        at_age(a)
        P.cli(first, "team")

        def join(w):
            if w in seconds:
                mine = next(x for x, p, _, _, _ in spec if p == person[w] and x != w)
                out = P.cli(mine, "invite", "--me", "--code")
                code = next(iter(re.findall(r"\b[a-z]+(?:-[a-z]+){3}\b", out)), None)
                if not code:
                    errs.append(f"{w}: no words: {out}")
                    return
                out = P.in_terminal(w, "join", code, "--as", person[w], "--no-setup")
            else:
                for _ in range(4):
                    out = P.cli(w, "join", link, "--as", person[w], "--no-setup")
                    if "couldn't reach" not in out:
                        break
                    time.sleep(2)
            if person[w] not in P.cli(w, "team"):
                errs.append(f"{w}: {out[-300:]}")
        ths = [threading.Thread(target=join, args=(w,)) for w in group if w not in seconds]
        for t in ths:
            t.start()
        for t in ths:
            t.join()
        for w in group:
            if w in seconds:
                join(w)
        inn += group
        for w in group:
            if "cmp" in dict((x[0], x[4]) for x in spec)[w]:
                # words compared both ways, through Huddle's window, as `huddle verify` does it
                P.in_terminal(first, "verify", person[w])
                P.in_terminal(w, "verify", person[first])
        news = sorted({person[w] for w in group} - {person[first]})
        for i in range(0, len(news) if project else 0, 6):
            P.cli(first, "project", "add", "api", *news[i:i + 6])
        for w in group:
            P.cli(w, "stop", timeout=60)
        print(f"{C(group)} joined {a} days ago, at {time.time() - t0:.0f} s {errs}", flush=True)
    at_age(0)
    for w in inn:
        P.cli(w, "team")
    if project:
        until(lambda: all("api" in P.cli(w, "project") for w in inn), 120, 1)
    print(f"everyone back on today's clock, project api with everyone, at {time.time() - t0:.0f} s", flush=True)
    ep = {w: P.cli(w, "endpoint").strip().split()[-1] for w in inn}
    json.dump({"spec": spec, "ep": ep, "link": link, "D": P.D, "people": P.people}, open(env_file(P), "w"))
    if history:
        # The days before today: each computer's own session today, by its hooks, copied back day by day into the
        # logs of the computers that were in the team then (a session reaches a teammate's log only while both are in).
        model = None
        for w, p, _, a, what in spec:
            if "today" in what:
                session(P, w, f"{w}-morning", "acme/api")
        src = next(w for w, *_ in spec if "today" in dict((x[0], x[4]) for x in spec)[w])
        model = until(lambda: rows_of(P, src, ep[src]) or None, 20) or []
        model = [r for r in model if r["session"] == model[0]["session"]]
        for w, p, _, a, what in spec:
            if "quiet" in what or a < 2:
                continue
            back = sorted(rnd.sample(range(1, a), rnd.randint(max(1, (a - 1) // 3), a - 1)))
            for d in back:
                viewers = [v for v, _, _, b, _ in spec if b > d]
                write_days(P, model, ep[w], p, viewers, [d], rnd)
        for w, p, _, a, what in spec:
            if "today" in what:
                write_days(P, model, ep[w], p, [v for v, *_ in spec], [0], rnd)
        for w, p, _, a, what in spec:
            if "today" in what:
                session(P, w, f"{w}-now", "acme/api", end=False, edits=("src/lib.rs", "src/net.rs"))
        print(f"the days before today written at {time.time() - t0:.0f} s", flush=True)
    for w, _, _, _, what in spec:
        if "off" in what:
            P.cli(w, "stop")
    return P


def C(ws):
    return ", ".join(ws)


def load(name):
    page_story.TOP = f"/tmp/ht-{name}"
    W = json.load(open(os.path.join(page_story.TOP, "w", "world.json")))
    P = Part.__new__(Part)
    P.name, P.D, P.people, P.results, P.fake, P.opened = "w", W["D"], W["people"], [], os.path.join(W["D"], "bin"), {}
    return P, W


def down(name):
    page_story.TOP = f"/tmp/ht-{name}"
    D = os.path.join(page_story.TOP, "w")
    mine = lambda: [p for p in os.listdir("/proc") if p.isdigit() and p != str(os.getpid())
                    and f"HUDDLE_HOME={D}/" in text_of(f"/proc/{p}/environ").replace("\0", " ")]
    for p in mine():
        subprocess.run(["kill", p], capture_output=True)
    time.sleep(2)
    for p in mine():
        subprocess.run(["kill", "-9", p], capture_output=True)
    shutil.rmtree(page_story.TOP, ignore_errors=True)


def open_page(P, who, width=1440, height=900, dark=False, scale=1):
    """What the app entry does (`huddle page --app`), then the page opened in the browser it handed."""
    f = os.path.join(P.D, f"opened-{who}")
    before = len(text_of(f).split())
    subprocess.run([BIN, "page", "--app"], env=P.env(who), capture_output=True, text=True, timeout=120,
                   stdin=subprocess.DEVNULL)
    files = until(lambda: text_of(f).split()[before:] or None, 30) or []
    if not files:
        raise Step(f"no page was opened for {who}")
    o = P.B("open", who, file=files[-1], width=width, height=height, dark=dark, scale=scale)
    if not o.get("ok"):
        raise Step(f"the page did not open for {who}: {o}")
    P.opened[who] = True


def look(name, who, out, widths=(1440, 720, 400), dark=False, scale=1, js=None, place="team", clicks=()):
    """Opens `who`'s page as the app entry does and takes a picture at each width."""
    P, W = load(name)
    P.B = page_story.Browser(P.D)
    shots = []
    try:
        for wd in widths:
            open_page(P, who, wd, dark=dark, scale=scale)
            P.B("see", who, text="Team", ms=20000)
            if place in ("team", "computer"):
                P.B("click", who, text="Team", exact=True)
            if place == "computer":
                time.sleep(0.8)
                P.click(who, "This computer")
            time.sleep(1.5)
            for c in clicks:
                P.click(who, c)
                time.sleep(0.6)
            if js:
                P.B("eval", who, js=js)
                time.sleep(0.8)
            f = f"{out}-{wd}{'-dark' if dark else ''}.png"
            P.B("shot", who, path=f, full=True)
            shots.append(f)
        print(json.dumps(P.B("log", who).get("value")))
    finally:
        P.B.close()
    return shots


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[0] == "up":
        P = up(a[1], a[2], history="--no-history" not in a)
        P.B.close()
    elif a[0] == "look":
        print(look(a[1], a[2], a[3], [int(x) for x in a[4].split(",")] if len(a) > 4 else (1440, 720, 400),
                   "--dark" in a, 2 if "--2x" in a else 1, place="computer" if "--computer" in a else "team",
                   clicks=[x[8:] for x in a if x.startswith("--click=")]))
    elif a[0] == "down":
        down(a[1])
