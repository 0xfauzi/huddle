#!/usr/bin/env python3
"""Where the page is, kept: reload after reload, and the browser's Back.

Two people in one live session, each on their own compiled Huddle, in a real browser. Ten reloads one after another must
each come back to the session (a page once went back to the project's day about one time in four, when the day's own turns
arrived after the session had opened), and Back must go to the place before, never out of Huddle.

    python3 tests/e2e/page_place.py [reload|back]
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


PARTS = {"reload": part_reload, "back": part_back}


if __name__ == "__main__":
    names = sys.argv[1:] or list(PARTS)
    done = [PARTS[n]() for n in names]
    res = [r for P in done for r in P.results]
    bad = [n for n, ok in res if not ok]
    print(f"{len(res) - len(bad)}/{len(res)} checks passed" + (f"; failed: {bad}" if bad else ""), flush=True)
    sys.exit(1 if bad or not res else 0)
