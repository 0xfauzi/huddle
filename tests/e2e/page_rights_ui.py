"""Rights and checks on the page, by clicks: the screens of src/web/rights.js on three real daemons (alice founded acme;
alice and bob compared words; carol is in the team and the project with no right and compared no words). Every step
is what a person does: a click, a choice, a file chosen, a code typed into Huddle's window (its
stand-in, as in page_story.py). What happened is read off the other person's daemon, not off the page alone.

    build && clean python3 tests/e2e/page_rights_ui.py [part ...]

Parts (each with its own people, run side by side):
- give: alice gives bob "approve" over ONE session through Give a right and the window, then "drive" over the whole
  project for 2 hours, watching with it; bob's daemon has them; alice takes the session one back from the clock, and the page names
  it; bob drops one he got from his own page; alice takes back all; carol is told to compare words first.
- person: on bob's panel alice reaches bob's computers now, holds his agents' messages at once, and lets them be
  delivered again through the window. What bob may do is one control on Team, on the project's day and here.
- checks: the report read before it is saved, saved as it was shown; the relay keys; alice's record of approvals
  saved with its commands left out from her page, and checked on carol's page from the file; a changed copy does
  not hold.
- project: alice lets bob change the project through the window; takes its repository out, the page and the window
  naming the rules that go; ends it through the window; bob's daemon sees each. carol may change nothing.
"""
import json, os, re, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S  # noqa: E402
from page_story import Step, until  # noqa: E402
from page_rights import world, api, access, mine, person_of, window  # noqa: E402

SKIP = "[data-file],.rg-cmd"  # the report and the server command are shown verbatim: they are data, not the page's words


def js(P, who, code):
    r = P.B("eval", who, js=code)
    return r.get("value") if r.get("ok") else None


def place(P, who, where, o=None):
    js(P, who, f"HUD.nav.place({json.dumps(where)}{',' + json.dumps(o) if o else ''})")
    time.sleep(1.5)


def press(P, who, text, within=None):
    """Click the visible button or link whose words are `text`."""
    sel = json.dumps((within + " " if within else "") + "button")
    ok = until(lambda: js(P, who, f"(()=>{{const b=[...document.querySelectorAll({sel})].filter(e=>e.textContent.trim()==={json.dumps(text)}"
                                  "&&e.getClientRects().length);if(!b.length)return false;b[b.length-1].click();return true})()"), 10)
    if not ok:
        raise Step(f"{who}: no button {text!r} on the page:\n{P.text(who)[:1500]}")
    time.sleep(.6)


def pick(P, who, label, option=None, index=None):
    """A pick in a sentence: open the one called `label`, choose `option` (or the option at `index`)."""
    ok = until(lambda: js(P, who, "(()=>{const b=[...document.querySelectorAll('button.pick')].find(e=>(e.getAttribute('aria-label')||'')"
                                  f".startsWith({json.dumps(label + ':')}));if(!b)return false;b.click();return true}})()"), 10)
    if not ok:
        raise Step(f"{who}: no pick {label!r}:\n{P.text(who)[:1500]}")
    time.sleep(.3)
    chosen = js(P, who, "(()=>{const g=[...document.querySelectorAll('.opts9 button')];"
                        f"const o={json.dumps(option)}!==null?g.find(e=>e.textContent.trim()==={json.dumps(option)}):g[{index or 0}];"
                        "if(!o)return null;const t=o.textContent.trim();o.click();return t})()")
    if not chosen:
        raise Step(f"{who}: {label!r} has no option {option!r}")
    time.sleep(.5)
    return chosen


def code_on(P, who):
    q = ("(()=>{const s=[...document.querySelectorAll('[role=status]')].filter(e=>/Type this code/.test(e.innerText));"
         "return s.length?s[s.length-1].querySelector('strong').textContent.trim():null})()")
    c = until(lambda: js(P, who, q), 20)
    if not c:
        raise Step(f"{who}: the page shows no code for Huddle's window:\n{P.text(who)[:1500]}")
    return c


def confirm(P, who, cancel=False):
    return P.answer_window(who, code_on(P, who), cancel)


