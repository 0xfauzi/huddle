"""Team, a person and This computer, against real teams of real daemons (see page_story.py for how a part runs).

    python3 tests/e2e/page_team.py up NAME SIZE      a team of SIZE computers (2, 5 or 20) left running in /tmp/ht-NAME
    python3 tests/e2e/page_team.py down NAME         stops that team's daemons, and only those, and deletes its folder
    python3 tests/e2e/page_team.py [PART ...]        the parts (computer, relay, nowindow), all of them when none is named

A team here is as real as Huddle makes one: `init`, people joining by the link, a second computer of one person let in
with four words for another computer of theirs, a project with a repository, today's sessions by the agents' hooks,
someone gone offline by stopping their Huddle. The days before today are written the way Huddle's own store writes
them: a real session today, run by its hooks, is copied row for row into the activity log of each computer that would
have received it, with the time moved back and a session id of its own. Nothing the page reads is made up for it.
"""
import json, os, random, re, shutil, sqlite3, subprocess, sys, threading, time, traceback, uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story
import page_day  # noqa: E402
from page_story import Part, Step, until, text_of, BIN
os.rmdir(page_story.TOP)  # its own working folder, unused here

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


ASKS = ["Make refunds idempotent", "Retry the webhook when the bank times out", "Why does the cart test fail on CI?",
        "Split net.rs into a client and a pool", "Add the currency to every invoice line"]


def session(P, who, sid, repo, end=True, edits=("src/lib.rs",)):
    """One Claude Code session by its hooks, as Claude Code runs them, with a first prompt a person would type."""
    cwd = checkout(P, who, repo)
    base = {"session_id": sid, "cwd": cwd}
    hook(P, who, "session-start", {**base, "hook_event_name": "SessionStart", "source": "startup"})
    hook(P, who, "user-prompt-submit", {**base, "hook_event_name": "UserPromptSubmit", "prompt": ASKS[sum(map(ord, sid)) % len(ASKS)]})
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
    if not out:  # early in the day there is no earlier hour of it to copy a session into
        return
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
    if history and any("today" in x[4] or ("quiet" not in x[4] and x[3] >= 2) for x in spec):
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
                P.click(who, "This machine")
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


# ---------------------------------------------------------------- the story parts (run with `story`)

SHELLISH = re.compile(r"`|(?-i:\bhuddle )(verify|relay|join|init|setup|up|stop|doctor|invite|team|page|project|agents|"
                      r"endpoint|connect)\b|\b(run|type) [`']?[a-z]+ [a-z-]+", re.I)


def no_shell(P, who, where):
    """No words that send a person to a terminal, on the page and in every check, each with what it found."""
    P.do(who, "click", text="All checks", exact=True)
    P.see(who, "All checks")
    said = P.do(who, "eval", js="""[...document.querySelectorAll('.hcx li')].map(l=>[l.querySelector('b')?.innerText||'',
        l.querySelector('span')?.innerText||''])""")
    said = said if isinstance(said, list) else []
    t = P.text(who) + "\n" + "\n".join(f"{a}\n{b}" for a, b in said)
    bad = sorted({m.group(0) for m in SHELLISH.finditer(t)})
    P.check(f"{who}: {where}: every check read, each says what it found, none sends anyone to a terminal "
            f"({len(said)} read)", not bad and said and all(a and b for a, b in said),
            ([l for l in t.split("\n") if SHELLISH.search(l)][:8], [x for x in said if not all(x)]))


def free_port():
    import socket
    with socket.socket() as k:
        k.bind(("127.0.0.1", 0))
        return k.getsockname()[1]


def conf(P, who):
    return text_of(os.path.join(P.hh(who), "config.toml"))


# the settings of This computer that are on or off are switches: (the switch's data-k, the words that mean on, its name)
SWITCH = {"Visibility & sharing": ("sw:share_paths", "full paths", "Share full directory paths"),
          "Share unmanaged sessions": ("sw:share_unmanaged", "shown", "Share unmanaged sessions"),
          "Record session activity": ("sw:activity.capture", "shown", "Record session activity"),
          "Debug log": ("sw:debug_log", "written", "Enable debug logging"),
          "Local network": ("sw:lan", "looks", "Local network discovery")}


def setting(P, who, label):
    """What a setting of This computer is now: the words of its chosen option, or of its switch's state."""
    if label in SWITCH:
        key, on, _ = SWITCH[label]
        v = P.do(who, "eval", js=f"document.querySelector('[data-k={json.dumps(key)}]')?.getAttribute('aria-checked')")
        return None if v is None else (on if v == "true" else "off")
    return P.do(who, "eval", js="(()=>{const g=[...document.querySelectorAll('[role=radiogroup]')].find(x=>x.getAttribute("
                               f"'aria-label')==={json.dumps(label)});return g?.querySelector('[aria-checked=true]')?.innerText.trim()??null}})()")


def change(P, who, label, now, to, window=False):
    """A setting of This computer, pressed as a person does: a choice of a few stands open (a radio group named `label`),
    one that is on or off is a switch. It is `now` first, `to` after; through Huddle's window if it shows teammates more."""
    sw = SWITCH.get(label)
    # (its place may have been opened by the press just before, and be drawn a frame later)
    until(lambda: setting(P, who, label) is not None, 5)
    was = setting(P, who, label)
    if was != (now if not sw or now == sw[1] else "off"):
        raise Step(f"{who}: {label} is {was!r}, not {now!r}")
    if sw:
        P.click(who, sw[2], role="switch", loose=True)
    else:
        P.click(who, to, role="radio")
    if window:
        P.confirm(who)
    want = to if not sw or to == sw[1] else "off"
    if not until(lambda: setting(P, who, label) == want, 30):
        raise Step(f"{who}: {label} did not become {to}")


def number(P, who, label, value):
    P.fill(who, label, str(value))
    P.do(who, "press", key="Enter")


def part_computer():
    """Every setting on This computer, changed by clicks on a real daemon, and still changed after Huddle restarts."""
    P = Part("computer", {"alice": "alice-laptop", "bob": "bob-xps"})
    try:
        page_story.team_cli(P)
        P.open_huddle("alice")
        P.do("alice", "click", text="Team", exact=True)
        P.click("alice", "This machine")
        P.see("alice", "Incoming messages")
        P.says_true("alice", "This machine")
        P.shot("alice", "before")
        no_shell(P, "alice", "This machine")
        P.shot("alice", "every-check")
        P.do("alice", "eval", js="HUD.nav.place('computer')")
        P.see("alice", "Incoming & notifications")
        c = lambda: conf(P, "alice")
        # the daily four
        change(P, "alice", "Messages from teammates\u2019 agents", "Held for review", "Blocked")
        P.check("refused: saved at once", until(lambda: re.search(r'default\s*=\s*"refuse"', c()), 10), c())
        change(P, "alice", "Visibility", "the last folder and the branch", "full paths", window=True)
        P.check("the full path: through the window, then saved", until(lambda: re.search(r"share_paths\s*=\s*true", c()), 15), c())
        number(P, "alice", "Max grant duration (hours)", 3)
        P.check("access lasts at most 3 hours: saved at once", until(lambda: re.search(r"max_hours\s*=\s*3\b", c()), 10), c())
        change(P, "alice", "Share unmanaged sessions", "not shown", "shown", window=True)
        P.check("sessions started without Huddle shown", until(lambda: re.search(r"share_unmanaged\s*=\s*true", c()), 15), c())
        change(P, "alice", "Record session activity", "shown", "disabled")
        P.check("activity disabled", until(lambda: re.search(r"capture\s*=\s*false", c()), 10), c())
        # the rare ones
        P.click("alice", "Network, storage & leaving")
        P.click("alice", "Local retention")
        number(P, "alice", "Days kept", 7)
        P.check("activity kept 7 days", until(lambda: re.search(r"keep_days\s*=\s*7\b", c()), 10), c())
        number(P, "alice", "Events kept", 20000)
        P.check("at most 20000 events", until(lambda: re.search(r"max_events\s*=\s*20000", c()), 10), c())
        number(P, "alice", "Minutes", 45)
        P.check("overlap within 45 minutes", until(lambda: re.search(r"overlap_minutes\s*=\s*45", c()), 10), c())
        number(P, "alice", "Transcript retention (days)", 9)
        P.check("turns kept 9 days", until(lambda: re.search(r"\[history\][^\[]*keep_days\s*=\s*9\b", c(), re.S), 10), c())
        P.click("alice", "Network", exact=True)
        change(P, "alice", "Debug log", "not written", "written")
        P.check("a debug log is written", until(lambda: re.search(r"debug_log\s*=\s*true", c()), 10), c())
        P.shot("alice", "changed")
        # settings Huddle reads only when it starts: it starts again, and the page comes back by itself
        lan_now = "looks" if setting(P, "alice", "Local network") == "looks" else "does not look"
        change(P, "alice", "Local network", lan_now, "does not look" if lan_now == "looks" else "looks",
               window=lan_now != "looks")
        P.see("alice", "Huddle is starting again", not_=True, ms=60000)
        P.check("local network changed, Huddle started again, the page came back",
                until(lambda: re.search(r"\blan\s*=\s*(true|false)", c()), 10), c())
        P.click("alice", "port 41641", role="radio")
        P.see("alice", "Huddle is starting again", not_=True, ms=60000)
        P.see("alice", "Use random port", ms=60000)
        P.check("port 41641 chosen in the sentence: saved", until(lambda: re.search(r"\bport\s*=\s*41641\b", c()), 30), c())
        port = free_port()
        number(P, "alice", "Port", port)
        P.see("alice", "Huddle is starting again", not_=True, ms=60000)
        P.check("a port chosen, then typed", until(lambda: re.search(rf"\bport\s*=\s*{port}\b", c()), 30), c())
        # a folder kept off the network
        P.do("alice", "eval", js="HUD.nav.place('computer')")
        P.click("alice", "Exclude a folder")
        os.makedirs(os.path.join(P.home("alice"), "private"), exist_ok=True)
        P.fill("alice", "Folder path", os.path.join(P.home("alice"), "private"))
        P.click("alice", "Exclude")
        P.see("alice", "Huddle is starting again", not_=True, ms=60000)
        P.see("alice", "stay off the network", ms=60000)
        P.check("a folder kept off the network", "private" in c(), c())
        # and all of it once Huddle has started again from nothing
        before = c()
        P.cli("alice", "stop")
        P.open_huddle("alice")
        P.do("alice", "click", text="Team", exact=True)
        P.click("alice", "This machine")
        P.see("alice", "Incoming messages")
        # what is on its first screen, on Network and on what this computer keeps, read one after another
        NUMS = "[...document.querySelectorAll('input.num9')].map(i=>i.getAttribute('aria-label')+'='+i.value)"
        names = ["Messages from teammates\u2019 agents", "Visibility & sharing", "Share unmanaged sessions", "Record session activity"]
        t = P.text("alice")
        got = {k: setting(P, "alice", k) for k in names}
        vals = P.do("alice", "eval", js=NUMS)
        P.click("alice", "Network, storage & leaving")
        P.see("alice", "Enable debug logging")
        t += P.text("alice")
        got["Debug log"] = setting(P, "alice", "Debug log")
        P.click("alice", "What this computer keeps")
        P.see("alice", "What sessions did")
        vals += P.do("alice", "eval", js=NUMS)
        want = ["lasts at most", "stay off the network", "on port"]
        # each choice and switch stands as it was changed: read from the control itself, not from words near it
        states = {"Messages from teammates\u2019 agents": "Blocked", "Visibility & sharing": "full paths",
                  "Share unmanaged sessions": "shown", "Record session activity": "off", "Debug log": "written"}
        P.check("after Huddle started again, the page shows every change", all(w in t for w in want)
                and got == states and c() == before, ([w for w in want if w not in t], got))
        P.check("... and every number", all(x in vals for x in ["Max grant duration (hours)=3", "Days kept=7",
                "Events kept=20000", "Minutes=45", "Transcript retention (days)=9"]), vals)
        P.shot("alice", "after-restart")
        P.says_true("alice", "after restart")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
            print(f"--- {w}'s page:\n{P.text(w)[:3000]}")
    finally:
        P.finish()
    return P


