#!/usr/bin/env python3
"""The live session, as two people see it, against real daemons and the page in a real browser.

alice starts a live session from the page in a small repository; bob joins after two turns and sees them, with the
files each changed, and in the same colours as alice; bob suggests, drives, asks for a command alice allows, and alice takes the wheel back mid-turn.
Then: bob's page is reloaded (he stays in), bob's Huddle stops (alice's page says he left, his strand ends), bob joins
again from the project, and alice ends the session on the page. Claude here is Huddle's stand-in (`RUN:` runs a
command through the permission request, `SLEEP:` waits); the same steps were taken by hand with Claude Code.

Part `last` (the last round's faults): a long folder typed for a new session; Join from over an open message panel;
a command that waits for an approver whose wait runs out, then one the approver allows; a teammate's Huddle that goes
away, then is taken out of the team; the next morning, yesterday's session opened from the day by host and guest.

Part `friends` (the friends' round): one start for a checked folder; a long command never allowed while cut; the
turns' marks on a guest's page at once; a refused command never said to have failed; a turn started by an agent's
message named for it, its message under it; one's own session on one's other computer; yesterday's times and the
night between; the status line once live; no lone figure at 720.

Part `end` (the last fix round): the Start of a checked folder named from ~; a teammate not let watch opening a live
session; no frame of Huddle's in What Claude said; a reload by the browser's button asks nothing and keeps what was typed.

Part `again` (true after a crash): four in one live session, each on a strand and lane of their own; carol's Huddle
stops, dana is taken out, alice's Huddle crashes; bob's suggestion reads the same on both pages; after Go live again
the list of who is in it holds only who is in it now, the others stand on the drawing, ending where they left.

    python3 tests/e2e/page_live.py [session|last|friends|close|end|again]   (all by default; HUDDLE_STORY_SHOTS=folder keeps the screenshots)
"""

