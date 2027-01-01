"""One person writes to another: against real daemons, as two people use their pages. alice (mbp, and in part `two`
also air) and bob (xps), each with a HOME and HUDDLE_HOME of their own, in a team with no project in common and no
agents running unless a part says so. Agents' sessions are Huddle's MCP server beside a session id, as Claude Code runs
it (page_messages.Agent). Uses Part from page_story.py.

    build && clean python3 tests/e2e/page_p2p.py [part ...]

Parts (side by side):
- person: bob writes to alice by her name with no project and no agent of hers running: it shows on her Huddle page
  (never refused, never held). Drawn on her page, bob's page says it is shown there; she says she saw it: bob's page says so. She answers from her page: bob's page has her
  answer, and "You and alice" on his Team page has both sides. A third message she reads in the whole exchange is
  seen on both sides, with nothing to press, and her title counts it no more.
- two: alice has two computers. What bob writes reaches both, once; Seen on one is gone on the other, and bob's page
  says she saw it. Answered on one, it is gone on the other, whose exchange says on which computer she answered.
- agent: bob's agent writes to alice by name: her page says whose agent wrote it, from which session. Her answer goes
  back to that agent, which shares no project with her, and bob's exchange with alice holds both.
- away: both of alice's computers are off: bob's page says it waits on his computer. The first of hers back gets it.
- waits: what waits for alice is in sight wherever she is. On a session's page, a line in the header says bob wrote
  to her, and a press on it goes where it is answered; bob's page says it is shown there. A message from before her
  page's day still waits (chosen by not seen, never by its day).
"""
import json, os, re, shutil, subprocess, sys, threading, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
from page_story import Step, team_cli, until
from page_messages import Agent, api, j


def between(P, who, person):
    return (api(P, who, "writeBetween(%s)" % j(person)) or {}).get("messages") or []


def team(P, who):
    """The Team tab, as a person presses it."""
    P.do(who, "eval", js="document.querySelector('[data-z=team]').click()")
    time.sleep(1.5)


def second_computer(P):
    """alice's second computer (air), let in with four words from her first."""
    out = P.cli("alice", "invite", "--me", "--code")
    code = next(iter(re.findall(r"\b[a-z]+(?:-[a-z]+){3}\b", out)), None) or next(
        iter(re.findall(r"\b[a-z]+(?:-[a-z]+){3}\b", P.in_terminal("alice", "invite", "--me", "--code"))), None)
    if not code:
        raise Step("alice's first computer gave no code for her second: " + out[-300:])
    out = P.in_terminal("alice2", "join", code, "--as", "alice", "--no-setup")
    until(lambda: "air" in P.cli("bob", "who"), 40)


