#!/usr/bin/env python3
"""Where the page is, kept: reload after reload, and the browser's Back.

Two people in one live session, each on their own compiled Huddle, in a real browser. Ten reloads one after another must
each come back to the session (a page once went back to the project's day about one time in four, when the day's own turns
arrived after the session had opened), and Back must go to the place before, never out of Huddle. What alice sends while Claude works stands on her page until its turn
begins, and on hers alone.

    python3 tests/e2e/page_place.py [reload|back|next|press|room]
"""
import sys
import time

import page_back_live as L
import page_story as S

AT = "document.querySelector('#zoom [aria-pressed=true]')?.textContent||'(none)'"


def pair(name):
    P = S.Part("place-" + name, {"alice": "mbp", "bob": "xps"})
    return P


def part_reload():
    P = pair("reload")
    try:
        L.live_pair(P)
        time.sleep(1)
        P.fill("alice", "What should Claude do?", "a thought not sent")
        lost = []
        for k in range(10):
            w = ("alice", "bob")[k % 2]
            P.do(w, "reload")
            time.sleep(2.5)
            at = L.ev(P, w, AT)
            if at != "Session":
                lost.append((k, w, at))
        P.check("ten reloads each come back to the session", not lost, lost)
        P.check("alice's draft is there after five of them",
                L.ev(P, "alice", "document.querySelector('#msg')?.value") == "a thought not sent")
    except Exception as e:  # noqa: BLE001
        P.check("the part ran to its end", False, str(e))
    finally:
        P.finish()
    return P


def part_back():
    P = pair("back")

    def back():
        L.ev(P, "alice", "history.back()")
        time.sleep(1.3)
        return L.ev(P, "alice", AT)

    try:
        L.live_pair(P)
        time.sleep(1)
        P.fill("alice", "What should Claude do?", "a thought not sent")
        for tab in ("Project", "Team", "Session", "Turn"):
            P.click("alice", tab)
            time.sleep(1)
        got = [L.ev(P, "alice", AT)] + [back() for _ in range(4)]
        P.check("Back goes Turn, Session, Team, Project, Session", got == ["Turn", "Session", "Team", "Project", "Session"], got)
        P.check("the draft is still there",
                L.ev(P, "alice", "document.querySelector('#msg')?.value") == "a thought not sent")
        more = [back() for _ in range(6)]
        P.check("Back many times more never leaves Huddle", all(m and m != "(none)" for m in more), more)
        P.click("alice", "Session")
        time.sleep(1)
        n = L.ev(P, "alice", "history.length")
        P.fill("bob", "Suggest something to alice", "one more")
        P.click("bob", "Suggest to alice")
        P.see("alice", "one more")
        time.sleep(2)
        P.check("what others do adds nothing to the history", L.ev(P, "alice", "history.length") == n)
        P.do("alice", "reload")
        time.sleep(4)
        P.click("alice", "Team")
        time.sleep(1)
        got = back()
        P.check("Back works after a reload", got == "Session", got)
    except Exception as e:  # noqa: BLE001
        P.check("the part ran to its end", False, str(e))
    finally:
        P.finish()
    return P


def part_press():
    """A button held while the page's width changes (a scrollbar comes as the box grows) still does what it says."""
    P = pair("press")
    try:
        L.live_pair(P)
        time.sleep(1)
        for k in range(3):
            P.fill("alice", "What should Claude do?", f"held press {k}")
            L.ev(P, "alice", "setTimeout(()=>{document.body.style.paddingRight='%dpx'},250)" % (16 * ((k + 1) % 2)))
            P.do("alice", "hold", role="button", name="Send to Claude", ms=700)
            try:
                P.see("alice", f"fake reply to: held press {k}", ms=8000)
                ok = True
            except S.Step:
                ok = False
            P.check(f"press {k}, held while the width changes, is sent", ok, L.ev(P, "alice", "document.querySelector('#msg').value"))
        # what stands above grows under the press, so the button slides from under a pointer that kept still
        for k in range(3):
            P.fill("alice", "What should Claude do?", f"slid press {k}")
            L.ev(P, "alice", "setTimeout(()=>{document.querySelector('#msg').style.minHeight='%dpx'},250)" % (180 + 90 * k))
            P.do("alice", "hold", role="button", name="Send to Claude", ms=700)
            time.sleep(4)
            got = P.text("alice").count(f"fake reply to: slid press {k}")
            P.check(f"press {k}, with the button sliding away under it, is sent once", got == 1, f"{got} answers")
        # another button stood at this very place a moment ago: the press is not taken, and the button says so; the next is
        P.fill("alice", "What should Claude do?", "came under the hand")
        time.sleep(1.5)
        L.ev(P, "alice", """(()=>{const S=()=>document.querySelector('#send'),r=S().getBoundingClientRect(),x=document.createElement('button');
          x.id='stood';x.style.cssText=`position:fixed;left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px`;document.querySelector('#next').append(x);
          setTimeout(()=>{const there=x.isConnected;x.remove();setTimeout(()=>{const b=S(),r=b.getBoundingClientRect();b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,isPrimary:true,button:0,clientX:r.x+r.width/2,clientY:r.y+r.height/2}));
            setTimeout(()=>{window.told9=document.querySelector('#tip9.on')?.textContent||'nothing said, '+(there?'the other stood':'the other was drawn away')},120)},40)},700);return 1})()""")
        time.sleep(1.2)
        P.shot("alice", "moved")
        P.check("a press on a button that has just come there is not taken, and the button says so",
                L.ev(P, "alice", "window.told9") == "This just moved here. Press again." and L.ev(P, "alice", "document.querySelector('#msg').value") == "came under the hand",
                L.ev(P, "alice", "window.told9"))
        P.click("alice", "Send to Claude")
        P.see("alice", "fake reply to: came under the hand", ms=8000)
        P.check("the next press is taken", True)
        # a press that is moved off the button is given up, as everywhere
        P.fill("alice", "What should Claude do?", "given up")
        L.ev(P, "alice", """(()=>{const b=document.querySelector('#send'),r=b.getBoundingClientRect(),o=(x,y)=>({bubbles:true,isPrimary:true,button:0,clientX:x,clientY:y});
          b.dispatchEvent(new PointerEvent('pointerdown',o(r.x+9,r.y+9)));document.body.dispatchEvent(new PointerEvent('pointerup',o(r.x-200,r.y+200)));return 1})()""")
        time.sleep(1)
        P.check("a press moved off the button sends nothing", L.ev(P, "alice", "document.querySelector('#msg').value") == "given up")
    except Exception as e:  # noqa: BLE001
        P.check("the part ran to its end", False, str(e))
    finally:
        P.finish()
    return P


