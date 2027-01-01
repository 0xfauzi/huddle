"""What Huddle tells the page is complete and true: against real daemons, through the page's own requests (`HUD.api.*`
called in the open page, with its token) and what the page then shows. Two people (alice on mbp, bob on xps), each
with a HOME and HUDDLE_HOME of their own; agents' sessions are Huddle's MCP server beside a session id, as Claude Code
runs it (page_messages.Agent). Uses Part from page_story.py.

    build && clean python3 tests/e2e/page_truth.py [part ...]

Parts (side by side):
- names: bob's session is named with `huddle status --name` after its first hook: his page, alice's page and the
  messages it sends go by the new name, at once and in every view.
- who: a message from bob's session to alice's carries which session wrote, on both pages; alice's page knows the
  activity id of bob's running sessions; a session outside the projects they share stays unknown to alice, by name and
  by id. bob's agent reads alice's message with check_inbox: alice's page says it was given to the agent; read while
  bob's computer is off, bob's page says so once it is back.
- rights: alice gives bob the same right twice: one right, which lasts until the later end. bob adds a computer
  whose words alice has not compared: alice's page says before the click that no right can go to bob, and why. The
  same right for less time than is left opens no window.
- live, alone, words, older, claude: see each part. days: bob's days counted as the Team strip draws them, today too.
"""
import json, os, random, re, shutil, subprocess, sys, threading, time, uuid
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
from page_story import Step, team_cli, checkout, until, text_of, BIN
from page_messages import Agent, RealClaude, api, j, scene


def Part(name, people):
    """page_story's Part; with HUDDLE_TRUTH_SCALE=2 its pages open at twice the pixels, for pictures."""
    P = S.Part(name, people)
    scale = int(os.environ.get("HUDDLE_TRUTH_SCALE") or 1)
    if scale > 1:
        class Sharp:
            def __init__(self, B):
                self.B = B

            def __call__(self, cmd, who, **kw):
                return self.B(cmd, who, **(dict(kw, scale=scale) if cmd == "open" else kw))

            def __getattr__(self, k):
                return getattr(self.B, k)
        P.B = Sharp(P.B)
    return P


def view(P, who):
    return api(P, who, "view(%d)" % (int(time.time() * 1000) - 86_400_000)) or {}


def sessions_of(P, who):
    return (view(P, who).get("view") or {}).get("sessions") or []


def as_agent(P, who, agent, *args):
    """A command run in the agent's own shell (its session id in the environment, as Claude Code sets it)."""
    env = dict(P.env(who), CLAUDECODE="1", CLAUDE_CODE_SESSION_ID=agent.sid)
    r = subprocess.run([BIN, *args], env=env, capture_output=True, text=True, timeout=60, cwd=agent.cwd,
                       stdin=subprocess.DEVNULL)
    return (r.stdout + r.stderr).strip()


def part_names():
    P = Part("names", {"alice": "mbp", "bob": "xps"})
    agents = []
    try:
        agents = scene(P, hold=False)
        a1, a2, b1 = agents
        b1.prompt("Fix the flaky login test")
        bob_old = until(lambda: next((s["label"] for s in sessions_of(P, "alice") if s["person"] == "bob"), None), 30)
        P.check("alice sees bob's session under its first name", bob_old, sessions_of(P, "alice"))
        said = as_agent(P, "bob", b1, "status", "--name", "login-fix")
        P.check("bob names his session login-fix", "login-fix" in said, said)
        mine = until(lambda: [s for s in sessions_of(P, "bob") if s.get("mine") and s["label"] == "login-fix"], 15)
        P.check("bob's own page calls it login-fix at once", mine, sessions_of(P, "bob"))
        theirs = until(lambda: [s for s in sessions_of(P, "alice") if s["person"] == "bob" and s["label"] == "login-fix"], 30)
        P.check("alice's page calls it login-fix, before it does anything more", theirs, sessions_of(P, "alice"))
        b1.prompt("Now the logout test")
        theirs = until(lambda: [s for s in sessions_of(P, "alice") if s["person"] == "bob"], 20)
        P.check("still one session of bob's on alice's page, called login-fix",
                len(theirs) == 1 and theirs[0]["label"] == "login-fix", theirs)
        days = api(P, "alice", "days()") or {}
        bobs = [x for x in days.get("sessions", []) if x.get("person") == "bob"]
        P.check("alice's days call it login-fix", bobs and all(x["label"] == "login-fix" for x in bobs), bobs)
        P.see("alice", "login-fix", ms=20000)
        P.shot("alice", "team-after-rename")
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        for a in agents:
            a.close()
        P.finish()
    return P


