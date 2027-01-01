"""Sessions that are not live, through the page's routes, against real daemons (see page_story.py for how a part
runs): hosting a session that runs in its own terminal, a guest's suggestions copied in or dropped, letting a guest
drive and taking it back, what happens when the page closes or the computer sleeps, following a teammate's session in
full, letting a Claude Code session use tools again after a take-back, and a process left over from before Huddle
restarted.

    build && clean python3 tests/e2e/page_sessions.py [part ...]

The screens for these are being drawn: until they are built, each step is the request the page makes, sent from the
opened page itself (`HUD.api`, with its token, as the screens will send it), and each check reads what Huddle answers
on that computer and on the other person's. Huddle's window is the debug stand-in, answered with the code it gives.
The other agent is Codex's stand-in: its hooks, called as Codex calls them (`huddle hook codex ...`), in a checkout of
the project's repository. Part `claude` uses the real Claude Code, in a pseudo-terminal, on the model named in
REAL_CLAUDE_MODEL (a small one keeps it quick).
"""
import json, os, re, shutil, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as ps
from page_story import Part, Step, team_cli, checkout, until, text_of

SHOTS = ps.SHOTS


class Codex:
    """Codex's stand-in in one checkout: each step is the hook Codex runs, with what Codex gives it."""

    def __init__(self, P, who, cwd, sid="thread-api-1"):
        self.P, self.who, self.cwd, self.sid = P, who, cwd, sid

    def hook(self, event, **payload):
        r = subprocess.run([ps.BIN, "hook", "codex", event], env=self.P.env(self.who), capture_output=True, text=True,
                           timeout=60, input=json.dumps({"session_id": self.sid, "cwd": self.cwd, **payload}),
                           cwd=self.cwd)
        return r.stdout + r.stderr

    def start(self):
        return self.hook("session-start", hook_event_name="SessionStart")

    def prompt(self, text):
        return self.hook("user-prompt-submit", prompt=text, hook_event_name="UserPromptSubmit")

    def run(self, command, output):
        return self.hook("post-tool-use", tool_name="Bash", tool_input={"command": command},
                         tool_response={"output": output}, hook_event_name="PostToolUse")

    def stop(self, reply):
        return self.hook("stop", last_assistant_message=reply, hook_event_name="Stop")


def project_cli(P, code):
    P.cli("alice", "project", "create", "api", "--repo", "acme/api")
    P.cli("alice", "project", "add", "api", "bob")
    if not until(lambda: "api" in P.cli("bob", "project"), 30):
        raise Step("bob is not in project api: " + P.cli("bob", "project"))


def grant_watch(P, project="api"):
    out = P.in_terminal("alice", "grant", "bob", "watch-full", "--project", project, "--for", "2h")
    if "Gave bob watch-full" not in out:
        raise Step("alice could not let bob watch: " + out[-400:])


def api(P, who, call):
    """One request of the page, from the page: `HUD.api.<call>`. A refusal comes back as {error, why}."""
    js = ("(async()=>{try{return await HUD.api.%s}catch(e){return {error:e.message,why:e.why||null,data:e.data||null}}})()"
          % call)
    return P.do(who, "eval", js=js)


def poll(P, who, call, ok, secs=30, step=0.5):
    """Asks again until `ok(answer)`; returns the last answer."""
    end, r = time.time() + secs, None
    while time.time() < end:
        r = api(P, who, call)
        if ok(r):
            return r
        time.sleep(step)
    return r


def windowed(P, who, r, cancel=False):
    """A route answered {confirm}: the person reads Huddle's window and types the code into it. Returns the window's
    words and the outcome (`confirmed`, `cancelled`, ...) with its message."""
    if not (r or {}).get("confirm"):
        raise Step(f"{who}: no window opened: {r}")
    text = P.answer_window(who, None if cancel else r["confirm"]["code"], cancel=cancel)
    t = r["confirm"]["ticket"]
    s = poll(P, who, f"confirm({json.dumps(t)})", lambda s: s and s.get("state") not in (None, "pending"), 30)
    return text, s


def words_ok(P, where, *texts):
    """What a route says to a person keeps the page's rules: no emoji, em dash, gendered pronoun or terminal."""
    # Huddle's window ends with the same lines wherever it was asked from (confirm.rs), and names the page when the page
    # asked: what comes before is this route's, and the end must not send the person to a terminal either.
    t = " ".join(str(x) for x in texts)
    bad = [why + f' ("{m.group(0)}")' for rx, why in ps.BANNED for m in [rx.search(t)] if m]
    bad += ["a command" for _ in [0] if re.search(r"`huddle|huddle (turn|take|resume|host|pass|join-session)\b", t)]
    P.check(f"{where}: plain words, no terminal", not bad, f"{bad}: {t[:600]}")


def hosted_of(r, session):
    return next((h for h in (r or {}).get("hosted") or [] if h["session"] == session), None)


def session_id(P, who, label_part):
    """The activity id of `who`'s session whose label holds `label_part`, from the page's own view."""
    def find():
        v = api(P, who, "view(0)")
        return next((s["id"] for s in (v.get("view") or {}).get("sessions", []) if label_part in s["label"] and s["mine"]), None)
    return until(find, 30)


def codex_setup(P):
    team_cli(P)
    code = checkout(P, "alice")
    project_cli(P, code)
    cx = Codex(P, "alice", code)
    cx.start()
    cx.prompt("Add a test for a()")
    cx.run("cargo test", "running 0 tests\ntest result: ok")
    grant_watch(P)
    P.open_huddle("alice")
    P.open_huddle("bob")
    sid = session_id(P, "alice", "codex")
    if not sid:
        raise Step("alice's page does not know her Codex session")
    return cx, code, sid


def host_it(P, sid):
    r = api(P, "alice", f"host({json.dumps(sid)})")
    w, s = windowed(P, "alice", r)
    return r, w, s


