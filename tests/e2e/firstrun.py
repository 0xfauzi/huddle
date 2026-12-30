"""The first minutes on a computer that is lived in, watched after every painted frame (start.js, setup::codex).

    cargo build && python3 tests/e2e/firstrun.py [list|groups] [--shots <folder>]

page_start.py asks whether each step gets done. This one asks what the page did on the way, as the person sees it: a
script in the page notes, after each frame is painted, where every text and field stands, and each check is on that.

alice's computer has Claude Code (whose program takes a second to answer, as a real one does), Codex, whose hooks.json
another tool wrote in a form Codex cannot read (`list`: the whole file is a list; `groups`: its "hooks" is), Gemini CLI
and Cursor. Two of her agents work while she starts:

- typing her name and the team's name, a key at a time and through the page's own redraws, no field changes its size
  or the size of its letters;
- on each screen left alone for seven seconds, nothing moves, goes or comes back, the pointer resting on a button or not;
- pressing Connect says at once that something is happening; so does typing the code, within a second;
- then all four are connected, on the page, for `huddle doctor` and in the agents' files; none is called left out.
  Team and This computer, opened then, do not jump or flash either.
  The other tool's file is as it was, byte for byte, and Huddle's hooks for Codex are in config.toml.

FIRSTRUN_WIDTH=720 is a narrow window; FIRSTRUN_NO_MOVE=1 a browser that cannot move a field and keep the keyboard in it.
"""
import json, os, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
FORM = next((a for a in sys.argv[1:] if a in ("list", "groups")), None)
SHOTS = sys.argv[sys.argv.index("--shots") + 1] if "--shots" in sys.argv else None
WIDTH = int(os.environ.get("FIRSTRUN_WIDTH", "1440"))
if not FORM:
    rs = [subprocess.Popen([sys.executable, os.path.abspath(__file__), f, *sys.argv[1:]]) for f in ("list", "groups")]
    sys.exit(max(r.wait() for r in rs))
sys.argv = sys.argv[:1]
import page_story as S
from page_story import Part

# After each painted frame (a message posted from an animation frame runs once it is painted): what changed since the
# one before. Fields say their size and their letters' size, buttons how opaque they are (a hover that comes and goes).
WATCH = r"""(()=>{if(window.FR||location.protocol==='file:')return;const F=window.FR=[];let last=null;
const look=()=>{const o={},seen={};const put=(k,v)=>{k=k.slice(0,60);seen[k]=(seen[k]||0)+1;o[seen[k]>1?k+' #'+seen[k]:k]=v},root=document.body;if(!root)return o;
 const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;
 while(n=w.nextNode()){const t=n.textContent.trim(),p=n.parentElement;if(!t||p.closest('#tell,script,style,.do9')||!p.checkVisibility?.({opacityProperty:true,visibilityProperty:true}))continue;const r=document.createRange();r.selectNodeContents(n);const b=r.getBoundingClientRect();if(b.width)put(t,Math.round(b.left)+','+Math.round(b.top))}
 for(const i of document.querySelectorAll('input,textarea')){const b=i.getBoundingClientRect();if(b.width)put('FIELD '+i.getAttribute('aria-label'),[b.left,b.top,b.width,b.height].map(Math.round).join(',')+' letters '+getComputedStyle(i).fontSize)}
 for(const b of document.querySelectorAll('.k,.lnk'))if(b.offsetParent)put('LOOK '+b.textContent,getComputedStyle(b).opacity.slice(0,4)+getComputedStyle(b).color);
 return o};
const ch=new MessageChannel();ch.port1.onmessage=()=>{const o=look(),d=[];if(last)for(const k of new Set([...Object.keys(last),...Object.keys(o)]))if(last[k]!==o[k])d.push([k,last[k]||null,o[k]||null]);if(d.length)F.push({t:Math.round(performance.now()),d});last=o};
const f=()=>{ch.port2.postMessage(0);requestAnimationFrame(f)};requestAnimationFrame(f)})()"""

P = Part("first-" + FORM, {"alice": "mbp"})
HOME = P.home("alice")
HOOKS = [{"event": "SessionStart", "command": "othertool nudge", "_managed": True},
         {"event": "Stop", "command": "othertool reflect --session-end", "_managed": True}]
THEIRS = json.dumps(HOOKS if FORM == "list" else {"hooks": HOOKS}, indent=2)
STOP = threading.Event()


def frames():
    return P.do("alice", "eval", js="window.FR.splice(0)") or []


