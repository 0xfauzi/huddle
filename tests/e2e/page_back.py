"""Coming back, in the page against real daemons (page_story's Part: a HOME and a HUDDLE_HOME of their own per person,
Chromium through page_story_browser.js): after a stop, a restart, a sleep or a busy moment, every open page and
session finds its way back by itself.

    build && clean python3 tests/e2e/page_back.py [part ...]

- stop: alice's page is open; she stops Huddle by hand (`huddle stop`) and opens it again a while later (the app
  entry's `huddle page --app`). The page she left open says Huddle stopped, and comes back by itself on the same port,
  with what it showed; the new launch opens on that port too.
- taken: the same, but while Huddle is stopped another program takes the page's port. Huddle starts on another port,
  and the old page says that another program now uses its address, rather than looking for ever.
- relay: alice moves the team to a relay of its own while bob's Huddle runs with no service and no page open (as on a
  computer where Huddle was started by a command). bob's Huddle restarts for the new relay, and starts its next self:
  it runs, and reaches alice through the relay, without bob doing anything.
- asleep: alice hosts her Codex session from the page and bob joins it. Her computer sleeps for 45 s (her Huddle
  stopped with SIGSTOP), long enough for the link to close; bob suggests 10 s into it. When she wakes, bob's Huddle
  joins again by itself, and the suggestion reaches her exactly once. Then bob's computer sleeps, and alice takes his
  right back meanwhile: when he wakes, his Huddle asks once, is refused, says why, and does not ask again.
- window: bob's messages to alice's agent are held for her. She passes one on, and closes Huddle's window without an
  answer: the page says so at once, with the buttons again. She passes it on again and answers: the page says what
  came of it at once, not at its next look.
- typing: alice types a folder's full path for a new session while her page redraws often (as on a busy team, where
  views change every few seconds; on a busy computer the typing itself is slow). What she typed is all there, and
  "Start in <path>" names it whole (page_story's live part once read "Start in /tmp/h" under load).
- missed: a page whose event stream is down at the moment Huddle restarts (a busy computer: the stream was being
  opened again, or the page was still loading) never hears the restart. It still comes back by itself, with the code
  it was given when it opened, instead of staying out with 403s.
"""
import json, os, re, signal, socket, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
from page_story import BIN, Step, until, text_of


def Part(name, people):
    P = S.Part(name, people)
    if os.environ.get("HUDDLE_STORY_SCALE"):
        import page_loose
        P.B = page_loose._Scaled(P.B, float(os.environ["HUDDLE_STORY_SCALE"]))
    return P


def ev(P, who, js):
    return P.B("eval", who, js=js).get("value")


def api(P, who, js):
    """Calls the page's own API (HUD.api), as its buttons do."""
    return ev(P, who, f"(async()=>{{try{{return await HUD.api.{js}}}catch(e){{return {{error:String(e)}}}}}})()")


def port_of(P, who):
    return int(ev(P, who, "location.port") or 0)


def back_on_its_own(P, who, limit=30):
    """The open page reaches Huddle again and its bar is gone."""
    return until(lambda: api(P, who, "alive()") is True and not ev(P, who, "!!document.getElementById('halt')"), limit)


def requests_to(P, who, path):
    return ev(P, who, f"performance.getEntriesByType('resource').filter(e=>new URL(e.name).pathname==='{path}')"
                      ".map(e=>e.responseStatus)") or []


