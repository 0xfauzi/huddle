"""The project day as drawn (design/r-day): one clock that ends at now, against real daemons, clicked through.

    cargo build && python3 tests/e2e/page_r_day.py                 the story, each world in turn
    python3 tests/e2e/page_r_day.py --keep busy|quiet               build a world, print where it is, keep it

The worlds are page_day.py's, made the same way (hooks, `huddle send`, the MCP server, the approval gate, a live
session started from the page and joined from two other computers), with what the drawing needs on top:
- busy: storefront holds all three repositories and all five people, so its day has 18 sessions; every running
  agent works in turns (its hooks every two minutes while it works, quiet between), each says what it is doing
  (`huddle status`), and dan's computer goes offline at the end, so dan is away.
- quiet: docs (nothing today, bob worked in it yesterday and last week), tools (one session of a few minutes) and
  site (nothing ever).

Then alice's page: every state the design draws, at 1440, 720 and 400, light and dark, its pictures (scale 2) in
HUDDLE_DAY_PICS, and the checks the design bar asks (no text over text, no sideways scroll, targets, the first wait
above the fold).
"""
import hashlib, json, os, re, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_day as PDY  # noqa: E402
from page_day import DAY, MIN, Session, World  # noqa: E402
from page_story import BIN, ROOT, Part, Step, until  # noqa: E402

PICS = os.environ.get("HUDDLE_DAY_PICS") or os.path.join(os.environ.get("TMPDIR", "/tmp"), "r-day-pics")

# What each of the busy day's agents says it is doing, as an agent says it with `huddle status`.
DOING = {
    "rate-limit": "Add a rate limit to the public API.",
    "invoice-pdf": "Render invoices as PDF.",
    "cart-totals": "Fix how the cart adds up its totals.",
    "tax-rates": "Tax rates per region.",
    "checkout-flow": "Make checkout one page.",
    "auth-tokens": "Rotate the signing keys.",
    "a11y-pass": "Labels and focus on every button.",
    "refunds": "Refunds keep their tax.",
    "deploy-fix": "Make the deploy script stop at the first error.",
    "schema-review": "Review the users schema.",
    "img-lazy": "Lazy load product images.",
    "migrations": "Write the migration for the users table.",
    "checkout-tests": "Tests for the checkout.",
    "ledger-export": "Export the ledger as CSV.",
    "currency": "Show prices in the visitor\u2019s currency.",
}
READ = {"claude-code": ("Read", "file_path"), "codex": ("read_file", "path"), "gemini": ("read_file", "absolute_path"),
        "opencode": ("read", "filePath"), "cursor": ("read_file", "target_file"), "copilot": ("view", "path")}
OPEN = {}  # the sessions that run now, by id


def _h(*k):
    return int(hashlib.sha256(" ".join(map(str, k)).encode()).hexdigest()[:8], 16)


def rhythm(sid, t):
    """How many things the agent of `sid` does in the two minutes from `t`: it works in turns of 4 to 30 minutes,
    harder in some than in others, and is quiet 6 to 40 minutes between."""
    m, i, start = (t - PDY.midnight(t)) // MIN + _h(sid) % 97, 0, 0
    # the turns of this session, one after another, each its own length
    while True:
        h = _h(sid, i)
        on, off = 4 + h % 27, 6 + (h >> 8) % 35
        if m < start + on + off:
            break
        start += on + off
        i += 1
    return 0 if m >= start + on else 1 + (_h(sid, i, "hard") % 3 if (h >> 16) % 3 else 0)