def to_computer(P, who):
    P.do(who, "click", text="Team", exact=True)
    P.click(who, "This machine")
    P.see(who, "Incoming messages")
    P.click(who, "Network, storage & leaving")
    P.see(who, "What this computer keeps")


def relay_words(P, who):
    t = P.text(who)
    i = t.find("This is for the whole team")
    return t[max(0, i - 260):i]


def linked(P, a, b):
    """`a`'s computer has a link to `b`'s now (what `huddle team` says of it)."""
    return until(lambda: re.search(r"direct \d|relay \d", P.cli(a, "team").split(f"  {b} ", 1)[-1][:200]), 60)


RESTART = "the team's relay changed; restarting to use it"


def restarts(P, who):
    return text_of(os.path.join(P.hh(who), "daemon.log")).count(RESTART)


def started_again(P, who, before, ms=60000):
    """`who`'s Huddle has started again for the team's new relay (once more than `before`): its log says it restarts
    for it, and listens after that. Opened before then, the page would come from the Huddle about to stop."""
    log = os.path.join(P.hh(who), "daemon.log")
    def done():
        t = text_of(log)
        return t.count(RESTART) > before and "listening on" in t[t.rfind(RESTART):]
    if not until(done, ms / 1000):
        raise Step(f"{who}'s Huddle did not start again for the new relay:\n{text_of(log)[-1500:]}")


def part_relay():
    """The team's relay, moved on the page with bob connected: none, then alice's computer, then a real
    `huddle relay serve`, then none again. What each of them reads at each step."""
    P = Part("relay", {"alice": "alice-laptop", "bob": "bob-xps"})
    serve = None
    try:
        page_story.team_cli(P)
        P.open_huddle("alice")
        P.open_huddle("bob")
        to_computer(P, "alice")
        to_computer(P, "bob")
        for w in ("alice", "bob"):
            P.check(f"{w}: no relay yet, said so", "acme has no relay" in relay_words(P, w), relay_words(P, w))
        # ---- alice's computer carries it ----
        P.click("alice", "How computers connect: no relay. Change")
        P.click("alice", "One of our machines", loose=True)
        P.see("alice", "Teammates reach it at")
        addr = P.do("alice", "eval", js="document.querySelector('[aria-label=\"The address teammates reach it at\"]').value")
        P.check("the address teammates reach it at is filled in from this computer's", bool(addr), addr)
        # on a port of this run's own: Huddle's usual one (3340) can be held by another world on this machine
        P.fill("alice", "The address teammates reach it at", f"{addr.rsplit(':', 1)[0]}:{free_port()}")
        bob_restarts = restarts(P, "bob")
        P.click("alice", "Use it")
        P.confirm("alice")
        P.see("alice", "Huddle is starting again", not_=True, ms=90000)
        to_computer(P, "alice")
        P.check("alice reads: through this computer, and that while it is off those computers do not connect",
                until(lambda: "go through this computer, alice-laptop." in relay_words(P, "alice")
                      and "While alice-laptop is off, computers of acme that cannot reach each other directly do not connect."
                      in P.text("alice"), 30), relay_words(P, "alice"))
        P.shot("alice", "here")
        P.check("bob is still linked to alice", linked(P, "bob", "alice"), P.cli("bob", "team"))
        started_again(P, "bob", bob_restarts)
        P.open_huddle("bob")
        to_computer(P, "bob")
        P.check("bob reads whose computer it is: alice-laptop, alice's",
                until(lambda: (to_computer(P, "bob") if False else None) or "alice-laptop, alice\u2019s computer" in relay_words(P, "bob"), 30),
                [relay_words(P, "bob"), P.do("bob", "eval", js="JSON.stringify(HUD.state.relay)")])
        P.shot("bob", "here")
        P.says_true("bob", "relay on alice's computer")
        # ---- a real relay server of the team's ----
        key = P.cli("alice", "relay", "key").split()[-1]
        port = free_port()
        serve = subprocess.Popen([BIN, "relay", "serve", "--listen", f"127.0.0.1:{port}", "--team", key],
                                 env=P.env("alice"), stdout=open(os.path.join(P.D, "serve.log"), "w"),
                                 stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL)
        until(lambda: "listen" in text_of(os.path.join(P.D, "serve.log")).lower() or None, 10)
        P.click("alice", "How computers connect:", loose=True)
        P.click("alice", "Self-hosted relay", loose=True)
        P.fill("alice", "The relay\u2019s address", f"127.0.0.1:{port}")
        P.click("alice", "Test it")
        P.see("alice", "Use it", ms=30000)
        P.shot("alice", "tested")
        bob_restarts = restarts(P, "bob")
        P.click("alice", "Use it")
        P.confirm("alice")
        P.see("alice", "Huddle is starting again", not_=True, ms=90000)
        to_computer(P, "alice")
        P.check("alice reads: the team's own server, at its address", until(
            lambda: f"go through our own server, 127.0.0.1:{port}." in relay_words(P, "alice"), 30), relay_words(P, "alice"))
        P.check("bob is linked to alice again", linked(P, "bob", "alice"), P.cli("bob", "team"))
        started_again(P, "bob", bob_restarts)
        P.open_huddle("bob")
        to_computer(P, "bob")
        P.check("bob reads the same: the team's own server, at its address",
                until(lambda: f"go through our own server, 127.0.0.1:{port}." in relay_words(P, "bob"), 30),
                relay_words(P, "bob"))
        P.shot("bob", "own")
        # ---- and none again ----
        P.click("alice", "How computers connect:", loose=True)
        P.click("alice", "None for now", loose=True)
        bob_restarts = restarts(P, "bob")
        P.click("alice", "Use it")
        if P.code_shown("alice", 4000):
            P.confirm("alice")
        P.see("alice", "Huddle is starting again", not_=True, ms=90000)
        to_computer(P, "alice")
        P.check("alice reads: no relay", until(lambda: "acme has no relay" in relay_words(P, "alice"), 30), relay_words(P, "alice"))
        P.check("bob's computer goes through no relay now", until(lambda: "none" in P.cli("bob", "relay").lower()
                or "no relay" in P.cli("bob", "relay").lower(), 60), P.cli("bob", "relay"))
        P.check("bob is linked to alice directly", linked(P, "bob", "alice"), P.cli("bob", "team"))
        # bob's Huddle starts again for the new relay (no service here, as the story runs): bob opens Huddle once it has
        started_again(P, "bob", bob_restarts)
        P.open_huddle("bob")
        to_computer(P, "bob")
        P.check("bob reads: no relay", until(lambda: "acme has no relay" in relay_words(P, "bob"), 30), relay_words(P, "bob"))
        P.says_true("alice", "relay none")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
            print(f"--- {w}'s page:\n{P.text(w)[:3000]}")
    finally:
        if serve:
            serve.terminate()
            serve.wait(10)
        P.finish()
    return P


