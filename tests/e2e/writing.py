"""Writing together in a live session (docs/page.md, "Writing together"), against real daemons: alice's live session,
bob in it, both pages open (page_story's Part; Huddle's stand-in for Claude Code).

    build && clean python3 tests/e2e/writing.py

Under a minute: bob's mark ("is writing") reaches alice without his words; bob shows his words and alice sees them as
he types, then takes them in; alice opens her box (they write in it too) and both type in it at once at random places,
with each page's sends delayed and one in ten lost, until both boxes and both Huddles hold the same text; alice sends
it; bob hides nothing he did not show; the daemons' logs and the debug frame log never hold the words.
In the lab (bin/lab x), `exec` it with P already there: it skips the setup it finds done.
"""
import glob, json, os, re, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
from page_story import Step, until
import page_back_live as L

WORDS = "re-raise the last error"
SECRET = "zqxw-never-in-a-log"
BOB_BOX = 'textarea[data-k="wbox:alice"]'

CHAOS = r"""
((sel,secs,seed)=>{let x=seed;const r=n=>{x=(x*1103515245+12345)%2147483648;return x%n};
 if(!window.__wrapped){window.__wrapped=1;const f0=window.fetch;window.fetch=(u,o)=>{if(String(u).includes('/api/writing')&&o&&o.method==='POST'){const d=Math.random()*300;
   return new Promise((res,rej)=>setTimeout(()=>{if(Math.random()<.1)rej(new TypeError('lost'));else f0(u,o).then(res,rej)},d))}return f0(u,o)}}
 const ta=document.querySelector(sel);ta.focus();let n=0;const end=Date.now()+secs*1000;
 const tick=()=>{if(Date.now()>end){window.__done=n;return}const L=ta.value.length,k=r(10);
  if(k<7){const at=r(L+1);ta.setSelectionRange(at,at);document.execCommand('insertText',false,String.fromCharCode(97+r(26))+(r(3)?'':' '))}
  else if(L){const at=r(L),m=1+r(Math.min(3,L-at));ta.setSelectionRange(at,at+m);document.execCommand('delete')}
  n++;setTimeout(tick,20+r(40))};window.__done=null;tick();return 1})
"""


def ev(P, w, js):
    return P.do(w, "eval", js=js)


