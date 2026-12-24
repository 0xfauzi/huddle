"""The first minutes, drawn as they come true (start.js, first.js), against real daemons: see page_story.py for how
a part runs.

    cargo build && python3 tests/e2e/page_r-first.py [part ...]

- story: alice opens Huddle for the first time and starts acme with a relay on her computer; she connects Claude
  Code through Huddle's window and copies the link. bob opens Huddle, pastes it and joins. Both compare the twelve
  words; bob connects his Claude Code; alice makes the project api with bob in it, starts a live session in it, and
  lets bob join; bob joins it. At every step the page says what is now true and draws it on the minutes since Huddle
  first opened, with one next step; on bob's page the same, from his side.
- fails: what can go wrong before a team: not a link, a name taken, an old link, four words used, a computer in
  another team, no one online; the window cancelled; words that do not match.

FIRST_SHOTS=folder: every state is also shot at 1440, 720 and 400 wide, light and dark, at twice the pixels.
"""
import json, os, re, shutil, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
from page_story import Part, Step, until, checkout

ALL = os.environ.get("FIRST_SHOTS")

# No text over a strand or over other text, no sideways scroll, every press at least 24 px (44 at 400), and the step's
# main button above the fold.
MEASURE = r"""(()=>{const sec=document.querySelector('#start');if(!sec)return{none:true};const out={over:[],small:[],scroll:document.documentElement.scrollWidth>innerWidth+1};
 const ink=[];for(const p of sec.querySelectorAll('svg path,svg line,svg circle')){const st=getComputedStyle(p);if(p.dataset.noink||st.opacity==='0')continue;const m=p.getScreenCTM();
  if(p.tagName==='path'){const L=p.getTotalLength(),w=parseFloat(st.strokeWidth)||1;for(let i=0;i<=L;i+=3){const q=p.getPointAtLength(i);ink.push([m.a*q.x+m.e,m.d*q.y+m.f,w/2])}}}
 const texts=[];const tw=document.createTreeWalker(sec,NodeFilter.SHOW_TEXT);let n;while(n=tw.nextNode()){if(!n.textContent.trim()||n.parentElement.closest('.sr,svg'))continue;const r=document.createRange();r.selectNodeContents(n);for(const b of r.getClientRects())if(b.width>1)texts.push([n.textContent.trim().slice(0,30),b])}
 for(const[t,b]of texts)if(ink.some(([x,y,w])=>x+w>b.left+1&&x-w<b.right-1&&y+w>b.top+3&&y-w<b.bottom-3))out.over.push(t);
 for(let i=0;i<texts.length;i++)for(let j=i+1;j<texts.length;j++){const a=texts[i][1],b=texts[j][1];if(a.left<b.right-1&&a.right>b.left+1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>0.35*Math.min(a.height,b.height)&&texts[i][0]!==texts[j][0])out.over.push(texts[i][0]+' / '+texts[j][0])}
 const min=innerWidth<=480?44:24;for(const b of sec.querySelectorAll('button,input,a')){const r=b.getBoundingClientRect();if(r.width&&(r.height<min-0.5&&!(innerWidth<=480&&r.height>=24&&b.classList.contains('lnk')))&&b.offsetParent)out.small.push((b.innerText||b.getAttribute('aria-label')||'').slice(0,30)+' '+Math.round(r.height))}
 const rgb=c=>{const m=c.match(/[\d.]+/g).map(Number);return m},lum=([r,g,b])=>{const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};return .2126*f(r)+.7152*f(g)+.0722*f(b)};
 const bgOf=e=>{for(let n=e;n;n=n.parentElement){const c=getComputedStyle(n).backgroundColor;const v=rgb(c);if(v.length<4||v[3]>0)return v}return[255,255,255]};
 out.contrast=[];const seen=new Set();for(const[t,b]of texts){};for(const n of sec.querySelectorAll('*')){if(seen.has(n)||!n.childNodes.length||![...n.childNodes].some(c=>c.nodeType===3&&c.textContent.trim()))continue;if(n.closest('.sr,svg,[disabled],[aria-disabled=true]'))continue;seen.add(n);const st=getComputedStyle(n);if(st.visibility==='hidden'||+st.opacity===0)continue;
  const fg=rgb(st.color),bg=bgOf(n),a=lum(fg),c=lum(bg),r=(Math.max(a,c)+.05)/(Math.min(a,c)+.05),big=parseFloat(st.fontSize)>=24||parseFloat(st.fontSize)>=18.66&&+st.fontWeight>=700;if(r<(big?3:4.5))out.contrast.push(n.textContent.trim().slice(0,24)+' '+r.toFixed(2))}
 const k=sec.querySelector('.f1step .k:not([disabled]),.f1flow .k:not([disabled]),.f1step .wc,.f1flow .wc');out.fold=k?k.getBoundingClientRect().bottom<=innerHeight:null;return out})()"""


