#!/usr/bin/env python3
"""Work asked for and handed over (issues 16, 17, 18), as two people with two real daemons and their pages.

alice and bob share the project api (acme/api); bob's checkout is on another branch. In the page alice asks bob for
work; bob takes it, says how it goes, is blocked, gives the result, and alice's page follows each. The same ask sent
twice with one key is one task. bob's agent asks alice, and her page says whose agent asked, for whom. bob's computer
goes off: what alice asks then waits, and arrives when it is back; a restart forgets nothing. alice's agent prepares a
handover for bob's session; alice reads it whole in the page, changes it and sends it; bob is told his session is on
another branch. alice cancels one; bob leaves the project before taking another and can no longer take it, and both
are told who left. Last, bob's Huddle stands in for one too old to take tasks, and alice is told nothing was sent.
No right comes with a task: the page and the agent are told so."""
import json, os, re, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S, page_rights as R, page_day as PD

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
          "const bs=r?[...r.querySelectorAll('button')]:[],b=bs.find(b=>b.textContent===%s);"
          # (an answer behind "Other answers" is one press further)
          "const o=!b&&bs.find(b=>b.textContent==='Other answers');if(o){o.click();return false}if(b)b.click();return !!b})()") % (
        json.dumps(title), json.dumps(button))
    if not S.until(lambda: P.do(who, "eval", js=js), 20):
        raise S.Step(f"{who}: no {button} at {title}\n--- the page said:\n" + P.text(who)[-2500:])


def main():
    P = S.Part("tasks", {"alice": "mbp", "bob": "xps"})
    bg = []
    try:
        t0 = time.time()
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
        P.see("alice", "Work asked for")
        P.check("nothing asked yet is said in words", "Nobody in api has asked for work yet" in P.text("alice"), P.text("alice")[-600:])

        # 1. alice asks bob in the page; bob's page and command line have it, and it waits for him (black bar).
        P.click("alice", "Ask for work")
        P.fill("alice", "Title", "Review the login redirect change")
        P.fill("alice", "Goal", "Check that the redirect keeps the next parameter and refuses other hosts.")
        P.fill("alice", "Done when", "bob says it is fine, or lists what to change.")
        P.see("alice", "What you see here is what bob gets")
        P.click("alice", "Send to bob")
        P.see("bob", "Review the login redirect change")
        P.see("bob", "alice asked you")
        P.see("bob", "Review the login redirect change waits for you to take it or decline it")
        P.see("alice", "Review the login redirect change waits for bob to answer")
        P.check("Now does not say nothing waits", "waits for anyone" not in P.text("alice") + P.text("bob"))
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
        press(P, "bob", "Review the login redirect change", "Take it")
        P.see("alice", "bob took it")
        P.see("bob", "You took it")
        press(P, "bob", "Review the login redirect change", "Say how it goes")
        P.fill("bob", "How it goes", "Read the diff; running the tests now.")
        press(P, "bob", "Review the login redirect change", "Send")
        P.see("alice", "Read the diff; running the tests now.")
        press(P, "bob", "Review the login redirect change", "Blocked")
        P.fill("bob", "What blocks it", "The staging database is down.")
        press(P, "bob", "Review the login redirect change", "Send")
        P.see("alice", "Blocked since")
        P.shot("alice", "blocked")
        press(P, "bob", "Review the login redirect change", "Give the result")
        P.fill("bob", "The result", "Fine, with one change: reject protocol-relative URLs.")
        press(P, "bob", "Review the login redirect change", "Give it")
        P.see("alice", "Done at")
        P.check("alice's page puts it under Done", "Done, declined or cancelled" in P.text("alice"))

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
        # the day drawn anew with the handover open leaves the page where alice scrolled to
        at = "(()=>{const S=document.querySelector('#scroll'),f=document.querySelector('#tasks9 .tsk9r.form');return [S.scrollTop,Math.round(f.getBoundingClientRect().top)]})()"
        P.do("alice", "eval", js="document.querySelector('#tasks9 .tsk9r.form').scrollIntoView({block:'center'})")
        time.sleep(0.5)
        y = P.do("alice", "eval", js=at)
        P.do("alice", "eval", js="HUD.core.redraw()")
        time.sleep(1)
        y2 = P.do("alice", "eval", js=at)
        P.check("a redraw with the handover open leaves it where it was on the screen", y[0] > 0 and abs(y2[1] - y[1]) < 2,
                f"scroll and top {y} then {y2}")
        P.shot("alice", "handover")
        P.check("the form is the row: the draft is not drawn twice", P.do("alice", "eval",
                js="document.querySelectorAll('#tasks9 .tsk9r:not(.form):not(.body) .nm9').length===[...document.querySelectorAll('#tasks9 .nm9')].filter(e=>!e.closest('.form')).length&&![...document.querySelectorAll('#tasks9 .tsk9r:not(.form) .nm9')].some(e=>/webhook/.test(e.textContent))"))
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
