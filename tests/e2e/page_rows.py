"""The rows of an exchange with an agent, beside the day: alice on mbp, bob on xps, real daemons and a real browser.

    build && clean python3 tests/e2e/page_rows.py

- Six messages to one agent, each as far as the others: how far is said once, under the last, and for how many it holds;
  a reader that cannot see the page still hears it at each.
- The line of a thread goes with its rows while they glide to their place: at no frame are its ends off its dots.
- What is held, opened a second time, is there at once.
- What can be done about a sentence is a button with its icon, never an underlined word: the rule for what is held, and
  comparing words.
Pictures go to HUDDLE_E2E_SHOTS."""
import os, re, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
from page_story import checkout, team_cli, until
from page_messages import Agent, api

T0 = time.time()
ULID = re.compile(r"\b[0-9A-HJKMNP-TV-Z]{26}\b")
# each frame for a second, once it is drawn (what the page itself does in a frame may come after what is asked here): how far the ends of the threads' lines are from the dots as they are on the screen
WATCH = """(()=>{window.__far=[];const t0=performance.now();const f=()=>{setTimeout(g);if(performance.now()-t0<1000)requestAnimationFrame(f)},g=()=>{let far=0,mv=0;for(const li of document.querySelectorAll('#side .th9')){
 const p=li.querySelector(':scope>svg.br9 path');if(!p)continue;const o=p.ownerSVGElement.getBoundingClientRect();
 if(li.getAnimations({subtree:true}).some(a=>a.glide))mv=1;
 const ends=[...p.getAttribute('d').matchAll(/C[^H]*? ([-\\d.]+) ([-\\d.]+)H([-\\d.]+)/g)].map(m=>o.top+ +m[2]);
 const d=[...li.querySelectorAll('.a9 i.dt9')].map(x=>{const r=x.getBoundingClientRect();return r.top+r.height/2});
 for(const y of d)far=Math.max(far,Math.min(...ends.map(e=>Math.abs(e-y))))}
 window.__far.push([Math.round(performance.now()-t0),+far.toFixed(1),mv])};requestAnimationFrame(f);return 1})()"""


def looks(P, who, name):
    for w, hgt in ((1440, 900), (1280, 640), (720, 900)):
        P.B("size", who, width=w, height=hgt)
        for dark in (False, True):
            P.B("dark", who, dark=dark)
            time.sleep(0.5)
            P.shot(who, f"{name}-{w}{'-dark' if dark else ''}")
    P.B("size", who, width=1440, height=900)
    P.B("dark", who, dark=False)


def body(P, agents):
    js = lambda who, code: P.do(who, "eval", js=code)
    team_cli(P)
    for w in ("alice", "bob"):
        P.cli(w, "setup", "--no-service")
    ca, cb = checkout(P, "alice"), checkout(P, "bob")
    P.cli("alice", "project", "create", "api", "--repo", "acme/api")
    P.cli("alice", "project", "add", "api", "bob")
    until(lambda: "api" in P.cli("bob", "project"), 30)
    a1, b1 = Agent(P, "alice", ca), Agent(P, "bob", cb)
    agents += [a1, b1]
    a1.prompt("Make the parser faster")
    b1.prompt("Fix the flaky login test")
    until(lambda: P.cli("alice", "who", "--all").count("claude") >= 2, 30)
    A, B = "alice/api-claude", "bob/api-claude"
    P.open_huddle("alice")
    P.open_huddle("bob")

    def send(ag, to, text, reply=None):
        out = ag.tool("send_message", to=to, message=text, **({"reply_to": reply} if reply else {}))
        ids = ULID.findall(out)
        if not ids:
            raise S.Step(f"not sent: {out}")
        return ids[0]

    def side():
        js("alice", "HUD.nav.project('api');1")
        until(lambda: js("alice", "!!HUD.core.view()?.sessions?.find(s=>s.person==='bob')"), 30)
        js("alice", "(()=>{const s=HUD.core.view().sessions.find(s=>s.person==='bob'&&s.label==='api-claude');HUD.core.openSide({talk:s.id});return 1})()")
        return until(lambda: js("alice", "document.querySelector('#side .talk')?.innerText||''"), 15) or ""

    ids = [send(a1, B, t) for t in ("Is the flaky login test yours?", "Which branch has the retry fix?", "Does the lexer still copy?",
                                    "Is the clock mocked?", "Can I rebase on yours?", "Who reviews the parser?")]
    side()
    said = until(lambda: (lambda r: r if r and len(r) == 6 else None)(js("alice", """[...document.querySelectorAll('#side ol.mx9>li')].map(li=>{
      const w=li.querySelector('.mx9w');return{seen:w&&w.getBoundingClientRect().width>2?w.innerText:'',heard:w?.textContent||''}})""")), 15)
    P.check("six messages, one thing to say of them: it is said once, under the last, and for how many",
            said and [bool(x["seen"]) for x in said] == [False] * 5 + [True] and "The same for the five above." in said[5]["seen"], said)
    P.check("and is heard at each", said and all(x["heard"] for x in said), said)
    looks(P, "alice", "six")

    send(b1, A, "Yes, mine. It fails when the clock moves.", ids[0])
    send(b1, A, "retry-fix-2, rebased this morning.", ids[1])
    send(b1, A, "Second look: retry-fix-3 is the newer one.", ids[1])
    send(b1, A, "No, since Monday it does not.", ids[2])
    until(lambda: (js("alice", "document.querySelectorAll('#side .th9').length") or 0) >= 3, 20)
    time.sleep(1.5)
    js("alice", WATCH)
    P.click("alice", "Show both replies")
    time.sleep(1.3)
    F = js("alice", "window.__far")
    moving = [f for f in F if f[2]]
    print("  the line off its dots, [ms, px, rows moving]:", [f for f in F if f[1] >= 3][:30], "frames:", len(F), "moving:", len(moving))
    P.check("the thread's line goes with its rows: never 3 px off a dot", moving and max(f[1] for f in F) < 3, F)
    P.shot("alice", "thread")

    api(P, "bob", "inbound('alice','hold')")
    for w in ("the lexer", "the clock", "the cache", "the tests"):
        send(a1, B, f"Please look at {w}.")
    js("bob", "HUD.nav.place('team');1")
    P.click("bob", "Read them")
    P.see("bob", "Your agents haven\u2019t seen these yet")
    b = js("bob", "(()=>{const b=document.querySelector('.mh9 .mh9s button');return b&&[b.innerText,b.className]})()")
    P.check("the rule for what is held is changed by a button with its icon", b and b[0] == "Change it" and "ka9" in b[1], b)
    looks(P, "bob", "held")
    # opened again, it is drawn at once from what it knew, before it has read again
    js("bob", "document.querySelector('#shut9').click();1")
    P.see("bob", "Four messages from alice")
    P.check("opened again, all four stand there at once", js("bob", "HUD.screens.write.openHeld();HUD.screens.write.heldPanel({}).querySelectorAll('.mr9b[aria-pressed=true]').length") == 4)


if __name__ == "__main__":
    P, agents = S.Part("rows", {"alice": "mbp", "bob": "xps"}), []
    P.delivers("alice", "bob")
    try:
        body(P, agents)
    except Exception as e:
        P.check("the part went on to its end", False, repr(e)[:1500])
        P.shot("alice", "failed")
    finally:
        for a in agents:
            a.close()
        P.finish()
    bad = [n for n, ok in P.results if not ok]
    print(f"{len(P.results) - len(bad)} of {len(P.results)} checks hold, in {time.time() - T0:.0f}s")
    sys.exit(1 if bad else 0)
