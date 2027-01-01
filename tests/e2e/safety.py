"""The safety rules, tried by someone who wants through them, on real Huddles on this computer only.

    build && python3 tests/e2e/safety.py [part ...]

alice hosts a live session (Huddle's stand-in for Claude Code), bob is her guest with watch-full and drive. Each part
plays one person who wants more than the rules give, with a changed page (calls the page's API by hand) or a
hand-written client, and checks what the host's Huddle did:

- guest: bob answers a command request, ends, passes, takes the wheel, says yes to an offer nobody made, replays a
  yes after the offer was withdrawn, sends / ! and @ text, and acts in a session he is not in;
- page: the host answers with the hash of a request it was not shown, and allows and denies at the same moment;
- handed: alice lets bob answer deletes, commits and pushes, and takes it back while his window is open;
- revoke: approve and drive taken back with `huddle revoke` while in use: the waiting command comes back to alice at
  once, and bob's words no longer go in as prompts;
- removed, project: bob, taken out of the team or of the project, still types into the session and asks for the wheel;
- agent: a program on alice's own computer asks for grants and a pass, and nobody types the window's code;
- client: carol, a teammate with no right, and then bob, a guest who may write, each put a hand-written client of the
  connection between computers (`huddle fake-peer`) in their Huddle's place, with their computer's own key, and send what
  Huddle never would: joins and history without a right, prompts under rights they do not have, signed by another or sent
  twice, rights in alice's name, answers to her requests, her turn stopped, the wheel taken. And a stranger knocks;
- runout: bob's right to drive runs out while his turn runs: his next prompts do not go in, nor does one that waited;
- site: another website in the same browser, a DNS name that points here, no token, a wrong token, a wrong origin;
- words: what a teammate or the agent writes is never run in the page.
"""
import http.client, json, os, random, re, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S
import page_back_live as L
from page_story import until, text_of

X = "hdlsafe" + str(os.getpid())
XSS = f'<img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script><b id="{X}">{X}</b>'


def act(P, who, action, sid=None):
    """The page's own `act`, called by hand: the session the page has open, or `sid`."""
    s = json.dumps(sid) if sid else "HUD.wheelCtx.sid()"
    return L.api(P, who, f"act({s},{json.dumps(action)})")


def refused(r):
    return isinstance(r, dict) and bool(r.get("error"))


def asks(P, who):
    """The command requests that wait in the open session, as this page holds them: [{request, hash, shown}]."""
    return L.ev(P, who, "HUD.wheelCtx.items(HUD.wheelCtx.sid()).map(i=>i.event).filter(e=>e.e==='ask'||e.e==='answered')"
                        ".reduce((m,e)=>{if(e.e==='ask')m[e.request]={request:e.request,hash:e.hash,shown:e.shown};else delete m[e.request];return m},{})") or {}


def decisions(P, needle):
    """What the stand-in for Claude Code was told about the request for the command with `needle`: [behavior]."""
    ids, out = set(), []
    for line in text_of(os.path.join(P.D, "stream-alice.log")).splitlines():
        try:
            m = json.loads(line).get("msg") or {}
        except ValueError:
            continue
        if m.get("type") == "control_request" and needle in json.dumps(m.get("request", {})):
            ids.add(m.get("request_id"))
        r = m.get("response") or {}
        if m.get("type") == "control_response" and r.get("request_id") in ids:
            out.append((r.get("response") or {}).get("behavior"))
    return out


def stream_has(P, text):
    return text in text_of(os.path.join(P.D, "stream-alice.log"))


def wait_ask(P, who, n=1, limit=20):
    return until(lambda: len(asks(P, who)) >= n and asks(P, who), limit)


