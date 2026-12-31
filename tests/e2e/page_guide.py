#!/usr/bin/env python3
"""The guide over the real screens (src/web/guide.js), the first time a person sees them.

Real daemons, real hooks, a real browser. In a team with sessions and in an empty one the guide is walked through: each
step names a real thing and its ring stands beside it, its card covers neither the thing nor the keyboard's field, and
nothing under it moves (every element's place is read in every painted frame while it comes, steps on and goes). It
comes once on a computer, also after a restart; Escape and "Leave the guide" end it; This computer and Find bring it
back; doing what a step is about goes on as Next does; a page opened for something goes there first.

    python3 tests/e2e/page_guide.py [full|empty|away]
"""
import os, sys, time

import page_day as D
import page_story as S

# What the guide shows now: its step as a screen reader hears it, the card, the ring, and what stands at the ring.
NOW = """(()=>{const g=document.querySelector('#guide9:not(.off)');if(!g)return null;
 const R=e=>{const r=e.getBoundingClientRect();return[r.left,r.top,r.right,r.bottom]},c=g.querySelector('.gd9c'),q=g.querySelector('.gd9r'),
  x=+q.getAttribute('cx'),y=+q.getAttribute('cy'),on=!g.querySelector('.gd9s').classList.contains('none');
 const near=[...document.querySelectorAll('button')].filter(e=>!g.contains(e)&&e.checkVisibility()).map(e=>{const r=e.getBoundingClientRect();
   return{n:(e.getAttribute('aria-label')||e.innerText).trim(),d:Math.hypot(Math.max(r.left-x,0,x-r.right),Math.max(r.top-y,0,y-r.bottom)),r:R(e)}}).filter(e=>e.d<14).sort((a,b)=>a.d-b.d);
 return{say:g.querySelector('[role=status]').textContent,card:R(c),ring:on?[x,y]:null,near:near.map(e=>e.n),
  over:near.length?near[0].r[0]<R(c)[2]&&near[0].r[2]>R(c)[0]&&near[0].r[1]<R(c)[3]&&near[0].r[3]>R(c)[1]:false,
  inside:R(c)[0]>=0&&R(c)[1]>=0&&R(c)[2]<=innerWidth&&R(c)[3]<=innerHeight}})()"""

# Every element's place in every painted frame, from REC on until STILL is read.
REC = """(()=>{const at=new Map,moved=new Map;let n=0;window.REC={stop:false};
 const all=()=>[...document.querySelectorAll('header,header *,#scroll,#scroll *,#dock,#dock *')];
 const go=()=>{if(window.REC.stop)return;n++;for(const e of all()){if(e.closest('.lit9,.ic9'))continue;const r=e.getBoundingClientRect(),k=[r.left,r.top,r.width,r.height].map(v=>v.toFixed(1)).join();
   const w=at.get(e);if(w==null)at.set(e,k);else if(w!==k&&!moved.has(e))moved.set(e,(e.id||e.className.baseVal||e.className||e.tagName)+' '+(e.textContent||'').trim().slice(0,30)+': '+w+' to '+k)}
  requestAnimationFrame(go)};go();window.REC.read=()=>({n,els:at.size,moved:[...moved.values()].slice(0,6)})})()"""
STILL = "(()=>{const r=window.REC.read();window.REC.stop=true;return r})()"


class Guided(D.World):
    guide = True


def ev(P, who, js):
    r = P.do(who, "eval", js=js)
    return r.get("value") if isinstance(r, dict) and "value" in r else r


def step(P, who, n, name, ms=8000):
    """The guide at step n, standing still: what it shows."""
    got = [None]

    def there():
        got[0] = ev(P, who, NOW)
        return bool(got[0]) and got[0]["say"].startswith(f"Guide, step {n} of 5. {name}.")
    S.until(there, ms / 1000)
    time.sleep(0.9)
    got[0] = ev(P, who, NOW)
    return got[0] or {"say": "(no guide)", "near": [], "ring": None, "over": True, "inside": False}


def gone(P, who):
    return S.until(lambda: ev(P, who, "!document.querySelector('#guide9')"), 5)


def look(P, who, n, name, *points):
    """Checks step n, and that its ring stands at a control with one of the names `points`."""
    g = step(P, who, n, name)
    P.check(f"{who}, step {n}: {name}", g["say"].startswith(f"Guide, step {n} of 5. {name}."), g["say"])
    P.check(f"{who}, step {n}: its card is whole in the window, and not over what it points at", g["inside"] and not g["over"], g)
    if points:
        P.check(f"{who}, step {n}: the ring stands at {' or '.join(points)}",
                any(x in n_ for x in points for n_ in g["near"]), g["near"])
    return g


