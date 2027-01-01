"""Rights and checks, the daemon's side the page stands on, against real daemons: three people, each with a HOME and a
HUDDLE_HOME of their own, found on the local network; alice and bob compared words, carol is in the team and the
project with no right at all. Each request goes from a real page (the page's own `HUD.api`, with its token and its
origin) to the daemon, and the effect is read off another person's daemon. Windows are answered as a person answers
them: the code the daemon gave, typed into Huddle's window (its stand-in, as in page_story.py).

The screens for these routes are being designed; until they are built this script drives the routes from the page,
not by clicks. Routes and shapes: docs/page-api.md, "Rights and checks".

    build && clean python3 tests/e2e/page_rights.py [part ...]

Parts (each with its own people, run side by side):
- give: alice gives bob a right over ONE session for 30 minutes, then one over the project for 2 hours; a length past
  grants.max_hours is refused in the page's words; everything given and got, live and ended, with who ended it, on
  both daemons; bob drops one he got; alice takes back one, all of bob's, then everything; carol, with no rights, has
  none and can give nothing (she compared no words), and is told why.
- person: how one person's messages are handled here (refused at once, held at once, delivered through the window),
  with how many of theirs wait; reaching one person's computers now, online and offline.
- checks: the report of the checks, read before it is saved: nothing private in it, and what was taken out; a record
  of approvals with one refusal, saved with its commands left out, checked on carol's daemon, and a changed copy
  refused; this computer's key and the team's key for a relay server.
- project: admins, repositories, a computer of bob's not in the project yet, by the page's routes; carol, with no
  rights, is refused; taking a repository out of a project with rules goes through Huddle's window, which names the
  rules, and a cancelled window changes nothing.
- rules: alice opens api's Settings from the project's head; with no rule the page says Claude Code asks her as its
  own settings say; she makes changes and commands wait, and the rule waits for her (the first choice), at once; her
  agent's push then gets Claude Code's own "ask", and nothing goes to bob; choosing bob, who may not approve, is said
  first and needs a second press, then Huddle's window; the project's head then says every such call is refused,
  with "Prompt me instead", which goes back through the window. Who may do what and the record link to Settings.
- health: on This computer, Codex not found says where Huddle looked and what to do; the rules turned off here (through
  the window) come with a button that turns them on again in one press; the record of approvals leads to api's Settings.
- end: ending a project with rules goes through the window, which names the rules; bob's daemon sees it end.
- lines: the kit's line, measured at 1440 and 1280x640: the header's, the project's and Team's icons on the line of
  the words beside them, the last on the column's edge, and the header as high with its icons as without, on every place.
"""
import json, os, re, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S  # noqa: E402
from page_story import Part, Step, until, text_of, checkout  # noqa: E402

PEOPLE = {"alice": "mbp", "bob": "xps", "carol": "nuc"}


def hook(P, who, event, payload, session, cwd):
    """One of the agent's hooks, as Claude Code calls it: a session Huddle knows from its hooks."""
    r = subprocess.run([S.BIN, "hook", "claude-code", event], env=P.env(who), capture_output=True, timeout=60,
                       input=json.dumps({"session_id": session, "cwd": cwd, **payload}).encode())
    return (r.stdout + r.stderr).decode(errors="replace")


def session(P, who, sid, cwd, prompt):
    hook(P, who, "session-start", {"hook_event_name": "SessionStart", "source": "startup"}, sid, cwd)
    hook(P, who, "user-prompt-submit", {"hook_event_name": "UserPromptSubmit", "prompt": prompt}, sid, cwd)
    hook(P, who, "post-tool-use", {"hook_event_name": "PostToolUse", "tool_name": "Edit",
                                   "tool_input": {"file_path": os.path.join(cwd, "src", "lib.rs")},
                                   "tool_response": {}}, sid, cwd)


def world(name, people=PEOPLE, project=True, sessions=True):
    """acme: alice founded it; bob and carol joined by the link. alice and bob compared words both ways; carol compared
    with no one. Project api (acme/api) with all three in it, made by alice. Two sessions of alice's in it. Each
    person's page is open."""
    P = Part(name, people)
    a, b, c = list(people)[:3]
    link = P.link = json.loads(P.cli(a, "init", "acme", "--as", a, "--no-setup", "--json"))["link"]
    for w in (b, c):
        out = P.cli(w, "join", link, "--as", w, "--no-setup")
        if w not in P.cli(w, "team"):
            raise Step(f"{w} could not join: {out}")
    ok = until(lambda: all(len(re.findall(r"direct \d|relay \d", P.cli(w, "team"))) >= 2 for w in (a, b, c)), 60)
    if not ok:
        raise Step("the three computers do not reach each other: " + P.cli(a, "team"))
    for x, y in ((a, b), (b, a)):
        P.in_terminal(x, "verify", y)
        if "keys verified" not in P.cli(x, "team").split(f"  {y} ", 1)[-1][:300]:
            raise Step(f"{x} could not compare words with {y}")
    if project:
        P.code = checkout(P, a)
        r = subprocess.run([S.BIN, "project", "create", "api"], env=P.env(a), capture_output=True, text=True,
                           cwd=P.code, timeout=60)
        if r.returncode:
            raise Step("no project: " + r.stdout + r.stderr)
        P.in_terminal(a, "project", "add", "api", b, c)
        until(lambda: "api" in P.cli(b, "project") and "api" in P.cli(c, "project"), 30)
        if sessions:
            session(P, a, "s-retry", P.code, "Make 409 final and add a test")
            session(P, a, "s-pages", P.code, "Say what went wrong in plain words")
    for w in (a, b, c):
        P.open_huddle(w)
    return P