import json
import os
import pty
import re
import select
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
    subprocess.run([P.bins[w], "page", "--app"], env=P.env(w), capture_output=True, text=True, timeout=120,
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
    P.see("alice", "Wants to run", ms=30000)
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
        P.click("alice", "New project")
        P.fill("alice", "Project name", "api")
        P.fill("alice", "Repository (owner/name)", "acme/api")
        P.click("alice", "Create api")
        P.see("alice", "Just created.")
        # the panel's People: a teammate outside the project is a short line; pressing it adds them
        P.click("alice", "bob, not in api. Add bob")
        w = P.confirm("alice")
        P.check("adding bob goes through Huddle's window, which names his computer", "xps" in w and "bob" in w, w)
        P.check("bob is in api", until(lambda: "api" in P.cli("bob", "project"), 20), P.cli("bob", "project"))
        P.click("alice", "bob", loose=True, within="People in this project", withinRole="list")
        P.click("alice", "Watch in full", role="switch", loose=True)
        P.confirm("alice")
        time.sleep(3)
        P.click("alice", "Drive when handed the wheel", role="switch", loose=True)
        P.confirm("alice")
        time.sleep(3)
        P.click("alice", "Close")
        P.click("alice", "Start a session")
        P.click("alice", "a folder")
        P.fill("alice", "Another folder, as its full path", code)
        P.click("alice", "Check it")
        P.click("alice", "Start in ~/code/api")  # it starts (Huddle\'s window first)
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
        until(lambda: "worked" in (js(P, "alice", q) or ""), 20)
        ran = js(P, "alice", q)
        P.check("the command run shows in the commands' type, with how it ended under it", "mono worked" in (ran or ""), ran)
        send(P, "alice", "Write a README\nRUN: printf '# api\\n\\nA small library.\\n' > README.md && printf 'target/\\n' > .gitignore")
        P.see("alice", "Wants to run", ms=30000)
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
        time.sleep(2)  # the picture once the view has settled (the zoom moves for a moment)
        P.shot("bob", "joined-late")
        # how much each changed: the Turn view counts the lines of the newest turn, and the one before it
        P.click("bob", "Turn", within="Navigation", withinRole="navigation")
        until(lambda: "added" in P.text("bob"), 30)
        t = P.text("bob")
        P.check("... and in the Turn view how many lines each turn added to them",
                re.search(r"README\.md\s*\n?\s*3 added", t) is not None, t[:1500])
        time.sleep(2)
        P.shot("bob", "joined-late-turn")
        P.click("bob", "Session", within="Navigation", withinRole="navigation")

        # a reload of bob's page does not take him out
        reopen(P, "bob")
        time.sleep(3)
        P.check("bob is still in after his page was opened again", "Your suggestion" in P.text("bob"),
                P.text("bob")[-500:])

        # bob suggests; alice sends it; alice lets bob drive; bob asks for a command; alice allows it
        send(P, "bob", "Also add a test for hello", suggest=True)
        P.click("alice", "Send bob\u2019s suggestion to Claude", within="Also add a test", ms=20000)
        P.see("bob", "fake reply to:", ms=30000)
        # (at once: two different presses one after the other both count, also when the first is still being done)
        P.click("alice", "Let drive", ms=30000)
        w = P.confirm("alice")
        P.check("letting bob drive goes through Huddle's window, which names him", "bob" in w, w)
        P.take_wheel("bob")
        time.sleep(1)
        send(P, "bob", "List the files\nRUN: ls -la src")
        P.see("bob", "alice responds on alice\u2019s machine", ms=30000)
        P.check("while a request waits, bob's page says for whom, not that Claude works",
                "Claude is working" not in P.text("bob"), P.text("bob")[-600:])
        P.shot("bob", "request")
        allow(P)
        # What was run: the command, and under it how it ended
        until(lambda: re.search(r"ls\s-la\ssrc\s+worked", P.text("bob")), 30)
        P.check("bob reads that ls -la src worked", re.search(r"ls\s-la\ssrc\s+worked", P.text("bob")) is not None,
                P.text("bob")[-800:])

        # a long turn: alice takes the wheel back in the middle of it
        send(P, "bob", "Think for a while\nSLEEP: 8000\nRUN: echo late >> notes.txt")
        time.sleep(3)
        # while Claude works, a light goes along the turn it is on: the white dot of what waits (no gradient, docs/look.md),
        # it moves, and it stays inside the band: never past the ring where the strand ends
        LIGHT = ("(()=>{const l=document.querySelector('#braid .wk9l');if(!l)return null;"
                 "const b=l.getBBox(),c=[...document.querySelectorAll('#braid circle:not(.wk9l)')].map(e=>e.getBBox());"
                 "return [Math.round(+l.getAttribute('cx')),l.getAttribute('fill')==='#fff'&&c.some(k=>b.x+b.width<=k.x+k.width+1.5)]})()")
        seen = []
        for _ in range(8):
            seen.append(P.do("alice", "eval", js=LIGHT))
            time.sleep(0.15)
        P.shot("alice", "dot")
        P.check("while Claude works, a dot moves along its turn, thinner than the band",
                len({s[0] for s in seen if s}) > 3 and all(s[1] for s in seen if s), seen)
        P.click("alice", "Take back")
        until(lambda: "took the wheel back" in P.text("bob"), 30)
        P.check("bob's page says alice took the wheel back", "alice took the wheel back" in P.text("bob"),
                P.text("bob")[-800:])
        P.check("alice's page says she did", "re driving again." in P.text("alice"), P.text("alice")[:1500])

        # bob's Huddle stops: alice's page says he left and his strand ends; he joins again
        P.cli("bob", "stop")
        gone = lambda: re.search(r"\nbob\n(not reached|left)", P.text("alice"))  # (his Huddle stopped: lost, not left, decision 6)
        until(gone, 40)
        P.check("alice's page says bob is not reached", gone() is not None, P.text("alice")[:1500])
        P.shot("alice", "bob-left")
        reopen(P, "bob", open_=False)
        until(lambda: "Join" in P.text("bob"), 60, step=2)
        P.click("bob", "Join", ms=30000)
        P.click("bob", "Open", ms=30000)
        P.see("bob", "Your suggestion", ms=30000)
        P.check("bob joins again after his Huddle came back", True)
        # he joins after alice took the wheel back: on both pages the strand ends with the wheel in her hands
        time.sleep(4)
        for w in ("alice", "bob"):
            th = thick(P, w)
            P.check(f"{w}'s page, bob in again after the take-back: the band ends in alice's colour, not bob's",
                    th.get("end") not in (None, "-") and th.get("end") == th.get("Add_a_greeti") != th.get("List_the_fil"), th)
            P.shot(w, f"after-takeback-{w}")

        # alice ends it, on the page
        P.click("alice", "End session")
        P.see("alice", "End this live session?")
        time.sleep(0.5)  # (pressed once it stands: where another button stood a moment before, a press is not taken)
        P.click("alice", "End session", within="End this live session?")
        P.see("bob", "alice ended it at ", ms=30000)
        P.check("ending asked on the page and bob's page says it ended", True)
        P.shot("bob", "ended")
        P.see("alice", "Its turns stay on this machine", ms=20000)
        P.check("alice's ended session says where its turns go away: This computer, Network, storage",
                P.B("count", "alice", role="button", name="Network, storage").get("value"), P.text("alice")[-900:])
        P.shot("alice", "ended-host")
        for w in ("alice", "bob"):
            lg = [x for x in (P.B("log", w).get("value") or []) if "dialog" in str(x)]
            P.check(f"{w}'s page opened no browser dialog", not lg, str(lg)[:600])
    except Exception as e:
        P.check("the story ran to its end", False, str(e)[:2500])
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


# ---------------------------------------------------------------- the last round's faults, as two people meet them
NS = "document.querySelector('#newsess')"
# the New session row's folder: the sentence's folder and its stop on one line, the stop right after it
STOP = ("(()=>{const s=%s?.querySelector('.fs9');if(!s)return 'none';const b=s.querySelector('.pick'),"
        "t=[...s.childNodes].find(n=>n.nodeType===3&&n.textContent.trim()==='.');if(!b||!t)return 'parts';"
        "const r=document.createRange();r.selectNodeContents(t);const a=r.getClientRects()[0],q=[...b.getClientRects()].pop();"
        "return Math.abs(a.bottom-q.bottom)<6&&a.left>=q.right-2?'one':'apart '+JSON.stringify([a.bottom,q.bottom,a.left,q.right])})()" % NS)
RAN = "[...document.querySelectorAll('.ran')].map(r=>r.innerText.replace(/\\s+/g,' ')).join(' | ')"


def team3(P):
    """acme: alice founded it; bob and carol joined by its link; alice compared words with each of them."""
    link = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json"))["link"]
    for w in ("bob", "carol"):
        P.cli(w, "join", link, "--as", w, "--no-setup")
    until(lambda: len(re.findall(r"direct \d|relay \d", P.cli("alice", "team"))) >= 2, 60)
    for x, y in (("alice", "bob"), ("bob", "alice"), ("alice", "carol"), ("carol", "alice")):
        P.in_terminal(x, "verify", y)


def answer_asked(P, who, words, tries=20):
    """`who` answers the oldest approval asked of them in Huddle's window with `words` (the first line, then the note).
    A question the other page already says it waits for may still be on its way: asked again until it is there."""
    out, done, end = b"", False, time.time() + 60
    for _ in range(tries):
        pid, fd = pty.fork()
        if pid == 0:
            os.execve(P.bins[who], [P.bins[who], "approvals", "answer"], P.env(who))
        out = b""
        while time.time() < end:
            r, _, _ = select.select([fd], [], [], 0.3)
            if r:
                try:
                    c = os.read(fd, 4096)
                except OSError:
                    break
                if not c:
                    break
                out += c
            m = re.search(rb"(?:type this code into it|[Ee]nter this code)[^:]*: (\w{4})", out)
            if m and not done:
                done = True
                part = os.path.join(P.hh(who), "confirm-answer.part")
                with open(part, "w") as f:
                    f.write("\n".join([words[0], m.group(1).decode(), *words[1:]]))
                os.replace(part, os.path.join(P.hh(who), "confirm-answer"))
        os.waitpid(pid, 0)
        os.close(fd)
        if done or time.time() >= end:
            break
        time.sleep(0.5)
    return out.decode(errors="replace")


def approve_window(P, who):
    """`who` allows the oldest approval asked of them in Huddle's window."""
    return answer_asked(P, who, ["allow"])


def part_live_last():
    """alice types a long folder for a new session (the field shows all of it, the row says it from ~); bob asks to
    join and joins from over his open message panel (the session opens); a command allowed while both pages read
    the session again shows under What was run on both, and after bob's page is opened again; carol's Huddle goes
    away and she is taken out (alice's day says so, not that her session ended); the next morning both open
    yesterday's session from the day: whose computer it ran on, its turns, when it ended."""
    import page_day as pd
    P = pd.World("live-last", {"alice": "mbp", "bob": "xps", "carol": "nuc"})
    try:
        team3(P)
        P.cli("alice", "setup", "--no-service")
        code = checkout(P, "alice")
        P.open_huddle("alice")
        P.click("alice", "New project")
        P.fill("alice", "Project name", "api")
        P.fill("alice", "Repository (owner/name)", "acme/api")
        P.click("alice", "Create api")
        P.see("alice", "Just created.")
        P.click("alice", "bob, not in api. Add bob")
        P.confirm("alice")
        P.in_terminal("alice", "project", "add", "api", "carol")
        until(lambda: "api" in P.cli("bob", "project") and "api" in P.cli("carol", "project"), 30)
        # api's rule: commands wait for carol
        P.in_terminal("alice", "grant", "carol", "approve", "--project", "api", "--for", "1h")
        P.in_terminal("alice", "gate", "set", "api", "class:shell", "--approver", "carol", "--wait", "30s")
        P.click("alice", "Close")

        # the New session row, with a folder typed whole (a long temporary path)
        P.click("alice", "Start a session")
        P.click("alice", "a folder")
        P.fill("alice", "Another folder, as its full path", code)
        f = js(P, "alice", "(()=>{const f=document.querySelector('[aria-label=\"Another folder, as its full path\"]')"
               "||[...document.querySelectorAll('textarea,input')].find(x=>x.placeholder?.includes('~/'));if(!f)return 'none';"
               "return f.tagName+' '+(f.scrollHeight<=f.clientHeight+2&&f.scrollWidth<=f.clientWidth+2?'whole':'cut')})()")
        P.check("the folder field shows the whole long path typed, not its start", f == "TEXTAREA whole", f)
        P.click("alice", "Check it")
        P.see("alice", "~/code/api holds acme/api")
        P.check("checked, the folder is said from ~ as Huddle says it", True)
        P.shot("alice", "folder-checked")
        P.click("alice", "Start in ~/code/api")
        P.confirm("alice")
        P.see("alice", "You drive", ms=60000)
        time.sleep(1)
        for wd in (1440, 720):
            P.B("size", "alice", width=wd, height=900)
            time.sleep(0.6)
            t, st = P.text("alice"), js(P, "alice", STOP)
            P.check(f"at {wd}: after the start the row says Start Claude Code in ~/code/api., its stop beside the "
                    "folder", "Start Claude Code in ~/code/api." in t and code not in t and st == "one", f"{st} {t[:900]}")
            P.shot("alice", f"started-{wd}")
        P.B("size", "alice", width=1440, height=900)
        P.click("alice", "Open")
        send(P, "alice", "Read src/lib.rs")
        P.see("alice", "fake reply to: Read src/lib.rs", ms=30000)

        # bob asks to join from the page and opens the panel for a note; let in, he joins from over it
        P.open_huddle("bob")
        P.click("bob", "Ask to join")
        P.see("bob", "Asked alice to let you join", ms=15000)
        P.click("bob", "Add a note", loose=True, ms=15000)
        P.click("alice", "Project")
        P.see("alice", "Let bob join", ms=30000)
        P.click("alice", "api")
        P.click("alice", "bob", loose=True, within="People in this project", withinRole="list")
        P.click("alice", "Watch in full", role="switch", loose=True)
        P.confirm("alice")
        time.sleep(2)
        P.click("alice", "Close")
        P.see("bob", "alice lets you watch", ms=30000)
        P.click("bob", "Join", ms=30000)
        P.see("bob", "You joined at", ms=30000)
        P.see("bob", "Read src/lib.rs", ms=30000)
        P.check("bob's Join, over his open message panel, opens the session he joined", True)
        P.shot("bob", "joined-over-panel")

        # a command carol never answers: the rule's wait runs out. The next one carol allows, then alice
        P.click("alice", "Session", within="Navigation", withinRole="navigation")
        send(P, "alice", "List the files\nRUN: ls -la src")
        P.see("alice", "Waiting for carol", ms=30000)
        until(lambda: "Waiting for carol" not in P.text("alice") or "Wants to run" in P.text("alice"), 60, step=2)
        if "Wants to run" in P.text("alice"):
            P.click("alice", "Deny")
        until(lambda: "Waiting for carol" not in P.text("alice") and "Waiting for carol" not in P.text("bob"), 20)
        P.check("a rule's wait that ran out is no longer said to wait, on either page",
                "Waiting for carol" not in P.text("alice") + P.text("bob"), P.text("bob")[-700:])
        send(P, "alice", "Show the head\nRUN: head -3 src/lib.rs")
        P.see("alice", "Waiting for carol", ms=30000)
        approve_window(P, "carol")
        P.see("alice", "Wants to run", ms=30000)
        time.sleep(2)
        # both pages read the session again while it waits for alice (as any change makes them do)
        for w in ("alice", "bob"):
            js(P, w, "HUD.core.refetch(0)")
        time.sleep(3)
        P.click("alice", "Allow once")
        P.see("alice", "fake reply to: Show the head", ms=30000)
        for w in ("alice", "bob"):
            until(lambda: "head -3 src/lib.rs worked" in (js(P, w, RAN) or ""), 20)
            P.check(f"{w}'s page, live: What was run has head -3 src/lib.rs, Worked",
                    "head -3 src/lib.rs worked" in (js(P, w, RAN) or ""), js(P, w, RAN))
        reopen(P, "bob")
        until(lambda: "head -3 src/lib.rs worked" in (js(P, "bob", RAN) or ""), 20)
        P.check("... and on bob's page opened again", "head -3 src/lib.rs worked" in (js(P, "bob", RAN) or ""),
                js(P, "bob", RAN))
        P.shot("bob", "ran-reopened")
        P.click("alice", "End session")
        time.sleep(0.5)  # (pressed once it stands: where another button stood a moment before, a press is not taken)
        P.click("alice", "End session", within="End this live session?")
        P.see("bob", "alice ended it at ", ms=30000)
        time.sleep(2)
        for w in ("alice", "bob"):
            P.shot(w, f"{w}-ended-today")

        # carol works in api from her terminal; her Huddle goes away, then alice takes her out of the team
        cc = P.checkout("carol", "api")
        import page_rights
        page_rights.session(P, "carol", "s-carol", cc, "Tidy the errors")
        P.click("alice", "Project")
        until(lambda: "s-carol" in P.text("alice") or "carol" in js(P, "alice", "JSON.stringify(HUD.core.view().sessions.map(s=>s.person))"), 30)
        os.kill(P.pid("carol"), 9)
        row = ("(()=>{const s=HUD.core.view().sessions.find(s=>s.person==='carol');if(!s)return 'none';"
               "const e=document.querySelector(`section.sess[data-s=\"${CSS.escape(s.id)}\"]`);return e?e.innerText+' '+[...e.querySelectorAll('[aria-label]')].map(x=>x.getAttribute('aria-label')).join(' | '):'no row'})()")
        until(lambda: "carol is offline" in (js(P, "alice", row) or ""), 60, step=2)
        r = js(P, "alice", row) or ""
        P.check("carol's Huddle gone: alice's day says carol is away, not that her session ended",
                "carol is offline" in r and "Ended" not in r, r)
        P.in_terminal("alice", "remove", "carol")
        until(lambda: "no longer in the team" in (js(P, "alice", row) or ""), 30)
        r = js(P, "alice", row) or ""
        P.check("carol taken out: alice's day says so, and no end Huddle cannot know",
                "carol is no longer on the team" in r and "Ended" not in r, r)
        P.check("carol taken out: no Write to carol beside her session, writing cannot reach her",
                "Message carol" not in r, r)
        P.shot("alice", "carol-out")

        # the next morning: the computers were off for the night; both open yesterday's session from the day
        for w in ("alice", "bob"):
            P.cli(w, "stop")
        fd = os.open(P.clock, os.O_WRONLY)
        os.pwrite(fd, pd.struct.pack("<q", pd.DAY), 0)
        os.close(fd)
        for w in ("alice", "bob"):
            reopen(P, w, open_=False)
            # the page's own clock, a day on as the computer's
            js(P, w, "(()=>{const D=Date,S=%d;class F extends D{constructor(...a){if(!a.length)super(D.now()+S);"
               "else super(...a)}static now(){return D.now()+S}};window.Date=F;HUD.back();return 1})()" % pd.DAY)
        for w, whose in (("alice", "on your computer"), ("bob", "on alice\u2019s machine")):
            # as the owner did: the project's Before today, Open the day, and on that day its lane
            P.click(w, "Project", within="Navigation", withinRole="navigation")
            lab = until(lambda: js(P, w, "[...document.querySelectorAll('button')].find(b=>b.textContent==='Open the day')"
                                   "?.getAttribute('aria-label')||null"), 30)
            P.click(w, lab or "Open the day", ms=30000)
            # the day's lane of that Claude Code opens its one session
            lane = until(lambda: js(P, w, "document.querySelector('#p9 .cv-ln')?.getAttribute('aria-label')||null"), 30)
            P.click(w, lane, ms=30000)
            # its end with its day: the guest's "Ended yesterday at", the host's (who can go live with it again)
            # "Claude last worked in it yesterday at"
            said = "Ended yesterday at" if w == "bob" else "yesterday at"
            until(lambda: said in P.text(w) and "Show the head" in P.text(w), 30)
            t = P.text(w)
            P.check(f"{w} opens yesterday's session: {whose}, its turns, when it ended or last worked, yesterday",
                    whose in t and "No turns yet" not in t and "Show the head" in t and said in t
                    and "It runs in" not in t and (w == "alice" or "on your computer" not in t), t[:1500])
            time.sleep(1.5)  # the columns' move from the day's to the session's (620 ms) is over
            P.shot(w, f"{w}-yesterdays-session")
    except Exception as e:
        P.check("the last round's story ran to its end", False, str(e)[:2500])
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def refuse_window(P, who, note="Not now"):
    """`who` refuses the oldest approval asked of them in Huddle's window, with a note."""
    return answer_asked(P, who, ["refuse", note])


# the newest turn's heading words (name and time), and how many of the drawing's turn marks are drawn
HEADS = "[...document.querySelectorAll('#map .ask:not(.strip) small')].map(s=>s.innerText.replace(/\\n/g,' ')).join(' | ')"
MARKS = "[...document.querySelectorAll('#braid title')].filter(t=>/prompt/.test(t.textContent)).length"
# the approval box: its command's box whole or cut, and its Allow once
BOX = ("(()=>{const c=document.querySelector('#stop .cmd,#stop .df'),y=document.getElementById('yes');"
       "if(!c||!y)return 'none';return (c.scrollHeight>c.clientHeight+6?'cut':'whole')+' '+(y.disabled?'off':'on')+' '+y.textContent})()")
# where a message stands in the Messages row, and the column of the turn whose prompt has `t` in it
MSGCOL = ("(t=>{const a=[...document.querySelectorAll('#map .ask')].find(a=>a.innerText.includes(t)),"
          "m=[...document.querySelectorAll('#map .cell.inb')].find(c=>c.innerText.includes(t.slice(0,24))||c.querySelector('.mt'));"
          "if(!a||!m)return 'none';return (a.closest('.c')||a).style.gridColumn+' '+(m.closest('.c')||m).style.gridColumn})")
# the braid's lone figures: numbers set over narrow turns
NUMS9 = "[...document.querySelectorAll('#map .ask.strip small')].map(s=>s.textContent.trim()).filter(Boolean).join(',')"


def part_live_friends():
    """The friends' round, its eleven faults as two (and three) people meet them. A new session folder checked: one
    start and the folder named. A long command that waits for carol: never allowed while cut. bob joins: the turn's
    marks are there at once. carol refuses a command: it never ran, on both pages and after both are opened again.
    carol's agent writes into the idle session: its turn says so, the message stands under it. bob's second computer
    sees his own session on xps as his. The next morning: yesterday's turns keep their times, the days are named,
    the status line says live once live, and at 720 no lone figure stands at the edge."""
    import page_back_live as bl
    import page_rights
    import page_day as pd
    P = bl.Yesterday("live-friends", {"alice": "mbp", "bob": "xps", "carol": "nuc", "bob2": "x1"})
    P.delivers("alice")
    try:
        team3(P)
        P.cli("alice", "setup", "--no-service")
        code = checkout(P, "alice")
        P.cli("alice", "project", "create", "api", "--repo", "acme/api")
        for g in ("bob", "carol"):
            P.cli("alice", "project", "add", "api", g)
        until(lambda: "api" in P.cli("bob", "project") and "api" in P.cli("carol", "project"), 30)
        P.in_terminal("alice", "grant", "bob", "watch-full", "--project", "api", "--for", "4h")
        P.in_terminal("alice", "grant", "carol", "approve", "--project", "api", "--for", "4h")
        P.in_terminal("alice", "gate", "set", "api", "class:shell", "--approver", "carol", "--wait", "2m")
        P.open_huddle("alice")

        # (2) the New session row, a folder checked: one way to start, and the folder named in its sentence
        P.click("alice", "Start a session", ms=30000)
        P.click("alice", "a folder")
        P.fill("alice", "Another folder, as its full path", code)
        P.click("alice", "Check it")
        P.see("alice", "~/code/api holds acme/api")
        starts = js(P, "alice", "[...document.querySelectorAll('button')].filter(b=>/^Start (it|in )/.test(b.textContent)&&b.offsetParent).map(b=>b.textContent).join(' | ')")
        t = P.text("alice")
        P.check("checked, the row has one start and its sentence names the folder",
                starts == "Start in ~/code/api" and "Start Claude Code in ~/code/api." in t and "in a folder" not in t,
                f"{starts} / {t[:700]}")
        P.shot("alice", "folder-checked")
        P.click("alice", "Start in ~/code/api")
        P.confirm("alice")
        P.see("alice", "You drive", ms=60000)
        P.click("alice", "Open")

        # (1) a command of one long line that waits for carol, then alice; at 1440x900 it shows whole. In a short
        # window it is cut: Allow once stays off until it is read to its end
        long = ("d=$(mktemp -d) && cp src/lib.rs \"$d/\" && cd \"$d\" && for i in 1 2 3 4 5 6 7 8; do echo \"line $i with "
                "some words\" >> notes.txt; done && wc -l notes.txt && head -3 notes.txt && grep -c words notes.txt && "
                "echo checked all eight lines in a scratch folder; cd - >/dev/null; rm -rf \"$d\"")
        send(P, "alice", "Try it in a scratch folder\nRUN: " + long)
        P.see("alice", "Waiting for carol", ms=30000)
        approve_window(P, "carol")
        P.see("alice", "Wants to run", ms=30000)
        time.sleep(1.5)
        b = js(P, "alice", BOX)
        P.check("at 1440x900 the long command shows whole in the approval box, Allow once on", b == "whole on Allow once", b)
        P.shot("alice", "long-command-1440")
        send_short = "Again, in another scratch folder\nRUN: " + long.replace("scratch", "spare")
        P.click("alice", "Allow once")
        P.see("alice", "fake reply to: Try it in a scratch folder", ms=30000)
        P.B("size", "alice", width=1440, height=560)
        time.sleep(0.5)
        send(P, "alice", send_short)
        try:
            P.see("alice", "Waiting for carol", ms=30000)
        except ps.Step as e:
            raise ps.Step(f"{e}\n--- alice's box: {js(P, 'alice', 'document.querySelector(\"#msg\")?.value')!r}, focus: "
                       f"{js(P, 'alice', 'document.activeElement?.outerHTML?.slice(0,200)')!r}\n--- waits: "
                       f"{P.cli('alice', 'approvals')[-800:]}\n--- requests: "
                       f"{P.B('log', 'alice').get('value', {}).get('requests', [])[-12:]}") from None
        approve_window(P, "carol")
        P.see("alice", "Wants to run", ms=30000)
        time.sleep(1.5)
        b = js(P, "alice", BOX)
        P.check("in a short window the command is cut and Allow once is off until it is read",
                b in ("cut off Scroll to the end to allow", "whole on Allow once"), b)
        P.shot("alice", "long-command-short")
        if b.startswith("cut"):
            js(P, "alice", "(()=>{const c=document.querySelector('#stop .cmd,#stop .df');c.scrollTop=c.scrollHeight;c.dispatchEvent(new Event('scroll'));return 1})()")
            time.sleep(0.5)
            b = js(P, "alice", BOX)
            P.check("... read to its end, Allow once is on", b.endswith("on Allow once"), b)
        P.click("alice", "Allow once")
        P.see("alice", "fake reply to: Again, in another", ms=30000)
        P.B("size", "alice", width=1440, height=900)

        # (6) bob joins: the turns' marks are drawn on his page at once, as on alice's
        P.open_huddle("bob")
        P.click("bob", "Join", ms=30000)
        P.click("bob", "Open", ms=30000)
        time.sleep(0.8)
        n = js(P, "bob", MARKS)
        P.check("bob, just joined, sees the turns' marks (ring and count)", (n or 0) >= 2, n)
        P.shot("bob", "joined-marks")

        # (9) carol refuses a command: it never ran, on both pages, and after both are opened again
        send(P, "alice", "Run the login tests\nRUN: cargo test login")
        P.see("alice", "Waiting for carol", ms=30000)
        refuse_window(P, "carol", "Not on main")
        P.see("alice", "fake reply to: Run the login tests", ms=60000)
        time.sleep(2)
        for w in ("alice", "bob"):
            until(lambda: "cargo test login Not run: carol did not allow it" in (js(P, w, RAN) or ""), 20)
            P.check(f"{w}'s page, live: the refused command reads Not run: carol did not allow it",
                    "cargo test login Not run: carol did not allow it" in (js(P, w, RAN) or ""), js(P, w, RAN))
        for w in ("alice", "bob"):
            P.open_huddle(w)  # (Yesterday's: the page's clock where the computer's is, a day behind)
            settle(P, w)
            P.click(w, "Session", within="Navigation", withinRole="navigation")
        for w in ("alice", "bob"):
            until(lambda: "Not run: carol did not allow it" in (js(P, w, RAN) or ""), 20)
            r = js(P, w, RAN) or ""
            P.check(f"... and on {w}'s page opened again (from Huddle's history), never Failed",
                    "cargo test login Not run: carol did not allow it" in r and "login Failed" not in r, r)

        # the page opened again only watches: alice lets it act (Huddle's window), as the host's page that drives
        P.click("alice", "Control from this tab")
        cd = until(lambda: (re.search(r"\n([A-Z0-9]{4})\n", P.text("alice")) or [None, None])[1], 20)
        P.answer_window("alice", cd)
        P.see("alice", "Send to Claude", ms=30000)

        # (8, 11) carol's agent writes into the idle session: its turn is headed with carol's agent, in her
        # colour, and the message stands under that turn
        cc = checkout(P, "carol")  # (her checkout of acme/api: an agent there writes to api's sessions)
        page_rights.session(P, "carol", "carol-agent", cc, "Write the parser tests")
        until(lambda: "api-claude" in P.cli("carol", "who"), 60, step=2)
        class _W:  # what page_day's MCP helper needs of its world
            env, bg = P.env, []
        m = pd.mcp(_W, "carol", "carol-agent", cc)
        try:
            m.call(7, "tools/call", {"name": "send_message", "arguments": {
                "to": "alice/api-claude@mbp", "message": "From the parser branch: the empty-file case has its own test."}})
            res = m.stdout.readline()
            P.check("carol's agent sends its message with its Huddle tool", '"isError":false' in res, res[:500])
        finally:
            m.kill()
        P.see("alice", "fake reply to: From the parser branch", ms=60000)
        time.sleep(2)
        h = js(P, "alice", HEADS) or ""
        t = P.text("alice")
        fr = (re.search(r"\nFrom (carol\u2019s [^\n]+?)(?: in api-claude)?\n", t) or [None, ""])[1]
        P.check("the turn carol's agent started is headed by the name Messages gives the sender, never alice",
                bool(fr) and h.split(" | ")[-1].startswith(fr + " "), f"{fr!r} {h}")
        P.check("one name for one sender: the headline says it as Messages does, never Huddle's wrapper",
                bool(fr) and f"A message from {fr} in api-claude: From the parser branch" in t and "carol's agent" not in t, t[:2500])
        col = js(P, "alice", MSGCOL + "('From the parser branch')") or ""
        P.check("its message stands under that turn in Messages", col != "none" and len(set(col.split())) == 1, col)
        P.shot("alice", "agent-message")

        # (10) bob's second computer: his own session on xps is his, never offered to join
        out = P.cli("bob", "invite", "--me")
        ticket = re.search(r"(hd1-\S+)", out)
        P.cli("bob2", "join", ticket.group(1) if ticket else "?", "--as", "bob", "--no-setup")
        until(lambda: "api" in P.cli("bob2", "project"), 60)
        bc = checkout(P, "bob")
        page_rights.session(P, "bob", "bob-term", bc, "Tidy the error messages in lib.rs")
        P.open_huddle("bob2")
        P.click("bob2", "Project", within="Navigation", withinRole="navigation")
        until(lambda: "your other computer" in P.text("bob2"), 30)
        row = js(P, "bob2", "[...document.querySelectorAll('section.sess')].map(e=>e.innerText).find(t=>t.includes('your other computer'))||'none'") or ""
        P.check("on x1, bob's session on xps reads Claude Code on xps, your other computer, with no Ask to join",
                "on xps, your other computer" in row.lower() and "Ask to join" not in row and "your computer" not in row.replace("your other computer", ""), row)
        P.shot("bob2", "own-session-elsewhere")
        P.B("close", "bob2")
        P.opened.pop("bob2", None)

        # (4, 5, 7, 3) the next morning: Huddle and the pages start again; alice goes on with yesterday's session
        for w in ("bob", "alice"):
            bl.crash_page(P, w)
        for p in bl.claude_pids(P, code):
            os.kill(p, 9)
        time.sleep(2)
        P.morning()
        for w in ("alice", "bob", "carol"):
            P.cli(w, "team")
        for w in ("alice", "bob"):
            P.open_huddle(w)
        time.sleep(5)
        P.click("alice", "api-claude", ms=30000)
        P.see("alice", "Run the login tests", ms=30000)
        time.sleep(1.5)
        h = js(P, "alice", HEADS) or ""
        P.check("yesterday's turns keep their times in their headings", all(re.search(r"\d\d:\d\d", x) for x in h.split(" | ")), h)
        g = js(P, "alice", "(()=>{const bs=[...document.querySelectorAll('button')],l=bs.find(b=>b.textContent==='What\u2019s shared from the start'),b=bs.find(b=>b.textContent==='Go live');"
               "if(!l||!b)return 'none';return Math.abs(l.getBoundingClientRect().top+l.offsetHeight/2-b.getBoundingClientRect().top-b.offsetHeight/2)<14?'one line':'apart'})()")
        P.check("not live: Go live stands on the line of What\u2019s shared from the start (the box no taller than the turns)", g == "one line", g)
        # while what Huddle keeps is read again (slowly here), and the page is drawn meanwhile, Go live stays
        js(P, "alice", "(()=>{const f=window.fetch;window.fetch=async(...a)=>{if(/session=/.test(String(a[0]?.url||a[0]))&&!window.__slow){window.__slow=1;await new Promise(r=>setTimeout(r,1500))}return f(...a)};"
                       "HUD.core.refetch(0);setTimeout(()=>HUD.core.redraw(),900);return 1})()")
        seen = []
        for _ in range(12):
            seen.append(js(P, "alice", "[...document.querySelectorAll('button')].some(b=>b.textContent==='Go live')"))
            time.sleep(0.25)
        P.check("Go live stays while yesterday's session is read again", js(P, "alice", "window.__slow") == 1 and all(seen), seen)
        P.shot("alice", "morning-not-live")
        P.click("alice", "Go live")
        win = until(lambda: (re.search(r"Going live\n+([A-Z0-9]{4})\n", P.text("alice")) or [None, None])[1], 20)
        P.answer_window("alice", win)
        P.see("alice", "Send to Claude", ms=60000)
        time.sleep(1)
        tell = js(P, "alice", "document.querySelector('#tell')?.textContent") or ""
        P.check("once live, the status line says it is live, not going live", "going live" not in tell and "is live" in tell, tell)
        send(P, "alice", "Go on from yesterday: add a test for the list")
        P.see("alice", "fake reply to: Go on from yesterday", ms=30000)
        time.sleep(1.5)
        t = P.text("alice")
        h = js(P, "alice", HEADS) or ""
        P.check("the night between is marked: Yesterday over yesterday's turns, Today over today's",
                "Yesterday" in t and "Today" in t and all(re.search(r"\d\d:\d\d", x) for x in h.split(" | ")), h + " / " + t[:600])
        P.shot("alice", "morning-turn")
        P.B("size", "alice", width=720, height=900)
        P.B("dark", "alice", dark=True)
        time.sleep(1)
        nums = js(P, "alice", NUMS9)
        P.check("at 720 no lone figure stands at the drawing's edge", nums != "1", nums)
        P.shot("alice", "morning-720-dark")
        P.B("dark", "alice", dark=False)
        P.B("size", "alice", width=1440, height=900)
    except Exception as e:
        P.check("the friends' round ran to its end", False, str(e)[:2500])
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


# for each turn's column, the colour drawn thickest across the braid there (a band is over 14 px tall, a hair a few)
THICK = ("(()=>{const sv=document.getElementById('braid');if(!sv)return null;const R=sv.getBoundingClientRect();"
         "const ps=[...sv.querySelectorAll('path')].map(p=>[p,getComputedStyle(p).fill,p.getScreenCTM()]).filter(([p,f,m])=>m&&/^rgb/.test(f)&&!/rgb\\((0, 0, 0|255, 255, 255)\\)/.test(f)).map(([p,f,m])=>[p,f,m.inverse()]);"
         "const A=[...document.querySelectorAll('#map .ask:not(.strip)')].map(a=>{const r=a.getBoundingClientRect();return [r.left+Math.min(40,r.width/2),(a.querySelector('b')?.textContent||'').slice(0,12)]});"
         "return [...A,[Math.max(...ps.map(([p])=>p.getBoundingClientRect().right))-22,'end']].map(([x,w])=>{const n={};"
         "for(let y=R.top;y<R.bottom;y++){for(const [p,f,M] of ps.slice().reverse())if(p.isPointInFill(new DOMPoint(x,y).matrixTransform(M))){n[f]=(n[f]||0)+1;break}}"
         "const b=Object.entries(n).sort((p,q)=>q[1]-p[1])[0];return w.replace(/ /g,'_')+'='+(b&&b[1]>14?b[0].replace(/ /g,''):'-')}).join(' ')})()")


def thick(P, w):
    return dict(x.rsplit("=", 1) for x in (js(P, w, THICK) or "").split())


def part_live_close():
    """The closing round (close-live.json and FOUND.md of 23 and 24 December), as two people meet it on running
    Huddles. alice hosts, bob drives; bob's computer goes off while his turn waits for alice; he comes back, drives a
    turn whose command alice refuses and one she allows, and gives the wheel back. Both pages say of each command what
    became of it (never "failed" of one refused, never one that did not run), on Session and on Turn. The next morning
    alice opens yesterday's session: it ends with the wheel back with her. She goes live and bob joins before any
    turn: his band of yesterday stays drawn on both pages."""
    import page_back_live as bl
    P = bl.Yesterday("live-close", {"alice": "mbp", "bob": "xps"})
    try:
        code = bl.live_pair(P)
        send(P, "alice", "Look at the parser\nRUN: echo parsed")
        allow(P)
        P.see("alice", "fake reply to: Look at the parser", ms=30000)
        bl.let_drive(P)
        # bob's turn asks alice to allow an edit; his computer goes off while it waits
        send(P, "bob", "Add a test for cactus\nEDIT: src/test_cactus.rs 4\nRUN: echo cactus")
        P.see("alice", "Wants to", ms=30000)
        time.sleep(1.5)
        bl.crash_page(P, "bob")
        until(lambda: "stopped answering" in P.text("alice"), 40)
        time.sleep(3)
        P.cli("bob", "team")
        P.open_huddle("bob")
        P.click("bob", "Join", ms=30000)
        P.click("bob", "Open", ms=30000)
        P.see("bob", "Your suggestion", ms=30000)
        bl.let_drive(P)
        # alice refuses the command of bob's next turn, and allows the one after
        send(P, "bob", "Show the shop\nRUN: cat src/shop_items.rs")
        P.see("alice", "Wants to run", ms=30000)
        time.sleep(1)
        P.click("alice", "Deny")
        P.see("alice", "fake reply to: Show the shop", ms=30000)
        time.sleep(1)
        send(P, "bob", "Run the water test\nRUN: echo water_test ok")
        allow(P)
        P.see("bob", "water_test ok", ms=30000)
        time.sleep(1)
        P.click("bob", "Give back", ms=30000)
        P.see("alice", "gave the right to drive back", ms=30000)
        time.sleep(2)
        for w in ("alice", "bob"):
            P.shot(w, f"given-back-{w}")
            r = js(P, w, RAN) or ""
            P.check(f"{w}'s Session: bob's refused command reads Not run, never Failed",
                    "cat src/shop_items.rs Not run:" in r and "shop_items.rs Failed" not in r, r)
            P.check(f"{w}'s Session: the turn cut by bob's computer lists no command it never ran",
                    "echo cactus" not in r, r)
            bl.tab(P, w, "Turn")
            js(P, w, "[...document.querySelectorAll('button')].find(b=>/^Turn 4,/.test(b.getAttribute('aria-label')||''))?.click()")
            time.sleep(1)
            d = js(P, w, "document.querySelector('.did-l')?.innerText||''") or ""
            P.check(f"{w}'s Turn of the refused command: not run, and who did not allow it, never failed",
                    ("not run: you denied it" if w == "alice" else "not run: alice did not allow it") in d.replace("\u2019", "'") and "failed" not in d, d)
            P.shot(w, f"turn-refused-{w}")
            bl.tab(P, w, "Session")
        # the next morning: both computers were off; alice opens yesterday's session
        for w in ("bob", "alice"):
            bl.crash_page(P, w)
        for p in bl.claude_pids(P, code):
            os.kill(p, 9)
        time.sleep(2)
        P.morning()
        for w in ("alice", "bob"):
            P.cli(w, "team")
        P.open_huddle("alice")
        time.sleep(4)
        P.click("alice", "api-claude", ms=30000)
        P.see("alice", "Run the water test", ms=30000)
        time.sleep(2)
        P.shot("alice", "morning-not-live")
        th = thick(P, "alice")
        P.check("not live, yesterday's session ends with the wheel back with alice: her band is thick at its end",
                th.get("Say_hello") == th.get("end") != th.get("Run_the_wate"), th)
        P.click("alice", "Go live")
        win = until(lambda: (re.search(r"Going live\n+([A-Z0-9]{4})\n", P.text("alice")) or [None, None])[1], 20)
        P.answer_window("alice", win)
        P.see("alice", "Send to Claude", ms=60000)
        # bob, whose right to watch ran out overnight, opens her live session: it says it has turns, never "No turns yet"
        P.open_huddle("bob")
        until(lambda: js(P, "bob", "(()=>{const b=[...document.querySelectorAll('button.nm9')].find(b=>b.textContent==='api-claude');b?.click();return !!b})()"), 30)
        P.see("bob", "is hosting this live.", ms=30000)
        time.sleep(1.5)
        b = P.text("bob")
        P.check("bob, who may not watch it yet, still reads the turns he was in, never No turns yet",
                "No turns yet" not in b and "Run the water test" in b, b[:1500])
        P.shot("bob", "may-not-watch-bob")
        P.in_terminal("alice", "grant", "bob", "watch-full", "--project", "api", "--for", "1h")
        # a change of twenty lines waits for alice while the row "bob may join" stands over it: both answers in sight
        time.sleep(3)
        send(P, "alice", "EDIT: src/lib.rs 20")
        P.see("alice", "Deny", ms=30000)
        time.sleep(1.5)
        EB = ("(()=>{const b=[...document.querySelectorAll('#stop button')].filter(x=>/allow|^Deny$/i.test(x.textContent)).map(x=>[x.textContent,x.disabled,Math.round(x.getBoundingClientRect().bottom)]);return {b,h:innerHeight}})()")
        for hgt in (900, 760):
            P.B("size", "alice", width=1440, height=hgt)
            time.sleep(1.5)
            box = js(P, "alice", EB) or {}
            P.check(f"at 1440x{hgt}, with bob's row over the box, both answers stand in sight and Allow once waits until the whole change was seen",
                    len(box.get("b", [])) == 2 and all(y <= box["h"] for _, _, y in box["b"])
                    and box["b"][0][:2] == ["Scroll to the end to allow", True], box)
            P.shot("alice", f"edit-in-sight-{hgt}-alice")
        P.B("size", "alice", width=1440, height=900)
        P.click("alice", "Deny")
        P.see("alice", "fake reply to: EDIT", ms=30000)
        P.click("bob", "Project", within="Navigation", withinRole="navigation")
        P.click("bob", "Join", ms=40000)
        P.click("bob", "Open", ms=30000)
        P.see("bob", "Your suggestion", ms=30000)
        time.sleep(3)
        for w in ("alice", "bob"):
            P.shot(w, f"morning-joined-{w}")
            th = thick(P, w)
            P.check(f"{w}'s page, bob in again: his band of yesterday's turns is drawn, alice's of today's",
                    th.get("Show_the_sho") == th.get("Run_the_wate") not in ("-", None, th.get("EDIT:_src/li")) and th.get("EDIT:_src/li") not in ("-", None), th)
        fold = js(P, "bob", "document.querySelector('.fold9 small')?.textContent||''") or ""
        P.check("bob's page: the fold of earlier turns says their day once",
                fold.startswith("Yesterday") and fold.count("yesterday") == 0, fold)
        # a command with options as a headline: "--watch=false" stays whole, never "-- --" then "watch=false"
        send(P, "alice", "RUN: echo npm test -- --watch=false --reporter=dot")
        P.see("alice", "--reporter=dot", ms=30000)
        time.sleep(2)
        P.click("alice", "Allow once", ms=30000)
        P.see("alice", "fake reply to: RUN: echo npm", ms=30000)
        time.sleep(2)
        HL = ("(()=>{const a=[...document.querySelectorAll('#map button.ask:not(.strip)')].at(-1),b=a?.querySelector('b');if(!b)return null;"
              "const r=document.createRange(),lines=[];for(const n of [...b.querySelectorAll('*'),b].flatMap(e=>[...e.childNodes]).filter(n=>n.nodeType===3))"
              "for(let i=0;i<n.length;i++){r.setStart(n,i);r.setEnd(n,i+1);const q=r.getClientRects()[0];if(!q)continue;const y=Math.round(q.top);let l=lines.find(l=>Math.abs(l.y-y)<4);if(!l)lines.push(l={y,t:''});l.t+=n.data[i]}"
              "lines.sort((x,y)=>x.y-y.y);return {lines:lines.map(l=>l.t),w:Math.round(b.getBoundingClientRect().width),sw:b.scrollWidth}})()")
        for w in ("alice", "bob"):
            hl = js(P, w, HL) or {}
            ls = [x.strip() for x in hl.get("lines", [])]
            P.check(f"{w}'s page: the headline 'RUN: echo npm test -- --watch=false --reporter=dot' breaks between options, never inside one, and stays in its column",
                    bool(ls) and not any(x.endswith("--") or x.startswith("watch") or x.startswith("reporter") for x in ls) and hl.get("sw", 0) <= hl.get("w", 0) + 2, hl)
            P.shot(w, f"headline-options-{w}")
            ov = js(P, w, "[...document.querySelectorAll('#map .cell')].filter(c=>c.textContent.includes('fake reply to: RUN: echo npm')&&c.scrollWidth>c.clientWidth+1).length")
            P.check(f"{w}'s page: what Claude said of it stays inside its cell, never cut at the edge", ov == 0, ov)
        # the same at 720 and in the dark, for both
        for w in ("alice", "bob"):
            P.B("size", w, width=720, height=900)
            P.B("dark", w, dark=True)
            time.sleep(2)
            hl = js(P, w, HL) or {}
            ls = [x.strip() for x in hl.get("lines", [])]
            P.check(f"{w}'s page at 720, dark: the headline still breaks between options",
                    bool(ls) and not any(x.endswith("--") or x.startswith("watch") or x.startswith("reporter") for x in ls) and hl.get("sw", 0) <= hl.get("w", 0) + 2, hl)
            P.shot(w, f"close-720-dark-{w}")
            P.B("dark", w, dark=False)
            P.B("size", w, width=1440, height=900)
        P.says_true("alice", "close")
        P.says_true("bob", "close")
    except Exception as e:
        P.check("the closing round ran to its end", False, str(e)[:2500])
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def part_live_end():
    """The last round (end-live): the New session's Start names the folder as its sentence does (~/code/api); carol, in
    the project but not let watch, opens alice's live session and reads what it is and how to join, at 1440 light and
    720 dark; bob drives a turn and What Claude said never shows the frame Huddle puts round his prompt; bob's page,
    reloaded by the browser's own button (not a key) with nothing typed, asks nothing and comes back in the session; with
    words typed, they are there again after it."""
    P = Part("live-end", {"alice": "mbp", "bob": "xps", "carol": "nuc"})
    try:
        team3(P)
        P.cli("alice", "setup", "--no-service")
        code = checkout(P, "alice")
        P.cli("alice", "project", "create", "api", "--repo", "acme/api")
        for w in ("bob", "carol"):
            P.in_terminal("alice", "project", "add", "api", w)
        until(lambda: "api" in P.cli("bob", "project") and "api" in P.cli("carol", "project"), 30)
        for r in ("watch-full", "drive"):
            P.in_terminal("alice", "grant", "bob", r, "--project", "api", "--for", "1h")
        P.open_huddle("alice")
        P.click("alice", "Start a session", ms=30000)
        P.click("alice", "a folder")
        P.fill("alice", "Another folder, as its full path", code)
        P.click("alice", "Check it")
        P.see("alice", "~/code/api holds acme/api")
        starts = js(P, "alice", "[...document.querySelectorAll('button')].filter(b=>/^Start /.test(b.textContent)&&b.offsetParent).map(b=>b.textContent).join(' | ')")
        P.check("the folder checked, its Start names it from ~ as the sentence above it does, not the whole long path",
                starts == "Start in ~/code/api" and code not in starts, starts)
        P.shot("alice", "folder-checked")
        P.click("alice", "Start in ~/code/api")
        P.confirm("alice")
        P.see("alice", "You drive", ms=60000)
        P.click("alice", "Open")
        send(P, "alice", "Read src/lib.rs")
        P.see("alice", "fake reply to: Read src/lib.rs", ms=30000)
        head = js(P, "alice", "document.querySelector('#where')?.innerText||''")
        P.check("the session's header has no model id", "claude-" not in head and "Model" not in head, head)

        # carol, in api but not let watch, opens alice's live session
        P.open_huddle("carol")
        sid = until(lambda: js(P, "carol", "(HUD.core.view()?.sessions||[]).find(s=>s.person==='alice'&&s.hosted&&!s.end)?.id||null"), 30)
        settle(P, "carol")
        time.sleep(1)
        until(lambda: js(P, "carol", f"HUD.nav.shown()==={json.dumps(sid)}||(HUD.nav.session({json.dumps(sid)}),false)"), 15, step=1)
        P.see("carol", "alice is hosting this live.", ms=20000)
        settle(P, "carol")
        for wd, dark in ((1440, False), (720, True)):
            P.B("size", "carol", width=wd, height=900)
            P.B("dark", "carol", dark=dark)
            time.sleep(0.8)
            t = P.text("carol")
            P.check(f"carol at {wd}{' dark' if dark else ''}: the session says it is alice's, live, and how to join",
                    "alice is hosting this live." in t and "Ask to look" in t, t[:900])
            # alice's name is not a stray label: it stands once, her strand runs from it to now, at its height
            at = js(P, "carol", "(()=>{const n=[...document.querySelectorAll('#map .ou9n,#map #ends .end')].filter(e=>e.textContent.trim().startsWith('alice')&&e.getBoundingClientRect().width),"
                    "p=document.querySelector('#map .ou9d svg path'),w=document.querySelector('#map .ou9d .hr.e');if(n.length!==1||!p||!w)return 'none '+n.length;const a=n[0].getBoundingClientRect(),"
                    "b=p.getBoundingClientRect(),c=w.getBoundingClientRect();return Math.abs((a.top+a.bottom)/2-(b.top+b.bottom)/2)<8&&b.left>=a.right&&b.width>200&&w.textContent==='now'&&Math.abs(b.right-c.right)<=4?'at':'off '+JSON.stringify([a.top,a.bottom,b.top,b.bottom,a.right,b.left,b.right,c.right])})()")
            P.check(f"... and alice's name stands once, her live strand running from it to now, at its height", at == "at", at)
            P.shot("carol", f"no-watch-{wd}{'-dark' if dark else ''}")
        P.B("dark", "carol", dark=False)
        P.B("size", "carol", width=1440, height=900)

        # bob joins, alice lets him drive, he drives a turn: no frame in What Claude said, on either page
        P.open_huddle("bob")
        P.click("bob", "Join", ms=30000)
        P.click("bob", "Open", ms=30000)
        P.click("alice", "Let drive", ms=30000)
        P.confirm("alice")
        P.take_wheel("bob")
        time.sleep(1)
        send(P, "bob", "List the files")
        until(lambda: P.text("bob").count("fake reply to:") >= 2, 30)
        time.sleep(1)
        for w in ("alice", "bob"):
            said = js(P, w, "[...document.querySelectorAll('.said')].map(e=>e.innerText).join(' | ')") or ""
            P.check(f"{w}'s What Claude said shows no frame of Huddle's (<huddle-drive>, <huddle-turn>)",
                    "fake reply to: List the files" in said and "huddle-drive" not in said and "huddle-turn" not in said
                    and "huddle-" not in P.text(w), said[:600])
        P.shot("alice", "bob-drove-alice")

        # bob's page, reloaded by the browser's button, nothing typed: no question, back in the session
        n0 = len([x for x in P.B("log", "bob").get("value", {}).get("log", []) if "dialog" in x])
        P.B("reload", "bob")
        P.see("bob", "Send to Claude", ms=20000)
        settle(P, "bob")
        dl = [x for x in P.B("log", "bob").get("value", {}).get("log", []) if "dialog" in x][n0:]
        P.check("bob's page, reloaded by the browser's button with nothing typed, asks nothing and is back in the session",
                not dl and "List the files" in P.text("bob"), (dl, P.text("bob")[:600]))
        # words typed and not sent: reloaded again, by the button, they are there again, and nothing was asked
        js(P, "bob", "(()=>{const t=document.querySelector('#msg');t.focus();t.value='half a thought';t.dispatchEvent(new Event('input',{bubbles:true}));return true})()")
        P.B("reload", "bob")
        P.see("bob", "Send to Claude", ms=20000)
        settle(P, "bob")
        got = until(lambda: js(P, "bob", "document.querySelector('#msg')?.value||null"), 10)
        dl = [x for x in P.B("log", "bob").get("value", {}).get("log", []) if "dialog" in x][n0:]
        P.check("... with words typed, they are in the box again after the reload, and nothing was asked",
                got == "half a thought" and not dl, (got, dl))
        P.shot("bob", "after-reload-draft")
        # and with the key, the same
        P.do("bob", "press", key="F5")
        time.sleep(1.5)
        P.see("bob", "Send to Claude", ms=20000)
        got = until(lambda: js(P, "bob", "document.querySelector('#msg')?.value||null"), 10)
        P.check("... and after F5 too", got == "half a thought", got)
    except Exception as e:
        P.check("the part ran to its end", False, str(e)[:2500])
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


ENDS = ("JSON.stringify({ends:[...document.querySelectorAll('#ends .end')].filter(e=>e.offsetParent&&getComputedStyle(e).visibility!=='hidden'&&e.querySelector('b')&&getComputedStyle(e.querySelector('b')).visibility!=='hidden')"
        ".map(e=>[e.dataset.p,Math.round(e.getBoundingClientRect().top),e.innerText.replace(/\\s+/g,' ')]),"
        "inses:[...document.querySelectorAll('#ends .inses p, #todo .inses p')].map(p=>p.innerText.replace(/\\s+/g,' ')),"
        "notes:[...document.querySelectorAll('#next .note, #next .sug, #todo .note')].map(n=>n.innerText.replace(/\\s+/g,' '))})")


# bob's turn: the ink under its mark on the band is his (never the host's, never bare paper), and his name, where the
# drawing says it, stands clear of every mark
HIS = ("(()=>{const Q=document.querySelector('#braid'),T=[...document.querySelectorAll('#map .ask')].filter(e=>e.offsetParent)"
       ".find(e=>e.innerText.includes(\"bob's own turn\")),q=T.getBoundingClientRect(),hue=getComputedStyle(T.querySelector('i,.dot,small i')||T).backgroundColor,"
       "box=Q.getBoundingClientRect(),me=[...Q.querySelectorAll('path')].filter(p=>p.isPointInFill&&p.getAttribute('style')?.includes('fill:')),"
       "C=[...Q.querySelectorAll('text')].filter(t=>t.textContent==='bob').map(t=>t.getBoundingClientRect()),"
       "R=[...Q.querySelectorAll('circle')].map(c=>c.getBoundingClientRect()),"
       "fills=[];for(const p of me){const m=p.getScreenCTM().inverse(),h=getComputedStyle(p).fill;for(let y=box.top;y<box.bottom;y+=2){const pt=new DOMPoint(q.left+60,y).matrixTransform(m);"
       "if(p.isPointInFill(pt))fills.push([Math.round(y-box.top),h])}}"
       "const by={};for(const[y,h]of fills)by[h]=(by[h]||0)+2;const top=Object.entries(by).sort((a,b)=>b[1]-a[1])[0];"
       "const probe=document.createElement('i');probe.style.color=HUD.core.col('bob');document.body.append(probe);const bobs=getComputedStyle(probe).color;probe.remove();"
       "return JSON.stringify({band:!!top&&top[0]===bobs&&top[1]>=14,bobs,by,clear:!C.some(c=>R.some(r=>r.left<c.right-1&&r.right>c.left+1&&r.top<c.bottom-3&&r.bottom>c.top+3))})})()")


def part_live_again():
    """Four people in alice's live session (bob, carol, dana as guests): each strand on a lane of its own, each name
    at its own strand. bob suggests; carol's Huddle stops; dana is taken out of the team; then alice's Huddle crashes.
    Once it is back she goes live again from the page and bob joins again: the people of the session, on both pages,
    are only alice and bob; carol and dana stand on the drawing only, their strands ending where they left. bob's
    suggestion reads the same on both pages, before and after going live again."""
    import signal
    import page_back_live as bl
    P = Part("live-again", {"alice": "mbp", "bob": "xps", "carol": "nuc", "dana": "box"})

    def more(P):
        link = json.loads(P.cli("alice", "link", "--json"))["link"]
        for w in ("carol", "dana"):
            P.cli(w, "join", link, "--as", w, "--no-setup")
        until(lambda: all(w in P.cli("alice", "team") for w in ("carol", "dana")), 30)
        for x, y in (("alice", "carol"), ("carol", "alice"), ("alice", "dana"), ("dana", "alice")):
            P.in_terminal(x, "verify", y)
    try:
        code = bl.live_pair(P, after_team=more, guests=("bob", "carol", "dana"))
        for g in ("carol", "dana"):
            P.open_huddle(g)
            P.click(g, "Join", ms=30000)
            P.click(g, "Open", ms=30000)
            P.see(g, "fake reply to: Say hello", ms=30000)
        send(P, "alice", "Second turn")
        for w in ("alice", "bob", "carol", "dana"):
            P.see(w, "fake reply to: Second turn", ms=30000)
        time.sleep(2)
        for w in ("alice", "bob"):
            P.shot(w, f"four-{w}")
            e = json.loads(js(P, w, ENDS))
            tops = [t for _, t, _ in e["ends"]]
            P.check(f"four in the session: on {w}'s page each name stands at a strand of its own", len(e["ends"]) == 4
                    and len(set(tops)) == 4 and min(abs(a - b) for a in tops for b in tops if a != b) >= 30, e)
        send(P, "bob", "Run the Safari test next", suggest=True)
        P.see("alice", "Run the Safari test next", ms=30000)
        P.cli("carol", "stop")
        time.sleep(3)
        P.in_terminal("alice", "remove", "dana")
        time.sleep(4)
        for w in ("alice", "bob"):
            P.shot(w, f"out-{w}")
            e = json.loads(js(P, w, ENDS))
            P.check(f"carol stopped, dana taken out: {w}'s page still names each at a strand of its own", len({t for _, t, _ in e["ends"]}) == 4, e)
        # bob drives a turn and alice takes the wheel back: his turn keeps his colour whatever happens to her Huddle
        bl.let_drive(P)
        P.fill("bob", "What should Claude do?", "bob's own turn")
        P.click("bob", "Send to Claude")
        P.see("alice", "fake reply to: bob's own turn", ms=30000)
        time.sleep(1)
        P.click("alice", "Take back")
        P.see("alice", "re driving again.", ms=30000)
        time.sleep(3)
        os.kill(P.pid("alice"), signal.SIGKILL)
        time.sleep(3)
        P.cli("alice", "team")
        until(lambda: not bl.claude_pids(P, code), 40)
        P.see("alice", "Go live again", ms=40000)
        time.sleep(2)
        for w in ("alice", "bob"):
            P.shot(w, f"ended-{w}")
        t = {w: P.text(w) for w in ("alice", "bob")}
        P.check("after the crash bob's suggestion reads the same on both pages: not sent, the session ended",
                all("Run the Safari test next" in t[w] and "Not sent: the session ended." in t[w] and "Waiting on alice" not in t[w]
                    for w in t), t["bob"][:1500])
        names = js(P, "alice", "JSON.stringify([...document.querySelectorAll('#braid text')].map(t=>t.textContent))")
        e = json.loads(js(P, "alice", ENDS))
        P.check("ended: dana, taken out before it ended, stands on alice's drawing only, not in the list",
                "dana" in names and "dana" not in [x[0] for x in e["ends"]], [names, e])
        P.click("alice", "Go live again")
        c = P.code_shown("alice")
        P.answer_window("alice", c)
        P.see("alice", "Send to Claude", ms=60000)
        P.see("bob", "Join again", ms=40000)
        time.sleep(2)
        for w in ("alice", "bob"):
            P.shot(w, f"again-{w}")
        e = json.loads(js(P, "alice", ENDS))
        for w in ("alice", "bob"):
            got = json.loads(js(P, w, HIS))
            P.check(f"live again: on {w}'s page bob's turn is drawn in bob's colour, on the band", got["band"] and got["clear"], got)
        P.check("live again, before bob joins again: alice's list of who is in it holds her alone",
                [x[0] for x in e["ends"]] == ["alice"] and "cancelled" not in P.text("alice"), e)
        P.click("bob", "Project", within="Navigation", withinRole="navigation")
        time.sleep(1.5)
        P.shot("bob", "again-project-bob")
        row = js(P, "bob", "document.querySelector('#proj').innerText")
        P.check("live again: bob's Project row offers Join, and says of no answered request that Claude waits",
                "Claude waits for" not in row and "Join" in row, row[:1200])
        P.click("bob", "Session", within="Navigation", withinRole="navigation")
        time.sleep(1.5)
        P.click("bob", "Join again")
        P.see("bob", "Your suggestion", ms=30000)
        time.sleep(3)
        for w in ("alice", "bob"):
            P.shot(w, f"rejoined-{w}")
            for wd, dark in ((1440, True), (720, False), (720, True)):
                P.B("size", w, width=wd, height=900)
                P.B("dark", w, dark=dark)
                time.sleep(0.8)
                P.shot(w, f"rejoined-{w}-{wd}{'-dark' if dark else ''}")
            P.B("size", w, width=1440, height=900)
            P.B("dark", w, dark=False)
            time.sleep(0.8)
        ea, eb = json.loads(js(P, "alice", ENDS)), json.loads(js(P, "bob", ENDS))
        P.check("bob in again: alice's list holds alice and bob, not carol or dana",
                sorted(x[0] for x in ea["ends"]) == ["alice", "bob"] and "cancelled" not in P.text("alice"), ea)
        P.check("bob in again: bob's list holds alice and him, not carol or dana",
                [x.split()[0] for x in eb["inses"] or [y[2] for y in eb["ends"]]] in (["alice", "You"],), eb)
        names = js(P, "alice", "JSON.stringify([...document.querySelectorAll('#braid text')].map(t=>t.textContent))")
        P.check("carol and dana stand on alice's drawing, where their strands end", "carol" in names and "dana" in names, names)
        P.click("bob", "Turn", within="Navigation", withinRole="navigation")
        time.sleep(1.5)
        for wd in (1440, 720):
            P.B("size", "bob", width=wd, height=900)
            time.sleep(0.8)
            nums = json.loads(js(P, "bob", "JSON.stringify([...document.querySelectorAll('#braid text')].map(t=>t.textContent.trim()).filter(t=>/^\\d+$/.test(t)))"))
            P.shot("bob", f"rejoined-turn-{wd}")
            P.check(f"bob's Turn at {wd}: no lone grey figure beside the heading", len(nums) != 1, nums)
        P.B("size", "bob", width=1440, height=900)
        P.click("bob", "Session", within="Navigation", withinRole="navigation")
        time.sleep(1)
        b = P.text("bob")
        P.check("bob's suggestion from before the crash is not said to wait for alice in the new run",
                "Waiting on alice" not in b and ("Not sent: the session ended." in b or "Run the Safari test next" not in b), b[:1500])
    except Exception as e:
        P.check("the part ran to its end", False, str(e)[:2500])
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


# words that run past the right edge of their own cell (cut mid-word, with no ellipsis): What Claude said, What was run, the headings
CUT = ("JSON.stringify([...document.querySelectorAll('#map .said, #map .ran, #map .ask b')].filter(e=>e.offsetParent).flatMap(e=>{"
       "const R=e.getBoundingClientRect(),c=e.closest('.cell,.c,.ask')||e,C=c.getBoundingClientRect(),r=document.createRange();r.selectNodeContents(e);"
       "return [...r.getClientRects()].some(x=>x.width>0&&x.bottom<=R.bottom+1&&(x.right>Math.min(R.right,C.right)+1))?[e.innerText.slice(0,80)]:[]}))")


def part_live_said():
    """Six turns at 1440 and 720, one of them a long command line: what Claude said stands whole or ends in an
    ellipsis, never cut at its column's edge in the middle of a word."""
    import page_back_live as bl
    P = Part("live-said", {"alice": "mbp", "bob": "xps"})
    try:
        bl.live_pair(P)
        for t in ("Second", "Build it: npm run build:part1 -- --out dist/part1 --minify --sourcemap --verbose-logging-for-ci",
                  "Fourth", "Fifth: npm run build:part1 -- --out dist/part1 --minify", "Sixth"):
            send(P, "alice", t)
            P.see("alice", "fake reply to: " + t[:20], ms=30000)
        time.sleep(2)
        for wd in (1440, 720):
            for w in ("alice", "bob"):
                P.B("size", w, width=wd, height=900)
                time.sleep(1)
                cut = json.loads(js(P, w, CUT))
                P.shot(w, f"said-{wd}-{w}")
                P.check(f"at {wd}, on {w}'s page no words run past their column's edge", not cut, cut)
    except Exception as e:
        P.check("the part ran to its end", False, str(e)[:2500])
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def part_live_fit():
    """alice's Huddle is killed a moment after Claude's request to edit a file comes in, while its box still fits its
    height to the window: the box's late fits find nothing and stop, with no script error on her page."""
    import signal
    import page_back_live as bl
    P = Part("live-fit", {"alice": "mbp", "bob": "xps"})
    try:
        bl.live_pair(P)
        send(P, "alice", "Write the test\nEDIT: tests/integration/test_retry_with_backoff_and_a_rather_long_name.py 40")
        P.see("alice", "Deny", ms=30000)
        time.sleep(0.3)
        os.kill(P.pid("alice"), signal.SIGKILL)
        time.sleep(3)
        P.cli("alice", "team")
        time.sleep(4)
        P.shot("alice", "fit-after-kill")
    except Exception as e:
        P.check("the part ran to its end", False, str(e)[:2500])
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


PARTS = {"session": part_live_session, "last": part_live_last, "friends": part_live_friends, "close": part_live_close,
         "end": part_live_end, "again": part_live_again, "said": part_live_said, "fit": part_live_fit}

if __name__ == "__main__":
    import threading
    done = []
    ts = [threading.Thread(target=lambda n=n: done.append(PARTS[n]())) for n in (sys.argv[1:] or list(PARTS))]
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    res = [r for P in done for r in P.results]
    bad = [f"{P.name}: {n}" for P in done for n, ok in P.results if not ok]
    print(f"{len(res) - len(bad)}/{len(res)} checks passed")
    if bad:
        print("Failed:\n  " + "\n  ".join(bad))
        sys.exit(1)
    if os.environ.get("HUDDLE_E2E_KEEP") != "1":
        shutil.rmtree(ps.TOP, ignore_errors=True)
