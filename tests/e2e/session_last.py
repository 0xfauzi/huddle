"""The live session page in the agreed drawings' moments 2, 5 and 7 (drawings/ in the kit), for side-by-side pictures.
alice hosts, bob is in it (the drawings have them the other way round). Under two minutes:

    build && clean python3 tests/e2e/session_last.py

Moment 2: bob points at line 11 and writes in his box (pictures of both pages at 1440 light, dark and 720).
Moment 5: alice writes together, lets bob drive, bob sends, alice takes the wheel back.
Moment 7: bob writes to alice's session from his command line; alice reads it in her column.
Each picture is taken whatever came before it fails; the checks name the listed faults of the lane.
"""
import os, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S
import page_back_live as L
from page_story import until, BIN, text_of
import subprocess
SH = os.environ.get("HUDDLE_STORY_SHOTS", "/tmp")


def open_2x(who, name):
    # another page of who's at deviceScaleFactor 2, for the 200% crops
    f = os.path.join(P.D, f"opened-{who}")
    before = len(text_of(f).split())
    subprocess.run([BIN, "page", "--app"], env=P.env(who), capture_output=True, timeout=120, stdin=subprocess.DEVNULL)
    files = until(lambda: text_of(f).split()[before:] or None, 30) or []
    P.B("open", name, file=files[-1], width=1440, height=900, scale=2)
    P.opened[name] = True
    time.sleep(2)
    try:
        P.click(name, "Session", ms=5000)
    except Exception:
        pass
    time.sleep(3)


def shot2x(name, what):
    P.B("shot", name, path=os.path.join(SH, f"x2-{what}.png"))

CODE = ("WRITE: Here is `retry.py`:\\n\\n```python\\n1  import time\\n2\\n3  def retry(call, tries=5, base=0.1):\\n"
        "4      last = None\\n5      for i in range(tries):\\n6          try:\\n7              return call()\\n"
        "8          except Exception as e:\\n9              last = e\\n10             time.sleep(base * 2 ** i)\\n"
        "11     return call()\\n```\\n\\nLine 11 makes the extra call. When all five tries have failed, the loop has already "
        "slept after the last one, and return call() then calls once more, outside the try. Remove it and raise the last error instead: raise last.")
FIND = "RUN: find . -name '*.py' -newer setup.cfg -not -path './.venv/*'"

P = S.Part("last", {"alice": "mbp", "bob": "xps"})


def ev(w, js):
    return L.ev(P, w, js)


def shots(name, who=("alice", "bob"), more=True):
    for w in who:
        P.do(w, "size", width=1440, height=900)
        time.sleep(.6)
        P.shot(w, f"{name}-{w}-1440")
        if more:
            P.do(w, "dark", dark=True)
            time.sleep(.6)
            P.shot(w, f"{name}-{w}-1440-dark")
            P.do(w, "dark", dark=False)
            P.do(w, "size", width=720, height=900)
            time.sleep(.6)
            P.shot(w, f"{name}-{w}-720")
            P.do(w, "size", width=1440, height=900)
    time.sleep(.4)


def step(name, f):
    try:
        f()
    except Exception as e:
        P.check(f"{name} ran", False, f"{type(e).__name__}: {e}")
        for w in P.opened:
            try:
                P.shot(w, f"failed-{name}-{w}")
            except Exception:
                pass


def setup():
    L.live_pair(P)
    for w in ("alice", "bob"):
        P.do(w, "size", width=1440, height=900)
    L.send(P, "alice", "Read retry.py and say what it does.\nRUN: git log --oneline -n 5 --stat -- src/retry.py tests/test_retry.py")
    P.see("alice", "Allow once", ms=30000)
    P.click("alice", "Allow once")
    end = time.time() + 45
    while time.time() < end and "Allow once" in P.text("alice"):
        print("allow:", ev("alice", "(()=>{const y=document.getElementById('yes');if(!y)return 'none';const s=y.disabled+' '+y.textContent;y.click();return s})()"))
        code = P.code_shown("alice", ms=2000)
        if code:
            P.answer_window("alice", code, False)
        time.sleep(1)
    P.see("alice", "fake reply to: Read", ms=30000)
    time.sleep(2)
    L.send(P, "alice", "Show me retry.py with line numbers and say which line makes the extra call.\n" + CODE)
    P.see("bob", "Line 11 makes the extra call", ms=30000)
    time.sleep(2)
    t = P.text("alice")
    P.check("the host's head does not say 'or to it'", "or to it" not in t, [l for l in t.splitlines() if "Write to" in l][:3])
    ends = ev("alice", "[...document.querySelectorAll('#ends .end')].map(e=>e.textContent)")
    P.check("bob's strand end says more than his name", all(e.strip() != "bob" for e in (ends or [])), ends)
    P.check("alice's What was run names the whole command", "--stat" in t, [l for l in t.splitlines() if "find" in l][:3])
    P.check("bob's What was run names the whole command", "--stat" in P.text("bob"), [l for l in P.text("bob").splitlines() if "find" in l][:3])
    shots("joined")