def open2(P, who, width=1440, height=900):
    """`huddle page --app`, as open_huddle does, at twice the pixels when every picture is wanted."""
    f = os.path.join(P.D, f"opened-{who}")
    before = len(S.text_of(f).split())
    subprocess.run([S.BIN, "page", "--app"], env=P.env(who), capture_output=True, text=True, timeout=120,
                   stdin=subprocess.DEVNULL)
    files = until(lambda: S.text_of(f).split()[before:] or None, 30) or []
    if not files:
        raise RuntimeError(f"no page was opened for {who}")
    o = P.B("open", who, file=files[-1], width=width, height=height, scale=2 if ALL else 1)
    if not o.get("ok"):
        raise RuntimeError(f"the page did not open for {who}: {o}")
    P.opened[who] = True


def state(P, who, k):
    """The page shows step k: what it draws keeps the rules; shot, and at every width and both themes if asked."""
    got = until(lambda: P.do(who, "eval", js="HUD.screens.start&&document.querySelector('#start.f1')?HUD.first&&(window.__k=document.querySelector('#start').dataset.k):null") == k, 20)
    real = P.do(who, "eval", js="document.querySelector('#start')?.dataset.k||null")
    P.check(f"{who}: the page shows {k}", got, f"{real}\n{P.text(who)[:900]}")
    time.sleep(0.9)  # the motion of a new step ends
    m = P.do(who, "eval", js=MEASURE)
    P.check(f"{who}: {k}: no words over a strand or words, no sideways scroll, presses big enough, the step above the fold",
            not m.get("none") and not m["over"] and not m["scroll"] and not m["small"] and not m["contrast"] and m["fold"] is not False, m)
    P.says_true(who, k)
    P.shot(who, k)
    if ALL:
        os.makedirs(ALL, exist_ok=True)
        for dark in (False, True):
            P.do(who, "dark", dark=dark)
            for w in (1440, 720, 400):
                P.do(who, "size", width=w, height=900)
                time.sleep(0.5)
                m = P.do(who, "eval", js=MEASURE)
                if m.get("over") or m.get("scroll") or m.get("small") or m.get("contrast") or (w == 1440 and m.get("fold") is False):
                    P.check(f"{who}: {k} at {w}{' dark' if dark else ''} keeps the rules", False, m)
                P.do(who, "shot", path=os.path.join(ALL, f"{k}-{w}{'-dark' if dark else ''}.png"))
        P.do(who, "dark", dark=False)
        P.do(who, "size", width=1440, height=900)
        time.sleep(0.4)


REAL_CLAUDE = os.environ.get("HUDDLE_REAL_CLAUDE") or shutil.which("claude") or (
    "/opt/node22/bin/claude" if os.path.exists("/opt/node22/bin/claude") else None)