def part_host():
    """alice hosts her Codex session from the page; bob joins, suggests; alice copies one in and drops one; she lets
    him drive for a chosen time, his prompt waits for her, and she takes the wheel back; she stops hosting."""
    P = Part("host", {"alice": "mbp", "bob": "xps"})
    try:
        cx, code, sid = codex_setup(P)
        t0 = int(time.time() * 1000)
        r = api(P, "alice", "hosting(0,0)")
        hs = next((x for x in r.get("hostable", []) if x["session"] == sid), None)
        P.check("before hosting: the Codex session is among what alice can host, with who could join and until when",
                hs and hs["ok"] and hs["agent_name"] == "Codex" and [m["person"] for m in hs["may_join"]] == ["bob"]
                and hs["may_join"][0]["until"] > t0 + 100 * 60_000, json.dumps(r)[:1500])
        P.check("... and room for Huddle's window is said before she asks", r.get("windows", {}).get("left") == 3
                and r["windows"]["open"] is False and r["windows"]["ok"] is True, r.get("windows"))

        early = api(P, "bob", f"joinSession('alice',{json.dumps(sid)})")
        print("bob joins before alice hosts:", early, flush=True)
        words_ok(P, "joining a session that is not hosted", (early.get("joined") or {}).get("why") or early.get("error"))
        r, w, s = host_it(P, sid)
        P.check("hosting goes through Huddle's window, which says nothing reaches Codex unless alice copies it in, and "
                "when hosting ends", "copy it in yourself" in w and "no Huddle page is open" in w
                and "Codex" in w, w)
        P.check("... and once confirmed, it is hosted", s.get("state") == "confirmed", s)
        words_ok(P, "the hosting window", w, s.get("message"))
        r = api(P, "alice", "hosting(0,0)")
        h = hosted_of(r, sid)
        P.check("alice's Huddle says the page holds it, since when, what ends it, and that bob may join",
                h and h["held_by"] == "page" and h["since"] >= t0 and h["ends"]["page_closed_ms"] == 30000
                and h["ends"]["pages_open"] >= 1 and [m["person"] for m in h["may_join"]] == ["bob"]
                and h["driver"] is None and h["guests"] == [], json.dumps(h)[:1200])
        P.check("... and it is no longer among what she can host", not any(x["session"] == sid for x in r["hostable"]),
                r["hostable"])
        again = api(P, "alice", f"host({json.dumps(sid)})")
        P.check("hosting it again is refused, with a reason a page can draw", again.get("why") == "hosted", again)

        # bob joins, on his computer
        j = api(P, "bob", f"joinSession('alice',{json.dumps(sid)})")
        P.check("bob joins alice's hosted session from his page", (j.get("joined") or {}).get("joined") is True, j)
        r = poll(P, "bob", "hosting(0,0)", lambda r: (r.get("joined") or {}).get("joined"))
        jb = r.get("joined") or {}
        P.check("bob's Huddle says he is in it, as navigator, that alice's computer answers, and until when he may watch",
                jb.get("you") == "navigator" and jb.get("host_online") is True and jb.get("host_machine") == "mbp"
                and (jb.get("until") or 0) > t0 + 100 * 60_000, json.dumps(jb)[:800])
        r = poll(P, "alice", "hosting(0,0)", lambda r: (hosted_of(r, sid) or {}).get("guests"))
        g = (hosted_of(r, sid) or {}).get("guests") or []
        P.check("alice's Huddle sees bob in it, on his computer, since when, and until when his grant lets him watch",
                len(g) == 1 and g[0]["person"] == "bob" and g[0]["machine"] == "xps" and g[0]["role"] == "navigator"
                and g[0]["since"] >= t0 and g[0]["until"], g)
        P.check("... and bob is one she may let drive", [x["person"] for x in hosted_of(r, sid)["may_drive"]] == ["bob"]
                and hosted_of(r, sid)["may_drive"][0]["why"] is None, hosted_of(r, sid)["may_drive"])

        # a suggestion, copied in
        sg = api(P, "bob", "suggest('Also run cargo clippy')")
        P.check("bob suggests, from his page", (sg.get("row") or {}).get("kind"), sg)
        r = poll(P, "alice", "hosting(0,0)", lambda r: (hosted_of(r, sid) or {}).get("waiting"))
        wt = (hosted_of(r, sid) or {}).get("waiting") or []
        P.check("alice's Huddle shows bob's suggestion, whose, when, and until when it waits",
                len(wt) == 1 and wt[0]["person"] == "bob" and wt[0]["role"] == "suggestion"
                and wt[0]["text"] == "Also run cargo clippy" and wt[0]["expires_at"] - wt[0]["at"] == 15 * 60_000, wt)
        v = api(P, "alice", "view(0)")
        wv = [x for x in v["view"]["waiting"] if x["kind"] == "hosted"]
        P.check("... and it is among what waits for alice, on that session", len(wv) == 1 and wv[0]["session"] == sid
                and wv[0]["from"] == "bob" and wv[0]["id"] == wt[0]["code"], v["view"]["waiting"])
        cp = api(P, "alice", f"hostCopy({json.dumps(wt[0]['code'])})")
        P.check("Copy gives alice the text to paste into Codex: bob's suggestion, framed as his",
                "Also run cargo clippy" in (cp.get("text") or "") and "bob" in cp.get("text", ""), cp)
        r = poll(P, "bob", "hosting(0,0)", lambda r: any(x["kind"] == "receipt" and x.get("state") == "released" for x in r["rows"]))
        rc = [x for x in r["rows"] if x["kind"] == "receipt"]
        P.check("bob's Huddle hears that alice copied it in", rc and rc[-1]["state"] == "released"
                and "alice" in rc[-1]["note"], rc)
        f = api(P, "bob", f"follow('alice',{json.dumps(sid)},null,0)")
        P.check("bob follows it in full", f.get("until") and f.get("host", {}).get("online"), f)
        time.sleep(2)  # alice's computer hears that bob follows
        cx.prompt(cp.get("text") or "")
        cx.run("cargo clippy", "Checking api v0.1.0\nFinished")
        cx.stop("Clippy found nothing to change.")
        f = poll(P, "bob", f"follow('alice',{json.dumps(sid)},null,3)",
                 lambda f: any("cargo clippy" in (c.get("command") or "") for c in f.get("content") or []), 30)
        cmds = [c.get("command") for c in f.get("content") or []]
        P.check("bob sees, in full, what Codex did with it", "cargo clippy" in cmds, json.dumps(f)[:1500])
        f2 = poll(P, "bob", f"follow('alice',{json.dumps(sid)},null,3)",
                  lambda f: any("Clippy found nothing" in (c.get("reply") or "") for c in f.get("content") or []), 20)
        P.check("... and its reply, as a guest of the hosted session",
                any("Clippy found nothing" in (c.get("reply") or "") for c in f2.get("content") or []), json.dumps(f2)[:1500])

        # a suggestion, dropped
        api(P, "bob", "suggest('Delete the tests')")
        r = poll(P, "alice", "hosting(0,0)", lambda r: (hosted_of(r, sid) or {}).get("waiting"))
        code2 = hosted_of(r, sid)["waiting"][0]["code"]
        d = api(P, "alice", f"hostDrop({json.dumps(code2)})")
        P.check("alice drops a suggestion, at once: nothing of it went in, and bob is told",
                "Turned down bob\u2019s suggestion" in (d.get("said") or "").replace("'", "\u2019")
                and "Nothing of it went in" in (d.get("said") or ""), d)
        words_ok(P, "dropping", d.get("said"))
        r = poll(P, "bob", "hosting(0,0)", lambda r: any(x.get("state") == "ignored" for x in r["rows"]))
        P.check("bob's Huddle hears that alice dropped it", any(x.get("state") == "ignored" for x in r["rows"]), r["rows"])

        # driving for a chosen time
        bad = api(P, "alice", f"hostPass({json.dumps(sid)},'carol',30)")
        P.check("letting someone who has not joined drive is refused, with a reason", bad.get("why") == "not-joined"
                and "carol" in bad.get("error", ""), bad)
        t1 = int(time.time() * 1000)
        r = api(P, "alice", f"hostPass({json.dumps(sid)},'bob',30)")
        w, s = windowed(P, "alice", r)
        P.check("letting bob drive goes through Huddle's window, which says his prompts wait on her page and for how long",
                "bob" in w and "wait on your Huddle page" in w and "30 minutes" in w
                and "Take it back at once on Huddle's page" in w and "Type the code Huddle's page shows" in w, w)
        words_ok(P, "the pass window", w)
        P.check("... and once confirmed, bob drives", s.get("state") == "confirmed", s)
        r = poll(P, "alice", "hosting(0,0)", lambda r: (hosted_of(r, sid) or {}).get("driver"))
        dv = hosted_of(r, sid)["driver"]
        P.check("alice's Huddle says who drives, on which computer, since when and until when",
                dv["person"] == "bob" and dv["machine"] == "xps" and dv["since"] >= t1
                and abs(dv["until"] - (t1 + 30 * 60_000)) < 120_000, dv)
        P.check("... the mode is forward, and nobody else waits to drive",
                hosted_of(r, sid)["mode"] == "forward" and hosted_of(r, sid)["may_drive"] == [], hosted_of(r, sid))
        r = poll(P, "bob", "hosting(0,0)", lambda r: (r.get("joined") or {}).get("you") == "driver")
        P.check("bob's Huddle says he drives", r["joined"]["you"] == "driver" and r["joined"]["mode"] == "forward",
                r["joined"])
        pr = api(P, "bob", "suggest('Write the README','drive')")
        P.check("bob sends a prompt as driver", (pr.get("row") or {}).get("kind"), pr)
        r = poll(P, "alice", "hosting(0,0)", lambda r: any(x["role"] == "prompt" for x in (hosted_of(r, sid) or {}).get("waiting", [])))
        P.check("bob's prompt waits for alice, as a prompt", any(x["role"] == "prompt" and x["text"] == "Write the README"
                for x in hosted_of(r, sid)["waiting"]), hosted_of(r, sid)["waiting"])
        busy = api(P, "alice", f"hostPass({json.dumps(sid)},'bob',30)")
        P.check("passing again while bob drives is refused, with a reason", busy.get("why") == "driving", busy)
        tk = api(P, "alice", f"hostTake({json.dumps(sid)})")
        P.check("alice takes the wheel back, at once, and is told his waiting prompt went",
                "You drive" in (tk.get("said") or "") and "1 waiting prompt of theirs was dropped" in tk.get("said", ""), tk)
        words_ok(P, "taking back", tk.get("said"))
        r = api(P, "alice", "hosting(0,0)")
        P.check("... nobody else drives, nothing waits, and Codex has no halt", hosted_of(r, sid)["driver"] is None
                and hosted_of(r, sid)["waiting"] == [] and hosted_of(r, sid)["halt"] is None, hosted_of(r, sid))
        r = poll(P, "bob", "hosting(0,0)", lambda r: (r.get("joined") or {}).get("you") == "navigator")
        P.check("bob's Huddle says he no longer drives", r["joined"]["you"] == "navigator" and r["joined"]["driver"] is None,
                r["joined"])

        # stopping
        e = api(P, "alice", f"hostEnd({json.dumps(sid)})")
        P.check("alice stops hosting, at once", "no longer host" in (e.get("said") or ""), e)
        r = poll(P, "bob", "hosting(0,0)", lambda r: r.get("joined") is not None and not r["joined"]["joined"])
        P.check("bob's Huddle hears it ended, and why", r.get("joined") and r["joined"]["joined"] is False
                and "alice stopped hosting" in (r["joined"].get("why") or ""), r.get("joined"))
        sg = api(P, "bob", "suggest('anything')")
        P.check("bob can no longer suggest, and is told why in page words", sg.get("why") == "not-joined", sg)
        words_ok(P, "a guest's refusal", sg.get("error"))
        r = api(P, "alice", "hosting(0,0)")
        P.check("alice can host it again", any(x["session"] == sid and x["ok"] for x in r["hostable"]), r["hostable"])
    except Step as e:
        P.check("the story goes on through the page's routes", False, e)
    finally:
        P.finish()
    return P