def patch():
    """page_day's world, with what the drawing needs."""
    orig_project, orig_start, orig_end, orig_at = PDY.project, Session.start, Session.end, World.at

    def project(W, owner, name, repos, people):
        if name == "storefront":
            repos, people = ["acme/web", "acme/api", "acme/billing"], ["bob", "carol", "dan", "eve"]
        return orig_project(W, owner, name, repos, people)

    def start(self):
        orig_start(self)
        if self.name in DOING:
            self.W.in_session(self.who, self.agent, self.sid, "status", DOING[self.name], cwd=self.cwd)
        if self.W.now() >= self.W.today:
            OPEN[self.sid] = self
        return self

    def end(self):
        OPEN.pop(self.sid, None)
        return orig_end(self)

    orig_shift = World.set_shift
    ticking = []

    def work_until(self, target):
        """Between two moments of the day, the agents that run work in turns."""
        if ticking or not OPEN or self.now() < self.today:
            return
        ticking.append(1)
        try:
            t = self.now() + 2 * MIN
            while t < min(target, PDY.real_ms()) - MIN:
                busy = [(s, rhythm(s.sid, t)) for s in OPEN.values() if s.W is self]  # this world's sessions
                busy = [(s, n) for s, n in busy if n]
                if busy:
                    orig_shift(self, t - PDY.real_ms())
                    ps = []
                    for s, n in busy:
                        tool, key = READ[s.agent]
                        for _ in range(n):
                            ps.append(self.hook(s.who, s.agent, "post-tool-use", s._p(
                                "PostToolUse", tool_name=tool, tool_input={key: os.path.join(s.cwd, "src/lib.rs")}),
                                wait=False))
                    for p in ps:
                        p.wait(60)
                t += 2 * MIN
        finally:
            ticking.clear()

    def set_shift(self, s):
        if self.begun and s > self.shift + 3 * MIN:
            work_until(self, PDY.real_ms() + s)
        return orig_shift(self, s)

    PDY.project, Session.start, Session.end, World.set_shift = project, start, end, set_shift

    # bob and carol join alice's live session at 15:00 and 16:00, as she lets them watch, and stay in it while their
    # `huddle join-session` runs (its input kept open). page_day joins them again at the end: they are in already.
    import types
    sp = types.ModuleType("subprocess")
    sp.__dict__.update(subprocess.__dict__)
    joined = set()

    class Popen(subprocess.Popen):
        def __init__(self, args, *a, **k):
            if isinstance(args, list) and "join-session" in args:
                k["stdin"] = subprocess.PIPE
                who = k.get("env", {}).get("USER")
                if who in joined:
                    args = ["true"]
                joined.add(who)
            super().__init__(args, *a, **k)
    sp.Popen = Popen
    PDY.subprocess = sp
    orig_window = PDY.Page.window
    granted = set()

    def window(self, reply):
        # the grant page_day gives again at the end is given already
        if isinstance(reply, dict) and reply.get("granted_again"):
            return {"state": "confirmed"}
        return orig_window(self, reply)
    PDY.Page.window = window
    orig_post = PDY.Page.post

    def post(self, path, obj):
        if path == "/api/grant" and obj.get("right") == "watch-full" and obj.get("to") in granted:
            return {"granted_again": True}
        return orig_post(self, path, obj)
    PDY.Page.post = post

    def join(W, g):
        page = W.pages["alice"]
        live = until(lambda: next((s for s in page.get(f"/api/view?since={W.today}")["view"]["sessions"]
                                   if s.get("live") and s["person"] == "alice"), None), 30)
        if not live:
            raise Step("alice's live session is not in her view")
        page.window(page.post("/api/grant", {"to": g, "right": "watch-full", "project": "storefront", "minutes": 480}))
        granted.add(g)
        W.bg.append(sp.Popen([BIN, "join-session", "--json", f"alice/{live.get('label') or live['id']}"],
                             env=W.env(g), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))

    orig_at = World.at

    def at(self, hh, mm=0, day=0):
        orig_at(self, hh, mm, day)
        if day == 0 and self.name == "busy":
            # within the longest right (8 hours) of now, so that both are still in at the end
            t = time.localtime(PDY.real_ms() / 1000)
            late = t.tm_hour * 60 + t.tm_min - 7 * 60
            for g, when in (("bob", max(15 * 60, late)), ("carol", max(16 * 60, late + 30))):
                if hh * 60 + mm >= when and g not in granted and "alice" in self.pages:
                    join(self, g)
    World.at = at
    return join, granted