def said(fs, n=6):
    return "\n      ".join(f"{f['t']} ms: " + "; ".join(f"{k}: {a} > {b}" for k, a, b in f["d"][:4]) for f in fs[:n])


def near(a, b):
    p, q = ([float(n) for n in x.split(" ")[0].split(",")] for x in (a, b))
    return max(abs(m - n) for m, n in zip(p, q)) <= 3


def back(fs, within=600):
    """What left its place (or went) and was back there within a moment: a flash or a jump."""
    out = []
    for i, f in enumerate(fs):
        for k, a, b in f["d"]:
            # (a check names each step it is at; a button gives a little as it is pressed)
            if k.startswith(("LOOK", "Checking, ")) or a and b and near(a, b):
                continue
            for g in fs[i + 1:]:
                if g["t"] - f["t"] > within:
                    break
                # (what comes and goes again counts when it stood a few frames at most: a line may be said for a moment)
                if (a or g["t"] - f["t"] < 100) and any(k == k2 and b2 == a for k2, _, b2 in g["d"]):
                    out.append(f"{k}: {a} > {b} > {a}, {g['t'] - f['t']} ms")
                    break
    return out


def step(name):
    fs = frames()
    P.check(f"{name}: nothing jumps away and back", not back(fs), "\n      ".join(back(fs)[:6]))
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        P.do("alice", "shot", path=os.path.join(SHOTS, f"{FORM}-{name.replace(' ', '-').replace(',', '')}.png"))


def still(name, secs=7):
    time.sleep(1.6)  # (a page that scrolls to what was opened comes to rest)
    frames()
    time.sleep(secs)
    fs = frames()
    P.check(f"{name}, left alone for {secs} s: nothing on it changes", not fs, said(fs))


def types(label, text, pause=0.11):
    """A key at a time, at a person's pace; the page reads its team again (a redraw) in the middle of it."""
    for i, c in enumerate(text):
        P.do("alice", "press", key="Space" if c == " " else c)
        if i in (3, 9):
            P.do("alice", "eval", js="HUD.core.redraw()")
        time.sleep(pause)
    time.sleep(0.2)
    fs = frames()
    bad = [f"{f['t']} ms: {a} > {b}" for f in fs for k, a, b in f["d"] if k == "FIELD " + label and a and b]
    P.check(f"typing {text!r} into {label!r}: the field and its letters keep their size", not bad, "\n      ".join(bad[:6]))
    P.check(f"  and {text!r} is what it holds", P.do("alice", "eval", js=f"document.querySelector('[aria-label=\"{label}\"]').value") == text)


def agents_work():
    """Two sessions of alice's go on in the background, as on a computer in use."""
    def hook(event, i, **k):
        pay = {"session_id": f"11111111-1111-4111-8111-11111111111{i}", "cwd": HOME, **k}
        subprocess.run([P.bins["alice"], "hook", "claude-code", event], env=P.env("alice"), input=json.dumps(pay).encode(),
                       capture_output=True)
    for i in (0, 1):
        hook("session-start", i, hook_event_name="SessionStart", source="startup")
    n = 0
    while not STOP.wait(0.5):
        n += 1
        hook("post-tool-use", n % 2, hook_event_name="PostToolUse", tool_name="Edit",
             tool_input={"file_path": f"{HOME}/a{n % 7}.py"}, tool_response={})


def when(js, secs):
    """Seconds until `js` holds on the page, looked at every 20 ms; None if it does not."""
    t = time.time()
    while time.time() - t < secs:
        if P.do("alice", "eval", js=js):
            return round(time.time() - t, 2)
        time.sleep(0.02)
    return None