def part_person():
    P = S.Part("p2p-person", {"alice": "mbp", "bob": "xps"})
    try:
        team_cli(P)
        out = P.cli("bob", "send", "alice", "Are you free at eight?")
        P.check("bob writes to alice by name, with no project and no agent of hers: it goes to her Huddle page",
                "Huddle page" in out and "no session" not in out, out)
        P.open_huddle("alice")
        P.see("alice", "bob wrote to you")
        P.check("opened, alice's page is on Team, where what bob wrote waits",
                P.do("alice", "eval", js="document.querySelector('[data-z=team]')?.getAttribute('aria-current')||''") != ""
                or "bob wrote to you" in P.text("alice"))
        P.check("alice's page shows what bob wrote, as from bob himself", "Are you free at eight?" in P.text("alice"))
        P.open_huddle("bob")
        shown = until(lambda: [m for m in between(P, "bob", "alice") if m.get("stage") == "shown"] or None, 20)
        P.check("bob's Huddle hears it is shown on alice's page, before she says she saw it", bool(shown),
                between(P, "bob", "alice"))
        team(P, "bob")
        P.click("bob", "alice")
        P.click("bob", "Add files to what you write to alice")
        P.see("bob", "now or when alice opens it")
        P.check("before bob writes, his page says it goes to alice's computer and shows when she opens Huddle", True)
        P.click("bob", "Close")
        P.click("alice", "Seen")
        seen = until(lambda: [m for m in between(P, "bob", "alice") if m.get("stage") == "seen"] or None, 20)
        P.check("bob's Huddle hears that alice saw it", bool(seen), between(P, "bob", "alice"))
        out = P.cli("bob", "send", "alice", "Second question: the retry branch, tonight?")
        P.open_huddle("alice")
        P.see("alice", "the retry branch")
        P.click("alice", "Answer")
        P.fill("alice", "What you write", "Yes, at eight.")
        P.do("alice", "press", key="Control+Enter")
        P.see("alice", "Answered at")
        P.open_huddle("bob")
        P.see("bob", "alice answered you")
        team(P, "bob")
        P.click("bob", "alice")
        P.see("bob", "You and alice")
        P.see("bob", "alice answered at", ms=20000)
        t = P.text("bob")
        P.check("bob's Team page keeps both sides as one exchange, with how far each went",
                all(x in t for x in ("You and alice", "Are you free at eight?", "Yes, at eight.", "alice answered at")),
                t[t.find("You and alice"):][:600])
        P.shot("bob", "exchange")
        # (last round) reading the whole exchange counts as seen, on both sides: no Seen to press
        P.cli("bob", "send", "alice", "Third: shall I bring the notes?")
        P.open_huddle("alice")
        P.see("alice", "bring the notes")
        team(P, "alice")
        P.click("alice", "bob")
        P.see("alice", "You and bob")
        # she reads down to its end (the exchange is the panel's last part; its heading shows before it has been read)
        until(lambda: P.do("alice", "eval", js="document.querySelectorAll('ol.mx9 li[data-m]').length") or None, 20)
        P.do("alice", "eval", js="[...document.querySelectorAll('ol.mx9 li[data-m]')].pop().scrollIntoView({block:'end'});1")
        seen = until(lambda: [m for m in between(P, "bob", "alice") if "bring the notes" in (m.get("text") or "")
                              and m.get("stage") == "seen"] or None, 20)
        P.check("alice reads the whole exchange with bob: bob's Huddle hears she saw his third message",
                bool(seen), between(P, "bob", "alice"))
        title = until(lambda: (lambda t: t if not t.startswith("(") else None)(
            P.do("alice", "eval", js="document.title")), 10)
        P.check("... and her page's title counts it no more", bool(title), P.do("alice", "eval", js="document.title"))
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def part_two():
    P = S.Part("p2p-two", {"alice": "mbp", "bob": "xps", "alice2": "air"})
    try:
        team_cli(P)
        second_computer(P)
        out = P.cli("bob", "send", "alice", "One for both of your computers.")
        P.check("written to alice once", out.count("\u2192 alice:") == 1 and "terminal" not in out, out)
        P.open_huddle("alice")
        P.open_huddle("alice2")
        P.open_huddle("bob")
        # (a page opened before the message came stays where it is, with the header's line of it)
        team(P, "alice")
        team(P, "alice2")
        P.see("alice", "One for both")
        P.see("alice2", "One for both")
        P.check("both of alice's computers show it", True)
        P.click("alice2", "Seen")
        gone = until(lambda: "One for both" not in P.text("alice") or None, 20)
        P.check("seen on air, it no longer waits on mbp", bool(gone), P.text("alice")[:500])
        seen = until(lambda: [m for m in between(P, "bob", "alice") if m.get("stage") == "seen"] or None, 20)
        P.check("bob's Huddle hears she saw it", bool(seen))
        # answered on mbp: gone on air, and air's exchange says when and on which computer
        P.cli("bob", "send", "alice", "And one to answer.")
        P.see("alice", "one to answer")
        P.see("alice2", "one to answer")
        P.click("alice", "Answer")
        P.fill("alice", "What you write", "Answered from mbp.")
        P.do("alice", "press", key="Control+Enter")
        P.see("alice", "Answered at")
        gone = until(lambda: "one to answer" not in P.text("alice2") or None, 30)
        P.check("answered on mbp, it no longer waits on air", bool(gone), P.text("alice2")[:500])
        P.click("alice2", "bob")
        P.see("alice2", "on mbp", ms=30000)
        P.check("air's exchange with bob says the answer was written on mbp", "Answered from mbp." in P.text("alice2"),
                P.text("alice2")[-800:])
        # read at a terminal on air (`huddle listen`): seen, so it waits on mbp's page no more, and bob hears it
        P.click("alice", "Team")
        P.cli("bob", "send", "alice", "One to read at a terminal.")
        P.see("alice", "read at a terminal")
        out = P.cli("alice2", "listen", "--as", "terminal", "--wait", "5")
        P.check("air's terminal reads it", "One to read at a terminal." in out, out)
        gone = until(lambda: "read at a terminal" not in P.text("alice") or None, 30)
        P.check("read at air's terminal, it no longer waits on mbp's page", bool(gone), P.text("alice")[:500])
        out = P.cli("alice", "listen", "--as", "terminal", "--wait", "0")
        P.check("…nor at mbp's terminal", "read at a terminal" not in out, out)
        seen = until(lambda: [m for m in between(P, "bob", "alice") if m.get("text", "").startswith("One to read")
                              and m.get("stage") == "seen"] or None, 20)
        P.check("bob's Huddle hears she read it at a terminal", bool(seen), between(P, "bob", "alice")[-2:])
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def part_agent():
    P = S.Part("p2p-agent", {"alice": "mbp", "bob": "xps"})
    try:
        team_cli(P)
        d = os.path.join(P.home("bob"), "code", "api")
        os.makedirs(d)
        for a in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/api.git"]):
            subprocess.run(["git", "-C", d, *a], capture_output=True)
        ag = Agent(P, "bob", d)
        out = ag.tool("send_message", to="alice", message="bob asked me to tell you the tests pass.")
        P.check("bob's agent writes to alice by name: her Huddle page", "Huddle page" in out, out)
        P.open_huddle("alice")
        P.see("alice", "the tests pass")
        t = P.text("alice")
        P.check("alice's page says whose agent wrote it", "bob\u2019s Claude Code" in t, t[:600])
        P.click("alice", "Answer")
        P.fill("alice", "What you write", "Thanks, tell bob I will look.")
        P.do("alice", "press", key="Control+Enter")
        got = until(lambda: (lambda x: x if "I will look" in x else None)(ag.tool("check_inbox")), 30)
        P.check("alice's answer goes back to that agent, with no project in common", bool(got))
        P.check("the agent is told to reply to alice, not to an address of her computer",
                bool(got) and 'to "alice"' in got and "terminal@" not in got.split("</huddle-message>")[-1], got)
        P.check("her page does not say it was refused", "refused" not in P.text("alice"), P.text("alice")[:600])
        # the receipt's first words stand clear of the line that comes in over them
        gap = P.do("alice", "eval", js="(()=>{const s=document.querySelector('.mw9k>.mw9sum:first-child');if(!s)return null;"
                                       "const t=parseFloat(getComputedStyle(s).paddingTop);return t+s.getBoundingClientRect().top-s.parentElement.getBoundingClientRect().top})()")
        P.check("her answer's receipt: its first words keep room under the line drawn over them",
                gap is None or gap >= 10, gap)
        P.shot("alice", "answer-agent-receipt")
        # bob's page keeps it with the rest of what he and alice wrote: his agent's message, and her answer to it
        P.open_huddle("bob")
        team(P, "bob")
        P.click("bob", "alice")
        P.see("bob", "Your Claude Code", ms=20000)
        t = P.text("bob")
        P.check("bob's exchange with alice holds his agent's message and her answer to it",
                "Your Claude Code" in t and "Thanks, tell bob I will look." in t and "to your Claude Code" in t,
                t[t.find("You and alice"):][:800])
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def part_away():
    P = S.Part("p2p-away", {"alice": "mbp", "bob": "xps", "alice2": "air"})
    try:
        team_cli(P)
        second_computer(P)
        for w in ("alice2", "alice"):
            P.cli(w, "stop", timeout=60)
        until(lambda: "away" in P.cli("bob", "who") or "offline" in P.cli("bob", "who") or None, 60)
        P.open_huddle("bob")
        team(P, "bob")
        P.click("bob", "alice")
        P.click("bob", "Add files to what you write to alice")
        P.fill("bob", "What you write", "Around later?")
        P.see("bob", "computers are away")
        P.do("bob", "press", key="Control+Enter")
        P.see("bob", "Sent at")
        # before sending: alice's computers are away; once sent: it waits on his computer, and goes when one is back
        P.check("bob's page says it waits on his computer", re.search(r"Waits on your computer since \d\d:\d\d\. It goes to "
                r"alice when one of their computers is back\.", P.text("bob")), P.text("bob")[:800])
        P.cli("alice", "team", timeout=60)  # mbp is back first; air stays off
        P.open_huddle("alice")
        P.see("alice", "Around later?", ms=40000)
        P.check("the first of alice's computers back gets it", True)
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def part_real():
    """The real Claude Code of bob's (it needs this environment's network and sign-in, so it runs only when named):
    it writes to alice, the person, by name; her page says it is bob's Claude Code; her answer goes back to it; bob's
    page keeps both in the exchange."""
    from page_messages import RealClaude, scene
    P = S.Part("p2p-real", {"alice": "mbp", "bob": "xps"})
    cc = None
    try:
        scene(P, hold=False, agents=False)
        cc = RealClaude(P, "bob", os.path.join(P.home("bob"), "code", "api"),
                        allow=("mcp__huddle__send_message", "mcp__huddle__check_inbox", "mcp__huddle__message_status"))
        cc.start()
        out = cc.type("Use Huddle's send_message tool to write to the person alice (to: \"alice\"), exactly: "
                      "Is the deploy done? Then stop.", wait="alice")
        P.check("bob's real Claude Code writes to alice by name", "Huddle page" in out or "alice" in out, out[-800:])
        P.open_huddle("alice", scale=2)
        team(P, "alice")
        P.see("alice", "Is the deploy done", ms=60000)
        t = P.text("alice")
        P.check("alice's page says it is bob's Claude Code, not bob", "bob\u2019s Claude Code" in t, t[:700])
        P.shot("alice", "real-wait")
        P.click("alice", "Answer")
        P.fill("alice", "What you write", "Yes, the deploy is done.")
        P.shot("alice", "real-answer")
        P.do("alice", "press", key="Control+Enter")
        P.see("alice", "Answered at")
        out = cc.type("Use Huddle's check_inbox tool and quote alice's answer word for word.", wait="deploy is done")
        P.check("her answer goes back to bob's Claude Code", "deploy is done" in out.split("word for word")[-1],
                out[-800:])
        P.open_huddle("bob", scale=2)
        team(P, "bob")
        P.click("bob", "alice")
        P.see("bob", "Your Claude Code", ms=20000)
        t = P.text("bob")
        P.check("bob's exchange with alice holds what his Claude Code wrote and her answer",
                "Is the deploy done" in t and "Yes, the deploy is done." in t, t[t.find("You and alice"):][:800])
        P.shot("bob", "real-exchange")
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        if cc:
            cc.close()
        P.finish()
    return P


