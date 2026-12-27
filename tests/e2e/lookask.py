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
        open_bobs(P, "carol")
        P.check("carol: Ask to look where she cannot join yet", "Ask bob to look at web-claude with you" in fp.buttons(P, "carol"),
                fp.buttons(P, "carol"))
        P.shot("carol", "lookask-before")
        P.click("carol", "Ask bob to look at web-claude with you")
        P.fill("carol", "Why (bob reads it first)", "can we look at your retry.py change together?")
        P.shot("carol", "lookask-form")
        P.click("carol", "Ask bob")
        P.see("carol", "Asked bob to let you look at web-claude", ms=15000)
        P.shot("carol", "lookask-asked")
        P.open_huddle("bob")
        P.see("bob", "carol asks to look at web-claude with you", ms=20000)
        P.check("bob reads carol's words first, with Share it and Not now",
                "can we look at your retry.py change together?" in P.text("bob") and "Share it" in fp.buttons(P, "bob")
                and "Not now" in fp.buttons(P, "bob"), P.text("bob")[:800])
        P.shot("bob", "lookask-host")
        P.click("bob", "Share it")
        code = ps.until(lambda: (lambda m: m.group(1).replace(" ", "") if m else None)(
            re.search(r"Type ((?:[A-Z0-9] ?){4}) into", P.text("bob"))), 15)
        P.check("bob: Huddle's window asks before carol may watch", bool(code))
        w = P.answer_window("bob", code, False)
        P.check("the window names carol and the session", "carol" in w and "web-claude" in w, w)
        P.check("carol can join now", ps.until(lambda: "Join" in fp.buttons(P, "carol") or None, 30) is not None,
                fp.buttons(P, "carol"))
        P.shot("carol", "lookask-shared")
        logs = "".join(open(os.path.join(P.hh(w_), f)).read() for w_ in ("bob", "carol") for f in os.listdir(P.hh(w_))
                       if f.endswith(".log"))
        P.check("no panic in the logs", "panicked" not in logs)
        P.check("no words of the ask in the logs", "retry.py change together" not in logs)
    finally:
        P.finish()
    sys.exit(0 if all(ok for _, ok in P.results) else 1)


if __name__ == "__main__":
    main()