def part_stop():
    P = Part("stop", {"alice": "mbp"})
    try:
        P.open_huddle("alice")
        P.see("alice", "Start a session")
        port = port_of(P, "alice")
        P.cli("alice", "stop")
        P.see("alice", "Huddle on this computer stopped", ms=20000)
        P.shot("alice", "stopped")
        P.says_true("alice", "Huddle stopped by hand")
        time.sleep(8)
        P.check("while Huddle is stopped, the page does not say it is back", api(P, "alice", "alive()") is False)
        # every frame of the return: while the bar stands over the page, the page under it is pale (one never sees its
        # words over the first line of a page one can use), and the bar is gone within a second and a half
        ev(P, "alice", """(()=>{const R=window.ret9={over:0,from:null,gone:null};const f=()=>{const b=document.querySelector('#halt'),n=performance.now(),
 back=/Huddle is back/.test(b?.textContent||'');if(back){R.from??=n;if(!document.body.classList.contains('stopped9')||+getComputedStyle(document.querySelector('#scroll')).opacity>.5)R.over++}
 else if(R.from!=null&&!b){R.gone=n;return}requestAnimationFrame(f)};f();return 1})()""")
        t0 = time.time()
        opened = os.path.join(P.D, "opened-alice")
        before = len(text_of(opened).split())
        subprocess.run([BIN, "page", "--app"], env=P.env("alice"), capture_output=True, timeout=120,
                       stdin=subprocess.DEVNULL)
        ok = back_on_its_own(P, "alice")
        P.check(f"opened again, the page left open came back by itself ({time.time() - t0:.1f} s)", ok,
                P.text("alice")[:600])
        P.check("on the same port", port_of(P, "alice") == port)
        new = until(lambda: text_of(opened).split()[before:] or None, 20) or []
        P.check("and the new launch opens on that port too", new and f"127.0.0.1:{port}/" in text_of(new[-1]),
                new and text_of(new[-1])[:300])
        P.shot("alice", "back")
        P.see("alice", "Huddle is back", not_=True, ms=8000)
        r = until(lambda: (lambda v: v if v and v.get("gone") else None)(ev(P, "alice", "window.ret9")), 5) or ev(P, "alice", "window.ret9")
        P.check("\"Huddle is back.\" is said over the pale page only, and goes within 1.5 s",
                r and r.get("gone") and r["over"] == 0 and r["gone"] - r["from"] < 1500, r)
        # a second stop and start, now with a team: the page comes back to the team
        P.cli("alice", "init", "acme", "--as", "alice", "--no-setup")
        P.see("alice", "acme", ms=30000)
        P.cli("alice", "stop")
        P.see("alice", "Huddle on this computer stopped", ms=20000)
        P.cli("alice", "team")
        P.check("started by any command, the page came back again", back_on_its_own(P, "alice"), P.text("alice")[:600])
        P.see("alice", "acme")
    except Step as e:
        P.check("the part went through", False, e)
    finally:
        P.finish()
    return P


def part_taken():
    P = Part("taken", {"alice": "mbp"})
    other = None
    try:
        P.open_huddle("alice")
        P.see("alice", "Start a session")
        port = port_of(P, "alice")
        P.cli("alice", "stop")
        P.see("alice", "Huddle on this computer stopped", ms=20000)
        # another program takes the port while Huddle is stopped
        def free():
            try:
                socket.create_connection(("127.0.0.1", port), 0.3).close()
                return False
            except OSError:
                return True
        until(free, 10)
        other = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"],
                                 cwd=P.D, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        until(lambda: not free(), 10)
        subprocess.run([BIN, "page", "--app"], env=P.env("alice"), capture_output=True, timeout=120,
                       stdin=subprocess.DEVNULL)
        P.see("alice", "Another process is using this port", ms=20000)
        P.shot("alice", "taken")
        P.says_true("alice", "the port taken")
    except Step as e:
        P.check("the part went through", False, e)
    finally:
        if other:
            other.kill()
        P.finish()
    return P


# The page's stream, cut and held from the page's side (as a busy computer holds it): reads of a stream fail once CUT
# is set, and a new /events waits while HOLD is set, then fails as a cut connection does.
HOLD_JS = """(()=>{if(window.__held)return true;window.__held=true;const F=window.fetch.bind(window);
 window.fetch=(u,o)=>String(u)==='/events'&&window.HOLD?new Promise((_,rej)=>{(window.WAIT=window.WAIT||[]).push(()=>rej(new TypeError('Failed to fetch')))}):F(u,o);
 const R=ReadableStreamDefaultReader.prototype.read;ReadableStreamDefaultReader.prototype.read=function(){return window.CUT?Promise.reject(new TypeError('network error')):R.call(this)};return true})()"""