RIGHTS = "[...document.querySelectorAll('.rgs9 [role=switch]')].filter(b=>b.getClientRects().length)"


def switches(P, who):
    """The three rights as they stand on the page: watching in full, driving, approving."""
    return js(P, who, RIGHTS + ".map(b=>+(b.getAttribute('aria-checked')==='true'))")


def turn(P, who, right):
    P.click(who, right, role="switch", loose=True)


def control(P, who):
    """What the control says, wherever it stands: the heading, the lengths of time, each right (its time left out)."""
    return js(P, who, "(()=>{const s=" + RIGHTS + "[0];if(!s)return null;const a=s.closest('#side,#side9'),v=q=>[...a.querySelectorAll(q)].map(e=>e.innerText.trim());"
                      "return JSON.stringify([v('.rgh9 h3'),v('.rgw9>div>span'),v('.rgw9 [role=radio]'),v('.rgs9 .w').map(t=>t.replace(/\\s*Until.*/s,''))])})()")


def words(P, who, where):
    """The page's own words keep its rules; text shown verbatim (a report, a server command) is left out."""
    t = js(P, who, f"(()=>{{const m=document.querySelector('main')||document.body,c=m.cloneNode(true);"
                   f"c.querySelectorAll({json.dumps(SKIP)}).forEach(e=>e.remove());return c.innerText}})()") or ""
    bad = [why + f' ("{m.group(0)}")' for rx, why in S.BANNED for m in [rx.search(t)] if m]
    P.check(f"{who}: {where}: no emoji, em dash, gendered pronoun or terminal", not bad, bad)


def has(P, who, text, ms=15):
    return until(lambda: text in P.text(who), ms)


