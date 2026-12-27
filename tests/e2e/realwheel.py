#!/usr/bin/env python3
"""With the real Claude Code in a terminal (tmux, 80 columns), alice hosts her session and bob joins it from his page.
(a) alice's turn runs a 25 s command; while it runs she passes the wheel to bob (Huddle's window): bob must not drive
    before her turn ends, and must drive once it ends.
(b) alice takes back bob's watch-full grant: bob is told so and sees nothing of alice's next turn.
    build first; run with bin/clean (no tie to an agent session; AI_AGENT unset too)."""
import json, os, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as ps  # noqa: E402
import askperson as ap  # noqa: E402
import fine as fp  # noqa: E402

SHOTS = os.environ.get("HUDDLE_SHOTS") or ps.SHOTS
T0 = time.time()


def note(s):
    print(f"[{time.time() - T0:6.1f}s] {s}", flush=True)


def keep(name, text):
    os.makedirs(SHOTS, exist_ok=True)
    open(os.path.join(SHOTS, name + ".txt"), "w").write(text)


def main():
    P = ap.Part("realwheel", {"alice": "mbp", "bob": "xps"})
    ap.TM[:] = ["tmux", "-L", f"realwheel{os.getpid()}"]
    try:
        link = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json"))["link"]
        P.cli("bob", "join", link, "--as", "bob", "--no-setup")
        for x, y in (("alice", "bob"), ("bob", "alice")):
            ps.until(lambda: y in P.cli(x, "team"), 30)
            P.in_terminal(x, "verify", y)
        for w in ("alice", "bob"):
            path = os.path.join(P.home(w), "code", "web")
            os.makedirs(os.path.join(path, ".claude"), exist_ok=True)
            open(os.path.join(path, "retry.py"), "w").write("def retry(call, tries=5):\n    return call()\n")
            json.dump({"permissions": {"allow": ["Bash"]}}, open(os.path.join(path, ".claude", "settings.json"), "w"))
            for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/web.git"], ["add", "-A"],
                         ["-c", "user.email=x@example.invalid", "-c", f"user.name={w}", "commit", "-qm", "start"]):
                subprocess.run(["git", "-C", path, *args], check=True, capture_output=True)
            P.cli(w, "setup", "--no-service")
        here = os.getcwd()
        os.chdir(os.path.join(P.home("alice"), "code", "web"))
        P.in_terminal("alice", "project", "create", "web", "--repo", "acme/web")
        P.in_terminal("alice", "project", "add", "web", "bob")
        os.chdir(here)
        ap.cc(P, "alice", cols=80)
        P.check("alice's band is up", ap.wait_cap("alice", "online", 60), ap.cap("alice")[-800:])
        ap.prompt("alice", "Say only the word ready.")
        ap.wait_cap("alice", "ready", 60)
        time.sleep(3)
        # The session's id, from the Claude Code transcript's file name.
        pdir = os.path.join(P.home("alice"), ".claude", "projects")
        sid = None
        for root, _, files in os.walk(pdir):
            for f in files:
                if f.endswith(".jsonl"):
                    sid = f[:-6]
        note(f"alice's session {sid}")
        P.in_terminal("alice", "grant", "--project", "web", "bob", "watch-full", "--for", "1h")
        P.in_terminal("alice", "grant", "--project", "web", "bob", "drive", "--for", "1h")
        fp.join(P, "bob", "alice")
        P.shot("bob", "realwheel-joined")
        note("bob's page: " + P.text("bob")[:500].replace("\n", " | "))

        # (a) A turn runs; alice passes the wheel; bob drives only when it ends. Seen every half second.
        ap.prompt("alice", "Run exactly this one Bash command and nothing else: sleep 25 && echo DONE$((6*7))")
        P.check("alice's turn runs the command", ap.wait_cap("alice", "sleep 25", 40), ap.cap("alice")[-800:])
        time.sleep(2)
        t_pass = time.time()
        said = P.in_terminal("alice", "pass", "bob", "--direct", "--for", "30m")
        note("pass said: " + said.strip()[-300:])
        P.check("(a) pass says bob drives when this turn ends", "when this turn ends" in said, said)
        t_end = t_drive = None
        seen = []
        while time.time() - t_pass < 90 and not (t_end and t_drive):
            c = ap.cap("alice")
            drives = "You drive" in P.text("bob") or "Send to Claude" in fp.buttons(P, "bob")
            if t_end is None and "DONE42" in c:
                t_end = time.time()
            if t_drive is None and drives:
                t_drive = time.time()
            status = [l for l in c.splitlines() if "huddle" in l or "drive" in l]
            seen.append(f"{time.time() - t_pass:5.1f}s end={t_end is not None} bobdrives={drives} {status}")
            if len(seen) in (3, 6):
                P.shot("bob", f"realwheel-a-during{len(seen)}")
                keep(f"realwheel-a-during{len(seen)}-80", c)
            time.sleep(0.5)
        keep("realwheel-a-timeline", "\n".join(seen))
        print("\n".join(seen[::4] + seen[-3:]))
        P.shot("bob", "realwheel-a-after")
        keep("realwheel-a-after-80", ap.cap("alice"))
        P.check("(a) the turn ended and bob drives", t_end and t_drive, seen[-1])
        if t_end and t_drive:
            note(f"turn ended {t_end - t_pass:.1f}s after the pass; bob drives {t_drive - t_end:+.1f}s from its end")
            P.check("(a) bob does not drive before the turn ends", t_drive >= t_end - 0.6)
        time.sleep(4)
        keep("realwheel-a-later-80", ap.cap("alice"))
        note("alice's band 4 s later: " + ap.cap("alice")[-500:])
        # alice takes the wheel back for part (b)
        P.cli("alice", "take")
        time.sleep(2)

        # (b) bob's watch-full right ends: he is told so and sees no more.
        P.in_terminal("alice", "revoke", "--to", "bob", "--right", "watch-full")
        told = ps.until(lambda: ("ended" in P.text("bob") or "taken back" in P.text("bob")) or None, 30)
        P.shot("bob", "realwheel-b-told")
        note("bob's page after revoke: " + P.text("bob")[:800].replace("\n", " | "))
        P.check("(b) bob is told his right ended", told, P.text("bob")[:800])
        ap.prompt("alice", "Say only the word PELICAN, in capitals.")
        ap.wait_cap("alice", "PELICAN", 60)
        time.sleep(6)
        P.shot("bob", "realwheel-b-after")
        P.check("(b) bob sees nothing of alice's next turn", "PELICAN" not in P.text("bob"), P.text("bob")[:800])
        P.open_huddle("bob")
        time.sleep(3)
        P.shot("bob", "realwheel-b-reload")
        P.check("(b) not after a reload either", "PELICAN" not in P.text("bob"), P.text("bob")[:800])
        logs = "".join(open(os.path.join(P.hh(w_), f)).read() for w_ in ("alice", "bob") for f in os.listdir(P.hh(w_))
                       if f.endswith(".log"))
        P.check("no panic in the logs", "panicked" not in logs)
        P.check("no PELICAN in bob's daemon logs", "PELICAN" not in "".join(
            open(os.path.join(P.hh("bob"), f)).read() for f in os.listdir(P.hh("bob")) if f.endswith(".log")))
    finally:
        subprocess.run(ap.TM + ["kill-server"], capture_output=True)
        P.finish()
    sys.exit(0 if all(ok for _, ok in P.results) else 1)


if __name__ == "__main__":
    main()