def msgs_of(P, who):
    return (view(P, who).get("view") or {}).get("messages") or []


def part_who():
    P = Part("who", {"alice": "mbp", "bob": "xps"})
    P.delivers("alice")  # (her agent reads what is written to it; holding is page_messages.py's)
    agents = []
    try:
        agents = scene(P, hold=False)
        a1, a2, b1 = agents
        # bob has a second session, in a repository outside every project he shares with alice
        other = checkout(P, "bob", "secret")
        b2 = Agent(P, "bob", other)
        agents.append(b2)
        b2.prompt("Rotate the keys")
        ids = {s["label"]: s["id"] for s in sessions_of(P, "bob") if s.get("mine")}
        bob_api = until(lambda: ids.get("api-claude") or {s["label"]: s["id"] for s in sessions_of(P, "bob")
                                                          if s.get("mine")}.get("api-claude"), 20)
        # (3) presence: alice's page knows the activity id of bob's running session in api, and nothing of the other
        to = until(lambda: (lambda r: r if any(s["person"] == "bob" and s.get("activity") for s in r.get("sessions", []))
                            else None)(api(P, "alice", "writeTo()")), 30) or api(P, "alice", "writeTo()")
        bobs = [s for s in to.get("sessions", []) if s["person"] == "bob"]
        P.check("alice's page has the activity id of bob's session in api", any(s.get("activity") == bob_api for s in bobs),
                (bob_api, bobs))
        P.check("alice's page has nothing of bob's session outside their projects",
                not [s for s in bobs if s.get("repo") == "acme/secret" or s["name"].startswith("secret")]
                and bob_api and all(s.get("activity") in (None, bob_api) for s in bobs), bobs)
        # (2) a message from bob's session to alice's carries which session wrote
        alice_api = next((s["id"] for s in sessions_of(P, "alice") if s.get("mine") and s["label"] == "api-claude"), None)
        said = b1.tool("send_message", to="alice/api-claude", message="Is the parser change in?")
        P.check("bob's agent writes to alice's session", "alice" in said, said)
        got = a1.inbox_until("parser change")
        P.check("alice's agent reads it with check_inbox", "parser change" in got, got)
        m = until(lambda: next((m for m in msgs_of(P, "alice") if "parser change" in m.get("body", "")), None), 20)
        P.check("alice's page: the message came from bob's session in api, to hers",
                m and m.get("from_session") == bob_api and m.get("to_session") == alice_api, (m, bob_api, alice_api))
        mb = until(lambda: next((m for m in msgs_of(P, "bob") if "parser change" in m.get("body", "")
                                 and m.get("stage") == "handed_to_agent"), None), 20)
        mb = mb or next((m for m in msgs_of(P, "bob") if "parser change" in m.get("body", "")), None)
        P.check("bob's page: given to alice's agent, from his session to hers",
                mb and mb.get("stage") == "handed_to_agent" and mb.get("from_session") == bob_api
                and mb.get("to_session") == alice_api, (mb, bob_api, alice_api))
        # bob's session outside their projects writes too: alice's page does not learn which session it was
        said = b2.tool("send_message", to="alice/api-claude", message="Keys rotated")
        a1.inbox_until("Keys rotated", 10)
        m2 = until(lambda: next((m for m in msgs_of(P, "alice") if "Keys rotated" in m.get("body", "")), None), 10)
        P.check("alice's page: a message from bob's session outside their projects names no session",
                m2 is None or m2.get("from_session") is None, (m2, said))
        # bob's computer is off when alice's agent reads his next message: told when it is back, not lost
        said = b1.tool("send_message", to="alice/api-claude", message="Read this while I am away")
        until(lambda: next((m for m in msgs_of(P, "bob") if "while I am away" in m.get("body", "")
                            and m.get("stage") == "accepted"), None), 20)
        P.cli("bob", "stop")
        got = a1.inbox_until("while I am away", 20)
        P.check("alice's agent reads it while bob's computer is off", "while I am away" in got, got)
        P.open_huddle("bob")
        mb = until(lambda: next((m for m in msgs_of(P, "bob") if "while I am away" in m.get("body", "")
                                 and m.get("stage") == "handed_to_agent"), None), 40)
        P.check("bob's page, once his computer is back: given to alice's agent",
                mb, [(m.get("body"), m.get("stage")) for m in msgs_of(P, "bob")])
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        for a in agents:
            a.close()
        P.finish()
    return P