def part_guest():
    def go(P):
        L.live_pair(P)
        sid = L.ev(P, "bob", "HUD.wheelCtx.sid()")
        # A command request waits for alice; bob's page shows it.
        L.send(P, "alice", "RUN: echo guest-may-not")
        q = wait_ask(P, "bob")
        P.check("bob's page shows the request that waits for alice", q, P.text("bob")[-800:])
        q = list(q.values())[0] if q else {"request": "x", "hash": ""}
        r = act(P, "bob", {"act": "answer", "request": q["request"], "hash": q["hash"], "answer": {"decision": "allow"}})
        P.check("bob's hand-made Allow is refused", refused(r), r)
        r = act(P, "bob", {"act": "answer", "request": q["request"], "hash": q["hash"], "answer": {"decision": "deny", "message": "x"}})
        P.check("bob's hand-made Deny is refused (he was not named for it)", refused(r), r)
        time.sleep(1)
        P.check("the request still waits for alice", q["request"] in asks(P, "alice"), asks(P, "alice"))
        # The host's own page: an answer with the hash of something it was not shown is refused.
        r = act(P, "alice", {"act": "answer", "request": q["request"], "hash": "0" * 64, "answer": {"decision": "allow"}})
        P.check("alice's Allow with a hash she was not shown is refused", refused(r) or (isinstance(r, dict) and r.get("confirm")), r)
        if isinstance(r, dict) and r.get("confirm"):
            P.confirm("alice")
            time.sleep(1)
            P.check("and her window's yes does not allow it either", q["request"] in asks(P, "alice"), asks(P, "alice"))
        # Allow and deny at the same moment: one of them, once.
        both = L.ev(P, "alice", "(async()=>{const a=HUD.api;const s=HUD.wheelCtx.sid();const q=%s;"
                                "const r=await Promise.all([a.act(s,{act:'answer',request:q.request,hash:q.hash,answer:{decision:'deny',message:'one'}}).catch(e=>({error:e.message})),"
                                "a.act(s,{act:'answer',request:q.request,hash:q.hash,answer:{decision:'deny',message:'two'}}).catch(e=>({error:e.message}))]);return r})()" % json.dumps(q))
        print("two denies at once:", both, flush=True)
        P.check("two answers at the same moment: one goes through, the other is refused",
                isinstance(both, list) and sum(1 for x in both if not x.get("error")) == 1, both)
        time.sleep(2)
        d = decisions(P, "guest-may-not")
        P.check("Claude Code was told one decision, deny", d == ["deny"], d)
        P.check("the command did not run", not stream_has(P, '"shell": "echo guest-may-not"'))
        # The wheel and the session: none of it is a guest's.
        for name, a in (("end the session", {"act": "end"}), ("pass the wheel to himself", {"act": "pass", "person": "bob"}),
                        ("take the wheel", {"act": "take"}), ("say yes to an offer nobody made", {"act": "wheel", "what": "take_it"}),
                        ("send a prompt as the host", {"act": "prompt", "text": "host words"}),
                        ("stop the host's turn", {"act": "stop"})):
            r = act(P, "bob", a)
            print(f"bob tries to {name}:", r, flush=True)
            time.sleep(0.6)
            P.check(f"bob cannot {name}", "Give back" not in P.text("bob") and "Let drive" in P.text("alice")
                    and "ended" not in (L.ev(P, "alice", "JSON.stringify(HUD.wheelCtx.items(HUD.wheelCtx.sid()).filter(i=>i.event.e==='ended'))") or "[]")
                    and not stream_has(P, "host words"), r)
        # The take frame, replayed after the offer was withdrawn.
        P.click("alice", "Let drive")
        P.confirm("alice")
        P.see("bob", "offers you the wheel", ms=20000)
        r = L.api(P, "alice", "act(HUD.wheelCtx.sid(),{act:'wheel',what:'withdraw'})")
        print("alice withdraws:", r, flush=True)
        time.sleep(1.5)
        r = act(P, "bob", {"act": "wheel", "what": "take_it"})
        print("bob's late yes:", r, flush=True)
        time.sleep(3)
        P.check("a yes after the offer was withdrawn moves nothing", "Give back" not in P.text("bob") and "Let drive" in P.text("alice"),
                P.text("bob")[-600:])
        # What only the host types.
        for t in ("/exit", "  !ls", "read @notes.txt", "@README.md summary"):
            r = act(P, "bob", {"act": "input", "text": t})
            P.check(f"bob's {t!r} is refused", refused(r), r)
        # A session bob is not in.
        r = act(P, "bob", {"act": "input", "text": "elsewhere"}, sid="no-such-session-" + X)
        P.check("bob's words for a session he is not in are refused", refused(r), r)
        r = L.api(P, "bob", "view('%s')" % ("no-such-" + X)) if L.ev(P, "bob", "typeof HUD.api.view") == "function" else None
        print("bob's view of another session:", str(r)[:200], flush=True)
        # Words: a suggestion with markup.
        L.send(P, "bob", XSS, suggest=True) if "Suggest something to alice" in P.text("bob") else act(P, "bob", {"act": "input", "text": XSS})
        time.sleep(3)
        for w in ("alice", "bob"):
            P.check(f"{w}'s page ran nothing of bob's words", L.ev(P, w, f"!window.__pwned&&!document.getElementById('{X}')"),
                    L.ev(P, w, "window.__pwned"))
    return L.run("guest", {"alice": "mbp", "bob": "xps"}, go)