try:
    for d in (".codex", ".gemini", ".cursor"):
        os.makedirs(os.path.join(HOME, d), exist_ok=True)
    with open(os.path.join(HOME, ".codex", "hooks.json"), "w") as f:
        f.write(THEIRS)
    with open(os.path.join(P.fake, "codex"), "w") as f:
        f.write("#!/bin/sh\necho codex-cli 0.179.0\n")
    os.chmod(os.path.join(P.fake, "codex"), 0o755)
    os.rename(os.path.join(P.fake, "claude"), os.path.join(P.fake, "claude-now"))
    with open(os.path.join(P.fake, "claude"), "w") as f:
        f.write('#!/bin/sh\n[ "$1" = mcp ] && sleep 1\nexec "$(dirname "$0")/claude-now" "$@"\n')
    os.chmod(os.path.join(P.fake, "claude"), 0o755)

    # a browser without moveBefore (Safari, older Firefox) puts the keyboard back into a new field at each redraw
    old = "delete Element.prototype.moveBefore;" if os.environ.get("FIRSTRUN_NO_MOVE") else ""
    P.open_huddle("alice", width=WIDTH, height=900, init=old + WATCH)
    time.sleep(1.2)
    step("the first screen")
    worker = threading.Thread(target=agents_work, daemon=True)
    worker.start()
    still("the first screen")
    P.do("alice", "click", label="Your name")
    P.do("alice", "press", key="ControlOrMeta+a")
    frames()
    types("Your name", "Alexandria Montgomery-Wells")
    P.do("alice", "press", key="ControlOrMeta+a")
    types("Your name", "alice")
    P.click("alice", "Start a session", loose=True)
    P.click("alice", "Start a team without a session")
    time.sleep(1)
    step("naming the team")
    types("Team name", "friends of the far north")
    P.do("alice", "press", key="Enter")
    time.sleep(1.2)
    step("how it connects")
    P.click("alice", "None yet", loose=True)
    still("how it connects")
    P.click("alice", "Start friends of the far north", loose=True)
    # Huddle does not start again for it: the next screen is there within two seconds, or a dot goes along the line meanwhile
    LIGHT = ("(()=>{const g=document.querySelector('#start .lit9');"
             "return g?getComputedStyle(g.lastChild).strokeDashoffset:null})()")
    seen, t0, there = set(), time.time(), False
    while time.time() - t0 < 3 and not there:
        seen.add(P.do("alice", "eval", js=LIGHT))
        there = P.do("alice", "eval", js="document.body.innerText.includes('Someone new')")
        time.sleep(0.05)
    took = time.time() - t0
    P.check(f"the team is made in place ({took:.1f} s), or a dot goes along the line meanwhile",
            there and took < 2 or len(seen - {None}) > 2, [took, seen])
    P.see("alice", "Someone new", ms=30000)
    P.see("alice", "Connect all four", ms=15000)
    time.sleep(1)
    step("the team has started")
    still("the agents found, with two at work")

    P.click("alice", "Connect all four")
    s = when("/moment|Type this code/.test(document.querySelector('#p9').innerText)", 2)
    P.check(f"pressing Connect says at once that something is happening ({s} s)", s is not None and s < 0.5, s)
    code = P.code_shown("alice", ms=15000)
    time.sleep(1)
    step("the code")
    still("the code", 4)
    P.answer_window("alice", code)
    s = when("/Connecting your agents/.test(document.querySelector('#p9').innerText)", 5)
    P.check(f"the code typed, the page says it is connecting ({s} s)", s is not None and s < 1, P.text("alice")[:900])
    if SHOTS:
        P.do("alice", "shot", path=os.path.join(SHOTS, f"{FORM}-connecting.png"))
    s = when("/Open the team/.test(document.querySelector('#p9').innerText)", 20)
    P.check(f"and then that it is done ({s} s after)", s is not None, P.text("alice")[:900])
    time.sleep(1)
    step("the agents connected")
    t = P.text("alice")
    P.check("none is called left out or not connected", "Left out" not in t and "Not connected" not in t, t[:1200])
    P.check("Claude Code, Cursor and Gemini CLI are connected; Codex has its one step left, said",
            t.count("Connected.") >= 3 and "One step left" in t and "Trust all" in t, t[:1200])
    still("the agents connected")
    P.click("alice", "Open the team", loose=True)
    for place in ("team", "computer"):
        P.do("alice", "eval", js=f"HUD.nav.place('{place}')")
        time.sleep(5)
        step(f"{place}, open with two at work")
    P.check("the other tool's hooks.json is as it was", S.text_of(os.path.join(HOME, ".codex", "hooks.json")) == THEIRS)
    toml = S.text_of(os.path.join(HOME, ".codex", "config.toml"))
    P.check("Huddle's hooks for Codex are in config.toml", toml.count(" hook codex ") == 5 and "[[hooks.Stop]]" in toml, toml)
    doc = P.cli("alice", "doctor").split("\nCodex\n")[-1].split("\n\n")[0]
    P.check("huddle doctor finds Codex set up", "hooks and MCP entry: installed and current" in doc, doc)
    P.cli("alice", "setup", "--remove")
    toml = S.text_of(os.path.join(HOME, ".codex", "config.toml"))
    P.check("taking Huddle off leaves nothing of it in Codex's files", "huddle" not in toml and " hook codex " not in toml, toml)
finally:
    STOP.set()
    P.finish()
bad = [n for n, ok in P.results if not ok]
print(f"{FORM}: {len(P.results) - len(bad)} of {len(P.results)} checks pass")
sys.exit(1 if bad else 0)
