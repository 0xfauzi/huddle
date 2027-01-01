#!/usr/bin/env python3
"""What was answered waits nowhere any more (about a minute): alice hosts a live session, bob asks to get into it in every
way the page has, and she answers once. Nothing he asked may go on standing on her page after that.

    build && clean python3 tests/e2e/told_over.py

- twice: bob asks to look at it and asks to join it; one answer (Let bob join) is the answer to both.
- already: let in, he asks once more to join (the press came late): that is no message she must still read.
- words: he opens the twelve words; they were compared, so nothing waits for her.
- back: she takes the right back, he asks both ways again, and the session ends: nothing of it waits.
- left: bob leaves the session himself: that he may go back in is on its row, and waits nowhere.
"""
import json, os, re, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S
from page_story import Step, team_cli, until, checkout
from page_messages import api

# what waits for the person, as the page is told of it: what Huddle keeps, and the room's knocks; and the tab's count
WAITS = ("(()=>{const t=HUD.told,r=HUD.room?.told?.()||[];return{w:[...t.waits,...r].map(x=>x.kind+': '+x.title),"
         "pill:document.getElementById('waits')?.hidden?null:document.getElementById('waits')?.innerText,"
         "tab:document.title}})()")


def waits(P, who):
    return P.do(who, "eval", js=WAITS)


def nothing(P, name, who="alice", sec=12):
    ok = until(lambda: (lambda w: w if not w["w"] and not w["pill"] and w["tab"] == "Huddle" else None)(waits(P, who)), sec)
    P.check(name, ok is not None, waits(P, who))


def asks(P, sid, how):
    """bob asks, as his page's two ways in do: Ask to look (the room) and Ask to join (a message with the session)."""
    if "look" in how:
        r = api(P, "bob", f"together({json.dumps({'act': 'look', 'host': 'alice', 'session': sid, 'words': 'a minute?'})})")
        if not r.get("ok"):
            raise Step(f"bob could not ask to look: {r}")
    if "join" in how:
        P.do("bob", "eval", js="HUD.screens.write.sendToPerson('alice','Can I join api-claude?',"
                               f"{{session:{json.dumps(sid)},ask:true}}).then(()=>1)")


def main():
    P = S.Part("toldover", {"alice": "mbp", "bob": "xps"})
    try:
        team_cli(P)
        P.cli("alice", "setup", "--no-service")
        code = checkout(P, "alice")
        P.cli("alice", "project", "create", "api", "--repo", "acme/api")
        P.cli("alice", "project", "add", "api", "bob")
        if not until(lambda: "api" in P.cli("bob", "project"), 30):
            raise Step("bob is not in api")
        P.open_huddle("alice")
        P.click("alice", "Start a session", ms=30000)
        P.click("alice", "a folder")
        P.fill("alice", "Another folder, as its full path", code)
        P.click("alice", "Check it")
        P.click("alice", "Start in ~/code/api")
        P.confirm("alice")
        P.see("alice", "You drive", ms=30000)
        P.open_huddle("bob")
        sid = until(lambda: P.do("bob", "eval", js="(HUD.core.view()?.sessions||[]).find(s=>s.person==='alice'&&!s.end)?.id||null"), 30)
        P.click("bob", "Project")

        # ---- twice ----
        asks(P, sid, "look join")
        both = until(lambda: (lambda w: w if len(w["w"]) >= 2 else None)(waits(P, "alice")), 20)
        P.check("bob's two asks both reach alice", both is not None, waits(P, "alice"))
        P.shot("alice", "toldover-two")
        r = api(P, "alice", f"grant('bob','watch-full','api',60,{json.dumps(sid)})")
        if not r.get("confirm"):
            raise Step(f"alice: no window for letting bob in: {r}")
        P.answer_window("alice", r["confirm"]["code"] if isinstance(r["confirm"], dict) else r["confirm"])
        nothing(P, "one answer answers both: nothing of bob's waits on alice's page")
        P.shot("alice", "toldover-answered")
        P.see("bob", "Join", ms=20000)

        # ---- left ----
        r = api(P, "bob", "joinSession('alice','api-claude')")
        nothing(P, "in it, nothing waits for bob", who="bob")
        api(P, "bob", f"act({json.dumps(sid)},{{act:'leave'}})")
        until(lambda: not P.do("bob", "eval", js=f"HUD.core.live({json.dumps(sid)})&&!HUD.guestLeft({json.dumps(sid)})") or None, 15)
        time.sleep(3)
        nothing(P, "bob left it himself: that he could go back in is no news that waits for him", who="bob")

        # ---- already ----
        asks(P, sid, "join")
        time.sleep(4)
        nothing(P, "let in already, a second ask to join is no message to read")
        P.do("bob", "eval", js="HUD.screens.write.sendToPerson('alice','Can I join api-claude? Only after lunch though',"
                               f"{{session:{json.dumps(sid)},ask:true}}).then(()=>1)")
        P.check("... one with words of his own still waits to be read",
                until(lambda: any("bob wrote to you" in x for x in waits(P, "alice")["w"]) or None, 15) is not None,
                waits(P, "alice"))
        api(P, "alice", "seen(HUD.told.waits.find(x=>x.kind==='message').key.slice(6))")
        nothing(P, "... until she says she saw it")

        # ---- words ----
        P.do("bob", "eval", js="HUD.screens.write.sendToPerson('alice','bob opened the twelve words to compare with you.',"
                               f"{{session:{json.dumps(sid)},check:true}}).then(()=>1)")
        time.sleep(4)
        nothing(P, "the twelve words bob opened ask nothing of her: they were compared")

        # ---- back ----
        out = P.in_terminal("alice", "revoke", "--all")
        gone = until(lambda: not any(x.get("grantee") == "bob" for x in json.loads(P.cli("alice", "grants", "--json"))) or None, 10)
        if not gone:
            raise Step(f"alice could not take the right back: {out}\n{P.cli('alice', 'grants', '--json')}")
        time.sleep(11)  # (one ask in ten seconds to the same person)
        asks(P, sid, "look join")
        both = until(lambda: (lambda w: w if len(w["w"]) >= 2 else None)(waits(P, "alice")), 20)
        P.check("the right taken back, his asks wait for her again", both is not None, waits(P, "alice"))
        r = api(P, "alice", f"act({json.dumps(sid)},{{act:'end'}})")
        P.check("alice ends the session", until(lambda: P.do("alice", "eval", js="!!(HUD.core.view()?.sessions||[])"
                f".find(s=>s.id==={json.dumps(sid)})?.end") or None, 20) is not None, r)
        nothing(P, "the session ended: no ask about it waits on her page", sec=20)
        P.shot("alice", "toldover-ended")
        nothing(P, "... nor anything on bob's", who="bob", sec=20)
        rep = P.cli("alice", "doctor")
        told = rep[rep.index("What waited for you here"):] if "What waited for you here" in rep else ""
        P.check("huddle doctor says what waited, from whom and for how long, and none of its words",
                "now: 0 waiting" in told and "from bob, until" in told and "a minute?" not in rep and "Only after lunch" not in rep,
                told or rep[-600:])
        logs = "".join(open(os.path.join(P.hh(w), f)).read() for w in ("alice", "bob") for f in os.listdir(P.hh(w)) if f.endswith(".log"))
        P.check("no panic in the logs", "panicked" not in logs)
    finally:
        P.finish()
    sys.exit(0 if all(ok for _, ok in P.results) else 1)


if __name__ == "__main__":
    main()