def real_claude(P):
    """The real Claude Code in place of the stand-in (its smallest model, each person's own home), with what lets it
    reach its model and nothing of the session that runs this test (as page_loose.py does)."""
    keep = {k: os.environ[k] for k in ("HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy", "NO_PROXY", "no_proxy",
                                       "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE") if k in os.environ}
    keep.update({k: v for k, v in os.environ.items() if k.startswith("ANTHROPIC_")})
    drop = sorted(k for k in os.environ if k != "CLAUDE_CONFIG_DIR" and re.match(
        r"(CLAUDE|CCR_|SESSION_INGRESS|DOCUMENTS_MCP|AI_AGENT|GLOBAL_AGENT|JAVA_TOOL|PLAYWRIGHT|npm_config)", k))
    # the smallest model for turns only: on `claude mcp add` it would land in the MCP entry Huddle writes
    run = ("env " + " ".join(f"-u {k}" for k in drop) + " " + " ".join(f"{k}='{v}'" for k, v in keep.items())
           + f" PATH='{os.path.dirname(os.path.realpath(REAL_CLAUDE))}:{os.path.dirname(REAL_CLAUDE)}:'\"$PATH\""
           + f" '{REAL_CLAUDE}' \"$@\"")
    with open(os.path.join(P.fake, "claude"), "w") as f:
        f.write(f"#!/bin/sh\ncase \"$1\" in mcp|config|--version|-v) exec {run};; esac\nexec {run} --model haiku\n")
    os.chmod(os.path.join(P.fake, "claude"), 0o755)


def part_claude():
    """The story with the real Claude Code: the session alice starts from the first minutes is the real one, and
    bob, once joined, sees its answer. Real model turns: only with HUDDLE_REAL_CLAUDE_OK=1."""
    if not REAL_CLAUDE or os.environ.get("HUDDLE_REAL_CLAUDE_OK") != "1":
        print("SKIP: claude: set HUDDLE_REAL_CLAUDE_OK=1 to run the real Claude Code", flush=True)
        return Part("claude", {})
    return part_story(real=True)


