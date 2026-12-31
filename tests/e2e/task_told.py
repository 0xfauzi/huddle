#!/usr/bin/env python3
"""What the one who asked for work is told, and where a press on the computer's own notification of it leads, as two
people with two real daemons and their pages.

alice and bob share two projects, api and web. bob's computer is off when alice asks him for work in the page; when it
is back its Huddle stands in for one too old to take tasks (`HUDDLE_TEST_NO_FEATURE=tasks-v1`). The task's line then
says that it did not reach bob, why, and what alice can do, in the page and on the command line, and a press on
Write to bob opens a message with the task in it. Once bob's Huddle takes tasks again it arrives by itself.

Then each has the day of web in view while the other asks, or answers, in api: a press on the notification opens the day
of api with the task's row there, on the page that is open and, with none open, on the one the press opens."""
import os, re, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S
from page_back_live import notifying, press
from page_p2p import second_computer
from tasks import behind, idof, pictures, press as act

ROW = "[...document.querySelectorAll('#tasks9 .tsk9r')].find(r=>r.querySelector('.nm9')?.textContent===%r)"


def row(P, who, title):
    return P.do(who, "eval", js="(r=>r?r.innerText:'')(" + ROW % title + ")") or ""


def shows(P, who):
    """The project whose day is in view, and whether it is the project's day at all."""
    return P.do(who, "eval", js="[HUD.nav.where()||'',document.querySelector('header h1')?.innerText||'',document.querySelector('#tasks9')?.innerText||'']")


def linked(P):
    S.until(lambda: re.search(r"direct \d|relay \d", P.cli("alice", "team").split("  bob ", 1)[-1][:200]), 60)


def old(P, who, on):
    """`who`'s Huddle starts again as one too old to take tasks, or as itself."""
    P.cli(who, "stop", timeout=60)
    env = {**P.env(who), **({"HUDDLE_TEST_NO_FEATURE": "tasks-v1"} if on else {})}
    subprocess.run([P.bins[who], "task", "list"], env=env, capture_output=True, timeout=60)