def run(P):
    out = []
    sid = ev(P, "alice", "document.querySelector('#msg')?.dataset.sid||null")
    if not sid:
        raise Step("alice's page has no live session open")
    # 1. bob types: alice sees that he writes, not his words.
    ev(P, "bob", "(()=>{const t=document.querySelector('#msg');t.focus();t.select();document.execCommand('insertText',false,%s);return 1})()" % json.dumps(SECRET))
    ok = until(lambda: "is writing" in P.text("alice"), 6)
    P.check("alice sees that bob is writing", ok, P.text("alice")[-300:])
    P.check("alice does not see bob's words", SECRET not in P.text("alice"))
    P.shot("alice", "writing-mark")
    ev(P, "bob", "(()=>{const t=document.querySelector('#msg');t.focus();t.select();document.execCommand('insertText',false,%s);return 1})()" % json.dumps(WORDS))
    # 2. bob shows his words; alice sees them as he types, each change within a moment.
    P.sees("bob", "words")
    P.see("alice", f"bob writes for", ms=8000)
    ev(P, "alice", """(()=>{window.__seen=[];new MutationObserver(()=>{const e=document.querySelector('.wsh9 p');if(e){const t=e.textContent;const l=window.__seen.at(-1);if(!l||l[1]!==t)window.__seen.push([Date.now(),t])}}).observe(document.body,{subtree:true,childList:true,characterData:true});return 1})()""")
    ev(P, "bob", """(()=>{window.__typed=[];const t=document.querySelector('#msg');t.addEventListener('input',e=>window.__typed.push([Date.now(),t.value]));t.focus();t.setSelectionRange(9e9,9e9);return 1})()""")
    for ch in " instead of calling again":
        P.do("bob", "press", key="Space" if ch == " " else ch)
        time.sleep(0.08)
    time.sleep(1.5)
    seen, typed = ev(P, "alice", "window.__seen"), ev(P, "bob", "window.__typed")
    lat = sorted(m[0] - t for t, v in typed for m in [next((s for s in seen if s[1] == v), None)] if m)
    out.append(f"bob's keys seen on alice's page: {len(lat)} of {len(typed)}, delay median {lat[len(lat)//2] if lat else '-'} ms, most {lat[-1] if lat else '-'} ms")
    P.check("each of bob's keys reaches alice's page", len(lat) == len(typed) and lat[-1] < 1500, out[-1])
    P.shot("alice", "writing-shown"); P.shot("bob", "writing-shown")
    # 3. alice, who drives, takes bob's words in.
    ev(P, "alice", "(()=>{const t=document.querySelector('#msg');t.focus();t.select();document.execCommand('insertText',false,'Fix line 11 so it');return 1})()")
    P.click("alice", "Take in")
    v = ev(P, "alice", "document.querySelector('#msg').value")
    P.check("Take in puts bob's words in alice's box", v.endswith(WORDS + " instead of calling again"), v)
    # 4. alice writes together; both type at once under delay and loss.
    P.sees("alice", "open")
    P.see("bob", "open to you", ms=8000)
    ev(P, "alice", CHAOS + "('#msg',4,11)")
    ev(P, "bob", CHAOS + "('%s',4,29)" % BOB_BOX.replace("'", "\\'"))
    # Huddle sends a box whole now and then (a page that lagged, a link made again): here often, while letters are on their way
    ev(P, "bob", "(()=>{const go=async()=>{if(window.__done!=null)return;const r=await HUD.api.writingGet(%s);const b=r.boxes.find(x=>x.owner==='alice');"
                 "if(b)HUD.writing.got({session:%s,owner:'alice',whole:b.whole});setTimeout(go,350)};go();return 1})()" % (json.dumps(sid), json.dumps(sid)))
    until(lambda: ev(P, "alice", "window.__done") is not None and ev(P, "bob", "window.__done") is not None, 15)
    q = "(async()=>{const r=await HUD.api.writingGet(%s);const b=r.boxes.find(x=>x.owner==='alice');return b?b.whole.filter(c=>c[3]).map(c=>c[2]).join(''):null})()" % json.dumps(sid)
    def same():
        a = ev(P, "alice", "document.querySelector('#msg').value")
        b = ev(P, "bob", "document.querySelector('%s').value" % BOB_BOX.replace("'", "\\'"))
        return a if a == b == ev(P, "alice", q) == ev(P, "bob", q) else None
    t = until(same, 12)
    out.append(f"together: alice {ev(P, 'alice', 'window.__done')} changes, bob {ev(P, 'bob', 'window.__done')}, "
               f"under 0-300 ms delay and one in ten lost: {'the same text on both pages and both Huddles' if t else 'DIFFERENT'}")
    four = {"alice's page": ev(P, "alice", "document.querySelector('#msg').value"), "bob's page": ev(P, "bob", "document.querySelector('%s').value" % BOB_BOX.replace("'", "\\'")),
            "alice's Huddle": ev(P, "alice", q), "bob's Huddle": ev(P, "bob", q)}
    P.check("both boxes and both Huddles hold the same text", bool(t), out[-1] + "\n" + json.dumps(four, indent=1))
    st = ev(P, "alice", "HUD.api.writingGet(%s)" % json.dumps(sid))
    out.append(f"alice's Huddle sent {st['bytes_out']} bytes in {st['frames_out']} frames, took {st['bytes_in']} in {st['frames_in']}")
    P.shot("alice", "writing-together"); P.shot("bob", "writing-together")
    # 5. alice hides it: bob's open box goes at once.
    P.sees("alice", "mark")
    ok = until(lambda: not ev(P, "bob", "!!document.querySelector('%s')" % BOB_BOX.replace("'", "\\'")), 6)
    P.check("only the mark again takes the box from bob at once", ok)
    # 6. no words in any log or the frame log.
    # (drafts.json is the page's draft keeping, which moves to memory in the lead's fix of that fault, not here)
    leaks = [f for f in glob.glob(P.D + "/**/*", recursive=True) if os.path.isfile(f) and not f.endswith((".png", ".sqlite", "drafts.json"))
             and (SECRET in S.text_of(f) or "instead of calling again" in S.text_of(f))]
    P.check("no file of either person holds the words", not leaks, leaks)
    return out