def busy_world():
    W = World("busy", PDY.BUSY)
    B = PDY.busy(W)
    for g in ("bob", "carol"):  # late at night the day had no later moment for them to join: they join now
        if g not in GUESTS[1]:
            GUESTS[0](W, g)
    # Two sessions that run now change one file: alice's migration and dan's schema review. And alice's agent writes
    # to bob's, which bob's takes.
    B["ali_mig"].edit("schema/orders.sql")
    print(B["ali_mig"].send("bob/deploy-fix", "The migration adds users.email_idx: run it before the deploy."))
    B["bob_dep"].mcp.call(9, "tools/call", {"name": "check_inbox", "arguments": {}})
    PDY.busy_waits(W, B)
    # A session of alice's that ran this morning, with the page's own words: alice writes to carol's agent.
    # dan's computer goes offline: his MCP server (it would start his Huddle again) and then his Huddle stop.
    until(lambda: any(w["kind"] == "held" for w in W.pages["alice"].get("/api/view?since=0")["view"]["waiting"]), 30)
    m = getattr(B["dan_sch"], "mcp", None)
    if m:
        m.kill()
    W.cli("dan", "stop", timeout=60)
    return W


def quiet_world():
    W = World("quiet", {"alice": "mbp", "bob": "xps"})
    PDY.quiet(W)
    PDY.project(W, "alice", "site", ["acme/site"], ["bob"])
    return W


# ---------------------------------------------------------------- the page

# The design bar's checks, in the page: text over text or over a strand, sideways scroll, contrast, targets, more
# than one filled button, and the first answer above the fold on a 1440 by 900 window.
MEASURE = r"""(W)=>{const out=[],root=document.querySelector('#proj');if(!root||root.hidden)return['no project day'];
const sc=document.querySelector('#scroll');if(sc.scrollWidth>sc.clientWidth+1||document.documentElement.scrollWidth>innerWidth+1)out.push('sideways scroll '+sc.scrollWidth);
const boxes=[],tw=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
while(tw.nextNode()){const n=tw.currentNode;if(!n.textContent.trim())continue;const e=n.parentElement;if(e.closest('.pd-tw,.pd-sand,.sr,[hidden],aside')||getComputedStyle(e).visibility==='hidden')continue;
 const rg=document.createRange();rg.selectNodeContents(n);for(const q of rg.getClientRects())if(q.width>1)boxes.push({q,t:n.textContent.trim().slice(0,24),e})}
const ov=(a,b,m=1)=>a.left<b.right-m&&b.left<a.right-m&&a.top<b.bottom-m&&b.top<a.bottom-m;
for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++)if(boxes[i].e!==boxes[j].e&&!(boxes[i].e.closest('h2,p,q,small')&&boxes[i].e.closest('h2,p,q,small')===boxes[j].e.closest('h2,p,q,small'))&&ov(boxes[i].q,boxes[j].q,2))out.push('text over text: "'+boxes[i].t+'" / "'+boxes[j].t+'"');
const svg=root.querySelector('.pd-s');if(svg){for(const pth of svg.querySelectorAll('path,line,circle,rect')){if((pth.getAttribute('style')||'').includes('var(--bg)')||pth.classList.contains('tm-now'))continue;
 let pts=[];if(pth.tagName==='path'&&pth.getTotalLength){const L=pth.getTotalLength();for(let s=0;s<=L;s+=3)pts.push(pth.getPointAtLength(s))}else{const bb=pth.getBBox();pts.push({x:bb.x+bb.width/2,y:bb.y+bb.height/2})}
 const m=pth.getScreenCTM();for(const pt of pts){const x=m.a*pt.x+m.e,y=m.d*pt.y+m.f;const hit=boxes.find(bx=>x>bx.q.left+1&&x<bx.q.right-1&&y>bx.q.top+2&&y<bx.q.bottom-2);if(hit){out.push('strand over text: "'+hit.t+'"');break}}}}
const lum=c=>{const m=c.match(/[\d.]+/g).map(Number);const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};return .2126*f(m[0])+.7152*f(m[1])+.0722*f(m[2])};
const bg=lum(getComputedStyle(document.body).backgroundColor),seen=new Set();
for(const bx of boxes){const cs=getComputedStyle(bx.e);if(bx.e.closest('.k:not(.o)'))continue;const L=lum(cs.color),cr=(Math.max(L,bg)+.05)/(Math.min(L,bg)+.05);if(cr<4.5&&!seen.has(cs.color)){seen.add(cs.color);out.push('contrast '+cr.toFixed(2)+' "'+bx.t+'"')}}
const min=W<560?44:24;for(const e of root.querySelectorAll('button, a, textarea, input')){if(e.closest('aside'))continue;const q=e.getBoundingClientRect();if(q.width&&q.height+.5<min)out.push('target '+Math.round(q.height)+'px "'+e.textContent.trim().slice(0,20)+'"')}
const filled=[...root.querySelectorAll('.k:not(.o)')].filter(e=>e.offsetParent&&!e.closest('aside'));if(filled.length>1)out.push('filled buttons '+filled.length);
return[...new Set(out)]}"""
FOLD = """(()=>{const w=document.querySelector('#proj .pd-wait .k');return w?Math.round(w.getBoundingClientRect().bottom):null})()"""


