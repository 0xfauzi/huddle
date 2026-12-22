"""What was left to settle when the phase 9 branches came together, in the page against real daemons (page_story's
Part: a HOME and a HUDDLE_HOME of their own per person, Chromium through page_story_browser.js).

    cargo build && python3 tests/e2e/page_loose.py [part ...]

- service: Huddle kept running by a real systemd user manager (systemd 255 started as `systemd --user` in a mount
  namespace of its own, which needs root; the part says so and is skipped where it cannot start one). alice turns the
  login service on through Huddle's window, Huddle runs as that service, her page restarts it (a setting that needs a
  restart) and comes back on the daemon systemd starts again. She turns the service off from the page: Huddle runs
  on. Then a restart from the page again: the daemon that takes over must not be stopped by systemd with the old
  service (systemd empties a service's control group when its main process exits: the next daemon used to be in it,
  and nothing ran afterwards). The page comes back, and `huddle stop` stops Huddle for good.
- asleep: bob's computer sleeps for minutes (HUDDLE_ASLEEP_SECS, 150: his daemon stopped with SIGSTOP, as a closed lid
  or a suspended workspace leaves it) and wakes. Within a minute alice's computer and her open team screen say he is
  away; what she writes to his session meanwhile is queued; his own open page says Huddle stopped answering. Once he
  wakes both computers connect again within seconds, the queued message reaches his session, both pages come back by
  themselves, and messages go both ways as before.
"""
import json, os, re, shutil, signal, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
from page_story import BIN, Part, Step, until, text_of


def page_call(P, who, js):
    """Calls the page's own API (HUD.api), as its buttons do, and returns the answer."""
    return P.B("eval", who, js=f"(async()=>{{try{{return await HUD.api.{js}}}catch(e){{return {{error:String(e)}}}}}})()").get("value")


def cgroup(pid):
    return next((l.split(":", 2)[2] for l in text_of(f"/proc/{pid}/cgroup").splitlines() if l.startswith(("0::", "1:name=systemd:", "9:name=systemd:"))
                 and l.split(":", 2)[2] not in ("", "/")), "")


def came_back(P, who="alice"):
    """The open page reaches the new daemon by itself (the one-use code it was handed) and shows the team."""
    ok = until(lambda: page_call(P, who, "alive()") is True and "Huddle is starting again" not in P.text(who)
               and "acme" in P.text(who), 30)
    P.check("and the page came back by itself", ok, P.text(who)[:600])


class Systemd:
    """A systemd user manager of alice's own: her HOME, a runtime folder in the part's folder."""

    def __init__(self, P, who):
        self.P, self.run = P, os.path.join(P.D, "xdg-run")
        os.makedirs(self.run, mode=0o700)
        self.script = os.path.join(P.D, "systemd-start")
        with open(self.script, "w") as f:
            # systemd runs as a user manager only where it sees the system was booted with it: a private /run/systemd.
            f.write("#!/bin/sh\nmount -t tmpfs tmpfs /run/systemd && mkdir -p /run/systemd/system || exit 3\n"
                    "exec /lib/systemd/systemd --user\n")
        os.chmod(self.script, 0o755)
        self.env = dict(P.env(who), XDG_RUNTIME_DIR=self.run)
        self.p = subprocess.Popen(["unshare", "-m", "--propagation", "private", self.script], env=self.env,
                                  stdin=subprocess.DEVNULL, stdout=open(os.path.join(P.D, "systemd.log"), "w"),
                                  stderr=subprocess.STDOUT, start_new_session=True)
        self.ok = bool(until(lambda: self.p.poll() is None and self.ctl("show-environment").returncode == 0, 15))

    def ctl(self, *args):
        return subprocess.run(["systemctl", "--user", *args], env=self.env, capture_output=True, text=True, timeout=30)

    def units(self):
        return self.ctl("list-units", "huddle*", "run-*.scope", "--all", "--no-legend", "--plain").stdout

    def stop(self):
        if self.p.poll() is None:
            os.killpg(self.p.pid, signal.SIGTERM)
            try:
                self.p.wait(20)
            except subprocess.TimeoutExpired:
                os.killpg(self.p.pid, signal.SIGKILL)


