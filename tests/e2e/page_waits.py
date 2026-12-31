"""What waits for a person, and the messages between people, on running Huddles as three people use their pages.
alice (mbp) hosts a live session in project api (the stand-in Claude Code, `huddle fakeclaude`); bob (xps) and carol
(air) are in it with her; carol approves alice's commands there, with five minutes to answer. Uses Part from
page_story.py.

    build && clean python3 tests/e2e/page_waits.py

One part, in order (each step stands on the one before):
- ask: bob's Ask to join opens the write panel with his ask in it and Send ready. Shown on alice's project day, his
  receipt says so. On her session's page the header line names it and keeps to the header's row beside the tabs, with
  Huddle's window code too. Letting him watch answers it: it waits no more on her page, and his receipt says she saw it.
  At 1440 and 1280 the line names the session whole (its name is not cut).
- told: what bob writes about her live session while her page is open shows in her header line; his receipt says
  shown, not seen, and her page's title counts it. With carol's message too, at 720 with a panel open the line says
  one more waits, and the title counts two.
- held: what bob's and carol's agents write to alice's session is held for her; the words say whose agents, one each,
  each by one name (bob's Claude Code). She refuses carol's: carol's agent is told in its inbox, and bob's, still held,
  has Pass it on and Refuse it in the same panel.
- edge: alice answers bob from Team: the answer's drawing ends where the page's words do, not past the panel.
- edit: a change of twenty lines to approve keeps Allow once and Do not allow in sight; Allow once waits until the
  whole change was seen, at 720 too, its words inside the card.
- gate: a command carol must approve waits about five minutes, as the rule says, and the page says it waits for
  carol; bob, in the project, sees on his row that it waits for carol. When the hook stops waiting, the wait is gone from alice's page and from carol's.
- followed: bob asks to join carol's session, which is not live: carol's page has Let bob watch it for it.
- driven: bob drives alice's session and his prompt runs a command carol must approve: carol's page and Huddle's window
  say bob asks and drives alice's session. Once carol allowed it, her row keeps a line that she did, with the command.
- away: carol's Huddle stops; what bob writes to her waits on his computer, and his receipt says so, naming carol.
"""
import json, os, re, shutil, signal, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
from page_story import Step, team_cli, until, checkout
from page_messages import Agent, api
from page_p2p import between


def js(P, who, code):
    return P.do(who, "eval", js=code)


def header_fits(P, who):
    """The line of what waits keeps to the header's row: it overlaps neither the tabs nor the header's words."""
    return js(P, who, "(()=>{const r=e=>e&&e.getBoundingClientRect(),w=document.getElementById('waits');if(!w||w.hidden)"
                      "return 'no line';const a=r(w),z=r(document.getElementById('zoom'));const kids=[...w.children]"
                      ".filter(c=>getComputedStyle(c).display!=='none'&&getComputedStyle(c).position!=='absolute')"
                      ".map(r).filter(k=>k.width);const bad=kids.filter(k=>k.right>z.left+1||k.left<a.left-1);return bad.length?"
                      "JSON.stringify({line:[a.left,a.right],tabs:z.left,kids:kids.map(k=>[k.left,k.right])}):'fits'})()")


def name_whole(P, who):
    """The first thing in the line of what waits, and whether its words show whole (not cut with an ellipsis)."""
    return js(P, who, "(()=>{const t=document.querySelector('#waits>.k .t9');return t?[t.textContent,"
                      "t.scrollWidth<=t.clientWidth+1]:null})()")


def allow_in_window(P, who):
    """`who` reads the approval window Huddle opened and allows it with the code the page shows."""
    code = P.code_shown(who)
    if not code:
        raise Step(f"{who}: the page shows no code for the approval window:\n{P.text(who)[:1200]}")
    text = P.window_text(who)
    os.remove(os.path.join(P.hh(who), "confirm-text"))
    part = os.path.join(P.hh(who), "confirm-answer.part")
    with open(part, "w") as f:
        f.write(f"allow\n{code}\n")
    os.replace(part, os.path.join(P.hh(who), "confirm-answer"))
    return text or ""