class Story:
    """alice's page, one browser page, every state the design draws."""

    def __init__(self, W, who="alice"):
        self.W, self.who = W, who
        os.makedirs(PICS, exist_ok=True)
        f = os.path.join(W.D, f"opened-{who}")
        subprocess.run([BIN, "page", "--app"], env=W.env(who), capture_output=True, timeout=120, stdin=subprocess.DEVNULL)
        files = until(lambda: open(f).read().split() if os.path.exists(f) else None, 30)
        o = W.B("open", who, file=files[-1], width=1440, height=900, scale=2)
        if not o.get("ok"):
            raise Step(f"the page did not open: {o}")
        W.opened[who] = True
        self.size(1440)

    def size(self, w, h=None, dark=False):
        self.W.do(self.who, "size", width=w, height=h or (860 if w < 600 else 900))
        self.W.do(self.who, "dark", dark=dark)
        time.sleep(0.9)

    def ev(self, js):
        return self.W.B("eval", self.who, js=js).get("value")

    def pic(self, name, full=False):
        """A picture of what the page shows (scale 2), the whole page when `full`."""
        path = os.path.join(PICS, f"r-day-{name}.png")
        # the pointer rests where it last clicked; the picture shows the screen without a row followed
        self.ev("document.querySelector('#proj .pd-stage')?.dispatchEvent(new MouseEvent('mouseleave'))")
        if full:
            vp = self.ev("[innerWidth,innerHeight]")
            h = self.ev("(()=>{const e=document.querySelector('#scroll');return e.scrollHeight+innerHeight-e.clientHeight})()")
            self.W.do(self.who, "size", width=vp[0], height=min(int(h), 9000))
            time.sleep(1)
            self.W.B("shot", self.who, path=path)
            self.W.do(self.who, "size", width=vp[0], height=vp[1])
            time.sleep(0.6)
        else:
            self.W.B("shot", self.who, path=path)
        return path

    def measure(self, name):
        w = self.ev("innerWidth")
        bad = self.ev(f"({MEASURE})({w})") or []
        self.W.check(f"{name} at {w}: no text over text or strands, no sideways scroll, contrast, targets, one filled "
                     "button", not bad, bad)

    def widths(self, name, full=False, dark=True):
        """The state at 1440 (and dark), 720 and 400, each measured and pictured."""
        for w, d in ((1440, False), (1440, True), (720, False), (400, False)):
            if d and not dark:
                continue
            self.size(w, dark=d)
            self.measure(name + (" dark" if d else ""))
            self.pic(f"{name}-{w}{'-dark' if d else ''}", full=full and w != 1440 or full == "all")
        self.size(1440)

    def project(self, name):
        self.W.click(self.who, name, loose=True)
        self.W.see(self.who, "Today")
        time.sleep(1.2)

    def window(self, cancel=False, allow=False):
        """The person reads Huddle's window and types the code the page shows. An approval's window asks to allow
        or refuse first."""
        code = self.W.code_shown(self.who)
        self.W.check("the page shows the code for Huddle's window", code, self.W.text(self.who)[:600])
        if not allow:
            return code, self.W.answer_window(self.who, code, cancel=cancel)
        text = self.W.window_text(self.who)
        os.remove(os.path.join(self.W.hh(self.who), "confirm-text"))
        part = os.path.join(self.W.hh(self.who), "confirm-answer.part")
        with open(part, "w") as f:
            f.write(f"allow\n{code}\n")
        os.replace(part, os.path.join(self.W.hh(self.who), "confirm-answer"))
        return code, text


