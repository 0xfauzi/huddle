"""Coming back, in a live session of two people, against real daemons (page_story's Part: a HOME and a HUDDLE_HOME of
their own per person, Chromium through page_story_browser.js). alice starts a live Claude Code session from her page
(Huddle's stand-in for Claude Code, as page_live.py), bob joins it from his, and then something goes wrong:

    build && clean python3 tests/e2e/page_back_live.py [part ...]

Each part sets up the same two people and session (the team, the project and bob's rights through the command line,
the session started and joined in the pages), then does its one thing, and checks what each page says, that it is
true, that it comes back by itself or says what to press, that nothing is lost or doubled and that no right stays
longer than it should.
"""
import json, os, re, signal, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
from page_story import BIN, Step, until, text_of, team_cli, checkout

SHOTS = S.SHOTS


def ev(P, who, js):
    return P.B("eval", who, js=js).get("value")


def api(P, who, call):
    return ev(P, who, "(async()=>{try{return await HUD.api.%s}catch(e){return {error:e.message,why:e.why||null}}})()" % call)


def settle(P, w, s=8):
    time.sleep(0.3)
    until(lambda: ev(P, w, "!!(window.HUD&&HUD.settled&&HUD.settled())"), s)


def send(P, who, text, suggest=False):
    P.fill(who, "Suggest something to alice" if suggest else "What should Claude do?", text)
    P.click(who, "Suggest to alice" if suggest else "Send to Claude")


# BACK_SCALE=2: pages drawn at twice the pixels, for the owner's pictures.
SCALE = int(os.environ.get("BACK_SCALE", "1"))


def shot(P, who, what):
    P.shot(who, what)
    return os.path.join(SHOTS, f"{P.name}-{what}.png")


def body(P, who):
    return P.text(who)


def live_pair(P, drive=True, drive_for="1h", after_team=None, join=True, guests=("bob",)):
    """alice's live session with bob in it, both pages open on it. Returns the checkout."""
    team_cli(P)
    if after_team:
        after_team(P)
    P.cli("alice", "setup", "--no-service")
    code = checkout(P, "alice")
    P.cli("alice", "project", "create", "api", "--repo", "acme/api")
    for g in guests:
        P.cli("alice", "project", "add", "api", g)
        if not until(lambda: "api" in P.cli(g, "project"), 30):
            raise Step(f"{g} is not in api: " + P.cli(g, "project"))
        for right in ("watch-full",) + (("drive",) if drive else ()):
            out = P.in_terminal("alice", "grant", g, right, "--project", "api", "--for", drive_for if right == "drive" else "1h")
            if f"Gave {g}" not in out:
                raise Step(f"alice could not give {g} {right}: " + out[-400:])
    P.open_huddle("alice", scale=SCALE)
    P.click("alice", "Start a session", ms=30000)
    P.click("alice", "a folder")
    P.fill("alice", "Another folder, as its full path", code)
    P.click("alice", "Check it")
    P.click("alice", f"Start in {code}")  # it starts (Huddle's window first)
    w = P.confirm("alice")
    if "code/api" not in w:
        raise Step("Huddle's window for the new session does not name its folder: " + w[:400])
    P.see("alice", "You drive", ms=60000)
    P.click("alice", "Open")
    send(P, "alice", "Say hello")
    P.see("alice", "fake reply to: Say hello", ms=30000)
    if not join:
        settle(P, "alice")
        return code
    P.open_huddle("bob", scale=SCALE)
    P.click("bob", "Join", ms=30000)
    P.click("bob", "Open", ms=30000)
    P.see("bob", "fake reply to: Say hello", ms=30000)
    settle(P, "alice")
    settle(P, "bob")
    return code


