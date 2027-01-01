#!/usr/bin/env python3
"""The main screens of Huddle's page, measured where they stand, against real daemons: the way in, a session two people
work in, and a team's day, week, people and settings. At 1440x900, 1280x640 and 720x900, light and dark, each one fails on
sideways scroll, words over words or over a strand, words cut off, contrast under 4.5:1, and a script or CSP error. And what
no other script presses on This computer (part rest).

    python3 tests/e2e/page_screens.py [way|day|rest ...]      all by default, side by side
    HUDDLE_BROWSER=webkit python3 tests/e2e/page_screens.py      in Safari's engine, as GitHub's CI runs it

Run it after `cargo build`. Needs node with playwright. HUDDLE_STORY_SHOTS=folder keeps a picture of each. Exits 1 if any
check fails.
"""
import json, os, re, subprocess, sys, threading, time

import page_cover as C
import page_invited as I
import page_story as S
from page_story import Step, until

HERE = os.path.dirname(os.path.abspath(__file__))
MEASURE = open(os.path.join(HERE, "page_measure.js")).read()
# (made by script, as the page's CSP wants it, and taken away again)
FAULTS = """(()=>{const made=[['over one',{top:'300px'}],['over two',{top:'302px'}],['cut9 cut9 cut9 cut9',{top:'340px',width:'40px',overflow:'hidden',whiteSpace:'nowrap'}],
 ['faint9',{top:'380px',color:'#bbb',background:'#fff'}],['wide',{top:'420px',width:'3000px'}]].map(([t,s])=>{const e=document.createElement('div');
 e.textContent=t;Object.assign(e.style,{position:'absolute',left:'20px',zIndex:9},s);document.body.append(e);return e});
 const m=%s;made.forEach(e=>e.remove());return m})()"""
SIZES = ((1440, 900), (1280, 640), (720, 900))


def measure(P, who, name):
    """`who`'s page as it stands, in every size, light and dark."""
    wrong = []
    for w, h in SIZES:
        for dark in (False, True):
            P.B("dark", who, dark=dark)
            if not dark:
                P.B("size", who, width=w, height=h)
            time.sleep(0.25 if dark else 0.7)  # (the colours change at once; the layout settles)
            m = P.do(who, "eval", js=MEASURE)
            at = f"{w}{' dark' if dark else ''}"
            wrong += [f"{at}: {k}: {x}" for k in ("overlap", "cut", "ink", "contrast", "foreign")
                      for x in sorted(set(m[k]))[:4]] + ([f"{at}: {m['scroll']}"] if m["scroll"] else [])
            if os.environ.get("HUDDLE_STORY_SHOTS"):
                P.shot(who, re.sub(r"\W+", "-", f"{name}-{at}"))
    P.B("size", who, width=1440, height=900)
    P.B("dark", who, dark=False)
    time.sleep(0.5)
    P.check(f"{name}: nothing overlaps, is cut, scrolls sideways or is too faint, in three sizes, light and dark",
            not wrong, "\n".join(wrong))


def part_way():
    P = I.Counted("way", {"alice": "mbp", "bob": "xps"})
    try:
        code = S.checkout(P, "alice")
        I.claude_was_here(P, "alice", code)
        P.open_huddle("bob")
        P.see("bob", "Work with someone in Claude Code.")
        measure(P, "bob", "the first screen")
        # the measure itself: it finds each of these faults where they are put in
        m = P.do("bob", "eval", js=FAULTS % MEASURE)
        P.check("the measure finds words over words, cut, too faint and too wide", m["scroll"] and m["overlap"] and m["cut"]
                and any("faint9" in x for x in m["contrast"]), m)
        P.click("bob", "Open an invitation", loose=True)
        P.see("bob", "Open an invitation.")
        measure(P, "bob", "opening an invitation")
        I.start_session(P)
        measure(P, "alice", "a session nobody came into yet")
        P.click("alice", "Copy the invitation")
        link = re.search(r"hd2-\S+", P.do("alice", "clipboard") or "").group(0)
        P.fill("bob", "Your name", "bob")
        P.fill("bob", "Invitation, team link or four words", link)
        P.see("bob", "alice invites you into Claude Code.")
        measure(P, "bob", "an invitation, read")
        P.click("bob", "Join as bob")
        until(lambda: re.search(r"\bLeave\b", P.text("bob")), 60)
        I.ask(P, "alice", "RUN: ls")
        P.see("alice", "Allow once", ms=20000)
        I.ask(P, "bob", "and say what each file is for")
        P.see("alice", "and say what each file is for")
        measure(P, "alice", "a session of two, one waiting for an answer")
        measure(P, "bob", "the same, where a guest waits")
        P.click("alice", "Allow once")
        P.see("alice", "fake reply to: and say", ms=30000)
        measure(P, "alice", "a session of two, at rest")
        P.click("alice", "Check that this is bob")
        P.see("alice", "They all match")
        measure(P, "alice", "comparing words")
    except Step as e:
        P.check("the way in goes on", False, e)
    P.finish()
    return P