def part_waits():
    P = S.Part("p2p-waits", {"alice": "mbp", "bob": "xps"})
    try:
        team_cli(P)
        code = S.checkout(P, "alice")
        P.cli("alice", "project", "create", "api", "--repo", "acme/api")
        P.cli("alice", "project", "add", "api", "bob")
        ag = Agent(P, "alice", code)
        P.open_huddle("bob")
        P.open_huddle("alice")
        sid = until(lambda: P.do("alice", "eval", js="(HUD.core.view()?.sessions||[]).find(s=>s.person==='alice')?.id||''")
                    or None, 30)
        P.do("alice", "eval", js=f"HUD.nav.session({json.dumps(sid)});1")
        time.sleep(1.5)
        P.check("alice's page shows no line of what waits while nothing does",
                P.do("alice", "eval", js="document.getElementById('waits').hidden") is True)
        P.cli("bob", "send", "alice", "Can we talk about the retry branch?")
        line = until(lambda: (P.do("alice", "eval", js="const w=document.getElementById('waits');w.hidden?'':w.innerText")
                              or None), 20)
        P.check("on a session's page, the header says what waits: bob wrote to her", "bob wrote to you" in (line or ""),
                line)
        P.check("the header line is the only change: the session's own page is still in view",
                P.do("alice", "eval", js="HUD.nav.shown()") == sid)
        shown = until(lambda: [m for m in between(P, "bob", "alice") if m.get("stage") == "shown"] or None, 20)
        P.check("bob's Huddle hears it is shown on alice's open page", bool(shown), between(P, "bob", "alice"))
        P.shot("alice", "waits-session")
        P.do("alice", "eval", js="document.querySelector('#waits .k').click();1")
        P.see("alice", "Can we talk about the retry branch?")
        time.sleep(1.5)
        P.check("a press on the line goes where it is answered, the keyboard on its first button",
                P.do("alice", "focused") in ("Answer", "Seen"), P.do("alice", "focused"))
        later = P.do("alice", "eval", js="HUD.api.view(Date.now()-1000).then(r=>JSON.stringify(((r.view||r).shown||[]).map(m=>m.text)))")
        P.check("a view of a later day still has the message that was not seen", "retry branch" in (later or ""), later)
        ag.p.kill()
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def title(P, who):
    return P.do(who, "eval", js="document.title")