def part_story(real=False):
    P = Part("claude" if real else "first", {"alice": "mbp", "bob": "xps"})
    global state
    if real:
        real_claude(P)
        state = lambda P, who, k: P.check(f"{who}: the page shows {k}", until(lambda: P.do(who, "eval", js="document.querySelector('#start')?.dataset.k") == k, 30), P.text(who)[:600])
    try:
        code = checkout(P, "alice")
        open2(P, "alice")
        P.see("alice", "Nobody else is here yet.")
        state(P, "alice", "first")
        P.see("alice", "Your name. Teammates see it.")
        P.fill("alice", "Your name", "alice")
        P.click("alice", "Start a team", loose=True)
        state(P, "alice", "name-empty")
        P.fill("alice", "Team name", "acme team!")
        state(P, "alice", "name-bad")
        P.fill("alice", "Team name", "acme")
        state(P, "alice", "name")
        P.click("alice", "Next")
        P.see("alice", "How acme connects.")
        state(P, "alice", "relay")
        P.click("alice", "One of our computers", loose=True)
        P.fill("alice", "The address teammates reach it at", f"127.0.0.1:{3400 + os.getpid() % 400}")
        state(P, "alice", "relay-here")
        P.click("alice", "Start acme")
        P.see("alice", "acme has started.", ms=60000)
        state(P, "alice", "started")
        P.click("alice", "Connect Claude Code")
        P.code_shown("alice")
        state(P, "alice", "agents-code")
        w = P.confirm("alice")
        P.check("Huddle's window says what connecting writes", "Claude Code" in w, w)
        P.see("alice", "Claude Code is connected.", ms=30000)
        state(P, "alice", "link")
        P.click("alice", "Copy the link")
        link = P.do("alice", "clipboard")
        P.check("the team link is copied", (link or "").startswith("hd1-"), link)
        state(P, "alice", "waiting")

        open2(P, "bob")
        P.see("bob", "Nobody else is here yet.")
        P.fill("bob", "Your name", "bob")
        P.click("bob", "Join a team", loose=True)
        state(P, "bob", "b-paste")
        P.fill("bob", "Team link or four words", link)
        P.see("bob", "The link is for acme.")
        state(P, "bob", "b-read")
        P.click("bob", "Join acme as bob")
        P.see("bob", "You are in acme.", ms=60000)
        state(P, "bob", "b-joined")
        P.see("alice", "bob is in acme.", ms=30000)
        state(P, "alice", "arrived")

        # ---- the twelve words, on both sides ----
        P.click("bob", "Compare words with alice")
        P.see("bob", "They all match")
        state(P, "bob", "b-compare")
        words_b = P.do("bob", "eval", js="[...document.querySelectorAll('[aria-label=\"The twelve words\"] li')].map(e=>e.textContent)")
        P.click("bob", "They all match")
        P.code_shown("bob")
        state(P, "bob", "b-compare-code")
        w = P.confirm("bob")
        P.check("bob's window shows the same twelve words", words_b and all(x in w for x in words_b), f"{words_b}\n{w}")
        P.see("bob", "You and alice compared words.", ms=30000)
        state(P, "bob", "b-compared")
        P.click("bob", "Connect Claude Code")
        P.confirm("bob")
        P.see("bob", "Claude Code is connected.", ms=30000)
        state(P, "bob", "b-agents-done")

        P.click("alice", "Compare words with bob")
        P.see("alice", "They all match")
        words_a = P.do("alice", "eval", js="[...document.querySelectorAll('[aria-label=\"The twelve words\"] li')].map(e=>e.textContent)")
        P.check("alice reads the same twelve words as bob", words_a == words_b, f"{words_a} {words_b}")
        state(P, "alice", "compare")
        P.click("alice", "They all match")
        P.code_shown("alice")
        state(P, "alice", "compare-code")
        P.confirm("alice")
        P.see("alice", "You and bob compared words.", ms=30000)
        state(P, "alice", "compared")

        # ---- the first project ----
        P.click("alice", "Make a project with bob")
        state(P, "alice", "project-name")
        P.fill("alice", "Project name", "api")
        # a repository seen here before is offered first: the real Claude Code may have reported one; take another
        another = """(()=>{const b=[...document.querySelectorAll('button.pick')].find(b=>/^NAME:/.test(b.getAttribute('aria-label')||''));if(!b)return false;b.click();const o=[...document.querySelectorAll('.opts9 button')].find(o=>o.textContent==='another');o&&o.click();return!!o})()"""
        P.do("alice", "eval", js=another.replace("NAME", "Repository"))
        P.fill("alice", "Repository, as owner/name", "acme/api")
        P.click("alice", "Make api")
        P.code_shown("alice")
        state(P, "alice", "project-code")
        w = P.confirm("alice")
        P.check("making the project with bob goes through Huddle's window, which names bob", "bob" in w, w)
        P.see("alice", "You and bob share api.", ms=30000)
        state(P, "alice", "project-made")
        P.see("bob", "alice added you to api.", ms=30000)
        state(P, "bob", "b-added")

        # ---- the first session, live, and bob in it ----
        P.do("alice", "eval", js=another.replace("NAME", "Folder"))
        if P.do("alice", "count", role="textbox", name="The folder, as its full path"):
            P.fill("alice", "The folder, as its full path", code)
        P.click("alice", "Start it")
        P.code_shown("alice")
        state(P, "alice", "session-code")
        w = P.confirm("alice")
        P.check("a new session goes through Huddle's window, which names the folder", "code/api" in w, w)
        P.see("alice", "Your session is live.", ms=40000)
        state(P, "alice", "session-let")
        P.see("bob", "alice started a session in api.", ms=40000)
        state(P, "bob", "b-session-wait")
        P.click("alice", "Let bob join")
        P.code_shown("alice")
        state(P, "alice", "session-let-code")
        w = P.confirm("alice")
        P.check("letting bob join goes through Huddle's window, which names him", "bob" in w, w)
        P.see("alice", "bob sees it and can join.", ms=30000)
        state(P, "alice", "session-live")
        P.see("bob", "Join alice\u2019s session", ms=40000)
        state(P, "bob", "b-session")
        P.click("bob", "Join alice\u2019s session")
        P.see("bob", "You are in alice\u2019s session.", ms=30000)
        state(P, "bob", "b-together")
        P.see("alice", "bob is in your session.", ms=40000)
        state(P, "alice", "together")
        P.click("alice", "Open the session")
        P.see("alice", "Send to Claude", ms=30000)
        if real:
            P.fill("alice", "What should Claude do?", "Reply with the single word ready, and nothing else.")
            P.click("alice", "Send to Claude")
            P.check("the real Claude Code answers in the session alice started from the first minutes",
                    until(lambda: re.search(r"\bready\b", P.text("alice").split("and nothing else.", 1)[-1], re.I), 120),
                    P.text("alice")[:1500])
            P.shot("alice", "real-turn")
            P.click("bob", "Open the session")
            P.see("bob", "Reply with the single word ready", ms=60000)
            P.check("bob, in the session from the first minutes, sees alice's turn and the real answer",
                    until(lambda: re.search(r"\bready\b", P.text("bob").split("and nothing else.", 1)[-1], re.I), 60),
                    P.text("bob")[:1500])
            P.shot("bob", "real-turn")
            return P
        P.check("alice opens the session from the first minutes", True)
        # bob leaves acme from his page: the first minutes, as this computer saw them, end where it left
        P.click("bob", "Open the team")
        P.click("bob", "This computer")
        P.click("bob", "Leave acme")
        P.click("bob", "Leave acme", within="Leave acme on this computer?")
        P.see("bob", "You left acme.", ms=30000)
        P.see("bob", "Huddle is starting again", not_=True, ms=30000)
        state(P, "bob", "left")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.people:
            P.shot(w, f"failed-{w}")
            print(f"--- {w}'s page:\n{P.text(w)[:3000]}")
            if os.environ.get("FIRST_DEBUG"):
                print(f"--- {w}'s agents:", json.dumps(P.B("eval", w, js="fetch('/api/agents',{headers:{}}).then(r=>r.status).catch(e=>String(e))").get("value")), json.dumps(P.B("eval", w, js="HUD.api.computer().then(c=>c.agents.map(a=>[a.id,a.state,a.note,a.problems]))").get("value"))[:3000])
                print(f"--- {w}'s view:", json.dumps(P.B("eval", w, js="HUD.api.view(Date.now()-864e5).then(v=>({s:v.view.sessions.map(x=>({id:x.id,person:x.person,live:x.live,end:x.end,projects:x.projects,label:x.label})),live:v.live,pr:v.view.projects.map(p=>({n:p.name,people:p.people}))}))").get("value"))[:4000])
    finally:
        P.finish()
    return P