class Older(S.Part):
    def env(self, who):
        e = super().env(who)
        if who == "bob":
            e["HUDDLE_TEST_NO_FEATURE"] = "together-v1"  # an older Huddle, as far as this goes
        return e


def shows(P, who, words):
    """`who` writes and lets the others see the words."""
    ev(P, who, "(()=>{const t=document.querySelector('#msg');t.focus();t.select();document.execCommand('insertText',false,%s);return 1})()" % json.dumps(words))
    P.sees(who, "words")


def draft():
    """What is said of one who does not get the words: that their Huddle is too old only where it is, and that they are not
    connected where that is all there is to say."""
    import signal
    import threading

    def away():
        P = S.Part("draft-away", {"alice": "mbp", "bob": "xps"})
        try:
            L.live_pair(P, drive=False)
            for who, other, want in (("bob", "alice", "alice\u2019s computer is not connected now: nobody sees your words until it is back."),
                                     ("alice", "bob", "bob is not connected now, and will see your words once back.")):
                shows(P, who, WORDS)
                P.check(f"{who} shows the words, {other} reads them", until(lambda: WORDS in P.text(other), 10), P.text(other)[-400:])
                pid, said, old = P.pid(other), False, None
                os.kill(pid, signal.SIGSTOP)  # (their computer sleeps)
                try:
                    end = time.time() + 16
                    while time.time() < end:
                        t = P.text(who)
                        old = old or ("too old" in t and t)
                        # (a link that stays away is said lost, in place of everything about it)
                        if not said and (want in t or "lost the link to bob" in t or "link to alice\u2019s computer was lost" in t):
                            said = True
                            P.shot(who, f"{other}-away")
                        time.sleep(0.25)
                finally:
                    os.kill(pid, signal.SIGCONT)
                P.check(f"{other}'s computer asleep: {who}'s page never calls its Huddle too old", not old, (old or "")[-500:])
                P.check("... and says what is so", said, P.text(who)[-500:])
                if who == "bob":  # (long asleep, the link is said lost: he joins again)
                    until(lambda: "Join again" in P.text("bob") or "not connected now" not in P.text("bob"), 30)
                    time.sleep(2)
                    if "Join again" in P.text("bob"):
                        P.click("bob", "Join again")
                        until(lambda: "Suggest to alice" in P.text("bob"), 20)
        except Exception as e:
            P.check("ran", False, f"{type(e).__name__}: {e}")
        P.finish()
        return P

    def old():
        P = Older("draft-old", {"alice": "mbp", "bob": "xps"})
        try:
            L.live_pair(P, drive=False)
            P.check("bob's Huddle too old: alice reads so", until(lambda: "bob\u2019s Huddle is too old to show words as they are written" in P.text("alice"), 15), P.text("alice")[-600:])
            P.check("... and not that he is not connected", "not connected" not in P.text("alice"))
            P.shot("alice", "bob-old")
        except Exception as e:
            P.check("ran", False, f"{type(e).__name__}: {e}")
        P.finish()
        return P
    out = []
    ts = [threading.Thread(target=lambda f=f: out.append(f())) for f in (away, old)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    bad = [r for P in out for r in P.results if not r[1]]
    print("draft: fine" if not bad else f"draft: {len(bad)} failed")
    sys.exit(bool(bad) or len(out) < 2)


if __name__ == "__main__":
    if "draft" in sys.argv:
        draft()
    P = S.Part("writing", {"alice": "mbp", "bob": "xps"})
    try:
        L.live_pair(P)
        for line in run(P):
            print(line)
    except Exception as e:
        P.check("ran", False, f"{type(e).__name__}: {e}")
        for w in P.opened:
            P.shot(w, "failed")
    P.finish()
    bad = [r for r in P.results if isinstance(r, tuple) and not r[1]]
    print("\n".join(f"BAD: {r[0]}: {str(r[2:])[:300]}" for r in bad) or "writing: fine")
    sys.exit(bool(bad))