# ---- the page's own calls, made in a real page ----
def api(P, who, name, *args):
    """`HUD.api.name(args)` in `who`'s page: {ok, v} or {ok: false, error, why}."""
    call = f"{name}({','.join(json.dumps(x) for x in args)})"
    js = ("(async()=>{try{return {ok:true,v:await HUD.api.%s}}catch(e){return {ok:false,error:e.message,"
          "why:e.why||null,data:e.data||null}}})()" % call)
    r = P.B("eval", who, js=js)
    return r.get("value") or {"ok": False, "error": str(r)}


def window(P, who, r, cancel=False):
    """The page got a code for Huddle's window: the person types it into the window (or cancels). The window's text,
    and how it was settled ({state, message})."""
    c = (r.get("v") or {}).get("confirm")
    if not c:
        raise Step(f"{who}: no window was asked for: {r}")
    text = P.answer_window(who, c["code"], cancel)

    def settled():
        s = api(P, who, "confirm", c["ticket"]).get("v") or {}
        return s if s.get("state") not in (None, "pending") else None
    return text, until(settled, 30) or {}


def access(P, who, person=None):
    r = api(P, who, "access", person) if person else api(P, who, "access")
    if not r.get("ok"):
        raise Step(f"{who}: GET /api/access: {r}")
    return r["v"]


def mine(v, **kw):
    return [g for g in v["grants"] if all(g.get(k) == x for k, x in kw.items())]


def person_of(v, p):
    return next((x for x in v["people"] if x["person"] == p), None)


