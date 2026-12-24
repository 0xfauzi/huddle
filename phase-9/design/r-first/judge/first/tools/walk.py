"""Ten minutes as the user of the present page: alice starts, bob joins, words, a project, a session. Shots only.
Run from /home/user/huddle-p9-page with the `clean` wrapper. Uses page_story's Part (real daemons, real page)."""
import os, sys, json, re, time
sys.path.insert(0, "/home/user/huddle-p9-page/tests/e2e")
import page_story as S
from page_story import Part, Step, until

OUT = sys.argv[1]
S.SHOTS = OUT
os.makedirs(OUT, exist_ok=True)
P = Part("walk", {"alice": "alice-laptop", "bob": "bob-desktop"})
n = [0]


def shot(who, what):
    n[0] += 1
    P.B("shot", who, path=os.path.join(OUT, f"{n[0]:02d}-{who}-{what}.png"))


def tryit(label, f):
    try:
        f()
        return True
    except Exception as e:
        print("STEP FAILED:", label, e, flush=True)
        for w in P.opened:
            try:
                shot(w, "fail-" + label)
                print(P.text(w)[:600])
            except Exception:
                pass
        return False


f = os.path.join(P.fake, "codex")
open(f, "w").write("#!/bin/sh\necho 0.50.0\n")
os.chmod(f, 0o755)
try:
    P.open_huddle("alice")
    P.see("alice", "Nobody else is here yet.")
    shot("alice", "first")
    P.fill("alice", "Your name", "alice")
    P.click("alice", "Start a team", loose=True)
    shot("alice", "name-empty")
    P.fill("alice", "Team name", "acme")
    shot("alice", "name")
    P.click("alice", "Next")
    P.see("alice", "How acme connects.")
    shot("alice", "relay")
    P.click("alice", "One of our computers", loose=True)
    P.fill("alice", "The address teammates reach it at", f"127.0.0.1:{3400 + os.getpid() % 400}")
    shot("alice", "relay-pc")
    P.click("alice", "Start acme")
    time.sleep(0.3)
    shot("alice", "working")
    P.see("alice", "acme has started.", ms=60000)
    time.sleep(1.5)
    shot("alice", "done")
    P.do("alice", "size", width=400, height=860)
    time.sleep(0.6)
    shot("alice", "done-400")
    P.do("alice", "size", width=1440, height=900)
    P.click("alice", "Connect Claude Code and Codex")
    time.sleep(1)
    shot("alice", "agents-code")
    P.confirm("alice")
    P.see("alice", "connected.", ms=30000)
    time.sleep(1)
    shot("alice", "agents-done")
    P.click("alice", "Copy the link")
    link = P.do("alice", "clipboard")

    P.open_huddle("bob")
    P.see("bob", "Nobody else is here yet.")
    P.fill("bob", "Your name", "bob")
    P.click("bob", "Join a team", loose=True)
    shot("bob", "paste")
    P.fill("bob", "Team link or four words", "https://chat.example/msg/1234")
    P.click("bob", "Read it")
    time.sleep(1)
    shot("bob", "not-link")
    P.fill("bob", "Team link or four words", link)
    P.see("bob", "The link is for acme.")
    shot("bob", "read")
    P.click("bob", "Join acme as bob")
    time.sleep(0.4)
    shot("bob", "joining")
    P.see("bob", "You are in acme.", ms=60000)
    time.sleep(2)
    shot("bob", "joined")
    P.see("alice", "joined at", ms=30000)
    time.sleep(2)
    shot("alice", "bob-came")
    P.do("alice", "dark", dark=True)
    time.sleep(0.5)
    shot("alice", "bob-came-dark")
    P.do("alice", "dark", dark=False)
    P.do("bob", "size", width=400, height=860)
    time.sleep(0.6)
    shot("bob", "joined-400")
    P.do("bob", "size", width=1440, height=900)

    def cmp():
        P.click("bob", "Compare words with alice")
        time.sleep(1)
        shot("bob", "compare")
        P.click("bob", "They all match")
        time.sleep(1)
        shot("bob", "compare-code")
        P.confirm("bob")
        time.sleep(2)
        shot("bob", "compared")
    tryit("compare", cmp)

    def team():
        P.click("alice", "Open the team")
        time.sleep(2)
        shot("alice", "team")
    tryit("team", team)

    def proj():
        P.click("alice", "Project")
        time.sleep(2)
        shot("alice", "project-none")
        P.click("alice", "Make a project", loose=True)
        time.sleep(1.5)
        shot("alice", "project-new")
    tryit("project", proj)
    print(P.text("alice")[:1500])
except Exception as e:
    print("STOPPED:", e)
    for w in P.opened:
        try:
            shot(w, "stopped")
            print(w, P.text(w)[:1200])
        except Exception:
            pass
finally:
    P.finish()
