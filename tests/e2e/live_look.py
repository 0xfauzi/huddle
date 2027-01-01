"""A live session kept open, to look at and use as each person in it: alice hosts, bob, carol and dana are guests.

    HUDDLE_PAGE_FILES=$PWD/src/web python3 tests/e2e/live_look.py [port] [bob,carol,dana] [--empty] [--wheel]

With --wheel nobody writes together: one drives, and asks for the wheel (a Huddle that is older).
Real daemons, the real page in Chromium, the stand-in for Claude Code. What a prompt makes the stand-in do is written in
BOOK below and not in the prompt, so the pages read as a real session's. Once it says `ready on PORT`, send it Python and
it answers with what the last expression gives, or what went wrong:

    curl -s --noproxy '*' --data-binary @- http://127.0.0.1:9500/ <<<'shot("alice","start","all")'

P is page_story's Part (P.click, P.fill, P.confirm, ...); js(who, code) runs code on that person's page; say(who, text)
writes and sends; shot(who, name) is a picture at 1440, "all" for the sizes of docs/look.md, light and dark;
jumps(who, act) says what moved while act() ran, and how long the page took to change after it; film(name, act) puts every frame after a press on a sheet, for each person;
stop() ends it.
"""
import ast, http.server, json, os, sys, time, traceback

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S, page_back_live as L
from page_story import until

MACHINES = {"alice": "mbp", "bob": "xps", "carol": "nuc", "dana": "air"}
RETRY = '''import time

def fetch(url, tries=5):
    """Calls the service again when it fails, a little later each time."""
    for n in range(tries):
        try:
            return call(url)
        except Timeout:
            time.sleep(min(2 ** n, 30))
    raise GaveUp(url, tries)
'''
# prompt (its first words) -> lines for the stand-in (src/fakeclaude.rs)
BOOK = {
    "Read src/fetch.py": "WRITE: fetch() in src/fetch.py calls the service up to five times and waits 1, 2, 4, 8 and 16 "
                         "seconds between them.\\n\\nTwo things to know:\\n\\n- it waits once more after the last try, for nothing\\n- it "
                         "retries only on a timeout, so a 503 is raised at once\\n\\n```python\\nexcept Timeout:\\n    "
                         "time.sleep(min(2 ** n, 30))\\nraise GaveUp(url, tries)\\n```",
    "Fix the last wait": "RUN: sed -i 's/time.sleep(min/n + 1 < tries and time.sleep(min/' src/fetch.py && printf 'def test_no_wait():\\n    pass\\n' > tests/test_fetch.py\n"
                         "WRITE: The last try no longer waits. I added a test for it in tests/test_fetch.py.",
    "Also retry on a 503": "RUN: printf 'RETRY_ON = (Timeout, Unavailable)\\n' >> src/fetch.py && printf '\\n## Retries\\n\\nTimeouts and 503s.\\n' >> README.md\n"
                           "WRITE: A 503 is retried as a timeout is. README.md says so.",
    "Run the whole test suite": "SLEEP: 2500\nHOLD: suite\nWRITE: 212 tests passed.",
    "Clean the build": "RUN: rm -rf build/cache && git status --short\nWRITE: The build folder is clean.",
    "Which limit": "ASK: Which limit should a retry stop at?|30 seconds|2 minutes|No limit\nWRITE: Done: retries stop at the limit you chose.",
    "Move the tests": "RUN: " + " && ".join(f"git mv -k tests/unit/test_{n}.py tests/{n}/test_{n}.py" for n in
                      ("fetch", "retry", "limits", "auth", "billing", "ledger", "export", "report", "cache", "queue", "mail", "users"))
                      + "\nWRITE: The tests stand beside what they test.",
    "Explain backoff": "WRITE: " + " ".join(["Each try waits twice as long as the one before, so that a service that is down is not asked "
                       "more often the longer it is down. A little chance is added to each wait, so that many callers do not come back at "
                       "the same moment."] * 6),
}