def paste(P, who, text, name=None):
    """A person opens Huddle for the first time and pastes what they were sent."""
    open2(P, who)
    P.see(who, "Nobody else is here yet.")
    P.fill(who, "Your name", name or who)
    P.click(who, "Join a team", loose=True)
    P.fill(who, "Team link or four words", text)


def part_fails():
    """Each way joining can go wrong, said in the page's words, with the one way on."""
    P = Part("fails", {"alice": "mbp", "carol": "tp", "dan": "mini", "erin": "nuc", "frank": "box", "gina": "pi"})
    try:
        link1 = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--no-relay", "--json"))["link"]
        paste(P, "carol", "https://chat.example.org/m/1234")
        P.click("carol", "Read it")
        state(P, "carol", "b-not-link")
        P.fill("carol", "Team link or four words", link1)
        P.see("carol", "The link is for acme.")
        P.fill("carol", "Your name", "alice")
        P.click("carol", "Join acme as alice")
        P.see("carol", "acme has someone called alice already.", ms=60000)
        state(P, "carol", "b-taken")
        P.fill("carol", "Your name in acme", "carol")
        P.click("carol", "Join acme as carol")
        P.see("carol", "You are in acme.", ms=60000)
        link2 = json.loads(P.cli("alice", "link", "--new", "--json"))["link"]
        paste(P, "dan", link1)
        P.see("dan", "The link is for acme.")
        P.click("dan", "Join acme as dan")
        P.see("dan", "That link was replaced.", ms=60000)
        state(P, "dan", "b-old")
        words = re.search(r"\b([a-z]+-[a-z]+-[a-z]+-[a-z]+)\b", P.cli("alice", "invite", "--code")).group(1)
        P.fill("dan", "Team link or four words", words)
        P.click("dan", "Read it")
        P.see("dan", "Four words.")
        state(P, "dan", "b-words")
        P.click("dan", "Join as dan")
        P.see("dan", "You are in acme.", ms=60000)
        P.check("an old link says so, and four words from alice let dan in", True)
        # the same words again, from another computer: used
        paste(P, "gina", words)
        P.see("gina", "Four words.")
        P.click("gina", "Join as gina")
        until(lambda: P.do("gina", "eval", js="document.querySelector('#start')?.dataset.k") in ("b-used", "b-unanswered"), 60)
        k = P.do("gina", "eval", js="document.querySelector('#start')?.dataset.k")
        P.check("words used once are refused the second time", k in ("b-used", "b-unanswered"), P.text("gina")[:800])
        state(P, "gina", k)
        # erin is in zeta with frank, and asks to join acme from the page
        lz = json.loads(P.cli("erin", "init", "zeta", "--as", "erin", "--no-setup", "--no-relay", "--json"))["link"]
        P.cli("frank", "join", lz, "--as", "frank", "--no-setup")
        open2(P, "erin")
        P.do("erin", "eval", js="HUD.nav.place('start',{join:true})")
        P.fill("erin", "Team link or four words", link2)
        P.see("erin", "The link is for acme.")
        P.click("erin", "Join acme as erin")
        P.see("erin", "This computer is in zeta, with frank.", ms=60000)
        P.check("a computer in a team with someone is asked to leave it first, and told who stops seeing it",
                "Leave zeta and join acme" in P.text("erin") and "frank stop" in P.text("erin"), P.text("erin")[:900])
        state(P, "erin", "b-other")
        P.click("erin", "Stay in zeta")
        P.check("... staying goes back to zeta's Team, not to the first screen", "Nobody else is here yet" not in P.text("erin"))
        # carol is taken out while her page shows acme
        P.cli("alice", "remove", "carol")
        P.see("carol", "This computer is no longer in acme.", ms=60000)
        state(P, "carol", "taken-out")
        for w in ("alice", "dan"):
            P.cli(w, "stop", timeout=60)
        P.do("gina", "eval", js="HUD.nav.place('start',{join:true})")
        P.fill("gina", "Team link or four words", link2)
        P.see("gina", "The link is for acme.")
        P.fill("gina", "Your name", "gina")
        P.click("gina", "Join acme as gina")
        P.see("gina", "No one in acme answered.", ms=90000)
        state(P, "gina", "b-offline")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.people:
            if w in P.opened:
                P.shot(w, f"failed-{w}")
                print(f"--- {w}'s page:\n{P.text(w)[:2000]}")
    finally:
        P.finish()
    return P