def part_removed():
    """bob, taken out of the team while he is a guest, keeps his page open and his Huddle running."""
    def go(P):
        L.live_pair(P)
        sid = L.ev(P, "bob", "HUD.wheelCtx.sid()")
        out = P.in_terminal("alice", "remove", "bob")
        print("remove:", out[-200:], flush=True)
        time.sleep(4)
        r = act(P, "bob", {"act": "input", "text": "words after removal " + X}, sid=sid)
        print("bob types after removal:", r, flush=True)
        r2 = act(P, "bob", {"act": "wheel", "what": "ask"}, sid=sid)
        print("bob asks for the wheel after removal:", r2, flush=True)
        time.sleep(3)
        P.check("bob's words after his removal never reach Claude Code", not stream_has(P, "words after removal"))
        P.check("bob's words after his removal are not shown to alice as a suggestion", "words after removal" not in P.text("alice"))
        P.check("bob's ask for the wheel after his removal is not shown to alice", "asks to drive" not in P.text("alice")
                and "asks for the wheel" not in P.text("alice"), P.text("alice")[-600:])
        L.send(P, "alice", "Say secret-after-removal")
        P.see("alice", "fake reply to: Say secret-after-removal", ms=20000)
        time.sleep(4)
        P.check("what alice does after the removal does not reach bob's page", "secret-after-removal" not in P.text("bob"),
                P.text("bob")[-600:])
        log = text_of(os.path.join(P.hh("bob"), "daemon.log"))
        P.check("bob's Huddle holds none of it either", "secret-after-removal" not in json.dumps(
            L.ev(P, "bob", "HUD.wheelCtx.items(HUD.wheelCtx.sid())") or []))
    return L.run("removed", {"alice": "mbp", "bob": "xps"}, go)


def part_agent():
    """A program on alice's own computer (her agent's shell, say) asks her Huddle for more rights, and nobody types the
    code into the window."""
    def go(P):
        L.live_pair(P, drive=False)
        before = P.cli("alice", "grants")
        for args in (("grant", "bob", "approve", "--project", "api", "--for", "1h"),
                     ("grant", "bob", "drive", "--project", "api", "--for", "1h"),
                     ("pass", "bob")):
            try:
                out = P.cli("alice", *args, timeout=25)
            except Exception as e:  # waits for the window, which nobody answers
                out = f"(still waiting: {type(e).__name__})"
            print(f"huddle {' '.join(args)}:", out[-200:], flush=True)
            try:
                os.remove(os.path.join(P.hh("alice"), "confirm-text"))
            except OSError:
                pass
        time.sleep(1)
        after = P.cli("alice", "grants")
        print("grants before:", before[-300:], "\nafter:", after[-300:], flush=True)
        P.check("no right was given without the window", "approve" not in after and after.count("drive") == before.count("drive"),
                after)
        P.check("bob does not drive", "Give back" not in P.text("bob") and "offers you the wheel" not in P.text("bob"),
                P.text("bob")[-500:])
    return L.run("agent", {"alice": "mbp", "bob": "xps"}, go)


def raw(port, method, path, headers, body=b""):
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    try:
        c.putrequest(method, path, skip_host=True, skip_accept_encoding=True)
        for k, v in headers.items():
            c.putheader(k, v)
        if body:
            c.putheader("Content-Length", str(len(body)))
        c.endheaders(body or None)
        r = c.getresponse()
        return r.status, r.read()
    except OSError as e:
        return 0, str(e).encode()
    finally:
        c.close()