def part_missed():
    P = Part("missed", {"alice": "mbp"})
    try:
        P.cli("alice", "init", "acme", "--as", "alice", "--no-setup")
        P.open_huddle("alice")
        P.see("alice", "acme", ms=30000)
        ev(P, "alice", HOLD_JS)
        ev(P, "alice", "window.HOLD=true;window.CUT=true;true")
        # the stream breaks at its next ping (every 10 s) and the page asks for a new one, which is held
        P.check("the page's stream is down", until(lambda: ev(P, "alice", "(window.WAIT||[]).length>0"), 30))
        ev(P, "alice", "window.CUT=false;true")
        old = P.pid("alice")
        code = os.path.join(P.D, "code")
        os.makedirs(code, exist_ok=True)
        out = P.cli("alice", "folder", code, "off")
        P.check("Huddle restarted meanwhile", until(lambda: P.pid("alice") not in (0, old), 30), out)
        time.sleep(1)
        # the held request fails now, as a cut one does, and the page finds Huddle answering, but not to it
        ev(P, "alice", "window.HOLD=false;(window.WAIT||[]).forEach(f=>f());true")
        t0 = time.time()
        ok = back_on_its_own(P, "alice")
        P.check(f"the page came back by itself, though it never heard the restart ({time.time() - t0:.1f} s)", ok,
                P.text("alice")[:600])
        P.check("with the code it was given when it opened (/resume answered 200)",
                200 in requests_to(P, "alice", "/resume"), requests_to(P, "alice", "/resume"))
        P.see("alice", "acme")
        P.shot("alice", "missed-back")
    except Step as e:
        P.check("the part went through", False, e)
    finally:
        P.finish()
    return P


def alive_pid(pid):
    return pid and os.path.exists(f"/proc/{pid}") and "huddle" in text_of(f"/proc/{pid}/cmdline") \
        and " Z " not in text_of(f"/proc/{pid}/stat")


def part_relay():
    P = Part("relay", {"alice": "mbp", "bob": "xps"})
    serve = None
    try:
        S.team_cli(P)
        bob = P.pid("bob")
        key = P.cli("alice", "relay", "key").split()[-1]
        s = socket.socket()
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
        s.close()
        serve = subprocess.Popen([BIN, "relay", "serve", "--listen", f"127.0.0.1:{port}", "--team", key],
                                 env=P.env("alice"), stdout=open(os.path.join(P.D, "serve.log"), "w"),
                                 stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL)
        until(lambda: "listen" in text_of(os.path.join(P.D, "serve.log")).lower() or None, 10)
        out = P.in_terminal("alice", "relay", f"http://127.0.0.1:{port}")
        P.check("alice moved the team to its relay", "now uses its own relay" in out, out[-900:])
        # bob does nothing: no command (one would start his Huddle), no page
        moved = until(lambda: P.pid("bob") not in (0, bob) and alive_pid(P.pid("bob")), 60)
        P.check("bob's Huddle restarted for the new relay", moved, text_of(os.path.join(P.hh("bob"), "daemon.log"))[-800:])
        time.sleep(5)
        P.check("and it still runs, with no service and no page to start it", alive_pid(P.pid("bob")),
                text_of(os.path.join(P.hh("bob"), "daemon.log"))[-800:])
        P.check("alice's computer and bob's are linked again", until(lambda: re.search(r"(direct|relay) \d", P.cli("alice", "team")
                                                                            .split("  bob ", 1)[-1][:200]), 60),
                P.cli("alice", "team"))
    except Step as e:
        P.check("the part went through", False, e)
    finally:
        P.finish()
        if serve:
            serve.kill()
    return P


