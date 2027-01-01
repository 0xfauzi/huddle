#!/usr/bin/env python3
"""Ask to look at a teammate's session from the page (src/web/lookask.js, the act `look`), with the real Claude Code:
bob hosts a live session that carol may not watch; carol asks to look with a few words; bob reads it with Share it
and Not now, shares it through Huddle's window, and carol can join.
    build first; run with bin/clean (no tie to an agent session; AI_AGENT unset too)."""
import json, os, re, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as ps  # noqa: E402
import fine as fp  # noqa: E402


def open_bobs(P, who):
    P.open_huddle(who)
    time.sleep(2)
    ps.until(lambda: P.do(who, "eval", js="(()=>{const s=(HUD.core.view()?.sessions||[]).find(s=>s.person==='bob'&&!s.end);"
                                            "if(s)HUD.nav.session(s.id);return !!s})()") or None, 30)
    time.sleep(2)


BAND = """(()=>{const r=document.querySelector('#map .ou9d svg path')?.getBoundingClientRect(),n=document.querySelector('#next'),
 b=[...n.querySelectorAll('*')].map(e=>e.getBoundingClientRect()).filter(q=>q.width),s=document.querySelector('#todo'),d=s.getBoundingClientRect(),t=n.getBoundingClientRect();
 return{y:r?Math.round(r.top*10)/10:null,shown:!!r?.width,at:s.contains(n)&&t.width>0?Math.round(t.top*10)/10:null,cut:b.filter(q=>q.right>innerWidth+.5||q.bottom>innerHeight+.5||q.top<d.top-.5).length}})()"""


def looks(P, who, name, seen):
    """The state at the sizes that count, light and dark: where the drawing stands, and that the box is whole."""
    for tag, w, h, dark in (("1280", 1280, 640, True), ("720", 720, 900, False), ("1440", 1440, 900, False)):
        P.do(who, "size", width=w, height=h)
        P.do(who, "dark", dark=dark)
        time.sleep(1.2)
        P.shot(who, f"{name}-{tag}")
        seen.setdefault(tag, []).append((name, P.do(who, "eval", js=BAND)))


# how the strand of an ask stands to the host's: its height against theirs, how far its end is from now
WAY = """(()=>{const a=document.querySelector('#map .ou9d>svg:not(.rch9)'),r=document.querySelector('#map .ou9d>.rch9');if(!a||!r)return null;
 const l=r.querySelector('.rch-l'),q=r.getBoundingClientRect(),b=a.querySelector('path').getBoundingClientRect();
 return{y:Math.round((q.top+q.bottom)/2-(b.top+b.bottom)/2),gap:Math.round(parseFloat(l.style.strokeDashoffset)-12),right:q.right<=innerWidth}})()"""


def main():
    P = fp.Part("lookask", {"alice": "mbp", "bob": "xps", "carol": "fw"})
    try:
        link = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json"))["link"]
        for b in ("bob", "carol"):
            P.cli(b, "join", link, "--as", b, "--no-setup")
        for x in ("bob", "carol"):
            for y in ("bob", "carol"):
                if x != y:
                    ps.until(lambda: y in P.cli(x, "team"), 30)
                    P.in_terminal(x, "verify", y)
        for w in ("alice", "bob"):
            path = os.path.join(P.home(w), "code", "web")
            os.makedirs(path, exist_ok=True)
            open(os.path.join(path, "retry.py"), "w").write("def retry(call, tries=5):\n    return call()\n")
            for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/web.git"], ["add", "-A"],
                         ["-c", "user.email=x@example.invalid", "-c", f"user.name={w}", "commit", "-qm", "start"]):
                subprocess.run(["git", "-C", path, *args], check=True, capture_output=True)
        P.cli("bob", "setup", "--no-service")
        here = os.getcwd()
        os.chdir(os.path.join(P.home("alice"), "code", "web"))
        P.in_terminal("alice", "project", "create", "web", "--repo", "acme/web")
        P.in_terminal("alice", "project", "add", "web", "bob", "carol")
        os.chdir(here)

        fp.live(P, "bob")
        seen = {}
        open_bobs(P, "carol")
        P.check("carol: Ask to look where she cannot join yet", "Ask bob to look at web-claude together" in fp.buttons(P, "carol"),
                fp.buttons(P, "carol"))
        looks(P, "carol", "before", seen)
        P.click("carol", "Ask bob to look at web-claude together")
        P.fill("carol", "Note (bob sees this first)", "can we look at your retry.py change together?")
        looks(P, "carol", "form", seen)
        P.click("carol", "Ask bob")
        P.see("carol", "You asked bob to let you look", ms=15000)
        # her strand comes from the right of now in bob's own drawing, at his strand's height, and has not reached it
        way = ps.until(lambda: (lambda v: v if v and v["gap"] else None)(P.do("carol", "eval", js=WAY)), 10)
        P.check("carol's ask is her strand at the height of bob's, short of it, inside the window",
                way and abs(way["y"]) <= 2 and 40 <= way["gap"] <= 200 and way["right"], way)
        looks(P, "carol", "asked", seen)
        P.open_huddle("bob")
        P.see("bob", "carol wants to look at web-claude with you", ms=20000)
        P.check("bob reads carol's words first, with Share it and Not now",
                "can we look at your retry.py change together?" in P.text("bob") and "Share" in fp.buttons(P, "bob")
                and "Not now" in fp.buttons(P, "bob"), P.text("bob")[:800])
        P.shot("bob", "lookask-host")
        P.click("bob", "Share")
        code = ps.until(lambda: (lambda m: m.group(1).replace(" ", "") if m else None)(
            re.search(r"(?:Type|Enter) ((?:[A-Z0-9] ?){4}) in", P.text("bob"))), 15)
        P.check("bob: Huddle's window asks before carol may watch", bool(code))
        w = P.answer_window("bob", code, False)
        P.check("the window names carol and the session", "carol" in w and "web-claude" in w, w)
        P.check("carol can join now", ps.until(lambda: "Join" in fp.buttons(P, "carol") or None, 30) is not None,
                fp.buttons(P, "carol"))
        looks(P, "carol", "shared", seen)
        way = P.do("carol", "eval", js=WAY)
        P.check("where bob says yes the two strands meet", way is None or way["gap"] <= 2, way)
        for tag, L in seen.items():
            P.check(f"at {tag} the drawing stands still from before the ask until she may join, and the box is whole",
                    all(x["shown"] and x["at"] is not None and not x["cut"] for _, x in L)
                    and len({(x["y"], x["at"]) for _, x in L}) == 1, L)
        logs = "".join(open(os.path.join(P.hh(w_), f)).read() for w_ in ("bob", "carol") for f in os.listdir(P.hh(w_))
                       if f.endswith(".log"))
        P.check("no panic in the logs", "panicked" not in logs)
        P.check("no words of the ask in the logs", "retry.py change together" not in logs)
    finally:
        P.finish()
    sys.exit(0 if all(ok for _, ok in P.results) else 1)


if __name__ == "__main__":
    main()