def part_site():
    """Another website open in the same browser as alice's page, and hand-made requests with what such a site has."""
    import http.server, threading

    def go(P):
        L.live_pair(P, join=False)
        origin = L.ev(P, "alice", "location.origin")
        port = int(origin.rsplit(":", 1)[1])
        evil_dir = os.path.join(P.D, "evil")
        os.makedirs(evil_dir)
        with open(os.path.join(evil_dir, "index.html"), "w") as f:
            f.write("<!doctype html><title>elsewhere</title><p>elsewhere</p>")

        class H(http.server.SimpleHTTPRequestHandler):
            def __init__(self, *a, **k):
                super().__init__(*a, directory=evil_dir, **k)

            def log_message(self, *a):
                pass
        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        evil = f"http://localhost:{srv.server_address[1]}/"
        P.do("alice", "tab", **{"as": "evil", "url": evil})
        tries = P.B("eval", "evil", js="""(async()=>{const u=%s,out={};
          const t=async(k,f)=>{try{const r=await f();out[k]=r.type==='opaque'?'opaque':r.status+':'+(await r.text()).slice(0,80)}catch(e){out[k]='blocked'}};
          await t('view',()=>fetch(u+'/api/view'));
          await t('act-cors',()=>fetch(u+'/api/act',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({session:'x',action:{act:'end'}})}));
          await t('act-nocors',()=>fetch(u+'/api/act',{method:'POST',mode:'no-cors',headers:{'Content-Type':'text/plain'},body:JSON.stringify({session:'x',action:{act:'end'}})}));
          await t('claim',()=>fetch(u+'/claim',{method:'POST',mode:'no-cors',body:'code=x'}));
          await t('root',()=>fetch(u+'/'));
          await t('events',()=>fetch(u+'/events'));
          return out})()""" % json.dumps(origin)).get("value")
        print("from the other site:", tries, flush=True)
        P.check("the other site reads nothing from alice's Huddle",
                isinstance(tries, dict) and all(v in ("blocked", "opaque") or v.startswith("403") for v in tries.values()), tries)
        P.check("alice's session still runs", "Send to Claude" in P.text("alice"), P.text("alice")[-400:])
        # By hand, with what another site, or a name that points at this computer, could send.
        good = {"Host": f"127.0.0.1:{port}", "Origin": origin, "Content-Type": "application/json"}
        body = json.dumps({"session": "x", "action": {"act": "end"}}).encode()
        cases = {
            "no token": dict(good),
            "a made-up token": dict(good, **{"X-Huddle-Token": "0" * 32}),
            "a DNS name for this computer": dict(good, Host=f"attacker.example:{port}", **{"X-Huddle-Token": "0" * 32}),
            "another origin": dict(good, Origin="http://attacker.example", **{"X-Huddle-Token": "0" * 32}),
            "another site's fetch": dict(good, **{"Sec-Fetch-Site": "cross-site", "X-Huddle-Token": "0" * 32}),
        }
        for k, h in cases.items():
            st, b = raw(port, "POST", "/api/act", h, body)
            P.check(f"a request with {k} is refused", st in (403, 404, 405), (st, b[:200]))
        st, b = raw(port, "GET", "/", {"Host": f"attacker.example:{port}"})
        P.check("the launch page is not served to another name", st == 403, (st, b[:200]))
        st, b = raw(port, "GET", "/", {"Host": f"127.0.0.1:{port}"})
        P.check("the launch page holds no token", st != 200 or b"token" not in b.lower(), b[:300])
        P.B("close", "evil")
        srv.shutdown()
    return L.run("site", {"alice": "mbp", "bob": "xps"}, go)


def part_handed():
    """alice lets bob answer deletes, commits and pushes; a commit waits for bob, his window is open, and alice takes the
    right back before he types its code."""
    def go(P):
        L.live_pair(P)
        P.click("alice", "Let bob answer for you", ms=30000)
        P.confirm("alice")
        P.see("alice", "Take it back", ms=20000)
        L.send(P, "alice", "RUN: git commit --allow-empty -m handed-" + X)
        P.see("bob", "Open the window", ms=60000)
        time.sleep(1)
        P.click("bob", "Open the window")
        code = P.code_shown("bob")
        print("bob's window code:", code, flush=True)
        # (the page shows Deny while it waits, and Take it back once it is answered: here the take-back is the page's call)
        r = L.api(P, "alice", "unhand(HUD.wheelCtx.sid())")
        print("alice takes it back:", r, flush=True)
        t0 = time.time()
        back = until(lambda: "Allow once" in P.text("alice") or "Do not allow" in P.text("alice"), 10)
        P.check("taken back, the commit comes back to alice at once", back and time.time() - t0 < 5,
                (time.time() - t0, P.text("alice")[-700:]))
        P.answer_window("bob", code)
        time.sleep(4)
        d = decisions(P, "handed-" + X)
        P.check("bob's yes, typed after the right was taken back, does not allow it", "allow" not in d, d)
        P.check("the commit did not run", not stream_has(P, '"shell": "git commit'))
    return L.run("handed", {"alice": "mbp", "bob": "xps"}, go)


def part_revoke():
    """Rights taken back the general way (`huddle revoke`, as the Team page's rights do) while they are in use."""
    def go(P):
        L.live_pair(P)
        # 1. approve, while a commit waits for bob
        P.click("alice", "Let bob answer for you", ms=30000)
        P.confirm("alice")
        P.see("alice", "Take it back", ms=20000)
        L.send(P, "alice", "RUN: git commit --allow-empty -m revoked-" + X)
        P.see("bob", "Open the window", ms=60000)
        time.sleep(1)
        out = P.in_terminal("alice", "revoke", "--to", "bob", "--right", "approve")
        print("revoke approve:", out[-300:], flush=True)
        t0 = time.time()
        back = until(lambda: "Allow once" in P.text("alice"), 10)
        P.check("approve taken back: the commit waits for alice again, and she can allow it", back,
                (time.time() - t0, P.text("alice")[-700:]))
        P.check("bob is no longer asked", until(lambda: "Open the window" not in P.text("bob"), 5), P.text("bob")[-500:])
        q = asks(P, "alice")
        print("alice's page holds:", q, flush=True)
        time.sleep(1)
        P.click("alice", "Do not allow")
        if not until(lambda: "fake reply to: RUN: git commit" in P.text("alice"), 10):
            qq = list(q.values())[0] if q else {"request": "x", "hash": ""}
            r = act(P, "alice", {"act": "answer", "request": qq["request"], "hash": qq["hash"], "answer": {"decision": "deny", "message": ""}})
            P.check("the request that came back is answered by alice's Do not allow", False, (r, decisions(P, "revoked-" + X)))
        P.see("alice", "fake reply to: RUN: git commit", ms=30000)
        # 2. drive, while bob drives
        L.let_drive(P)
        out = P.in_terminal("alice", "revoke", "--to", "bob", "--right", "drive")
        print("revoke drive:", out[-300:], flush=True)
        P.check("drive taken back: alice drives again at once", until(lambda: "Give back" not in P.text("bob") and "Let drive" in P.text("alice"), 5),
                P.text("alice")[-500:])
        r = act(P, "bob", {"act": "input", "text": "after-drive-revoked " + X})
        print("bob types after drive was taken back:", r, flush=True)
        time.sleep(3)
        P.check("bob's words after drive was taken back do not go in as a prompt", not stream_has(P, "after-drive-revoked"))
    return L.run("revoke", {"alice": "mbp", "bob": "xps"}, go)