def part_look():
    P = S.Part("look", {"alice": "mbp", "bob": "xps"})
    try:
        live_pair(P)
        shot(P, "alice", "a")
        shot(P, "bob", "b")
        print("ALICE:\n", body(P, "alice")[:3000])
        print("BOB:\n", body(P, "bob")[:3000])
    except Exception as e:
        P.check("the part went through", False, repr(e)[:800])
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def observe(P, tag, who=("alice", "bob"), n=900):
    for w in who:
        shot(P, w, f"{tag}-{w}")
        t = body(P, w)
        le = ev(P, w, "(async()=>{const s=HUD.nav.shown();if(!s)return null;let r=null;try{r=(await HUD.api.view(0)).ready[s]}catch(e){}return [HUD.core.liveEnd(s),r]})()")
        print(f"--- {P.name} {tag} {w} [{time.strftime('%H:%M:%S')}] liveEnd={le}:\n" + t[:n], flush=True)


def not_ended_by_her(P, how):
    """bob's page says the live session ended, and not that alice ended it: she did not."""
    t = body(P, "bob")
    P.check(f"bob reads that the live session ended, not that alice ended it ({how})",
            "alice ended this session" not in t and "alice ended it" not in t and ("ended" in t or "stopped" in t),
            t[:1200])


def claude_pids(P, code):
    out = []
    for p in os.listdir("/proc"):
        if p.isdigit() and "fake-claude-stream" in text_of(f"/proc/{p}/cmdline").replace("\0", " "):
            try:
                if os.readlink(f"/proc/{p}/cwd") == code:
                    out.append(int(p))
            except OSError:
                pass
    return out


def run(name, people, body_):
    P = S.Part(name, people)
    try:
        body_(P)
    except Exception as e:
        P.check("the part went through", False, repr(e)[:1500])
        for w in P.opened:
            try:
                P.shot(w, f"failed-{w}")
                print(f"--- failed {w}:\n{P.text(w)[:1500]}", flush=True)
            except Exception:
                pass
    finally:
        P.finish()
    return P


def part_hoststop():
    def go(P):
        live_pair(P)
        P.cli("alice", "stop")
        time.sleep(4)
        observe(P, "stopped4")
        time.sleep(25)
        observe(P, "stopped30")
        not_ended_by_her(P, "her Huddle was stopped")
        P.cli("alice", "team")
        time.sleep(12)
        observe(P, "started")
        time.sleep(20)
        observe(P, "started30")
    return run("hoststop", {"alice": "mbp", "bob": "xps"}, go)


def part_hostkill():
    def go(P):
        code = live_pair(P)
        send(P, "alice", "Think\nSLEEP: 6000")
        time.sleep(1.5)
        os.kill(P.pid("alice"), signal.SIGKILL)
        time.sleep(4)
        observe(P, "killed4")
        time.sleep(25)
        observe(P, "killed30")
        not_ended_by_her(P, "her Huddle was killed")
        print("claude left:", claude_pids(P, code), flush=True)
        P.cli("alice", "team")
        time.sleep(12)
        observe(P, "started")
        time.sleep(20)
        observe(P, "started30")
    return run("hostkill", {"alice": "mbp", "bob": "xps"}, go)


def part_guestkill():
    def go(P):
        live_pair(P)
        P.fill("bob", "Suggest something to alice", "Unsent words of bob")
        os.kill(P.pid("bob"), signal.SIGKILL)
        time.sleep(4)
        observe(P, "killed4")
        time.sleep(30)
        observe(P, "killed35")
        P.cli("bob", "team")
        time.sleep(12)
        observe(P, "started")
        time.sleep(20)
        observe(P, "started30")
    return run("guestkill", {"alice": "mbp", "bob": "xps"}, go)


def part_crash():
    def go(P):
        code = live_pair(P)
        send(P, "alice", "Think a while\nSLEEP: 8000")
        time.sleep(2)
        pids = claude_pids(P, code)
        print("claude pids:", pids, flush=True)
        for p in pids:
            os.kill(p, signal.SIGKILL)
        time.sleep(3)
        observe(P, "crashed3", n=1500)
        time.sleep(15)
        observe(P, "crashed18", n=1500)
    return run("crash", {"alice": "mbp", "bob": "xps"}, go)