def story_busy(W):
    S = Story(W)
    say = lambda: W.text("alice")
    S.project("storefront")
    t = say()
    W.check("busy: the lede says what waits first", "Three things wait for you." in t, t[:400])
    W.check("busy: who is on what (the live session, collisions) and who is away",
            "bob and carol are in web with you" in t and "dan has been away since" in t, t[:600])
    W.check("busy: the collision is named", re.search(r"both change [\w./-]+", t), t[:600])
    fold = S.ev(FOLD)
    W.check("busy: the first answer is above the fold at 1440 by 900", fold and fold <= 900, fold)
    S.widths("busy", full=True)
    S.size(400, dark=True)
    S.pic("busy-400-dark-full", full=True)
    S.size(1440)
    W.says_true("alice", "the project day")

    # what waits, answered: the held message read, then passed on through Huddle's window
    W.click("alice", "Read it")
    W.see("alice", "has not seen it")
    S.widths("held-read", dark=False)
    W.click("alice", "Pass it on")
    _, text = S.window()
    W.check("the window says what passing on does", text and "migrations" in text, text)
    W.see("alice", "You passed it on at")
    S.widths("held-passed", dark=False)

    # the question: an answer typed, sent through the window
    W.fill("alice", "Your answer", "Keep it a week; drop it in 0044.")
    S.pic("answer-1440")
    W.click("alice", "Answer")
    S.window()
    W.see("alice", "You answered at")
    S.widths("answered", dark=False)

    # bob's git push: refusing begun and taken back, then the window, then yes
    W.click("alice", "Refuse")
    W.see("alice", "It does not run. The note goes with the refusal.")
    S.widths("refusing", dark=False)
    W.click("alice", "Keep it waiting", role="button")
    W.click("alice", "Open the window")
    W.see("alice", "Type this code")
    S.widths("approve-code", dark=False)
    _, text = S.window(allow=True)
    W.check("the approval's window shows the call", text and "git push origin deploy-fix" in text, text)
    W.see("alice", "You said yes at")
    S.widths("approve-done", dark=False)
    t = say()
    W.check("nothing waits now: the lede says so", "wait for you" not in t.split("Before today")[0], t[:400])

    # writing to a teammate's session
    W.click("alice", "Write to bob\u2019s Claude")
    W.fill("alice", "Write to bob\u2019s Claude", "The email index is in 0043 now; run the migration before the deploy.")
    S.widths("write", dark=False)
    W.click("alice", "Send")
    W.do("alice", "see", re="Given to bob’s Claude at|Sent at", ms=20000)
    S.widths("write-sent", dark=False)

    # a new session: the folders, the window, and its strand at now
    W.click("alice", "~/code/", loose=True)
    W.do("alice", "wait", js="!!document.querySelector('#proj .pd-folders')")
    S.widths("new-folders", dark=False)
    W.do("alice", "press", key="Escape")
    W.check("Escape closes the folders", not S.ev("!!document.querySelector('#proj .pd-folders')"))
    W.click("alice", "Start it")
    W.see("alice", "Type this code")
    S.widths("new-code", dark=False)
    S.window()
    W.check("the new session shows at now", until(lambda: "Nothing asked yet." in say(), 60), say()[:800])
    S.widths("new-started", dark=False)

    # the other projects, and Escape closes what is open
    for name in ("platform", "billing"):
        S.project(name)
        S.measure(name)
        S.pic(f"{name}-1440")
    S.project("storefront")
    W.click("alice", "People and rules")
    S.pic("people-1440")
    W.click("alice", "Close")
    return S


def story_late(W, S):
    """A request nobody answers: when its time runs out, it was refused, and the page says so."""
    print(W.in_terminal("bob", "gate", "set", "platform", "command:git push", "--approver", "alice", "--wait", "1m"))
    gp_cwd = os.path.join(W.home("bob"), "code", "api")
    p = subprocess.Popen([BIN, "gate-hook", "claude-code"], env=W.env("bob"), stdin=subprocess.PIPE,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, cwd=gp_cwd, text=True)
    p.stdin.write(json.dumps({"session_id": "t-bob-dep", "cwd": gp_cwd, "hook_event_name": "PreToolUse",
                              "tool_name": "Bash", "tool_use_id": "toolu_late",
                              "tool_input": {"command": "git push origin deploy-fix --tags"}}))
    p.stdin.close()
    W.bg.append(p)
    W.see("alice", "git push origin deploy-fix --tags", ms=30000)
    W.see("alice", "so it was refused", ms=120000)
    S.widths("late", dark=False)