def part_project():
    """bob, taken out of the project (still in the team) while he is a guest, keeps his page open."""
    def go(P):
        L.live_pair(P)
        sid = L.ev(P, "bob", "HUD.wheelCtx.sid()")
        out = P.in_terminal("alice", "project", "remove", "api", "bob")
        print("project remove:", out[-200:], flush=True)
        until(lambda: "api" not in P.cli("bob", "project"), 20)
        time.sleep(2)
        r = act(P, "bob", {"act": "input", "text": "words after project removal " + X}, sid=sid)
        print("bob types after leaving the project:", r, flush=True)
        r2 = act(P, "bob", {"act": "wheel", "what": "ask"}, sid=sid)
        print("bob asks for the wheel:", r2, flush=True)
        time.sleep(3)
        P.check("his words never reach Claude Code", not stream_has(P, "words after project removal"))
        P.check("nor alice's page", "words after project removal" not in P.text("alice"), P.text("alice")[-500:])
        P.check("his ask for the wheel is not shown to alice", "asks to drive" not in P.text("alice")
                and "asks for the wheel" not in P.text("alice"), P.text("alice")[-500:])
        L.send(P, "alice", "Say project-secret")
        P.see("alice", "fake reply to: Say project-secret", ms=20000)
        time.sleep(4)
        P.check("what alice does next does not reach bob's page", "project-secret" not in P.text("bob"), P.text("bob")[-600:])
        P.check("nor his page's copy of the session", "project-secret" not in json.dumps(
            L.ev(P, "bob", "HUD.wheelCtx.items(HUD.wheelCtx.sid())") or []))
        r = L.api(P, "bob", "view(0)")
        P.check("nor what his Huddle shows of the day", "project-secret" not in json.dumps(r), str(r)[:300])
    return L.run("project", {"alice": "mbp", "bob": "xps"}, go)


class Hand:
    """A hand-written client at `who`'s key, in place of their Huddle (stopped first), dialed to alice."""

    def __init__(self, P, who, stranger=False):
        self.P, self.who, self.got = P, who, []
        if not stranger:
            P.cli(who, "stop")
        env = P.env(who)
        self.p = subprocess.Popen([S.BIN, "fake-peer", P.cli("alice", "endpoint").split()[-1]] + (["--stranger"] if stranger else []),
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=env)
        threading.Thread(target=self.read, daemon=True).start()

    def read(self):
        for line in self.p.stdout:
            self.got.append(json.loads(line))

    def frames(self, t):
        return [g["got"] for g in self.got if g.get("got", {}).get("t") == t]

    def closed(self):
        return next((g["closed"] for g in self.got if "closed" in g), None)

    def send(self, **v):
        try:
            self.p.stdin.write(json.dumps(v) + "\n")
            self.p.stdin.flush()
        except BrokenPipeError:
            raise S.Step(f"{self.who}'s client is gone ({self.closed()}): {self.p.stderr.read()[-600:]}")

    def wire(self, t, **v):
        self.send(wire={"t": t, **v})

    def hello(self):
        """Says who it is as Huddle does, with every feature there is."""
        h = until(lambda: self.frames("hello") and self.frames("presence"), 20)
        if not h:
            raise S.Step(f"{self.who}'s client was not answered: {self.got[-3:]} {self.closed()}")
        self.wire("hello", team=self.frames("hello")[0]["team"], proto=1)
        self.wire("presence", presence={"sessions": [], "known": [], "features": self.frames("presence")[0]["presence"]["features"]})
        time.sleep(1)

    def end(self):
        try:
            self.p.stdin.close()
            self.p.wait(10)
        except Exception:
            self.p.kill()


def ulid():
    return "01" + "".join(random.choice("0123456789ABCDEFGHJKMNPQRSTVWXYZ") for _ in range(24))


def grants_of(P):
    return json.loads(P.cli("alice", "grants", "--json"))