def gate_hooks(P, who):
    """The gate hooks Claude Code runs for `who` now (their pids), found by their command and their Huddle's home."""
    out = []
    for pid in os.listdir("/proc"):
        if not pid.isdigit():
            continue
        try:
            cmd = open(f"/proc/{pid}/cmdline", "rb").read().split(b"\0")
            env = open(f"/proc/{pid}/environ", "rb").read().split(b"\0")
        except OSError:
            continue
        if b"gate-hook" in cmd and f"HUDDLE_HOME={P.hh(who)}".encode() in env:
            out.append(int(pid))
    return out


def part_waits():
    P = S.Part("waits", {"alice": "mbp", "bob": "xps", "carol": "air"})
    agents = []
    try:
        team_cli(P)
        link = re.search(r"hd1-\S+", P.cli("alice", "link")).group(0)
        P.cli("carol", "join", link, "--as", "carol", "--no-setup")
        until(lambda: re.search(r"direct \d|relay \d", P.cli("alice", "team").split("  carol ", 1)[-1][:200]), 30)
        for x, y in (("alice", "carol"), ("carol", "alice"), ("bob", "carol"), ("carol", "bob")):
            P.in_terminal(x, "verify", y)
        for w in ("alice", "bob", "carol"):
            P.cli(w, "setup", "--no-service")
        code = checkout(P, "alice")
        P.cli("alice", "project", "create", "api", "--repo", "acme/api")
        for w in ("bob", "carol"):
            P.cli("alice", "project", "add", "api", w)
        if not until(lambda: "api" in P.cli("carol", "project") and "api" in P.cli("bob", "project"), 30):
            raise Step("bob and carol are not in project api")
        P.in_terminal("alice", "grant", "--project", "api", "carol", "approve")
        P.in_terminal("alice", "gate", "set", "api", "class:shell", "--approver", "carol", "--wait", "5m")

        # alice's live session, started from her page
        P.open_huddle("alice")
        P.click("alice", "Project")
        P.click("alice", "Start a session")
        P.click("alice", "a folder")
        P.fill("alice", "Another folder, as its full path", code)
        P.click("alice", "Check it")
        P.click("alice", "Start in ~/code/api")
        P.confirm("alice")
        P.see("alice", "You drive", ms=30000)

        # ---- ask: bob asks to join; letting him watch answers it ----
        P.open_huddle("bob")
        P.click("bob", "Project")
        P.click("bob", "Ask to join", ms=30000)
        # one press asks (journey/walks/new.md, 9): sent at once, and a note can be added after
        P.see("bob", "Asked alice to let you join api-claude.", ms=20000)
        P.see("bob", "You asked alice to let you in", ms=10000)
        P.check("bob's ask stands in the session's row, and nothing opens over the day",
                js(P, "bob", "!!document.querySelector('section.sess .door9 .rch9')&&!document.querySelector('#side')"))
        P.click("alice", "Project")
        P.see("alice", "Can I join api-claude?", ms=30000)
        P.check("drawn on alice's project day, bob's receipt says it is shown there", True)
        P.shot("bob", "ask-shown")
        P.shot("alice", "ask-project")
        P.click("alice", "Session")
        P.see("alice", "You, next", ms=20000)
        P.see("alice", "bob asks to join api-claude", ms=20000)
        fit = until(lambda: (lambda f: f if f == "fits" else None)(header_fits(P, "alice")), 5) or header_fits(P, "alice")
        P.check("on her session's page, the header's line of what waits keeps to its row, beside the tabs", fit == "fits",
                fit)
        nm = name_whole(P, "alice")
        P.check("... and names the session whole", nm and "api-claude" in nm[0] and nm[1] and " ," not in nm[0], nm)
        P.do("alice", "size", width=1280, height=900)
        time.sleep(1)
        fit, nm = header_fits(P, "alice"), name_whole(P, "alice")
        P.check("at 1280 too: it keeps clear of the tabs and the session's name is whole",
                fit == "fits" and nm and "api-claude" in nm[0] and nm[1], [fit, nm])
        # the header's own words come after the line: it is fitted to them again
        P.do("alice", "eval", js="(()=>{const w=document.getElementById('where'),k=[...w.childNodes];w.replaceChildren('api');"
             "dispatchEvent(new Event('resize'));requestAnimationFrame(()=>requestAnimationFrame(()=>w.replaceChildren(...k)));return 1})()")
        time.sleep(.3)
        fit, nm = header_fits(P, "alice"), name_whole(P, "alice")
        P.check("... also when the header's words come after it", fit == "fits" and nm and nm[1], [fit, nm])
        P.shot("alice", "ask-1280")
        P.do("alice", "size", width=1440, height=900)
        js(P, "alice", "[...document.querySelectorAll('#waits button')].find(b=>b.textContent==='Let bob join')"
                        ".click();1")
        P.see("alice", "into the window", ms=20000)
        fit = header_fits(P, "alice")
        P.check("... with Huddle's window code in it too", fit == "fits", fit)
        P.shot("alice", "ask-code")
        P.confirm("alice")
        P.click("alice", "Project")
        P.see("alice", "Can I join api-claude?", ms=20000, not_=True)
        P.check("letting bob watch answers his ask: it waits no more on alice's page", True)
        P.see("bob", "alice lets you in", ms=20000)
        P.check("... and in the session's row on bob's day the two strands meet, with Join",
                js(P, "bob", "[...document.querySelectorAll('.door9 button')].some(b=>b.textContent==='Join')"))

        # ---- told: bob writes about her session while she has it open; it is shown to her, not taken as seen ----
        P.click("alice", "Session")
        P.click("bob", "Project")
        js(P, "bob", "document.querySelector('section.sess button[aria-label=\"Write to alice\"]').click();1")
        P.see("bob", "Can I join api-claude?", ms=10000)  # what he asked her about this session stands there
        P.fill("bob", "Write to alice, on alice\u2019s Huddle page, about api-claude", "Sorry about the crash! Want me to try again tomorrow?")
        P.click("bob", "Send to alice")
        P.see("alice", "bob wrote to you", ms=30000)
        P.see("bob", "On alice\u2019s page since", ms=20000)
        time.sleep(4)
        P.check("what bob wrote about her open session shows in alice's header line, and stays not seen",
                (lambda r: "not seen" in r and "alice saw it" not in r)(js(P, "bob",
                "[...document.querySelectorAll('#side ol.mx9 li')].find(e=>e.textContent.includes('Sorry about the crash'))"
                "?.innerText||''")) and "bob wrote to you" in (js(P, "alice",
                "document.getElementById('waits')?.innerText") or ""), P.text("bob")[:800])
        title = js(P, "alice", "document.title")
        P.check("... and her page's title counts it", title.startswith("(1)"), title)
        P.shot("alice", "told-header")
        P.cli("carol", "send", "alice", "Running the parser tests now, ten minutes.")
        P.see("alice", "and one more", ms=30000)
        P.do("alice", "size", width=720, height=900)
        P.click("alice", "Project")
        js(P, "alice", "document.querySelector('#who button[data-w=\"bob\"]').click();1")
        P.shot("alice", "person-panel")
        P.click("alice", "Write to bob")
        if not until(lambda: js(P, "alice", "!!document.querySelector('#wtext9')?.offsetParent"), 10):
            raise Step("alice: Write to bob opened no write panel")
        time.sleep(1)
        more = js(P, "alice", "(()=>{const m=[...document.querySelectorAll('#waits *')].find(e=>/^and one more:/i"
                              ".test(e.getAttribute('aria-label')||'')&&e.textContent.trim()==='+1');return [!!m&&!!m.offsetParent&&m.getBoundingClientRect().width>0,"
                              "document.title]})()")
        P.check("at 720 with a panel open, the line says one more waits, as the title counts two",
                more and more[0] and more[1].startswith("(2)"), more)
        P.shot("alice", "told-720")
        P.click("alice", "Close")
        P.do("alice", "size", width=1440, height=900)
        P.click("alice", "Team")
        for _ in range(2):
            P.click("alice", "Seen", ms=20000)
            time.sleep(1.5)
        P.see("alice", "Sorry about the crash!", ms=20000, not_=True)

        # ---- held: what the agents of bob and carol write is held, and the words say whose ----
        for w in ("bob", "carol"):
            r = api(P, "alice", f"inbound({json.dumps(w)},'hold')")
            if r.get("error"):
                raise Step(f"alice could not hold {w}'s messages: {r}")
        agents = [Agent(P, w, checkout(P, w)) for w in ("bob", "carol")]
        for a in agents:
            a.prompt("Look at the api")
        for a, text in zip(agents, ("The login test is flaky again.", "Is the parser change ready to merge?")):
            until(lambda: "alice" in a.tool("list_team"), 20)
            a.tool("send_message", to="alice/api-claude", message=text)
        P.click("alice", "Team")
        P.see("alice", "The login test is flaky again.", ms=30000)
        P.see("alice", "Is the parser change ready to merge?", ms=30000)
        t = P.text("alice")
        P.check("one message from each one's agent: each is whole, and says whose agent wrote it and that it waits for her",
                all(f"{p}\u2019s Claude Code wrote to your Claude Code in api-claude" in t for p in ("bob", "carol"))
                and "Claude Code gets it only if you give it." in t, t[:1500])
        P.shot("alice", "held")
        # she says not now to carol's and keeps bob's
        js(P, "alice", "(()=>{const b=[...document.querySelectorAll('#map button,#waits button,button')].filter(b=>(b.textContent||b.getAttribute('aria-label'))==='Not now');"
                       "const c=b.find(b=>{let e=b;while(e&&!/wrote to your/.test(e.innerText))e=e.parentElement;return e&&/parser change/.test(e.innerText)&&!/flaky/.test(e.innerText)});c.click();return 1})()")
        P.see("alice", "Is the parser change ready to merge?", ms=20000, not_=True)
        P.check("the one she did not answer still waits, with its answers",
                "The login test is flaky again." in P.text("alice") and "Give it to Claude Code" in P.text("alice"),
                P.text("alice")[:900])
        P.shot("alice", "held-refused-one")
        told = until(lambda: (lambda t: t if "refused your message" in t else None)(agents[1].tool("check_inbox")), 30)
        P.check("the agent whose message was refused is told so in its inbox, by Huddle, never as a teammate",
                bool(told) and "<huddle-notice" in told and "alice refused your message" in told, told)

        # ---- edge: alice answers bob from Team: the drawing ends where the page's words do ----
        P.cli("bob", "send", "alice", "Can you review my branch?")
        P.see("alice", "Can you review my branch?", ms=30000)
        P.click("alice", "Answer")
        time.sleep(1.5)
        line = js(P, "alice", "(()=>{const w=document.getElementById('waits');return w.hidden?'':w.innerText})()")
        P.check("with Answer open beside it, the header line does not say the message the panel quotes",
                "review my branch" not in (line or ""), line)
        P.fill("alice", "What you write", "Yes, after lunch.")
        P.click("alice", "Send the answer")
        P.see("alice", "Answered at", ms=20000)
        time.sleep(1)
        edge = js(P, "alice", "(()=>{const g=document.querySelector('#side9 svg.mw9g,#side svg.mw9g')"
                              ".getBoundingClientRect(),t=[...document.querySelectorAll('header button')].filter(b=>b.offsetWidth).reduce((a,b)=>b.getBoundingClientRect().right>a.getBoundingClientRect().right?b:a)"
                              ".getBoundingClientRect();return [Math.round(g.right),Math.round(t.right)]})()")
        P.check("the answer's drawing ends where the page's words do, not past the panel", edge[0] <= edge[1] + 1, edge)
        P.shot("alice", "answered")
        P.click("alice", "Close")

        # ---- edit: a long change keeps its buttons in sight ----
        P.click("alice", "Session")
        P.fill("alice", "What should Claude do?", "EDIT: src/lib.rs 20")
        P.click("alice", "Send to Claude")
        P.see("alice", "Scroll to the end to allow", ms=30000)
        box = js(P, "alice", "(()=>{const b=[...document.querySelectorAll('#stop button')].filter(x=>/allow/i.test("
                             "x.textContent)).map(x=>[x.textContent,x.disabled,Math.round(x.getBoundingClientRect()"
                             ".bottom)]);return {b,h:innerHeight}})()")
        P.check("a change of twenty lines keeps Allow once and Do not allow in sight, Allow once waiting for the end",
                len(box["b"]) == 2 and all(y <= box["h"] for _, _, y in box["b"]) and box["b"][0][1] is True, box)
        P.shot("alice", "edit")
        # (last round) the end was in sight at this width only once it is scrolled to: at 720 it waits too, with
        # its words wrapped inside the card
        P.B("size", "alice", width=720, height=900)
        time.sleep(1)
        nar = js(P, "alice", "(()=>{const y=document.getElementById('yes'),c=y.closest('.stop').getBoundingClientRect(),"
                             "r=y.getBoundingClientRect();return [y.disabled,y.textContent,r.right<=c.right+1,"
                             "y.scrollWidth<=y.clientWidth+1]})()")
        P.check("at 720 Allow once still waits for the end, and its words stay inside the card",
                nar[0] is True and nar[1] == "Scroll to the end to allow" and nar[2] and nar[3], nar)
        P.shot("alice", "edit-720")
        P.B("size", "alice", width=1440, height=900)
        time.sleep(1)
        js(P, "alice", "(()=>{const d=document.querySelector('.df.long');d.scrollTop=d.scrollHeight;return 1})()")
        P.see("alice", "Allow once", ms=10000)
        on = js(P, "alice", "[...document.querySelectorAll('#stop button')].find(b=>b.textContent==='Allow once')"
                            "?.disabled===false")
        P.check("... and once the whole change was seen, Allow once can be pressed", on is True, on)
        time.sleep(1)  # (an answer counts once the request has been in sight a moment)
        P.click("alice", "Do not allow")
        P.see("alice", "It wants to change this file", ms=20000, not_=True)

        # ---- an edit between lines it keeps: the change reads as a change, the kept lines as kept ----
        P.fill("alice", "What should Claude do?", "INSERT: src/lib.rs 2")
        P.click("alice", "Send to Claude")
        P.see("alice", "It wants to change this file", ms=30000)
        df = js(P, "alice", "[...document.querySelectorAll('#stop .df div')].map(d=>[d.className,d.textContent])")
        P.check("an edit shows only what changes as added (the lines it keeps stay plain, not removed and added again)",
                df and [c for c, _ in df].count("ad") == 3 and not any(c == "rm" for c, _ in df)
                and any(c == "cx" and "pub fn a()" in t for c, t in df), df)
        P.shot("alice", "edit-kept")
        time.sleep(1)
        P.click("alice", "Do not allow")
        P.see("alice", "It wants to change this file", ms=20000, not_=True)

        # ---- gate: carol's five minutes, and a wait that ends when the hook stops ----
        P.fill("alice", "What should Claude do?", "RUN: ls -la src")
        P.click("alice", "Send to Claude")
        P.see("alice", "for carol to approve this", ms=30000)
        look = js(P, "alice", "(()=>{const b=document.querySelector('#stop');return [b.className,getComputedStyle(b)"
                              ".backgroundColor,b.getAttribute('aria-label')]})()")
        P.check("a request carol answers is not drawn black on alice's page (black is only what waits for her)",
                "theirs9" in look[0] and look[1] in ("rgba(0, 0, 0, 0)", "transparent")
                and "someone else" in (look[2] or ""), look)
        left = until(lambda: re.search(r"\b(\d):\d\d left", P.text("alice")), 20)
        P.check("a command carol must approve waits about five minutes, as the rule says",
                left and int(left.group(1)) >= 4, P.text("alice")[:1500])
        P.check("... and it says it waits for carol, not for alice's answer",
                "waiting for your answer" not in P.text("alice"), P.text("alice")[:1500])
        P.open_huddle("carol")
        P.click("carol", "Project")
        P.see("carol", "alice asks for your approval", ms=30000)
        P.click("carol", "Team")
        P.see("carol", "alice asks you to approve: api-claude wants to run ls -la src", ms=20000)
        P.check("carol's Team says what alice's session wants, in the notification's words, not 'a command'", True)
        P.shot("carol", "gated-team")
        P.click("carol", "Project")
        P.shot("alice", "gated")
        # (last round) everyone in the project sees that it waits, and for whom: bob's row says so
        P.click("bob", "Project")
        if js(P, "bob", "!!document.querySelector('#side,#side9')"):
            P.click("bob", "Close")  # (the panel bob wrote in stands where the day's right column is)
        P.see("bob", "Waits for carol", ms=30000)
        P.check("bob, in the project but not its approver, sees that alice's session waits for carol",
                "to approve a command, until" in P.text("bob"), P.text("bob")[:1500])
        P.shot("bob", "gated-bob")
        hooks = until(lambda: gate_hooks(P, "alice"), 10) or []
        P.check("the gate hook of alice's Claude Code waits", bool(hooks), hooks)
        for pid in hooks:
            os.kill(pid, signal.SIGKILL)
        P.see("alice", "for carol to approve this", ms=30000, not_=True)
        P.see("carol", "alice asks for your approval", ms=30000, not_=True)
        P.check("when the hook stops waiting, the wait is gone from alice's page and from carol's", True)
        # the stand-in then asks its host, as Claude Code does
        P.see("alice", "Do not allow", ms=30000)
        time.sleep(1.2)  # (an answer counts once the request has been in sight a moment)
        P.click("alice", "Do not allow")
        P.see("alice", "Do not allow", ms=20000, not_=True)

        # ---- followed: bob asks to join carol's session, which is not live ----
        agents[1].prompt("Look at the parser")
        P.click("bob", "Project")
        # (with a panel open the day's right column steps aside: what is open is closed first)
        if not until(lambda: js(P, "bob", "(()=>{const b=[...document.querySelectorAll('button')].filter(b=>b.textContent"
                                          "==='Ask to join').pop();if(b){b.click();return true}[...document.querySelectorAll("
                                          "'button')].find(b=>(b.getAttribute('aria-label')||b.textContent)==='Close')?.click();return false})()"), 20):
            raise Step("bob: carol's session has no Ask to join")
        # one press asks, also for a session that is not live
        P.see("bob", "Asked carol to let you join api-claude.", ms=10000)
        P.click("carol", "Team")
        P.see("carol", "bob asks to join api-claude", ms=30000)
        P.see("carol", "Let bob watch it", ms=10000)
        P.check("an ask about carol's session that is not live has Let bob watch it on her page", True)
        P.shot("carol", "followed")
        P.click("carol", "Seen")

        # ---- driven: bob drives alice's session; carol's request names him, and her page keeps that she answered ----
        sid = js(P, "alice", "(HUD.core.view()?.sessions||[]).find(s=>s.person==='alice'&&s.hosted&&!s.end)?.id||''")
        sent = api(P, "alice", "writeSend([{kind:'page',person:'bob'}],'Come and look at the login fix.',{place:{session:%s}})"
                   % json.dumps(sid))
        look_id = ((sent or {}).get("ids") or [None])[0]
        stage = lambda: [m.get("stage") for m in between(P, "alice", "bob") if m.get("id") == look_id]
        P.see("bob", "Come and look at the login fix.", ms=30000)
        P.check("alice's come-and-look waits on bob's page, not seen yet", stage() != ["seen"], stage())
        P.click("bob", "Project")
        P.click("bob", "Join", ms=20000)  # (it goes in: the session opens)
        P.see("bob", "You joined at", ms=30000)
        seen = until(lambda: stage() == ["seen"] or None, 20)
        P.check("bob joined the session alice's message points to: alice's receipt says he saw it", bool(seen), stage())
        t = until(lambda: (lambda x: x if "Come and look" not in x else None)(
            js(P, "bob", "(()=>{const w=document.getElementById('waits');return w.hidden?'':w.innerText})()")), 10)
        P.check("... and it waits on his page no more", t is not None, t)
        # a request to alice and a suggestion from bob at once: both are drawn on her project day
        P.click("alice", "Session")
        P.fill("alice", "What should Claude do?", "INSERT: src/lib.rs 2")
        P.click("alice", "Send to Claude")
        P.see("alice", "It wants to change this file", ms=30000)
        P.click("bob", "Session")
        P.fill("bob", "Suggest something to alice", "Also check the README.")
        P.click("bob", "Suggest to alice")
        P.click("alice", "Team")
        P.see("alice", "Your Claude Code in api-claude wants to", ms=20000)
        P.check("alice's Team names what her Claude Code asks, by its name, not 'your agent asks for permission'",
                "asks for permission" not in P.text("alice"), P.text("alice")[:900])
        P.click("alice", "Project")
        time.sleep(1.5)
        claimed = js(P, "alice", "(()=>{const out=[];for(const e of document.querySelectorAll('#proj [data-fy]'))out.push("
                                 "[e.dataset.fy,e.innerText]);return out})()")
        line = js(P, "alice", "(()=>{const w=document.getElementById('waits');return w.hidden?'':w.innerText})()") or ""
        P.check("on her project day, Claude's request is drawn first at its row, so the header line does not say it",
                any(c[1].startswith("Claude waits for you") for c in claimed) and "asks you" not in line, [claimed, line])
        drawn = [c for c in claimed if "suggestion:" in c[0]]
        P.check("bob's suggestion is either drawn with its words or said in the header line, never claimed unseen",
                all("README" in c[1] for c in drawn) and (bool(drawn) or "suggests" in line), [claimed, line])
        P.shot("alice", "request-and-suggestion")
        P.click("alice", "Session")
        P.see("alice", "Do not allow", ms=20000)
        time.sleep(1.2)
        P.click("alice", "Do not allow")
        P.see("alice", "It wants to change this file", ms=20000, not_=True)
        P.click("alice", "Session")
        P.click("alice", "Let drive", ms=20000)
        w = P.confirm("alice")
        P.check("Huddle's window for Let drive says the commands the rule holds wait for carol, not only for alice",
                "wait for carol" in (w or "") and "cannot answer them" not in (w or ""), (w or "")[:900])
        P.click("bob", "Session")
        P.take_wheel("bob")
        P.fill("bob", "What should Claude do?", "RUN: cargo test login")
        P.click("bob", "Send to Claude")
        time.sleep(1)
        if "took the wheel" in P.text("bob"):
            P.click("bob", "Send to Claude")
        P.click("carol", "Project")
        P.see("carol", "bob asks for your approval", ms=30000)
        P.see("carol", "bob drives alice\u2019s api-claude.", ms=5000)
        P.click("carol", "Team")
        P.see("carol", "bob drives alice\u2019s api-claude, which wants to run cargo test login. bob asks you to approve it.", ms=10000)
        P.check("carol's page says bob asks, in alice's session: not that alice asks", "alice asks" not in P.text("carol"),
                P.text("carol")[:800])
        P.click("carol", "Project")
        P.click("carol", "Open the window")
        text = allow_in_window(P, "carol")
        P.check("Huddle's window says bob drives it", "Driven by: bob" in text, text[:800])
        P.see("carol", "You allowed it at", ms=45000)
        P.see("carol", "cargo test login", ms=5000)
        P.check("once carol allowed it, her row keeps a line that she did, with the command", True)
        P.shot("carol", "allowed")
        for who in ("alice", "bob", "carol"):
            P.says_true(who, "the end")

        # ---- away: carol's Huddle stops; what bob writes to her waits on his computer, and says so ----
        for a in agents:
            a.close()
        agents = []
        P.cli("carol", "stop")
        P.see("carol", "Huddle on this computer stopped", ms=30000)
        P.click("bob", "Project")
        js(P, "bob", "document.querySelector('#who button[data-w=\"carol\"]').click();1")
        P.click("bob", "Write to carol")
        P.fill("bob", "What you write", "The parser test passes here.")
        P.click("bob", "Send to carol")
        P.see("bob", "Waits on your computer since", ms=30000)
        P.see("bob", "It goes to carol when their computer is back.", ms=5000)
        P.check("bob's receipt says it waits on his computer until carol's is back, naming her", True)
        P.shot("bob", "away")
    except Step as e:
        P.check("the part ran to its end", False, e)
        for who in P.people:
            try:
                P.shot(who, f"where-it-stopped-{who}")
            except Exception:
                pass
    finally:
        for a in agents:
            a.close()
        P.finish()
    return P


if __name__ == "__main__":
    P = part_waits()
    bad = [n for n, ok in P.results if not ok]
    print(f"{len(P.results) - len(bad)}/{len(P.results)} checks passed in {time.time() - S.T0:.0f} s")
    if bad:
        sys.exit(1)
    # the working folder goes once every check passed (it holds copies of the program), unless asked to keep it
    if os.environ.get("HUDDLE_E2E_KEEP") != "1":
        shutil.rmtree(S.TOP, ignore_errors=True)