# ---- the parts ----
def part_give():
    P = world("give")
    try:
        v = access(P, "alice")
        bob, carol = person_of(v, "bob"), person_of(v, "carol")
        P.check("alice: bob can be given a right; carol cannot, because they compared no words",
                bob and bob["can_give"] and bob["projects"] == ["api"] and carol and not carol["can_give"]
                and carol["why_not"]["kind"] == "words" and "Verify carol" in carol["why_not"]["words"], v)
        ss = v["sessions"]
        P.check("alice: her two sessions of the week are offered, newest first, in project api, each with a name",
                [s["line"] for s in ss] == ["Say what went wrong in plain words", "Make 409 final and add a test"]
                and all(s["projects"] == ["api"] and s["name"] and s["repo"] == "acme/api" for s in ss), ss)
        retry = ss[1]
        P.check("alice: the longest a right lasts, and the windows Huddle may still open",
                v["max_hours"] >= 1 and v["windows"]["ok"] and v["windows"]["left"] == 3 and not v["windows"]["open"],
                {k: v[k] for k in ("max_hours", "windows")})

        # one session, 30 minutes
        r = api(P, "alice", "grant", "bob", "watch-full", None, 30, retry["id"])
        text, st = window(P, "alice", r)
        P.check("give one session: the window names the session, the project and 30 minutes",
                f"your session {retry['name']} on mbp (project api)" in text and "30 minutes" in text
                and st.get("state") == "confirmed", text + json.dumps(st))
        # the project, 2 hours
        r = api(P, "alice", "grant", "bob", "approve", "api", 120)
        text, st = window(P, "alice", r)
        P.check("give the project: the window says every session in api, 2 hours",
                "every session of yours in project api" in text and "2 hours" in text and st.get("state") == "confirmed",
                text + json.dumps(st))
        r = api(P, "alice", "grant", "bob", "drive", "api", (v["max_hours"] + 1) * 60)
        P.check("a length past the longest is refused in the page's words, before any window",
                not r["ok"] and r["why"] == "long" and "at most" in r["error"] and "--for" not in r["error"], r)
        r = api(P, "alice", "grant", "bob", "drive", None, 30, "s-nothing")
        P.check("a session that is not hers is refused in the page's words",
                not r["ok"] and r["why"] == "session" and "huddle" not in r["error"], r)

        v = access(P, "alice")
        one, proj = mine(v, right="watch-full"), mine(v, right="approve")
        P.check("alice sees both, given, live, with when each ends; the session one by its name",
                len(one) == 1 and one[0]["given"] and one[0]["live"] and one[0]["session"] == retry["id"]
                and one[0]["label"] and one[0]["expires_at"] - one[0]["issued_at"] == 30 * 60000
                and len(proj) == 1 and proj[0]["session"] is None and proj[0]["project"] == "api"
                and proj[0]["expires_at"] - proj[0]["issued_at"] == 120 * 60000, v["grants"])
        got = until(lambda: (lambda g: g if len(g) == 2 else None)(mine(access(P, "bob"), got=True, live=True)), 30)
        P.check("bob's daemon has both, got from alice, on his computer xps",
                got and all(g["grantor"] == "alice" and not g["given"] for g in got)
                and all(any(t.startswith("xps") for t in g["to"]) for g in got), got)

        # bob drops the one over the session
        gid = one[0]["id"]
        r = api(P, "bob", "drop", gid)
        P.check("bob drops the right over one session: said in the page's words, at once",
                r["ok"] and "Dropped alice's grant" in r["v"]["said"] and r["v"]["taken"][0]["id"] == gid, r)
        ended = until(lambda: (lambda g: g if g and not g[0]["live"] else None)(mine(access(P, "alice"), id=gid)), 30)
        P.check("alice's daemon: it ended, taken back by bob, and stays in the drawing",
                ended and ended[0]["state"] == "revoked" and ended[0]["ended_by"] == "bob" and ended[0]["ended_at"],
                ended)

        # alice gives two more, takes back one, then all of bob's
        for right in ("drive", "watch-full"):
            r = api(P, "alice", "grant", "bob", right, "api", 60)
            window(P, "alice", r)
        v = access(P, "alice")
        live = mine(v, given=True, live=True)
        P.check("alice: three live, one ended", len(live) == 3 and len(mine(v, live=False)) == 1, v["grants"])
        drive = mine(v, right="drive", live=True)[0]["id"]
        r = api(P, "alice", "revoke", drive)
        P.check("alice takes back one: bob may no longer drive", r["ok"] and r["v"]["said"].startswith(
            "Revoked bob's access to drive in your sessions"), r)
        until(lambda: not mine(access(P, "bob"), id=drive, live=True), 30)
        P.check("bob's daemon: drive ended", not mine(access(P, "bob"), id=drive, live=True))
        r = api(P, "alice", "revokeAll", "bob")
        P.check("alice takes back all of bob's: one sentence for both rights",
                r["ok"] and len(r["v"]["taken"]) == 2 and "Revoked bob's access" in r["v"]["said"]
                and " or " in r["v"]["said"], r)
        r = api(P, "alice", "revokeAll", "bob")
        P.check("again: nothing left to take back, said so", r["ok"] and r["v"]["taken"] == []
                and "already expired or revoked" in r["v"]["said"], r)
        until(lambda: not mine(access(P, "bob"), live=True), 30)
        vb = access(P, "bob")
        P.check("bob's daemon: nothing live; the four ended ones stay, each with who ended it",
                not mine(vb, live=True) and len(mine(vb, live=False)) == 4
                and {g["ended_by"] for g in vb["grants"]} == {"alice", "bob"}, vb["grants"])

        # everything: a right alice got from bob, and one she gave
        r = api(P, "bob", "grant", "alice", "watch-full", "api", 60)
        window(P, "bob", r)
        r = api(P, "alice", "grant", "bob", "approve", "api", 60)
        window(P, "alice", r)
        until(lambda: len(mine(access(P, "alice"), live=True)) == 2, 30)
        r = api(P, "alice", "revokeEverything")
        P.check("alice takes back everything: what she gave and what she got",
                r["ok"] and len(r["v"]["taken"]) == 2 and "Revoked bob's access to approve commands" in r["v"]["said"]
                and "Dropped bob's grant" in r["v"]["said"], r)
        until(lambda: not mine(access(P, "bob"), live=True), 30)
        P.check("bob's daemon: nothing live after that", not mine(access(P, "bob"), live=True))
        P.check("a person filter keeps the drawing to one teammate",
                all("bob" in (g["grantor"], g["grantee"]) for g in access(P, "alice", "bob")["grants"])
                and [x["person"] for x in access(P, "alice", "bob")["people"]] == ["bob"])

        # carol, with no rights at all
        vc = access(P, "carol")
        P.check("carol has no grant, and can give to no one: she compared words with no one",
                vc["grants"] == [] and all(not x["can_give"] and x["why_not"]["kind"] == "words" for x in vc["people"]),
                vc)
        r = api(P, "carol", "grant", "alice", "watch-full", "api", 30)
        P.check("carol's give is refused before any window, in the page's words",
                not r["ok"] and r["why"] == "words" and "Verify alice first" in r["error"]
                and not os.path.exists(os.path.join(P.hh("carol"), "confirm-text")), r)
        r = api(P, "carol", "revoke", "0" * 26)
        P.check("carol takes back what she does not have: nothing happens", r["ok"] and r["v"]["taken"] == [], r)
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def part_person():
    P = world("person")
    try:
        r = api(P, "alice", "inbound", "bob", "refuse")
        P.check("bob's messages refused here: at once, no window", r["ok"] and not r["v"].get("confirm"), r)
        p = person_of(access(P, "alice"), "bob")
        P.check("alice: bob's messages are refused, by a choice for bob alone", p["inbound"] == "refuse"
                and p["inbound_own"] and person_of(access(P, "alice"), "carol")["inbound_own"] is False, p)
        r = api(P, "alice", "inbound", "bob", "hold")
        text, st = window(P, "alice", r)
        P.check("from refused to held lets more in: through the window", "bob" in text
                and st.get("state") == "confirmed", text + json.dumps(st))
        r = api(P, "alice", "inbound", "carol", "refuse")
        r2 = api(P, "alice", "inbound", "carol", None)
        text, st = window(P, "alice", r2, cancel=True)
        P.check("carol refused at once; back to what everyone gets (held) lets more in: the window, cancelled",
                r["ok"] and not r["v"].get("confirm") and st.get("state") != "confirmed"
                and person_of(access(P, "alice"), "carol")["inbound"] == "refuse", [r, r2, text, st])
        # an agent session of alice's that listens, as one started from the command line
        P.listener = subprocess.Popen([S.BIN, "listen", "--as", "helper", "--wait", "120"], env=P.env("alice"),
                                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        until(lambda: "helper" in P.cli("bob", "who"), 30)
        out = P.cli("bob", "send", "alice/helper", "Can you look at the retry change?", "--from", "bob/terminal")
        n = until(lambda: person_of(access(P, "alice"), "bob")["held"] or None, 30)
        p = person_of(access(P, "alice"), "bob")
        P.check("a message of bob's waits here, counted on his person, with since when",
                n == 1 and p["held_since"] and person_of(access(P, "alice"), "carol")["held"] == 0, out + json.dumps(p))
        P.listener.kill()
        r = api(P, "alice", "inbound", "bob", "accept")
        text, st = window(P, "alice", r)
        P.check("delivering bob's messages goes through the window, which says so",
                "bob" in text and st.get("state") == "confirmed", text + json.dumps(st))
        P.check("alice: bob's messages are delivered", person_of(access(P, "alice"), "bob")["inbound"] == "accept")

        r = api(P, "alice", "reach", "bob")
        m = (r.get("v") or {}).get("machines") or []
        P.check("reach bob now: xps answered, directly, with how long it took", r["ok"] and len(m) == 1
                and m[0]["machine"] == "xps" and m[0]["reached"] and m[0]["link"] == "direct"
                and m[0]["said"] == "Connected directly." and m[0]["was_online"], r)
        P.cli("carol", "stop", timeout=60)
        r = api(P, "alice", "reach", "carol")
        m = (r.get("v") or {}).get("machines") or []
        P.check("reach carol, whose Huddle stopped: no answer, said in plain words, with when last seen",
                r["ok"] and len(m) == 1 and not m[0]["reached"] and "No response after" in m[0]["said"]
                and m[0]["last_seen"], r)
        r = api(P, "alice", "reach", "dave")
        P.check("reach someone not in the team: refused in plain words", not r["ok"] and "dave isn't in acme" in r["error"], r)
        r = api(P, "alice", "reach", "alice")
        P.check("reach yourself: refused, pointing to This computer", not r["ok"] and "This machine" in r["error"], r)
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def part_checks():
    P = world("checks")
    try:
        r = api(P, "alice", "report")
        v = r.get("v") or {}
        t = v.get("text", "")
        home = P.home("alice")
        P.check("the report, before it is saved: no home folder, no account name, nothing of a session",
                r["ok"] and t and home not in t and "Make 409 final" not in t and "s-retry" not in t
                and "alice/mbp" not in t and v["file"] == "huddle-doctor.txt" and v["lines"] == len(t.splitlines()),
                t[:3000])
        P.check("the report says what was taken out, and what it holds",
                any(x["what"] == "account name" and x["count"] > 0 for x in v.get("removed", [])) and v["holds"],
                v.get("removed"))
        with open(os.path.join(P.D, "report.txt"), "w") as f:
            f.write(t)

        k = api(P, "alice", "relayKeys").get("v") or {}
        kb = api(P, "bob", "relayKeys").get("v") or {}
        relay_key = P.cli("alice", "relay", "key").split()[-1] if P.cli("alice", "relay", "key") else ""
        P.check("the team's key is the same on both computers and is what `huddle relay key` says",
                k.get("team_key") and k["team_key"] == kb.get("team_key") and k["team_key"] in P.cli("alice", "relay", "key")
                and k["serve"] == f"huddle relay serve --team {k['team_key']}", [k, kb, relay_key])
        P.check("each computer's own key differs, and teammates know it by it",
                k.get("machine_key") and k["machine_key"] != kb.get("machine_key") and k["machine"] == "mbp", [k, kb])

        # a record with one refusal: bob may approve, alice's rules wait for him, he refuses a push
        r = api(P, "alice", "gateSet", "api", ["writes"], ["bob"], None)
        P.check("alice's rules for api: changes and commands wait for bob", r["ok"], r)
        r = api(P, "alice", "grant", "bob", "approve", "api", 60)
        window(P, "alice", r)
        until(lambda: mine(access(P, "bob"), got=True, live=True), 30)
        pl = {"session_id": "s-retry", "cwd": P.code, "permission_mode": "default", "hook_event_name": "PreToolUse",
              "tool_name": "Bash", "tool_input": {"command": "git push origin main --force"}, "tool_use_id": "toolu_1"}
        g = subprocess.Popen([S.BIN, "gate-hook", "claude-code", "--budget", "40"], env=P.env("alice"),
                             stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        g.stdin.write(json.dumps(pl).encode())
        g.stdin.close()

        def asked():
            try:
                return (json.loads(P.cli("bob", "approvals", "--json")).get("inbound") or [None])[0]
            except ValueError:
                return None
        req = until(asked, 30)
        r = api(P, "bob", "refuse", req["id"] if req else "none", "not to main")
        g.wait(60)
        P.check("bob refuses alice's agent's push from his page; her agent is told", req and r["ok"]
                and "not to main" in g.stdout.read().decode(), r)
        rows = until(lambda: (api(P, "alice", "approvals", 1).get("v") or {}).get("rows"), 30)
        P.check("alice's record has the refusal, with its command", rows and "git push" in json.dumps(rows), rows)

        full = api(P, "alice", "approvalsExport", False).get("v")
        red = api(P, "alice", "approvalsExport", True).get("v")
        P.check("saved with commands left out: no command in it; saved whole: the command is there",
                red and full and "git push" not in json.dumps(red) and "git push" in json.dumps(full), red)
        path = os.path.join(P.D, "alice-approvals.json")
        with open(path, "w") as f:
            json.dump(red, f)
        copy = json.load(open(path))
        r = api(P, "carol", "approvalsCheck", copy)
        rep = (r.get("v") or {}).get("report") or {}
        P.check("carol checks alice's copy from the file: it holds, one request refused, by alice on mbp, "
                "commands left out",
                r["ok"] and rep.get("ok") and rep["counts"]["requests"] == 1 and rep["counts"]["refused"] == 1
                and r["v"].get("person") == "alice" and r["v"].get("machine_name") == "mbp"
                and r["v"].get("commands_left_out") is True and r["v"]["held_to_this_team"], r)
        bad = json.loads(json.dumps(copy).replace("not to main", "fine by me"))
        r = api(P, "carol", "approvalsCheck", bad)
        rep = (r.get("v") or {}).get("report") or {}
        P.check("a copy changed after it was saved does not hold, and says why",
                (r["ok"] and not rep.get("ok") and rep.get("failures")) or not r["ok"], r)
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def part_project():
    P = world("project", {**PEOPLE, "bob2": "pi"})
    try:
        def projects(who):
            v = api(P, who, "projects").get("v") or {}
            return next((p for p in v.get("projects", []) if p["name"] == "api"), None)
        r = api(P, "alice", "gateSet", "api", ["writes"], ["bob"], None)
        P.check("alice's rules for api: changes and commands wait for bob, at once", r["ok"] and not r["v"].get("confirm"), r)

        # carol, with no rights in the project
        for what, args in (("add a repository", ("projectRepo", "api", "acme/web", True)),
                           ("make herself an admin", ("projectAdmin", "api", "carol", True)),
                           ("end it", ("projectEnd", "api"))):
            r = api(P, "carol", *args)
            P.check(f"carol cannot {what}: refused in plain words, no window",
                    not r["ok"] and r["error"] and "`" not in r["error"]
                    and not os.path.exists(os.path.join(P.hh("carol"), "confirm-text")), r)

        # admins
        r = api(P, "alice", "projectAdmin", "api", "bob", True)
        text, st = window(P, "alice", r)
        P.check("bob made an admin: through the window, which says he may change the project",
                "bob" in text and st.get("state") == "confirmed", text + json.dumps(st))
        P.check("bob's daemon: bob is an admin of api", until(lambda: "bob" in (projects("bob") or {}).get("admins", []), 30),
                projects("bob"))

        # repositories: bob adds one; alice takes it out, which drops her rules there
        r = api(P, "bob", "projectRepo", "api", "acme/web", True)
        text, st = window(P, "bob", r)
        P.check("bob adds acme/web: through his window", "acme/web" in text and st.get("state") == "confirmed",
                text + json.dumps(st))
        P.check("alice's daemon lists acme/web", until(lambda: "acme/web" in (projects("alice") or {}).get("repos", []), 30))
        l = api(P, "alice", "loosens", "api", "acme/web", False)
        P.check("what taking acme/web out would drop, asked before: alice's rules there",
                l["ok"] and l["v"]["window"] and "changes and commands waited for bob" in l["v"]["lines"][0], l)
        l = api(P, "carol", "loosens", "api", "acme/web", False)
        P.check("on carol's computer, with no rules, it drops nothing", l["ok"] and not l["v"]["window"], l)
        r = api(P, "alice", "projectRepo", "api", "acme/web", False)
        text, st = window(P, "alice", r, cancel=True)
        P.check("alice takes acme/web out: the window names the rules that stop counting; cancelled",
                "Remove acme/web from project api" in text and "changes and commands waited for bob" in text
                and st.get("state") != "confirmed", text + json.dumps(st))
        P.check("cancelled: acme/web is still in api, on bob's daemon too",
                "acme/web" in projects("alice")["repos"] and "acme/web" in projects("bob")["repos"])
        r = api(P, "alice", "projectRepo", "api", "acme/web", False)
        text, st = window(P, "alice", r)
        P.check("confirmed: acme/web is out", st.get("state") == "confirmed"
                and until(lambda: "acme/web" not in projects("bob")["repos"], 30), text + json.dumps(st))
        r = api(P, "alice", "projectRepo", "api", "acme/api", False)
        P.check("taking out the last repository the rules cover asks too", r["ok"] and r["v"].get("confirm"), r)
        window(P, "alice", r, cancel=True)
        r = api(P, "alice", "projectAdmin", "api", "bob", False)
        P.check("bob no longer an admin: at once", r["ok"] and not r["v"].get("confirm")
                and until(lambda: "bob" not in projects("bob")["admins"], 30), r)

        # a computer of bob's not in the project yet
        # a second computer of bob's, let in by his own: it is in the projects he is in at once (a computer let in
        # any other way would be listed as left out, `waiting` in the page's shape, until he or an admin lets it in)
        out = P.cli("bob", "invite", "--me")
        ticket = re.search(r"(hd1-\S+)", out)
        joined = P.cli("bob2", "join", ticket.group(1) if ticket else "?", "--as", "bob", "--no-setup")
        P.check("bob's new computer pi is in api on alice's daemon, nothing left out",
                until(lambda: "pi" in ((projects("alice") or {}).get("machines") or {}).get("bob", []), 60)
                and not projects("alice").get("waiting"), joined + json.dumps(projects("alice")))
        r = api(P, "alice", "projectLet", "api", "bob")
        P.check("letting in what is in already: refused in plain words, no window",
                not r["ok"] and "already in project api" in r["error"], r)
        P.check("pi's own Huddle sees api", until(lambda: "api" in P.cli("bob2", "project"), 30), P.cli("bob2", "project"))
        P.check("alice's page is told bob has a computer since their words were compared",
                projects("alice")["keys"]["bob"] == "changed", projects("alice"))
        v = access(P, "alice", "bob")
        P.check("so a right to bob cannot be given now, and the page says why",
                not v["people"][0]["can_give"] and v["people"][0]["why_not"]["kind"] == "words"
                and "Re-verify bob" in v["people"][0]["why_not"]["words"], v["people"])
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def part_rules():
    P = world("rules", sessions=False)
    try:
        def gate_of():
            v = api(P, "alice", "projects").get("v") or {}
            return next((p.get("gate") for p in v.get("projects", []) if p["name"] == "api"), None)

        def push(call):
            pl = {"session_id": "s-rules", "cwd": P.code, "permission_mode": "acceptEdits",
                  "hook_event_name": "PreToolUse", "tool_name": "Bash",
                  "tool_input": {"command": "git push origin main"}, "tool_use_id": call}
            r = subprocess.run([S.BIN, "gate-hook", "claude-code", "--budget", "40"], env=P.env("alice"),
                               input=json.dumps(pl).encode(), capture_output=True, timeout=60)
            return r.returncode, r.stdout.decode()
        P.click("alice", "Project", within="Navigation", withinRole="navigation")
        P.click("alice", "api settings: members, repositories, approval rules")
        P.see("alice", "Approval rules", ms=20000)
        t = P.text("alice")
        P.check("with no rule: nothing waits for anyone else, and Claude Code asks as its own settings say",
                "No approval rules" in t and P.B("count", "alice", role="button", name="Require approval for: Git push",
                                             pressed=False).get("value")
                and "Claude Code uses its own permission settings. Project rules here add on top." in t,
                t[t.find("Approval rules"):][:600])
        P.shot("alice", "rules-none")
        P.click("alice", "Require approval for: Shell commands", within="Require approval for", withinRole="group")
        P.see("alice", "Shell commands", ms=20000)
        P.click("alice", "Require approval for: Edits & commands", within="Require approval for", withinRole="group")
        P.see("alice", "Edits & commands", ms=20000)
        P.check("moving the band up, from commands to changes and commands, is set at once with no window",
                until(lambda: set((gate_of() or {}).get("rules") or []) == {"writes", "class:shell"}, 10)
                and not P.code_shown("alice", ms=800), gate_of())
        P.see("alice", "prompt via Huddle, so matching calls are denied", ms=20000)
        t = P.text("alice")
        g = gate_of() or {}
        P.check("a new rule waits for alice herself, set at once with no window", g.get("approvers") == ["@you"]
                and P.B("count", "alice", role="radio", name="You", checked=True).get("value")
                and "prompt via Huddle, so matching calls are denied." in t
                and not P.code_shown("alice", ms=1500), [g, t[t.find("Approval rules"):][:700]])
        P.shot("alice", "rules-you")
        code, out = push("toolu_r1")
        P.check("her agent's push: Claude Code is told to ask her, in a mode its own settings would let it run",
                code == 0 and '"permissionDecision":"ask"' in out, [code, out])
        P.check("nothing went to bob", not (json.loads(P.cli("bob", "approvals", "--json") or "{}").get("inbound")),
                P.cli("bob", "approvals", "--json"))
        P.click("alice", "Specific people", role="radio")
        P.check("choosing named people asks nothing until a name is pressed",
                (gate_of() or {}).get("approvers") == ["@you"] and not P.code_shown("alice", ms=800), gate_of())
        P.click("alice", "bob", within="Allowed approvers", withinRole="group")
        P.see("alice", "No active approvers", ms=20000)
        time.sleep(0.8)  # the panel scrolls the question into view, smoothly
        P.shot("alice", "rules-sure")
        P.check("choosing bob, who may not approve: said first, nothing changed yet",
                (gate_of() or {}).get("approvers") == ["@you"] and not P.code_shown("alice", ms=1000), gate_of())
        P.click("alice", "Enable anyway")
        P.confirm("alice")
        P.check("after the window: the rule waits for bob", until(lambda: (gate_of() or {}).get("approvers") == ["bob"], 30),
                gate_of())
        code, out = push("toolu_r2")
        P.check("so her agent's push is refused at once, with no one asked", code == 2 and "deny" in out, [code, out])
        P.see("alice", "bob doesn\u2019t hold approve permission here.", ms=20000)
        t = P.text("alice")
        P.check("with the panel open, the panel says it, and its two ways out stand there alone",
                t.count("doesn\u2019t hold approve permission here") == 1 and "Grant bob approve (1 hr)" in t
                and t.count("Prompt me instead") == 1 and "Take the rules away" not in t, t[t.find("Approval rules"):][:900])
        head = lambda: P.do("alice", "eval", js="(g=>{const s=[...document.querySelectorAll('body *')].filter(e=>e.offsetParent&&/^(New|Start a) session$/.test(e.textContent.trim())).pop();"
                            "return g&&[g.querySelector('p.say').innerText,s?Math.round(s.getBoundingClientRect().top):null]})([...document.querySelectorAll('.g9top')].find(e=>e.offsetParent))")
        until(lambda: (lambda a: time.sleep(0.4) or a == head())(head()), 10)  # (the line opens in the head: where the day rests)
        opened = head()
        P.check("the project's head goes on saying it while the panel is open", opened and opened[1] and "who currently lack approve permission" in opened[0], opened)
        P.click("alice", "Close", loose=True)
        P.see("alice", "Change rule", ms=20000)
        until(lambda: (lambda a: time.sleep(0.4) or a == head())(head()), 10)
        closed = head()
        P.check("... and the day under it does not move as the panel closes", closed and closed[0] == opened[0]
                and abs(closed[1] - opened[1]) <= 1, [opened, closed])  # (a pixel: the number is rounded)
        t = P.text("alice")
        P.check("the project's head says every such call is refused, with the ways out",
                "including your own agent" in t and "Prompt me instead" in t, t[:900])
        P.shot("alice", "rules-top")
        P.click("alice", "Prompt me instead", role="button")
        P.confirm("alice")
        P.check("back to waiting for alice, through the window",
                until(lambda: (gate_of() or {}).get("approvers") == ["@you"], 30), gate_of())
        P.see("alice", "who currently lack approve permission", ms=15000, not_=True)
        # a wait set in the terminal to a time that is none of the four is shown as the one that holds
        r = api(P, "alice", "gateSet", "api", (gate_of() or {}).get("rules"), ["bob"], 180)
        if (r.get("v") or {}).get("confirm"):
            window(P, "alice", r)
        P.click("alice", "api settings: members, repositories, rules")
        wait = lambda: P.do("alice", "eval", js="[...document.querySelectorAll('[role=radiogroup][aria-label=\"Auto-deny after\"] [role=radio]')].filter(e=>e.offsetParent)"
                            ".map(e=>(e.getAttribute('aria-checked')==='true'?'*':'')+e.innerText.trim())")
        P.check("a wait of 3 minutes, set elsewhere, stands among the four as the one that holds",
                until(lambda: wait() == ["30 s", "2 min", "*3 min", "5 min", "9 min"], 20), wait())
        P.click("alice", "2 min", role="radio")
        P.check("... and goes once another is chosen", until(lambda: wait() == ["30 s", "*2 min", "5 min", "9 min"], 20), wait())
        # this computer's own switch: off goes through the window, on is at once
        P.click("alice", "Enforced on this machine", role="switch", loose=True)
        P.confirm("alice")
        P.see("alice", "Disabled on this machine", ms=20000)
        P.click("alice", "Enforced on this machine", role="switch", loose=True)
        P.see("alice", "Disabled on this machine", ms=20000, not_=True)
        P.check("the rules count here again, with no window", not P.code_shown("alice", ms=800) and until(lambda: "enabled on this machine" in P.cli("alice", "gate", "show"), 20))
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def part_end():
    P = world("end", sessions=False)
    try:
        def listed(who):
            v = api(P, who, "projects").get("v") or {}
            return [p["name"] for p in v.get("projects", [])]
        r = api(P, "alice", "gateSet", "api", ["class:shell"], [], None)
        P.check("alice's rules: commands wait", r["ok"], r)
        # anyone she lets approve may say yes, and she let nobody: the project's panel says so, once
        P.click("alice", "Project", within="Navigation", withinRole="navigation")
        P.click("alice", "api settings: members, repositories, approval rules")
        P.see("alice", "Approval rules", ms=20000)
        nobody = lambda: P.text("alice").count("matching calls will be auto-denied")
        until(lambda: nobody() > 0, 15)
        t = P.text("alice")
        P.check("alice's panel says once that nobody may approve, so these calls are refused at once",
                nobody() == 1 and "matching calls will be auto-denied." in t, t[t.find("Approval rules"):][:900])
        P.shot("alice", "nobody-approves")
        l = api(P, "alice", "loosens", "api", None, True)
        P.check("what ending api would drop, asked before", l["ok"] and l["v"]["window"]
                and "Archive project api" in l["v"]["lines"][0] and "commands waited for anyone you let approve" in l["v"]["lines"][0], l)
        r = api(P, "alice", "projectEnd", "api")
        text, st = window(P, "alice", r)
        P.check("ending api: the window names the rules that go; confirmed", "Archive project api" in text
                and "commands waited" in text and st.get("state") == "confirmed", text + json.dumps(st))
        P.check("bob's daemon: api has ended", until(lambda: "api" not in listed("bob"), 30), listed("bob"))
        g = api(P, "alice", "projects").get("v") or {}
        P.check("alice's rules for api are gone with it", not any(p.get("gate") for p in g.get("projects", [])
                                                                   if p["name"] == "api"), g)
        # a project with no rules ends at once
        r = subprocess.run([S.BIN, "project", "create", "web"], env=P.env("alice"), capture_output=True, text=True,
                           cwd=P.code, timeout=60)
        r = api(P, "alice", "projectEnd", "web")
        P.check("a project with no rules here ends at once", r["ok"] and not r["v"].get("confirm"), r)
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


# Where a word's x-height centre is (from its baseline and the font's own measures) and where an icon's drawing is
# (from its shapes, stroke included): the kit's line puts the one on the other (docs/look.md).
LINES_JS = r"""(()=>{const cv=document.createElement('canvas').getContext('2d');
const word=el=>{const tn=[...el.childNodes].find(n=>n.nodeType===3&&n.textContent.trim())||el;const r=document.createRange();
 r.selectNodeContents(tn);const b=r.getBoundingClientRect(),cs=getComputedStyle(tn.nodeType===3?tn.parentElement:el);
 cv.font=`${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;const m=cv.measureText('x'),fa=m.fontBoundingBoxAscent,
 fd=m.fontBoundingBoxDescent;return b.top+(b.height-(fa+fd))/2+fa-m.actualBoundingBoxAscent/2};
const icon=el=>{const s=el.querySelector('svg');let y0=1e9,y1=-1e9,x1=-1e9;for(const g of s.querySelectorAll('path,circle,rect,line,polyline,ellipse')){
 const bb=g.getBBox(),M=g.getScreenCTM();for(const[px,py]of[[bb.x,bb.y],[bb.x+bb.width,bb.y+bb.height]]){const q=new DOMPoint(px,py).matrixTransform(M);
 y0=Math.min(y0,q.y);y1=Math.max(y1,q.y);x1=Math.max(x1,q.x)}}const sw=parseFloat(getComputedStyle(s.querySelector('path,circle,rect,line,polyline')).strokeWidth)||0;
 return{name:el.getAttribute('aria-label'),y:(y0+y1)/2,r:x1+sw/2}};
const hd=document.querySelector('header'),hr=hd.getBoundingClientRect(),find=document.querySelector('#srch9');
const out={place:document.querySelector('#zoom [aria-pressed=true]')?.dataset.z,head:hr.height,
 edge:hr.right-parseFloat(getComputedStyle(hd).paddingRight),places:word(document.querySelector('#zoom button')),find:icon(find)};
const plus=document.querySelector('#plist .p9n');if(plus)out.plus=[word(document.querySelector('#plist b')),icon(plus)];
const who=document.querySelector('#who');if(who&&who.offsetParent){const names=[...who.querySelectorAll('li>button[data-w] b')].map(word);
 out.who=[names[0],[...who.querySelectorAll(':scope>li>.kb9, :scope>li>.ka9')].map(icon),[...who.querySelectorAll(':scope>li>.ka9>span')].map(word)]}
const acts=document.querySelector('.tm-acts:not(.nar)');if(acts&&acts.offsetParent){const ax=document.querySelector('.tm-axis').getBoundingClientRect();
 out.team=[word(document.querySelector('.tm-axis .tm-t')),[...acts.querySelectorAll('.kb9,.ka9')].map(icon),ax.right]}
const ic=[...hd.querySelectorAll('.kb9')];ic.forEach(b=>b.style.display='none');out.bare=hd.getBoundingClientRect().height;ic.forEach(b=>b.style.display='');
return out})()"""


def part_lines():
    """The kit's line, measured at 1440 and 1280x640: in the header, the project's row and Team's row, an icon's drawn
    centre stands on the x-height centre of the words beside it (within 1 px), the last icon's drawn edge on the edge
    the column keeps, the header is as high with its icons as without them, and as high on every place."""
    P = world("lines")
    try:
        for w, hgt in ((1440, 900), (1280, 640)):
            P.do("alice", "size", width=w, height=hgt)
            heads = {}
            for place in ("Team", "Project", "Session"):
                P.click("alice", place, within="Navigation", withinRole="navigation")
                time.sleep(2.5)
                m = P.do("alice", "eval", js=LINES_JS)
                at = f"{w}, {place}:"
                heads[place] = m["head"]
                P.check(f"{at} the header's icons make it no higher", abs(m["head"] - m["bare"]) < 0.5, m)
                P.check(f"{at} Find on the line of the places", abs(m["find"]["y"] - m["places"]) <= 1, m)
                P.check(f"{at} Find's drawn edge on the column's edge", abs(m["find"]["r"] - m["edge"]) <= 1, m)
                if place == "Project":
                    P.check(f"{at} New project on the line of the name", "plus" in m and abs(m["plus"][1]["y"] - m["plus"][0]) <= 1, m)
                    x, icons, words = m.get("who") or [None, [], []]
                    P.check(f"{at} the people row's icons and words on the line of the names", x is not None and len(icons) >= 1
                            and all(abs(i["y"] - x) <= 1 for i in icons) and all(abs(v - x) <= 1.5 for v in words), m)
                    # alone in a project: Settings stands in the header beside the project's name, free to press
                    free = P.do("alice", "eval", js="(()=>{document.querySelectorAll('#who>li:has([data-w])').forEach(e=>e.remove());"
                                "const b=document.querySelector('#plist [aria-label*=\" settings:\"]'),r=b.getBoundingClientRect(),o=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);"
                                "return b.contains(o)})()")
                    P.check(f"{at} alone in the project, its Settings can still be pressed", free is True, free)
                if place == "Team":
                    x, icons, right = m.get("team") or [None, [], 0]
                    P.check(f"{at} Team's icons on the line of Today and the clock", x is not None and len(icons) >= 4
                            and all(abs(i["y"] - x) <= 1 for i in icons), m)
                    P.check(f"{at} Team's last icon ends on the column's edge", icons and abs(icons[-1]["r"] - right) <= 1, m)
            P.check(f"{w}: the header is as high on Team, Project and Session", len(set(heads.values())) == 1, heads)
        P.shot("alice", "lines-1280")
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


def part_health():
    """This computer's health lines lead somewhere (walks/day.md findings 8 and 10, and 5): an agent not found here says
    where Huddle looked and what to do; the rules turned off here come with a button that turns them on; the record
    of approvals leads to the project's Settings, where the rules are."""
    P = world("health", sessions=False)
    try:
        P.do("alice", "click", text="Team", exact=True)
        P.click("alice", "This machine")
        P.see("alice", "Not installed")
        P.click("alice", "other agent", loose=True)  # folded: the names open as chips
        P.click("alice", "Codex")
        P.see("alice", "Checked for")
        t = P.text("alice")
        P.check("an agent not found here says where Huddle looked and what to do", "install or run it once" in t
                and "codex" in t.split("Checked for", 1)[1][:200].lower(), t[:1500])
        P.shot("alice", "not-found")
        # the rules turned off here: through the window, as the terminal would
        js = "(async()=>{try{return await HUD.api.gateHere(false)}catch(e){return {error:e.message}}})()"
        r = P.do("alice", "eval", js=js) or {}
        c = (r.get("confirm") or {})
        P.check("turning the rules off asks the window first", bool(c.get("code")), r)
        P.answer_window("alice", c.get("code"), False)
        P.check("... then they are off", S.until(lambda: "off on this machine" in P.cli("alice", "gate", "show"), 20),
                P.cli("alice", "gate", "show"))
        P.do("alice", "eval", js="location.reload()")  # the page stays on This computer
        P.see("alice", "Approval rules are disabled on this machine", ms=30000)
        P.check("the health line says no place that does not exist", "under Approval rules on This machine" not in P.text("alice"),
                P.text("alice")[:1500])
        P.shot("alice", "gate-off")
        P.click("alice", "Re-enable rules")
        P.check("one press turns them on again, with no window",
                S.until(lambda: "Approval gate: enabled on this machine" in P.cli("alice", "gate", "show"), 20), P.cli("alice", "gate", "show"))
        P.see("alice", "Approval rules are off on this machine", not_=True, ms=20000)
        # the record leads to the rules
        P.click("alice", "Network, storage & leaving")
        P.click("alice", "Approval log")
        P.see("alice", "Rules:")
        P.click("alice", "api settings: members, repositories, approval rules")
        P.see("alice", "Approval rules")
        P.check("the record of approvals leads to the project's Settings", True)
        P.shot("alice", "record-settings")
    except Step as e:
        P.check("the story goes on in the page", False, e)
    finally:
        P.finish()
    return P


PARTS = {"give": part_give, "person": part_person, "checks": part_checks, "project": part_project, "rules": part_rules, "health": part_health, "end": part_end, "lines": part_lines}

if __name__ == "__main__":
    run(sys.argv[1:] or list(PARTS))