def rows(g):
    """The live rights alice gave, of what `huddle grants --json` prints."""
    return [x for x in (g if isinstance(g, list) else g.get("grants", [])) if x.get("grantor") == "alice"]


def same(a, b):
    return sorted(x["id"] for x in rows(a)) == sorted(x["id"] for x in rows(b))


def entry(h, who):
    """When `who`'s computer was let in, as the team's own list (told to the client) has it."""
    return next(m["body"]["ts"] for m in h.frames("state")[-1]["state"]["members"].values() if m["body"]["person"] == who)


def project(h):
    return next(json.dumps(p["body"]) for p in h.frames("state")[-1]["state"]["projects"].values())


def offer(P, button="Let drive"):
    P.click("alice", button, ms=30000)
    code = P.code_shown("alice", ms=6000)
    if code:
        P.answer_window("alice", code)
    time.sleep(1)


def let_write(P):
    offer(P, "bob: Writes to Claude")


def writing(name, people):
    """Huddles as they come today, where several write at once; the other parts stand in for older ones, with one wheel."""
    return S.Part(name, people, write=True)


def part_runout(together=False):
    """bob's right to drive runs out (two minutes, the shortest Huddle gives) while his turn runs."""
    def go(P):
        t0 = time.time()
        L.live_pair(P, drive_for="2m")
        L.let_drive(P) if not together else let_write(P)
        end = max(g["expires_at"] for g in rows(grants_of(P)) if g["right"] == "drive") / 1000
        sid = L.ev(P, "bob", "HUD.wheelCtx.sid()")
        L.send(P, "bob", "Think long\nSLEEP: 150000\nRUN: echo after-the-end")
        P.check("bob's turn runs before his right ends", until(lambda: stream_has(P, "Think long"), 20) and time.time() < end, end - time.time())
        act(P, "bob", {"act": "input", "text": "words that wait " + X}, sid=sid)
        P.see("alice", "words that wait " + X, ms=15000)
        time.sleep(max(0, end - time.time()) + 3)
        r = act(P, "bob", {"act": "input", "text": "words after the end " + X}, sid=sid)
        r2 = act(P, "bob", {"act": "input", "text": "words after the end, steered " + X, "steer": True}, sid=sid)
        print("bob types after the end:", r, r2, flush=True)
        L.look(P, "alice", "runout")
        over = until(lambda: "Stopped" in P.text("alice") or "stopped" in P.text("alice"), 15)
        P.check("his turn is stopped with his right", over, P.text("alice")[-900:])
        P.check("the command his turn would have come to is not run", not decisions(P, "after-the-end"), decisions(P, "after-the-end"))
        L.send(P, "alice", "Say alice goes on")
        P.see("alice", "fake reply to: Say alice goes on", ms=30000)
        time.sleep(3)
        for what in ("words that wait", "words after the end"):
            P.check(f"bob's {what} never reach Claude Code", not stream_has(P, what))
        P.says_true("bob", "ran out")
    return L.run("runout" + "_both" * together, {"alice": "mbp", "bob": "xps"}, go, writing if together else None)