def main():
    P = S.Part("task_told", {"alice": "mbp", "bob": "xps", "alice2": "air"})
    try:
        notifying(P)
        S.team_cli(P)
        for w in ("alice", "bob"):
            P.cli(w, "setup", "--no-service")
        for p in ("api", "web"):
            P.cli("alice", "project", "create", p, "--repo", "acme/" + p)
            P.in_terminal("alice", "project", "add", p, "bob")
        linked(P)
        S.until(lambda: "web" in P.cli("bob", "project"), 30)
        second_computer(P)
        P.open_huddle("alice")
        P.do("alice", "eval", js="HUD.nav.project('api');1")
        P.see("alice", "Ask for work")

        # 1. asked while bob's computer is away; it comes back with a Huddle too old for tasks
        title = "Review the login redirect change"
        P.cli("bob", "stop", timeout=60)
        S.until(lambda: "bob" in P.cli("alice", "team") and not re.search(
            r"direct \d|relay \d", P.cli("alice", "team").split("  bob ", 1)[-1][:200]), 60)
        P.click("alice", "Ask for work")
        P.fill("alice", "Title", title)
        P.fill("alice", "Goal", "Check that the redirect keeps the next parameter.")
        P.click("alice", "Send to bob")
        P.check("while bob is away the line says it goes when he is back", S.until(
            lambda: "It goes when it is back" in row(P, "alice", title), 30), row(P, "alice", title))
        behind(P, "alice")
        old(P, "bob", True)
        linked(P)
        got = S.until(lambda: (lambda t: t if "too old" in t else None)(row(P, "alice", title)), 20) or row(P, "alice", title)
        P.check("the task's line says it did not reach bob, and why", "did not reach bob" in got and "too old" in got, got)
        P.check("... and what happens once bob updates", "update" in got, got)
        P.do("alice", "eval", js="HUD.nav.place('team');1")
        lost = "(HUD.told?.waits||[]).filter(t=>/did not reach bob$/.test(t.title)).length"
        P.check("away from that day, the page says it as something for alice", S.until(lambda: P.do("alice", "eval",
                js=lost) == 1 and P.do("alice", "eval", js="/^\\(\\d/.test(document.title)&&!document.querySelector('#waits').hidden"), 10),
                P.text("alice")[:1500])
        if os.environ.get("HUDDLE_STORY_SHOTS"):
            P.shot("alice", "too-old-elsewhere")
        notes = lambda: [l for l in S.text_of(os.path.join(P.hh("alice"), "notified")).splitlines() if "did not reach bob" in l]
        P.check("alice's computer said so once, without the task's words", S.until(notes, 10) and len(notes()) == 1 and "redirect" not in notes()[0], notes())
        P.do("alice", "eval", js="HUD.nav.project('api');1")
        S.until(lambda: "did not reach bob" in row(P, "alice", title), 10)
        act(P, "alice", title, "Seen")
        P.check("read, it waits for her no more, and the row still says it", S.until(lambda: P.do("alice", "eval", js=lost) == 0, 15)
                and "did not reach bob" in row(P, "alice", title), row(P, "alice", title))
        out = P.cli("alice", "task", "list")
        P.check("the command line says the same", "too old" in out, out)
        pictures(P, "alice", "too-old", ROW % title)
        P.do("alice", "eval", js="(" + ROW % title + ").querySelector('button.k').click();1")
        P.check("Write to bob opens a message with the task in it", S.until(lambda: P.do("alice", "eval",
                js="(t=>!!t&&/Review the login redirect change/.test(t.value)&&/next parameter/.test(t.value))(document.querySelector('#wtext9'))"), 10),
                P.text("alice")[-800:])
        P.do("alice", "eval", js="(()=>{const t=document.querySelector('#wtext9');t.value='';t.dispatchEvent(new Event('input'));return 1})()")
        P.click("alice", "Close")
        old(P, "bob", False)
        P.check("once bob's Huddle takes tasks, it arrives by itself", S.until(
            lambda: title in P.cli("bob", "task", "list"), 60), P.cli("bob", "task", "list"))
        P.check("and alice's line says so", S.until(
            lambda: "On bob\u2019s computer since" in row(P, "alice", title), 30), row(P, "alice", title))

        # 2. a press on the notification, with another project's day in view when it came
        on = "!!document.activeElement?.closest?.('#tasks9 .tsk9r')&&document.activeElement.closest('.tsk9r').querySelector('.nm9').textContent"

        def leads(who, words, title):
            """`who` has the day of web in view, then closes the page; a press on the notification opens one."""
            P.do(who, "eval", js="HUD.nav.project('web');1")
            S.until(lambda: "web" in shows(P, who)[1], 10)
            time.sleep(1)
            P.B("close", who)
            P.opened.pop(who, None)
            before = press(P, who, words, 200)
            files = S.until(lambda: S.text_of(os.path.join(P.D, "opened-" + who)).split()[before:] or None, 30) or []
            P.check(f"{who}: the press opens the page", bool(files), files)
            if not files:
                return
            P.B("open", who, file=files[-1], width=1440, height=900, scale=1)
            P.opened[who] = True
            at = S.until(lambda: P.do(who, "eval", js=on), 30)
            P.check(f"{who}: in the task's project, the keyboard at its row", at in title and "api" in shows(P, who)[1],
                    [at, P.do(who, "eval", js="document.activeElement?.outerHTML.slice(0,200)"), shows(P, who),
                     S.text_of(os.path.join(P.hh(who), "notified"))[-600:]])

        P.open_huddle("bob")
        behind(P, "bob")
        two = idof(P.cli("alice", "task", "ask", "bob", "Bump the TLS library", "--project", "api"))
        leads("bob", "alice asked you for work in api", ("Bump the TLS library", title))  # (told of both at once)
        behind(P, "alice")
        P.cli("bob", "task", "decline", two, "No time this week.")
        leads("alice", "bob declined work you asked for in api", ("Bump the TLS library",))

        # 3. what alice reads on one of her two computers is read on the other
        unread = "(HUD.told?.news||[]).filter(t=>/^bob declined /.test(t.title)).length"
        P.open_huddle("alice2")
        P.check("the answer is new on her other computer too", S.until(lambda: P.do("alice2", "eval", js=unread) == 1, 30),
                P.do("alice2", "eval", js="JSON.stringify(HUD.told?.news||[])"))
        act(P, "alice", "Bump the TLS library", "Seen")
        P.check("read on one, it is not new on the other", S.until(lambda: P.do("alice2", "eval", js=unread) == 0, 20),
                [P.do(w, "eval", js="JSON.stringify(HUD.told?.news||[])") for w in ("alice", "alice2")])
    except S.Step as e:
        P.check("a step could not be taken", False, e)
        for w in ("alice", "bob"):
            print(f"--- {w}: task list --all\n" + P.cli(w, "task", "list", "--all"))
    finally:
        P.finish()
    sys.exit(0 if all(ok for _, ok in P.results) else 1)


if __name__ == "__main__":
    main()