def part_room():
    """What is asked gives up lines while a long prompt is being written over it, and has them back once there is room."""
    P = pair("room")
    box = """(()=>{const c=document.querySelector('#stop .cmd'),y=document.querySelector('#yes'),b=[...document.querySelectorAll('#stop button')].at(-1).getBoundingClientRect();
      return {whole:c.scrollHeight<=c.clientHeight+6,yes:y.textContent,off:y.disabled,seen:b.bottom<=innerHeight}})()"""
    try:
        L.live_pair(P)
        P.B("size", "alice", width=1440, height=900)
        P.fill("alice", "What should Claude do?", "RUN: " + " && ".join(f"echo checked line {i} of the notes" for i in range(9)))
        P.click("alice", "Send to Claude")
        P.see("alice", "Do not allow", ms=30000)
        time.sleep(1.5)
        b = L.ev(P, "alice", box)
        P.check("the command shows whole, Allow once on", b == {"whole": True, "yes": "Allow once", "off": False, "seen": True}, b)
        P.fill("alice", "What should Claude do?", "And after that, please look at the notes again. " * 9)
        time.sleep(1)
        b = L.ev(P, "alice", box)
        P.check("a long prompt, in the box under the drawing, takes nothing from the command", b["whole"] and b["seen"], b)
        P.B("size", "alice", width=900, height=520)
        time.sleep(1)
        b = L.ev(P, "alice", box)
        P.check("in a narrow, low window under a long prompt the command scrolls and every answer stays in the window", not b["whole"] and b["seen"], b)
        P.check("seen whole before, it is not held again", b["yes"] == "Allow once" and not b["off"], b)
        P.shot("alice", "room-long-prompt")
        P.fill("alice", "What should Claude do?", "")
        P.B("size", "alice", width=1440, height=900)
        time.sleep(1)
        b = L.ev(P, "alice", box)
        P.check("with the prompt gone the command shows whole again", b == {"whole": True, "yes": "Allow once", "off": False, "seen": True}, b)
        P.shot("alice", "room-again")
        P.click("alice", "Allow once")
        P.see("alice", "fake reply to: RUN", ms=30000)
        P.check("and Allow once runs it", True)
    except Exception as e:  # noqa: BLE001
        P.check("the part ran to its end", False, str(e))
    finally:
        P.finish()
    return P


def part_next():
    P = pair("next")
    try:
        L.live_pair(P)
        time.sleep(1)
        P.fill("alice", "What should Claude do?", "Wait a while\nRUN: sleep 14; echo waited")
        P.click("alice", "Send to Claude")
        P.see("alice", "It wants to run", ms=30000)
        time.sleep(1)
        P.click("alice", "Allow once")
        P.see("alice", "Claude is working")
        time.sleep(1)
        run = L.ev(P, "alice", "document.querySelector('#map .ran')?.innerText||''")
        P.check("a command that runs now is not said to have run", run.endswith("is running"), run)
        for text in ("a second one, meanwhile", "and a third"):
            P.fill("alice", "What should Claude do?", text)
            P.click("alice", "Send to Claude")
        P.see("alice", "Goes to Claude next", ms=5000)
        time.sleep(1)
        said = L.ev(P, "alice", "document.querySelector('.nx9').innerText")
        P.check("both prompts sent while Claude works stand on alice's page, in order",
                "a second one, meanwhile" in said and said.index("a second one") < said.index("and a third"), said)
        P.shot("alice", "waiting-1440-alice")
        P.do("alice", "size", width=720, height=900)
        time.sleep(0.6)
        P.shot("alice", "waiting-720-alice")
        P.do("alice", "size", width=1440, height=900)
        time.sleep(1)
        P.check("bob reads none of it before it goes in", "a second one" not in P.text("bob"), P.text("bob")[:900])
        P.see("bob", "fake reply to: and a third", ms=40000)
        time.sleep(1)
        P.check("once they went in, nothing waits on her page", not L.ev(P, "alice", "document.querySelector('.nx9')?.innerText||''"))
    except Exception as e:  # noqa: BLE001
        P.check("the part ran to its end", False, str(e))
    finally:
        P.finish()
    return P


PARTS = {"reload": part_reload, "back": part_back, "next": part_next, "press": part_press, "room": part_room}


if __name__ == "__main__":
    names = sys.argv[1:] or list(PARTS)
    done = [PARTS[n]() for n in names]
    res = [r for P in done for r in P.results]
    bad = [n for n, ok in res if not ok]
    print(f"{len(res) - len(bad)}/{len(res)} checks passed" + (f"; failed: {bad}" if bad else ""), flush=True)
    sys.exit(1 if bad or not res else 0)
