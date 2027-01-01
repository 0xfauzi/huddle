"""What of a project reaches the computer's own notification (issue 23), as two people use their pages, against two
real daemons (page_story's Part, page_back_live's live session). Huddle's stand-in for notify-send writes down each
notification it is asked to show (`notified` in the person's Huddle folder).

    cargo build && NODE_PATH=$(npm root -g) python3 tests/e2e/page_notify.py

alice hosts a live session in project api; bob may watch it. It checks, in order:
- by default a notification names who and what, never the words: alice's knock shows bob that she asks him to look,
  and bob's "Can we pair at three?", held for alice, shows her that a message from bob is held, both without words;
- a teammate's link that drops and comes back tells nothing again: bob is not told twice that he may join, nor
  alice that he came in;
- a turn of hers that finishes is not told until she chooses it in the project's panel; then it is; muted, it is not;
- bob's quiet hours for api keep alice's next knock off his screen while his page has it, and when they end it is
  told once ("While it was quiet"); so is what became of work he asked alice for (blocked), which he can also choose
  not to be shown at all.
`choices`, apart (no live session):
- what the writer of a message reads is the project's it belongs to: a project bob is not in, muted, changes nothing of
  it; one he is in does, in every project of his;
- a finished turn of a session in no project shows once she chooses it on This computer, and none of a project with it;
- quiet hours written as 10pm are 22:00, in what Huddle says, in the file and on the panel's bar.
Pictures of the panel go to HUDDLE_STORY_SHOTS: 1440x900, 1280x640 and 720, light and dark.
"""
import json, os, re, signal, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
from page_story import Step, until, text_of
from page_messages import Agent
from page_back_live import live_pair, notifying, ev, api, send, settle

T0 = time.time()


def shown(P, who):
    """What `who`'s computer showed, one notification a line (the stand-in's arguments)."""
    return [l for l in text_of(os.path.join(P.hh(who), "notified")).splitlines() if l.strip()]


def shown_with(P, who, words, secs=30):
    return until(lambda: [l for l in shown(P, who) if words in l], secs) or []


def behind(P, who):
    """`who` works in another window: the page is open but not in front, so the screen is where things show."""
    ev(P, who, "(()=>{document.hasFocus=()=>false;dispatchEvent(new Event('blur'));return 1})()")


def hhmm(t):
    return time.strftime("%H:%M", time.localtime(t))


def panel(P, who):
    P.click(who, "Project", within="Navigation", withinRole="navigation")
    if P.B("count", who, text="Approval rules", exact=True).get("value"):
        return
    P.click(who, "api settings: members, repositories, approval rules")
    P.see(who, "Desktop notifications", ms=20000)
    P.see(who, "Something is waiting for you", ms=20000)


def write(P, words):
    """bob writes to alice's live session and asks for it to be shown on her screen (the page's Write, notify)."""
    to = until(lambda: next((s["session"] for s in (api(P, "bob", "writeTo()") or {}).get("sessions", [])
                             if s["person"] == "alice" and s["status"] != "offline"), None), 30)
    if not to:
        raise Step("bob's Huddle lists no session of alice's to write to")
    one = '[{"kind":"session","session":%s}]' % json.dumps(to)
    r = api(P, "bob", f"writeSend({one},{json.dumps(words)},{{notify:true}})")
    if not r or r.get("error"):
        raise Step(f"bob could not write: {r}")
    return r["recipients"][0]


def view_of(P, who):
    """The sessions `who`'s Huddle has now, as the page reads them (`huddle history view`, which only reads)."""
    try:
        return json.loads(P.cli(who, "history", "view")).get("sessions", [])
    except ValueError:
        return []


def alice_online(P, on):
    return until(lambda: (lambda ss: ss and all(bool(s.get("online")) == on for s in ss))(
        [s for s in view_of(P, "bob") if s["person"] == "alice" and s.get("hosted")]), 40, step=1)


def knock(P, who, to, words):
    r = api(P, who, "together({act:'knock',to:%s,words:%s})" % (json.dumps(to), json.dumps(words)))
    if not r or not r.get("ok"):
        raise Step(f"{who} could not ask {to} to look: {r}")
    return r