def grants_of(P, who, grantee):
    out = P.cli(who, "grants", "--json", "--all")
    try:
        return [g for g in json.loads(out) if g.get("grantee") == grantee and g.get("state") == "live"]
    except ValueError:
        return []


def part_rights():
    P = Part("rights", {"alice": "mbp", "bob": "xps", "bob2": "pi"})
    try:
        scene(P, hold=False, agents=False)
        # (5) the same right twice: one right, which lasts until the later end
        said = []
        answer = P.answer_window
        P.answer_window = lambda who, code=None, cancel=False: said.append(answer(who, code, cancel)) or said[-1]
        out1 = P.in_terminal("alice", "grant", "bob", "watch-full", "--project", "api", "--for", "1h")
        first = until(lambda: grants_of(P, "alice", "bob"), 20) or []
        out2 = P.in_terminal("alice", "grant", "bob", "watch-full", "--project", "api", "--for", "2h")
        w = said[-1] if len(said) == 2 else ""
        P.check("Huddle's window for the same right again says it lasts longer", "this extends it until" in w, (w, out2[-600:]))
        time.sleep(2)
        both = grants_of(P, "alice", "bob")
        P.check("alice gives bob the same right twice: one right on her computer, ending later",
                len(first) == 1 and len(both) == 1 and both[0]["id"] == first[0]["id"]
                and both[0]["expires_at"] > first[0]["expires_at"] + 30 * 60_000, (first, both, out1[-300:]))
        on_bob = until(lambda: (lambda g: g if g and g[0]["expires_at"] == both[0]["expires_at"] else None)(
            grants_of(P, "bob", "bob")), 30) or grants_of(P, "bob", "bob")
        P.check("... and one on bob's, with the later end", len(on_bob) == 1, (on_bob, P.cli("bob", "grants", "--all")))
        # the same right again for less time than is left: nothing would change, so no window opens
        r3 = api(P, "alice", "grant('bob','watch-full','api',30)")
        P.check("the same right for less time than is left: refused at once, saying until when, no window",
                "already" in (r3.get("error") or "") and not r3.get("confirm") and len(said) == 2, r3)
        r = api(P, "alice", "rights('bob')")
        P.check("alice's page: one right to bob", len([g for g in r.get("gave", []) if g.get("right") == "watch-full"]) == 1, r)
        # (6) bob adds a computer, pi, whose words alice has not compared
        out = P.cli("bob", "invite", "--me")
        ticket = re.search(r"(hd1-\S+)", out)
        joined = P.cli("bob2", "join", ticket.group(1) if ticket else "?", "--as", "bob", "--no-setup")
        seen = until(lambda: "pi" in P.cli("alice", "team"), 60)
        P.check("bob's computer pi joins, and alice's computer sees it", seen, joined + P.cli("alice", "team"))
        r = until(lambda: (lambda v: v if v.get("why_not") else None)(api(P, "alice", "rights('bob')")), 30) \
            or api(P, "alice", "rights('bob')")
        P.check("alice's page knows before any click that no right can go to bob, and names pi",
                "pi" in (r.get("why_not") or "") and "Re-verify bob" in (r.get("why_not") or ""), r)
        P.click("alice", "Project")
        P.click("alice", "bob", loose=True, within="People in this project", withinRole="list")
        P.see("alice", "since you last verified them", ms=20000)
        t = P.text("alice")
        P.check("where the right is chosen (bob in project api), the words say why, and no right can be switched on (the one he has can go)",
                "bob added machine pi since you last verified them" in t and P.B("eval", "alice", js="[...document.querySelectorAll('.rgs9 [role=switch]')].filter(b=>b.offsetParent).map(b=>b.getAttribute('aria-checked')+b.getAttribute('aria-disabled')).join()").get("value") == "truenull,falsetrue,falsetrue", t[-1500:])
        P.says_true("alice", "give-blocked")
        P.shot("alice", "give-blocked")
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def part_live():
    """(8) A live session of alice's that bob may join: bob's page says it is live, and lets him join it."""
    P = Part("live", {"alice": "mbp", "bob": "xps"})
    try:
        team_cli(P)
        P.cli("alice", "setup", "--no-service")
        code = checkout(P, "alice")
        P.cli("alice", "project", "create", "api", "--repo", "acme/api")
        P.cli("alice", "project", "add", "api", "bob")
        if not until(lambda: "api" in P.cli("bob", "project"), 30):
            raise Step("bob is not in project api")
        P.in_terminal("alice", "grant", "bob", "watch-full", "--project", "api", "--for", "1h")
        P.open_huddle("alice")
        # nothing ran in api yet: the day offers Start a session, which opens the New session row
        P.click("alice", "Start a session", ms=30000)
        P.click("alice", "a folder")
        P.fill("alice", "Another folder, as its full path", code)
        P.click("alice", "Check it")
        P.click("alice", "Start in ~/code/api")  # it starts (Huddle\'s window first)
        P.confirm("alice")
        P.see("alice", "You drive", ms=60000)
        P.open_huddle("bob")
        hers = until(lambda: next((s for s in sessions_of(P, "bob") if s["person"] == "alice" and s.get("hosted")), None), 30)
        P.check("bob's page is told alice's session runs live (hosted), though bob is not in it",
                hers and not hers.get("live"), sessions_of(P, "bob"))
        try:
            P.see("bob", "alice hosts it", ms=20000)
        except Step:
            P.shot("bob", "project-not")
            raise Step(P.text("bob") + json.dumps(hers))
        P.check("bob's project says it is live now, with Join", "Join" in P.text("bob"), P.text("bob")[-1200:])
        P.shot("bob", "project-live")
        P.do("bob", "eval", js="HUD.nav.session(%s)" % j(hers["id"]))
        # the session's name is what Huddle calls it on both pages (its title), here the address it gave it
        label = hers.get("label") or "api"
        P.see("bob", f"alice hosts {label} now.", ms=20000)
        t = P.text("bob")
        P.check("bob's session page says it is live, not 'Not live'", "Not live" not in t, t[-1200:])
        P.says_true("bob", "session-live")
        P.shot("bob", "session-live")
        P.click("bob", "Join it", ms=20000)
        P.see("bob", f"alice hosts {label} now.", not_=True, ms=30000)
        P.see("bob", f"You joined {label}.", ms=30000)
        P.check("bob joins it from there", True)
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def part_alone():
    """(10) alice is alone in her team: This computer offers to join another team, and says what leaving ends."""
    P = Part("alone", {"alice": "mbp"})
    try:
        P.cli("alice", "init", "solo", "--as", "alice", "--no-setup")
        P.open_huddle("alice")
        P.do("alice", "eval", js="HUD.nav.place('computer')")
        P.click("alice", "Network, storage & leaving")
        P.click("alice", "Delete solo")  # (alone in it, leaving ends it: the action says so)
        P.see("alice", "the only member on solo", ms=15000)
        t = P.text("alice")
        P.check("leaving a team one is alone in says that it ends it, before the click",
                "the only member on solo, so leaving deletes it" in t and "Teammates will stop seeing" not in t, t[-1500:])
        P.says_true("alice", "leave-alone")
        P.shot("alice", "leave-alone")
        P.click("alice", "Cancel")
        P.click("alice", "Join another team")
        P.see("alice", "Open an invitation.", ms=15000)
        P.shot("alice", "join-another")
        P.click("alice", "Back")
        P.check("Back from joining leaves alice in solo", "solo" in P.cli("alice", "team"), P.cli("alice", "team"))
        # Team has the same action, an icon by its name, and it asks the one question on This computer
        P.do("alice", "eval", js="HUD.nav.place('team')")
        P.click("alice", "Delete solo")
        P.see("alice", "the only member on solo", ms=15000)
        P.check("Team's Delete solo asks the same question, on This computer",
                P.do("alice", "eval", js="HUD.nav.where()") == "computer"
                and P.do("alice", "eval", js="document.querySelectorAll('.sure').length") == 1, P.text("alice")[-800:])
        P.click("alice", "Delete solo", within="Delete solo?")
        P.see("alice", "solo was deleted.", ms=20000)
        P.check("deleted: the page says so, and this computer is in no team", "solo" not in P.cli("alice", "team")
                or "not in a team" in P.cli("alice", "team").lower(), P.cli("alice", "team"))
        P.shot("alice", "deleted")
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def part_words():
    """(7) Huddle started without a link to the desktop (no DISPLAY): the page says why its window cannot open, and
    neither that nor the health checks send anyone to a terminal."""
    P = Part("words", {"alice": "mbp"})
    env = P.env
    P.env = lambda who: {k: v for k, v in env(who).items()
                         if k not in ("HUDDLE_CONFIRM_BIN", "DISPLAY", "WAYLAND_DISPLAY")}
    try:
        P.cli("alice", "init", "solo", "--as", "alice", "--no-setup")
        P.open_huddle("alice")
        team = api(P, "alice", "state()") or {}
        why = (team.get("window") or {}).get("why") or ""
        P.check("the page is told the window cannot open, in words without a command",
                why and "desktop" in why and not re.search(r"`|systemctl|huddle stop|import-environment", why), team)
        health = api(P, "alice", "doctor()") or {}
        flat = json.dumps(health)
        P.check("the health checks the page gets name no command, no settings path",
                not re.search(r"`huddle|systemctl|huddle stop|~/\.huddle|config\.toml|HTTPS_PROXY", flat), flat[:3000])
        P.do("alice", "eval", js="HUD.nav.place('computer')")
        P.see("alice", "Health", ms=15000)
        time.sleep(2)
        P.says_true("alice", "computer-no-display")
        t = P.text("alice")
        P.check("This computer sends no one to a terminal", not re.search(r"`|systemctl|huddle stop", t), t[-2500:])
        P.shot("alice", "computer-no-display")
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def part_older():
    """(9) bob's computer on an older Huddle: alice's Team page says so under bob, in one sentence. The page is told
    `older` here by wrapping its own request (no older build is run): the daemon's side is `older_network`."""
    P = Part("older", {"alice": "mbp", "bob": "xps"})
    try:
        team_cli(P)
        P.open_huddle("alice")
        P.do("alice", "eval", js="(()=>{const f=window.fetch;window.fetch=async(u,o)=>{const r=await f(u,o);"
             "if(!String(u).startsWith('/api/people'))return r;const v=await r.json();"
             "for(const p of v.people||[])if(p.person==='bob'||p.name==='bob')for(const c of p.computers||[])c.older=true;"
             "return new Response(JSON.stringify(v),{status:r.status,headers:{'Content-Type':'application/json'}})};"
             "HUD.nav.place('computer');setTimeout(()=>HUD.nav.place('team'),500);return 1})()")
        try:
            P.see("alice", "xps runs an older Huddle", ms=20000)
        except Step:
            P.shot("alice", "older-not")
            raise Step(P.text("alice"))
        P.says_true("alice", "older")
        P.shot("alice", "older")
        t = P.text("alice")
        P.check("alice's Team page says under bob that the Huddle on xps is too old, once",
                t.count("an older Huddle") == 1, t[-1500:])
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


