"""A session that is open stays on the day at midnight, also while it is quiet (about 60 seconds): alice and bob, each with
a Claude Code session open in one project, seen just before midnight, just after it, and the next morning, when a new
session starts. The programs and the pages run on a clock that the script moves (tests/e2e/day_clock.c).
"""
import os, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_back_live as L
import page_day as D
import page_story as S


class Night(D.World):
    open_huddle = L.Yesterday.open_huddle  # (the page's clock where the programs' is)


def day(P, who, name):
    P.open_huddle(who)
    P.see(who, "New session", ms=20000)
    time.sleep(1.5)
    out = {}
    for tag, w, h, dark in (("1440", 1440, 900, False), ("1280", 1280, 640, True), ("720", 720, 900, False)):
        P.do(who, "size", width=w, height=h)
        P.do(who, "dark", dark=dark)
        time.sleep(0.6)
        P.shot(who, f"{name}-{tag}")
        out[tag] = P.do(who, "eval", js="""(()=>({rows:[...document.querySelectorAll('#proj section.sess')].map(e=>e.getAttribute('aria-label')),
          open:[...document.querySelectorAll('#proj section.sess')].filter(e=>/(Running now|Working|Idle)/.test(e.innerText)).map(e=>e.getAttribute('aria-label')),
          past:[...document.querySelectorAll('#past li b')].map(e=>e.textContent),hours:[...document.querySelectorAll('#cv .hr,#cv .nw b')].map(e=>e.textContent),
          bumps:[...document.querySelectorAll('#proj section.sess')].filter(e=>/api-reference/.test(e.getAttribute('aria-label'))).flatMap(e=>[...e.querySelectorAll('svg path')]).map(e=>e.getBBox()).filter(b=>b.width>100&&b.height>12).length,
          out:[...document.querySelectorAll('#cv section.sess .over')].filter(e=>e.offsetLeft<-1||e.offsetLeft+e.offsetWidth>document.querySelector('#cv').offsetWidth+1).length}))()""")
    P.do(who, "size", width=1440, height=900)
    P.do(who, "dark", dark=False)
    return P.text(who), out


def main():
    P = Night("midnight", {"alice": "mbp", "bob": "xps"})
    try:
        P.at(23, 40, -2)
        D.team(P, ["alice", "bob"])
        D.project(P, "alice", "tools", ["acme/tools"], ["bob"])
        for w in P.people:
            P.cli(w, "setup", "--no-service")
        D.Session(P, "alice", "claude-code", "m-1", "tools", "release-script").start().prompt("a script that tags a release").edit("scripts/release.sh")
        P.at(23, 52, -2)
        D.Session(P, "bob", "claude-code", "m-2", "tools", "api-reference").start().prompt("the API reference").edit("docs/api.md")
        gone = D.Session(P, "alice", "claude-code", "m-3", "tools", "old-notes").start().prompt("old notes")
        gone.end()
        time.sleep(2)
        P.at(23, 58, -2)
        t, o = day(P, "alice", "before")
        P.check("before midnight both sessions are open, each said on its row", all(len(x["open"]) == 2 for x in o.values()), [o, t[:600]])
        P.at(0, 3, -1)
        for who in P.people:
            t, o = day(P, who, "after-" + who)
            P.check(f"{who}, after midnight: both are still said to be open", all(len(x["open"]) == 2 for x in o.values())
                    and "Nothing ran" not in t, [o, t[:900]])
            for tag, x in o.items():
                P.check(f"{who}, after midnight at {tag}: both stand on the day, once each, and inside the drawing",
                        len(x["rows"]) >= 2 and all(any(n in r for r in x["rows"]) for n in ("release-script", "api-reference"))
                        and "release-script" not in x["past"] and "api-reference" not in x["past"] and not x["out"], x)
        P.at(9, 30, -1)
        D.Session(P, "alice", "claude-code", "m-4", "tools", "new-day").start().prompt("the new day").edit("scripts/day.sh")
        P.at(10, 15, -1)
        time.sleep(2)
        t, o = day(P, "alice", "morning")
        P.check("the next morning the quiet ones are still there", all(len(x["open"]) == 3 for x in o.values()), [o, t[:900]])
        P.check("... and the clock begins with the day's own work, not at midnight", o["1440"]["hours"] and
                not any(h.startswith("0") and h < "09" for h in o["1440"]["hours"]), o["1440"])
        P.check("... the one that ended is an earlier one", "old-notes" in o["1440"]["past"], o["1440"])
        P.check("... what was done yesterday is said to be yesterday's, and not drawn at the same hour of today",
                "last news yesterday 23:52" in t.replace("\xa0", " ") and o["1440"]["bumps"] == 0, [t[:2500], o["1440"]])
    except S.Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


if __name__ == "__main__":
    sys.exit(0 if all(ok for _, ok in main().results) else 1)