def pill(P, who):
    """The header's line of what waits: its words and its spoken label, or None while it is hidden."""
    return P.do(who, "eval", js="(()=>{const w=document.getElementById('waits');if(!w||w.hidden)return null;const b=w.querySelector('.k');"
                                "return [w.innerText.replace(/\\s+/g,' '),b?.getAttribute('aria-label')||'']})()")


def part_seen():
    """Having seen it (LEAD c): writing on in the same conversation, answering, or reading an answer that comes in
    while the conversation is in view is having seen it; the header line says an answer an answer and a message a
    message, never one counted as the other, and its spoken words have one stop."""
    P = S.Part("p2p-seen", {"alice": "mbp", "bob": "xps"})
    try:
        team_cli(P)
        P.cli("bob", "send", "alice", "Come and look at the guard I am writing.")
        P.cli("bob", "send", "alice", "It throws when n is zero.")
        P.open_huddle("bob")
        P.open_huddle("alice")
        P.see("alice", "bob wrote to you")
        until(lambda: title(P, "alice").startswith("(1)"), 10)
        team(P, "alice")
        time.sleep(1.5)
        before = [m.get("stage") for m in between(P, "bob", "alice") if "guard" in (m.get("text") or "")]
        P.check("on alice's Team, under his newer one, bob's first message is not seen yet", before and before != ["seen"],
                before)
        # opened by a press on the notification: the keyboard on the main step, not on a link in the words
        newest = P.do("alice", "eval", js="(HUD.core.view().shown||[]).sort((a,b)=>b.at-a.at)[0]?.id")
        P.do("alice", "eval", js=f"HUD.told.boot('team shown:{newest}');1")
        time.sleep(2.5)
        P.check("a press on the notification puts the keyboard on Answer", P.do("alice", "focused") == "Answer",
                P.do("alice", "focused"))
        for _ in range(4):  # (past the quick answers, which come before Answer)
            P.do("alice", "press", key="Shift+Tab")
            if P.do("alice", "eval", js="(document.activeElement.dataset.k||'').startsWith('mt9:more:')"):
                break
        ring = P.do("alice", "eval", js="(()=>{const e=document.activeElement,c=getComputedStyle(e);return [e.getAttribute('aria-label')||'',"
                                        "c.outlineStyle,parseFloat(c.outlineWidth)]})()")
        P.check("the way to the earlier message takes the keyboard, with a ring, and its name says what it opens",
                "read what you and bob wrote" in ring[0] and ring[1] == "solid" and ring[2] >= 2, ring)
        P.shot("alice", "focus-link")
        # (from the Team page's own Write to: not from the exchange, whose reading is seeing by itself)
        P.do("alice", "eval", js="HUD.screens.write.writeTo('bob',{where:'team'});HUD.screens.team.openWrite();1")
        until(lambda: P.do("alice", "eval", js="!!document.querySelector('#wtext9')?.offsetParent"), 10)
        P.check("one field for what you write on the page: no second, hidden, of the same id",
                P.do("alice", "eval", js="document.querySelectorAll('#wtext9,#wmsg').length") == 1,
                P.do("alice", "eval", js="[...document.querySelectorAll('textarea')].map(t=>[t.id,!!t.offsetParent])"))
        P.fill("alice", "What you write", "On it, thanks.")
        P.do("alice", "press", key="Control+Enter")
        P.see("alice", "Sent at")
        seen = until(lambda: [m for m in between(P, "bob", "alice") if "guard" in (m.get("text") or "")
                              and m.get("stage") == "seen"] or None, 20)
        P.check("alice wrote on to bob, without Answer: bob's Huddle hears she saw what he wrote before",
                bool(seen), between(P, "bob", "alice"))
        t = until(lambda: (lambda t: t if not t.startswith("(") else None)(title(P, "alice")), 10)
        P.check("... and nothing of his waits on her page any more (title, header line)",
                bool(t) and pill(P, "alice") is None, [title(P, "alice"), pill(P, "alice")])

        # an answer that comes in while its conversation is open and in view is seen
        team(P, "bob")
        P.see("bob", "alice wrote to you")
        P.click("bob", "Answer")
        P.fill("bob", "What you write", "Good, see you tomorrow.")
        P.do("bob", "press", key="Control+Enter")
        P.see("bob", "Answered at")
        P.see("alice", "see you tomorrow", ms=30000)
        P.check("bob's answer comes into alice's open receipt, in view", True)
        seen = until(lambda: [m for m in between(P, "bob", "alice") if "see you tomorrow" in (m.get("text") or "")
                              and m.get("stage") == "seen"] or None, 20)
        P.check("read there, it is seen: bob's Huddle hears so, with nothing pressed", bool(seen), between(P, "bob", "alice"))
        t = until(lambda: (lambda t: t if not t.startswith("(") else None)(title(P, "alice")), 10)
        P.check("... and it waits on her page no more", bool(t) and pill(P, "alice") is None,
                [title(P, "alice"), pill(P, "alice")])
        P.shot("alice", "answer-in-view")

        # an answer and a plain message from one person: two things, each named as it is
        P.click("alice", "Close")
        P.cli("alice", "send", "bob", "Did the tests pass on your side?")
        P.see("bob", "Did the tests pass", ms=30000)
        P.do("alice", "eval", js="document.querySelector('[data-z=project]')?.click();1")
        time.sleep(1)
        P.cli("bob", "send", "alice", "Separate note: the docs moved to the wiki.")
        time.sleep(1)
        P.click("bob", "Answer")
        P.fill("bob", "What you write", "Yes. All green, at ten.")
        P.do("bob", "press", key="Control+Enter")
        P.see("bob", "Answered at")
        line = until(lambda: (lambda x: x if x and "and one more" in x[1] else None)(pill(P, "alice")), 30)
        P.check("alice's header line names bob's answer an answer and counts his message apart ('and one more'), "
                "never 'bob answered you, two times'",
                bool(line) and line[0].startswith("bob answered you") and "two times" not in line[0] and "+1" in line[0], pill(P, "alice"))
        P.check("... and its spoken words have no doubled stop", bool(line) and ".," not in line[1] and ".." not in line[1]
                and line[1].endswith("and one more. Go to it"), line)
        P.shot("alice", "answer-and-message")
        for w in (1440, 720):
            for dark in (False, True):
                P.do("alice", "size", width=w, height=900)
                P.do("alice", "dark", dark=dark)
                time.sleep(.8)
                P.shot("alice", f"answer-and-message-{w}{'-dark' if dark else ''}")
    except Step as e:
        P.check("the part ran to its end", False, e)
        for w in P.people:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


PARTS = {"person": part_person, "seen": part_seen, "two": part_two, "agent": part_agent, "away": part_away, "waits": part_waits,
         "real": part_real}

if __name__ == "__main__":
    names = sys.argv[1:] or [n for n in PARTS if n != "real"]
    out, threads = {}, []
    for n in names:
        t = threading.Thread(target=lambda n=n: out.__setitem__(n, PARTS[n]()))
        t.start()
        threads.append(t)
    for t in threads:
        t.join()
    bad = [(p.name, n) for p in out.values() for n, ok in p.results if not ok]
    total = sum(len(p.results) for p in out.values())
    print(f"{total - len(bad)}/{total} checks passed in {time.time() - S.T0:.0f} s")
    if bad or len(out) < len(names):
        sys.exit(1)
    # the working folder goes once every check passed (it holds copies of the program), unless asked to keep it
    if os.environ.get("HUDDLE_E2E_KEEP") != "1":
        shutil.rmtree(S.TOP, ignore_errors=True)