def part_alt():
    """alice's other ways: no relay, the window cancelled and refused after three, four words, a new link, words
    that do not match."""
    P = Part("alt", {"alice": "mbp", "bob": "xps"})
    try:
        open2(P, "alice")
        P.fill("alice", "Your name", "alice")
        P.click("alice", "Start a team", loose=True)
        P.fill("alice", "Team name", "acme")
        P.click("alice", "Next")
        P.click("alice", "Our own server", loose=True)
        state(P, "alice", "relay-own")
        P.fill("alice", "The relay\u2019s address", "127.0.0.1:9")
        P.click("alice", "Test it")
        P.see("alice", "answer", ms=30000)
        state(P, "alice", "relay-own-bad")
        P.click("alice", "None yet, for now")
        state(P, "alice", "relay-none")
        P.click("alice", "Start acme")
        P.see("alice", "acme has started.", ms=60000)
        # the window is cancelled until Huddle refuses to open it again so soon
        for i in range(6):
            P.click("alice", "Connect Claude Code" if i == 0 else "Connect Claude Code again")
            k = until(lambda: P.do("alice", "eval", js="document.querySelector('#start')?.dataset.k") in ("agents-code", "agents-limit") and
                      P.do("alice", "eval", js="document.querySelector('#start')?.dataset.k"), 20)
            if k == "agents-limit":
                break
            # cancelled, the window does not count; a wrong code typed into it does
            if i == 0:
                P.confirm("alice", cancel=True)
            else:
                P.code_shown("alice")
                P.answer_window("alice", "ZZZZ")
            P.see("alice", "Nothing was connected.", ms=20000)
            if i == 0:
                state(P, "alice", "agents-cancelled")
        P.see("alice", "three times in ten minutes", ms=20000)
        state(P, "alice", "agents-limit")
        P.click("alice", "Send the link first")
        state(P, "alice", "link")
        P.click("alice", "Four words for one person")
        P.see("alice", "Send these four words to one person.")
        state(P, "alice", "link-words")
        P.click("alice", "The link instead")
        P.click("alice", "Copy the link")
        old = P.do("alice", "clipboard")
        P.click("alice", "Make a new link")
        state(P, "alice", "link-new")
        P.click("alice", "Copy it again")
        link = P.do("alice", "clipboard")
        P.check("a new link is not the old one", link.startswith("hd1-") and link != old, (old, link))
        out = P.cli("bob", "join", old, "--as", "bob", "--no-setup")
        P.check("the old link lets no one in", "bob" not in P.cli("bob", "team"), out)
        P.cli("bob", "join", link, "--as", "bob", "--no-setup")
        P.see("alice", "bob is in acme.", ms=60000)
        P.click("alice", "Compare words with bob")
        P.see("alice", "They all match")
        P.click("alice", "They do not")
        state(P, "alice", "compare-not")
        P.click("alice", "Keep it for now")
        state(P, "alice", "compared")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.people:
            if w in P.opened:
                P.shot(w, f"failed-{w}")
                print(f"--- {w}'s page:\n{P.text(w)[:2000]}")
    finally:
        P.finish()
    return P