def kept(P, who):
    p = os.path.join(P.hh(who), "config.toml")
    return "guide_seen = true" in S.text_of(p)


def moving(P, who, what, act, wait=1.4):
    """Nothing under the guide moves while `act` is done. (The day's drawing grows with the clock, once a minute, with
    or without a guide: not across the full minute.)"""
    while time.time() % 60 > 54:
        time.sleep(0.5)
    ev(P, who, REC)
    time.sleep(0.3)
    act()
    time.sleep(wait)
    r = ev(P, who, STILL)
    P.check(f"nothing under it moves {what} ({r['n']} frames, {r['els']} elements)", r["n"] > 20 and not r["moved"], r["moved"])


def part_full():
    P = Guided("guide-full", {"alice": "mbp", "bob": "xps"})
    try:
        D.team(P, ["alice", "bob"])
        D.project(P, "alice", "tools", ["acme/tools"], ["bob"])
        for w in P.people:
            P.cli(w, "setup", "--no-service")
        D.Session(P, "alice", "claude-code", "g-1", "tools", "release-script").start().prompt("a script that tags a release").edit("scripts/release.sh")
        D.Session(P, "bob", "codex", "g-2", "tools", "api-reference").start().prompt("the API reference").edit("docs/api.md")
        time.sleep(1)
        P.check("nobody had the guide yet", not kept(P, "alice") and not kept(P, "bob"))
        P.open_huddle("alice")
        look(P, "alice", 1, "The project’s day", "release-script")
        P.check("Huddle keeps that it was shown", S.until(lambda: kept(P, "alice"), 5))
        P.check("the keyboard was not taken", not ev(P, "alice", "document.querySelector('#guide9').contains(document.activeElement)"))
        P.click("alice", "Next")
        look(P, "alice", 2, "A session")
        P.do("alice", "eval", js="location.reload()")
        time.sleep(1)
        look(P, "alice", 2, "A session")
        P.check("a reload in the middle goes on from the same step", True)
        P.do("alice", "eval", js="document.querySelector('#guide9 [data-k=\"guide:next\"]').focus()")
        moving(P, "alice", "from one step to the next", lambda: P.click("alice", "Next"))
        look(P, "alice", 3, "Working together", "Ask someone in")
        P.check("Next keeps the keyboard", ev(P, "alice", "document.activeElement.textContent") == "Next")
        P.click("alice", "Next")
        look(P, "alice", 4, "Your team", "bob")
        moving(P, "alice", "at the last step", lambda: P.do("alice", "press", key="Enter"))
        look(P, "alice", 5, "What waits for you")
        moving(P, "alice", "when it goes", lambda: P.click("alice", "Done"))
        P.check("Done ends it", gone(P, "alice"))
        P.open_huddle("alice")
        time.sleep(3)
        P.check("it does not come a second time", not ev(P, "alice", NOW))
        old = P.pid("alice")
        P.cli("alice", "stop")
        S.until(lambda: P.pid("alice") != old, 10)
        P.open_huddle("alice")
        time.sleep(3)
        P.check("nor after Huddle started again", not ev(P, "alice", NOW))

        # brought back; Escape
        P.click("alice", "Team")
        P.click("alice", "This computer")
        P.click("alice", "Network, storage, leaving")
        P.click("alice", "Show the guide")
        look(P, "alice", 1, "Your team", "bob")
        P.do("alice", "press", key="Escape")
        P.check("Escape ends it at once", gone(P, "alice"))
        P.check("and does nothing else: the page is where it was", ev(P, "alice", "HUD.nav.where()") == "team")
        P.click("alice", "Find")
        P.click("alice", "Network, storage, leaving")
        P.click("alice", "Show the guide")
        look(P, "alice", 1, "Your team", "bob")

        # doing what it is about, and going one's own way
        P.click("alice", "bob")
        P.check("a panel of the page has the screen to itself", S.until(lambda: not ev(P, "alice", NOW), 4))
        ev(P, "alice", "document.querySelector('#side9 .shut,#side9 #shut,#side9 [aria-label=Close]').click()")
        look(P, "alice", 2, "The project’s day", "Project")
        P.click("alice", "Project")
        look(P, "alice", 2, "The project’s day", "release-script")
        ev(P, "alice", "document.querySelector('#proj .nm9[aria-label^=release-script]').click()")
        look(P, "alice", 3, "A session")
        P.click("alice", "Leave the guide")
        P.check("Leave the guide ends it", gone(P, "alice"))
        P.check("and nothing of it is left on the page", S.until(lambda: ev(P, "alice", "document.querySelectorAll('.gone9,.gd9c').length") == 0, 3))
        P.click("alice", "Team")
        time.sleep(1.5)
        moving(P, "alice", "when it comes", lambda: ev(P, "alice", "HUD.guide.show()"), wait=1.6)
        look(P, "alice", 1, "Your team", "bob")

        # bob has it on their own computer, by the keyboard
        P.open_huddle("bob", width=1280, height=640)
        look(P, "bob", 1, "The project’s day", "api-reference")
        for _ in range(30):
            P.do("bob", "press", key="Tab")
            if ev(P, "bob", "document.activeElement.textContent") == "Next":
                break
        P.check("the Tab key reaches Next", ev(P, "bob", "document.activeElement.textContent") == "Next")
        P.do("bob", "press", key="Enter")
        look(P, "bob", 2, "A session")
        P.do("bob", "size", width=720, height=900)
        time.sleep(1)
        look(P, "bob", 2, "A session")
        P.click("bob", "Leave the guide")
        gone(P, "bob")
    except Exception as e:  # noqa: BLE001
        P.check("the part ran to its end", False, repr(e))
    finally:
        D.finish(P)
    return P


