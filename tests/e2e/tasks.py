#!/usr/bin/env python3
"""Work asked for and handed over (issues 16, 17, 18), as two people with two real daemons and their pages.

alice and bob share the project api (acme/api); bob's checkout is on another branch. In the page alice asks bob for
work; bob takes it, says how it goes, is blocked, gives the result, and alice's page follows each. The same ask sent
twice with one key is one task. bob's agent asks alice, and her page says whose agent asked, for whom. bob's computer
goes off: what alice asks then waits, and arrives when it is back; a restart forgets nothing. alice's agent prepares a
handover for bob's session; alice reads it whole in the page, changes it and sends it; bob is told his session is on
another branch. alice cancels one; bob leaves the project before taking another and can no longer take it, and both
are told who left. Last, bob's Huddle stands in for one too old to take tasks, and alice is told nothing was sent.
No right comes with a task: the page and the agent are told so.

What became of what alice asked (blocked, finished, declined) reaches her computer's own notification once, with who and
what and never bob's words, also after her Huddle started again; until she reads it, Now says it is new for her, and
nothing counts it as something that waits. A session's exact address is copied from its head, and from the panel a
teammate's row opens."""
import json, os, re, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S, page_rights as R, page_day as PD
from page_back_live import notifying

ID = re.compile(r"01[0-9A-HJKMNP-TV-Z]{24}")


def idof(out):
    m = ID.search(out)
    if not m:
        raise S.Step("no task id in: " + out[:400])
    return m.group(0)


def tool(m, n, name, args):
    m.call(n, "tools/call", {"name": name, "arguments": args})
    return json.loads(m.stdout.readline())["result"]["content"][0]["text"]


def press(P, who, title, button):
    """Press `button` in the row of the task called `title` on who's page."""
    js = ("(()=>{const r=[...document.querySelectorAll('#tasks9 .tsk9r')].find(r=>r.querySelector('.nm9')?.textContent===%s);"
          "const bs=r?[...r.querySelectorAll('button')]:[],b=bs.find(b=>(b.getAttribute('aria-label')||b.textContent.trim())===%s||b.textContent.trim()===%s);"
          # (every answer stands in the row: none is behind a press)
          "if(b)b.click();return !!b})()") % (
        json.dumps(title), json.dumps(button), json.dumps(button))
    if not S.until(lambda: P.do(who, "eval", js=js), 20):
        raise S.Step(f"{who}: no {button} at {title}\n--- the page said:\n" + P.text(who)[-2500:])


def behind(P, who):
    """`who` works in another window: the page is open but not in front, so the screen is where things show."""
    P.do(who, "eval", js="(()=>{document.hasFocus=()=>false;dispatchEvent(new Event('blur'));return 1})()")
    time.sleep(1)


def pill(P, who):
    """The header's line, with Now and the task's row out of sight (a low window: on a short day all is in view)."""
    # (read until it is there: the page looks once a second, and on a busy computer a look itself takes its time)
    js = ("(()=>{document.activeElement?.blur();const t0=Date.now();return new Promise(r=>{const look=()=>{"
          "for(const e of [document.scrollingElement,...document.querySelectorAll('*')])if(e.scrollTop)e.scrollTop=0;"
          "const w=document.querySelector('#waits');if(!w.hidden||Date.now()-t0>10000)r(w.hidden?'':w.innerText);else setTimeout(look,200)};"
          "setTimeout(look,1600)})})()")
    P.B("size", who, width=1440, height=420)
    try:
        return P.do(who, "eval", js=js)
    finally:
        P.B("size", who, width=1440, height=900)


def shown(P, who, words=""):
    """What `who`'s computer showed with these words, one notification a line (the stand-in's arguments)."""
    return [l for l in S.text_of(os.path.join(P.hh(who), "notified")).splitlines() if words in l]


def told(P, words, secs=30):
    return S.until(lambda: shown(P, "alice", words), secs) or []


def news(P, who="alice"):
    """The rows of work asked for that are new for them (Seen stands beside them), what the tab counts as waiting, and the
    rows of what is open or blocked, each with all its words."""
    js = ("(()=>{const R=[...document.querySelectorAll('#tasks9 .tsk9r')],w=L=>L.map(r=>r.innerText.replace(/\\s+/g,' ')).join(' | ');"
          "return [w(R.filter(r=>[...r.querySelectorAll('button')].some(b=>b.textContent.trim()==='Seen'))),document.title,"
          "w(R.filter(r=>/^(asked|taken|blocked)$/.test(r.dataset.state)))]})()")
    return P.do(who, "eval", js=js)