def part_service():
    P = Part("service", {"alice": "mbp"})
    base_env = P.env
    sd = None

    def env(who):
        e = base_env(who)
        e.pop("HUDDLE_NO_SERVICE", None)
        e["XDG_RUNTIME_DIR"] = os.path.join(P.D, "xdg-run")
        return e
    P.env = env
    try:
        if os.geteuid() != 0 or not shutil.which("unshare") or not os.path.exists("/lib/systemd/systemd"):
            print("SKIP: service: a systemd user manager of its own needs root, unshare and systemd here", flush=True)
            return P
        sd = Systemd(P, "alice")
        if not sd.ok:
            print("SKIP: service: systemd --user did not start here: " + text_of(os.path.join(P.D, "systemd.log"))[-400:],
                  flush=True)
            return P
        # What the service's daemon needs of this test: the window's stand-in and the page's files.
        keep = {k: v for k, v in P.env("alice").items() if k.startswith(("HUDDLE_", "CLAUDE_CONFIG", "CODEX_HOME"))
                and k not in ("HUDDLE_HOME",)}
        sd.ctl("set-environment", *[f"{k}={v}" for k, v in keep.items()])
        P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json")
        P.open_huddle("alice")
        P.see("alice", "acme")
        first = P.pid("alice")
        P.check("Huddle runs, not as a service yet", first and "huddle" not in cgroup(first), cgroup(first))

        # ---- the service on, through Huddle's window ----
        r = page_call(P, "alice", "connectAgents([],true)")
        code = (r or {}).get("confirm", {}).get("code")
        if not code:
            raise Step(f"no window for keeping Huddle running: {r}")
        text = P.answer_window("alice", code)
        P.check("the window says what keeping Huddle running does", "starts when you log in" in text, text)
        unit = until(lambda: re.search(r"(huddle\.daemon[\w.]*\.service)\s+loaded\s+active\s+running", sd.units()), 20)
        P.check("systemd runs Huddle's service", unit, sd.units())
        unit = unit.group(1) if unit else "huddle.daemon.service"
        # The daemon of before carries on; a restart hands over to the service's.
        page_call(P, "alice", "setting('debug_log',true)")
        svc = until(lambda: P.pid("alice") != first and unit in cgroup(P.pid("alice")) and P.pid("alice"), 30)
        P.check("after a restart from the page, the service's daemon runs Huddle", svc,
                (P.pid("alice"), cgroup(P.pid("alice"))))
        came_back(P)

        # ---- the service off, from the page ----
        r = page_call(P, "alice", "serviceOff()")
        P.check("turning the service off from the page is done at once", r and not r.get("error")
                and not r.get("confirm"), r)
        P.check("the service is no longer installed", not os.path.exists(os.path.join(
            P.home("alice"), ".config", "systemd", "user", unit)), sd.units())
        time.sleep(1)
        P.check("and Huddle runs on, the same daemon", P.pid("alice") == svc, (svc, P.pid("alice")))

        # ---- a restart from the page: the next daemon must outlive the old service ----
        page_call(P, "alice", "setting('debug_log',false)")
        nxt = until(lambda: P.pid("alice") not in (0, svc) and P.pid("alice"), 20)
        time.sleep(5)  # longer than systemd's RestartSec: whatever systemd does to the old service is done
        alive = nxt and os.path.exists(f"/proc/{nxt}") and P.pid("alice") == nxt
        P.check("after the next restart Huddle still runs", alive,
                (nxt, P.pid("alice"), sd.units(), text_of(os.path.join(P.hh("alice"), "daemon.log"))[-800:]))
        P.check("in a scope of its own, not in the service that was turned off",
                nxt and unit not in cgroup(nxt) and ".scope" in cgroup(nxt), (cgroup(nxt), sd.units()))
        came_back(P)
        P.shot("alice", "after-service-off")
        P.says_true("alice", "after the service went")

        # ---- stopped for good ----
        P.cli("alice", "stop", timeout=60)
        time.sleep(5)
        P.check("`huddle stop` stops it, and nothing starts it again", not P.pid("alice") or not os.path.exists(
            f"/proc/{P.pid('alice')}"), (P.pid("alice"), sd.units()))
    except Step as e:
        P.check("the part goes on in the page", False, e)
        P.shot("alice", "failed")
    finally:
        try:
            P.finish()
        finally:
            if sd:
                sd.stop()
    return P


def online(P, who, other):
    """Whether `who`'s computer has `other`'s connected, as `huddle team` says."""
    row = next((l for l in P.cli(who, "team").splitlines() if re.match(rf"\s+{other}\s", l)), "")
    return bool(re.search(r"\b(direct|relay)\b", row)), row.strip()