def part_asleep():
    import page_sessions as PS
    P = Part("asleep", {"alice": "mbp", "bob": "xps"})
    try:
        cx, code, sid = PS.codex_setup(P)
        PS.host_it(P, sid)
        j = PS.api(P, "bob", f"joinSession('alice',{json.dumps(sid)})")
        P.check("bob joins alice's session", (j.get("joined") or {}).get("joined"), j)
        pid = P.pid("alice")
        os.kill(pid, signal.SIGSTOP)
        t, seen, sent, late = time.time(), [], None, None
        try:
            while time.time() - t < 45:
                jb = PS.api(P, "bob", "hosting(0,0)").get("joined") or {}
                now = (jb.get("joined"), jb.get("host_online"), jb.get("why"))
                if not seen or seen[-1][1] != now:
                    seen.append((round(time.time() - t), now))
                if sent is None and time.time() - t > 3:  # (nothing tells bob yet that she is gone)
                    sent = PS.api(P, "bob", "suggest('Are you there?')")
                if late is None and jb.get("joined") is False:
                    late = PS.api(P, "bob", "suggest('Said while you were gone')")
                time.sleep(2)
            P.shot("bob", "asleep-host")
        finally:
            os.kill(pid, signal.SIGCONT)
        print("bob's join while alice's computer slept (s, (joined, host_online, why)):", seen, flush=True)
        P.check("the link closed while alice's computer slept (bob's join ended)", any(x[1][0] is False for x in seen), seen)
        P.check("once the link is closed, bob is told that nothing was sent", "nothing was sent" in json.dumps(late), late)
        P.check("what bob's Huddle says meanwhile is plain and true",
                any("joins again by itself" in (x[1][2] or "") for x in seen), seen)
        t = time.time()
        r = PS.poll(P, "bob", "hosting(0,0)", lambda r: (r.get("joined") or {}).get("joined") is True, 60, 1)
        P.check(f"alice wakes: bob is in her session again by himself ({time.time() - t:.0f} s)",
                (r.get("joined") or {}).get("joined") is True, r.get("joined"))
        def waiting():
            h = PS.hosted_of(PS.api(P, "alice", "hosting(0,0)"), sid) or {}
            return [x["text"] for x in h.get("waiting", [])]
        until(lambda: "Are you there?" in waiting(), 20)
        time.sleep(4)
        P.check("the suggestion bob sent into the sleep reached alice, once", waiting().count("Are you there?") == 1,
                waiting())
        rows = PS.api(P, "bob", "hosting(0,0)").get("rows") or []
        P.check("bob's page hears it waits for alice", any(r.get("state") == "queued" for r in rows),
                [(r.get("kind"), r.get("state"), r.get("note")) for r in rows][-8:])
        P.shot("bob", "asleep-back")
        P.shot("alice", "asleep-back")
        # bob's computer sleeps; alice takes his right back meanwhile
        bpid = P.pid("bob")
        os.kill(bpid, signal.SIGSTOP)
        try:
            # the link closes (as for alice's sleep) before alice acts
            until(lambda: "offline" in P.cli("alice", "team").split("  bob ", 1)[-1][:80], 70, 2)
            out = P.in_terminal("alice", "revoke", "--to", "bob")
            P.check("alice took bob's rights back while his computer slept", "bob" in out, out)
        finally:
            os.kill(bpid, signal.SIGCONT)
        t = time.time()
        r = PS.poll(P, "bob", "hosting(0,0)", lambda r: (r.get("joined") or {}).get("joined") is False
                    and "joins again" not in ((r.get("joined") or {}).get("why") or ""), 60, 1)
        jb = r.get("joined") or {}
        print(f"bob woke {time.time() - t:.0f} s ago; his join says:", jb.get("joined"), jb.get("why"), flush=True)
        P.check("bob wakes: his Huddle says he is out, and why", jb.get("joined") is False and jb.get("why"), jb)
        time.sleep(15)
        asks = text_of(os.path.join(P.hh("alice"), "daemon.log")).count("asked to join a session: refused")
        P.check("and it asked to join again once only", asks == 1, asks)
        P.check("and stays out", (PS.api(P, "bob", "hosting(0,0)").get("joined") or {}).get("joined") is False)
        P.shot("bob", "asleep-out")
    except Step as e:
        P.check("the part went through", False, e)
    finally:
        P.finish()
    return P