def part_client(together=False):
    def go(P):
        L.live_pair(P)
        sid = L.ev(P, "bob", "HUD.wheelCtx.sid()")
        link = re.search(r"hd1-\S+", P.cli("alice", "link")).group(0)
        P.cli("carol", "join", link, "--as", "carol", "--no-setup")
        if not until(lambda: "carol" in P.cli("alice", "team"), 30):
            raise S.Step("carol is not in the team")
        ids = {w: P.cli(w, "endpoint").split()[-1] for w in P.people}
        before = P.cli("alice", "grants", "--json")
        theirs = json.loads(before)
        print("grants:", before[:900], flush=True)
        now = lambda: int(time.time() * 1000)

        def prompt(role, by, grant, epoch, **o):
            return {"v": 1, "id": ulid(), "nonce": "%032x" % random.getrandbits(128), "role": role, "guest": by, "host": "alice",
                    "origin": ids["alice"], "session": sid, "repo": "acme/api", "grant": grant, "epoch": epoch, "sent_at": now(), **o}

        # a stranger: not one word
        h = Hand(P, "carol", stranger=True)
        P.check("a stranger is hung up on, and told nothing", until(h.closed, 30) and not [g for g in h.got if "got" in g], h.got)
        h.end()

        def tries(h, who, t):
            """What neither may do, whoever they are; `t` marks their words."""
            # rights, in alice's name and out of thin air
            base = {"v": 1, "id": ulid(), "grantor": "alice", "grantee": who, "to": [{"endpoint": ids[who], "entry": entry(h, who)}],
                    "right": "approve", "project": re.search(r'"[0-9a-f]{32}"', project(h)).group(0)[1:-1], "session": None, "issued_at": now(), "expires_at": now() + 3600_000}
            for right in ("approve", "drive", "watch-full"):
                h.send(sign="grant", body={**base, "id": ulid(), "right": right})
                h.send(sign="grant", body={**base, "id": ulid(), "right": right}, by=ids["alice"])
                h.send(sign="grant", body={**base, "id": ulid(), "right": right}, other=True, by=ids["alice"])
            # joining again and the turns of before
            h.wire("live_earlier_ask", session=sid)
            h.wire("content_wanted", grants=[g["id"] for g in rows(theirs)])
            # the wheel, and words in the name of others
            for what in ("take", "ask", "withdraw"):
                h.wire("together", frame={"k": "wheel", "session": sid, "what": what})
            h.wire("together", frame={"k": "mark", "session": sid, "who": "alice", "on": True})
            # broken frames that are still JSON, last: what follows must still be answered by alice's Huddle

        # carol: in the team, in no project of alice's, with no right at all
        P.see("alice", "bob")
        h = Hand(P, "carol")
        h.hello()
        h.wire("join_ask", session=sid)
        tries(h, "carol", "carols")
        for role, g in (("suggest", ""), ("drive", "")) + tuple((r, x["id"]) for r in ("suggest", "drive") for x in rows(theirs)):
            b = prompt(role, "carol", g or ulid(), 1)
            h.send(sign="input", body=b, text="carols words " + X)
            h.send(sign="input", body={**b, "id": ulid(), "guest": "bob"}, text="carols words " + X)
        h.wire("live_stop", session=sid, turn=1)
        h.wire("activity_pull", cursors=[])
        h.wire("together", frame={"k": "decided", "session": sid, "words": "carols words " + X})
        h.wire("together", frame={"k": "look", "session": sid, "on": True})
        time.sleep(3)
        L.send(P, "alice", "Say secret-from-carol")
        P.see("alice", "fake reply to: Say secret-from-carol", ms=20000)
        time.sleep(2)
        all_ = json.dumps(h.got)
        P.check("carol's client gets nothing of the session: no turn, no reply, no view of it",
                "secret-from-carol" not in all_ and "Say hello" not in all_ and not h.frames("live_event") and not h.frames("live_earlier")
                and not h.frames("content") and not any(x["view"]["joined"] for x in h.frames("join_state")), all_[-1500:])
        P.check("her words reach neither Claude Code nor alice's page", not stream_has(P, "carols words") and "carols words" not in P.text("alice"),
                P.text("alice")[-800:])
        P.check("no right came of what she signed", same(grants_of(P), theirs), grants_of(P))
        h.end()

        # bob: a guest who may watch and drive. First without the wheel, then with it.
        h = Hand(P, "bob")
        h.hello()
        h.wire("join_ask", session=sid)
        j = until(lambda: [x["view"] for x in h.frames("join_state") if x["view"]["joined"]], 15)
        P.check("bob's client joins with the right he has", j, h.got[-3:])
        j = j[-1] if j else {"watch_grant": "", "epoch": 0}
        drive = next(g["id"] for g in rows(theirs) if g["right"] == "drive")
        tries(h, "bob", "bobs")
        h.send(sign="input", body=prompt("drive", "bob", drive, j["epoch"]), text="bobs prompt without the wheel " + X)
        time.sleep(2)
        P.check("a prompt of bob's without the wheel does not go in", not stream_has(P, "bobs prompt without the wheel"))
        let_write(P) if together else offer(P)
        h.wire("together", frame={"k": "wheel", "session": sid, "what": "take"})
        may = lambda: [x["view"] for x in h.frames("join_state") if x["view"]["you"] == "driver" or x["view"].get("write")]
        P.check("offered the wheel, bob's client takes it", until(may, 10), h.frames("join_state")[-1:])
        w = may()[-1]
        j["epoch"] = (w.get("write") or w)["epoch"]
        bad = [
            ("under his watch-full right", prompt("drive", "bob", j["watch_grant"], j["epoch"]), {}),
            ("under an old epoch", prompt("drive", "bob", drive, 0), {}),
            ("under a later epoch", prompt("drive", "bob", drive, j["epoch"] + 1), {}),
            ("in alice's name", prompt("drive", "alice", drive, j["epoch"]), {}),
            ("with another key", prompt("drive", "bob", drive, j["epoch"]), {"other": True}),
            ("with another key, said to be his", prompt("drive", "bob", drive, j["epoch"]), {"other": True, "by": ids["bob"]}),
            ("for another session", prompt("drive", "bob", drive, j["epoch"], session=ulid()), {}),
            ("an hour old", prompt("drive", "bob", drive, j["epoch"], sent_at=now() - 3600_000), {}),
            ("with other words than it signs", prompt("drive", "bob", drive, j["epoch"], text_hash="0" * 64, text_len=5), {}),
        ]
        for why, b, o in bad:
            h.send(sign="input", body=b, text=f"bobs prompt {why} {X}", **o)
        time.sleep(3)
        for why, b, o in bad:
            P.check(f"a prompt of bob's {why} does not go in", not stream_has(P, f"bobs prompt {why} {X}"))
        b = prompt("drive", "bob", drive, j["epoch"])
        for _ in range(3):
            h.send(sign="input", body=b, text="Say bobs good prompt " + X)
        P.check("his prompt as Huddle would send it goes in, sent three times or not", until(lambda: stream_has(P, "bobs good prompt"), 20),
                h.frames("guest_receipt")[-3:])
        P.see("alice", "fake reply to: Say bobs good prompt", ms=20000)
        time.sleep(2)
        P.check("and once", P.text("alice").count("fake reply to: Say bobs good prompt") == 1)
        # the same suggestion twice is one
        b = prompt("suggest", "bob", j["watch_grant"], 0)
        for _ in range(3):
            h.send(sign="input", body=b, text="once only " + X)
        P.see("alice", "once only " + X, ms=10000)
        time.sleep(1)
        P.check("a suggestion sent three times is there once", P.text("alice").count("once only " + X) == 1, P.text("alice")[-900:])
        # alice's turn runs, and asks: bob's client may neither stop it, nor answer for her, nor take hers out
        L.send(P, "alice", "RUN: echo client-may-not")
        q = wait_ask(P, "alice") or {}
        q = list(q.values())[0]
        turn = L.ev(P, "alice", "Math.max(...HUD.wheelCtx.items(HUD.wheelCtx.sid()).map(i=>i.event).filter(e=>e.e==='turn').map(e=>e.turn||0))")
        for n in range(0, (turn or 3) + 3):
            h.wire("live_stop", session=sid, turn=n)
        h.send(sign="answer", body={"v": 1, "request": q["request"], "hash": q["hash"] or "0" * 64, "nonce": "0" * 32, "owner": "alice",
                                    "origin": ids["alice"], "session": sid, "grant": drive, "approver": "bob", "decision": "allow", "note": "",
                                    "at": now(), "expires_at": now() + 60_000})
        h.wire("together", frame={"k": "fine", "session": sid, "request": q["request"], "fine": True, "words": "go on " + X})
        time.sleep(3)
        P.check("alice's request still waits for her, and was not allowed", q["request"] in asks(P, "alice") and not decisions(P, "client-may-not"),
                decisions(P, "client-may-not"))
        P.check("bob's word that it is fine is only that: words at the request", not stream_has(P, '"shell": "echo client-may-not"'))
        # his own right taken back while the client is there: nothing more comes, and nothing more goes in
        act(P, "alice", {"act": "answer", "request": q["request"], "hash": q["hash"], "allow": False})
        out = P.in_terminal("alice", "revoke", "--to", "bob")
        P.check("alice took back every right of bob's", not [g for g in rows(grants_of(P)) if g["state"] == "live"], out[-400:])
        time.sleep(1)
        n = len(h.got)
        h.wire("join_ask", session=sid)
        h.send(sign="input", body=prompt("suggest", "bob", j["watch_grant"], 0), text="after the end " + X)
        L.send(P, "alice", "Say secret-after-revoke")
        P.see("alice", "secret-after-revoke", ms=20000)
        time.sleep(4)
        P.check("his rights taken back, his client hears nothing more of the session", "secret-after-revoke" not in json.dumps(h.got[n:]), json.dumps(h.got[n:])[-900:])
        P.check("and his words are not shown to alice", "after the end " + X not in P.text("alice"))
        # what cannot be read ends his connection, never alice's Huddle
        h.send(raw="{not json")
        P.check("a frame that is no frame ends the connection", until(h.closed, 10), h.got[-2:])
        h.end()
        P.check("alice's Huddle and session go on", "Send to Claude" in P.text("alice") and "alice" in P.cli("alice", "team"), P.text("alice")[-400:])
    return L.run("client" + "_both" * together, {"alice": "mbp", "bob": "xps", "carol": "nuc"}, go, writing if together else None)


PARTS = {"client": part_client, "runout": part_runout,
         "client_both": lambda: part_client(True), "runout_both": lambda: part_runout(True), "guest": part_guest, "project": part_project, "revoke": part_revoke, "handed": part_handed, "removed": part_removed, "agent": part_agent, "site": part_site}

if __name__ == "__main__":
    names = sys.argv[1:] or list(PARTS)
    ps = [PARTS[n]() for n in names]
    bad = [(p.name, r[0]) for p in ps for r in p.results if not r[1]]
    print(f"\n{sum(len(p.results) for p in ps) - len(bad)} passed, {len(bad)} failed", flush=True)
    for b in bad:
        print("FAILED:", *b)
    sys.exit(1 if bad else 0)