def moment2():
    import point
    P.click("bob", "Session")
    point.point(P, "bob", 11, "this return runs after the last sleep")
    P.see("alice", "this return runs after the last sleep", ms=10000)
    time.sleep(1)
    shots("m2-turn", who=("bob",))
    P.click("bob", "Session")
    time.sleep(1)
    ev("alice", "(()=>{const t=document.querySelector('#msg');t.focus();t.select();document.execCommand('insertText',false,'retry.py line 11 (return call()): raise the last error');return 1})()")
    time.sleep(1.5)
    shots("m2-point")
    # bob's box: empty, then with words
    t = P.text("bob")
    P.check("bob reads over his box who sees that he writes", "alice sees when you\u2019re typing" in t or "alice can see when you" in t or "alice sees when you\u2019re typing" in t, t[-400:])
    ev("bob", "(()=>{const t=document.querySelector('#msg');t.focus();t.select();document.execCommand('insertText',false,'and add a test for it');return 1})()")
    P.see("alice", "typing", ms=8000)
    time.sleep(1)
    shots("m2-writing")
    P.do("alice", "size", width=720, height=900)
    time.sleep(.6)
    print("720 links:", ev("alice", "[...document.querySelectorAll('.wun9 .ch9')].map(p=>[p.clientWidth,[...p.children].map(b=>[b.textContent,Math.round(b.getBoundingClientRect().width),Math.round(b.getBoundingClientRect().top)])])"))
    P.do("alice", "size", width=1440, height=900)


def moment3():
    L.send(P, "bob", "Fix line 11 so it re-raises the last error instead of calling again", suggest=True)
    P.see("alice", "Send bob\u2019s suggestion to Claude", ms=15000)
    time.sleep(2)
    shots("m3-waits")
    P.do("alice", "size", width=720, height=900)
    time.sleep(1.5)
    cw = ev("alice", "[...document.querySelectorAll('.said pre.cb')].map(p=>[getComputedStyle(p).whiteSpace,Math.max(...[...p.querySelectorAll('.pl9')].map(l=>Math.round(l.getBoundingClientRect().height)))])")
    P.check("alice at 720: code lines in an answer do not wrap (one line each)", bool(cw) and all(w == "pre" for w, h in cw), cw)
    ro = ev("alice", "(()=>{const p=document.querySelector('.wide9r pre.cb');return p?[p.scrollWidth,p.clientWidth]:null})()")
    P.check("at 720 an answer with code has the turns' whole width: its lines are read without scrolling", bool(ro) and ro[0] <= ro[1] + 1, str(ro))
    pt = ev("alice", "(()=>{const l=document.querySelector('.said pre.cb .pl9.pt9');if(!l)return null;const p=l.closest('pre');return [Math.round(l.scrollWidth),Math.round(p.clientWidth)]})()")
    P.check("alice at 720: the pointed-at line is whole inside the block", pt is None or pt[0] <= pt[1] + 1, pt)
    P.do("alice", "size", width=1440, height=900)
    try:
        open_2x("alice", "alice2x")
        shot2x("alice2x", "m3-waits")
    except Exception as e:
        P.check("2x page opened", False, e)
    for who in ("alice", "bob"):
        d = ev(who, "[...document.querySelectorAll('#braid circle.sg9')].map(c=>c.getAttribute('r'))")
        P.check(f"{who}: one round dot while bob's suggestion waits", d == ["5"], d)
    P.click("alice", "Send bob\u2019s suggestion to Claude", ms=15000)
    P.see("bob", "with your words", ms=20000)
    time.sleep(3)
    shots("m3-sent")
    for who in ("alice", "bob"):
        d = ev(who, "document.querySelectorAll('#braid circle.sg9').length")
        P.check(f"{who}: no dot once bob's suggestion was sent", d == 0, d)
    print("braid bob:", ev("bob", "[...document.querySelectorAll('#braid *')].filter(e=>e.tagName!=='g').map(e=>e.tagName+' '+(e.getAttribute('class')||'')+' '+(e.getAttribute('d')||'').slice(0,60)+' '+['cx','cy','r','x1','y1','x2','y2'].map(a=>e.getAttribute(a)).filter(Boolean).join(',')).slice(0,40)"))


