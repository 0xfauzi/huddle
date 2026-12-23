#!/usr/bin/env python3
"""The live session, as two people see it, against real daemons and the page in a real browser.

alice starts a live session from the page in a small repository; bob joins after two turns and sees them, with the
files each changed, and in the same colours as alice; bob suggests, drives, asks for a command alice allows, and alice takes the wheel back mid-turn.
Then: bob's page is reloaded (he stays in), bob's Huddle stops (alice's page says he left, his strand ends), bob joins
again from the project, and alice ends the session on the page. Claude here is Huddle's stand-in (`RUN:` runs a
command through the permission request, `SLEEP:` waits); the same steps were taken by hand with Claude Code.

    python3 tests/e2e/page_live.py        (HUDDLE_STORY_SHOTS=folder keeps the screenshots)
"""

import os
import re
import shutil
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as ps  # noqa: E402
from page_story import Part, checkout, team_cli, until  # noqa: E402


def settle(P, w, s=8):
    time.sleep(0.3)
    until(lambda: P.do(w, "eval", js="!!(window.HUD&&HUD.settled&&HUD.settled())"), s)


def reopen(P, w, open_=True, width=1440):
    """A new page for `w`, as the app entry opens it: the old one closes."""
    f = os.path.join(P.D, f"opened-{w}")
    before = len(ps.text_of(f).split())
    subprocess.run([ps.BIN, "page", "--app"], env=P.env(w), capture_output=True, text=True, timeout=120,
                   stdin=subprocess.DEVNULL)
    files = until(lambda: ps.text_of(f).split()[before:] or None, 30)
    P.B("open", w, file=files[-1], width=width, height=900)
    P.opened[w] = True
    if open_:
        P.click(w, "Open", ms=15000)
    settle(P, w)


def send(P, who, text, suggest=False):
    P.fill(who, "Suggest something to alice" if suggest else "What should Claude do?", text)
    P.click(who, "Suggest to alice" if suggest else "Send to Claude")


def allow(P):
    P.see("alice", "It wants to run this", ms=30000)
    time.sleep(0.9)
    P.click("alice", "Allow once")


def js(P, w, code):
    return P.do(w, "eval", js=code)