def part_nowindow():
    """alice's computer has no screen for Huddle's window. Nothing is said up front: each choice that would need the
    window says so where it is, before anything is pressed, and what needs no window still works."""
    P = Part("nowindow", {"alice": "alice-laptop", "bob": "bob-xps"})
    plain = P.env

    def env(who):
        e = plain(who)
        if who == "alice":
            e.pop("HUDDLE_CONFIRM_BIN", None)
            e.pop("DISPLAY", None)
            e.pop("WAYLAND_DISPLAY", None)
        return e
    try:
        page_story.team_cli(P)
        # from now on, alice's Huddle starts where no window can open
        P.cli("alice", "stop")
        P.env = env
        P.open_huddle("alice")
        P.do("alice", "click", text="Team", exact=True)
        # (Team is drawn: its row of icons begins with Invite someone, an icon with its word)
        if not until(lambda: P.do("alice", "eval", js="!!document.querySelector('#team [aria-label=\"Invite someone\"]')"), 20):
            raise Step("alice's Team has no Invite someone\n" + P.text("alice")[:1500])
        t = P.text("alice")
        P.check("Team: no notice up front", "Sensitive actions (granting permissions" not in t
                and "can\u2019t open its confirmation dialog" not in t, t[:600])
        # words for another computer of alice's are confirmed in the window: the button says so on itself
        P.click("alice", "Invite someone")  # its "another computer of yours" needs the window
        until(lambda: P.do("alice", "eval", js="document.querySelectorAll('.nw9b').length"), 10)
        n = P.do("alice", "eval", js="[...document.querySelectorAll('.nw9b')].map(e=>e.innerText.replace(/\\s+/g,' '))")
        P.check("Team: what needs the window says so on itself, and cannot be pressed",
                any("Needs native dialog" in x for x in n), n)
        P.shot("alice", "team")
        P.do("alice", "click", role="button", name="Close")
        P.click("alice", "This machine")
        P.see("alice", "Incoming messages")
        t = P.text("alice")
        P.check("This computer: the full path is not offered, and the sentence says why",
                "Share full directory paths" in t and "which can\u2019t open on this machine" in t, t[:1500])
        change(P, "alice", "Messages from teammates\u2019 agents", "Held for review", "Blocked")
        P.check("what shows teammates less is still changed at once",
                until(lambda: re.search(r'default\s*=\s*"refuse"', conf(P, "alice")), 10), conf(P, "alice"))
        opts_js = "[...document.querySelectorAll('[role=radiogroup][aria-label^=Messages] [role=radio]')].map(b=>b.innerText)"
        until(lambda: P.do("alice", "eval", js=opts_js), 10)  # the choices open under the sentence once it redraws
        opts = P.do("alice", "eval", js=opts_js)
        P.check("delivered is not among the choices here", "Auto-delivered" not in opts and "Held for review" in opts, opts)
        P.click("alice", "Held for review", role="radio")
        P.check("sessions started without Huddle cannot be shown, and it says why", "Showing them needs the window too" in t, t[:1500])
        P.click("alice", "Network, storage & leaving")
        P.click("alice", "What this computer keeps")
        P.see("alice", "What sessions did")
        t = P.text("alice")
        P.check("what is kept: more days and more events say so, the window named once", "Increasing retention" in t
                and t.count("which can\u2019t open on this machine") == 1,
                [t[max(0, m.start() - 200):m.end()] for m in re.finditer("which can\u2019t open on this machine", t)] or t[-1500:])
        number(P, "alice", "Days kept", 30)
        P.see("alice", "30 isn\u2019t valid: enter a number from 1 to 14 days.")  # said under its sentence, in words
        P.check("a number that shows teammates more cannot go above what it is",
                not re.search(r"\[activity\][^\[]*keep_days\s*=\s*30", conf(P, "alice")), conf(P, "alice"))
        number(P, "alice", "Days kept", 5)
        P.check("... and can go down", until(lambda: re.search(r"keep_days\s*=\s*5\b", conf(P, "alice")), 10), conf(P, "alice"))
        P.shot("alice", "computer")
        P.says_true("alice", "no window")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
            print(f"--- {w}'s page:\n{P.text(w)[:3000]}")
    finally:
        P.finish()
    return P


def team_world(RT, name, people, ends=None):
    """A world of page_r_team.py in this story's own folder (TeamWorld's /tmp/rt-NAME is for worlds kept open to look
    at). A world whose day goes on to `ends` (hh, mm) is a day of the past when the real clock has not come to that
    time yet today (a run in the morning, or just after midnight): its clock can only be moved back. Open its pages
    with open_at, so that the browser's clock is where the world's is."""
    class Own(RT.TeamWorld):
        def __init__(self):
            page_day.World.__init__(self, name, people)
            self.pages, self.person = {}, {w: w.rstrip("2") for w in people}
    W = Own()
    t = time.localtime()
    if ends and t.tm_hour * 60 + t.tm_min < ends[0] * 60 + ends[1] + 15:
        W.today -= RT.DAY
    return W


# a control focused on Team, then the page drawn again four times: the keyboard stays on the same control, and for a
# control of text alone the same element keeps it, so no focusin fires (a screen reader would read it again each time). Every visible control in the drawing and the list of
# people is tried; [label, held, focusins] for each.
FOCUS_JS = """(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const seen = new Set(), out = [];
  const all = () => [...document.querySelectorAll('#p9 button, #p9 a[href], #p9 [tabindex="0"]')]
    .filter(e => e.offsetParent && !e.closest('[aria-hidden="true"]') && e.tabIndex >= 0);
  for (let i = 0; i < 24; i++) {
    const e0 = all()[i]; if (!e0) break;
    const key = (e0.getAttribute('aria-label') || e0.innerText || '').trim().replace(/\\s+/g, ' ');
    if (!key || seen.has(key)) continue; seen.add(key);
    e0.focus(); if (document.activeElement !== e0) continue;
    let fi = 0; const on = () => fi++; document.addEventListener('focusin', on, true);
    for (let i = 0; i < 4; i++) { HUD.core.redraw(); await sleep(250); }
    document.removeEventListener('focusin', on, true);
    const now = document.activeElement, nk = (now?.getAttribute('aria-label') || now?.innerText || '').trim().replace(/\\s+/g, ' ');
    out.push([key.slice(0, 40), nk === key && !!now?.closest('#p9'), fi]);
  }
  document.activeElement?.blur?.();
  return out;
})()"""


def part_five():
    """alice's Team in the five world of page_r_team.py (bob drives her retry-timeouts-claude, carol watches, dana is
    away, eli works in faster-ci): a redraw keeps the keyboard where it is (LEAD 9, keyboard.json 0); a file changed in
    two sessions names who changed it, and the team's button says its name whole (keyboard.json 17); a right given while
    a person's panel is open shows there within seconds, named as the window named the session (newcomers.json 6)."""
    import page_r_team as RT
    people, build = RT.WORLDS["five"]
    W = team_world(RT, "five", people, ends=(15, 25))
    try:
        info = build(W) or {}
        # an hour on, with nobody working: eli's faster-ci has had no work for an hour, so it is quiet, not ended
        W.at(15, 25)
        open_at(W, "alice")
        held = W.do("alice", "eval", js=FOCUS_JS)
        W.check("Team: each control keeps the keyboard while the page is drawn again",
                held and len(held) >= 8 and all(ok for _, ok, _ in held) and sum(n == 0 for _, _, n in held) >= len(held) // 2,
                held)
        st = W.do("alice", "eval", js="[...document.querySelectorAll('#team .tm-fl')].map(e=>e.innerText.replace(/\\s+/g,' '))")
        W.check("Team: a file changed in two sessions says who changed it",
                st and any(re.search(r"edited by (you|\w+) and (you|\w+)", x) for x in st)
                and not any("edited by both" in x for x in st), st)
        W.check("Team: the team's button says its name whole",
                W.B("count", "alice", role="button", name="acme, 5 people, 4 here", exact=True).get("value") == 1)
        t = W.text("alice")
        W.check("Team: eli's session that is only quiet is not said to have ended (LEAD 10)",
                re.search(r"faster-ci quiet since \d\d:\d\d", t) and not re.search(r"faster-ci ended", t), t[:1500])
        W.shot("alice", "team")
        # carol's panel open; alice gives carol approve over the session from her page's route, as Give does
        W.click("alice", "carol", exact=True)
        W.see("alice", "carol\u2019s access to your sessions")
        r = W.page("alice").post("/api/rights/give", {"to": "carol", "right": "approve", "project": "api",
                                                      "minutes": 60, "session": info["live"]})
        W.check("alice gave carol approve over retry-timeouts-claude",
                (W.page("alice").window(r) or {}).get("state") == "confirmed", r)
        rows = until(lambda: (lambda v: v if any("Approve tool calls" in x for x in v) else None)(
            W.do("alice", "eval", js="[...document.querySelectorAll('#side9 li')].map(e=>e.innerText.replace(/\\s+/g,' '))") or []), 20)
        W.check("the open panel shows the right within seconds, named as the window named the session",
                rows and any("Approve commands retry-timeouts-claude in api" in x for x in rows), rows)
        W.shot("alice", "carol-rights")
    except Exception as e:
        traceback.print_exc()
        W.check("the five part ran to its end", False, e)
    finally:
        W.finish()
    return W