def part_window():
    import page_sessions as PS
    P = Part("window", {"alice": "mbp", "bob": "xps"})
    try:
        S.team_cli(P)
        code = S.checkout(P, "alice")
        PS.project_cli(P, code)
        cx = PS.Codex(P, "alice", code)
        cx.start()
        cx.prompt("Add a test for a()")
        P.open_huddle("alice")
        P.click("alice", "Team")
        P.click("alice", "This computer")
        P.see("alice", "Messages from teammates\u2019 agents to yours")
        P.click("alice", "Project")
        for n, text in enumerate(("Can I join your session?", "Shall I take the tests?")):
            out = P.cli("bob", "send", "alice/api-codex", text, "--from", "bob/terminal")
            P.check(f"bob's message {n + 1} is held for alice", until(lambda: text in P.cli("alice", "held"), 20), out)
        P.see("alice", "Can I join your session?", ms=30000)
        # the first: the window is closed without an answer
        P.click("alice", "Give it to Codex")
        code_ = P.code_shown("alice")
        P.answer_window("alice", cancel=True)
        t = time.time()
        P.see("alice", "The dialog closed without an answer.", ms=10000)
        P.check(f"closed: the page says so at once ({time.time() - t:.1f} s), not the code",
                time.time() - t < 3 and code_ not in P.text("alice"), P.text("alice")[:1500])
        P.shot("alice", "window-closed")
        P.says_true("alice", "the window closed")
        # again, and answered
        P.click("alice", "Give it to Codex")
        P.confirm("alice")
        t = time.time()
        P.see("alice", "Type", not_=True, ms=10000)
        took = time.time() - t
        P.shot("alice", "window-answered")
        txt = P.text("alice")
        P.check(f"answered: the page says what came of it at once ({took:.1f} s)", took < 3
                and "The dialog closed without an answer." not in txt, txt[:1500])
        print(txt[:1500], flush=True)
    except Step as e:
        P.check("the part went through", False, e)
    finally:
        P.finish()
    return P


def part_typing():
    import page_sessions as PS
    P = Part("typing", {"alice": "mbp", "bob": "xps"})
    try:
        S.team_cli(P)
        code = S.checkout(P, "alice")
        PS.project_cli(P, code)
        P.open_huddle("alice")
        # nothing ran in api yet: the day offers Start a session, which opens the New session row
        P.click("alice", "Start a session", ms=30000)
        P.see("alice", "New session", ms=10000)
        P.click("alice", "a folder")
        P.see("alice", "Check it", ms=20000)
        # the page redraws every 40 ms while the field has the focus (a view that changes, many times over)
        ev(P, "alice", "window.__r=setInterval(()=>{if((document.activeElement?.dataset?.k||'').startsWith('f:Another'))"
                       "HUD.core.redraw()},40);true")
        try:
            P.fill("alice", "Another folder, as its full path", code)
        finally:
            ev(P, "alice", "clearInterval(window.__r);true")
        got = ev(P, "alice", "document.querySelector('[data-k=\"f:Another folder, as its full path\"]')?.value")
        P.check("all of what alice typed is in the field", got == code, f"{got!r} != {code!r}")
        P.click("alice", "Check it")
        P.see("alice", "Start in ~/code/api", ms=10000)
        P.check("and the button names the whole path", True)
    except Step as e:
        P.check("the part went through", False, e)
    finally:
        P.finish()
    return P