def story_quiet(W):
    S = Story(W)
    S.project("docs")
    t = W.text("alice")
    W.check("quiet: nothing ran today, and it says what came before", "Nothing ran in docs today" in t or "Yesterday" in t,
            t[:600])
    S.widths("quiet", full="all")
    S.project("tools")
    S.widths("one")
    S.project("site")
    S.widths("fresh")
    W.says_true("alice", "the quiet days")


def story_claude():
    """The main path once with the real Claude Code: alice works with it in her terminal; on bob's page the project day
    draws her session as running, with its turns, and bob writes to it from there; her Claude Code gets it."""
    import page_messages as PM
    P = Part("rday-claude", {"alice": "mbp", "bob": "xps"})
    cc = None
    try:
        PM.scene(P, hold=False, agents=False)
        cc = PM.RealClaude(P, "alice", os.path.join(P.home("alice"), "code", "api"))
        cc.start()
        out = cc.type("Reply with the single word: pineapple", wait="pineapple")
        P.check("the real Claude Code answers alice in her terminal", "pineapple" in out.lower().split("single word")[-1],
                out[-600:])
        S = Story(P, "bob")
        S.project("api")
        ok = until(lambda: "alice\u2019s, since" in P.text("bob") or None, 40)
        P.check("bob's project day draws alice's Claude Code session, running", ok, P.text("bob")[:1500])
        P.click("bob", "Write to alice\u2019s Claude")
        ask = "Please answer me with Huddle's send_message: say only the word mango."
        P.fill("bob", "Write to alice\u2019s Claude", ask)
        P.click("bob", "Send")
        P.see("bob", re="Given to alice\u2019s Claude at|Sent at", ms=30000)
        def answered():
            v = PM.api(P, "bob", "view(0)")
            return v if any("mango" in x["text"].lower() for x in v.get("view", {}).get("shown") or []) else None
        got = until(answered, 60)
        if not got:  # it reads between turns; nudge the terminal once if it has not woken
            cc.type("Check your Huddle inbox and do what it asks.", wait="mango", secs=90)
            got = until(answered, 40)
        P.check("alice's Claude Code got what bob wrote from the day, and answered him", got, cc.screen()[-800:])
        time.sleep(1.5)
        S.pic("real-claude-1440")
        S.size(400)
        S.pic("real-claude-400")
        P.says_true("bob", "the day with the real Claude Code")
    except Step as e:
        P.check("the real Claude Code part ran to its end", False, e)
    finally:
        if cc:
            cc.close()
        P.finish()
    return P


def run(name, build, story):
    W = None
    try:
        W = build()
        S = story(W)
        if name == "busy":
            story_late(W, S)
    except Step as e:
        print("STEP FAILED:", name, e, flush=True)
        if W:
            W.check(f"{name}: the story ran to its end", False, e)
    finally:
        if W:
            PDY.finish(W)
    return W


if __name__ == "__main__":
    GUESTS = patch()
    args = sys.argv[1:]
    if args[:1] == ["--keep"]:
        W = None
        try:
            W = busy_world() if args[1] == "busy" else quiet_world()
        except Step as e:
            print("STEP FAILED:", e, flush=True)
        finally:
            if W:
                PDY.keep(W)
                PDY.finish(W)
    elif args[:1] == ["claude"]:
        P = story_claude()
        bad = [n for n, ok in P.results if not ok]
        print(f"{len(P.results)} checks, {len(bad)} failed", flush=True)
        sys.exit(1 if bad else 0)
    else:
        parts = [("busy", busy_world, story_busy), ("quiet", quiet_world, story_quiet)]
        Ws = [run(*p) for p in parts if not args or p[0] in args]
        bad = [n for W in Ws if W for n, ok in W.results if not ok]
        print(f"{sum(len(W.results) for W in Ws if W)} checks, {len(bad)} failed", flush=True)
        sys.exit(1 if bad or None in Ws else 0)