def part_hold():
    """Who holds hosting started from the page: a reload does not end it; the computer sleeping does not end it; no
    page open on that computer for half a minute does, and bob's Huddle hears why."""
    P = Part("hold", {"alice": "mbp", "bob": "xps"})
    try:
        cx, code, sid = codex_setup(P)
        host_it(P, sid)
        j = api(P, "bob", f"joinSession('alice',{json.dumps(sid)})")
        P.check("bob joins", (j.get("joined") or {}).get("joined"), j)
        # a reload: the page closes, another opens a few seconds later
        P.do("alice", "close")
        time.sleep(3)
        P.open_huddle("alice")
        time.sleep(35)
        r = api(P, "alice", "hosting(0,0)")
        P.check("a reload of alice's page does not end hosting", hosted_of(r, sid) is not None, r.get("hosted"))
        # the computer sleeps: alice's Huddle stops for 45 s (SIGSTOP), her browser stays
        pid = P.pid("alice")
        os.kill(pid, 19)
        t, seen, sent = time.time(), [], None
        while time.time() - t < 45:
            jb = api(P, "bob", "hosting(0,0)").get("joined") or {}
            now = (jb.get("joined"), jb.get("host_online"), jb.get("why"))
            if not seen or seen[-1][1] != now:
                seen.append((round(time.time() - t), now))
            if sent is None and time.time() - t > 10:
                sent = api(P, "bob", "suggest('Are you there?')")
            time.sleep(2)
        os.kill(pid, 18)
        print("bob's view while alice's computer slept (s, (joined, host_online, why)):", seen, flush=True)
        print("bob suggested 10 s into the sleep:", sent, flush=True)
        r = poll(P, "alice", "hosting(0,0)", lambda r: r is not None and "hosted" in r, 20)
        P.check("after 45 s asleep, alice's computer wakes and still hosts it", hosted_of(r, sid) is not None, r)
        r = poll(P, "bob", "hosting(0,0)", lambda r: (r.get("joined") or {}).get("host_online"), 30)
        jb = r.get("joined") or {}
        print("bob's view after alice's computer woke:", {k: jb.get(k) for k in ("joined", "host_online", "why")}, flush=True)
        time.sleep(3)
        wt = [x["text"] for x in (hosted_of(api(P, "alice", "hosting(0,0)"), sid) or {}).get("waiting", [])]
        print("what waits for alice after she woke:", wt, flush=True)
        P.check("bob's Huddle says whether he is still in it, and why not", jb.get("joined") is True
                or "joins again by itself" in (jb.get("why") or ""), jb)
        if not jb.get("joined") and "by itself" in (jb.get("why") or ""):
            # what it said is so: it joins again by itself, now that her computer answers
            r = poll(P, "bob", "hosting(0,0)", lambda r: (r.get("joined") or {}).get("joined"), 30)
            jb = r.get("joined") or {}
            P.check("bob's Huddle joins again by itself, as it said", jb.get("joined") is True, jb)
        if not jb.get("joined"):
            j = api(P, "bob", f"joinSession('alice',{json.dumps(sid)})")
            P.check("bob joins again once her computer answers", (j.get("joined") or {}).get("joined"), j)
        # no page at all
        t = time.time()
        P.do("alice", "close")
        r = poll(P, "bob", "hosting(0,0)", lambda r: (r.get("joined") or {}).get("joined") is False, 75, 2)
        took = time.time() - t
        P.check("with no Huddle page open on alice's computer, hosting ends after about half a minute",
                (r.get("joined") or {}).get("joined") is False and 25 <= took <= 70, f"{took:.0f} s {r.get('joined')}")
        P.check("... and bob's Huddle says why", "alice stopped hosting" in ((r.get("joined") or {}).get("why") or ""),
                r.get("joined"))
        print(f"hosting ended {took:.0f} s after alice's last page closed", flush=True)
    except Step as e:
        P.check("the story goes on through the page's routes", False, e)
    finally:
        P.finish()
    return P


