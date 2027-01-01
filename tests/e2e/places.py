"""Places (the giant-projects design) against real daemons: where each session worked, what is near whom, a folder's
own page and Find, in a project of many thousand files.

    python3 tests/e2e/places.py                 the main path: a world of 1,200 files and five people, the checks
                                                (the daemons' answers, and the page in a browser), under two minutes
    python3 tests/e2e/places.py --small         the unhappy paths: a small project of two people (places must not get in
                                                the way), bob on an older Huddle (HUDDLE_OLD_BIN, when given), then
                                                bob's computer offline, and nothing to find
    python3 tests/e2e/places.py --keep giant    the giant world (7,972 files, about 4,000 changes over nine days),
                                                print world.json and keep it until <dir>/stop exists

Worlds are made as page_day.py makes them: people each with a HOME and HUDDLE_HOME of their own, every session told by
its agent's hooks (`huddle hook`) and named through Huddle's MCP server, at the world's times (day_clock.c moves the
clock), nothing written into a store. The repository's files come from tests/e2e/places_giant.py (made-up names).
"""
import os, subprocess, sys, threading, time

T0 = time.time()


def mark(what):
    print(f"[{time.time() - T0:5.1f} s] {what}", flush=True)

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_day  # noqa: E402
from page_day import World, Session, Page, team, project, keep, finish  # noqa: E402
from page_story import Step, until  # noqa: E402
import places_giant as G  # noqa: E402

PEOPLE = {"alice": "mbp", "bob": "xps", "carol": "air", "dana": "nuc", "eli": "think"}


HOOKS = [0]


class Fast(Session):
    """A session whose long turns send their edits from eight hooks at once (the order inside a turn does not matter)."""

    def start(self):
        """The start hook, then the name as Huddle's MCP server registers it (the daemon's socket): the same request,
        without a server process per session."""
        self.W.hook(self.who, self.agent, "session-start", self._p("SessionStart", source="startup"))
        got = G.register(self.W, self.who, self.sid, self.name, self.cwd)
        if not got or '"error"' in got:
            raise Step(f"{self.who}/{self.name}: register: {got[:200]}")
        return self

    def edit(self, *files):
        HOOKS[0] += len(files)
        t = time.time()
        try:
            return self._edit(files)
        finally:
            COST["edit"] += time.time() - t

    def _edit(self, files):
        if len(files) < 40:
            return super().edit(*files)
        parts = [files[i::8] for i in range(8)]
        ts = [threading.Thread(target=Session.edit, args=(self, *p)) for p in parts]
        for t in ts:
            t.start()
        for t in ts:
            t.join()
        return self