def part_evening():
    """The morning after (evening.json 1, DECISIONS 10). bob joined acme yesterday at 18:00; at 18:40 he started a live
    session from his page and alice joined it, until she left at 18:48 (he ended it at 18:49). This morning both Team pages say when they
    were in it together, and neither says that nobody had a session, of the two of them or of alice alone. The days
    before today are what Huddle kept (GET /api/team/days), not the page's own memory."""
    import page_r_team as RT
    W = team_world(RT, "evening", {"alice": "alice-laptop", "bob": "bob-xps"})
    # the world's day is yesterday until the night passes (its views are read from that day's midnight)
    W.today -= RT.DAY
    try:
        W.at(17, 30)
        link = RT.init(W, "alice")
        W.setup("alice")
        W.at(18, 0)
        RT.join(W, "bob", link)
        W.setup("bob")
        RT.verify(W, "alice", "bob")
        RT.project(W, "bob", "api", "acme/api", ["alice"])
        W.at(18, 40)
        L = RT.Live(W, "bob", RT.checkout(W, "bob", "api"))
        L.prompt("Find why the nightly import skips the last row.")
        L.edit("src/lib.rs")
        L.grant("alice", "watch-full", 120)
        W.at(18, 41)
        L.join("alice")
        W.at(18, 47)
        L.edit("src/config.rs")
        # nothing more happens in it until alice leaves a minute later, and bob ends it after that: neither is an event
        # of a turn, and alice's Huddle hears nothing after she left
        W.at(18, 48)
        r = L.act("alice", {"act": "leave"})
        W.check("alice left bob's live session from her page", (r or {}).get("said") == "You left.", r)
        time.sleep(3)  # (bob's Huddle hears it over the network: the world's clock does not jump past it)
        W.at(18, 49)
        L.act("bob", {"act": "end"})
        W.check("bob's live session ended from his page",
                until(lambda: not any(s.get("live") for s in W.page("bob").get(f"/api/view?since={W.today}")["view"]["sessions"]), 30))
        # the night passes: the world's clock goes back to the true one, the browser's with it
        W.real_time()
        ledes = {}
        for who, other in (("alice", "bob"), ("bob", "alice")):
            W.open_huddle(who)
            W.do(who, "click", text="Team", exact=True)
            W.see(who, other)
            lede = until(lambda: (lambda t: t if "together" in t else None)(
                W.do(who, "eval", js="document.querySelector('#team .tm-lede')?.innerText||''")or ""), 20) or \
                W.do(who, "eval", js="document.querySelector('#team .tm-lede')?.innerText||''")
            W.check(f"{who}'s headline says when the two were in the session together yesterday",
                    re.search(r"You shared \S+ yesterday, 18:4\d–18:4\d\.", lede or ""), lede)
            ledes[who] = re.findall(r"\d\d:\d\d to \d\d:\d\d", lede or "")
            t = W.text(who)
            W.check(f"{who}'s Team never says that nobody had a session",
                    not re.search(r"has no session|have no session|No sessions recorded|No session with anyone",
                                  t), t[:900])
            W.shot(who, "morning-team")
        # the two screens say the same stretch: the guest's Huddle keeps the session to its end, as the host's does
        W.check("both headlines say the same time together (until alice left)",
                ledes.get("alice") and ledes.get("alice") == ledes.get("bob") and ledes["bob"][0].endswith("18:48"), ledes)
        # a person's panel: a link beside a heading is not read as part of it (keyboard.json 15)
        W.click("alice", "bob", exact=True)
        W.see("alice", "Machines")
        hs = W.do("alice", "eval", js="[...document.querySelectorAll('#side9 h3')].map(e=>[e.innerText,e.querySelectorAll('button,a').length])")
        W.check("alice's panel for bob: no heading holds a button or a link",
                hs and all(n == 0 for _, n in hs) and any(t == "Machines" for t, _ in hs), hs)
        W.shot("alice", "morning-bob")
        W.do("alice", "click", role="button", name="Close")
        # the record says what it holds: a request alice allows on her own is not in it (newcomers.json 8)
        W.click("alice", "This machine")
        W.click("alice", "Network, storage & leaving")
        W.click("alice", "Approval log")
        W.see("alice", "Cryptographically signed log")
        t = W.text("alice")
        W.check("the record of approvals says what it holds",
                "Every request asked and answered on this computer" not in t
                and "Routine local confirmations aren\u2019t included." in t, t[:900])
    except Exception as e:
        traceback.print_exc()
        W.check("the evening part ran to its end", False, e)
    finally:
        W.finish()
    return W


# rows of Team: [name, top, bottom of its buttons]; and the one filled button there is
ROWS_JS = """(() => [...document.querySelectorAll('#team .tm-r')].map(r => {
  const b = [...r.querySelectorAll('button.k')].map(e => e.getBoundingClientRect().bottom);
  return [r.dataset.who, Math.round(r.getBoundingClientRect().top), Math.round(Math.max(r.getBoundingClientRect().top, ...b))];
}))()"""
FILLED_JS = """[...document.querySelectorAll('#p9 button.k:not(.o)')].filter(e => e.offsetParent).map(e => e.innerText.trim())"""
LEDE_JS = """(() => { const e = document.querySelector('#team .tm-lede'); e.focus(); const c = getComputedStyle(e);
  return [document.activeElement === e, c.outlineStyle, c.outlineWidth]; })()"""
BLK_JS = """[document.querySelectorAll('#team [data-msg]').length, document.querySelectorAll('#team .tm-blk').length]"""
AXIS_JS = """(() => { const r = document.querySelector('#proj').getBoundingClientRect();
  return [...document.querySelectorAll('#proj *')].filter(e => !e.children.length && /^\\d\\d:\\d\\d$/.test(e.textContent.trim()) && e.offsetParent && !e.closest('#feed9'))
    .map(e => [Math.round(e.getBoundingClientRect().left - r.left), e.textContent.trim()]).sort((a, b) => a[0] - b[0]).map(x => x[1]); })()"""


def no_overlap(rows):
    """Each row's buttons end above the next row's name."""
    return rows and all(a[2] + 4 <= b[1] for a, b in zip(rows, rows[1:]))


def part_evening5():
    """The evening5 world of page_r_team.py: alice hosts api-claude and watches dana's web-claude; bob, on two
    computers, watches api-claude and his Claude wrote to it (held for alice); eli was taken out of acme. Each Team
    says only what is so (the Team lane's faults of the morning after): a guest is drawn in the session's braid, not
    as away on a lane of their own; one who is in two sessions has one row; bob's own held message is no black bar
    on his page (black waits for you); a newcomer's projects are named; one filled button; a person's buttons stay
    above the next person's name, also with a panel open; the headline is not focused with a ring; Project's day
    begins near the first session, not hours before."""
    import page_r_team as RT
    people, build = RT.WORLDS["evening5"]
    W = team_world(RT, "evening5", people, ends=(18, 57))
    try:
        build(W)
        for who in ("alice", "bob", "dana"):
            open_at(W, who)
        t = W.text("alice")
        W.check("alice's You row says both sessions she is in (one row, no lane of hers in web-claude)",
                "host api-claude, watch web-claude" in t, t[:900])
        t = W.text("bob")
        W.check("bob watches api-claude: drawn in its braid (watch since), not away on a lane with no name",
                re.search(r"You\s+watch since 18:46", t), t[:900])
        blk = W.do("bob", "eval", js=BLK_JS)
        W.check("bob's own held message is a thread with no black bar on his page", blk and blk[0] >= 1 and blk[1] == 0, blk)
        blk = W.do("alice", "eval", js=BLK_JS)
        W.check("on alice's page the same message waits for her: a black bar", blk and blk[0] >= 1 and blk[1] >= 1, blk)
        t = W.text("dana")
        W.check("dana's page: alice watches web-claude on her own row", re.search(r"alice\s+watches since 18:53", t), t[:900])
        for who in ("alice", "bob", "dana"):
            f = W.do(who, "eval", js=FILLED_JS)
            W.check(f"{who}'s page has at most one filled button", f is not None and len(f) <= 1, f)
            rows = W.do(who, "eval", js=ROWS_JS)
            W.check(f"{who}'s Team: each person's buttons stay above the next person's name", no_overlap(rows), rows)
            lede = W.do(who, "eval", js=LEDE_JS)
            W.check(f"{who}'s headline takes the keyboard with no ring around it", lede and lede[1] == "none", lede)
        W.click("dana", "Invite someone", exact=True)
        W.see("dana", "Team link")
        rows = W.do("dana", "eval", js=ROWS_JS)
        W.check("dana's Team with the Invite panel open: buttons still above the next name", no_overlap(rows), rows)
        W.shot("dana", "invite")
        W.click("alice", "Project", exact=True)
        ax = until(lambda: W.do("alice", "eval", js=AXIS_JS) or None, 10)
        # the clock begins on the mark of its own step before the first strand (2369e06): 18:30 while the day is a few
        # hours long, 18:00 once it has hourly marks (late in the evening), never a whole step or more before 18:39
        mn = lambda t: int(t[:2]) * 60 + int(t[3:])
        W.check("alice's Project day begins near the first session (18:39), not hours before",
                ax and len(ax) > 2 and mn(ax[0]) <= mn("18:39") < mn(ax[0]) + (mn(ax[1]) - mn(ax[0])), ax)
        W.shot("alice", "project")
    except Exception as e:
        traceback.print_exc()
        W.check("the evening5 part ran to its end", False, e)
    finally:
        W.finish()
    return W


# ---------------------------------------------------------------- the last round's worlds (last/use2)

def kill_claude(W, who):
    """The stand-in of Claude Code that runs in `who`'s folders: gone as a laptop that is shut is gone."""
    for p in os.listdir("/proc"):
        if p.isdigit() and "fake-claude-stream" in text_of(f"/proc/{p}/cmdline").replace("\0", " ") \
                and f"HUDDLE_HOME={W.hh(who)}" in text_of(f"/proc/{p}/environ").replace("\0", " "):
            subprocess.run(["kill", "-9", p], capture_output=True)


def night(W):
    """ines and omar, yesterday evening (friends-54): ines hosts notes-claude live from 22:58, omar joins at 23:00 and
    drives from 23:03 until ines takes the wheel back at 23:06; at 23:09 ines's laptop goes off (her Huddle and her
    Claude Code with it). This morning, on the true clock, ines starts Huddle again and presses Go live on the same
    session: it runs live again from now, with its turns of the night before."""
    import page_r_team as RT
    W.today -= DAY
    W.at(22, 50)
    link = RT.init(W, "ines", "nightowls")
    W.setup("ines")
    W.at(22, 52)
    RT.join(W, "omar", link)
    W.setup("omar")
    RT.verify(W, "ines", "omar")
    RT.project(W, "ines", "notes", "acme/notes", ["omar"])
    W.at(22, 58)
    L = RT.Live(W, "ines", RT.checkout(W, "ines", "notes", "notes"))
    L.prompt("Read notes.py and tell me in two sentences what it does.")
    L.grant("omar", "watch-full", 120, project="notes")
    L.grant("omar", "drive", 60, project="notes")
    W.at(23, 0)
    L.join("omar")
    W.at(23, 2)
    L.prompt("Add a list command that prints every note, one per line.")
    L.edit("src/lib.rs")
    W.at(23, 3)
    L.pass_to("omar")
    L.guest("omar", "Write test_notes.py with one test for list_notes.")
    W.at(23, 6)
    L.take()
    W.at(23, 9)
    kill_claude(W, "ines")
    W.cli("ines", "stop")
    W.pages.pop("ines", None)
    time.sleep(3)
    W.real_time()
    W.today += DAY
    W.cli("ines", "team")
    time.sleep(2)
    pg = W.page("ines")
    r = pg.post("/api/start", {"session": L.id})
    out = pg.window(r)
    if (out or {}).get("state") != "confirmed":
        raise Step(f"ines could not go live again: {r} {out}")
    W.check("notes-claude runs live again this morning",
            until(lambda: any(s.get("live") and s["id"] == L.id for s in pg.get(f"/api/view?since={W.today}")["view"]["sessions"]), 40))
    return {"live": L.id}