class RealClaude:
    """The real Claude Code, open in the person's terminal (a pseudo-terminal here) with that person's home, so the
    hooks `huddle setup` wrote there report to their Huddle; prompts are typed into it. Its network and sign-in come
    from this environment, as the `realclaude` helper gives them; nothing of it reaches Huddle. The folder is marked
    trusted and `ls` allowed beforehand, as a person who has used it before would have."""

    def __init__(self, P, who, cwd, allow=("Bash(ls:*)",)):
        self.P, self.who, self.cwd, self.out, self.pid, self.fd = P, who, cwd, b"", None, None
        drop = ("CLAUDE_CODE_MESSAGING_SOCKET", "CLAUDE_CODE_MESSAGING_TOKEN", "CLAUDE_CODE_SESSION_ID",
                "CLAUDE_CODE_REMOTE_SESSION_ID", "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "AI_AGENT")
        e = {k: v for k, v in os.environ.items() if k not in drop and not k.startswith("HUDDLE")}
        pe = P.env(who)
        e.update(HOME=pe["HOME"], CLAUDE_CONFIG_DIR=pe["CLAUDE_CONFIG_DIR"], HUDDLE_HOME=pe["HUDDLE_HOME"],
                 HUDDLE_MACHINE=pe["HUDDLE_MACHINE"], HUDDLE_NO_UPDATE="1", HUDDLE_NO_SERVICE="1",
                 TERM="xterm-256color")
        # Huddle is on the person's PATH, as an install puts it there: `! huddle turn CODE` runs in this shell
        e["PATH"] = os.path.dirname(os.path.abspath(ps.BIN)) + os.pathsep + e.get("PATH", "")
        self.env = e
        cfg = pe["CLAUDE_CONFIG_DIR"]
        j = os.path.join(cfg, ".claude.json")
        v = json.loads(text_of(j) or "{}")
        v.update(hasCompletedOnboarding=True, theme="light")
        v.setdefault("projects", {})[cwd] = {"hasTrustDialogAccepted": True, "hasCompletedProjectOnboarding": True}
        json.dump(v, open(j, "w"))
        st = os.path.join(cfg, "settings.json")
        v = json.loads(text_of(st) or "{}")
        v.setdefault("permissions", {}).setdefault("allow", []).extend(allow)
        json.dump(v, open(st, "w"))

    def start(self):
        import pty
        self.pid, self.fd = pty.fork()
        if self.pid == 0:
            os.chdir(self.cwd)
            # the model is given from outside (REAL_CLAUDE_MODEL): a small one keeps the turns quick
            os.execvpe("claude", ["claude", "--model", os.environ["REAL_CLAUDE_MODEL"]], self.env)
        self.pump(8)

    def pump(self, secs):
        import select
        end = time.time() + secs
        while time.time() < end:
            r, _, _ = select.select([self.fd], [], [], 0.2)
            if r:
                try:
                    self.out += os.read(self.fd, 65536)
                except OSError:
                    return

    def screen(self):
        return re.sub(rb"\x1b\[[0-9;?>]*[a-zA-Z]", b"", self.out).decode(errors="replace")

    def type(self, text, wait_for=None, secs=90):
        mark = len(self.out)
        os.write(self.fd, text.encode())
        self.pump(0.8)
        os.write(self.fd, b"\r")
        end = time.time() + secs
        while time.time() < end:
            self.pump(1)
            tail = re.sub(rb"\x1b\[[0-9;?>]*[a-zA-Z]", b"", self.out[mark:]).decode(errors="replace")
            after = tail.split(text[-12:])[-1]
            if (wait_for and wait_for in after and re.search(r"done \d", after)) or \
                    (not wait_for and re.search(r"done \d", after)):
                self.pump(1.5)
                return tail
        return re.sub(rb"\x1b\[[0-9;?>]*[a-zA-Z]", b"", self.out[mark:]).decode(errors="replace")

    def close(self):
        if self.pid:
            try:
                os.kill(self.pid, 9)
                os.waitpid(self.pid, 0)
            except OSError:
                pass


def part_claude():
    """bob follows alice's real Claude Code session in full as it happens; she hosts it, lets him drive, takes it back:
    each tool call then ends its turn, and she lets it use tools again through Huddle's window."""
    P = Part("claude", {"alice": "mbp", "bob": "xps"})
    cc = None
    try:
        team_cli(P)
        code = checkout(P, "alice")
        P.cli("alice", "setup", "--no-service")
        project_cli(P, code)
        if not os.environ.get("REAL_CLAUDE_MODEL"):
            raise Step("set REAL_CLAUDE_MODEL to the model the real Claude Code should use")
        cc = RealClaude(P, "alice", code)
        cc.start()
        out = cc.type("Reply with the single word: pineapple", wait_for="pineapple")
        P.check("the real Claude Code answers alice in her terminal", "pineapple" in out.lower().split("single word")[-1],
                out[-800:])
        grant_watch(P)
        P.open_huddle("alice")
        P.open_huddle("bob")
        sid = session_id(P, "alice", "claude")
        if not sid:
            raise Step("alice's page does not know her Claude Code session")
        own = api(P, "alice", f"follow('alice',{json.dumps(sid)},null,0)")
        P.check("following one's own session is refused, with a reason", own.get("why") == "own", own)
        f = api(P, "bob", f"follow('alice',{json.dumps(sid)},null,0)")
        P.check("bob follows it: his Huddle says whose, on which computer, that it answers, and until when he may",
                f.get("person") == "alice" and (f.get("host") or {}).get("machine") == "mbp" and f["host"]["online"]
                and f.get("until"), json.dumps(f)[:1200])
        cur = f.get("cursor")
        time.sleep(2)  # alice's computer hears that bob follows
        got, stamps, last = [], {}, [None]
        stop = threading.Event()

        def follow():
            c = cur
            while not stop.is_set():
                r = last[0] = api(P, "bob", f"follow('alice',{json.dumps(sid)},{json.dumps(c)},5)")
                if r.get("cursor"):
                    c = r["cursor"]
                for x in r.get("content") or []:
                    got.append(x)
                    stamps.setdefault(x.get("command") or x.get("prompt") or x["kind"], time.time())
        th = threading.Thread(target=follow, daemon=True)
        th.start()
        t_sent = time.time()
        out = cc.type("Use the Bash tool to run: ls src. Then say in one short sentence what is there.", wait_for="lib.rs")
        t_done = time.time()
        P.check("alice's second turn runs a command", "lib.rs" in out, out[-800:])
        until(lambda: any("ls src" in (x.get("command") or "") for x in got), 20)
        stop.set()
        th.join(10)
        cmd = next((x for x in got if "ls src" in (x.get("command") or "")), None)
        prm = next((x for x in got if "Use the Bash tool" in (x.get("prompt") or "")), None)
        P.check("bob's Huddle has alice's prompt, the command and its output, in full", cmd and prm
                and "lib.rs" in (cmd.get("output") or ""), json.dumps(got)[:1500] or json.dumps(last[0])[:1500])
        if cmd:
            lag = stamps.get(cmd["command"], 0) - t_sent
            print(f"the command reached bob {lag:.1f} s after alice sent the prompt (her turn took {t_done - t_sent:.1f} s)",
                  flush=True)
            P.check("... as it happens: the command reached bob before her turn had ended, or within seconds of it",
                    stamps[cmd["command"]] <= t_done + 5, f"{lag:.1f} s")
        st = api(P, "bob", "followStop()")
        P.check("bob stops following", "no longer follow" in (st.get("said") or ""), st)

        # hosting, a pass and a take-back leave a halt
        host_it(P, sid)
        j = api(P, "bob", f"joinSession('alice',{json.dumps(sid)})")
        P.check("bob joins alice's hosted Claude Code session", (j.get("joined") or {}).get("joined"), j)
        r = poll(P, "alice", "hosting(0,0)", lambda r: (hosted_of(r, sid) or {}).get("guests"))
        r = api(P, "alice", f"hostPass({json.dumps(sid)},'bob',15)")
        w, s = windowed(P, "alice", r)
        P.check("alice lets bob drive for 15 minutes, through the window", s.get("state") == "confirmed"
                and "15 minutes" in w, (w, s))
        until(lambda: (api(P, "bob", "hosting(0,0)").get("joined") or {}).get("you") == "driver", 20)
        tk = api(P, "alice", f"hostTake({json.dumps(sid)})")
        P.check("alice takes it back, and is told each tool call ends its turn until she lets it use tools again",
                "tool calls stay paused until you resume them" in (tk.get("said") or ""), tk)
        r = api(P, "alice", "hosting(0,0)")
        hl = next((x for x in r.get("halts", []) if x.get("session") == sid), None)
        P.check("alice's Huddle shows the halt: on which session, why, since when, and that Claude Code still runs",
                hl and "alice took back the driver right" in hl["why"] and hl["at"] and hl["running"] is True
                and hl["agent"] == "claude-code", r.get("halts"))
        P.check("... on the hosted session too", (hosted_of(r, sid) or {}).get("halt", {}) and hosted_of(r, sid)["halt"]["why"]
                == hl["why"], hosted_of(r, sid))
        api(P, "alice", f"hostEnd({json.dumps(sid)})")
        v = api(P, "alice", "view(0)")
        wh = [x for x in v["view"]["waiting"] if x["kind"] == "halt"]
        P.check("with hosting over, the halt still waits for alice, on that session", len(wh) == 1 and wh[0]["session"] == sid,
                v["view"]["waiting"])
        out = cc.type("Use the Bash tool to run: ls. Then say what is there.", secs=60)
        P.check("while the halt holds, the real Claude Code's tool call ends its turn", "took back" in out
                or "halt" in out.lower() or "resume" in out.lower(), out[-1200:])
        print("Claude Code under a halt said:\n" + out[-900:], flush=True)

        # letting it use tools again
        r = api(P, "alice", f"letToolsRun({json.dumps(sid)})")
        w, s = windowed(P, "alice", r)
        P.check("letting it use tools again goes through Huddle's window, which says why it stopped",
                "re-enables tool calls" in w and "took back" in w, w)
        words_ok(P, "the resume window", w, s.get("message"))
        P.check("... once confirmed, the halt is gone", s.get("state") == "confirmed"
                and not api(P, "alice", "hosting(0,0)")["halts"], s)
        again = api(P, "alice", f"letToolsRun({json.dumps(sid)})")
        P.check("asking again is refused, with a reason", again.get("why") == "no-halt", again)
        out = cc.type("Use the Bash tool to run: ls src. Then say what is there.", wait_for="lib.rs")
        if "lib.rs" not in out:  # a small model, just stopped twice, may answer without trying: ask once more
            print("Claude Code, asked once:\n" + out[-600:], flush=True)
            out = cc.type("Please try the Bash tool again now: ls src", wait_for="lib.rs")
        P.check("the real Claude Code runs its tool calls again", "lib.rs" in out, out[-800:])
    except Step as e:
        P.check("the story goes on through the page's routes", False, e)
    finally:
        if cc:
            cc.close()
        P.finish()
    return P


def real_claude_for_huddle(P, who, cwd, allow):
    """The real Claude Code in the place of the stand-in, for the Claude Code Huddle starts itself: a `claude` first on
    the person's PATH that runs the real one with the network of this environment (only its proxy, certificates and
    sign-in, kept in the part's folder, which goes when the part ends) and the small model given from outside."""
    if not os.environ.get("REAL_CLAUDE_MODEL"):
        raise Step("set REAL_CLAUDE_MODEL to the model the real Claude Code should use")
    RealClaude(P, who, cwd, allow=allow)  # its folder trusted and the commands allowed, as for one typed into
    keep = re.compile(r"^(HTTPS?_PROXY|https?_proxy|NO_PROXY|no_proxy|NODE_EXTRA_CA_CERTS|SSL_CERT_FILE|ANTHROPIC_.*|"
                      r"CLAUDE_SESSION_INGRESS_TOKEN_FILE|CLAUDE_CODE_PROXY_RESOLVES_HOSTS|CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST|"
                      r"CLAUDE_CODE_REMOTE|CLAUDE_CODE_USE_CCR_V2|CLAUDE_CODE_REMOTE_ENVIRONMENT_TYPE|CCR_.*)$")
    envf = os.path.join(P.D, "claude-net.json")
    fd = os.open(envf, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        json.dump({k: v for k, v in os.environ.items() if keep.match(k)}, f)
    real = shutil.which("claude", path=os.environ.get("PATH", "")) or "claude"
    w = os.path.join(P.fake, "claude")
    with open(w, "w") as f:
        f.write(f"""#!/usr/bin/env python3
import json, os, sys
e = dict(os.environ); e.update({{k: v for k, v in json.load(open({envf!r})).items() if k not in e}})
e.setdefault("DISABLE_AUTOUPDATER", "1")
a = sys.argv[1:]
if a[:1] == ["-p"] and "--model" not in a:
    a = a + ["--model", {os.environ["REAL_CLAUDE_MODEL"]!r}]
os.execve({real!r}, [{real!r}] + a, e)
""")
    os.chmod(w, 0o755)


def part_leftover():
    """alice's live session, the real Claude Code that Huddle started, is in the middle of a long step when Huddle
    stops; once Huddle is back, her Huddle says the Claude Code it started still runs, which process, since when and
    that it checked it is its own; she ends it from the page."""
    P = Part("leftover", {"alice": "mbp", "bob": "xps"})
    try:
        team_cli(P)
        P.cli("alice", "setup", "--no-service")
        code = checkout(P, "alice")
        project_cli(P, code)
        real_claude_for_huddle(P, "alice", code, allow=("Bash(sleep:*)",))
        P.open_huddle("alice", scale=2 if SHOTS_OWNER else 1)
        # the project's day, as redesigned: its New session row, opened from "Start a session" when nothing ran today
        P.see("alice", "Start a session", ms=30000)
        P.click("alice", "Start a session")
        P.click("alice", "a folder")
        P.fill("alice", "Another folder, as its full path", code)
        P.click("alice", "Check it")
        P.click("alice", "Start in ~/code/api")  # it starts (Huddle\'s window first)
        P.confirm("alice")
        P.see("alice", "You drive", ms=60000)
        P.click("alice", "Open")
        P.fill("alice", "What should Claude do?", "Use the Bash tool to run: sleep 150. Then say done.")
        P.click("alice", "Send to Claude")
        P.see("alice", "Stop Claude", ms=30000)
        reg = os.path.join(P.home("alice"), ".claude", "sessions")
        pids = until(lambda: [int(f[:-5]) for f in os.listdir(reg) if f.endswith(".json")] if os.path.isdir(reg) else None, 30)
        P.check("the real Claude Code that Huddle started runs the long step", pids, os.listdir(reg) if os.path.isdir(reg) else reg)
        # the sleep has started when its command shows on the page
        P.see("alice", "sleep 150", ms=60000)
        P.cli("alice", "stop", timeout=60)
        alive = lambda pid: os.path.exists(f"/proc/{pid}") and "zombie" not in text_of(f"/proc/{pid}/status").lower()
        P.check("after Huddle stopped, the Claude Code it started still runs", pids and alive(pids[0]), pids)
        P.cli("alice", "team")
        P.open_huddle("alice", scale=2 if SHOTS_OWNER else 1)
        r = poll(P, "alice", "hosting(0,0)", lambda r: r.get("leftovers"), 30)
        lo = (r.get("leftovers") or [{}])[0]
        started = os.stat(f"/proc/{pids[0]}").st_mtime * 1000 if pids else 0
        P.check("alice's Huddle says what is left over: the Claude Code it started, its process, for which session, "
                "since when, and that it checked it is its own",
                lo.get("pid") == pids[0] and lo.get("checked") is True and lo.get("why") is None and lo.get("label")
                and lo.get("started_at") and abs(lo["started_at"] - started) < 120_000, json.dumps(r.get("leftovers")))
        v = api(P, "alice", "view(0)")
        wl = [x for x in v["view"]["waiting"] if x["kind"] == "leftover"]
        P.check("... it is among what waits for alice, on that session", len(wl) == 1 and wl[0]["session"] == lo.get("session")
                and str(pids[0]) in wl[0]["text"], v["view"]["waiting"])
        none = api(P, "alice", "leftoverEnd('no-such-session')")
        P.check("ending something Huddle did not start is refused, with a reason", none.get("why") == "gone", none)
        go(P, "alice", lo.get("session"))
        P.see("alice", "still runs", ms=20000)
        txt = P.B("eval", "alice", js="document.body.innerText").get("value") or ""
        P.check("... the page names it by its session, folder and time, not by a process number, and says when Huddle "
                "started again", str(pids[0]) not in txt and "started again at" in txt and "/tmp/" not in txt, txt[:600])
        P.check("... Huddle says when it started again", isinstance(r.get("up_since"), int) and r["up_since"] > lo["started_at"],
                r.get("up_since"))
        look(P, "alice", "leftover")
        P.click("alice", "End session")
        P.see("alice", "has ended", ms=20000)
        P.see("alice", "Ended at", ms=15000)
        P.check("alice ends it from the page, and it has ended", until(lambda: not alive(pids[0]) or None, 10), pids)
        look(P, "alice", "leftover-ended")
        r = api(P, "alice", "hosting(0,0)")
        P.check("... nothing is left over now", r.get("leftovers") == [], r.get("leftovers"))
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.people:
            if w in P.opened:
                P.shot(w, f"failed-{w}")
                print(f"--- {w}'s page:\n{P.text(w)[:3000]}")
    finally:
        P.finish()
    return P


SCAN = os.environ.get("HUDDLE_SESSIONS_SCAN")  # with HUDDLE_THEME_SCAN (theme/scan.js): each screen's styles, for the theme check
SCAN_JS = os.environ.get("HUDDLE_THEME_SCAN", "")
SHOTS_OWNER = os.environ.get("HUDDLE_SESSIONS_SHOTS")  # pictures for the owner: sessions-<state>-<width>[-dark].png
MEASURE = r"""(()=>{const out=[];const D=document.documentElement;if(D.scrollWidth>innerWidth+1)out.push('sideways scroll '+D.scrollWidth);
 const lum=c=>{const m=c.match(/[\d.]+/g).map(Number);const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(m[0])+.7152*f(m[1])+.0722*f(m[2])};
 const bgOf=el=>{for(let e=el;e;e=e.parentElement){const c=getComputedStyle(e).backgroundColor;const m=c.match(/[\d.]+/g);if(m&&(m[3]===undefined||+m[3]>.5))return c}return getComputedStyle(document.body).backgroundColor};
 const root=document.querySelector('.sx')||document.body,T=[],w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 while(w.nextNode()){const t=w.currentNode;if(!t.data.trim())continue;const el=t.parentElement,cs=getComputedStyle(el);if(cs.visibility==='hidden'||cs.display==='none'||+cs.opacity===0||el.closest('.sr,[hidden]'))continue;
  const rg=document.createRange();rg.selectNodeContents(t);let clip=el,cut=false;for(let e=el;e&&e!==root;e=e.parentElement)if(getComputedStyle(e).overflow!=='visible'){clip=e;cut=true;break}const box=clip.getBoundingClientRect();for(const q0 of rg.getClientRects()){/* what a box that clips shows of it, also sideways (a title cut with an ellipsis before its time) */const L=Math.max(q0.left,box.left),R=Math.min(q0.right,box.right),q=cut?{left:L,right:R,width:R-L,top:q0.top,bottom:q0.bottom}:q0;if(q.width<2||q.top>=box.bottom-1)continue;if(q.left<-1||q.right>innerWidth+1)out.push('text off the page "'+t.data.trim().slice(0,30)+'"');T.push({el,q,txt:t.data.trim().slice(0,30)})}
  const a=lum(cs.color),b=lum(bgOf(el)),cr=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);if(cr<4.5)out.push('contrast '+cr.toFixed(2)+' "'+t.data.trim().slice(0,30)+'"')}
 for(let i=0;i<T.length;i++)for(let j=i+1;j<T.length;j++){const a=T[i].q,c=T[j].q;if(T[i].el===T[j].el||T[i].el.contains(T[j].el)||T[j].el.contains(T[i].el))continue;const ox=Math.min(a.right,c.right)-Math.max(a.left,c.left),oy=Math.min(a.bottom,c.bottom)-Math.max(a.top,c.top);if(ox>2&&oy>3)out.push('text over text "'+T[i].txt+'" / "'+T[j].txt+'"')}
 const pts=[];for(const s of root.querySelectorAll('svg path, svg line')){let L=0;try{L=s.getTotalLength()}catch(e){}const m=s.getScreenCTM();if(!m||!L||getComputedStyle(s).stroke==='none')continue;for(let d=0;d<=L;d+=4){const P=s.getPointAtLength(d);pts.push([m.a*P.x+m.c*P.y+m.e,m.b*P.x+m.d*P.y+m.f])}}
 for(const t of T){const q=t.q;let hit=0;for(const[x,y]of pts)if(x>q.left+1&&x<q.right-1&&y>q.top+2&&y<q.bottom-2){hit++;if(hit>1)break}if(hit>1)out.push('text over strand "'+t.txt+'"')}
 /* the theme's pills: 34 px high, 40 for the main step; the header's words are the page's, not this screen's */const min=34;for(const e of root.querySelectorAll('button,a,textarea')){const q=e.getBoundingClientRect();if(!q.width||e.closest('header,#zoom,#where,nav'))continue;const inl=e.classList.contains('lnk')||e.classList.contains('pick')||e.tagName==='A';
  if(!inl&&q.height<min-.5)out.push('target '+Math.round(q.width)+'x'+Math.round(q.height)+' "'+e.textContent.trim().slice(0,20)+'"');if(inl&&q.height<(innerWidth<500?24:18))out.push('inline target '+Math.round(q.height)+' "'+e.textContent.trim().slice(0,20)+'"')}
 if(innerWidth>=1400){const k=root.querySelector('#next .k:not(.o)')||root.querySelector('#next .k');if(k&&k.getBoundingClientRect().bottom>innerHeight)out.push('main action below the fold')}
 return [...new Set(out)]})()"""


PAUSE = set(filter(None, os.environ.get("HUDDLE_SESSIONS_PAUSE", "").split(",")))
LAB = os.environ.get("HUDDLE_SESSIONS_LAB")


def pause(P, state):
    """For one who draws these screens: the story stops at `state` (HUDDLE_SESSIONS_PAUSE=halt,taken) with its real
    daemons running, and runs the browser commands written to LAB/cmd.json ({"who", "c", ...}) until one says "go".
    The page's files are read again on each reload, so a change to the page is seen at once."""
    if state not in PAUSE or not LAB:
        return
    os.makedirs(LAB, exist_ok=True)
    with open(os.path.join(LAB, "at"), "w") as f:
        f.write(state)
    end, n = time.time() + 3600, 0
    while time.time() < end:
        c = os.path.join(LAB, "cmd.json")
        if not os.path.exists(c):
            time.sleep(0.3)
            continue
        try:
            m = json.load(open(c))
        except ValueError:
            time.sleep(0.2)
            continue
        os.remove(c)
        if m.get("c") == "go":
            break
        who, cmd = m.pop("who", "alice"), m.pop("c")
        try:
            if cmd == "reopen":  # the page opened again, as the app entry does, on the screen it showed: it reads its files anew
                at = P.B("eval", who, js="HUD.nav.shown?.()||null").get("value")
                P.open_huddle(who, scale=2 if SHOTS_OWNER else 1)
                time.sleep(2)
                r = P.B("eval", who, js=f"(HUD.nav.session({json.dumps(at)}),1)") if at else {"ok": True}
                time.sleep(2)
            else:
                r = P.B(cmd, who, **m)
        except Exception as e:  # the lab goes on; the error is the answer
            r = {"error": str(e)}
        n += 1
        with open(os.path.join(LAB, "out.json.tmp"), "w") as f:
            json.dump(r, f)
        os.replace(os.path.join(LAB, "out.json.tmp"), os.path.join(LAB, "out.json"))
    os.remove(os.path.join(LAB, "at"))


def look(P, who, state, widths=(1440, 720, 400)):
    """The screen as it is now, at each width, light and dark: measured, and pictured for the owner when asked."""
    pause(P, state)
    bad = []
    for dark in (False, True):
        P.B("dark", who, dark=dark)
        for w in widths:
            P.B("size", who, width=w, height=860 if w < 500 else 900)
            time.sleep(0.4)
            bad += [f"{w}{' dark' if dark else ''}: {x}" for x in (P.B("eval", who, js=MEASURE).get("value") or [])]
            if SCAN and not dark:  # the theme's own check (theme/check.js) reads what this scan of the page returns
                os.makedirs(SCAN, exist_ok=True)
                with open(os.path.join(SCAN, f"{state}-{w}.json"), "w") as f:
                    json.dump(P.B("eval", who, js=text_of(SCAN_JS)).get("value"), f)
            if SHOTS_OWNER:
                os.makedirs(SHOTS_OWNER, exist_ok=True)
                P.B("shot", who, path=os.path.join(SHOTS_OWNER, f"sessions-{state}-{w}{'-dark' if dark else ''}.png"))
    P.B("dark", who, dark=False)
    P.B("size", who, width=1440, height=900)
    time.sleep(0.4)
    P.shot(who, state)
    # the page's own words keep its rules; what people and agents wrote (prompts, replies, output) is theirs
    own = P.B("eval", who, js="(()=>{const c=document.body.cloneNode(true);c.querySelectorAll('[hidden],.ask b,.said,.ran b,.q p,.cmd,.did-l b,"
              "q,pre,code,textarea').forEach(e=>e.remove());return c.innerText})()").get("value") or ""
    words = [why for rx, why in ps.BANNED if rx.search(own)]
    P.check(f"{who}: {state}: no emoji, em dash, gendered pronoun or terminal in the page's own words", not words, words)
    P.check(f"{who}: {state}: no sideways scroll, no text over text or strands, contrast and targets kept, at 1440, 720 "
            "and 400, light and dark", not bad, "\n".join(bad[:20]))


def go(P, who, sid):
    """The person opens the session (as a click on it on the team's day does)."""
    P.B("eval", who, js=f"HUD.nav.session({json.dumps(sid)});1")
    time.sleep(1.5)


def part_screens():
    """The page, clicked through by alice and bob with the real Claude Code: bob follows alice's session in full and
    sees each step as it happens; she hosts it from the page, bob joins and suggests, she copies it into Claude Code;
    she lets him drive, takes the wheel back, sees the halt, and lets it use its tools again through Huddle's window;
    she stops hosting."""
    P = Part("screens", {"alice": "mbp", "bob": "xps"})
    cc = None
    try:
        team_cli(P)
        code = checkout(P, "alice")
        P.cli("alice", "setup", "--no-service")
        project_cli(P, code)
        if not os.environ.get("REAL_CLAUDE_MODEL"):
            raise Step("set REAL_CLAUDE_MODEL to the model the real Claude Code should use")
        cc = RealClaude(P, "alice", code)
        cc.start()
        cc.type("Reply with the single word: pineapple", wait_for="pineapple")
        grant_watch(P)
        P.open_huddle("alice", scale=2 if SHOTS_OWNER else 1)
        P.open_huddle("bob", scale=2 if SHOTS_OWNER else 1)
        sid = session_id(P, "alice", "claude")
        if not sid:
            raise Step("alice's page does not know her Claude Code session")
        label = (api(P, "alice", "view(0)")["view"].get("sessions") or [{}])
        label = next((x.get("label") for x in label if x.get("id") == sid), None) or ""

        # what alice sees before anyone follows: hosting offered
        go(P, "alice", sid)
        P.see("alice", "Host it", ms=20000)
        look(P, "alice", "offer")
        # bob follows it in full, from the page
        go(P, "bob", sid)
        P.click("bob", "Follow it")
        P.see("bob", "Stop following")
        out = cc.type("Use the Bash tool to run: ls src. Then say in one short sentence what is there.", wait_for="lib.rs")
        # the newest turn's command and how it went stand in What was run, as every turn's; what it printed is one
        # underlined word after it
        P.see("bob", "What it printed", ms=30000)
        look(P, "bob", "follow")
        P.click("bob", "What it printed")
        P.see("bob", "lib.rs", ms=5000)
        P.click("bob", "Hide what it printed")
        # in the turn, as in a live session, what it printed is one press away
        P.click("bob", "Turn")
        P.click("bob", "What it printed")
        P.see("bob", "lib.rs", ms=10000)
        go(P, "bob", sid)
        go(P, "alice", sid)
        P.see("alice", "bob follows it in full")
        look(P, "alice", "followed")

        # alice hosts it; bob joins and suggests; she copies it into Claude Code
        P.click("alice", "Host it")
        w = P.confirm("alice")
        P.check("hosting goes through Huddle's window", "join" in w, w[:300])
        P.see("alice", "Stop hosting", ms=20000)
        go(P, "bob", sid)
        P.click("bob", "Join it")
        P.see("bob", "Your suggestion", ms=20000)
        look(P, "bob", "joined")
        P.see("alice", "bob joined", ms=20000)
        look(P, "alice", "hosted")
        # bob's line in the column says his state whole ("bob can suggest", then Let bob drive): Write to bob is in
        # the session's head, once, and never pushed into his line
        wr = P.do("alice", "eval", js="[...document.querySelectorAll('button,a')].filter(e=>e.offsetParent&&e.innerText.trim()"
                                      "==='Write to bob').map(e=>!!e.closest('header,.sh9,h1,.s9h')||e.getBoundingClientRect().top<70)")
        P.check("alice's column: bob's line is whole, and Write to bob is once, in the head",
                wr == [True] and re.search(r"bob\s+can suggest\s+Let bob drive", P.text("alice")), (wr, P.text("alice")[:900]))
        P.fill("bob", "Your suggestion", "Use the Bash tool to run: ls -a. Then say what is there.")
        P.click("bob", "Suggest to alice")
        P.see("alice", "ls -a", ms=20000)
        look(P, "alice", "waits")
        look(P, "bob", "sent")
        P.click("alice", "Copy for Claude Code")
        P.see("alice", "Paste it into Claude Code", ms=10000)
        txt = until(lambda: P.do("alice", "clipboard") or None, 10) or ""
        P.check("Copy gives the one line that brings bob's words into Claude Code", re.fullmatch(r"! huddle turn \w+", txt.strip()),
                txt or P.text("alice")[-1500:])
        out = cc.type(txt.strip(), wait_for="src", secs=90)
        P.check("alice pastes it into the real Claude Code: bob's words go in, marked as his, and it acts on them",
                "src" in out.split(txt.strip()[-6:])[-1] and "bob" in out, out[-900:])
        P.see("bob", "copied", ms=20000)
        look(P, "bob", "copied")
        # a second suggestion, which she drops: bob is told nothing of it reached Claude Code
        P.fill("bob", "Your suggestion", "Use the Bash tool to run: rm -rf src.")
        P.click("bob", "Suggest to alice")
        P.see("alice", "rm -rf src", ms=20000)
        P.click("alice", "Drop")
        P.see("alice", "Dropped at", ms=10000)
        P.see("bob", "alice did not take it", ms=20000)
        P.check("... a dropped suggestion is gone from what waits, on her side",
                "Copy for Claude Code" not in P.text("alice"), P.text("alice")[-1500:])
        look(P, "bob", "dropped")

        # she lets bob drive, then takes the wheel back
        P.click("alice", "Let bob drive")  # the pill at bob's strand
        P.click("alice", "How long bob drives: an hour. Change")
        P.click("alice", "half an hour")
        P.click("alice", "Let bob drive")  # the one in the column, under how long
        w = P.confirm("alice")
        P.check("letting bob drive goes through Huddle's window", "bob" in w, w[:300])
        P.see("bob", "You drive until", ms=20000)
        d = [h["driver"] for h in api(P, "alice", "hosting(0,0)").get("hosted", []) if h.get("driver")]
        P.check("... for the half hour picked in the sentence",
                len(d) == 1 and 28 <= (d[0]["until"] - time.time() * 1000) / 60000 <= 30.5, d)
        P.see("bob", "You drive until", ms=20000)
        look(P, "alice", "driving")
        P.click("alice", "Take back")
        P.see("alice", "stops at each tool call", ms=20000)
        out = cc.type("Use the Bash tool to run: ls. Then say what is there.", secs=60)
        P.see("alice", "Huddle ended this turn", ms=20000)
        look(P, "alice", "halt")
        look(P, "bob", "taken")
        P.click("alice", "Resume tool calls")
        w = P.confirm("alice")
        P.check("letting it use its tools again goes through Huddle's window", "re-enables tool calls" in w, w[:300])
        P.see("alice", "uses its tools again", ms=20000)
        P.check("... and the halt is gone", not api(P, "alice", "hosting(0,0)")["halts"])
        look(P, "alice", "resumed")
        out = cc.type("Huddle lets you use tools again now. Use the Bash tool to run: ls src.", wait_for="lib.rs")
        if "lib.rs" not in out:  # a small model, just stopped twice, may answer from memory without trying: ask once more
            out = cc.type("Please try the Bash tool again now: ls src", wait_for="lib.rs")
        P.check("the real Claude Code runs its tool calls again", "lib.rs" in out, out[-600:])

        # she stops hosting
        P.click("alice", "Stop hosting")
        P.see("alice", "You stopped hosting", ms=20000)
        look(P, "alice", "stopped")
        P.see("bob", "stopped hosting", ms=30000)
        look(P, "bob", "guest-stopped")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.people:
            if w in P.opened:
                P.shot(w, f"failed-{w}")
                print(f"--- {w}'s page:\n{P.text(w)[:3000]}")
    finally:
        if cc:
            cc.close()
        P.finish()
    return P


PARTS = {"host": part_host, "hold": part_hold, "claude": part_claude, "leftover": part_leftover, "screens": part_screens}

if __name__ == "__main__":
    want = sys.argv[1:] or list(PARTS)
    done = []
    threads = [threading.Thread(target=lambda n=n: done.append(PARTS[n]())) for n in want]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    res = [r for P in done for r in P.results]
    bad = [f"{P.name}: {n}" for P in done for n, ok in P.results if not ok]
    print(f"{len(res) - len(bad)}/{len(res)} checks passed in {time.time() - ps.T0:.0f} s")
    if bad or len(done) < len(want):
        print("Failed:\n  " + "\n  ".join(bad))
        sys.exit(1)
    # the working folder goes once every check passed (it holds copies of the program), unless asked to keep it
    if os.environ.get("HUDDLE_E2E_KEEP") != "1":
        shutil.rmtree(ps.TOP, ignore_errors=True)
