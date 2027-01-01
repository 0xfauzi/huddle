#!/usr/bin/env python3
"""One person alone with their own agents: what they meet first, used in a real browser on a real Huddle.

`mode`: how Claude Code asks, chosen where one writes to it. Looser asks in Huddle's window, tighter works at once, and
what was chosen is how the next new session starts. `own`: a session of one's own that is not live: the box at the foot
writes to its agent, nothing moves when the pointer goes over an earlier turn, and what one was reading stays where it
is when the page draws again. `team`: the health check runs once, not at each visit.

    python3 tests/e2e/page_first.py [mode|own|team]
"""
import json
import sys
import time

import page_day as D
import page_invited as I
import page_place as PL
import page_story as S

ME = "oxf"
MODE = "document.querySelector('.md9b')?.innerText.trim()||''"


def ev(P, js):
    return P.do(ME, "eval", js=js)


def pick(P, words):
    ev(P, "document.querySelector('.md9').classList.contains('open')||document.querySelector('.md9b').click();1")
    time.sleep(0.5)
    ev(P, "[...document.querySelectorAll('.md9l button')].find(b=>b.innerText.includes(%s)).click();1" % json.dumps(words))


def asks(P):
    """Whether a request waits on the page."""
    return ev(P, "!!document.querySelector('#yes')")


def said(P, name, ok, detail=""):
    P.check(name, ok, str(detail))


def part_mode():
    P = I.Counted("first-mode", {ME: "mac"})
    try:
        I.claude_was_here(P, ME, S.checkout(P, ME))
        I.start_session(P, ME)
        P.fill(ME, "What should Claude do?", "RUN: touch one.txt")
        P.click(ME, "Send to Claude")
        said(P, "it starts in the way that asks, and does", S.until(lambda: asks(P), 20) and "asks before" in ev(P, MODE), ev(P, MODE))
        ev(P, "document.querySelector('.md9b').click();1")
        time.sleep(0.5)
        r = ev(P, "(()=>{const r=document.querySelector('.md9l').getBoundingClientRect();return [r.left,r.top,innerWidth-r.right,innerHeight-r.bottom]})()")
        said(P, "its four ways open whole in the window", min(r) >= 0 and ev(P, "document.querySelectorAll('.md9l button').length") == 4, r)
        P.shot(ME, "mode-open")
        ev(P, "document.querySelector('.md9b').click();1")
        pick(P, "Decides itself")
        said(P, "a code stands beside it, and nothing changed yet", S.until(lambda: ev(P, "!!document.querySelector('.md9c strong')"), 10)
                and "decides" not in ev(P, "document.querySelector('.md9b').innerText").lower(), ev(P, MODE))
        text = P.window_text(ME)
        said(P, "the window names the way asked for and the one it is in", "Permission mode: auto (now default)" in text, text[:500])
        P.confirm(ME)
        said(P, "confirmed, the page says so", S.until(lambda: "decides itself" in ev(P, MODE), 15), ev(P, MODE))
        said(P, "the next new session starts so", ev(P, "HUD.api.state().then(s=>s.mode)") == "auto")
        pick(P, "Asks before")
        said(P, "back to asking works at once, with no window", S.until(lambda: "asks before" in ev(P, MODE), 6)
                and not ev(P, "!!document.querySelector('.md9c strong')"), ev(P, MODE))
        for w, h in ((1280, 640), (720, 900)):
            P.do(ME, "size", width=w, height=h)
            time.sleep(0.6)
            ev(P, "document.querySelector('.md9b').click();1")
            time.sleep(0.5)
            r = ev(P, "(()=>{const r=document.querySelector('.md9l').getBoundingClientRect();return [r.left,r.top,innerWidth-r.right,innerHeight-r.bottom]})()")
            said(P, f"open whole at {w} by {h}", min(r) >= 0, r)
            P.shot(ME, f"mode-open-{w}")
            ev(P, "document.querySelector('.md9b').click();1")
            time.sleep(0.3)
    except Exception as e:  # noqa: BLE001
        said(P, "the part ran to its end", False, str(e))
    finally:
        P.finish()
    return P


TOPS = "[...document.querySelectorAll('#map .strand,#map .fname,#map .said,#dock')].map(e=>Math.round(e.getBoundingClientRect().top)).join()"


def world(name):
    P = D.World(name, {ME: "mac"})
    D.team(P, [ME])
    D.project(P, ME, "api", ["acme/api"], [])
    return P