def choose(P, who, words, on):
    """One of the panel's switches, pressed as a person does, and what it then says."""
    P.do(who, "eval", js="(()=>{const b=[...document.querySelectorAll('.ntf9 [role=switch]')].find(b=>b.textContent.includes(%s));b.scrollIntoView({block:'center'});b.click();return 1})()" % json.dumps(words))
    return until(lambda: ev(P, who, "[...document.querySelectorAll('.ntf9 [role=switch]')].find(b=>b.textContent.includes(%s))?.getAttribute('aria-checked')" % json.dumps(words)) == str(on).lower(), 10)


def quiet(P, who, a, b):
    """The project's quiet hours, from `a` to `b` (HH:MM) to the minute, which the bar's quarters of an hour cannot say."""
    for what, t in (("quiet_from", a), ("quiet_to", b)):
        api(P, who, "setting('notify.projects.api.%s','%s')" % (what, t))
    want = 'quiet_to = "%s"' % b
    if not until(lambda: want in text_of(os.path.join(P.hh(who), "config.toml")), 10):
        raise Step(f"{who}'s quiet hours were not kept: " + text_of(os.path.join(P.hh(who), "config.toml")))


def pictures(P, who, name):
    """The panel's part at 1440x900, 1280x640 and 720, light and dark, scrolled to its heading."""
    for w, h_, dark, tag in ((1440, 900, False, "1440"), (1280, 640, False, "1280x640"), (720, 900, False, "720"),
                             (1440, 900, True, "1440-dark"), (1280, 640, True, "1280x640-dark"), (720, 900, True, "720-dark")):
        P.do(who, "size", width=w, height=h_)
        P.do(who, "dark", dark=dark)
        time.sleep(.8)
        ev(P, who, "(()=>{const e=[...document.querySelectorAll('#side h3,#side9 h3')].find(x=>/screen/.test(x.textContent));"
                   "e&&e.scrollIntoView({block:'start'});return 1})()")
        time.sleep(.4)
        P.shot(who, f"{name}-{tag}")
    P.do(who, "size", width=1440, height=900)
    P.do(who, "dark", dark=False)