def let_drive(P):
    P.click("alice", "Let drive", ms=30000)
    P.confirm("alice")
    P.see("bob", "Send to Claude", ms=30000)
    time.sleep(1)


def part_nowin():
    def go(P):
        team_cli(P)
        P.cli("alice", "setup", "--no-service")
        code = checkout(P, "alice")
        P.cli("alice", "project", "create", "api", "--repo", "acme/api")
        P.cli("alice", "stop")
        env0 = P.env
        def env(who):
            e = env0(who)
            if who == "alice":
                e.pop("HUDDLE_CONFIRM_BIN", None)
                e["DISPLAY"] = ":77"
            return e
        P.env = env
        P.open_huddle("alice", scale=SCALE)
        P.click("alice", "Start a session", ms=30000)
        P.click("alice", "a folder")
        P.fill("alice", "Another folder, as its full path", code)
        P.click("alice", "Check it")
        P.click("alice", f"Start in {code}")
        time.sleep(2)
        observe(P, "start", ("alice",), 2500)
        P.check("Start it cannot be pressed, and the page says why once",
                ev(P, "alice", "document.querySelector('#nw9')?.innerText||''").startswith("Huddle cannot open its window"),
                body(P, "alice")[:1500])
        P.says_true("alice", "no window")
    return run("nowin", {"alice": "mbp", "bob": "xps"}, go)


def part_fourth():
    def go(P):
        live_pair(P)
        for i in range(3):
            P.click("alice", "Let drive", ms=30000)
            c = P.code_shown("alice")
            P.answer_window("alice", "ZZZZ" if c != "ZZZZ" else "YYYY")
            time.sleep(2)
            observe(P, f"wrong{i}", ("alice",), 1500)
        P.click("alice", "Let drive", ms=30000)
        time.sleep(2)
        observe(P, "fourth", n=2500)
        P.says_true("alice", "fourth")
    return run("fourth", {"alice": "mbp", "bob": "xps"}, go)


def part_runout():
    def go(P):
        t0 = time.time()
        live_pair(P, drive_for="2m")
        let_drive(P)
        send(P, "bob", "Think long\nSLEEP: 90000")
        time.sleep(3)
        observe(P, "driving")
        left = 125 - (time.time() - t0)
        print("grant ends in about", round(left), "s", flush=True)
        time.sleep(max(0, left))
        observe(P, "ran-out")
        time.sleep(10)
        observe(P, "ran-out10", n=2000)
        P.says_true("bob", "ran out")
    return run("runout", {"alice": "mbp", "bob": "xps"}, go)


def part_removed():
    def go(P):
        live_pair(P)
        let_drive(P)
        P.fill("bob", "What should Claude do?", "Unsent words of bob")
        out = P.in_terminal("alice", "remove", "bob")
        print("remove:", out[-300:], flush=True)
        time.sleep(4)
        observe(P, "removed4", n=2000)
        time.sleep(15)
        observe(P, "removed20", n=2000)
        print("alice grants:", P.cli("alice", "grants"), flush=True)
    return run("removed", {"alice": "mbp", "bob": "xps"}, go)


def at_once(P, who_js):
    """Each page presses its button at the same moment (a shared clock, 1.5 s from now)."""
    t = int(time.time() * 1000) + 1500
    for who, js in who_js:
        ev(P, who, f"(()=>{{setTimeout(()=>{{{js}}},{t}-Date.now());return true}})()")
    time.sleep(2.5)


def click_js(text):
    return f"const b=[...document.querySelectorAll('button')].filter(b=>b.textContent.trim()==={json.dumps(text)});b.at(-1)?.click()"


def part_race():
    def go(P):
        live_pair(P)
        let_drive(P)
        at_once(P, [("alice", click_js("Take back")), ("bob", click_js("Give back"))])
        time.sleep(3)
        observe(P, "take-give", n=2000)
        let_drive(P)
        send(P, "bob", "Long one\nSLEEP: 6000")
        time.sleep(1)
        at_once(P, [("alice", click_js("Take back")), ("bob", click_js("Give back"))])
        time.sleep(3)
        observe(P, "take-give-turn", n=2000)
    return run("race", {"alice": "mbp", "bob": "xps"}, go)