def part_asleep():
    """bob's computer sleeps for minutes (his daemon stopped with SIGSTOP, as a laptop lid or a suspended workspace
    leaves it), then wakes: what alice and bob see meanwhile, and whether everything comes back by itself."""
    P = Part("asleep", {"alice": "mbp", "bob": "xps"})
    secs = int(os.environ.get("HUDDLE_ASLEEP_SECS", "150"))
    try:
        S.team_cli(P)
        code = {w: S.checkout(P, w) for w in ("alice", "bob")}
        subprocess.run([BIN, "project", "create", "api"], env=P.env("alice"), cwd=code["alice"], capture_output=True)
        P.in_terminal("alice", "project", "add", "api", "bob")
        until(lambda: "api" in P.cli("bob", "project"), 20)
        # Each has a session `t` listening the whole time, as an agent's session would be.
        listen = {w: subprocess.Popen([BIN, "listen", "--as", "t", "--wait", str(secs + 120)], env=P.env(w),
                                      stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                      cwd=code[w])
                  for w in ("alice", "bob")}
        for w in ("alice", "bob"):
            P.open_huddle(w)
        P.click("alice", "Team")
        P.see("alice", "bob")
        bob = P.pid("bob")
        os.kill(bob, signal.SIGSTOP)
        t0 = time.time()
        gone = until(lambda: not online(P, "alice", "bob")[0], secs - 30, 1)
        t_off = time.time() - t0
        print(f"      alice's computer took {t_off:.0f} s to see bob gone: {online(P, 'alice', 'bob')[1]}", flush=True)
        P.check("while bob's computer sleeps, alice's sees him gone within a minute", gone and t_off < 60,
                (t_off, online(P, "alice", "bob")))
        out = P.cli("alice", "send", "bob/t", "--from", "alice/t", "written while bob slept")
        print(f"      alice writes to bob's session: {out}", flush=True)
        until(lambda: "bob" in P.text("alice") and not re.search(r"bob\s+here", P.text("alice")), 20)
        P.shot("alice", "bob-asleep")
        ta = P.text("alice")
        P.check("alice's page no longer says bob is here", not re.search(r"bob\s+here", ta), ta[:800])
        said = until(lambda: "stopped answering" in P.text("bob"), 20)
        P.check("bob's own page says Huddle does not answer", said, P.text("bob")[:600])
        P.shot("bob", "own-page-asleep")
        print("      bob's page while his Huddle sleeps:\n        " + P.text("bob")[:400].replace("\n", " | "),
              flush=True)
        time.sleep(max(0, secs - (time.time() - t0)))
        os.kill(bob, signal.SIGCONT)
        t1 = time.time()
        back = until(lambda: online(P, "alice", "bob")[0] and online(P, "bob", "alice")[0], 60, 1)
        print(f"      awake: both computers connected again after {time.time() - t1:.0f} s", flush=True)
        P.check("once bob's computer wakes, both are connected again within half a minute", back
                and time.time() - t1 < 30, (online(P, "alice", "bob"), online(P, "bob", "alice")))
        try:
            got = listen["bob"].communicate(timeout=20)[0]
        except subprocess.TimeoutExpired:
            listen["bob"].kill()
            got = listen["bob"].communicate()[0]
        P.check("what alice wrote while he slept reaches bob's session", "written while bob slept" in got, (out, got))
        P.check("bob's page comes back by itself", until(lambda: page_call(P, "bob", "alive()") is True
                and "stopped answering" not in P.text("bob") and "Huddle is back" not in P.text("bob"), 20),
                P.text("bob")[:600])
        until(lambda: re.search(r"bob\s+here", P.text("alice")), 30)
        P.check("alice's page says bob is here again", re.search(r"bob\s+here", P.text("alice")), P.text("alice")[:800])
        P.shot("alice", "bob-awake")
        P.shot("bob", "own-page-awake")
        for w in ("alice", "bob"):
            P.says_true(w, "after the sleep")
        out = P.cli("bob", "send", "alice/t", "--from", "bob/t", "good morning")
        try:
            got = listen["alice"].communicate(timeout=20)[0]
        except subprocess.TimeoutExpired:
            listen["alice"].kill()
            got = listen["alice"].communicate()[0]
        P.check("and bob writes to alice as before", "good morning" in got, (out, got))
    except Step as e:
        P.check("the part goes on in the page", False, e)
    finally:
        try:
            os.kill(P.pid("bob"), signal.SIGCONT)
        except Exception:
            pass
        P.finish()
    return P


PARTS = {"service": part_service, "asleep": part_asleep}

if __name__ == "__main__":
    S.PARTS.clear()
    S.PARTS.update(PARTS)
    want = sys.argv[1:] or list(PARTS)
    import threading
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