def part():
    P = S.Part("notify", {"alice": "mbp", "bob": "xps"})
    try:
        notifying(P)
        live_pair(P, drive=False, join=False)
        print(f"[{time.time() - T0:.0f}s] alice's live session runs", flush=True)
        behind(P, "alice")

        # ---- bob: a session he may join, and alice's knock; who and what, never the words ----
        j = shown_with(P, "bob", "shared api-claude with you")
        P.check("bob's screen says alice lets him watch her session (he may join it)", j, shown(P, "bob"))
        knock(P, "alice", "bob", "Look at the parser please")
        k = shown_with(P, "bob", "invited you to look at")
        P.check("alice's knock reaches bob's screen: she asks him to look", k, shown(P, "bob"))
        P.check("... without her words (none show unless he chose so)",
                k and not any("parser" in l for l in shown(P, "bob")), shown(P, "bob"))

        # ---- alice's link drops and comes back: bob is told nothing again ----
        before = len(shown(P, "bob"))
        pid = P.pid("alice")
        os.kill(pid, signal.SIGSTOP)
        try:
            P.check("bob's Huddle sees alice's computer away", alice_online(P, False))
        finally:
            os.kill(pid, signal.SIGCONT)
        P.check("... and back", alice_online(P, True))
        time.sleep(6)
        P.check("when alice's link is back, bob's screen tells him nothing again", len(shown(P, "bob")) == before,
                shown(P, "bob")[before:])
        print(f"[{time.time() - T0:.0f}s] alice's link dropped and came back", flush=True)

        # ---- bob joins; his link drops and comes back: alice is told once that he came ----
        P.open_huddle("bob")
        P.click("bob", "Join", ms=30000)
        P.click("bob", "Open", ms=30000)
        came = shown_with(P, "alice", "bob joined api-claude")
        P.check("alice's screen says bob came into her session", came, shown(P, "alice"))
        pid = P.pid("bob")
        os.kill(pid, signal.SIGSTOP)
        try:
            time.sleep(12)  # past the 8 s after which a silent link counts as lost
        finally:
            os.kill(pid, signal.SIGCONT)
        until(lambda: "bob\nfollows" in P.text("alice"), 40, step=1)
        time.sleep(6)
        n = len([l for l in shown(P, "alice") if "bob joined api-claude" in l])
        joins = len([l for l in text_of(os.path.join(P.hh("alice"), "daemon.log")).splitlines() if "joined a hosted session" in l])
        P.check("bob's link dropped and he joined again (alice's Huddle saw two joins)", joins >= 2, joins)
        P.check("after bob's link dropped and came back, alice was told once that he came in", n == 1, shown(P, "alice"))
        print(f"[{time.time() - T0:.0f}s] bob's link dropped and came back", flush=True)

        # ---- alice: what bob writes to her session is held for her; the screen says so, not his words ----
        behind(P, "alice")
        write(P, "Can we pair at three?")
        m = shown_with(P, "alice", "Held message from bob")
        P.check("bob's message, held for alice, reaches her screen as held, from bob", m and "bob" in m[0], shown(P, "alice"))
        P.check("... and not its words", m and not any("pair at three" in l for l in shown(P, "alice")), shown(P, "alice"))

        # ---- a finished turn: told only once she chooses it, and not while the project is muted ----
        send(P, "alice", "Count the tests")
        P.see("alice", "fake reply to: Count the tests", ms=30000)
        time.sleep(4)
        P.check("by default, her finished turn does not reach her screen",
                not any("finished its turn" in l for l in shown(P, "alice")), shown(P, "alice"))
        panel(P, "alice")
        P.check("the switch says her finished turns show", choose(P, "alice", "Your session finishes a turn", True))
        cfg = text_of(os.path.join(P.hh("alice"), "config.toml"))
        P.check("the choice is kept on alice's computer only, for project api", "[notify.projects.api]" in cfg
                and "finished = true" in cfg and "notify" not in text_of(os.path.join(P.hh("bob"), "config.toml")), cfg)
        pictures(P, "alice", "panel")
        P.click("alice", "Close")
        P.click("alice", "Session", within="Navigation", withinRole="navigation")
        behind(P, "alice")
        send(P, "alice", "Count them again")
        P.see("alice", "fake reply to: Count them again", ms=30000)
        f = shown_with(P, "alice", "finished its turn", 20)
        P.check("chosen, her finished turn reaches her screen", f, shown(P, "alice"))
        panel(P, "alice")
        P.check("muted with one switch", choose(P, "alice", "Desktop notifications", False) is not None)
        P.see("alice", "Notifications for api are muted", ms=10000)
        pictures(P, "alice", "muted")
        P.click("alice", "Close")
        P.click("alice", "Session", within="Navigation", withinRole="navigation")
        behind(P, "alice")
        before = len(shown(P, "alice"))
        send(P, "alice", "Once more")
        P.see("alice", "fake reply to: Once more", ms=30000)
        time.sleep(7)
        P.check("muted, her finished turn does not reach her screen", len(shown(P, "alice")) == before,
                shown(P, "alice")[before:])
        print(f"[{time.time() - T0:.0f}s] finished turns and mute", flush=True)

        # ---- bob's quiet hours: alice's knock is kept back, then told once when they end ----
        work = re.search(r"01[0-9A-HJKMNP-TV-Z]{24}", P.cli("bob", "task", "ask", "alice", "Check the staging copy")).group(0)
        until(lambda: "Check the staging copy" in P.cli("alice", "task", "list"), 30)
        now = time.time()
        panel(P, "bob")
        P.check("quiet hours switched on: from 22:00 to 08:00", choose(P, "bob", "Quiet hours", True) and until(
            lambda: 'quiet_to = "08:00"' in text_of(os.path.join(P.hh("bob"), "config.toml")), 10),
                text_of(os.path.join(P.hh("bob"), "config.toml")))
        pictures(P, "bob", "quiet-night")
        ev(P, "bob", "(()=>{const e=document.querySelector('.ntf9 .kq9 .e.a');e.focus();e.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',shiftKey:true,bubbles:true}));return 1})()")
        P.check("its bar, moved an hour earlier with the arrows, is kept", until(
            lambda: 'quiet_from = "21:00"' in text_of(os.path.join(P.hh("bob"), "config.toml")), 10),
                text_of(os.path.join(P.hh("bob"), "config.toml")))
        quiet(P, "bob", hhmm(now - 120), hhmm(now + 1800))
        pictures(P, "bob", "quiet")
        behind(P, "bob")
        before = len(shown(P, "bob"))
        knock(P, "alice", "bob", "Second look, at the tests")
        P.cli("alice", "task", "blocked", work, "The certificate expired.")
        time.sleep(8)
        P.check("in bob's quiet hours for api, alice's knock does not reach his screen", len(shown(P, "bob")) == before,
                shown(P, "bob")[before:])
        P.see("bob", "alice asks you to look at", ms=10000)
        P.check("... it waits on his page all the same", True)
        quiet(P, "bob", hhmm(now - 120), hhmm(now - 60))
        q = shown_with(P, "bob", "While it was quiet", 20)
        P.check("when they end, what came meanwhile and still waits is told once: 'While it was quiet'", q,
                shown(P, "bob")[before:])
        P.check("... naming alice's ask, not her words", q and "alice invited you to look at" in q[0]
                and "tests" not in q[0], q)
        P.check("... and that alice is blocked on what he asked for, once, not her words", q and "alice is blocked on your task in api"
                in q[0] and "certificate" not in q[0] and len([l for l in shown(P, "bob") if "alice is blocked" in l]) == 1, q)
        print(f"[{time.time() - T0:.0f}s] quiet hours", flush=True)

        # ---- bob chooses not to be shown what becomes of work he asked for: his page says it all the same ----
        panel(P, "bob")
        P.check("the switch says work he asked for does not show", choose(P, "bob", "Task updates", False))
        pictures(P, "bob", "answers")
        P.check("the choice is kept on bob's computer", "answers = false" in text_of(os.path.join(P.hh("bob"), "config.toml")),
                text_of(os.path.join(P.hh("bob"), "config.toml")))
        before = len(shown(P, "bob"))
        P.cli("alice", "task", "done", work, "The staging copy is back.")
        P.check("Now on bob's page says it is new for him", until(lambda: "alice completed Check the staging copy" in P.text("bob"), 20),
                P.text("bob")[-1500:])
        time.sleep(8)
        P.check("... and nothing shows on his screen", len(shown(P, "bob")) == before, shown(P, "bob")[before:])
    except Step as e:
        P.check("the part went on to its end", False, e)
    except Exception as e:
        P.check("the part went on to its end", False, repr(e)[:1500])
        for w in P.opened:
            try:
                P.shot(w, f"failed-{w}")
            except Exception:
                pass
    finally:
        P.finish()
    return P