def part_own():
    P = world("first-own")
    try:
        s = D.Session(P, ME, "claude-code", "c0000000-0000-4000-8000-000000000001", "acme/api", "api-own").start()
        for k, q in enumerate(["Read the README and say what this is", "Now fix the login, and write a test for each of the "
                               "three ways it went wrong last week so that none of them comes back unseen", "And the docs"]):
            s.prompt(q)
            s.edit(*[f"src/f{i}.rs" for i in range(k + 2)])
            s.stop()
        P.open_huddle(ME)
        P.do(ME, "size", width=1440, height=900)
        P.click(ME, "api-own", loose=True)
        S.until(lambda: ev(P, "!!document.querySelector('#mbox9')"), 20)
        time.sleep(1.2)
        rest = ev(P, TOPS)
        moved = []
        for i in range(ev(P, "document.querySelectorAll('.ask').length")):
            P.do(ME, "hover", css=f".ask >> nth={i}")
            time.sleep(0.35)
            if ev(P, TOPS) != rest:
                moved.append(i)
        said(P, "the pointer over an earlier turn moves nothing", not moved, moved)
        P.fill(ME, "Write to this Claude Code", "Also look at the logout")
        ev(P, "document.querySelector('#mail9 #send').click();1")
        said(P, "sent from the box, which is empty again", S.until(lambda: ev(P, "document.querySelector('#mbox9').value") == ""
                and "Sent at" in ev(P, "document.querySelector('#mhow9').textContent"), 10), ev(P, "document.querySelector('#mhow9').textContent"))
        P.shot(ME, "own-sent")
        s.mcp.call(9, "tools/call", {"name": "check_inbox", "arguments": {}})
        got = next(x for x in s.mcp.stdout if '"id":9' in x)
        said(P, "its Claude Code has the message", "Also look at the logout" in got, got[:400])
    except Exception as e:  # noqa: BLE001
        said(P, "the part ran to its end", False, str(e))
    finally:
        P.finish()
    return P


def part_team():
    P = world("first-team")
    try:
        s = [D.Session(P, ME, "claude-code", f"c0000000-0000-4000-8000-0000000000{k:02}", "acme/api", f"api-{k}").start() for k in range(3)]
        for x in s:
            x.prompt("go on")
            x.stop()
        P.open_huddle(ME)
        P.do(ME, "size", width=1280, height=300)
        ev(P, "window.__n=0;const f=window.fetch;window.fetch=(...a)=>{if(/health|doctor/.test(String(a[0]))&&!/settings/.test(String(a[0])))__n++;return f(...a)};1")
        for _ in range(3):
            ev(P, "[...document.querySelectorAll('#zoom button')].find(b=>/Team/.test(b.textContent)).click();1")
            time.sleep(1.2)
            ev(P, "[...document.querySelectorAll('#zoom button')].find(b=>/Project/.test(b.textContent)).click();1")
            time.sleep(0.6)
        said(P, "three visits to Team check the health at most once", ev(P, "__n") <= 1, ev(P, "__n"))
        ev(P, "[...document.querySelectorAll('#zoom button')].find(b=>/Team/.test(b.textContent)).click();1")
        time.sleep(1)
        ev(P, "document.querySelector('#scroll').scrollTop=60;1")
        at = ev(P, "document.querySelector('#scroll').scrollTop")
        s[0].prompt("something new")
        time.sleep(1.5)
        ev(P, "HUD.core.redraw();1")
        time.sleep(0.5)
        said(P, "Team stays where one scrolled to when news comes", at > 20 and ev(P, "document.querySelector('#scroll').scrollTop") == at,
                [at, ev(P, "document.querySelector('#scroll').scrollTop")])
    except Exception as e:  # noqa: BLE001
        said(P, "the part ran to its end", False, str(e))
    finally:
        P.finish()
    return P


PL.PARTS = {"mode": part_mode, "own": part_own, "team": part_team}

if __name__ == "__main__":
    done = [PL.PARTS[n]() for n in sys.argv[1:] or list(PL.PARTS)]
    res = [r for P in done for r in P.results]
    bad = [n for n, ok in res if not ok]
    print(f"{len(res) - len(bad)}/{len(res)} checks passed" + (f"; failed: {bad}" if bad else ""), flush=True)
    sys.exit(1 if bad or not res else 0)