def moment5():
    # alice opens her box to bob, then lets him drive
    P.sees("alice", "open")
    P.see("bob", "shared draft", ms=8000)
    time.sleep(1)
    ev("bob", "(()=>{const t=document.querySelector('textarea[data-k=\\'wbox:alice\\']');t.focus();t.setSelectionRange(0,0);document.execCommand('insertText',false,'In ');return 1})()")
    time.sleep(1.2)
    shots("m5-together")
    P.click("alice", "Let drive")
    P.confirm("alice")
    P.see("bob", "offers you the wheel", ms=15000)
    P.click("bob", "Take it", ms=10000)
    until(lambda: "Give back" in P.text("bob"), 15)
    time.sleep(1.5)
    n = ev("bob", "document.querySelectorAll('.wop9').length")
    P.check("bob has no second box (alice's, open to him) while he drives", not n, n)
    shots("m5-bobdrives")
    L.send(P, "bob", "Replace line 11 with raise last and run the tests.\nSLEEP: 8000")
    time.sleep(2)
    P.click("alice", "Take back")
    until(lambda: "took the wheel back" in P.text("bob"), 10)
    try:
        P.fill("alice", "Reason for bob (optional)", "the commit has to wait for carol")
        P.click("alice", "Send to bob")
        P.see("bob", "says why", ms=8000)
    except Exception as e:
        P.check("the why reached bob", False, e)
    time.sleep(1.5)
    shots("m5-back")


def moment7():
    sid = ev("alice", "document.querySelector('#msg')?.dataset.sid||''")
    out = P.cli("bob", "send", "alice", "can you pair at 3?")
    P.check("bob's send went out", "rror" not in out, out[-300:])
    out = P.cli("bob", "send", "alice/api-claude", "please add a comment above retry() that says why it sleeps")
    print("send to the session:", out[-300:])
    time.sleep(8)
    shots("m7-mail")
    t = P.text("bob")
    P.check("bob's own stopped prompt is not said to have missed Claude", "did not reach" not in t, [l for l in t.splitlines() if "reach" in l])
    try:
        P.click("alice", "Deliver to Claude", ms=8000)
        code = P.code_shown("alice", ms=6000)
        if code:
            P.answer_window("alice", code, False)
        time.sleep(6)
        shots("m7-given")
    except Exception as e:
        P.check("Give it to Claude went through", False, e)
    P.cli("bob", "send", "alice/api-claude", "is the flaky test on main too?")
    time.sleep(6)
    try:
        P.click("alice", "Decline", ms=8000)
        time.sleep(4)
        shots("m7-notnow")
    except Exception as e:
        P.check("Not now pressed", False, e)
    P.cli("bob", "send", "alice/api-claude", "can I take the next turn?")
    time.sleep(6)
    try:
        P.click("alice", "Reply to bob", ms=8000)
        time.sleep(3)
        shots("m7-answer", who=("alice",))
        ev("alice", "(()=>{const t=document.activeElement;if(!t||!('value' in t))return 0;document.execCommand('insertText',false,'yes, after this one');return 1})()")
        P.click("alice", "Send to bob", ms=8000)
        time.sleep(5)
        shots("m7-answered", who=("bob",))
        P.check("bob reads alice's answer", "yes, after this one" in P.text("bob"), "")
        P.click("alice", "Session", ms=8000)
        time.sleep(3)
    except Exception as e:
        P.check("Answer bob pressed", False, e)