def pictures(P, who, name, to):
    """The page at 1440x900, 1280x640 and 720, light and dark, with `to` (a script's expression) in the middle of it."""
    if not os.environ.get("HUDDLE_STORY_SHOTS"):
        return
    for w, h, tag in ((1440, 900, "1440"), (1280, 640, "1280x640"), (720, 900, "720")):
        for dark in (False, True):
            P.do(who, "size", width=w, height=h)
            P.do(who, "dark", dark=dark)
            time.sleep(1)
            time.sleep(1)
            P.do(who, "eval", js=f"(()=>{{const e={to};e&&e.scrollIntoView({{block:'center'}});return 1}})()")
            time.sleep(0.5)
            P.shot(who, f"{name}-{tag}{'-dark' if dark else ''}")
    P.do(who, "size", width=1440, height=900)
    P.do(who, "dark", dark=False)


def copies(P, who, name):
    """Press Copy its address in view on who's page: what went to the clipboard, and what the button says then."""
    P.do(who, "eval", js="(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:t=>{window.__copied=t;return Promise.resolve()}}});return 1})()")
    P.click(who, name, loose=True)
    S.until(lambda: P.do(who, "eval", js="[...document.querySelectorAll('button')].some(b=>(b.getAttribute('aria-label')||b.textContent)==='Copied.')"), 5)
    return P.do(who, "eval", js="[window.__copied,[...document.querySelectorAll('button')].some(b=>(b.getAttribute('aria-label')||b.textContent)==='Copied.')]")