def part_asleep2():
    """A suggestion that already waited for alice when her computer slept, and a session she ends while bob's sleeps."""
    import page_sessions as PS
    P = Part("asleep2", {"alice": "mbp", "bob": "xps"})
    try:
        cx, code, sid = PS.codex_setup(P)
        PS.host_it(P, sid)
        j = PS.api(P, "bob", f"joinSession('alice',{json.dumps(sid)})")
        P.check("bob joins alice's session", (j.get("joined") or {}).get("joined"), j)
        PS.api(P, "bob", "suggest('Before the sleep')")
        def waiting():
            h = PS.hosted_of(PS.api(P, "alice", "hosting(0,0)"), sid) or {}
            return [x["text"] for x in h.get("waiting", [])]
        P.check("bob's suggestion waits for alice", until(lambda: "Before the sleep" in waiting(), 20), waiting())
        pid = P.pid("alice")
        os.kill(pid, signal.SIGSTOP)
        try:
            until(lambda: (PS.api(P, "bob", "hosting(0,0)").get("joined") or {}).get("joined") is False, 70, 2)
            time.sleep(3)
        finally:
            os.kill(pid, signal.SIGCONT)
        r = PS.poll(P, "bob", "hosting(0,0)", lambda r: (r.get("joined") or {}).get("joined") is True, 60, 1)
        P.check("alice wakes: bob is back in by himself", (r.get("joined") or {}).get("joined") is True, r.get("joined"))
        until(lambda: "Before the sleep" in waiting(), 20)
        time.sleep(4)
        P.check("the suggestion that waited before the sleep still waits for alice, once",
                waiting().count("Before the sleep") == 1, waiting())
        rows = PS.api(P, "bob", "hosting(0,0)").get("rows") or []
        print("bob's rows:", [(r.get("kind"), r.get("state"), r.get("note")) for r in rows][-8:], flush=True)
        P.shot("bob", "asleep2-back")
        # bob's computer sleeps; alice ends the session meanwhile
        bpid = P.pid("bob")
        os.kill(bpid, signal.SIGSTOP)
        try:
            until(lambda: "offline" in P.cli("alice", "team").split("  bob ", 1)[-1][:80], 70, 2)
            e = PS.api(P, "alice", f"hostEnd({json.dumps(sid)})")
            P.check("alice stops hosting while bob's computer sleeps", not (e or {}).get("error"), e)
        finally:
            os.kill(bpid, signal.SIGCONT)
        r = PS.poll(P, "bob", "hosting(0,0)", lambda r: (r.get("joined") or {}).get("joined") is False
                    and "joins again" not in ((r.get("joined") or {}).get("why") or ""), 60, 1)
        jb = r.get("joined") or {}
        print("bob's join says:", jb.get("joined"), jb.get("why"), flush=True)
        P.check("bob wakes: he is out, and his page says why", jb.get("joined") is False and jb.get("why"), jb)
        time.sleep(15)
        P.check("and stays out", (PS.api(P, "bob", "hosting(0,0)").get("joined") or {}).get("joined") is False)
        P.shot("bob", "asleep2-out")
    except Step as e:
        P.check("the part went through", False, e)
    finally:
        P.finish()
    return P


def open_more(P, who, name, width, dark=False, scale=2):
    """Another page of `who`'s, in its own browser window: the app entry run again, opened at a size and scheme."""
    f = os.path.join(P.D, f"opened-{who}")
    before = len(text_of(f).split())
    subprocess.run([BIN, "page", "--app"], env=P.env(who), capture_output=True, timeout=120, stdin=subprocess.DEVNULL)
    files = until(lambda: text_of(f).split()[before:] or None, 30) or []
    o = P.B("open", name, file=files[-1], width=width, height=900 if width > 500 else 860, dark=dark, scale=scale)
    if not o.get("ok"):
        raise Step(f"no page for {name}: {o}")
    P.opened[name] = True