def part_claude():
    """With the real Claude Code, in alice's terminal: (1) the session names itself with `huddle status --name` after
    its first turn, and both pages go by the new name; (13) a turn whose tool was an edit says what it edited under
    "What was run"."""
    P = Part("claude", {"alice": "mbp", "bob": "xps"})
    cc = None
    try:
        scene(P, hold=False, agents=False)
        code = os.path.join(P.home("alice"), "code", "api")
        cc = RealClaude(P, "alice", code, allow=("Edit", "Write", "Read", "Bash(huddle status:*)", "Bash(huddle status --name parser-work)"))
        cc.start()
        out = cc.type("In src/lib.rs rename the function a to answer, with the Edit tool. Run no command.",
                      wait="answer", secs=120)
        first = until(lambda: next((x for x in sessions_of(P, "bob") if x["person"] == "alice"), None), 40)
        P.check("bob's page has alice's Claude Code session, under its first name", first, (out[-800:], sessions_of(P, "bob")))
        out = cc.type("Run exactly this shell command and nothing else: huddle status --name parser-work",
                      wait="parser-work", secs=120)
        mine = until(lambda: [x for x in sessions_of(P, "alice") if x.get("mine") and x["label"] == "parser-work"], 30)
        P.check("alice's page calls her session parser-work once Claude Code named it", mine,
                (cc.screen()[-1500:], sessions_of(P, "alice")))
        theirs = until(lambda: [x for x in sessions_of(P, "bob") if x["person"] == "alice" and x["label"] == "parser-work"], 30)
        P.check("bob's page calls it parser-work too, one session", theirs and len(
            [x for x in sessions_of(P, "bob") if x["person"] == "alice"]) == 1, sessions_of(P, "bob"))
        sid = (mine or [{}])[0].get("id") or (first or {}).get("id")
        P.do("alice", "eval", js="HUD.nav.session(%s)" % j(sid))
        # a session that is not live opens on what it is and who may follow it (follow.js); Turn opens the last turn,
        # and the left arrow the one before it, the edit
        until(lambda: "Only you see" in P.text("alice"), 20)
        time.sleep(2)
        P.click("alice", "Turn")
        # the last turn: what it ran, in its own row (Claude Code's own words about it vary from run to run)
        if not until(lambda: "\nRun\nhuddle status --name parser-work\nworked\n" in P.text("alice")
                     and "Run exactly this shell command and nothing else" in P.text("alice"), 20):
            raise Step("Turn did not open the last turn: " + P.text("alice")[:1500])
        P.shot("alice", "last-turn")
        P.do("alice", "press", key="ArrowLeft")
        # the turn's rows: the file it edited, by its folder in the repository and its name, with what changed in it;
        # no "What was run" row, as it ran no command
        edit = lambda: re.search(r"\nsrc/\nlib\.rs\n(.|\n)*\nlib\.rs\n1 added, 1 removed\n(.|\n)*pub fn a\(\) \{\}\nremoved\n"
                                 r"(.|\n)*pub fn answer\(\) \{\}\n", P.text("alice"))
        until(edit, 30)
        t = P.text("alice")
        P.shot("alice", "edit-turn")
        P.check("the edit turn says what it edited, by its path in the repository, and what changed in it; it ran nothing",
                edit() and "In src/lib.rs rename the function a to answer" in t and "What was run" not in t, t[-2000:])
        # what the daemon keeps of the edit, for "Everything it did": the file, not the tool's input as JSON
        det = (api(P, "alice", "view(%d,%s)" % (int(time.time() * 1000) - 86_400_000, j(sid))).get("view") or {}) \
            .get("detail") or {}
        edits = [x.get("shown") or "" for tf in det.get("turns", []) for x in tf.get("tools", [])
                 if x.get("name") in ("Edit", "MultiEdit", "Write")]
        P.check("the daemon keeps an edit as the file it edited, not as JSON",
                edits and all(e.endswith("lib.rs") and "{" not in e for e in edits), edits or det)
        # (no says_true here: the page rightly shows the command the agent ran, `huddle status --name parser-work`)
        P.shot("alice", "what-was-run")
        P.shot("bob", "renamed")
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        if cc:
            cc.close()
        P.finish()
    return P


