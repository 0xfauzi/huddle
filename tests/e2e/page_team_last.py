"""The team lane's moments, as pictures beside the agreed drawings (moments 1, 3, 6; the team page; held mail):
    build && python3 tests/e2e/page_team_last.py [one|three|six|team]
Each part brings two Huddles into the moment's state and takes pictures at 1440 light, 1440 dark and 720."""
import json
import os, os, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_back_live as L
import page_day as pd
import page_rights
import page_story as S
from page_story import until


def three_ways(P, who, what):
    P.do(who, "size", width=1440, height=900)
    time.sleep(1)
    P.shot(who, what)
    for name, width, dark in (("dark", 1440, True), ("720", 720, False)):
        P.do(who, "size", width=width, height=900)
        P.do(who, "dark", dark=dark)
        time.sleep(1)
        P.shot(who, f"{what}-{name}")
    P.do(who, "dark", dark=False)
    P.do(who, "size", width=1440, height=900)
    time.sleep(.5)


def one_six():
    """1: bob, in web-bob, asks alice in; alice, in her own live session, reads the knock. 6: bob's Claude asks alice."""
    P = S.Part("tl-one", {"alice": "mbp", "bob": "xps"})
    m = None
    try:
        L.live_pair(P, join=False)
        cb = L.checkout(P, "bob")
        page_rights.session(P, "bob", "web-bob", cb, "Why does test_retry.py take so long when every call fails?")
        P.open_huddle("bob")
        time.sleep(3)
        # bob's own live session, as alice started hers
        P.click("bob", "Start session", ms=30000)
        time.sleep(1)
        if "Start in ~/code/api" in P.text("bob"):
            P.click("bob", "Start in ~/code/api")
        P.confirm("bob")
        P.see("bob", "You drive", ms=60000)
        P.click("bob", "Open")
        L.send(P, "bob", "Why does test_retry.py take so long when every call fails?")
        P.see("bob", "fake reply to:", ms=30000)
        P.click("bob", "Ask someone in", ms=15000)
        P.fill("bob", "Note (shown to them first)", "the last retry calls twice, why?")
        P.click("bob", "Ask alice")
        time.sleep(2)
        if P.code_shown("bob", ms=4000):
            P.confirm("bob")
        P.see("alice", "asks you to look at", ms=30000)
        time.sleep(1.5)
        three_ways(P, "alice", "m1-alice")
        three_ways(P, "bob", "m1-bob")
        print("alice text:", P.text("alice")[:1500], flush=True)

        class W:
            env, bg = P.env, []
        P.click("alice", "Not now", within="asks you to look at", ms=10000)
        time.sleep(1)
        sid = L.ev(P, "bob", "(HUD.core.view().sessions.find(s=>s.mine&&s.live&&!s.end)||{}).id") or "web-bob"
        print("bob's live session:", sid, flush=True)
        m = pd.mcp(W, "bob", sid, cb)
        m.call(7, "tools/call", {"name": "ask_person", "arguments": {
            "person": "alice", "question": "How many retries does the team allow at most?"}})
        P.see("bob", "wants to ask alice", ms=20000)
        time.sleep(1)
        P.shot("bob", "m6-bob-sends")
        P.click("bob", "Send to alice")
        P.see("alice", "is asking you (on behalf of bob)", ms=20000)
        time.sleep(1.5)
        three_ways(P, "alice", "m6-alice")
        print("asked:", L.ev(P, "bob", "JSON.stringify({asked:(HUD.room.strip||{}).asked,cur:HUD.room.cur})"), flush=True)
        three_ways(P, "bob", "m6-bob")
        P.do("alice", "eval", js="HUD.nav.place('team')")
        time.sleep(2)
        three_ways(P, "alice", "team-alice")
        P.do("bob", "eval", js="HUD.nav.place('team')")
        time.sleep(2)
        three_ways(P, "bob", "team-bob")
    except S.Step as e:
        P.check("the part ran to its end", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        if m:
            m.kill()
        P.finish()
    return P


def three():
    """3: bob follows alice's live session, suggests; alice sends it with his words."""
    P = S.Part("tl-three", {"alice": "mbp", "bob": "xps"})
    try:
        L.live_pair(P, drive=False)
        L.send(P, "bob", "Fix line 11 so it re-raises the last error instead of calling again", suggest=True)
        time.sleep(1.5)
        three_ways(P, "alice", "m3-alice-offered")
        P.click("alice", "Send bob\u2019s suggestion to Claude", within="Fix line 11", ms=20000)
        P.see("bob", "fake reply to:", ms=30000)
        time.sleep(2)
        three_ways(P, "alice", "m3-alice")
        three_ways(P, "bob", "m3-bob")
        # a guest's decision, written down
        P.click("bob", "Record a decision", ms=10000)
        time.sleep(.5)
        L.ev(P, "bob", "(()=>{const t=document.querySelector('#todo textarea,#todo input[type=text]');if(t){t.focus();t.value='We keep fetch() as it is today';t.dispatchEvent(new Event('input',{bubbles:true}))}})()")
        time.sleep(.5)
        three_ways(P, "bob", "decide-form-bob")
        L.ev(P, "bob", "(()=>{const t=document.querySelector('#todo textarea,#todo input[type=text]');t&&t.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}))})()")
        time.sleep(3)
        three_ways(P, "bob", "decided-bob")
        three_ways(P, "alice", "decided-alice")
        # the header's line for an answer, as an answer of an hour ago reads (put in the page's own list of what waits)
        L.ev(P, "alice", "HUD.nav.place('team')")
        time.sleep(1.5)
        L.ev(P, "alice", "(()=>{HUD.told.waits.push({kind:'message',key:'shown:zz',from:'bob',title:'bob answered you',body:'later',at:Date.now()-3600e3,go:'team'});HUD.told.pill()})()")
        time.sleep(.3)
        P.shot("alice", "header-answer")
        print("header:", L.ev(P, "alice", "document.getElementById('waits').innerText"), flush=True)
    except S.Step as e:
        P.check("the part ran to its end", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def rec():
    """The record: one suggestion sent as written, one sent changed, one set aside with why, one left open; a
    decision; the session ends and both read the record."""
    P = S.Part("tl-rec", {"alice": "mbp", "bob": "xps"})
    try:
        L.live_pair(P, drive=False)
        L.send(P, "bob", "Fix line 11 so it re-raises the last error", suggest=True)
        P.click("alice", "Send bob\u2019s suggestion to Claude", within="Fix line 11", ms=20000)
        P.see("bob", "fake reply to:", ms=30000)
        time.sleep(1.5)
        L.send(P, "bob", "Add a test for three failures", suggest=True)
        P.click("alice", "Add to my prompt", within="three failures", ms=20000)
        time.sleep(.5)
        # typed on after bob's words (a fill would empty the box first, and an empty box forgets whose words it held)
        L.ev(P, "alice", "(()=>{const t=document.querySelector('#msg');t.focus();t.value=t.value.replace(/\\s+$/,'')+' and one for none';t.dispatchEvent(new Event('input',{bubbles:true}))})()")
        P.click("alice", "Send to Claude")
        time.sleep(4)
        L.send(P, "bob", "Also log each retry", suggest=True)
        P.see("alice", "log each retry", ms=20000)
        P.click("alice", "Decline bob\u2019s suggestion", ms=20000)
        P.fill("alice", "Reason (shown to bob)", "it can wait until the fix lands")
        P.click("alice", "Decline")
        time.sleep(1.5)
        L.send(P, "bob", "Should retry log each failure?", suggest=True)
        time.sleep(1.5)
        P.click("alice", "Record a decision", ms=10000)
        time.sleep(.5)
        L.ev(P, "alice", "(()=>{const t=document.querySelector('#todo textarea');if(t){t.focus();t.value='No change to fetch() today';t.dispatchEvent(new Event('input',{bubbles:true}))}})()")
        L.ev(P, "alice", "(()=>{const t=document.querySelector('#todo textarea');t&&t.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}))})()")
        time.sleep(2)
        P.click("alice", "End session", ms=10000)
        P.click("alice", "End session", within="End this live session?", ms=10000)
        time.sleep(3)
        P.click("alice", "View summary", ms=20000)
        time.sleep(1.5)
        print("alice record:", L.ev(P, "alice", "(document.querySelector('.rec9')||{}).innerText"), flush=True)
        three_ways(P, "alice", "record-alice")
        try:
            P.click("bob", "View summary", ms=15000)
            time.sleep(1.5)
            print("bob record:", L.ev(P, "bob", "(document.querySelector('.rec9')||{}).innerText"), flush=True)
            three_ways(P, "bob", "record-bob")
        except S.Step as e:
            P.shot("bob", "record-bob-none")
            print("bob has no record button:", e, flush=True)
    except S.Step as e:
        P.check("the part ran to its end", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def fine():
    """fine: bob drives alice's live session; a request waits for alice; bob tells her it is fine, with a word, then
    to deny another; alice answers; the record says who allowed what, with bob's word."""
    P = S.Part("tl-fine", {"alice": "mbp", "bob": "xps"})
    try:
        L.live_pair(P, drive=False)
        P.click("alice", "Let drive", ms=30000)
        P.confirm("alice")
        P.take_wheel("bob")
        time.sleep(1)
        L.send(P, "bob", "Clear the caches\nRUN: rm -rf .pytest_cache __pycache__")
        P.see("bob", "alice answers on alice\u2019s computer", ms=30000)
        P.see("alice", "Wants to run", ms=30000)
        time.sleep(1)
        three_ways(P, "bob", "fine-bob-waits")
        three_ways(P, "alice", "fine-alice-waits")
        P.fill("bob", "Optional note for alice", "caches only")
        P.click("bob", "Tell alice it\u2019s fine")
        P.see("alice", "bob says: fine", ms=20000)
        time.sleep(1)
        three_ways(P, "bob", "fine-bob-said")
        three_ways(P, "alice", "fine-alice-heard")
        time.sleep(1)
        P.click("alice", "Allow once")
        time.sleep(4)
        L.send(P, "bob", "Push it\nRUN: git push origin main")
        P.see("bob", "alice answers on alice\u2019s computer", ms=30000)
        P.fill("bob", "Optional note for alice", "not to main, we agreed")
        P.click("bob", "Tell alice to deny")
        P.see("alice", "bob says: deny it", ms=20000)
        time.sleep(1)
        three_ways(P, "alice", "deny-alice-heard")
        three_ways(P, "bob", "deny-bob-said")
        time.sleep(1)
        P.click("alice", "Deny")
        time.sleep(4)
        P.click("alice", "End session", ms=10000)
        P.click("alice", "End session", within="End this live session?", ms=10000)
        time.sleep(3)
        P.click("alice", "View summary", ms=20000)
        time.sleep(1.5)
        print("alice record:", L.ev(P, "alice", "(document.querySelector('.rec9')||{}).innerText"), flush=True)
        three_ways(P, "alice", "fine-record-alice")
        try:
            P.click("bob", "View summary", ms=15000)
            time.sleep(1.5)
            print("bob record:", L.ev(P, "bob", "(document.querySelector('.rec9')||{}).innerText"), flush=True)
            three_ways(P, "bob", "fine-record-bob")
        except S.Step as e:
            P.shot("bob", "fine-record-bob-none")
            print("bob has no record button:", e, flush=True)
    except S.Step as e:
        P.check("the part ran to its end", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def out():
    """bob's message waits, held for alice; alice takes bob out of the team; her page says what is left to do, and
    her Huddle refuses to pass the message on, whatever asks it to."""
    import page_sessions as PS
    P = S.Part("tl-out", {"alice": "mbp", "bob": "xps"})
    try:
        S.team_cli(P)
        code = S.checkout(P, "alice")
        PS.project_cli(P, code)
        cx = PS.Codex(P, "alice", code)
        cx.start()
        cx.prompt("Add a test for a()")
        P.open_huddle("alice")
        P.click("alice", "Team")
        P.click("alice", "This machine")
        P.see("alice", "Messages from teammates\u2019 agents to yours")
        P.cli("bob", "send", "alice/api-codex", "Can I take the tests?", "--from", "bob/terminal")
        until(lambda: "Can I take the tests?" in P.cli("alice", "held"), 20)
        P.click("alice", "Project")
        P.see("alice", "Can I take the tests?", ms=30000)
        three_ways(P, "alice", "out-before")
        P.in_terminal("alice", "remove", "bob")
        until(lambda: "bob" not in P.cli("alice", "team").split("\n", 3)[-1][:400] or "removed" in P.cli("alice", "team"), 20)
        time.sleep(3)
        time.sleep(17)  # the page reads who is out at most every 15 s
        print("team:", P.cli("alice", "team"), flush=True)
        P.check("the Project page says bob is out of the team at his held message (page.js, the session lane's)",
                "is no longer in the team" in P.text("alice"), P.text("alice")[:900])
        three_ways(P, "alice", "out-after")
        P.do("alice", "eval", js="HUD.nav.place('team')")
        time.sleep(2)
        three_ways(P, "alice", "out-team")
        held = L.api(P, "alice", "heldList()")
        print("held:", held, flush=True)
        ids = [m.get("id") for m in (held or {}).get("held", held if isinstance(held, list) else [])] if held else []
        r1 = L.api(P, "alice", "held(true,[])")
        print("pass all:", r1, flush=True)
        P.check("Huddle refuses to pass on every held message when its sender is out of the team",
                "no longer in the team" in str(r1) and "confirm" not in str(r1), r1)
        r2 = L.api(P, "alice", "held(true,%s)" % json.dumps(ids))
        print("pass named:", r2, flush=True)
        P.check("Huddle refuses to pass on the named message of someone out of the team",
                "no longer in the team" in str(r2) and "confirm" not in str(r2), r2)
        r3 = L.api(P, "alice", "viewAct({act:'held',id:%s,pass:true})" % json.dumps(ids[0] if ids else ""))
        print("pass one (view):", r3, flush=True)
        P.check("Huddle refuses it from the page's own button too, before any window", "no longer in the team" in str(r3) and "ticket" not in str(r3), r3)
        r4 = P.in_terminal("alice", "approve", ids[0] if ids else "x", refused=True)
        print("approve (cli):", r4, flush=True)
        P.check("Huddle refuses it from the command line too", "no longer in the team" in r4, r4)
        out_cli = P.cli("alice", "held")
        print("held after:", out_cli, flush=True)
        P.check("the message is still held, not given", "Can I take the tests?" in out_cli, out_cli)
    except S.Step as e:
        P.check("the part ran to its end", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def ask():
    """bob asks to join alice's live session; alice compares words with him first. After the comparison the ask still
    waits, on Team and in the header, and alice lands on it."""
    P = S.Part("tl-ask", {"alice": "mbp", "bob": "xps"})
    try:
        link = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json"))["link"]
        P.cli("bob", "join", link, "--as", "bob", "--no-setup")
        until(lambda: "bob" in P.cli("alice", "team"), 30)
        P.cli("alice", "setup", "--no-service")
        code = L.checkout(P, "alice")
        P.cli("alice", "project", "create", "api", "--repo", "acme/api")
        P.cli("alice", "project", "add", "api", "bob")
        until(lambda: "api" in P.cli("bob", "project"), 30)
        P.open_huddle("alice")
        P.click("alice", "Start a session", ms=30000)
        P.click("alice", "a folder")
        P.fill("alice", "Another folder, as its full path", code)
        P.click("alice", "Check it")
        P.click("alice", "Start in ~/code/api")
        P.confirm("alice")
        P.see("alice", "You drive", ms=60000)
        P.open_huddle("bob")
        time.sleep(3)
        until(lambda: "api-claude" in (L.ev(P, "bob", "JSON.stringify((HUD.core.view()?.sessions||[]).map(s=>s.label))") or ""), 30)
        L.ev(P, "bob", "(()=>{const s=HUD.core.view().sessions.find(s=>s.label==='api-claude');HUD.nav.project('api');setTimeout(()=>HUD.core.openSide({talk:s.id,ask:1}),800)})()")
        time.sleep(2)
        time.sleep(1.5)
        P.shot("bob", "ask-form")
        print("bob form:", P.text("bob")[-900:], flush=True)
        time.sleep(1)
        if P.code_shown("bob", ms=4000):
            P.confirm("bob")
        P.see("alice", "asks to join", ms=30000)
        P.do("alice", "eval", js="HUD.nav.place('team')")
        time.sleep(2)
        three_ways(P, "alice", "ask-before")
        L.ev(P, "alice", "document.querySelector('#p9 [data-k=\"nm:bob\"]')?.click()")
        time.sleep(1.5)
        L.ev(P, "alice", "[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Compare words')?.click()")
        time.sleep(2)
        P.shot("alice", "ask-compare-open")
        try:
            P.click("alice", "Words match", ms=10000)
            P.confirm("alice")
        except Exception as e:
            print("no confirm window:", repr(e)[:200], flush=True)
        P.shot("alice", "ask-compare")
        out = P.in_terminal("bob", "verify", "alice")
        print("bob verify:", out[-300:], flush=True)
        until(lambda: "compared" in P.text("alice").lower() and "Verify" not in P.text("alice"), 30)
        time.sleep(3)
        three_ways(P, "alice", "ask-after")
        t = P.text("alice")
        print("alice after:", t[:1500], flush=True)
        P.check("after the comparison bob's ask still waits on alice's page", "asks to join" in t or "Can I join" in t, t[:1500])
        waits = L.ev(P, "alice", "JSON.stringify((HUD.told?.waits||[]).filter(t=>t.kind==='asks').map(t=>t.key))")
        print("asks waiting:", waits, flush=True)
        P.check("the ask is still among what waits for alice", waits not in (None, "[]"), waits)
    except S.Step as e:
        P.check("the part ran to its end", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def r4():
    """Round 4: turns and allowed in the record against the timeline (alice's own turn, bob's driven turn, a turn
    of a given message, one command allowed in alice's turn and one in bob's), and the header line with a long and a
    short message."""
    P = S.Part("tl-r4", {"alice": "mbp", "bob": "xps"})
    try:
        L.live_pair(P, drive=False)
        L.send(P, "alice", "Look at the sources\nRUN: ls src")
        P.see("alice", "Wants to run", ms=30000)
        for _ in range(3):
            time.sleep(2)
            if "Allow once" not in P.text("alice"):
                break
            print("alice presses Allow once", flush=True)
            P.click("alice", "Allow once")
            time.sleep(1.5)
            if P.code_shown("alice", ms=3000):
                P.confirm("alice")
        print("after allow:", P.text("alice")[:600].replace("\n", " | "), flush=True)
        time.sleep(2)
        P.click("alice", "Let drive", ms=30000)
        P.confirm("alice")
        P.take_wheel("bob")
        time.sleep(1)
        L.send(P, "bob", "Look at the tests\nRUN: ls tests")
        P.see("alice", "Wants to run", ms=30000)
        for _ in range(3):
            time.sleep(2)
            if "Allow once" not in P.text("alice"):
                break
            print("alice presses Allow once", flush=True)
            P.click("alice", "Allow once")
            time.sleep(1.5)
            if P.code_shown("alice", ms=3000):
                P.confirm("alice")
        print("after allow:", P.text("alice")[:600].replace("\n", " | "), flush=True)
        time.sleep(2)
        three_ways(P, "alice", "r4-after-bob")
        # a message to alice's Claude Code, from bob's terminal
        out = P.cli("bob", "send", "alice/api-claude", "Please print the version", "--from", "bob/terminal")
        print("send to agent:", out[-300:], flush=True)
        time.sleep(4)
        print("held:", P.cli("alice", "held")[-600:], flush=True)
        P.do("alice", "eval", js="HUD.nav.place('team')")
        time.sleep(3)
        three_ways(P, "alice", "r4-given")
        try:
            P.click("alice", "Deliver to Claude Code", ms=8000)
            try:
                P.confirm("alice")
            except Exception as e:
                print("no window for giving:", repr(e)[:160], flush=True)
            time.sleep(5)
        except S.Step as e:
            print("no Give it button:", repr(e)[:200], flush=True)
        # the header line: a long message, then a short one, to alice
        P.cli("bob", "send", "alice", "I am stepping away for ten minutes to pick up the kids from school, back by half past, keep going without me", "--from", "bob/terminal")
        time.sleep(4)
        P.do("alice", "eval", js="HUD.nav.project('api')")
        time.sleep(2)
        three_ways(P, "alice", "r4-header-long")
        print("header long:", L.ev(P, "alice", "(document.getElementById('waits')||{}).innerText"), flush=True)
        P.cli("bob", "send", "alice", "Back", "--from", "bob/terminal")
        time.sleep(4)
        three_ways(P, "alice", "r4-header-short")
        print("header short:", L.ev(P, "alice", "(document.getElementById('waits')||{}).innerText"), flush=True)
        P.do("alice", "eval", js="HUD.nav.session&&HUD.nav.session(HUD.core.view().sessions.find(s=>s.label==='api-claude').id)")
        time.sleep(2)
        print("alice timeline:", P.text("alice")[:2500], flush=True)
        P.shot("alice", "r4-timeline")
        P.click("alice", "End session", ms=10000)
        P.click("alice", "End session", within="End this live session?", ms=10000)
        time.sleep(3)
        P.click("alice", "View summary", ms=20000)
        time.sleep(1.5)
        print("alice record:", L.ev(P, "alice", "(document.querySelector('.rec9')||{}).innerText"), flush=True)
        three_ways(P, "alice", "r4-record-alice")
        try:
            P.click("bob", "View summary", ms=15000)
            time.sleep(1.5)
            print("bob record:", L.ev(P, "bob", "(document.querySelector('.rec9')||{}).innerText"), flush=True)
            three_ways(P, "bob", "r4-record-bob")
        except S.Step as e:
            P.shot("bob", "r4-record-bob-none")
            print("bob has no record button:", e, flush=True)
    except S.Step as e:
        P.check("the part ran to its end", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def r4b():
    """Round 4: alice's Huddle killed and started again while bob is in her session, then bob joins again: Team on
    both after each."""
    P = S.Part("tl-r4b", {"alice": "mbp", "bob": "xps"})
    try:
        L.live_pair(P, drive=False)
        P.do("alice", "eval", js="HUD.nav.place('team')")
        P.do("bob", "eval", js="HUD.nav.place('team')")
        time.sleep(3)
        print("bob team before:", P.text("bob")[:700], flush=True)
        three_ways(P, "bob", "r4b-before")
        pid = P.pid("alice")
        os.kill(pid, 9)
        time.sleep(3)
        P.open_huddle("alice")
        time.sleep(8)
        for w in ("alice", "bob"):
            P.do(w, "eval", js="HUD.nav.place('team')")
        time.sleep(17)
        ta, tb = P.text("alice"), P.text("bob")
        print("alice team after restart:", ta[:900], flush=True)
        print("bob team after restart:", tb[:900], flush=True)
        three_ways(P, "alice", "r4b-restart-alice")
        three_ways(P, "bob", "r4b-restart-bob")
        P.check("after alice's restart bob's page does not say he is in api-claude with her",
                "is in api-claude with you" not in tb and "in api-claude with you" not in tb, tb[:900])
        P.check("after alice's restart alice's page does not say bob is in api-claude with her",
                "bob is in api-claude with you" not in ta, ta[:900])
        try:
            P.click("bob", "Join", ms=20000)
            time.sleep(6)
            for w in ("alice", "bob"):
                P.do(w, "eval", js="HUD.nav.place('team')")
            time.sleep(4)
            ta, tb = P.text("alice"), P.text("bob")
            print("alice team after join:", ta[:900], flush=True)
            print("bob team after join:", tb[:900], flush=True)
            three_ways(P, "alice", "r4b-rejoin-alice")
            three_ways(P, "bob", "r4b-rejoin-bob")
        except S.Step as e:
            print("bob has no Join:", repr(e)[:300], flush=True)
            three_ways(P, "bob", "r4b-nojoin-bob")
    except S.Step as e:
        P.check("the part ran to its end", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def r4c():
    """Round 4: bob leaves alice's live session and joins it again a minute later: "since" is the second join."""
    P = S.Part("tl-r4c", {"alice": "mbp", "bob": "xps"})
    try:
        L.live_pair(P, drive=False)
        P.click("bob", "Leave", ms=15000)
        time.sleep(66)
        P.do("bob", "eval", js="HUD.nav.place('team')")
        time.sleep(2)
        P.click("bob", "Join", ms=30000)
        joined = time.strftime("%H:%M")
        time.sleep(6)
        for w in ("alice", "bob"):
            P.do(w, "eval", js="HUD.nav.place('team')")
        time.sleep(4)
        ta, tb = P.text("alice"), P.text("bob")
        print("joined again at", joined, flush=True)
        print("alice team:", ta[:900], flush=True)
        print("bob team:", tb[:900], flush=True)
        three_ways(P, "alice", "r4c-alice")
        three_ways(P, "bob", "r4c-bob")
        L.ev(P, "alice", "document.querySelector('#p9 [data-k=\"nm:bob\"]')?.click()")
        time.sleep(1.5)
        tp = P.text("alice")
        print("alice's panel of bob:", tp[:1500], flush=True)
        P.shot("alice", "r4c-alice-panel")
        P.check("alice's page says bob is in it since his second join", "since " + joined in ta + tp, (ta + tp)[:1500])
    except S.Step as e:
        P.check("the part ran to its end", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def r4d():
    """Round 4: an agent's mailbox with two messages, on This computer (with Health), light, dark and 720."""
    P = S.Part("tl-r4d", {"alice": "mbp", "bob": "xps"})
    try:
        S.team_cli(P)
        # A teammate writes to one's own mailboxes only with a project in common.
        P.in_terminal("alice", "project", "create", "web", "--repo", "acme/web")
        P.in_terminal("alice", "project", "add", "web", "bob")
        P.cli("alice", "listen", "--as", "reviewer", "--wait", "3")
        for t in ("Please look at the retry change before lunch", "And the second test too"):
            def sent(t=t):
                try:
                    o = P.cli("bob", "send", "alice/reviewer", t, "--from", "bob/terminal")
                except Exception as e:
                    o = str(e)
                print("send:", o[-200:], flush=True)
                return "Error" not in o and "failed" not in o
            if not until(sent, 40):
                P.cli("alice", "listen", "--as", "reviewer", "--wait", "3")
        time.sleep(3)
        print("held:", P.cli("alice", "held")[-500:], flush=True)
        print("mailbox:", P.cli("alice", "mailbox")[-500:], flush=True)
        P.open_huddle("alice")
        time.sleep(2)
        P.do("alice", "eval", js="HUD.nav.place('team')")
        time.sleep(2)
        P.click("alice", "This machine", ms=15000)
        time.sleep(3)
        print("this computer:", P.text("alice")[:3000], flush=True)
        three_ways(P, "alice", "r4d-computer")
        P.click("alice", "Network, storage & leaving")
        P.click("alice", "Local mailboxes")
        time.sleep(1)
        three_ways(P, "alice", "r4d-boxes")
    except S.Step as e:
        P.check("the part ran to its end", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


if __name__ == "__main__":
    want = sys.argv[1:] or ["one", "three"]
    ok = True
    for w in want:
        P = {"one": one_six, "three": three, "rec": rec, "fine": fine, "out": out, "ask": ask, "r4": r4, "r4b": r4b, "r4c": r4c, "r4d": r4d}[w]()
        ok = ok and all(o for _, o in P.results)
    sys.exit(0 if ok else 1)