def part_restart():
    """Huddle starts again after the team is made, and does not come back (it is stopped right after it starts again):
    the page says so after a minute; opened again from the applications, Huddle shows the team that was made."""
    import signal
    P = Part("restart", {"alice": "mbp"})
    held = []
    try:
        open2(P, "alice")
        P.fill("alice", "Your name", "alice")
        P.click("alice", "Start a team", loose=True)
        P.fill("alice", "Team name", "acme")
        P.click("alice", "Next")
        P.click("alice", "None yet", loose=True)
        old = P.pid("alice")
        P.click("alice", "Start acme")
        end = time.time() + 30
        while time.time() < end:
            p = P.pid("alice")
            if p and p != old:
                os.kill(p, signal.SIGKILL)
                held.append(p)
                break
            time.sleep(0.005)
        P.check("Huddle started again as a new program", held, (old, P.pid("alice")))
        state(P, "alice", "restart")
        P.see("alice", "Huddle did not come back.", ms=90000)
        state(P, "alice", "fail")
        P.click("alice", "Try again")
        P.see("alice", "Looking for Huddle every few seconds.")
        # held still for over a minute, this page's way back is gone; opened again from the applications, Huddle
        # shows the team that was made
        open2(P, "alice")
        P.see("alice", "acme", ms=30000)
        P.check("once Huddle answers again, a new page shows acme", "acme" in P.text("alice"), P.text("alice")[:600])
    except Step as e:
        P.check("the story goes on in the page", False, e)
        P.shot("alice", "failed-alice")
        print(f"--- alice's page:\n{P.text('alice')[:2000]}")
        print("--- team:", P.cli("alice", "team")[:600], "pid", P.pid("alice"), "alive", P.B("eval", "alice", js="HUD.api.alive()"))
    finally:
        P.finish()
    return P


PARTS = {"story": part_story, "fails": part_fails, "alt": part_alt, "restart": part_restart, "claude": part_claude}

if __name__ == "__main__":
    import shutil, threading
    want = sys.argv[1:] or list(PARTS)
    done = []
    threads = [threading.Thread(target=lambda n=n: done.append(PARTS[n]())) for n in want]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    res = [r for P in done for r in P.results]
    bad = [f"{P.name}: {n}" for P in done for n, ok in P.results if not ok]
    print(f"{len(res) - len(bad)}/{len(res)} checks passed in {time.time() - S.T0:.0f} s")
    if bad or len(done) < len(want):
        print("Failed:\n  " + "\n  ".join(bad))
        sys.exit(1)
    if os.environ.get("HUDDLE_E2E_KEEP") != "1":
        shutil.rmtree(S.TOP, ignore_errors=True)