def part_days():
    """(12) bob worked on three days of the 13 before today, and today: the Team page counts all four, as its strip
    draws them (it once said "3 of the 13" and, for today alone, "Nothing of bob's"). The team began two weeks ago,
    on clocks moved back (page_cover.Shifted), and bob's sessions are his hooks at those times."""
    import page_cover as PC
    P = PC.Shifted("days", {"alice": "mbp", "bob": "xps"})
    try:
        for w in P.people:
            P.set_clock(w, PC.midnight(14) + 9 * 3600)
        team_cli(P)
        P.cli("alice", "project", "create", "api", "--repo", "acme/api")
        P.in_terminal("alice", "project", "add", "api", "bob")
        if not until(lambda: "api" in P.cli("bob", "project"), 30):
            raise Step("bob is not in api")
        P.set_clock("alice", 0)
        cwd = PC.checkout(P, "bob", "api")
        rng = random.Random(3)
        for i, d in enumerate((6, 5, 1)):
            PC.session(P, "bob", f"bob-{i}", cwd, PC.midnight(d) + 10 * 3600, 40, 1, PC.FILES[:2], rng)
        PC.session(P, "bob", "bob-today", cwd, time.time() - 1200, 10, 1, PC.FILES[:2], rng, ended=False)
        P.set_clock("bob", 0)
        P.open_huddle("alice")
        P.do("alice", "eval", js="HUD.nav.place('team')")
        P.see("alice", "bob", ms=20000)
        time.sleep(2)
        P.do("alice", "eval", js="document.querySelector('button.nm[data-k=\"nm:bob\"]').click()")
        want = "bob worked in your projects today and on 3 of the previous 13 days"
        name = "document.querySelector('#side9 .strip9')?.getAttribute('aria-label')"
        ok = bool(until(lambda: (P.do("alice", "eval", js=name) or "") == want, 20))
        P.check("alice's Team page counts bob's days as its strip draws them: today and 3 before", ok,
                P.do("alice", "eval", js=name))
        P.says_true("alice", "days")
        P.shot("alice", "days")
    except Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


PARTS = {"names": part_names, "who": part_who, "rights": part_rights, "live": part_live, "alone": part_alone,
         "words": part_words, "older": part_older, "claude": part_claude, "days": part_days}

if __name__ == "__main__":
    names = sys.argv[1:] or list(PARTS)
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