def part_empty():
    P = Guided("guide-empty", {"alice": "mbp"})
    try:
        D.team(P, ["alice"])
        P.cli("alice", "setup", "--no-service")
        P.open_huddle("alice")
        look(P, "alice", 1, "The project’s day", "Make a project")
        P.click("alice", "Next")
        look(P, "alice", 2, "A session", "Make a project")
        P.click("alice", "Next")
        look(P, "alice", 3, "Your team", "Invite someone")
        P.click("alice", "Next")
        look(P, "alice", 4, "Working together", "Who may do what")
        P.click("alice", "Next")
        g = look(P, "alice", 5, "What waits for you")
        P.check("it says that nothing waits, and where the guide is", "Nothing waits now" in g["say"] and "This computer" in g["say"], g["say"])
        P.click("alice", "Done")
        P.check("Done ends it", gone(P, "alice"))
        P.check("no fault on the page", not [x for x in (ev_log(P, "alice")) if "error" in x], ev_log(P, "alice"))
    except Exception as e:  # noqa: BLE001
        P.check("the part ran to its end", False, repr(e))
    finally:
        D.finish(P)
    return P


def ev_log(P, who):
    r = P.do(who, "log")
    return (r.get("value") or r).get("log", []) if isinstance(r, dict) else []


# The page as Huddle opens it from a notification: the same page with `go` in what it is given.
GO = """new MutationObserver((l,o)=>{const e=document.getElementById('boot');if(!e||!e.textContent.endsWith('}'))return;o.disconnect();
 const b=JSON.parse(e.textContent);b.go='project';e.textContent=JSON.stringify(b)}).observe(document,{childList:true,subtree:true})"""


def part_away():
    P = Guided("guide-away", {"alice": "mbp"})
    try:
        D.team(P, ["alice"])
        P.cli("alice", "setup", "--no-service")
        P.open_huddle("alice", init=GO)
        P.check("(the page was opened for something)", ev(P, "alice", "HUD.boot.go") == "project", ev(P, "alice", "HUD.boot"))
        time.sleep(3.5)
        P.check("a page opened for something has no guide over it", not ev(P, "alice", NOW))
        P.check("and it does not count as seen", not kept(P, "alice"))
        P.click("alice", "Find")
        time.sleep(1.5)
        P.check("nor has a screen it says nothing about", not ev(P, "alice", NOW))
        P.click("alice", "Team")
        look(P, "alice", 1, "Your team", "Invite someone")
        # the page is not held: a control under no card works as ever
        P.click("alice", "This computer")
        P.check("it is away on another screen", S.until(lambda: not ev(P, "alice", NOW), 4))
        P.click("alice", "Team")
        look(P, "alice", 1, "Your team", "Invite someone")
    except Exception as e:  # noqa: BLE001
        P.check("the part ran to its end", False, repr(e))
    finally:
        D.finish(P)
    return P


PARTS = {"full": part_full, "empty": part_empty, "away": part_away}

if __name__ == "__main__":
    names = sys.argv[1:] or list(PARTS)
    done = [PARTS[n]() for n in names]
    res = [r for P in done for r in P.results]
    bad = [n for n, ok in res if not ok]
    print(f"{len(res) - len(bad)}/{len(res)} checks passed" + (f"; failed: {bad}" if bad else ""), flush=True)
    sys.exit(1 if bad or not res else 0)
