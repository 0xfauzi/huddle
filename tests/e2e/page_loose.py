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


PARTS = {"service": part_service}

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