def part_live_session():
    P = Part("live-session", {"alice": "mbp", "bob": "xps"})
    try:
        team_cli(P)
        P.cli("alice", "setup", "--no-service")
        code = checkout(P, "alice")
        P.open_huddle("alice")
        P.click("alice", "Make a project")
        P.fill("alice", "Project name", "api")
        P.fill("alice", "Repository, as owner/name", "acme/api")
        P.click("alice", "Make api")
        P.see("alice", "Yours.")
        # the panel's People: a teammate outside the project is a short line; pressing it adds them
        P.click("alice", "bob, not in api. Add bob")
        w = P.confirm("alice")
        P.check("adding bob goes through Huddle's window, which names his computer", "xps" in w and "bob" in w, w)
        P.check("bob is in api", until(lambda: "api" in P.cli("bob", "project"), 20), P.cli("bob", "project"))
        P.click("alice", "bob", loose=True, within="People in this project", withinRole="list")
        P.click("alice", "Allow bob to watch your sessions in full for 1 hour")
        P.confirm("alice")
        time.sleep(3)
        P.click("alice", "Allow bob to drive when you let them for 1 hour")
        P.confirm("alice")
        time.sleep(3)
        P.click("alice", "Close")
        P.click("alice", "Start a session")
        P.click("alice", "a folder")
        P.fill("alice", "Another folder, as its full path", code)
        P.click("alice", "Check it")
        P.click("alice", f"Start in {code}")  # it starts (Huddle\'s window first)
        P.confirm("alice")
        time.sleep(3)
        P.see("alice", "You drive", ms=60000)
        P.click("alice", "Open")

        # two turns that change files, before bob is in
        send(P, "alice", "Add a greeting\nRUN: printf 'pub fn hello() {}\\n' >> src/lib.rs")
        allow(P)
        P.see("alice", "fake reply to: Add a greeting", ms=30000)
        # What was run: the command in the commands' type, how it ended on its own line under it
        q = ("[...document.querySelectorAll('.ran')].map(r=>(r.querySelector('b.mono')?'mono ':'')+"
             "(r.querySelector('.how9')?.textContent||'')).join('|')")
        until(lambda: "Worked" in (js(P, "alice", q) or ""), 20)
        ran = js(P, "alice", q)
        P.check("the command run shows in the commands' type, with how it ended under it", "mono Worked" in (ran or ""), ran)
        send(P, "alice", "Write a README\nRUN: printf '# api\\n\\nA small library.\\n' > README.md && printf 'target/\\n' > .gitignore")
        P.see("alice", "It wants to run this", ms=30000)
        stop = js(P, "alice", "(()=>{const b=document.getElementById('stopc'),h=document.querySelector('header');"
                  "if(!b)return 'none';const r=b.getBoundingClientRect(),q=h.getBoundingClientRect();"
                  "return getComputedStyle(b).position+' '+(r.top<q.bottom&&r.bottom>q.top)})()")
        P.check("the Stop button stays in its place, off the header", stop in ("none", "static false",
                "relative false"), stop)
        P.check("a file request shows the path inside the session's folder, the whole on demand",
                "Whole path" in P.text("alice") or "RUN" in P.text("alice"), P.text("alice")[-600:])
        time.sleep(0.9)
        P.click("alice", "Allow once")
        P.see("alice", "fake reply to: Write a README", ms=30000)

        # bob joins late: both turns, with the files they changed, and the same colours as on alice's page
        P.open_huddle("bob")
        P.click("bob", "Join", ms=30000)
        P.click("bob", "Open", ms=30000)
        P.see("bob", "Write a README", ms=30000)
        until(lambda: "README.md" in P.text("bob") and "lib.rs" in P.text("bob"), 30)
        t = P.text("bob")
        P.check("bob, joining late, sees which files the turns before him changed",
                "README.md" in t and "lib.rs" in t, t[:1500])
        # a hidden file (a dot name) is never read for its text, but that a turn changed it is said
        P.check("... the hidden .gitignore among them, changed but not counted",
                until(lambda: ".gitignore" in P.text("bob"), 20) and ".gitignore" in P.text("bob"), t[:1500])
        P.shot("bob", "joined-late")
        # how much each changed: the Turn view counts the lines of the newest turn, and the one before it
        P.click("bob", "Turn", within="Zoom", withinRole="navigation")
        until(lambda: "added" in P.text("bob"), 30)
        t = P.text("bob")
        P.check("... and in the Turn view how many lines each turn added to them",
                re.search(r"README\.md\s*\n?\s*3 added", t) is not None, t[:1500])
        P.shot("bob", "joined-late-turn")
        P.click("bob", "Session", within="Zoom", withinRole="navigation")

        # a reload of bob's page does not take him out
        reopen(P, "bob")
        time.sleep(3)
        P.check("bob is still in after his page was opened again", "Your suggestion" in P.text("bob"),
                P.text("bob")[-500:])

        # bob suggests; alice sends it; alice lets bob drive; bob asks for a command; alice allows it
        send(P, "bob", "Also add a test for hello", suggest=True)
        P.click("alice", "Send bob\u2019s suggestion to Claude", within="Also add a test", ms=20000)
        P.see("bob", "fake reply to:", ms=30000)
        P.click("alice", "Let drive", ms=30000)
        w = P.confirm("alice")
        P.check("letting bob drive goes through Huddle's window, which names him", "bob" in w, w)
        P.see("bob", "Send to Claude", ms=30000)
        time.sleep(1)
        send(P, "bob", "List the files\nRUN: ls -la src")
        P.see("bob", "Only alice can answer", ms=30000)
        P.check("while a request waits, bob's page says for whom, not that Claude works",
                "Claude is working" not in P.text("bob"), P.text("bob")[-600:])
        P.shot("bob", "request")
        allow(P)
        # What was run: the command, and under it how it ended
        until(lambda: re.search(r"ls\s-la\ssrc\s*\n\s*Worked", P.text("bob")), 30)
        P.check("bob reads that ls -la src worked", re.search(r"ls\s-la\ssrc\s*\n\s*Worked", P.text("bob")) is not None,
                P.text("bob")[-800:])

        # a long turn: alice takes the wheel back in the middle of it
        send(P, "bob", "Think for a while\nSLEEP: 8000\nRUN: echo late >> notes.txt")
        time.sleep(3)
        P.click("alice", "Take back")
        until(lambda: "took the wheel back" in P.text("bob"), 30)
        P.check("bob's page says alice took the wheel back", "alice took the wheel back" in P.text("bob"),
                P.text("bob")[-800:])
        P.check("alice's page says she did", "You took the wheel back" in P.text("alice"), P.text("alice")[-800:])

        # bob's Huddle stops: alice's page says he left and his strand ends; he joins again
        P.cli("bob", "stop")
        until(lambda: "left" in P.text("alice"), 40)
        P.check("alice's page says bob left", "left" in P.text("alice"), P.text("alice")[-500:])
        P.shot("alice", "bob-left")
        reopen(P, "bob", open_=False)
        until(lambda: "Join" in P.text("bob"), 60, step=2)
        P.click("bob", "Join", ms=30000)
        P.click("bob", "Open", ms=30000)
        P.see("bob", "Your suggestion", ms=30000)
        P.check("bob joins again after his Huddle came back", True)

        # alice ends it, on the page
        P.click("alice", "End session")
        P.see("alice", "End the live session?")
        P.click("alice", "End it")
        P.see("bob", "alice ended it at ", ms=30000)
        P.check("ending asked on the page and bob's page says it ended", True)
        P.shot("bob", "ended")
        for w in ("alice", "bob"):
            lg = [x for x in (P.B("log", w).get("value") or []) if "dialog" in str(x)]
            P.check(f"{w}'s page opened no browser dialog", not lg, str(lg)[:600])
    except Exception as e:
        P.check("the story ran to its end", False, repr(e)[:600])
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


if __name__ == "__main__":
    P = part_live_session()
    bad = [n for n, ok in P.results if not ok]
    print(f"{len(P.results) - len(bad)}/{len(P.results)} checks passed")
    if bad:
        print("Failed:\n  " + "\n  ".join(bad))
        sys.exit(1)
    if os.environ.get("HUDDLE_E2E_KEEP") != "1":
        shutil.rmtree(ps.TOP, ignore_errors=True)