def part_twice():
    def go(P):
        live_pair(P)
        f = os.path.join(P.D, "opened-alice")
        before = len(text_of(f).split())
        subprocess.run([BIN, "page", "--app"], env=P.env("alice"), capture_output=True, timeout=120, stdin=subprocess.DEVNULL)
        files = until(lambda: text_of(f).split()[before:] or None, 30) or []
        P.B("open", "alice2", file=files[-1], width=1440, height=900, scale=SCALE)
        P.opened["alice2"] = True
        P.people = dict(P.people)
        P.click("alice2", "Open", ms=30000)
        settle(P, "alice2")
        time.sleep(2)
        observe(P, "two", ("alice", "alice2"), 1500)
        send(P, "alice", "From the first page")
        time.sleep(3)
        observe(P, "first-sends", ("alice", "alice2", "bob"), 1500)
        # A reload posts the page's launch form again: the same code. The helper browser says no to the page's
        # question before leaving, so the reload is made the way the browser makes it: the launch file kept and
        # opened again in a tab of its own (alice3), after the first opening (alice2b).
        out = subprocess.run([BIN, "page", "--print"], env=P.env("alice"), capture_output=True, text=True, timeout=60,
                             stdin=subprocess.DEVNULL).stdout
        launch = next((w for w in out.split() if w.endswith(".html") and os.path.exists(w)), None)
        print("launch file:", launch, flush=True)
        if launch:
            keep = os.path.join(P.D, "kept-launch.html")
            with open(launch) as a, open(keep, "w") as b:
                b.write(a.read())
            P.B("open", "alice2b", file=launch, width=1440, height=900, scale=SCALE)
            P.opened["alice2b"] = True
            time.sleep(4)
            observe(P, "reload-first", ("alice2b",), 1500)
            P.B("open", "alice3", file=keep, width=1440, height=900, scale=SCALE)
            P.opened["alice3"] = True
            time.sleep(4)
            observe(P, "reloaded", ("alice", "alice2b", "alice3"), 1500)
    return run("twice", {"alice": "mbp", "bob": "xps"}, go)


def ports_of(pid, but):
    """The ports a daemon listens or receives on, but the page's own."""
    out = subprocess.run(["ss", "-Htunlp"], capture_output=True, text=True).stdout
    ports = set()
    for line in out.splitlines():
        if f"pid={pid}," in line:
            local = line.split()[4]
            port = int(local.rsplit(":", 1)[1])
            if port != but:
                ports.add((line.split()[0], port))
    return sorted(ports)


def block(rules, on):
    for proto, port in rules:
        spec = ["INPUT", "-i", "lo", "-p", proto, "--dport", str(port), "-m", "comment", "--comment", "huddle-back-lane",
                "-j", "DROP"]
        subprocess.run(["iptables", "-I" if on else "-D", *spec], check=False)


def part_net():
    def go(P):
        live_pair(P)
        rules = []
        for w in ("alice", "bob"):
            web = int(ev(P, w, "location.port") or 0)
            rules += ports_of(P.pid(w), web)
        print("blocking", rules, flush=True)
        P.fill("bob", "Suggest something to alice", "Written while the network was gone")
        block(rules, True)
        try:
            for t in (10, 25, 30):
                time.sleep(t)
                observe(P, f"cut{t}", n=1500)
        finally:
            block(rules, False)
        for t in (10, 30):
            time.sleep(t)
            observe(P, f"back{t}", n=1500)
    return run("net", {"alice": "mbp", "bob": "xps"}, go)