# ---- the parts ----
def part_give():
    P = world("ui-give")
    try:
        place(P, "alice", "rights")
        # nothing given either way: a sentence and the step, and no empty clock; the step names who can be given one
        P.check("alice: nothing given yet, said in a sentence, with Give a right and no empty clock",
                has(P, "alice", "No one may watch, approve in or drive your sessions.")
                and "Give a right" in P.text("alice") and not js(P, "alice", "!!document.querySelector('.rg-stage')"),
                P.text("alice")[:800])
        words(P, "alice", "rights, none given yet")
        press(P, "alice", "Give a right")
        P.click("alice", "carol", within="Who", withinRole="group")
        P.check("carol: no right can go to her yet, and why, with a way on", has(P, "alice", "Compare words with carol") and switches(P, "alice") == [],
                P.text("alice")[:900])
        P.click("alice", "bob", within="Who", withinRole="group")
        where = pick(P, "alice", "Sessions", index=1)
        P.check("alice: her open sessions in api can be chosen, each alone", where.endswith(" only"), where)
        where = where[:-5]
        # the window names a session as the page does (its label, else its prompt); where they differ the page says so
        called = re.search(r"window calls it (.+?)\.(?:\s|$)", P.text("alice"))
        turn(P, "alice", "Approve commands")
        text = confirm(P, "alice")
        P.check("the window says who gets what, over which session, and until when",
                "bob" in text and "approve" in text and (where in text or bool(called and called.group(1) in text)) and re.search(r"until \d\d:\d\d", text),
                (where, called and called.group(1), text))
        got = until(lambda: mine(access(P, "bob"), right="approve", grantor="alice", live=True), 30)
        P.check("bob's daemon: he may approve in that one session", got and got[0].get("session"), got)
        P.check("alice's page shows it on, and until when", until(lambda: switches(P, "alice") == [0, 0, 1], 15)
                and re.search(r"Approve commands\s+Until \d\d:\d\d", P.text("alice")), P.text("alice")[:900])
        pick(P, "alice", "Sessions", index=0)
        P.check("over every session of hers she gave him nothing: the one over a session stands under it",
                until(lambda: switches(P, "alice") == [0, 0, 0], 5)
                and js(P, "alice", "[...document.querySelectorAll('#side9 .rgl9 li')].map(e=>e.innerText).join()").startswith("Approve commands"), P.text("alice")[:900])
        P.click("alice", "2 h", role="radio", within="For how long", withinRole="radiogroup")
        # driving is of use only to one who may be there: watching comes with it, named in the same window
        turn(P, "alice", "Drive when you let them")
        text = confirm(P, "alice")
        P.check("one window names watching in full and driving, and not approving",
                "Watch in full:" in text and "Drive:" in text and "Approve commands:" not in text, text)
        drive = until(lambda: mine(access(P, "bob"), right="drive", live=True), 30)
        P.check("bob's daemon: he may drive all of api for 2 hours, and watch there", drive and not drive[0].get("session")
                and 7000 < (drive[0]["expires_at"] - drive[0]["issued_at"]) / 1000 <= 7201
                and until(lambda: mine(access(P, "bob"), right="watch-full", grantor="alice", live=True), 10), drive)
        # a press in the window that says no gives nothing, and the page says so
        turn(P, "alice", "Approve commands")
        confirm(P, "alice", cancel=True)
        P.check("Cancel in the window: nothing given, said where it was asked, and the switch stands off",
                has(P, "alice", "Nothing was given") and until(lambda: switches(P, "alice") == [1, 1, 0], 5), (switches(P, "alice"), P.text("alice")[:900]))
        P.click("alice", "Close")
        words(P, "alice", "rights, three given")
        P.shot("alice", "given")

        # take back the session one, from the clock
        js(P, "alice", "[...document.querySelectorAll('.rg-tag')].find(e=>e.textContent.startsWith('approve in')).click()")
        time.sleep(.5)
        js(P, "alice", "document.querySelector('.rg-take.on').click()")
        P.check("alice's page names the one taken back", has(P, "alice", "bob may no longer approve commands in " + where),
                P.text("alice")[:800])
        P.check("bob's daemon: that right has ended, taken back by alice, at once",
                until(lambda: not mine(access(P, "bob"), right="approve", grantor="alice", live=True), 10),
                mine(access(P, "bob"), right="approve"))

        # bob drops one he got, from alice's panel on his page
        r = api(P, "bob", "grant", "alice", "watch-full", "api", 60)
        window(P, "bob", r)
        until(lambda: mine(access(P, "alice"), right="watch-full", grantee="alice", live=True), 30)
        place(P, "alice", "rights", {"who": "bob"})
        dropped = until(lambda: js(P, "alice", "(()=>{const b=document.querySelector('#side9 [aria-label^=\"Drop: \"]');"
                                               "if(!b)return false;b.click();return true})()"), 15)
        P.check("alice's panel of bob has Drop beside what bob gave her", dropped, P.text("alice")[:800])
        P.check("alice drops what bob gave her: bob's daemon sees it end",
                until(lambda: not mine(access(P, "bob"), right="watch-full", grantor="bob", live=True), 15), access(P, "bob")["grants"])
        P.click("alice", "Close")

        # take back all (two live: drive and watch)
        until(lambda: len(mine(access(P, "bob"), grantor="alice", live=True)) == 2, 20)
        place(P, "alice", "rights")
        js(P, "alice", "[...document.querySelectorAll('button')].find(e=>e.textContent.startsWith('Take back all')).click()")
        time.sleep(.6)
        press(P, "alice", "Take them all back")
        P.check("alice takes back everything: bob's daemon has no right from her left",
                until(lambda: not mine(access(P, "bob"), grantor="alice", live=True), 15), access(P, "bob")["grants"])
        P.check("the ended ones stay on the clock, with who ended them", "taken back" in P.text("alice"), P.text("alice")[:800])

        # carol, with no rights and no words compared
        place(P, "carol", "rights")
        P.check("carol: no one may do anything in her sessions, and she may not in anyone's",
                has(P, "carol", "No one may watch"), P.text("carol")[:600])
        press(P, "carol", "Give a right")
        P.check("carol is told to compare words first, with a way to do it", has(P, "carol", "Compare words with")
                and "a right goes only to someone whose words you compared" in P.text("carol").replace("A right", "a right"), P.text("carol")[:800])
        words(P, "carol", "rights, refused")
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def part_person():
    P = world("ui-person", sessions=False)
    try:
        place(P, "alice", "rights", {"who": "bob"})
        P.check("alice: bob's panel, his rights and his messages", has(P, "alice", "Messages from bob"), P.text("alice")[:900])
        P.click("alice", "Try to reach them now")
        P.check("reaching bob's computer now: it answered, and how", has(P, "alice", "Answered"), P.text("alice")[-900:])
        P.click("alice", "Refused", role="radio", within="Messages from bob\u2019s agents", withinRole="radiogroup")
        P.check("refused at once, no window: alice's daemon refuses bob's messages",
                until(lambda: (person_of(access(P, "alice"), "bob") or {}).get("inbound") == "refuse", 10),
                person_of(access(P, "alice"), "bob"))
        P.click("alice", "Delivered", role="radio", within="Messages from bob\u2019s agents", withinRole="radiogroup")
        text = confirm(P, "alice")
        P.check("delivering them goes through the window, which says so", "bob" in text, text)
        P.check("alice's daemon delivers bob's messages",
                until(lambda: (person_of(access(P, "alice"), "bob") or {}).get("inbound") == "accept", 15),
                person_of(access(P, "alice"), "bob"))
        words(P, "alice", "bob's panel")
        P.shot("alice", "bob")

        # Team, bob: the same control as on the rights page. Drive asks one window, which names watching in full too;
        # off takes back at once, with no window; watching taken back takes driving with it.
        P.click("alice", "Team", within="Zoom", withinRole="navigation")
        P.click("alice", "bob")
        P.see("alice", "bob may, in your sessions", ms=20000)
        turn(P, "alice", "Drive when you let them")
        c1 = code_on(P, "alice")
        first = P.answer_window("alice", c1, False)
        P.check("switching drive on: one window names watching in full and driving, and not approving",
                "bob" in first and "Watch in full:" in first and "Drive:" in first and "Approve commands:" not in first, first)
        P.check("... and no second one comes", not until(lambda: (lambda c: c if c and c != c1 else None)(P.code_shown("alice", ms=500)), 4))
        both = lambda: {g["right"] for g in mine(access(P, "bob"), grantor="alice", live=True)}
        P.check("bob's daemon: he may watch in full and drive, over all of api", until(lambda: both() == {"watch-full", "drive"}, 20)
                and not any(g.get("session") for g in mine(access(P, "bob"), grantor="alice", live=True)), both())
        P.check("the switches stand so", until(lambda: switches(P, "alice") == [1, 1, 0], 10), switches(P, "alice"))
        P.shot("alice", "switches")
        team = control(P, "alice")
        turn(P, "alice", "Drive when you let them")
        P.check("switching it off: drive is taken back at once, with no window, and watching stays",
                until(lambda: both() == {"watch-full"}, 10) and not P.code_shown("alice", ms=800), both())
        # on the project's day his panel holds the same control: the same words, lengths of time and order
        js(P, "alice", "HUD.nav.project('api')")
        P.click("alice", "Settings of api: people, repositories, rules", ms=20000)
        P.click("alice", "bob", loose=True, within="People in this project", withinRole="list")
        P.check("bob's panel on the project's day shows what Team showed: watching on", until(lambda: switches(P, "alice") == [1, 0, 0], 15), switches(P, "alice"))
        turn(P, "alice", "Drive when you let them")
        P.answer_window("alice", code_on(P, "alice"), False)
        until(lambda: switches(P, "alice") == [1, 1, 0], 15)
        day = control(P, "alice")
        place(P, "alice", "rights", {"who": "bob"})
        until(lambda: switches(P, "alice") == [1, 1, 0], 15)
        P.check("the same words, lengths of time and order on Team, on the day and on Who may do what", team and team == day == control(P, "alice"),
                (team, day, control(P, "alice")))
        turn(P, "alice", "Watch in full")
        P.check("watching taken back in one press: driving, which needs it, goes too", until(lambda: both() == set(), 10), both())
        words(P, "alice", "what bob may do")
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def part_checks():
    P = world("ui-checks")
    try:
        place(P, "alice", "computer")
        press(P, "alice", "See every check")
        press(P, "alice", "Save the report")
        P.check("the report, to read before it is saved", has(P, "alice", "Read it before you send it"), P.text("alice")[:600])
        shown = js(P, "alice", "document.querySelector('[data-file=report]').innerText")
        user = os.environ.get("USER") or ""
        P.check("nothing private in what is shown: no home folder", P.home("alice") not in (shown or ""), shown[:400] if shown else shown)
        path = os.path.join(P.D, "report.txt")
        r = P.B("download", "alice", role="button", name="Save the report", path=path)
        saved = open(path).read() if os.path.exists(path) else ""
        P.check("the saved report is what was shown", r.get("ok") and saved.strip()
                and saved.split()[:6] == (shown or "").split()[:6] and P.home("alice") not in saved, (r, saved[:300]))
        P.check("the page says it was saved", has(P, "alice", "Saved"), P.text("alice")[:600])
        words(P, "alice", "the report")
        if user:
            P.check("the account's name is not in the saved report", not re.search(rf"(?<![\w-]){re.escape(user)}(?![\w-])", saved) or user in ("root",),
                    [l for l in saved.splitlines() if user in l][:5])

        place(P, "alice", "relaykeys")
        k = api(P, "bob", "relayKeys").get("v") or {}
        P.check("the keys: the team's key is the one bob's daemon has too, in the server command",
                has(P, "alice", "huddle relay serve --team " + (k.get("team_key") or "?")), P.text("alice")[:600])
        words(P, "alice", "keys for a relay server")

        # one refusal in alice's record
        api(P, "alice", "gateSet", "api", ["writes"], ["bob"], None)
        window(P, "alice", api(P, "alice", "grant", "bob", "approve", "api", 60))
        until(lambda: mine(access(P, "bob"), got=True, live=True), 30)
        pl = {"session_id": "s-retry", "cwd": P.code, "permission_mode": "default", "hook_event_name": "PreToolUse",
              "tool_name": "Bash", "tool_input": {"command": "git push origin main --force"}, "tool_use_id": "toolu_1"}
        g = subprocess.Popen([S.BIN, "gate-hook", "claude-code", "--budget", "40"], env=P.env("alice"),
                             stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        g.stdin.write(json.dumps(pl).encode())
        g.stdin.close()
        req = until(lambda: (json.loads(P.cli("bob", "approvals", "--json")).get("inbound") or [None])[0], 30)
        api(P, "bob", "refuse", req["id"] if req else "none", "not to main")
        g.wait(60)

        place(P, "alice", "computer")
        press(P, "alice", "Network, storage, leaving")
        press(P, "alice", "The record of approvals")
        copy = os.path.join(P.D, "alice-record.json")
        r = P.B("download", "alice", text="Save a copy without commands and paths", path=copy)
        body = open(copy).read() if os.path.exists(copy) else ""
        P.check("alice saves her record with the commands left out, from her page", r.get("ok") and body
                and "git push" not in body and "huddle-approval-record" in body, (r, body[:200]))
        place(P, "carol", "computer")
        press(P, "carol", "Network, storage, leaving")
        press(P, "carol", "The record of approvals")
        # checked in place under the record, as ?p9=record-check
        press(P, "carol", "Check a copy someone sent you")
        P.check("carol: the place to check a record", has(P, "carol", "Choose the file"), P.text("carol")[-700:])
        P.B("upload", "carol", text="Choose the file", path=copy)
        P.check("carol checks it from the file: alice's record checks out, its one request in it",
                has(P, "carol", "It checks out.") and "1 request" in P.text("carol"), P.text("carol")[-900:])
        P.check("and is told its commands were left out", "commands were left out" in P.text("carol"), P.text("carol")[-900:])
        words(P, "carol", "a record that holds")
        P.shot("carol", "record-holds")
        bad = os.path.join(P.D, "alice-record-changed.json")
        with open(bad, "w") as f:
            f.write(body.replace("not to main", "fine by me"))
        P.B("upload", "carol", text="Choose another file", path=bad)
        P.check("a changed copy does not check out, and the page says what", has(P, "carol", "It does not check out."),
                P.text("carol")[-900:])
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def part_project():
    P = world("ui-project", sessions=False)
    try:
        api(P, "alice", "gateSet", "api", ["writes"], ["bob"], None)
        js(P, "alice", "HUD.nav.project('api')")
        time.sleep(1)
        js(P, "alice", "HUD.core.openSide({p9:'api'})")
        P.check("alice: the project's panel, hers, with its people and its rules", has(P, "alice", "Repositories")
                and "Before an agent acts" in P.text("alice"), P.text("alice")[-900:])
        js(P, "alice", "document.querySelector('#side button[aria-label^=\\'bob,\\']').click()")
        time.sleep(.5)
        press(P, "alice", "Let them change the project")
        text = confirm(P, "alice")
        P.check("the window asks before bob may change api", "bob" in text, text)
        P.check("bob's daemon: bob may change api",
                until(lambda: "bob" in json.dumps([p.get("admins") for p in (api(P, "bob", "projects").get("v") or {}).get("projects", [])
                                                   if p["name"] == "api"]), 20), api(P, "bob", "projects"))
        P.check("the page says so", has(P, "alice", "bob may change api now"), P.text("alice")[-800:])

        # Repositories: each with Take out (as design3 ?p9=proj-panel), which asks on the page first
        js(P, "alice", "document.querySelector('#side button[aria-label^=\"Take acme/api out\"]').click()")
        P.check("taking acme/api out: the page says first that its rules go, and that the window asks",
                has(P, "alice", "Take acme/api out?") and "stop counting in it" in P.text("alice"), P.text("alice")[-900:])
        press(P, "alice", "Take it out")
        text = confirm(P, "alice")
        P.check("the window names the rules that go", "bob" in text and ("rule" in text or "wait" in text), text)
        P.check("bob's daemon: api has no repository left",
                until(lambda: not [p for p in (api(P, "bob", "projects").get("v") or {}).get("projects", [])
                                   if p["name"] == "api" and p.get("repos")], 20), api(P, "bob", "projects"))

        until(lambda: [p for p in (api(P, "carol", "projects").get("v") or {}).get("projects", [])
                       if p["name"] == "api" and "bob" in p["admins"] and not p["repos"]], 30)
        js(P, "carol", "HUD.nav.project('api')")
        time.sleep(1)
        js(P, "carol", "HUD.core.openSide({p9:'api'})")
        P.check("carol may not change api, and the panel says who may", has(P, "carol", "Only alice and bob may change it")
                and "End this project" not in P.text("carol"), P.text("carol")[-700:])
        words(P, "carol", "a project she may not change")

        press(P, "alice", "End this project")
        P.check("ending api: the page says first what goes", has(P, "alice", "End api?"), P.text("alice")[-700:])
        P.shot("alice", "end-sure")
        press(P, "alice", "End api")
        confirm(P, "alice")
        P.check("alice's page: ended", has(P, "alice", "You ended it at"), P.text("alice")[-700:])
        P.check("bob's daemon: api has ended",
                until(lambda: "api" not in [p["name"] for p in (api(P, "bob", "projects").get("v") or {}).get("projects", [])
                                            if not p.get("archived")], 30), api(P, "bob", "projects"))
        words(P, "alice", "the project, ended")
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def run(parts):
    done = []
    threads = [threading.Thread(target=lambda n=n: done.append(PARTS[n]())) for n in parts]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    res = [r for P in done for r in P.results]
    bad = [f"{P.name}: {n}" for P in done for n, ok in P.results if not ok]
    print(f"{len(res) - len(bad)}/{len(res)} checks passed in {time.time() - S.T0:.0f} s")
    if bad or len(done) < len(parts):
        print("Failed:\n  " + "\n  ".join(bad))
        sys.exit(1)
    if os.environ.get("HUDDLE_E2E_KEEP") != "1":
        import shutil
        shutil.rmtree(S.TOP, ignore_errors=True)


PARTS = {"give": part_give, "person": part_person, "checks": part_checks, "project": part_project}

if __name__ == "__main__":
    run(sys.argv[1:] or list(PARTS))