def small_hours(W):
    """ana and luis (last/use3, the weekend team): the team begins yesterday at 00:30; ana hosts plants-claude live
    from 00:49, luis joins at 00:50, drives from 00:51 and gives the wheel back at 00:54; his computer goes off at
    00:55, ana's at 00:57. This morning luis's computer is on again at 07:59, ana's at 08:00, she presses Go live on
    the same session and luis joins it again at 08:01."""
    import page_r_team as RT
    W.today -= 2 * DAY
    W.at(0, 30)
    link = RT.init(W, "ana", "weekend")
    W.setup("ana")
    W.at(0, 32)
    RT.join(W, "luis", link)
    W.setup("luis")
    RT.verify(W, "ana", "luis")
    RT.project(W, "ana", "plants", "acme/plants", ["luis"])
    W.at(0, 49)
    L = RT.Live(W, "ana", RT.checkout(W, "ana", "plants", "plants"))
    L.prompt("Read water.py and say what it does.")
    L.grant("luis", "watch-full", 120, project="plants")
    L.grant("luis", "drive", 60, project="plants")
    W.at(0, 50)
    L.join("luis")
    W.at(0, 51)
    L.pass_to("luis")
    L.guest("luis", "Write test_water.py with one test.")
    L.edit("src/lib.rs")
    W.at(0, 54)
    L.act("luis", {"act": "give_back"})
    time.sleep(1.5)
    W.at(0, 55)
    W.cli("luis", "stop")
    W.pages.pop("luis", None)
    W.at(0, 57)
    kill_claude(W, "ana")
    W.cli("ana", "stop")
    W.pages.pop("ana", None)
    time.sleep(2)
    W.today += DAY
    W.at(7, 59)
    W.cli("luis", "team")
    W.at(8, 0)
    W.cli("ana", "team")
    time.sleep(2)
    pg = W.page("ana")
    r = pg.post("/api/start", {"session": L.id})
    out = pg.window(r)
    if (out or {}).get("state") != "confirmed":
        raise Step(f"ana could not go live again: {r} {out}")
    if not until(lambda: any(s.get("live") and s["id"] == L.id for s in pg.get(f"/api/view?since={W.today}")["view"]["sessions"]), 40):
        raise Step("plants-claude is not live again")
    W.at(8, 1)
    L.grant("luis", "watch-full", 120, project="plants")
    L.join("luis")
    # a long command a project rule held for luis's answer, refused: the record says it whole on both pages
    W.at(8, 3)
    pg.post("/api/gate/set", {"project": "plants", "rules": ["writes"], "approvers": ["luis"]})
    L.grant("luis", "approve", 60, project="plants")
    cmd = 'grep -rniE "v1/users|per_page|page_size|pagesize|limit" --include=*.py . --exclude-dir=node_modules --exclude-dir=.venv'
    pl = {"session_id": "s-gate", "cwd": L.cwd, "permission_mode": "default", "hook_event_name": "PreToolUse",
          "tool_name": "Bash", "tool_input": {"command": cmd}, "tool_use_id": "toolu_1"}
    g = subprocess.Popen([BIN, "gate-hook", "claude-code", "--budget", "40"], env=W.env("ana"),
                         stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    g.stdin.write(json.dumps(pl).encode())
    g.stdin.close()
    req = until(lambda: (json.loads(W.cli("luis", "approvals", "--json")).get("inbound") or [None])[0], 30)
    W.page("luis").post("/api/approvals/refuse", {"request": req["id"] if req else "none", "note": ""})
    g.wait(60)
    W.at(8, 6)
    return {"live": L.id, "cmd": cmd}


def names(W):
    """Two sessions of one name, of different people (dana's and alice's Team headlines in last/use2), and bob on two
    computers with a session on each (40-bob-two-computers): alice's api is hers with bob and carol; dana's web is
    hers with bob and eli. bob (xps) and carol each work in a session called api-claude, bob (desk) and eli each in
    one called web-claude; bob's api-claude writes to carol's. alice gives bob watch and drive over api (kept: the wheel
    is never handed over), and carol watch and drive, which she takes back four minutes later (65-who-may-do-what).
    The day goes on to 19:01, a minute after the hour (two clock labels at now)."""
    import page_r_team as RT
    W.at(18, 39)
    link = RT.init(W, "alice")
    W.setup("alice")
    W.at(18, 40)
    for who in ("bob", "carol", "dana", "eli"):
        RT.join(W, who, link)
        W.setup(who)
    for a, b in (("alice", "bob"), ("alice", "carol"), ("dana", "bob"), ("dana", "eli")):
        RT.verify(W, a, b)
    RT.project(W, "alice", "api", "acme/api", ["bob", "carol"])
    RT.project(W, "dana", "web", "acme/web", ["bob", "eli"])
    W.at(18, 41)
    RT.join_words(W, "bob2", "bob")
    RT.verify(W, "alice", "bob")
    RT.verify(W, "dana", "bob")
    W.at(18, 44)
    W.busy = []
    for who, name, repo in (("bob", "api-claude", "api"), ("carol", "api-claude", "api"),
                            ("bob2", "web-claude", "web"), ("eli", "web-claude", "web")):
        s = RT.Solo(W, who, "claude-code", f"t-{who}-{repo}", name, repo=repo).start().prompt("go on")
        W.busy.append((s, "src/lib.rs"))
        if who == "bob":
            sb = s
    print(sb.send("carol/api-claude", "I changed the parser in src/lib.rs, keep it in mind."), flush=True)
    W.at(18, 46)
    pg = W.page("alice")
    def give(to, right, minutes):
        r = pg.post("/api/rights/give", {"to": to, "right": right, "project": "api", "minutes": minutes})
        out = pg.window(r)
        if (out or {}).get("state") != "confirmed":
            raise Step(f"alice could not give {to} {right}: {r} {out}")
    give("bob", "watch-full", 120)
    give("bob", "drive", 60)
    RT.go(W, 18, 48)
    give("carol", "watch-full", 90)
    give("carol", "drive", 60)
    RT.go(W, 18, 52)
    g = next(g for g in pg.get("/api/access")["grants"] if g["grantee"] == "carol" and g["right"] == "drive" and g["state"] == "live")
    r = pg.post("/api/rights/take", {"grant": g["id"]})
    print("take back:", r, flush=True)
    RT.go(W, 19, 1)
    return {}


WORLDS_LAST = {"night": ({"ines": "ines-laptop", "omar": "omar-pc"}, night),
               "small": ({"ana": "mbp", "luis": "xps"}, small_hours),
               "names": ({"alice": "mbp", "bob": "xps", "bob2": "desk", "carol": "air", "dana": "nuc", "eli": "fw"}, names)}


def open_at(W, who, width=1440):
    """`who`'s page, as the app entry opens it, with the browser's clock where the world's is."""
    f = os.path.join(W.D, f"opened-{who}")
    before = len(text_of(f).split())
    subprocess.run([BIN, "page", "--app"], env=W.env(who), capture_output=True, text=True, timeout=120,
                   stdin=subprocess.DEVNULL)
    files = until(lambda: text_of(f).split()[before:] or None, 30) or []
    if not files:
        raise Step(f"no page was opened for {who}")
    o = W.B("open", who, file=files[-1], width=width, height=900, shift=W.shift)
    if not o.get("ok"):
        raise Step(f"the page did not open for {who}: {o}")
    W.opened[who] = True
    W.click(who, "Team", exact=True)
    if not until(lambda: W.do(who, "eval", js="!!document.querySelector('#team [aria-label=\"Invite someone\"]')"), 20):  # (Team is drawn: Invite someone, an icon with its word)
        raise Step(f"{who}'s Team has no Invite someone\n" + W.text(who)[:1500])
    time.sleep(1.5)


LEDE = "document.querySelector('#team .tm-lede')?.innerText||''"
TITLES = "[...document.querySelectorAll('#team [aria-label*=\"session \"]')].map(e=>e.getAttribute('aria-label'))"
# the hour labels of an axis (Team's, or Project's) and now's, left to right
HOURS = """[...document.querySelectorAll('.tm-axis .tm-t, #proj .hr, #proj .nw')].filter(e => e.offsetParent)
  .map(e => [Math.round(e.getBoundingClientRect().left), e.textContent.trim()]).sort((a, b) => a[0] - b[0]).map(x => x[1])"""


def part_night():
    """The morning after a live session (last/use2 friends-54): ines hosted notes-claude yesterday from 22:58, omar was
    in it from 23:00 (and drove), and her laptop went off at 23:09; this morning she pressed Go live on it again. Team,
    on both pages, draws the night as it was: yesterday's stretch on yesterday, today's run from when it went live
    again, never one band through the night; what it is about is not yesterday's first prompt."""
    import page_r_team as RT
    W = team_world(RT, "night", WORLDS_LAST["night"][0])
    try:
        info = night(W)
        mn = lambda t: int(t[:2]) * 60 + int(t[3:])
        def runs_now(who):
            now = mn(time.strftime("%H:%M", time.localtime()))
            ts = W.do(who, "eval", js=TITLES) or []
            nt = [t for t in ts if "notes-claude" in t and not t.startswith("Join ")]
            since = [re.search(r"since (\d\d:\d\d)", t) for t in nt]
            return (nt and all(m and 0 <= (now - mn(m.group(1))) % 1440 < 30 for m in since)), ts
        for who in ("omar", "ines"):
            open_at(W, who)
            # (omar's Huddle hears that it runs again from ines's within a few seconds)
            ok = until(lambda: runs_now(who)[0] or None, 40)
            W.check(f"{who}'s Team: notes-claude runs since it went live again this morning, not since yesterday 22:58",
                    ok, runs_now(who)[1])
            t = W.text(who)
            W.check(f"{who}'s Team: what notes-claude is about now is not yesterday's first prompt",
                    "Read notes.py and tell me" not in t, t[:900])
            W.shot(who, "team")
        lede = W.do("ines", "eval", js=LEDE)
        W.check("ines's headline: they were in notes-claude together yesterday, 23:00 to 23:09",
                re.search(r"together yesterday, 23:0\d to 23:09", lede or ""), lede)
    except Exception as e:
        traceback.print_exc()
        W.check("the night part ran to its end", False, e)
    finally:
        W.finish()
    return W


RUNS_JS = """(async () => { const d = await HUD.api.days(); const f = t => new Date(t).toTimeString().slice(0, 5);
  return (d.sessions || []).map(s => [s.label, (s.runs || []).map(r => r.map(f)), (s.together || []).map(r => r.map(f))]); })()"""
RECORD_JS = "[...document.querySelectorAll('.rec9 li')].map(e => e.innerText.replace(/\\s+/g, ' '))"


def part_small():
    """The morning after a session in the small hours (last/close-team.json 1 to 4, last/use3): ana hosted
    plants-claude from 00:49 yesterday, luis was in it from 00:50 to 00:55, ana's laptop went off at 00:57; this morning
    it runs live again and luis is back in it. Team, on both pages, draws yesterday where the work was, never a band to
    midnight nor luis in it through the night; the record of approvals says a long command whole; the project panel
    says what luis may do in it."""
    import page_r_team as RT
    W = team_world(RT, "small", WORLDS_LAST["small"][0])
    try:
        info = small_hours(W)
        for who, other in (("ana", "luis"), ("luis", "ana")):
            open_at(W, who)
            runs = W.do(who, "eval", js=RUNS_JS) or []
            pl = next((r for r in runs if r[0] == "plants-claude"), None)
            W.check(f"{who}'s Huddle: plants-claude worked yesterday 00:49 to 00:5x, then again from 08:00, not through the night",
                    pl and len(pl[1]) == 2 and pl[1][0][0] == "00:49" and "00:54" <= pl[1][0][1] <= "00:58"
                    and pl[1][1][0] >= "07:59", runs)
            if who == "luis":
                W.check("luis's Huddle: he and ana were in it together yesterday only until it stopped",
                        pl and pl[2] and all(b <= "00:58" for _, b in pl[2]), runs)
            ax = W.do(who, "eval", js=HOURS) or []
            W.check(f"{who}'s Team axis: yesterday ends after its last work, not at a midnight nobody saw",
                    ax and not any(h in ax for h in ("10:00", "14:00", "18:00", "22:00")), ax)
            t = W.text(who)
            W.check(f"{who}'s Team: luis is in plants-claude since 08:01, not since yesterday",
                    re.search(r"(in it|in plants.claude|watch(es)?) since 08:01", t), t[:800])
            W.check(f"{who}'s Team: what plants-claude is about is not yesterday's first prompt",
                    "Read water.py" not in t, t[:800])
            W.shot(who, "team")
        for who in ("ana", "luis"):
            W.click(who, "This machine")
            W.click(who, "Network, storage & leaving")
            W.click(who, "Approval log")
            W.see(who, "Cryptographically signed log")
            # (the heading shows before the list has been read)
            rec = until(lambda: W.do(who, "eval", js=RECORD_JS) or None, 20) or []
            W.check(f"{who}'s record of approvals says the refused command whole",
                    any(info["cmd"] in r and ("Denied by luis" in r or "Denied by you" in r) for r in rec), rec)
            W.shot(who, "record")
        # it began today here, so there is no earlier time to choose, and the page says since when it is kept
        W.check("ana's record of approvals says it began today, and offers no choice of time",
                "since today at" in W.text("ana") and "Showing" not in W.text("ana"), W.text("ana")[:600])
        W.do("ana", "eval", js="HUD.nav.project('plants'); HUD.core.openSide({p9: 'plants'})")
        W.see("ana", "Approval rules")
        W.do("ana", "eval", js="document.querySelector('#side [data-k=\"pn:luis\"]').click()")
        side = until(lambda: (lambda t: t if "can approve" in t else None)(
            W.do("ana", "eval", js="document.querySelector('#side')?.innerText || ''") or ""), 10) or ""
        W.check("ana's project panel: luis, pressed, says what he may do in plants",
                "luis can watch all of plants in full" in side and "luis can approve commands in all of plants" in side
                and "Press a name to see" not in side, side[:700])
        W.shot("ana", "panel-luis")
    except Exception as e:
        traceback.print_exc()
        W.check("the small part ran to its end", False, e)
    finally:
        W.finish()
    return W


def part_names():
    """Sessions of one name (last/use2: Team headlines, 40-bob-two-computers, 65-who-may-do-what, the people line of
    pictures 25 to 27, the axis at 23:01): two people's api-claude are two sessions, said so; bob's two sessions at once
    on one strand are named as two, with where each runs; bob's drive right is no wheel in his hands; carol's drive
    right, taken back after four minutes, is drawn for those minutes and its words stand before now; no hour stands
    beside now on the axes; a redraw keeps the keyboard where it is."""
    import page_r_team as RT
    W = team_world(RT, "names", WORLDS_LAST["names"][0], ends=(19, 1))
    try:
        names(W)
        for who in ("alice", "bob", "dana"):
            open_at(W, who)
        for who, rx in (("alice", r"bob and carol each work in their own api.claude\."),
                        ("dana", r"bob and eli each work in their own web.claude\.")):
            lede = W.do(who, "eval", js=LEDE)
            W.check(f"{who}'s headline: two sessions of one name are two people's own", re.search(rx, lede or ""), lede)
        for who in ("alice", "bob", "dana"):
            ax = W.do(who, "eval", js=HOURS) or []
            W.check(f"{who}'s Team axis: no hour beside now at 19:0x", ax and not any(re.match(r"19:00", x) for x in ax), ax)
        ts = W.do("bob", "eval", js=TITLES) or []
        W.check("bob's Team: his two sessions at once on his strand are named as two, with their computers",
                any("api-claude and web-claude" in t or "web-claude and api-claude" in t for t in ts)
                and ("On xps and desk." in W.text("bob") or "On desk and xps." in W.text("bob")), ts)
        W.shot("bob", "team")
        held = W.do("bob", "eval", js=FOCUS_JS)
        W.check("bob's Team: each control keeps the keyboard while the page is drawn again",
                held and len(held) >= 4 and all(ok for _, ok, _ in held), held)
        # bob's people line on api: alice gave him the right to drive when she hands the wheel over; she has not
        W.click("bob", "Project", exact=True)
        # (an icon with a word: its whole name is what is heard)
        if not until(lambda: W.do("bob", "eval", js="!!document.querySelector('[aria-label=\"Write to everyone in api\"]')"), 20):
            raise Step("bob has no Write to everyone on api\n" + W.text("bob")[:1500])
        t = W.text("bob")
        W.check("bob's people line: alice may hand him the wheel, not that she lets him drive",
                "alice may hand you the wheel" in t and "alice lets you drive" not in t, t[:400])
        ax = W.do("bob", "eval", js=HOURS) or []
        W.check("bob's Project axis: no hour beside now at 19:0x", ax and "19:00" not in ax, ax)
        W.shot("bob", "project")
        # Who may do what, on alice's page: carol's drive, 18:48 to 18:52
        # (Who may do what stands in the team's row of icons: no More to open first)
        W.click("alice", "Permissions")
        W.see("alice", "revoked 18:52")
        geo = W.do("alice", "eval", js="""(() => { const st = document.querySelector('.rg-stage'), sb = st.getBoundingClientRect();
          const now = st.querySelector('.tm-now, line.tm-now'); const nx = now ? now.getBoundingClientRect().left : null;
          const w = [...st.querySelectorAll('.rg-end')].find(e => /revoked 18:52/.test(e.textContent));
          const g = w && st.querySelector(`.rg-th[data-g="${w.dataset.ge}"] .rg-band`); const b = g && g.getBoundingClientRect();
          const cut = w && st.querySelector(`.rg-cut[data-g="${w.dataset.ge}"]`); const c = cut && cut.getBoundingClientRect();
          return {now: nx, words: w && w.getBoundingClientRect().right, band: b && [b.left, b.right, b.top], cut: c && [c.left, c.top + 5]}; })()""")
        W.check("Who may do what: carol's drive right is drawn up to where it was taken back, at its height",
                geo and geo["band"] and geo["cut"] and geo["band"][1] >= geo["cut"][0] - 3
                and abs(geo["band"][2] - geo["cut"][1]) < 3, geo)
        W.check("Who may do what: 'taken back 18:52' stands before now, not past it",
                geo and geo["words"] and geo["now"] and geo["words"] < geo["now"], geo)
        W.shot("alice", "rights")
    except Exception as e:
        traceback.print_exc()
        W.check("the names part ran to its end", False, e)
    finally:
        W.finish()
    return W


def part_last():
    """The last fix round, on three real daemons (page_rights.world): who may do what names every right of the person
    named first and draws a right taken back at once on a lane of its own, its words before it; the person panel names
    each session someone runs; and when alice takes carol out, bob reads that alice took her out."""
    import page_rights as PR
    P = PR.world("teamlast", {"alice": "mbp", "bob": "xps", "carol": "devbox"})
    try:
        for right in ("approve", "watch-full"):
            PR.window(P, "alice", PR.api(P, "alice", "grant", "bob", right, "api", 60))
        PR.window(P, "alice", PR.api(P, "alice", "grant", "bob", "drive", "api", 60))
        drv = [g for g in (PR.api(P, "alice", "access").get("v") or {}).get("grants", [])
               if g.get("right") == "drive" and g.get("state") == "live"]
        if drv:
            PR.api(P, "alice", "revoke", drv[0]["id"])
        P.B("eval", "alice", js="HUD.nav.place('rights')")
        time.sleep(3)
        t = P.text("alice")
        P.check("who may do what: the headline names both live rights of bob, beside 'Take back all 2'",
                re.search(r"bob can approve commands in [^.]*and watch [^.]*until \d\d:\d\d( tomorrow)?\.", t) is not None
                and "Revoke all 2" in t, t[:600])
        g = P.B("eval", "alice", js=r"""(()=>{const th=[...document.querySelectorAll('#rights .rg-th')].map(e=>[e.classList.contains('old'),e.getBBox().y]);
          const old=th.find(x=>x[0]),live=th.filter(x=>!x[0]).map(x=>x[1]);
          const ax=[...document.querySelectorAll('#rights .tm-axis .tm-t:not(.now):not(.st)')].map(e=>[e.textContent,e.getBoundingClientRect()]).filter(x=>/^\d\d:\d\d$/.test(x[0]));
          const px=ax.map(([t,r])=>[+t.slice(0,2)*60+ +t.slice(3),r.left+r.width/2]).map((q,i,a)=>[i&&q[0]<a[0][0]?q[0]+1440:q[0],q[1]])/* past midnight */,pace=px.slice(1).map((q,i)=>(q[1]-px[i][1])/(q[0]-px[i][0]));
          const bef=document.querySelector('#rights .rg-bef'),yOf=re=>{const e=[...document.querySelectorAll('#rights button,#rights span')].find(x=>re.test(x.textContent)&&!x.closest('.rg-bef'));return e?e.getBoundingClientRect().top:null};
          return {old:bef?bef.getBoundingClientRect().top:null,live:[yOf(/^approve in /),yOf(/^watch /)],pace,bef:bef?bef.textContent:null}})()""").get("value") or {}
        P.check("who may do what: the right taken back at once lies nearest the strand, under the live ones",
                g.get("old") is not None and all(y is not None and g["old"] > y for y in g.get("live") or [None]), json.dumps(g))
        P.check("who may do what: its words stand before it, with its name", "revoked" in (g.get("bef") or ""), json.dumps(g))
        pc = g.get("pace") or []
        P.check("who may do what: a minute is as wide before now as after", len(pc) >= 2 and max(pc) - min(pc) < 0.6,
                json.dumps(pc))
        # carol taken out by alice: bob reads who did it
        P.B("eval", "alice", js="HUD.nav.place('team')")
        time.sleep(2)
        P.B("eval", "alice", js="document.querySelector('button.nm[data-k=\"nm:carol\"]').click()")
        P.click("alice", "Remove carol from acme")
        P.click("alice", "Remove carol")
        P.confirm("alice")
        time.sleep(5)
        P.B("close", "bob")
        P.open_huddle("bob")
        P.do("bob", "click", text="Team", exact=True)
        until(lambda: "out of acme" in P.text("bob"), 30)
        t = P.text("bob")
        P.check("bob reads that alice took carol out, in the headline and in carol's row",
                "where alice removed them" in t and "removed by alice" in t, t[:800])
        P.shot("bob", "last-bob-carol-out")
        P.B("close", "alice")
        P.open_huddle("alice")
        P.do("alice", "click", text="Team", exact=True)
        until(lambda: "out of acme" in P.text("alice"), 30)
        t = P.text("alice")
        P.check("alice reads that she took carol out", "where you removed them" in t and "removed by you" in t, t[:800])
    except Exception as e:
        P.check(f"part ran to the end ({type(e).__name__}: {e})", False, traceback.format_exc()[-1500:])
    finally:
        P.finish()
    return P


def part_out():
    """Four people, one taken out while in a live session (last/true-team.json): every person in alice's live session
    has a lane of their own, dana too after she is taken out; a session is named by its own name on Team after it ended
    (carol's web-claude, never the project's "web"); bob reads who took dana out and when, in words a person says; the
    Project day offers no Write to dana; a slot someone left is never given to one who came in later; who may do what
    names a right given for one session by that session; alice's panel for bob has what the two wrote first."""
    import page_rights as PR
    import page_back_live as BL
    from page_story import checkout
    ppl = {"alice": "mbp", "bob": "xps", "carol": "nuc", "dana": "desk"}
    P = Part("teamout", ppl)
    try:
        link = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json"))["link"]
        for w in ("bob", "carol", "dana"):
            P.cli(w, "join", link, "--as", w, "--no-setup")
        if not until(lambda: len(re.findall(r"direct \d|relay \d", P.cli("alice", "team"))) >= 3, 60):
            raise Step("the four computers do not reach each other: " + P.cli("alice", "team"))
        P.cli("alice", "setup", "--no-service")
        code = checkout(P, "alice", "web")
        r = subprocess.run([BIN, "project", "create", "web"], env=P.env("alice"), capture_output=True, text=True, cwd=code, timeout=60)
        if r.returncode:
            raise Step("no project: " + r.stdout + r.stderr)
        P.in_terminal("alice", "project", "add", "web", "bob", "carol", "dana")
        until(lambda: all("web" in P.cli(w, "project") for w in ("bob", "carol", "dana")), 30)
        for x in ("bob", "carol", "dana"):
            P.in_terminal("alice", "verify", x)
            P.in_terminal(x, "verify", "alice")
            P.in_terminal("alice", "grant", x, "watch-full", "--project", "web", "--for", "1h")
            checkout(P, x, "web")
        for w in ppl:
            P.open_huddle(w)

        def golive(w, prompt, first):
            P.do(w, "click", text="Project", exact=True)
            time.sleep(2)
            try:
                P.click(w, "Start a session", ms=5000)
            except Step:
                P.click(w, "Start session", ms=20000)
            time.sleep(2)
            if "Start in ~/code/web" not in P.text(w):
                # (Start it opens the folders when none is chosen; "a folder" opens them otherwise, and a second press closes them)
                P.B("eval", w, js="(()=>{const k='f:Another folder, as its full path';if([...document.querySelectorAll(`[data-k=\"${k}\"]`)].some(e=>e.offsetParent))return 'open';"
                    "const b=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='a folder'&&e.offsetParent);if(b)b.click();return !!b})()")
                time.sleep(1)
                # (set as a person's typing does, by the field's key: the Project day may be drawn again as the view comes in)
                ok = P.B("eval", w, js="(async()=>{const k='f:Another folder, as its full path';for(let i=0;i<40;i++){const b=[...document.querySelectorAll(`[data-k=\"${k}\"]`)].find(e=>e.offsetParent);"
                         "if(b){b.focus();b.value=%s;b.dispatchEvent(new Event('input',{bubbles:true}));return true}await new Promise(r=>setTimeout(r,250))}return document.body.innerText.slice(-800)})()"
                         % json.dumps(P.home(w) + "/code/web")).get("value")
                if ok is not True:
                    P.shot(w, "out-no-folder-field")
                    raise Step(f"{w}: no folder field: {ok}")
                try:
                    P.click(w, "Check it", ms=8000)
                except Step:
                    P.shot(w, "out-no-check")
                    raise Step(f"{w}: no Check it: " + P.text(w)[-1200:])
                time.sleep(2)
            P.click(w, "Start in ~/code/web")
            P.confirm(w)
            P.see(w, "You drive", ms=60000)
            P.click(w, "Open")
            BL.send(P, w, prompt)
            P.see(w, "fake reply to: " + prompt, ms=30000)

        # carol's own live session, ended: on bob's Team it is web-claude, never "web"
        golive("carol", "Look at the web app", True)
        P.click("carol", "End session")
        P.click("carol", "End session", within="End this live session?")
        time.sleep(8)
        P.B("eval", "alice", js="location.reload()")
        time.sleep(4)
        golive("alice", "Fix the double render", True)
        for g in ("bob", "carol", "dana"):
            P.do(g, "click", text="Project", exact=True)
            P.click(g, "Join", ms=30000)
            time.sleep(2)
            if "fake reply to: Fix the double render" not in P.text(g):
                P.click(g, "Open", ms=15000)
            P.see(g, "fake reply to: Fix the double render", ms=30000)
        P.do("alice", "click", text="Session", exact=True)
        time.sleep(2)
        ends = P.B("eval", "alice", js="[...document.querySelectorAll('#ends .end[data-p]')].map(e=>[e.dataset.p,Math.round(e.getBoundingClientRect().top)])").get("value") or []
        tops = [t for _, t in ends]
        P.check("alice's Session: each of the four has a row of their own at the end of the braid",
                len(ends) == 4 and all(abs(a - b) >= 20 for i, a in enumerate(tops) for b in tops[i + 1:]), ends)
        P.shot("alice", "out-session-four")
        P.in_terminal("alice", "remove", "dana")
        time.sleep(8)
        ends = P.B("eval", "alice", js="[...document.querySelectorAll('#ends .end[data-p]')].map(e=>[e.dataset.p,Math.round(e.getBoundingClientRect().top),e.textContent])").get("value") or []
        byp = {p: t for p, t, _ in ends}
        P.check("alice's Session: dana, taken out, ends on her own row, never on bob's",
                "dana" in byp and "bob" in byp and abs(byp["dana"] - byp["bob"]) >= 20
                and not any("bobdana" in x for _, _, x in ends), ends)
        P.shot("alice", "out-session-dana-out")
        P.do("bob", "click", text="Team", exact=True)
        until(lambda: "out of acme" in P.text("bob"), 30)
        t = P.text("bob")
        P.check("bob's Team: carol's ended session is called web-claude, never by the project's name",
                "web-claude" in t and not re.search(r"\b(?<!all sessions )(in|works in) web(?![-\w])", t), t[:900])
        P.check("bob's Team: who took dana out and when, as a person says it",
                re.search(r"Their timeline ends where alice removed them\.", t) is not None and "at yesterday" not in t and "at today" not in t, t[:900])
        lab = P.B("eval", "bob", js="[...document.querySelectorAll('#team button,#team .lb,#team .tm-lb')].map(e=>e.getAttribute('aria-label')||'').filter(x=>/session/.test(x))").get("value") or []
        P.check("bob's Team: no session is labelled by its project", not any(re.search(r"session web(?![-\w])", x) for x in lab), lab)
        P.shot("bob", "out-team-bob")
        sl = P.B("eval", "bob", js="JSON.stringify(HUD.teamdraw.lanes({host:'alice',start:0,members:[{name:'alice',joined:0},{name:'carol',joined:10,left:20},{name:'dana',joined:30}],drive:[[0,'alice']]},new Set(['dana'])).at)").get("value")
        sl = json.loads(sl or "{}")
        P.check("Team lanes: one who came in after carol left never gets carol's slot", sl.get("carol") is not None and sl.get("carol") != sl.get("dana"), sl)
        P.do("alice", "click", text="Project", exact=True)
        time.sleep(3)
        t = P.text("alice")
        P.check("alice's Project day: nothing offers to write to dana, who is out", "Message dana" not in t, t[:1200])
        P.shot("alice", "out-project-alice")
        # a right for one session is named by that session
        v = P.B("eval", "alice", js="JSON.stringify(HUD.core.view().sessions.filter(s=>s.person==='alice'&&(s.live||s.hosted)).map(s=>[s.id,s.label]))").get("value")
        live = json.loads(v or "[]")
        if live:
            PR.window(P, "alice", PR.api(P, "alice", "grant", "bob", "drive", "web", 30, live[0][0]))
            P.B("eval", "alice", js="HUD.nav.place('rights')")
            time.sleep(3)
            t = P.text("alice").replace("\u2011", "-")
            P.check("Who may do what: a right for one session is named by its session's own name",
                    f"drive {live[0][1]}" in t and not re.search(r"drive web(?![-\w])", t), t[:900])
            P.shot("alice", "out-rights-alice")
        # what alice and bob wrote comes first in bob's panel
        P.B("eval", "alice", js="HUD.nav.place('team')")
        time.sleep(2)
        P.B("eval", "alice", js="HUD.screens.team.openPerson('bob')")
        # the field stands in what the two wrote, at its end
        P.fill("alice", None, "Tomorrow at nine I pair with you.", role="textbox", name="Message")
        P.click("alice", "Send to bob")
        time.sleep(3)
        P.B("eval", "alice", js="HUD.screens.team.openPerson('bob')")
        time.sleep(3)
        order = P.B("eval", "alice", js="(()=>{const hs=[...document.querySelectorAll('h2,h3,h4')].map(e=>e.textContent.trim());return hs})()").get("value") or []
        iy = next((i for i, x in enumerate(order) if x == "You and bob"), None)
        ic = next((i for i, x in enumerate(order) if x == "Machines"), None)
        P.check("alice's panel for bob: what the two wrote comes before his computers and rights",
                iy is not None and ic is not None and iy < ic, order)
        t = P.text("alice")
        P.check("the panel says once how bob's agents' messages are delivered", t.count("will now be") <= 1, t[-900:])
        P.shot("alice", "out-panel-bob")
    except Exception as e:
        P.check(f"part ran to the end ({type(e).__name__}: {e})", False, traceback.format_exc()[-1500:])
    finally:
        P.finish()
    return P


def part_open():
    """An invitation nobody has used is Huddle's to tell, not one page's: it is on Team after the page is read again, on
    bob's page too, never with its words, and one press takes it back for both. Then what waits while a panel is open."""
    P = Part("open", {"alice": "alice-laptop", "bob": "bob-xps"})
    try:
        page_story.team_cli(P)
        for w in ("alice", "bob"):
            P.open_huddle(w)
            P.do(w, "click", text="Team", exact=True)
        P.click("alice", "Invite someone")
        P.click("alice", "Generate four words")
        P.see("alice", "Pending invitations")
        words = P.do("alice", "eval", js="document.querySelector('#side9 .code9b.w').innerText").strip()
        P.do("alice", "eval", js="location.reload()")
        P.see("alice", "Nobody yet", ms=20000)
        P.see("alice", "Your invitation, until", ms=20000)
        P.check("after the page is read again the line with nobody on it is there, with its end",
                re.search(r"Nobody yet\s+Your invitation, until \w* ?\d\d:\d\d\.", P.text("alice")), P.text("alice")[-500:])
        P.do("bob", "eval", js="HUD.screens.team.refresh()")
        P.see("bob", "alice\u2019s invitation, until", ms=20000)
        told = P.do("bob", "eval", js="HUD.api.people().then(r=>JSON.stringify(r))") or ""
        seen = P.text("alice") + P.text("bob") + str(told)
        P.check("its words are on neither page, nor in what Huddle tells it", words and "until" in str(told) and words not in seen and words.replace("-", " ") not in seen, words)
        P.click("bob", "Nobody has come in yet", loose=True)
        P.click("bob", "Revoke alice\u2019s invitation", loose=True)
        gone = lambda w: until(lambda: "Nobody yet" not in P.text(w) and "Pending invitations" not in P.text(w), 20)
        P.check("bob takes it back at once, with no window, and it is gone from his page", gone("bob"), P.text("bob")[-600:])
        P.do("alice", "eval", js="HUD.screens.team.refresh()")
        P.check("... and from alice's", gone("alice"), P.text("alice")[-600:])
        said = P.do("bob", "eval", js=f"HUD.api.peekWords({json.dumps(words)}).then(r=>JSON.stringify(r),e=>String(e.message||e))")
        P.check("its words let nobody in any more", "expired" in str(said) or "error" in str(said).lower(), said)
        # what waits under an open panel is counted in "N more", never only covered; pressed, all of it stands beside the panel
        P.do("alice", "eval", js="""(()=>{const C=HUD.core,v=C.view;window.wait9=n=>{const w=Array.from({length:n},(_,i)=>({kind:'question',id:'under'+i,session:'',from:'alice/x',text:'q',at:Date.now()}));
          C.view=()=>({...v(),waiting:w});C.redraw()};return 1})()""")
        seen = """(()=>{const s=document.querySelector('#side9')?.getBoundingClientRect(),W=[...document.querySelectorAll('#team .tm-waits>.tm-wait')],
          free=e=>{const r=e.getBoundingClientRect();return getComputedStyle(e).visibility==='visible'&&(!s||innerWidth<900||r.right<=s.left+1)};
          return [W.filter(free).length,+(document.querySelector('#team .tm-wmore')?.innerText.match(/\\d+/)||[0])[0],W.filter(e=>!free(e)&&e.dataset.fy).length]})()"""
        P.do("alice", "eval", js="wait9(0)")
        own = P.do("alice", "eval", js="document.querySelectorAll('#team .tm-waits>.tm-wait').length")  # what the team itself asks
        for w, h in ((1440, 900), (1280, 640), (1000, 800)):
            P.do("alice", "size", width=w, height=h)
            for n in (1, 3, 6):
                P.do("alice", "eval", js=f"wait9({n - own})")
                P.click("alice", "Invite someone")
                time.sleep(0.8)
                a = P.do("alice", "eval", js=seen)
                b = [n, 0]
                if a[1]:
                    P.do("alice", "eval", js="document.querySelector('#team .tm-wmore button').click()")
                    time.sleep(0.6)
                    b = P.do("alice", "eval", js=seen)
                    P.do("alice", "eval", js="document.querySelector('#team .tm-wmore button').click()")
                P.check(f"{n} waiting, the panel open at {w}: each is in sight or counted, and a press shows them all",
                        a[0] + a[1] == n and not a[2] and b[0] == n, (a, b))
                P.do("alice", "press", key="Escape")
                time.sleep(0.4)
    except Exception as e:
        traceback.print_exc()
        P.check("the open part ran to its end", False, e)
    finally:
        P.finish()
    return P


PARTS = {"open": part_open, "computer": part_computer, "relay": part_relay, "nowindow": part_nowindow, "evening": part_evening, "five": part_five, "evening5": part_evening5,
         "night": part_night, "names": part_names, "small": part_small,
         "last": part_last, "out": part_out}


if __name__ == "__main__":
    a = sys.argv[1:] or ["story"]  # run bare, as every e2e script is: its checks
    if a[0] in PARTS:  # a part named alone, as the other page scripts take it
        a = ["story", *a]
    if a[0] == "world":  # a world of the last round, kept running in /tmp/rt-NAME (touch its stop file)
        import page_r_team as RT
        RT.WORLDS.update(WORLDS_LAST)
        RT.up(a[1])
        sys.exit(0)
    if a[0] not in ("up", "down", "look", "story"):
        sys.exit(__doc__)
    if a[0] == "up":
        P = up(a[1], a[2], history="--no-history" not in a)
        P.B.close()
    elif a[0] == "look":
        print(look(a[1], a[2], a[3], [int(x) for x in a[4].split(",")] if len(a) > 4 else (1440, 720, 400),
                   "--dark" in a, 2 if "--2x" in a else 1, place="computer" if "--computer" in a else "team",
                   clicks=[x[8:] for x in a if x.startswith("--click=")]))
    elif a[0] == "story":
        page_story.TOP = f"/tmp/ht-story-{os.getpid()}"
        print(f"Working folder (kept if a check fails): {page_story.TOP}", flush=True)
        want = a[1:] or list(PARTS)
        done = []
        def run(n):
            try:
                done.append(PARTS[n]())
            except Exception:
                traceback.print_exc()
        ths = [threading.Thread(target=run, args=(n,)) for n in want]
        for t in ths:
            t.start()
        for t in ths:
            t.join()
        bad = [f"{P.name}: {n}" for P in done for n, ok in P.results if not ok]
        print(f"{sum(len(P.results) for P in done) - len(bad)}/{sum(len(P.results) for P in done)} checks passed")
        if bad or len(done) < len(want):
            print("Failed:\n  " + "\n  ".join(bad))
            sys.exit(1)
        if os.environ.get("HUDDLE_E2E_KEEP") != "1":
            shutil.rmtree(page_story.TOP, ignore_errors=True)
    elif a[0] == "down":
        down(a[1])