def part_relay():
    serve = []
    def move(P):
        key = P.cli("alice", "relay", "key").split()[-1]
        sk = __import__("socket").socket()
        sk.bind(("127.0.0.1", 0))
        port = sk.getsockname()[1]
        sk.close()
        serve.append(subprocess.Popen([BIN, "relay", "serve", "--listen", f"127.0.0.1:{port}", "--team", key],
                                      env=P.env("alice"), stdout=open(os.path.join(P.D, "serve.log"), "w"),
                                      stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL))
        until(lambda: "listen" in text_of(os.path.join(P.D, "serve.log")).lower() or None, 10)
        out = P.in_terminal("alice", "relay", f"http://127.0.0.1:{port}")
        print("relay:", out[-300:], flush=True)
        until(lambda: re.search(r"(direct|relay) \d", P.cli("alice", "team").split("  bob ", 1)[-1][:200]), 60)
        print("team:", P.cli("alice", "team"), flush=True)
    def go(P):
        try:
            live_pair(P, after_team=move)
            serve[0].kill()
            serve[0].wait()
            P.fill("bob", "Suggest something to alice", "After the relay went")
            P.click("bob", "Suggest to alice")
            for t in (10, 50):
                time.sleep(t)
                observe(P, f"relay-gone{t}", n=1500)
            print("team:", P.cli("alice", "team"), flush=True)
        finally:
            for x in serve:
                x.kill()
    return run("relay", {"alice": "mbp", "bob": "xps"}, go)


def part_update():
    """A page left open while Huddle is updated: the page's build is made older, then Huddle starts again."""
    def go(P):
        live_pair(P)
        ev(P, "alice", "HUD.state.version='0.0.1';true")
        P.cli("alice", "stop")
        time.sleep(4)
        P.cli("alice", "team")
        time.sleep(10)
        observe(P, "updated", ("alice",), 1500)
        P.check("the page says Huddle was updated", "Huddle was updated while this page was open" in body(P, "alice"),
                body(P, "alice")[:800])
        P.click("alice", "Go on with this page")
        time.sleep(1)
        observe(P, "went-on", ("alice", "bob"), 1500)
    return run("update", {"alice": "mbp", "bob": "xps"}, go)


def part_join2():
    """bob and carol press Join at the same moment; then alice lets bob drive while carol presses Leave."""
    def carol(P):
        link = json.loads(P.cli("alice", "link", "--json"))["link"]
        P.cli("carol", "join", link, "--as", "carol", "--no-setup")
        until(lambda: "carol" in P.cli("alice", "team"), 30)
        for x, y in (("alice", "carol"), ("carol", "alice")):
            P.in_terminal(x, "verify", y)
    def go(P):
        live_pair(P, after_team=carol, join=False, guests=("bob", "carol"))
        for g in ("bob", "carol"):
            P.open_huddle(g, scale=SCALE)
            P.see(g, "Join", ms=30000)
        at_once(P, [("bob", click_js("Join")), ("carol", click_js("Join"))])
        time.sleep(4)
        observe(P, "joined-at-once", ("alice", "bob", "carol"), 1500)
        for g in ("bob", "carol"):
            try:
                P.click(g, "Open", ms=15000)
            except Exception:
                pass
        time.sleep(3)
        observe(P, "opened", ("alice", "bob", "carol"), 1500)
        P.check("alice sees both in the session",
                all(f"{g}\n" in body(P, "alice") for g in ("bob", "carol")), body(P, "alice")[:800])
    return run("join2", {"alice": "mbp", "bob": "xps", "carol": "nuc"}, go)


PARTS = {"update": part_update, "join2": part_join2, "relay": part_relay, "net": part_net, "nowin": part_nowin, "fourth": part_fourth, "runout": part_runout, "removed": part_removed, "race": part_race,
         "twice": part_twice, "look": part_look, "hoststop": part_hoststop, "hostkill": part_hostkill, "guestkill": part_guestkill,
         "crash": part_crash}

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
    print(f"\n{len(res) - len(bad)}/{len(res)} checks passed" + (f"; failed: {bad}" if bad else ""), flush=True)
    if not bad and os.environ.get("HUDDLE_E2E_KEEP") != "1":
        import shutil
        shutil.rmtree(S.TOP, ignore_errors=True)
    sys.exit(1 if bad else 0)