class Part(S.Part):
    def make_fakes(self):
        S.Part.make_fakes(self)
        path = os.path.join(self.fake, "claude")
        src = S.text_of(path)
        json.dump(BOOK, open(os.path.join(self.fake, "book.json"), "w"))
        # Between Huddle and the stand-in: a prompt found in BOOK gets the lines that say what to do.
        between = '''
rd, wr = os.pipe()
if os.fork() == 0:
    os.close(rd); os.dup2(os.open(os.devnull, os.O_WRONLY), 1)
    book = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "book.json")))
    for l in sys.stdin:
        try:
            v = json.loads(l)
            c = v["message"]["content"] if v.get("type") == "user" else None
            for k, d in book.items() if c else ():
                if isinstance(c, str) and k in c: v["message"]["content"] = c.replace(k, d + "\\n" + k); break
                if isinstance(c, list) and any(k in b.get("text", "") for b in c):
                    for b in c: b["text"] = b["text"].replace(k, "\\n" + d + "\\n" + k)
                    break
            l = json.dumps(v) + "\\n"
        except ValueError:
            pass
        os.write(wr, l.encode())
    os._exit(0)
os.close(wr); os.dup2(rd, 0); os.close(rd)
'''
        at = src.rindex("os.execv(")
        with open(path, "w") as f:
            f.write(src[:at] + between + src[at:])


def js(who, code):
    r = P.B("eval", who, js=code)
    return r.get("value") if r.get("ok") else r


def say(who, text, suggest=False):
    P.do(who, "eval", js="document.querySelector('#msg').focus()")
    js(who, "(()=>{const t=document.querySelector('#msg');t.value=%s;t.dispatchEvent(new Event('input',{bubbles:true}))})()" % json.dumps(text))
    time.sleep(0.1)
    js(who, "document.querySelector('#send').click()")


def let(name):
    open(os.path.join(HOLDS, name), "w").close()


def shot(who, name, sizes="1440", wait=0.7):
    out = []
    for w, h in ((1440, 900), (1280, 640), (720, 900)) if sizes == "all" else ((int(sizes.split("x")[0]), int((sizes + "x900").split("x")[1])),):
        for dark in (False, True) if sizes == "all" else (False,):
            P.B("size", who, width=w, height=h)
            P.B("dark", who, dark=dark)
            time.sleep(wait)
            p = os.path.join(S.SHOTS, f"{name}-{who}-{w}{'-dark' if dark else ''}.png")
            os.makedirs(S.SHOTS, exist_ok=True)
            P.B("shot", who, path=p)
            out.append(p)
    P.B("size", who, width=1440, height=900)
    P.B("dark", who, dark=False)
    return out


SPOTS = """window.spots9=()=>{const o={};for(const e of document.querySelectorAll('button,a,h1,h2,h3,input,textarea,svg,p,li,b')){
const r=e.getBoundingClientRect();if(!r.width||!e.checkVisibility())continue;
const k=e.dataset.k||(e.getAttribute('aria-label')||e.textContent||e.tagName).trim().slice(0,50)+' '+e.tagName;if(!(k in o))o[k]=[Math.round(r.x),Math.round(r.y)]}return o};
window.was9=window.spots9();window.t9=0;window.first9=null;
addEventListener('pointerdown',()=>{t9=t9||performance.now()},{capture:true,once:true});
addEventListener('keydown',()=>{t9=t9||performance.now()},{capture:true,once:true});
window.mo9?.disconnect();window.mo9=new MutationObserver(()=>{if(t9&&first9==null)first9=Math.round(performance.now()-t9)});
mo9.observe(document.body,{childList:true,subtree:true,attributes:true,characterData:true});1"""


def jumps(who, act, ms=1000):
    js(who, SPOTS)
    act()
    time.sleep(ms / 1000)
    return js(who, """(()=>{const a=was9,b=spots9(),o={};for(const k in a)if(b[k]&&Math.hypot(b[k][0]-a[k][0],b[k][1]-a[k][1])>1)o[k]=[a[k],b[k]];
return {first:first9,moved:o}})()""")


def film(name, act, ms=1200, who=("alice", "bob"), **kw):
    """Every frame on each one's page from the press on, one sheet a person; `clip` [x, y, width, height] looks at a part."""
    for w in who:
        P.do(w, "filmon")
    time.sleep(0.25)
    js(who[0], "(()=>{window.press9=null;for(const t of ['pointerdown','keydown'])addEventListener(t,()=>{window.press9??=Date.now()},{capture:true,once:true})})()")
    t = time.time() * 1000
    act()
    time.sleep(ms / 1000)
    t = js(who[0], "window.press9") or t
    return {w: P.do(w, "filmoff", t0=t, path=os.path.join(S.SHOTS, f"{name}-{w}.png"), **kw) for w in who}