def checkouts(W, n=None):
    paths = G.PATHS if n is None else G.PATHS[:: max(1, len(G.PATHS) // n)]
    G.PATHS[:] = paths
    for who in W.people:
        root = W.checkout(who, "web", files=("README.md",))
        G.tree(root)


COST = {"start": 0.0, "edit": 0.0}


def S(W, who, name, n=[0]):
    n[0] += 1
    t = time.time()
    s = Fast(W, who, "claude-code", f"pl-{who}-{n[0]}", "web", name).start()
    COST["start"] += time.time() - t
    return s


def world(W, size=None):
    team(W, list(PEOPLE))
    project(W, "alice", "web", ["acme/web"], [p for p in PEOPLE if p != "alice"])
    checkouts(W, size)
    mark("team, project and checkouts")
    p = lambda pre, k: G.pick(pre, k)
    limits = next((x for x in G.PATHS if x.startswith("services/ledger/rules/")), None) or p("services/ledger", 1)[0]
    # nine days ago: alice in the ledger (her files of the 14 days), carol in dashboards
    W.at(10, 5, day=-9)
    S(W, "alice", "ledger-caps").prompt("Cap the ledger's daily limits").edit(limits, *p("services/ledger/rules", 6)).stop().end()
    W.at(14, 20, day=-9)
    S(W, "carol", "dash-filters").prompt("Filters on dashboards").edit(*p("web/src/views/dashboards/components", 8)).stop().end()
    # three days ago: bob and dana; yesterday: alice's sweep through seer, eli in search
    W.at(9, 40, day=-3)
    S(W, "bob", "queue-retry").prompt("Retry in the queue").edit(*p("pkg/queue", 9)).stop().end()
    W.at(15, 0, day=-3)
    S(W, "dana", "search-ranking").prompt("Rank exact matches first").edit(*p("services/search", 7)).stop().end()
    W.at(11, 30, day=-1)
    S(W, "alice", "seer-content").prompt("What does this part of the code do?").stop().prompt(
        "Do the same change in every file under web/src/views/seer").edit(*p("web/src/views/seer", 140), *p("web/src/components/", 260)).stop().end()
    W.at(16, 10, day=-1)
    S(W, "eli", "ledger-audit").prompt("Audit the ledger rules").edit(
        *[x for x in p("services/ledger/rules", 6) if x != limits][:5], *p("services/audit", 6)).stop().end()
    # today
    small = [("bob", "inbox-styles", "web/src/views/inbox"), ("carol", "telemetry-names", "pkg/telemetry"),
             ("dana", "runbooks", "docs/runbooks"), ("eli", "forms-a11y", "web/src/components/forms"),
             ("bob", "notify-retry", "services/notify"), ("carol", "releases-list", "web/src/views/releases"),
             ("dana", "rpc-timeouts", "pkg/rpc"), ("eli", "profiling-flame", "web/src/views/profiling"),
             ("bob", "export-csv", "services/export"), ("carol", "traces-legend", "web/src/views/traces")]
    for i, (who, name, pre) in enumerate(small):
        W.at(7 + i // 2, 10 + 25 * (i % 2))
        S(W, who, name).prompt("Tidy up " + pre.rsplit("/", 1)[-1]).edit(*p(pre, 3 + i % 5)).stop().end()
    W.at(11, 40)
    S(W, "dana", "rename-build").prompt("Rename the build rule in every package").edit(
        *[x for x in G.PATHS if x.endswith("BUILD.bazel")], *p("pkg/", 900)).stop().end()
    W.at(12, 30)
    S(W, "carol", "dashboards-widgets").prompt("Move every dashboard widget to the new grid").edit(
        *p("web/src/views/dashboards", 150), *p("web/src/components/charts", 80)).stop().prompt(
        "And alerts and monitors").edit(*p("web/src/views/alerts", 100), *p("web/src/views/monitors", 90)).stop().end()
    W.at(13, 50)
    S(W, "eli", "spec-codemod").prompt("Move every component spec to the new helpers").edit(
        *[x for x in G.PATHS if x.startswith("web/src/components/") and x.endswith(".spec.tsx")]).stop().end()
    # open now: alice and bob in the ledger's rules (one same file), carol in inbox, dana in dashboards
    now = page_day.real_ms() - W.today
    hh, mm = divmod(now // 60000 - 50, 60)
    W.at(hh, mm)
    a = S(W, "alice", "ledger-limits").prompt("Per-account daily limits").edit(limits, *p("services/ledger/rules", 5)).stop()
    b = S(W, "bob", "ledger-rules").prompt("Rules read limits from config").edit(limits, *p("services/ledger/rules", 3)).stop()
    c = S(W, "carol", "inbox-filters").prompt("Saved filters in the inbox").edit(*p("web/src/views/inbox/components", 6)).stop()
    d = S(W, "dana", "dash-grid").prompt("Grid snapping").edit(*p("web/src/views/dashboards/components", 4)).stop()
    W.real_time()
    mark(f"the history told ({HOOKS[0]} edits; starts {COST['start']:.1f} s, edits {COST['edit']:.1f} s)")
    a.prompt("Add tests").edit(*p("services/ledger/tests/rules", 4)).stop()
    return {"limits": limits, "live": [a, b, c, d]}


# the files that stand open in a drawing of a session (parts.js, P9.outside): how many, and whose marks are off by more
# than 2 px from where the file's own minutes put them on the strand
DRAWN = """(async()=>{const d=await HUD.api.places('theirs',{session:'%s'}),root=document.querySelector('%s'),at=new Map;
for(const t of d.turns)t.files.forEach((p,i)=>at.set(p,[...(at.get(p)||[]),t.ats[i]]));
const s=(r=>(r.view||r).sessions)(await HUD.api.view({since:new Date().setHours(0,0,0,0)})).find(x=>x.id===d.id),t0=s.start,t1=Math.max(t0+6e4,s.end||Date.now());
const rows=[...root.querySelectorAll('.ou9r.in')],off=[];
for(const r of rows){const p=r.querySelector('.ou9f').title,w=r.querySelector('.ou9t').getBoundingClientRect().width,want=[...new Set(at.get(p))].sort((a,b)=>a-b).map(t=>(t-t0)/(t1-t0)*w),
 got=[...r.querySelectorAll('.tk9')].map(e=>parseFloat(e.style.left));if(want.length!==got.length||want.some((x,i)=>Math.abs(x-got[i])>2))off.push([p,want,got])}
const hit=root.querySelector('.ou9r.hit'),q=hit?.getBoundingClientRect();
return{files:rows.length,off:off.slice(0,3),hit:q&&q.top>0&&q.bottom<innerHeight?hit.querySelector('b').textContent.split('/').pop():null,wide:document.documentElement.scrollWidth<=innerWidth}})()"""


def check(W, info):
    pg = W.pages.get("alice") or Page(W, "alice")
    W.pages["alice"] = pg
    since = W.today
    v = until(lambda: (lambda v: v if any((s.get("near9") or {}).get("kind") == "same" for s in v["sessions"]) else None)(
        pg.get(f"/api/view?since={since}")["view"]), 60)
    if not v:
        raise Step("alice's view never says that bob's ledger-rules changes a file of hers today")
    if not v.get("busy", {}).get("projects", {}).get("web"):
        raise Step(f"web is not busy for alice: {v.get('busy')}")
    near = {s["label"]: (s.get("near9") or {}).get("kind") for s in v["sessions"] if s["person"] != "alice"}
    if near.get("ledger-rules") != "same":
        raise Step(f"near: {near}")
    if near.get("rename-build") or near.get("spec-codemod"):
        raise Step(f"a sweep is near alice: {near}")
    f = pg.get("/api/find?q=rules")
    if not any(x["dir"].endswith("ledger/rules") for g in f["folders"] for x in g["folders"]):
        raise Step(f"Find 'rules' has no ledger/rules folder: {f['folders']}")
    fo = pg.get(f"/api/folder?repo=acme/web&dir=services/ledger/rules&since={since}")
    here = sorted(x["who"] for x in fo["today"] if x["live"])
    if here != ["alice", "bob"]:
        raise Step(f"the ledger/rules page says open here now: {here}")
    if not fo["past"] or not any(x["who"] != "alice" for x in fo["past"]):
        raise Step(f"Before today on the folder page lists only alice's: {fo['past']}")
    big = next(s for s in v["sessions"] if s["label"] == "rename-build")
    th = pg.get(f"/api/theirs?session={big['id']}&since={since}")
    n = len({p for t in th["turns"] for p in t["files"]})
    if n <= 40:
        raise Step(f"rename-build holds {n} files here")
    print(f"near {near}; find folders {[g['word'] for g in f['folders']]}; ledger/rules open {here}, "
          f"{len(fo['past'])} before today; rename-build {n} files", flush=True)
    mark("the answers checked")
    specs = [{"name": "places-day-1440", "w": 1440, "h": 900, "dark": 0, "js": "", "eval": page_day.LOOK},
             {"name": "places-find-1440", "w": 1440, "h": 900, "dark": 0,
              "js": "document.querySelector('#find9')?.click();setTimeout(()=>{const i=document.querySelector('#find9f');if(i){i.value='rules';i.dispatchEvent(new Event('input',{bubbles:true}))}},300)",
              "eval": "(()=>({wide:document.documentElement.scrollWidth<=innerWidth,text:document.body.innerText.slice(0,400)}))()"},
             {"name": "places-folder-720", "w": 720, "h": 900, "dark": 1,
              "js": "HUD.parts.openFolder('acme/web','services/ledger/rules')",
              "eval": "(()=>({wide:document.documentElement.scrollWidth<=innerWidth,text:document.body.innerText.slice(0,400)}))()"}]
    # a teammate's session, on a place of its own and on the session's page: one drawing, each file's marks where it changed
    held = max((f for t in th["turns"] for f in t["files"]), key=lambda f: f.startswith("pkg/queue/"))
    specs += [{"name": f"places-theirs-{w}", "w": w, "h": 900, "dark": 0,
               "js": f"HUD.parts.openTheirs({{id:{big['id']!r}}},{held!r})", "eval": DRAWN % (big["id"], "#p9")} for w in (1440, 720)]
    specs += [{"name": "places-session-1440", "w": 1440, "h": 900, "dark": 0,
               "js": f"HUD.nav.session({big['id']!r});setTimeout(()=>{{const b=document.querySelector('#map .ou9f[aria-expanded=false]');b?.click()}},900)",
               "eval": DRAWN % (big["id"], "#map")}]
    got = page_day.browser(W, "alice", specs)
    for name, g in got.items():
        if "files" in g and (g["files"] < 2 or g["off"]):
            raise Step(f"{name}: a file's marks do not stand where it changed: {g}")
        if name.startswith("places-theirs") and g["hit"] != held.rsplit("/", 1)[-1]:
            raise Step(f"{name}: the file it was opened for is not shown: {g}")
        if not g.get("wide", True):
            raise Step(f"{name}: the page is wider than the window")
        if g.get("hits"):
            raise Step(f"{name}: these overlap: {g['hits']}")
    if "rules" not in got["places-find-1440"]["text"]:
        raise Step("Find shows nothing for 'rules': " + got["places-find-1440"]["text"])
    if "Active here now" not in got["places-folder-720"]["text"]:
        raise Step("the folder page at 720 does not say who is open here now: " + got["places-folder-720"]["text"])
    print("browser:", ", ".join(got), flush=True)



OLD = os.environ.get("HUDDLE_OLD_BIN")


class Mixed(World):
    """bob runs an older Huddle (OLD), alice this one: his daemon, hooks and command line are the old program's."""

    def _as(self, who, f, *a, **kw):
        if who != "bob" or not OLD:
            return f(who, *a, **kw)
        was = page_day.BIN, page_day.page_story.BIN
        page_day.BIN = page_day.page_story.BIN = OLD
        try:
            return f(who, *a, **kw)
        finally:
            page_day.BIN, page_day.page_story.BIN = was

    def cli(self, who, *args, **kw):
        if who == "bob" and OLD:
            r = subprocess.run([OLD, *args], env=self.env(who), capture_output=True, text=True,
                               timeout=kw.get("timeout", 180), stdin=subprocess.DEVNULL)
            return (r.stdout + r.stderr).strip()
        return super().cli(who, *args, **kw)

    def hook(self, who, *a, **kw):
        return self._as(who, super().hook, *a, **kw)

    def in_terminal(self, who, *a, **kw):
        return self._as(who, super().in_terminal, *a, **kw)

    def in_session(self, who, *a, **kw):
        return self._as(who, super().in_session, *a, **kw)


def small(W):
    team(W, ["alice", "bob"])
    project(W, "alice", "web", ["acme/web"], ["bob"])
    files = ["src/lib.rs", "src/pay.rs", "src/split.rs", "src/round.rs", "docs/notes.md", "Cargo.toml"]
    for who in W.people:
        W.checkout(who, "web", files=files)
    W.at(15, 0, day=-1)
    Fast(W, "bob", "claude-code", "sm-bob-1", "web", "round-cents").start().prompt("Round the last cent").edit(
        "src/round.rs").stop().end()
    W.at(9, 30)
    Fast(W, "bob", "claude-code", "sm-bob-2", "web", "split-even").start().prompt("Split evenly").edit(
        "src/split.rs", "src/pay.rs").stop().end()
    W.real_time()
    a = S(W, "alice", "pay-fees").prompt("Fees on payments").edit("src/pay.rs", "src/lib.rs").stop()
    mark("the small history told")
    pg = W.pages["alice"] = Page(W, "alice")
    since = W.today
    v = until(lambda: (lambda v: v if any(s["person"] == "bob" for s in v["sessions"]) else None)(
        pg.get(f"/api/view?since={since}")["view"]), 60)
    if not v:
        raise Step("alice's view never shows bob's session" + (" (bob on the older Huddle)" if OLD else ""))
    if v.get("busy", {}).get("on"):
        raise Step(f"a project of two people is busy: {v.get('busy')}")
    near = {s["label"]: (s.get("near9") or {}).get("kind") for s in v["sessions"] if s["person"] == "bob"}
    if near.get("split-even") != "same":
        raise Step(f"bob's split-even changed src/pay.rs as alice's pay-fees does, but near says {near}")
    f = pg.get("/api/find?q=zzqx")
    if f["folders"] or f["files"] or f["sessions"]:
        raise Step(f"Find for nothing found something: {f}")
    fo = pg.get(f"/api/folder?repo=acme/web&dir=nowhere/at/all&since={since}")
    if fo.get("today") or fo.get("past") or fo.get("exists"):
        raise Step(f"a folder nobody touched has a page full of work: {fo}")
    print(f"small: busy {v['busy']['on']}; near {near}; nothing found for zzqx; an untouched folder is empty", flush=True)
    specs = [{"name": "small-day-1440", "w": 1440, "h": 900, "dark": 0, "js": "",
              "eval": "(()=>({find:!!document.querySelector('#find9'),fold:/more sessions? today/.test(document.body.innerText),near:(document.body.innerText.match(/Same file as your/g)||[]).length}))()"}]
    got = page_day.browser(W, "alice", specs)["small-day-1440"]
    if got["find"] or got["fold"] or got["near"] > 1:
        raise Step(f"places get in the way on a small project: {got}")
    # bob's computer goes away: alice's page says since when, and what it holds of him stays
    W.cli("bob", "stop")
    v = until(lambda: (lambda v: v if v.get("held", {}).get("away") else None)(
        pg.get(f"/api/view?since={since}")["view"]), 60)
    if not v:
        raise Step("bob's computer stopped, and alice's view never says it is away")
    near2 = {s["label"]: (s.get("near9") or {}).get("kind") for s in v["sessions"] if s["person"] == "bob"}
    if near2.get("split-even") != "same":
        raise Step(f"with bob away, what alice holds of him is gone: {near2}")
    got = page_day.browser(W, "alice", [dict(specs[0], name="small-away-720", w=720, dark=1)])["small-away-720"]
    print(f"away: {v['held']['away']}; near still {near2}; at 720 dark {got}", flush=True)
    mark("the small project checked")


if __name__ == "__main__":
    args = sys.argv[1:]
    W = (Mixed if args[:1] == ["--small"] else World)("places", PEOPLE if args[:1] != ["--small"] else
                                                     {"alice": "mbp", "bob": "xps"})
    try:
        if args[:1] == ["--keep"]:
            world(W)
            keep(W)
        elif args[:1] == ["--small"]:
            small(W)
        else:
            check(W, world(W, size=1200))
    except Step as e:
        print("STEP FAILED:", e, flush=True)
        if args[:1] == ["--keep"]:
            keep(W)
        sys.exit(1)
    finally:
        finish(W)