def moment8():
    L.send(P, "alice", "Clean the caches and commit the fix to retry.py.\nRUN: rm -rf .pytest_cache __pycache__ && git add retry.py && git commit -m 'Raise the last error instead of calling again'")
    P.see("alice", "Allow once", ms=30000)
    time.sleep(2)
    shots("m8-waits")
    try:
        shot2x("alice2x", "m8-waits")
        P.do("alice2x", "dark", dark=True)
        time.sleep(1)
        shot2x("alice2x", "m8-waits-dark")
    except Exception as e:
        P.check("2x shots", False, e)
    P.do("alice", "size", width=720, height=900)
    time.sleep(2)
    pill = ev("alice", "(()=>{const b=document.getElementById('waits');return b&&!b.hidden?b.textContent:''})()")
    P.check("alice at 720: no header pill for the held message her column shows", "held" not in (pill or ""), pill)
    # Find stands at the window's right edge and the tabs right before it, on one line
    z = ev("alice", """(()=>{const q=e=>e.getBoundingClientRect(),z=q(document.getElementById('zoom')),
      f=[...document.querySelectorAll('header button')].find(b=>b.offsetParent&&(b.getAttribute('aria-label')||b.textContent).trim()==='Find');
      if(!f)return null;const r=q(f);return{edge:Math.round(innerWidth-r.right),between:Math.round(r.left-z.right),line:Math.round(Math.abs((r.top+r.bottom)/2-(z.top+z.bottom)/2))}})()""")
    P.check("alice at 720: the tabs keep their place at the right edge, before Find", z and 0 <= z["edge"] <= 28 and 0 <= z["between"] <= 32 and z["line"] <= 4, z)
    sy = ev("alice", "(()=>{const s=document.querySelector('.stop .btns [data-kit^=why9]'),n=document.querySelector('#no');if(!s||!n)return null;const a=s.getBoundingClientRect(),b=n.getBoundingClientRect();return a.top>b.bottom-2?Math.round(a.left-b.left):'same line'})()")
    P.check("alice at 720: Say why at the buttons' left edge when it wraps", sy in (0, "same line", None), sy)
    t = P.text("alice")
    P.check("alice: 'Sent to bob: the commit has to wait' gone once a newer turn began", "Sent to bob: the commit" not in t, "")
    P.do("alice", "size", width=1440, height=900)
    time.sleep(1)
    P.check("bob: 'sent it, with your words' gone once a newer turn began", "your suggestion as written." not in P.text("bob"), "")
    P.check("alice: 'Sent, with bob's words' gone once a newer turn began", "Sent, with bob" not in P.text("alice"), "")
    for who in ("alice", "bob"):
        d = ev(who, "document.querySelectorAll('#braid path[stroke-dasharray]').length")
        P.check(f"{who}: no dots at the driver's name while Claude waits", d == 0, d)


step("setup", setup)
step("moment2", moment2)
step("moment3", moment3)
step("moment5", moment5)
step("moment7", moment7)
step("moment8", moment8)


def ended():
    P.click("alice", "End session", ms=8000)
    P.click("alice", "End session", within="End this live session?", ms=8000)
    time.sleep(5)
    shots("m9-ended", who=("alice",))
    P.do("alice", "size", width=1440, height=900)
    P.do("alice", "dark", dark=False)
    time.sleep(1)
    ev("alice", "document.querySelector('.wopt9 .pick').click()")
    time.sleep(1)
    P.shot("alice", "m9-ended-picking-alice-1440")
    P.click("alice", "from now", ms=5000)
    time.sleep(1)
    t = P.text("alice")
    P.check("the ended page's choice now says 'from now'", "People who join see it from now" in " ".join(t.split()), [l for l in t.splitlines() if "from" in l][:4])
    P.check("no browser radio button on the ended page", ev("alice", "document.querySelectorAll('input[type=radio]').length") == 0, "")
    P.shot("alice", "m9-ended-now-alice-1440")


step("ended", ended)
P.finish()
for r in P.results:
    if isinstance(r, tuple) and not r[1]:
        print("BAD:", r[0], str(r[2] if len(r) > 2 else "")[:400])
sys.exit(0 if all(r[1] for r in P.results if isinstance(r, tuple)) else 1)
