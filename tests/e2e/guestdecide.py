#!/usr/bin/env python3
"""A guest writes down a decision (src/daemon/guestdecide.rs), with the real Claude Code: bob hosts a live session and
alice joins it; alice writes a decision down on her page; bob's page shows it as alice's, and bob's record says whose
it is once the session ends. carol's Huddle stands in for one too old to take a guest's decision: alice reads that,
and nothing is written.
    build first; run with bin/clean (no tie to an agent session; AI_AGENT unset too)."""
import json, os, re, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as ps  # noqa: E402
import fine as fp  # noqa: E402


class Part(fp.Part):
    def env(self, who):
        e = ps.Part.env(self, who)
        if who == "carol":
            e["HUDDLE_TEST_NO_FEATURE"] = "decide-v1"  # an older Huddle, as far as this goes
        return e


def write_down(P, who, words):
    P.click(who, "Record a decision", ms=20000)
    P.fill(who, "What did you decide?", words)
    P.click(who, "Record decision")


def main():
    P = Part("guestdecide", {"alice": "mbp", "bob": "xps", "carol": "fw"})
    try:
        link = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json"))["link"]
        for b in ("bob", "carol"):
            P.cli(b, "join", link, "--as", b, "--no-setup")
        for x in ("alice", "bob", "carol"):
            for y in ("alice", "bob", "carol"):
                if x != y:
                    ps.until(lambda: y in P.cli(x, "team"), 30)
                    P.in_terminal(x, "verify", y)
        for w in ("alice", "bob", "carol"):
            path = os.path.join(P.home(w), "code", "web")
            os.makedirs(path, exist_ok=True)
            open(os.path.join(path, "retry.py"), "w").write("def retry(call, tries=5):\n    return call()\n")
            for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/web.git"], ["add", "-A"],
                         ["-c", "user.email=x@example.invalid", "-c", f"user.name={w}", "commit", "-qm", "start"]):
                subprocess.run(["git", "-C", path, *args], check=True, capture_output=True)
            P.cli(w, "setup", "--no-service")
        here = os.getcwd()
        os.chdir(os.path.join(P.home("alice"), "code", "web"))
        P.in_terminal("alice", "project", "create", "web", "--repo", "acme/web")
        P.in_terminal("alice", "project", "add", "web", "bob", "carol")
        os.chdir(here)

        # 1. bob hosts; alice joins and writes a decision down.
        fp.live(P, "bob")
        P.in_terminal("bob", "grant", "--project", "web", "alice", "watch-full", "--for", "1h")
        time.sleep(3)
        fp.join(P, "alice", "bob")
        P.fill("bob", "What should Claude do?", "Reply with the one word ok, and do nothing else.")
        P.click("bob", "Send to Claude")
        P.see("bob", "Claude finished", ms=90000)
        P.see("alice", "Record a decision", ms=30000)
        write_down(P, "alice", "Keep five tries; raise the last error")
        # (the time stands inside the sentence: "alice decided at 19:30: ...")
        P.see("bob", "Keep five tries; raise the last error", ms=15000)
        said = r"alice decided at \d\d?:\d\d: Keep five tries; raise the last error"
        P.check("bob's page says it is alice's, and when", re.search(said, P.text("bob")), P.text("bob"))
        P.see("alice", "Keep five tries; raise the last error", ms=10000)
        mine = r"You decided at \d\d?:\d\d: Keep five tries; raise the last error"
        P.check("alice's page says it is hers, and when", re.search(mine, P.text("alice")), P.text("alice"))
        P.shot("alice", "guestdecide-guest")
        P.shot("bob", "guestdecide-host")
        # 2. bob's record, once it ends: whose decision it is.
        P.click("bob", "End session")
        P.click("bob", "End session", within="End this live session?")
        try:
            P.click("bob", "View summary", ms=30000)
        except Exception:
            P.shot("bob", "guestdecide-ended-failed")
            print("bob:", fp.buttons(P, "bob"), P.text("bob")[-700:])
            raise
        P.see("bob", "Keep five tries; raise the last error (alice,", ms=15000)
        P.check("bob's record says alice decided it", "(alice," in P.text("bob"), P.text("bob"))
        P.shot("bob", "guestdecide-record")

        # 3. carol's Huddle is too old: alice reads it, nothing is written.
        fp.live(P, "carol")
        P.in_terminal("carol", "grant", "--project", "web", "alice", "watch-full", "--for", "1h")
        time.sleep(3)
        fp.join(P, "alice", "carol")
        write_down(P, "alice", "Ship it on Friday")
        P.see("alice", "too old to take a decision from you", ms=15000)
        time.sleep(2)
        P.check("carol's page shows no decision", "Ship it on Friday" not in P.text("carol"), P.text("carol"))
        logs = "".join(open(os.path.join(P.hh(w), f)).read() for w in ("alice", "bob", "carol") for f in os.listdir(P.hh(w))
                       if f.endswith(".log"))
        P.check("no panic in the logs", "panicked" not in logs)
        P.check("no decision's words in the logs", "five tries" not in logs)
    finally:
        P.finish()
    sys.exit(0 if all(ok for _, ok in P.results) else 1)


if __name__ == "__main__":
    main()