def choices():
    P = S.Part("choices", {"alice": "mbp", "bob": "xps"})
    agents = []
    try:
        notifying(P)
        S.team_cli(P)
        for w in ("alice", "bob"):
            P.cli(w, "setup", "--no-service")
        ca, cw = S.checkout(P, "alice"), S.checkout(P, "alice", "web")
        home = os.path.join(P.home("alice"), "code", "notes")
        os.makedirs(home)
        P.cli("alice", "project", "create", "api", "--repo", "acme/api")
        P.cli("alice", "project", "create", "web", "--repo", "acme/web")
        P.cli("alice", "project", "add", "api", "bob")
        agents = [Agent(P, "alice", d) for d in (ca, home)]
        agents[0].prompt("Make the parser faster")
        P.open_huddle("alice")
        P.open_huddle("bob")
        behind(P, "alice")

        def reads(words):
            r = write(P, words)
            return (r.get("screen") or {}).get("shown"), r.get("note")
        chosen = lambda p, f, v: api(P, "alice", "setting('notify.projects.%s.%s',%s)" % (p, f, json.dumps(v)))
        P.check("nothing chosen: bob reads that it shows", reads("One")[0] is True)
        chosen("web", "mute", True)
        r = reads("Two")
        P.check("a project he is not in is muted: he reads the same", r[0] is True, r)
        P.cli("alice", "project", "add", "web", "bob")
        until(lambda: "web" in P.cli("bob", "project"), 30)
        r = reads("Three")
        P.check("he is in that one too: what he writes in the other no longer says that it shows", r[0] is False and "waits on alice's page" in r[1], r)
        chosen("web", "mute", False)
        P.check("shown again, he reads so", reads("Four")[0] is True)
        chosen("api", "mute", True)
        r = reads("Five")
        P.check("the message's own project muted: it waits on her page, and not why", r[0] is False and "mute" not in r[1] and "quiet" not in r[1], r)
        chosen("api", "mute", False)

        # ---- a turn that ends in no project ----
        agents[1].prompt("Sort my notes")
        time.sleep(4)
        P.check("by default a finished turn in no project does not show", not any("finished its turn" in l for l in shown(P, "alice")), shown(P, "alice"))
        ev(P, "alice", "HUD.nav.place('computer');1")
        P.see("alice", "Your turn finishes", ms=20000)
        ev(P, "alice", "document.querySelector('[data-kit=\"sw:notify.finished\"],[data-k=\"sw:notify.finished\"]').click()")
        P.check("chosen on This computer, it is kept", until(lambda: "finished = true" in text_of(os.path.join(P.hh("alice"), "config.toml")), 10), text_of(os.path.join(P.hh("alice"), "config.toml")))
        ev(P, "alice", "document.querySelector('[data-kit=\"sw:notify.finished\"],[data-k=\"sw:notify.finished\"]').scrollIntoView({block:'center'})")
        for w, hgt, dark in ((1440, 900, False), (1280, 640, True), (720, 900, False)):
            P.B("size", "alice", width=w, height=hgt)
            P.B("dark", "alice", dark=dark)
            time.sleep(0.6)
            P.shot("alice", f"computer-{w}{'-dark' if dark else ''}")
        P.B("size", "alice", width=1440, height=900)
        P.B("dark", "alice", dark=False)
        agents[1].prompt("Sort them by day")
        f = shown_with(P, "alice", "finished its turn", 20)
        P.check("then it shows, and no project is named", f and "Your Claude Code session." in f[0], shown(P, "alice"))
        n = len(f)
        agents[0].prompt("And the lexer")
        time.sleep(5)
        P.check("a finished turn in a project shows only where that project chose it", len([l for l in shown(P, "alice") if "finished its turn" in l]) == n, shown(P, "alice"))

        # ---- 10pm ----
        r = api(P, "alice", "setting('notify.projects.api.quiet_from','10pm')")
        r2 = api(P, "alice", "setting('notify.projects.api.quiet_to','8 am')")
        P.check("10pm is understood, and said as 22:00", "start daily at 22:00" in json.dumps(r) and "end daily at 08:00" in json.dumps(r2), [r, r2])
        r = api(P, "alice", "setting('notify.projects.api.quiet_from','8')")
        P.check("a bare 8 is asked to be written in full", "22:00 or 10pm" in json.dumps(r), r)
        f = os.path.join(P.hh("alice"), "config.toml")
        t = text_of(f)
        P.check("the file holds the time it means", 'quiet_from = "22:00"' in t and 'quiet_to = "08:00"' in t, t)
        with open(f, "w") as o:
            o.write(t.replace('"22:00"', '"9:30 pm"'))
        v = until(lambda: (lambda v: v if v.get("quiet_from") == "21:30" else None)(api(P, "alice", "projectNotify('api')") or {}), 10)
        P.check("written by hand as 9:30 pm, the page reads 21:30", v, api(P, "alice", "projectNotify('api')"))
        ev(P, "alice", "HUD.nav.project('api');1")
        panel(P, "alice")
        b = until(lambda: (lambda t: t if "21:30" in (t or "") else None)(ev(P, "alice", "document.querySelector('.ntf9 .kq9')?.innerText")), 25)  # (the page reads a project's choices again after 15 s)
        P.check("and the bar stands there", b, ev(P, "alice", "document.querySelector('.ntf9 .kq9')?.innerText"))
        P.shot("alice", "bar")
    except Exception as e:
        P.check("the part went on to its end", False, repr(e)[:1500])
    finally:
        for a in agents:
            a.close()
        P.finish()
    return P


if __name__ == "__main__":
    P = choices() if "choices" in sys.argv else part()
    bad = [n for n, ok in P.results if not ok]
    print(f"{len(P.results) - len(bad)} of {len(P.results)} checks hold, in {time.time() - T0:.0f}s")
    sys.exit(1 if bad else 0)