def log(who):
    return [x for x in (P.B("log", who).get("value") or {}).get("log", [])]


def stop():
    global going
    going = False


going = True


def build(guests, empty):
    link = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json"))["link"]
    for g in guests:
        P.cli(g, "join", link, "--as", g, "--no-setup")
    until(lambda: P.cli("alice", "team").count("direct ") + P.cli("alice", "team").count("relay ") >= len(guests), 60)
    for x, y in [p for g in guests for p in (("alice", g), (g, "alice"))]:
        P.in_terminal(x, "verify", y)
    P.cli("alice", "setup", "--no-service")
    code = S.checkout(P, "alice")
    sh = lambda c: S.subprocess.run(["sh", "-c", c], cwd=code, check=True, capture_output=True)
    os.makedirs(os.path.join(code, "tests"))
    open(os.path.join(code, "src", "fetch.py"), "w").write(RETRY)
    open(os.path.join(code, "README.md"), "w").write("# api\n\nCalls the service.\n")
    sh("rm src/lib.rs; git add -A; git -c user.name=a -c user.email=a@a commit -qm start")
    P.cli("alice", "project", "create", "api", "--repo", "acme/api")
    for g in guests:
        P.cli("alice", "project", "add", "api", g)
        until(lambda: "api" in P.cli(g, "project"), 30)
        print(P.in_terminal("alice", "grant", g, "watch-full", "--project", "api", "--for", "8h")[-120:], flush=True)
    P.open_huddle("alice")
    P.click("alice", "Start a session", ms=30000)
    P.click("alice", "a folder")
    P.fill("alice", "Another folder, as its full path", code)
    P.click("alice", "Check it")
    P.click("alice", "Start in ~/code/api")
    P.confirm("alice")
    P.see("alice", "You drive", ms=60000)
    P.click("alice", "Open")
    if empty:
        return
    say("alice", "Read src/fetch.py and say what it does when the service is down")
    until(lambda: "a 503 is raised" in P.text("alice"), 40)
    for g in guests:
        P.open_huddle(g)
        P.click(g, "Join", ms=30000)
        P.click(g, "Open", ms=30000)
        P.see(g, "a 503 is raised", ms=30000)


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a[0] != "-"]
    port = int(args[0]) if args else 9500
    guests = args[1].split(",") if len(args) > 1 else ["bob", "carol", "dana"]
    P = Part("look", {w: MACHINES[w] for w in ["alice"] + guests}, write="--wheel" not in sys.argv)
    HOLDS = os.path.join(P.D, "holds")
    os.makedirs(HOLDS)
    P.extra = {"alice": {"HUDDLE_FAKE_HOLD_DIR": HOLDS}}
    try:
        build(guests, "--empty" in sys.argv)
    except Exception:
        traceback.print_exc()
        for w in P.opened:
            print(w, P.text(w)[:1500], shot(w, "failed"), flush=True)

    class H(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            src = self.rfile.read(int(self.headers["Content-Length"])).decode()
            try:
                t = ast.parse(src)
                last = ast.Expression(t.body.pop().value) if t.body and isinstance(t.body[-1], ast.Expr) else None
                exec(compile(t, "<sent>", "exec"), globals())
                v = eval(compile(last, "<sent>", "eval"), globals()) if last else None
                out = v if isinstance(v, str) else json.dumps(v, indent=1, ensure_ascii=False, default=str)
            except Exception:
                out = traceback.format_exc()[-3500:]
            b = (out + "\n").encode()
            self.send_response(200)
            self.send_header("Content-Length", str(len(b)))
            self.end_headers()
            self.wfile.write(b)

        def log_message(self, *a):
            pass

    srv = http.server.HTTPServer(("127.0.0.1", port), H)
    print(f"ready on {port}; pictures in {S.SHOTS}", flush=True)
    while going:
        srv.handle_request()
    P.finish()