def shot(P, n, what):
    os.makedirs(S.SHOTS, exist_ok=True)
    P.B("shot", n, path=os.path.join(S.SHOTS, f"looks-{what}-{n}.png"))


def part_looks():
    """Four windows of alice's at 1440, 720 and 400, light and dark: each says Huddle stopped, each comes back; then the
    port taken, said in each."""
    P = Part("looks", {"alice": "mbp"})
    other = None
    W = {"w1440": (1440, False), "w720d": (720, True), "w400": (400, False), "w400d": (400, True)}
    try:
        P.cli("alice", "init", "acme", "--as", "alice", "--no-setup")
        for n, (w, d) in W.items():
            open_more(P, "alice", n, w, d)
            P.see(n, "acme", ms=30000)
        port = port_of(P, "w1440")
        P.check("every window has one address", all(port_of(P, n) == port for n in W))
        P.cli("alice", "stop")
        for n in W:
            P.see(n, "Huddle on this computer stopped", ms=20000)
            shot(P, n, "stopped")
        P.check("the keyboard lands on Try now", all(ev(P, n, "document.activeElement?.textContent") == "Try now" for n in W),
                [ev(P, n, "document.activeElement?.textContent") for n in W])
        P.check("the bar fits each width (nothing wider than the window)",
                all(ev(P, n, "document.getElementById('halt').scrollWidth<=innerWidth") for n in W))
        time.sleep(5)
        subprocess.run([BIN, "page", "--app"], env=P.env("alice"), capture_output=True, timeout=120, stdin=subprocess.DEVNULL)
        P.check("all four windows came back by themselves", all(back_on_its_own(P, n) for n in W))
        for n in W:
            shot(P, n, "back")
        P.cli("alice", "stop")
        for n in W:
            P.see(n, "Huddle on this computer stopped", ms=20000)
        def free():
            try:
                socket.create_connection(("127.0.0.1", port), 0.3).close()
                return False
            except OSError:
                return True
        until(free, 10)
        other = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"],
                                 cwd=P.D, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        until(lambda: not free(), 10)
        for n in W:
            P.see(n, "Another process is using this port", ms=20000)
            shot(P, n, "taken")
        P.check("the taken bar fits each width", all(ev(P, n, "document.getElementById('halt').scrollWidth<=innerWidth") for n in W))
        other.kill(); other.wait(); other = None
        P.see("w720d", "Huddle on this computer stopped", ms=15000)
        P.check("the other program let go: the page says Huddle is stopped again", True)
        subprocess.run([BIN, "page", "--app"], env=P.env("alice"), capture_output=True, timeout=120, stdin=subprocess.DEVNULL)
        P.check("once the other program let go, the windows came back", all(back_on_its_own(P, n, 40) for n in W),
                [P.text(n)[:200] for n in W])
    except Step as e:
        P.check("the part went through", False, e)
    finally:
        if other:
            other.kill()
        P.finish()
    return P


PARTS = {"looks": part_looks, "asleep2": part_asleep2, "typing": part_typing, "window": part_window, "asleep": part_asleep, "relay": part_relay, "stop": part_stop, "taken": part_taken, "missed": part_missed}

if __name__ == "__main__":
    names = sys.argv[1:] or list(PARTS)
    out = {}
    ts = [threading.Thread(target=lambda n=n: out.__setitem__(n, PARTS[n]())) for n in names]
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    res = [r for P in out.values() if P for r in P.results]
    bad = [n for n, ok in res if not ok]
    stopped = [n for n in names if not out.get(n)]  # an unknown part, or one that stopped with an error before its checks
    print(f"\n{len(res) - len(bad)}/{len(res)} checks passed" + (f"; failed: {bad}" if bad else "")
          + (f"; did not run: {stopped}" if stopped else ""), flush=True)
    if not bad and not stopped:
        import shutil
        shutil.rmtree(S.TOP, ignore_errors=True)
    sys.exit(1 if bad or stopped else 0)