def main():
    P = S.Part("tasks", {"alice": "mbp", "bob": "xps"})
    bg = []
    try:
        t0 = time.time()
        notifying(P)
        S.team_cli(P)
        for w in ("alice", "bob"):
            P.cli(w, "setup", "--no-service")
        ca, cb = S.checkout(P, "alice"), S.checkout(P, "bob")
        for c, br in ((ca, "master"), (cb, "retry-cap")):
            subprocess.run(["git", "-C", c, "-c", "user.name=t", "-c", "user.email=t@x", "commit", "-qm", "x", "--allow-empty"],
                           capture_output=True)
            subprocess.run(["git", "-C", c, "checkout", "-qB", br], capture_output=True)
        P.cli("alice", "project", "create", "api", "--repo", "acme/api")
        P.in_terminal("alice", "project", "add", "api", "bob")
        S.until(lambda: re.search(r"direct \d|relay \d", P.cli("alice", "team").split("  bob ", 1)[-1][:200]), 60)
        S.until(lambda: "api" in P.cli("bob", "project"), 30)
        R.session(P, "alice", "a1", ca, "Fix the login redirect")
        R.session(P, "bob", "b1", cb, "Make the tests faster")

        class W:
            env, bg = P.env, []
        W.bg = bg
        ma, mb = PD.mcp(W, "alice", "a1", ca), PD.mcp(W, "bob", "b1", cb)
        P.open_huddle("alice")
        P.open_huddle("bob")
        P.do("alice", "eval", js="HUD.nav.project('api');1")
        P.do("bob", "eval", js="HUD.nav.project('api');1")
        P.see("alice", "Ask for work")
        P.check("nothing asked yet: the ways to ask are there, beside the people, and no empty part of the page",
                "Hand over" in P.text("alice") and "Work asked for" not in P.text("alice"), P.text("alice")[-600:])

        # 1. alice asks bob in the page; bob's page and command line have it, and it waits for him (black bar).
        P.click("alice", "Ask for work")
        P.see("alice", "It needs a title first.")
        P.fill("alice", "Title", "Review the login redirect change")
        P.check("a title alone is enough to send it", P.do("alice", "eval", js="!document.querySelector('#ask9 .tsk9b .k').classList.contains('idle')&&document.querySelector('#ask9 .tsk9n').hidden"))
        P.fill("alice", "Goal", "Check that the redirect keeps the next parameter and refuses other hosts.")
        P.fill("alice", "Done when", "bob says it is fine, or lists what to change.")
        P.see("alice", "What you see here is what bob gets")
        P.click("alice", "Send to bob")
        P.see("bob", "Review the login redirect change")
        P.see("bob", "alice asked you")
        P.check("bob's row offers Take it and Decline", S.until(lambda: "Take it" in news(P, "bob")[2] and "Decline" in news(P, "bob")[2], 20), news(P, "bob"))
        P.check("alice's row says it is on bob's computer, and offers no answer", S.until(lambda: "On bob\u2019s computer since" in news(P)[2], 30)
                and "Take it" not in news(P)[2], news(P))
        P.check("bob's command line lists it, asked of him", "Asked of you" in P.cli("bob", "task", "list"), P.cli("bob", "task", "list"))
        P.check("it waits for bob: one black bar", P.do("bob", "eval", js="document.querySelectorAll('#tasks9 .tm-blk').length") == 1)
        P.shot("bob", "asked")
        P.check("it is among what waits for bob, as the header's line counts it", S.until(lambda: P.do("bob", "eval",
                js="(HUD.told?.waits||[]).some(t=>t.kind==='task'&&t.title==='alice asked you for work in api')"), 15))

        # 2. the same ask twice with one key is one task
        k = ["task", "ask", "bob", "Bump the TLS library", "--goal", "0.23 fixes the handshake bug.", "--key", "tls-1"]
        a1, a2 = P.cli("alice", *k), P.cli("alice", *k)
        P.check("the same key twice makes one task", idof(a1) == idof(a2), a1 + " / " + a2)
        P.check("and says so the second time", "already" in a2.lower(), a2)

        # 3. bob takes it, says how it goes, is blocked, gives the result; alice's page follows each
        # (what alice's page was reading as the news came is older than it: one read is held open here over bob's answer)
        P.do("alice", "eval", js="(()=>{const A=HUD.api,f=A.tasks;A.tasks=async q=>{A.tasks=f;const r=await f(q);window.read9=1;"
             "await new Promise(r=>setTimeout(r,4000));return r};HUD.tasks.got({seq:0});return 1})()")
        S.until(lambda: P.do("alice", "eval", js="!!window.read9"), 5)
        press(P, "bob", "Review the login redirect change", "Take it")
        t0 = time.time()
        P.see("alice", "bob took it")
        P.check("news that comes while the list is being read is not lost", time.time() - t0 < 12, round(time.time() - t0, 1))
        P.see("bob", "You took it")
        press(P, "bob", "Review the login redirect change", "Say how it goes")
        P.fill("bob", "How it goes", "Read the diff; running the tests now.")
        press(P, "bob", "Review the login redirect change", "Send")
        P.see("alice", "Read the diff; running the tests now.")
        behind(P, "alice")
        press(P, "bob", "Review the login redirect change", "Blocked")
        P.fill("bob", "What blocks it", "The staging database is down.")
        press(P, "bob", "Review the login redirect change", "Send")
        P.see("alice", "Blocked since")
        P.shot("alice", "blocked")
        stop = ("(()=>{const r=[...document.querySelectorAll('#tasks9 .tsk9r')].find(r=>r.dataset.state==='blocked'),b=r?.querySelector('.tsk9d .tm-blk');"
                "return b?b.style.fill||'ink':''})()")
        P.check("blocked is drawn as a wait: black for alice, whose answer it waits for, in her colour for bob",
                P.do("alice", "eval", js=stop) == "ink" and S.until(lambda: P.do("bob", "eval", js=stop) not in ("", "ink"), 10),
                [P.do(w, "eval", js=stop) for w in ("alice", "bob")])
        # it is told to alice on her computer's own screen (her page is open, behind another window), once, without
        # bob's words; Now says it is new for her, and nothing counts it as waiting
        b = told(P, "bob is blocked on work you asked for in api")
        P.check("alice's screen says bob is blocked on what she asked for", len(b) == 1, shown(P, "alice"))
        P.check("... without his words or the title", b and not any("staging database" in l or "redirect" in l for l in b), b)
        n = S.until(lambda: (lambda n: n if "Blocked since" in n[2] else None)(news(P)), 15) or news(P)
        P.check("alice's row says it is blocked, in bob's words, and that she can answer", all(w in n[2] for w in
                ("Review the login redirect change", "Blocked since", "staging database is down", "Answer bob")) and not n[0], n)
        P.check("... and the tab counts it", n[1].startswith("("), n)
        w = pill(P, "alice")
        P.check("the line at the top names the task, as a message's does", "bob is blocked on Review the login redirect change" in w, w)
        pictures(P, "alice", "blocked-pill", "document.querySelector('header')")
        pictures(P, "alice", "blocked-in-row", "document.querySelector('#tasks9')")
        P.cli("alice", "stop", timeout=60)
        P.cli("alice", "status")
        S.until(lambda: re.search(r"direct \d|relay \d", P.cli("alice", "team").split("  bob ", 1)[-1][:200]), 60)
        time.sleep(6)
        P.check("after alice's Huddle started again, it is not told again", len(shown(P, "alice", "bob is blocked")) == 1,
                shown(P, "alice"))
        P.check("... and its row still says it", S.until(lambda: "Blocked since" in news(P)[2], 30), news(P))
        P.do("alice", "eval", js="(b=>{b.focus();b.click()})([...document.querySelectorAll('#tasks9 .nm9')].find(b=>b.textContent==='Review the login redirect change'))")
        P.check("its title opens it, and it is read: the tab counts it no more, the row still says it is blocked",
                S.until(lambda: news(P)[1] == "Huddle", 15) and "Blocked since" in news(P)[2] and P.do("alice", "eval", js="document.activeElement?.dataset.k||''").startswith("tt:"), news(P))
        pictures(P, "alice", "blocked-row", "[...document.querySelectorAll('#tasks9 .tsk9r button')].find(b=>b.textContent==='Answer bob')")
        press(P, "alice", "Review the login redirect change", "Answer bob")
        P.check("Answer bob opens Write to bob with the task quoted", S.until(lambda: P.do("alice", "eval", js="(t=>!!t&&/Review the login redirect change/.test(t.value)&&/staging database is down/.test(t.value))(document.querySelector('#wtext9'))"), 10),
                P.text("alice")[-800:])
        P.see("alice", "Send to bob")
        pictures(P, "alice", "answer-blocked", "document.querySelector('#wtext9')")
        P.do("alice", "eval", js="(()=>{const t=document.querySelector('#wtext9');t.value='';t.dispatchEvent(new Event('input'));return 1})()")
        P.click("alice", "Close")
        behind(P, "alice")
        press(P, "bob", "Review the login redirect change", "Give the result")
        P.fill("bob", "The result", "Fine, with one change: reject protocol-relative URLs.")
        press(P, "bob", "Review the login redirect change", "Give it")
        P.see("alice", "Done at")
        f = told(P, "bob finished work you asked for in api", 60)
        P.check("alice's screen says bob finished it, once, without his words", len(f) == 1 and "protocol-relative" not in f[0],
                shown(P, "alice"))
        P.check("the row says Seen while it is new", S.until(lambda: "Review the login" in news(P)[0] and "Done at" in news(P)[0], 10), news(P))
        P.check("... as new, not as something that waits", news(P)[1] == "Huddle" and "Review the login" not in news(P)[2], news(P))
        P.do("alice", "eval", js="document.querySelector('#scroll').scrollTop=0;1")
        P.do("alice", "size", width=1280, height=400)  # (taller, the row itself is in view as the page opens, and says it)
        w = pill(P, "alice")
        P.check("the line at the top names it", "bob finished Review the login redirect change" in w, w)
        P.do("alice", "size", width=1440, height=900)
        pictures(P, "alice", "done-pill", "document.querySelector('header')")
        pictures(P, "alice", "new-in-row", "[...document.querySelectorAll('#tasks9 .tsk9r button')].find(b=>b.textContent.trim()==='Seen')")
        press(P, "alice", "Review the login redirect change", "Seen")
        P.check("Seen beside the row: no longer new", S.until(lambda: not news(P)[0], 15), news(P))
        # declined, in the terminal: told as the others are
        no = idof(P.cli("alice", "task", "ask", "bob", "Update the changelog"))
        S.until(lambda: "Update the changelog" in P.cli("bob", "task", "list"), 30)
        P.cli("bob", "task", "decline", no, "No time this week.")
        d = told(P, "bob declined work you asked for in api", 200)
        P.check("alice's screen says bob declined it, once, without his words", len(d) == 1 and "No time" not in d[0], shown(P, "alice"))
        P.check("what bob himself answers is not told to bob", not shown(P, "bob", "work you asked for"), shown(P, "bob"))

        # a session's exact address: at the end of its head on the page, and in the panel a teammate's row opens
        P.do("alice", "eval", js="HUD.nav.session(HUD.core.view().sessions.find(s=>s.mine&&!s.end).id);1")
        P.see("alice", "Copy its address", ms=20000)
        pictures(P, "alice", "address-head", "document.querySelector('header')")
        got = copies(P, "alice", "Copy its address")
        P.check("alice's session: its address is copied, and the button says so", got[1] and re.fullmatch(r"alice/[\w-]+", got[0] or ""), got)
        P.do("alice", "eval", js="HUD.nav.project('api');HUD.core.openSide({talk:HUD.core.view().sessions.find(s=>s.person==='bob'&&!s.end).id});1")
        P.see("alice", "Copy its address", ms=20000)
        pictures(P, "alice", "address-panel", "document.querySelector('#side .tk2:last-child')")
        got = copies(P, "alice", "Copy its address")
        P.check("bob's session: the address copied is one huddle send takes", got[1] and re.fullmatch(r"bob/[\w-]+", got[0] or ""), got)
        sent = P.cli("alice", "send", got[0], "Is the staging copy back?")
        P.check("huddle send takes it", "no session" not in sent.lower() and "bob/" in sent, sent)
        P.do("alice", "eval", js="document.querySelector('#shut')?.click();1")
        P.check("alice's page puts it after what is open", P.do("alice", "eval",
                js="(L=>L.indexOf('done')>=0&&!L.slice(L.indexOf('done')).some(s=>/asked|taken|blocked/.test(s)))([...document.querySelectorAll('#tasks9 .tsk9r')].map(r=>r.dataset.state))"))

        # 4. bob's agent asks alice: her page says whose agent, for whom
        out = tool(mb, 11, "ask_task", {"to": "alice", "title": "Look at the slow migration",
                                         "goal": "The 0042 migration takes four minutes on the staging copy."})
        P.check("bob's agent is told it was asked", "Asked alice" in out, out)
        P.see("alice", "bob\u2019s Claude Code asked you, for bob")
        listed = tool(ma, 12, "tasks", {})
        P.check("alice's agent reads it fenced, as information", "<huddle-task" in listed and "no permission" in listed.lower()
                or "gives no right" in listed.lower(), listed[:1500])

        bs = S.until(lambda: P.do("alice", "eval", js="(HUD.core.view().sessions||[]).filter(s=>s.person==='bob'&&!s.end).map(s=>s.id)[0]||''"), 10) or ""
        # 5. alice's agent prepares a handover for bob's session; she reads it whole, changes it, sends it
        out = tool(ma, 13, "hand_over", {"to": f"bob/{bs}", "title": "Finish the webhook retry logic",
                                          "goal": "Finish the retry logic for webhook delivery.",
                                          "decisions": "Exponential backoff, capped at 10 minutes. No retries for 4xx.",
                                          "remaining": "Wire the cap into config; add a test for the 410 case.",
                                          "tests": "cargo test webhook (14 passed)", "files": ["src/webhook/retry.rs", "src/config.rs"]})
        P.check("nothing goes to bob before alice sends it", "Nothing went to bob" in out, out)
        P.check("not even listed on bob's computer", "webhook" not in P.cli("bob", "task", "list"))
        P.see("alice", "Your Claude Code prepared a handover for bob")
        P.click("alice", "Read and send")
        P.see("alice", "What you see here is what bob gets")
        P.fill("alice", "Title", "Finish the webhook retries")
        P.fill("alice", "Tests run", "")
        # the day drawn anew with the handover open leaves the panel where alice scrolled to
        at = "(()=>{const S=document.querySelector('#side'),f=document.querySelector('#ask9');return [S.scrollTop,Math.round(f.getBoundingClientRect().top)]})()"
        P.do("alice", "size", width=1440, height=600)
        P.do("alice", "eval", js="document.querySelector('#side').scrollTop=120")
        time.sleep(0.5)
        y = P.do("alice", "eval", js=at)
        for _ in range(12):
            P.do("alice", "eval", js="HUD.core.redraw()")
            time.sleep(0.3)
        y2 = P.do("alice", "eval", js=at)
        P.check("a redraw with the handover open leaves it where it was on the screen", y[0] > 0 and abs(y2[1] - y[1]) < 2,
                f"scroll and top {y} then {y2}")
        P.do("alice", "size", width=1440, height=900)
        P.shot("alice", "handover")
        P.check("the draft stands once among the rows, and its words to change once, in the panel", P.do("alice", "eval",
                js="[...document.querySelectorAll('#tasks9 .nm9')].filter(e=>/webhook/.test(e.textContent)).length===1&&document.querySelectorAll('#ask9').length===1"))
        P.click("alice", "Send to bob")
        P.see("bob", "Finish the webhook retries")
        show = P.cli("bob", "task", "show", next(l.split()[0] for l in P.cli("bob", "task", "list").splitlines()
                                                 if "webhook" in l))
        P.check("bob gets the decisions and what remains", "Exponential backoff" in show and "410 case" in show, show)
        P.check("bob is told his session is on another branch", "your session is on retry-cap" in show, show)
        P.check("the tests line alice emptied did not go", "cargo test webhook" not in show, show)
        # (its title in Now goes to the row; the row's own title opens it)
        P.do("bob", "eval", js="[...document.querySelectorAll('#tasks9 .nm9')].find(e=>e.textContent==='Finish the webhook retries').click()")
        P.see("bob", "your session is on retry-cap")
        P.see("bob", "A task gives no right")
        P.see("bob", "It reached your computer.")

        # 6. bob's computer off: what alice asks waits, and goes when it is back; a restart forgets nothing
        mb.kill(); bg.remove(mb) if mb in bg else None
        P.cli("bob", "stop", timeout=60)
        S.until(lambda: "Not on bob" in P.cli("alice", "task", "ask", "bob", "Check the staging certificate",
                                              "--goal", "It expires on Friday.", "--key", "cert-1"), 60)
        cert = idof(P.cli("alice", "task", "ask", "bob", "Check the staging certificate", "--goal", "x", "--key", "cert-1"))
        P.see("alice", "Not on bob\u2019s computer yet", ms=30000)
        P.shot("alice", "away")
        P.cli("bob", "status")
        P.check("it arrives when bob's computer is back",
                S.until(lambda: "Check the staging certificate" in P.cli("bob", "task", "list"), 60), P.cli("bob", "task", "list"))
        P.check("bob's restart forgot nothing", "Review the login redirect change" in P.cli("bob", "task", "list", "--all"))
        P.see("alice", "On bob\u2019s computer since", ms=30000)
        mb = PD.mcp(W, "bob", "b1", cb)

        # 7. alice cancels one; bob's page says so
        c = idof(P.cli("alice", "task", "ask", "bob", "Pair on the release notes"))
        P.see("alice", "Pair on the release notes")
        press(P, "alice", "Pair on the release notes", "Cancel it")
        P.see("bob", "alice cancelled it")

        # 8. bob leaves the project before taking one: he can no longer take it, and both are told who left
        lost = idof(P.cli("alice", "task", "ask", "bob", "Drop the old feature flag"))
        S.until(lambda: "Drop the old feature flag" in P.cli("bob", "task", "list"), 30)
        P.in_terminal("alice", "project", "remove", "api", "bob")
        r = S.until(lambda: (lambda o: o if "no longer in" in o else None)(P.cli("bob", "task", "take", lost[:10])), 30) or \
            P.cli("bob", "task", "take", lost[:10])
        P.check("bob can no longer take it", "no longer in" in r, r)
        P.see("alice", "bob is no longer in api")
        P.check("nothing came to alice of it", "took it" not in P.cli("alice", "task", "show", lost[:10]))
        P.shot("alice", "left")

        # 9. bob's Huddle too old to take tasks: alice is told, nothing is sent
        mb.kill()
        P.cli("bob", "stop", timeout=60)
        env = {**P.env("bob"), "HUDDLE_TEST_NO_FEATURE": "tasks-v1"}
        subprocess.run([P.bins["bob"], "task", "list"], env=env, capture_output=True, timeout=60)
        P.in_terminal("alice", "project", "add", "api", "bob")
        S.until(lambda: re.search(r"direct \d|relay \d", P.cli("alice", "team").split("  bob ", 1)[-1][:200]), 60)
        last = [""]
        r = S.until(lambda: (lambda o: (last.__setitem__(0, o), o if "too old" in o else None)[1])(P.cli("alice", "task", "ask", "bob", "Anything")), 60)
        P.check("alice is told bob's Huddle is too old, and nothing was sent", bool(r) and "nothing was sent" in r, r)
        P.check(f"the run took {time.time() - t0:.0f} s", True)
    except S.Step as e:
        P.check("a step could not be taken", False, e)
        for w in ("alice", "bob"):
            print(f"--- {w}: page\n" + P.text(w)[-1200:] + f"\n--- {w}: task list --all\n" + P.cli(w, "task", "list", "--all"))
    finally:
        for p in bg:
            try:
                p.kill()
            except Exception:
                pass
        P.finish()
    sys.exit(0 if all(ok for _, ok in P.results) else 1)


if __name__ == "__main__":
    main()