def part_day():
    P = C.Shifted("day", {"alice": "mbp", "bob": "xps", "carol": "nuc"})
    try:
        C.world(P)
        P.open_huddle("alice")
        P.see("alice", "Before today", ms=30000)
        for place, name in (("day", "the project's day"), ("proj", "a project's settings"), ("newproj", "a new project"),
                            ("team", "the team"), ("invite", "inviting into the team"), ("person", "a person"),
                            ("who", "who may do what"), ("computer", "this computer"),
                            ("more", "network, storage, leaving"), ("record", "the record of approvals")):
            C.go(P, "alice", place)
            time.sleep(0.8)
            measure(P, "alice", name)
        C.week_of(P, "alice", "bob")
        measure(P, "alice", "a teammate's week")
    except Step as e:
        P.check("the day goes on", False, e)
    P.finish()
    return P


def part_rest():
    """What no other script presses: an agent's settings put back, the licence, the turns deleted, a file that is not a
    record, and Huddle taken off the computer."""
    P = I.Counted("rest", {"alice": "mbp"})
    try:
        code = S.checkout(P, "alice")
        P.cli("alice", "init", "acme", "--as", "alice", "--no-setup")
        P.cli("alice", "setup", "--no-service")
        P.open_huddle("alice")
        P.click("alice", "Project", within="Zoom", withinRole="navigation")
        P.see("alice", "in no project yet", ms=20000)
        measure(P, "alice", "a team with no project")
        # two people side by side: the first eight stand well apart, and none of fifty is close to the next (OKLab x 100)
        near = P.do("alice", "eval", js="(()=>{const D=HUD.draw,ns=[...Array(50)].map((_,i)=>'p'+i),o=D.assign(ns,{},Object.fromEntries("
                    "ns.slice(0,8).map((n,i)=>[n,i])));return ns.slice(1).map((n,i)=>D.dist(o[ns[i]].c,o[n].c))})()")
        P.check("people side by side have colours that stand apart, in a team of fifty too",
                min(near[:7]) >= 10 and min(near) >= 5, [round(x, 1) for x in near])
        C.go(P, "alice", "more")
        P.click("alice", "About this Huddle")
        P.click("alice", "Read the licence")
        P.check("the fonts' licence is read on the page", until(lambda: "SIL" in P.text("alice"), 10), P.text("alice")[-800:])
        P.click("alice", "What this computer keeps")
        P.click("alice", "Delete these turns now")
        P.click("alice", "Delete them")
        P.check("the turns kept here are deleted, once it is meant", until(lambda: "Nothing is kept" in P.text("alice") or "Deleted" in P.text("alice"), 15), P.text("alice")[-1500:])
        P.click("alice", "The record of approvals")
        bad = os.path.join(P.D, "no-record.json")
        open(bad, "w").write('{"a": 1}')
        P.click("alice", "Check a copy someone sent you")
        P.do("alice", "upload", text="Choose the file", path=bad)
        P.check("a file that is no record is told so", until(lambda: "That file is not a record of approvals." in P.text("alice"), 10), P.text("alice")[-800:])
        # (a session of Claude Code's ran here: an agent never heard from has nothing to lose)
        subprocess.run([S.BIN, "hook", "claude-code", "session-start"], env=P.env("alice"), capture_output=True, timeout=60,
                       input=json.dumps({"session_id": "s1", "cwd": code, "hook_event_name": "SessionStart", "source": "startup"}).encode())
        # the hooks go from Claude Code's settings by hand: the page says what that stops, and puts them back
        f = os.path.join(P.home("alice"), ".claude", "settings.json")
        was = open(f).read()
        open(f, "w").write("{}")
        C.go(P, "alice", "computer")
        P.see("alice", "Huddle\u2019s entries are gone from its settings", ms=20000)
        P.click("alice", "Check again")
        P.see("alice", "lost Huddle\u2019s hooks", ms=30000)
        measure(P, "alice", "an agent that lost its link")
        P.click("alice", "Put them back")
        P.confirm("alice")
        P.check("Put them back writes them again", until(lambda: "huddle" in S.text_of(f), 20) and "huddle" in was, S.text_of(f)[:400])
        P.click("alice", "Network, storage, leaving")
        P.click("alice", "Take Huddle off this computer")
        measure(P, "alice", "taking Huddle off, asked")
        P.click("alice", "Take Huddle off")
        P.see("alice", "Huddle is off this computer.", ms=30000)
        P.check("taking Huddle off takes its hooks out of Claude Code", "huddle" not in S.text_of(f), S.text_of(f)[:400])
        measure(P, "alice", "Huddle off this computer")
    except Step as e:
        P.check("the rest goes on", False, e)
    P.finish()
    return P


PARTS = {"way": part_way, "day": part_day, "rest": part_rest}

if __name__ == "__main__":
    want = sys.argv[1:] or list(PARTS)
    done = {}
    ts = [threading.Thread(target=lambda n=n: done.__setitem__(n, PARTS[n]())) for n in want]
    t0 = time.time()
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    res = [r for P in done.values() for r in P.results]
    bad = [f"{P.name}: {n}" for P in done.values() for n, ok in P.results if not ok]
    print(f"{len(res) - len(bad)}/{len(res)} checks passed in {time.time() - t0:.0f} s")
    if bad or len(done) < len(want):
        print("Failed:\n  " + "\n  ".join(bad))
        sys.exit(1)
