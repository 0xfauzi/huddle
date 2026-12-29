"""Writing to many and all held messages at once: the daemon's side, against real daemons, through the page's own
requests (`HUD.api.*` called in the open page, with its token), with a second person's daemon seeing the effect. Two
people (alice on mbp, bob on xps), each with a HOME and HUDDLE_HOME of their own; agents' sessions are Huddle's MCP
server beside a session id, as Claude Code runs it, except in part `claude`, where alice runs the real Claude Code.
Part `screens` and part `claude` press the screens themselves; the others call what the screens call. Uses Part from page_story.py.

    build && clean python3 tests/e2e/page_messages.py [part ...]

Parts (side by side):
- many: bob writes once to everyone in a project, with a file chosen in the browser's own file dialog: before, his
  Huddle says who gets it and what happens at each (alice holds: held; his own: now); after, what did; alice's Huddle
  lists both held, whole; she passes them all on through one window that lists them; her agents get it, with the file;
  bob's Huddle follows (given to the agent).
- refuse: refusing all held is at once, with no window; bob's Huddle hears it; the trace says this page did it. A
  program on alice's computer (`huddle reject --all`, as an agent's shell could run it) and a script that claims a page
  of its own without ever showing it each leave a trace, told apart; nothing refused is without one.
- shown: bob asks for his message to be shown on alice's screen: her computer shows it (the system's notification) and
  her page has it; she answers on the page; bob's page has her answer to him, with what it answers; seen, it goes.
- rules: what is refused, and says why: a group with "show it on their screen", too many or too large files, a file
  name with a path, nothing written, nobody chosen, someone not in the team, a project one is not in, an older
  computer that takes no files.
- screens: the same as two people use the screens: bob's Write panel says who gets it and what happens, then what
  did; alice passes both held on from the held panel through one window, refuses two at once without one; opened
  again, her own refusal reads as another page's, and a program's (`huddle reject --all`) is told apart.
- claude: bob writes from his page's Write panel to alice's real Claude Code session; it is given to it, it answers bob with
  Huddle's send_message, and bob's page has the answer.
"""
import json, os, re, shutil, subprocess, sys, threading, time, urllib.request, uuid
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
from page_story import Part, Step, team_cli, checkout, until, text_of, BIN


def api(P, who, call):
    """One request of the page, from the page: `HUD.api.<call>`. A refusal comes back as {error}."""
    js = ("(async()=>{try{return await HUD.api.%s}catch(e){return {error:e.message,why:e.why||null}}})()" % call)
    return P.do(who, "eval", js=js)


def j(v):
    return json.dumps(v)


class Agent:
    """An agent session: Huddle's MCP server with a session id, in a folder, as Claude Code runs it, kept open."""

    def __init__(self, P, who, cwd, sid=None):
        self.sid = sid or str(uuid.uuid4())
        self.P, self.who, self.cwd = P, who, cwd
        env = dict(P.env(who), CLAUDECODE="1", CLAUDE_CODE_SESSION_ID=self.sid)
        self.p = subprocess.Popen([BIN, "mcp"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.DEVNULL, text=True, env=env, cwd=cwd)
        self.n = 0
        self.rpc("initialize", {"protocolVersion": "2025-06-18", "capabilities": {},
                                "clientInfo": {"name": "claude-code", "version": "2.1.200"}})
        self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}) + "\n")
        self.p.stdin.flush()
        self.tool("list_team")
        self.hook("session-start", hook_event_name="SessionStart", source="startup")

    def rpc(self, method, params):
        self.n += 1
        self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": self.n, "method": method, "params": params}) + "\n")
        self.p.stdin.flush()
        while True:
            line = self.p.stdout.readline()
            if not line:
                return None
            r = json.loads(line)
            if r.get("id") == self.n:
                return r

    def tool(self, name, **args):
        r = self.rpc("tools/call", {"name": name, "arguments": args})
        try:
            return "\n".join(c.get("text", "") for c in r["result"]["content"])
        except (KeyError, TypeError):
            return json.dumps(r)

    def hook(self, event, **payload):
        return subprocess.run([BIN, "hook", "claude-code", event], env=self.P.env(self.who), capture_output=True,
                              timeout=60, input=json.dumps({"session_id": self.sid, "cwd": self.cwd, **payload}).encode())

    def prompt(self, text):
        self.hook("user-prompt-submit", hook_event_name="UserPromptSubmit", prompt=text)
        self.hook("stop", hook_event_name="Stop", stop_hook_active=False, last_assistant_message="ok")

    def inbox_until(self, words, secs=20):
        return until(lambda: (lambda x: x if words in x else None)(self.tool("check_inbox")), secs) or ""

    def close(self):
        try:
            self.p.stdin.close()
            self.p.wait(10)
        except Exception:
            self.p.kill()


def logging_notifier(P):
    """The system's notification (notify-send), standing in: it writes down what it was asked to show. A desktop
    session's bus is said to be there, as it is in a person's desktop."""
    env = P.env
    P.env = lambda who: dict(env(who), DBUS_SESSION_BUS_ADDRESS="unix:path=" + os.path.join(P.D, "bus"))
    with open(os.path.join(P.fake, "notify-send"), "w") as f:
        f.write('#!/bin/sh\nprintf "%s\\n" "$*" >> "$HUDDLE_HOME/notified"\n')
    os.chmod(os.path.join(P.fake, "notify-send"), 0o755)


def scene(P, hold=True, agents=True):
    """alice and bob in acme; project api with both; alice has two sessions in acme/api, bob one. alice holds what bob
    writes (`hold`), set on her page."""
    team_cli(P)
    for w in ("alice", "bob"):
        P.cli(w, "setup", "--no-service")
    ca, cb = checkout(P, "alice"), checkout(P, "bob")
    P.cli("alice", "project", "create", "api", "--repo", "acme/api")
    P.cli("alice", "project", "add", "api", "bob")
    if not until(lambda: "api" in P.cli("bob", "project"), 30):
        raise Step("bob is not in project api")
    out = []
    if agents:
        a1, a2, b1 = Agent(P, "alice", ca), Agent(P, "alice", ca), Agent(P, "bob", cb)
        a1.prompt("Make the parser faster")
        a2.prompt("Write the release notes")
        b1.prompt("Fix the flaky login test")
        until(lambda: P.cli("alice", "who", "--all").count("claude") >= 3, 30)
        out = [a1, a2, b1]
    P.open_huddle("alice")
    P.open_huddle("bob")
    if hold:
        r = api(P, "alice", "inbound('bob','hold')")
        if r.get("error"):
            raise Step(f"alice could not hold bob's messages: {r}")
    return out


def to_of(P, who):
    return api(P, who, "writeTo()")


def wait_to(P, who, ok, secs=30):
    """`writeTo()` again until `ok(answer)`: a teammate's sessions reach this computer within seconds."""
    return until(lambda: (lambda r: r if ok(r) else None)(to_of(P, who)), secs) or to_of(P, who)


def part_many():
    P = Part("many", {"alice": "mbp", "bob": "xps"})
    agents = []
    try:
        agents = scene(P)
        a1, a2, b1 = agents
        t = wait_to(P, "bob", lambda r: sum(1 for s in r.get("sessions", []) if s["person"] == "alice"
                                             and s["status"] != "offline") >= 2)
        P.check("bob's Huddle lists whom he can write to: sessions with person, computer, agent, repository, status",
                {s["person"] for s in t["sessions"]} == {"alice", "bob"}
                and all(s["machine"] and s["agent"] and s["repo"] == "acme/api" for s in t["sessions"]), j(t)[:1500])
        P.check("... the people, with how many sessions each runs and their computers",
                {p["person"]: p["running"] for p in t["people"]} == {"alice": 2, "bob": 1}
                and all(p["computers"] for p in t["people"]), j(t["people"]))
        P.check("... and his projects, with how many sessions work in each now, and the limits for files",
                [(p["project"], p["running"]) for p in t["projects"]] == [("api", 3)]
                and t["limits"]["files"] == 10, j(t["projects"]) + j(t["limits"]))
        P.check("no address code anywhere a page would show: sessions have a key the page passes back, never builds",
                all("/" in s["session"] for s in t["sessions"]) and not any(k in j(t) for k in ("repo:", '"*"')), "")

        # the file, chosen in the browser's own file dialog: a stand-in for the screen's control, reading the file in
        # the browser as the screen will
        note = os.path.join(P.D, "notes.md")
        with open(note, "w") as f:
            f.write("# Parser\n\n- the lexer allocates per token\n")
        P.do("bob", "eval", js="(()=>{const i=document.createElement('input');i.type='file';i.multiple=true;"
             "i.setAttribute('aria-label','Attach files');i.id='pick9';document.body.append(i);return true})()")
        P.do("bob", "upload", label="Attach files", path=note)
        P.do("bob", "eval", js="(async()=>{const fs=[...document.getElementById('pick9').files];window.F9=await "
             "Promise.all(fs.map(async f=>({name:f.name,content:await f.text()})));window.S9=fs.map(f=>({name:f.name,"
             "bytes:f.size}));return true})()")
        choice = j([{"kind": "project", "project": "api"}])
        c = api(P, "bob", f"writeCheck({choice},{{files:window.S9}})")
        rec = {(x["person"], x["will"]) for x in c.get("recipients", [])}
        # (the agents here are Huddle's MCP server without Claude Code's channel: they read their inbox)
        P.check("before sending, bob's Huddle says who gets it: alice's two sessions, held there; his own, inbox",
                sorted((x["person"], x["will"]) for x in c.get("recipients", []))
                == [("alice", "held"), ("alice", "held"), ("bob", "inbox")], j(c)[:1500])
        P.check("... with how many at each, which choice reaches each, and the file held to the limits",
                c["counts"] == {"held": 2, "inbox": 1} and all(x["via"] == [0] for x in c["recipients"])
                and c["files"]["ok"] and c["files"]["each"][0]["name"] == "notes.md", j(c)[:1500])
        P.check("... and that showing it on their screen is for one session only", c["notify"]["ok"] is False
                and "one session" in c["notify"]["why"], j(c["notify"]))
        s = api(P, "bob", f"writeSend({choice},'Please look at the parser before Friday',{{files:window.F9}})")
        got = {(x["person"], x["state"]) for x in s.get("recipients", [])}
        P.check("after sending, what happened at each: held at alice's two, in his own's inbox",
                sorted(x["state"] for x in s.get("recipients", [])) == ["held", "held", "queued"]
                and sorted(x["stage"] for x in s["recipients"]) == ["held", "held", "queued"]
                and len(s["ids"]) == 3 and s["files"] == [{"name": "notes.md", "bytes": os.path.getsize(note)}],
                j(s)[:1500])
        P.check("... with each one's stage and when", all(x["stage"] and x["stage_at"] for x in s["recipients"]),
                j(s)[:1500])
        ids = s["ids"]
        g = b1.inbox_until("before Friday")
        P.check("bob's own agent got it, with the file saved where it can read it", "notes.md" in g, g)

        # alice: both held, whole, on her Huddle
        h = until(lambda: (lambda r: r if len(r.get("held", [])) == 2 else None)(api(P, "alice", "heldList()")), 20) \
            or api(P, "alice", "heldList()")
        P.check("alice's Huddle lists both held messages whole: from whom, to which session, the text, the file",
                len(h.get("held", [])) == 2 and all(x["from_person"] == "bob" and x["by_person"]
                                                    and x["files"] == ["notes.md"] and "before Friday" in x["text"]
                                                    and x["session"] for x in h["held"]), j(h)[:1500])
        v = api(P, "alice", "view(0)")
        P.check("... and her view has them as held", sum(1 for w in v["view"]["waiting"] if w["kind"] == "held") == 2,
                j(v["view"]["waiting"])[:800])
        r = api(P, "alice", "held(true)")
        P.check("passing them all on asks for Huddle's window, once", (r.get("confirm") or {}).get("code")
                and r.get("count") == 2, j(r))
        w = P.answer_window("alice", r["confirm"]["code"])
        P.check("the one window lists the message once, in words, with both sessions it goes to and its file",
                w.count("Please look at the parser before Friday") == 1 and "bob, to your api-claude and api-claude-2"
                in w and "notes.md" in w and "the 2 agents" in w and "terminal@" not in w, w)
        g1, g2 = a1.inbox_until("before Friday"), a2.inbox_until("before Friday")
        P.check("both of alice's agents get it once passed on, with its file", "notes.md" in g1 and "notes.md" in g2,
                g1 + g2)
        P.check("nothing is held on alice's computer now", not api(P, "alice", "heldList()")["held"])
        q = until(lambda: (lambda r: r if all(m["stage"] == "handed_to_agent" for m in r["messages"]) else None)(
            api(P, "bob", f"writeSent({j(ids)})")), 30) or api(P, "bob", f"writeSent({j(ids)})")
        P.check("bob's Huddle follows: all three given to the agent, each with when",
                [m["stage"] for m in q["messages"]] == ["handed_to_agent"] * 3
                and all(m["stage_at"] >= m["at"] for m in q["messages"]), j(q))
        vb = api(P, "bob", "view(0)")
        mine = [m for m in vb["view"]["messages"] if m["id"] in ids and m["dir"] == "sent"]
        P.check("bob's day has the three messages, each with its file's name", len(mine) == 3
                and all(m["files"] == ["notes.md"] for m in mine), j(mine)[:1200])
        P.shot("bob", "many-bob")
    except Step as e:
        P.check("the part goes on", False, e)
    finally:
        for a in agents:
            a.close()
        P.finish()
    return P


def claim_page(P, who):
    """What a program on this computer can do: ask Huddle for a page (`huddle page --print`), claim it, and use its key
    without any browser ever showing it."""
    out = P.cli(who, "page", "--print")
    path = next((w for w in out.split() if w.endswith(".html")), None)
    html = text_of(path) if path else ""
    m = re.search(r'action="(http://127\.0\.0\.1:(\d+)/claim)".*?name="code" value="([0-9a-f]+)"', html, re.S)
    if not m:
        raise Step(f"no launch file to claim: {out} {html[:400]}")
    url, port, code = m.group(1), m.group(2), m.group(3)
    origin = f"http://127.0.0.1:{port}"
    req = urllib.request.Request(url, data=f"code={code}".encode(), method="POST",
                                 headers={"Origin": "null", "Content-Type": "application/x-www-form-urlencoded"})
    page = urllib.request.urlopen(req, timeout=10).read().decode()
    token = re.search(r'"token"\s*:\s*"([0-9a-f]+)"', page) or re.search(r'([0-9a-f]{32})', page)
    return origin, token.group(1)


def script_post(origin, token, path, body):
    req = urllib.request.Request(origin + path, data=json.dumps(body).encode(), method="POST", headers={
        "Origin": origin, "Content-Type": "application/json", "X-Huddle-Token": token,
        "Host": origin.split("//")[1]})
    try:
        return json.loads(urllib.request.urlopen(req, timeout=10).read())
    except urllib.error.HTTPError as e:
        return {"status": e.code}


def part_refuse():
    P = Part("refuse", {"alice": "mbp", "bob": "xps"})
    agents = []
    try:
        agents = scene(P)
        wait_to(P, "bob", lambda r: any(s["person"] == "alice" and s["status"] != "offline" for s in r["sessions"]))
        to = api(P, "bob", "writeTo()")
        key = next(s["session"] for s in to["sessions"] if s["person"] == "alice" and s["name"] == "api-claude")
        ids = []
        for t in ["first ask", "second ask"]:
            ids += api(P, "bob", f"writeSend({j([{'kind': 'session', 'session': key}])},{j(t)})")["ids"]
        until(lambda: len(api(P, "alice", "heldList()")["held"]) == 2, 20)
        os.path.exists(os.path.join(P.hh("alice"), "confirm-text")) and os.remove(
            os.path.join(P.hh("alice"), "confirm-text"))
        r = api(P, "alice", "held(false)")
        P.check("refusing all held is at once, and says what it did", r.get("refused") == 2
                and r.get("said") == "Refused 2 messages.", j(r))
        time.sleep(1)
        P.check("... with no window", not os.path.exists(os.path.join(P.hh("alice"), "confirm-text")))
        P.check("nothing is held now", "Nothing held" in P.cli("alice", "held"), P.cli("alice", "held"))
        q = until(lambda: (lambda r: r if all(m["stage"] == "rejected" for m in r["messages"]) else None)(
            api(P, "bob", f"writeSent({j(ids)})")), 20) or api(P, "bob", f"writeSent({j(ids)})")
        P.check("bob's Huddle hears both were refused", [m["stage"] for m in q["messages"]] == ["rejected"] * 2, j(q))
        f = api(P, "alice", "refused()")
        P.check("alice's Huddle keeps the trace: when, from whom, to which session, the text, and that this page did it",
                [x["by"] for x in f["rows"]] == ["this_page"] * 2 and {x["text"] for x in f["rows"]}
                == {"first ask", "second ask"} and all(x["from_person"] == "bob" and x["at"] for x in f["rows"]),
                j(f))

        # a program on alice's computer, as an agent's shell could: `huddle reject --all`
        for t in ["third ask"]:
            api(P, "bob", f"writeSend({j([{'kind': 'session', 'session': key}])},{j(t)})")
        until(lambda: len(api(P, "alice", "heldList()")["held"]) == 1, 20)
        out = subprocess.run([BIN, "reject", "--all"], env=dict(P.env("alice"), CLAUDECODE="1"), capture_output=True,
                             text=True).stdout
        f = api(P, "alice", "refused()")
        P.check("a refusal by a program on this computer leaves its trace, told apart, with the text", f["rows"][-1]["by"]
                == "program" and f["rows"][-1]["text"] == "third ask", out + j(f["rows"][-1:]))

        # a script that claims a page of its own and refuses through it, with no browser ever showing that page
        api(P, "bob", f"writeSend({j([{'kind': 'session', 'session': key}])},'fourth ask')")
        until(lambda: len(api(P, "alice", "heldList()")["held"]) == 1, 20)
        origin, token = claim_page(P, "alice")
        r = script_post(origin, token, "/api/write/held", {"pass": False})
        f = api(P, "alice", "refused()")
        P.check("a script with a page's key of its own leaves its trace too, told apart from a page someone saw",
                r.get("refused") == 1 and f["rows"][-1]["by"] == "page_unseen" and f["rows"][-1]["text"] == "fourth ask",
                j(r) + j(f["rows"][-1:]))
        r = script_post(origin, token, "/api/write/held", {"pass": True})
        P.check("... and it cannot pass anything on without the person's window", r.get("error") or not r.get("said"),
                j(r))
        # history off: the trace stays, without the text
        P.cli("alice", "history", "clear")
        f2 = api(P, "alice", "refused()")
        P.check("clearing history keeps every refusal's trace (who, when, what refused), only not the text",
                len(f2["rows"]) == 4 and all(x["text"] is None for x in f2["rows"])
                and [x["by"] for x in f2["rows"]] == ["this_page", "this_page", "program", "page_unseen"], j(f2))
    except Step as e:
        P.check("the part goes on", False, e)
    finally:
        for a in agents:
            a.close()
        P.finish()
    return P


def part_shown():
    P = Part("shown", {"alice": "mbp", "bob": "xps"})
    P.shows_words("alice")  # (the check below finds bob's words on her screen)
    P.delivers("alice")  # (a message held for alice is not shown on her screen until she passes it on)
    logging_notifier(P)
    agents = []
    try:
        agents = scene(P, hold=False)
        wait_to(P, "bob", lambda r: any(s["person"] == "alice" and s["status"] != "offline" for s in r["sessions"]))
        key = next(s["session"] for s in api(P, "bob", "writeTo()")["sessions"]
                   if s["person"] == "alice" and s["name"] == "api-claude")
        one = j([{"kind": "session", "session": key}])
        # alice works in another window: her page is open but not in front, so her screen is where it shows (a page in
        # front that draws it is told it there instead, and the system's notification stays away: e485143)
        P.do("alice", "eval", js="document.hasFocus=()=>false;dispatchEvent(new Event('blur'));true")
        until(lambda: False, 1.5)
        c = api(P, "bob", f"writeCheck({one},{{notify:true}})")
        P.check("before: one session, in its inbox, and it can be shown on alice's screen",
                c["notify"]["ok"] is True and [x["will"] for x in c["recipients"]] == ["inbox"], j(c)[:800])
        s = api(P, "bob", f"writeSend({one},'Can we pair at three?',{{notify:true}})")
        P.check("sent, and alice's computer says it showed it on her screen", s["recipients"][0]["state"] == "queued"
                and s["recipients"][0]["screen"] == {"shown": True, "why": None}, j(s)[:800])
        shown = until(lambda: text_of(os.path.join(P.hh("alice"), "notified")), 20) or ""
        P.check("alice's computer shows it on her screen (the system's notification)", "pair at three" in shown, shown)
        P.do("alice", "eval", js="delete document.hasFocus;dispatchEvent(new Event('focus'));true")
        v = until(lambda: (lambda v: v if v["view"].get("shown") else None)(api(P, "alice", "view(0)")), 20) \
            or api(P, "alice", "view(0)")
        sh = (v["view"].get("shown") or [{}])[0]
        P.check("alice's page has it: from whom, to which session, the text, that it asked for her screen",
                sh.get("why") == "screen" and sh.get("from", "").startswith("bob/") and sh.get("session")
                and sh.get("text") == "Can we pair at three?", j(v["view"].get("shown")))
        a = api(P, "alice", f"writeCheck([],{{reply:{j(sh['id'])}}})")
        P.check("before answering, her Huddle says it goes to bob, now", [(x["person"], x["will"]) for x in
                                                                          a["recipients"]] == [("bob", "now")], j(a))
        r = api(P, "alice", f"writeSend([],'Yes, at three',{{reply:{j(sh['id'])}}})")
        P.check("she answers on the page", r["recipients"][0]["state"] in ("pushed", "queued", "accepted"), j(r))
        v = api(P, "alice", "view(0)")
        P.check("... and it no longer waits for her", not v["view"].get("shown"), j(v["view"].get("shown")))
        vb = until(lambda: (lambda v: v if v["view"].get("shown") else None)(api(P, "bob", "view(0)")), 20) \
            or api(P, "bob", "view(0)")
        b = (vb["view"].get("shown") or [{}])[0]
        P.check("bob's page has alice's answer to him, with what it answers",
                b.get("why") == "to_you" and b.get("text") == "Yes, at three" and b.get("from", "").startswith("alice/")
                and (b.get("answers") or {}).get("text") == "Can we pair at three?", j(vb["view"].get("shown")))
        api(P, "bob", f"seen({j(b['id'])})")
        vb = api(P, "bob", "view(0)")
        P.check("seen, it goes", not vb["view"].get("shown"), j(vb["view"].get("shown")))
        q = until(lambda: (lambda r: r if r["messages"][0]["stage"] == "replied" else None)(
            api(P, "bob", f"writeSent({j(s['ids'])})")), 20) or api(P, "bob", f"writeSent({j(s['ids'])})")
        P.check("bob's message is answered", q["messages"][0]["stage"] == "replied", j(q))
    except Step as e:
        P.check("the part goes on", False, e)
    finally:
        for a in agents:
            a.close()
        P.finish()
    return P


def part_rules():
    P = Part("rules", {"alice": "mbp", "bob": "xps"})
    agents = []
    try:
        agents = scene(P, hold=False)
        wait_to(P, "bob", lambda r: sum(1 for s in r["sessions"] if s["person"] == "alice") >= 2)
        alice = j([{"kind": "person", "person": "alice"}])
        no = lambda r, words: bool(r.get("error")) and words in r["error"]
        r = api(P, "bob", f"writeSend({alice},'hi',{{notify:true}})")
        P.check("showing it on their screen is refused for more than one session", no(r, "one session at a time"), j(r))
        r = api(P, "bob", f"writeSend({alice},'   ')")
        P.check("nothing written is refused", no(r, "Write something first"), j(r))
        r = api(P, "bob", "writeSend([],'hi')")
        P.check("nobody chosen is refused", no(r, "Choose who gets it"), j(r))
        r = api(P, "bob", f"writeSend({j([{'kind': 'person', 'person': 'zed'}])},'hi')")
        P.check("someone not in the team: nobody gets it, and it says why", no(r, "Nobody called zed"), j(r))
        r = api(P, "bob", f"writeSend({j([{'kind': 'session', 'session': 'alice/x@nowhere'}])},'hi')")
        P.check("a session Huddle does not know", no(r, "no such session"), j(r))
        many = j([{"name": f"f{i}.md", "content": "x"} for i in range(11)])
        r = api(P, "bob", f"writeSend({alice},'hi',{{files:{many}}})")
        P.check("eleven files are refused", no(r, "at most 10"), j(r))
        big = j([{"name": "big.md", "content": "x" * (257 * 1024)}])
        r = api(P, "bob", f"writeSend({alice},'hi',{{files:{big}}})")
        P.check("a file over 256 KB is refused", no(r, "at most 256 KB"), j(r))
        c = api(P, "bob", f"writeCheck({alice},{{files:[{{name:'a.md',bytes:300000}},{{name:'b.md',bytes:300000}}]}})")
        P.check("before reading them, files over the limits are said: each, and in all", c["files"]["ok"] is False
                and all(not e["ok"] and "256 KB" in e["why"] for e in c["files"]["each"])
                and "512 KB" in c["files"]["why"], j(c["files"]))
        r = api(P, "bob", f"writeSend({alice},'binary',{{files:[{{name:'a.bin',content:'a\\u0000b'}}]}})")
        P.check("a binary file is refused", no(r, "binary"), j(r))
        path = j([{"name": "../../.ssh/id_rsa", "content": "not a key"}])
        r = api(P, "bob", f"writeSend({j([{'kind': 'person', 'person': 'bob'}])},'path',{{files:{path}}})")
        P.check("a file name with a path is made a plain name, sent nowhere else",
                not r.get("error") and "/" not in r["files"][0]["name"] and ".." not in r["files"][0]["name"], j(r))
        r = api(P, "bob", "writeSend([{kind:'nobody'}],'hi')")
        P.check("a choice Huddle does not know is a bad request", bool(r.get("error")), j(r))
        r = api(P, "bob", f"writeCheck({j([{'kind': 'project', 'project': 'web'}])})")
        P.check("a project that does not exist reaches nobody, and says why",
                r["recipients"] == [] and "no project called web" in r["choices"][0]["why"], j(r))
        P.cli("alice", "project", "create", "secret", "--repo", "acme/secret")
        until(lambda: "secret" in P.cli("bob", "project"), 15)
        r = api(P, "bob", f"writeCheck({j([{'kind': 'project', 'project': 'secret'}])})")
        P.check("a project one is not in reaches nobody", r["recipients"] == [] and r["choices"][0]["why"], j(r))
        # alice refuses bob altogether: his Huddle says so before he sends
        api(P, "alice", "inbound('bob','refuse')")
        r = until(lambda: (lambda c: c if c["recipients"] and c["recipients"][0]["will"] == "refused" else None)(
            api(P, "bob", f"writeCheck({alice})")), 20) or api(P, "bob", f"writeCheck({alice})")
        P.check("when alice takes no messages from bob, his Huddle says so before he sends, and why",
                {x["will"] for x in r["recipients"]} == {"refused"}
                and "alice does not take messages from you" in r["recipients"][0]["why"], j(r)[:800])
        # alice's computer goes away: offline, kept for a week
        P.cli("alice", "stop", timeout=60)
        r = until(lambda: (lambda c: c if c["recipients"] and c["recipients"][0]["will"] == "offline" else None)(
            api(P, "bob", f"writeCheck({j([{'kind': 'session', 'session': agents_key(P)}])})")), 40)
        P.check("a computer that is away: offline, with until when this one keeps trying",
                r and r["recipients"][0]["until"] and r["recipients"][0]["until"] > time.time() * 1000 + 6 * 86400000,
                j(r)[:800])
    except Step as e:
        P.check("the part goes on", False, e)
    finally:
        for a in agents:
            a.close()
        P.finish()
    return P


def agents_key(P):
    return next(s["session"] for s in api(P, "bob", "writeTo()")["sessions"] if s["person"] == "alice")


class RealClaude:
    """The real Claude Code, open in alice's terminal (a pseudo-terminal here) with her home, so the hooks and the MCP
    server `huddle setup` wrote there report to her Huddle. Its network and sign-in come from this environment, as the
    `realclaude` helper gives them. The folder is marked trusted and Huddle's send_message allowed beforehand, as a
    person who has used it before would have."""

    def __init__(self, P, who, cwd, allow=("mcp__huddle__send_message", "mcp__huddle__check_inbox")):
        self.P, self.who, self.cwd, self.out, self.pid, self.fd = P, who, cwd, b"", None, None
        drop = ("CLAUDE_CODE_MESSAGING_SOCKET", "CLAUDE_CODE_MESSAGING_TOKEN", "CLAUDE_CODE_SESSION_ID",
                "CLAUDE_CODE_REMOTE_SESSION_ID", "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "AI_AGENT")
        e = {k: v for k, v in os.environ.items() if k not in drop and not k.startswith("HUDDLE")}
        pe = P.env(who)
        e.update(HOME=pe["HOME"], CLAUDE_CONFIG_DIR=pe["CLAUDE_CONFIG_DIR"], HUDDLE_HOME=pe["HUDDLE_HOME"],
                 HUDDLE_MACHINE=pe["HUDDLE_MACHINE"], HUDDLE_NO_UPDATE="1", HUDDLE_NO_SERVICE="1",
                 TERM="xterm-256color", PATH=os.path.dirname(BIN) + os.pathsep + os.environ.get("PATH", ""))
        self.env = e
        cfg = pe["CLAUDE_CONFIG_DIR"]
        jf = os.path.join(cfg, ".claude.json")
        v = json.loads(text_of(jf) or "{}")
        # lspRecommendationDisabled: Claude Code offers an LSP plugin after an edit to a source file, in a dialog that
        # takes the next thing typed (its Enter picks "Not now") so that message is never sent; this person turned
        # those offers off, as the dialog's fourth choice does
        v.update(hasCompletedOnboarding=True, theme="light", lspRecommendationDisabled=True)
        v.setdefault("projects", {})[cwd] = {"hasTrustDialogAccepted": True, "hasCompletedProjectOnboarding": True}
        json.dump(v, open(jf, "w"))
        st = os.path.join(cfg, "settings.json")
        v = json.loads(text_of(st) or "{}")
        v.setdefault("permissions", {}).setdefault("allow", []).extend(allow)
        json.dump(v, open(st, "w"))

    def start(self):
        import pty
        self.pid, self.fd = pty.fork()
        if self.pid == 0:
            os.chdir(self.cwd)
            os.execvpe("claude", ["claude", "--model", "haiku"], self.env)
        self.pump(8)

    def pump(self, secs):
        import select
        end = time.time() + secs
        while time.time() < end:
            r, _, _ = select.select([self.fd], [], [], 0.2)
            if r:
                try:
                    self.out += os.read(self.fd, 65536)
                except OSError:
                    return

    def screen(self):
        return re.sub(rb"\x1b\[[0-9;?>]*[a-zA-Z]", b"", self.out).decode(errors="replace")

    def type(self, text, secs=90, wait=None):
        mark = len(self.out)
        os.write(self.fd, text.encode())
        # Enter only once the input box shows the whole text: sent while Claude Code still takes the text in (a long
        # line arrives as a paste, then wraps and redraws), the Enter goes into the paste and nothing is sent
        flat = lambda b: re.sub(r"\s", "", re.sub(rb"\x1b\[[0-9;?>]*[a-zA-Z]", b"", b).decode(errors="replace"))
        end = time.time() + 20
        while time.time() < end and re.sub(r"\s", "", text[-24:]) not in flat(self.out[mark:]):
            self.pump(0.3)
        self.pump(0.8)
        os.write(self.fd, b"\r")
        end = time.time() + secs
        while time.time() < end:
            self.pump(1)
            tail = re.sub(rb"\x1b\[[0-9;?>]*[a-zA-Z]", b"", self.out[mark:]).decode(errors="replace")
            if (wait or "\x00") in tail.split(text[-12:])[-1] and re.search(r"done \d", tail):
                self.pump(1.5)
                break
        return re.sub(rb"\x1b\[[0-9;?>]*[a-zA-Z]", b"", self.out[mark:]).decode(errors="replace")

    def close(self):
        if self.pid:
            try:
                os.kill(self.pid, 9)
                os.waitpid(self.pid, 0)
            except OSError:
                pass


def team_tab(P, who):
    P.do(who, "eval", js="document.querySelector('[data-z=team]').click()")
    time.sleep(1.5)


def part_screens():
    """The screens, used as two people use them: bob writes to everyone in the project from the Write panel; alice
    passes on both held at once through Huddle's window, then refuses two at once without one; a program's refusal
    leaves a trace on her page, told apart from another page's."""
    P = Part("screens", {"alice": "mbp", "bob": "xps"})
    agents = []
    try:
        agents = scene(P, hold=True)
        a1, a2, b1 = agents
        wait_to(P, "bob", lambda r: sum(s["person"] == "alice" and s["status"] != "offline" for s in r["sessions"]) >= 2)
        P.do("bob", "eval", js="HUD.nav.project('api')")
        P.click("bob", "Write to alice")  # (one teammate: the line names them; everyone is one choice further)
        P.click("bob", "Who gets it: alice\u2019s Huddle page. Change")
        P.click("bob", "everyone in api")
        P.see("bob", "To everyone in api.")
        P.fill("bob", "What you write", "The login test is flaky on main. Please do not merge into main until I write again.")
        P.see("bob", "It waits for alice: Claude Code gets it only after alice passes it on.")
        P.check("before: bob's Write panel says who gets it and what happens at each",
                re.search(r"Three sessions of two people\.", P.text("bob")) is not None, P.text("bob")[:1500])
        # a file chosen in the browser's own dialog, from Add files: it is listed, to go with the message
        note = os.path.join(P.D, "notes.md")
        with open(note, "w") as f:
            f.write("# Login test\n\n- fails one run in five on main\n")
        P.do("bob", "upload", role="button", name="Add files", path=note)
        P.see("bob", "notes.md", ms=10000)
        P.check("... the file is listed with the message, to take off again if wanted",
                P.B("count", "bob", role="button", name="Take notes.md off").get("value") == 1, P.text("bob")[:1200])
        # to one session it can also show on that person's screen: the choice is there and holds; then back to everyone
        P.click("bob", "Who gets it: everyone in api. Change")
        P.click("bob", "everything you run")
        P.click("bob", "Shown on a screen: shows on no one\u2019s screen. Change", ms=20000)
        P.click("bob", "also shows on your screen")
        P.check("... to one session, it can also show on the person's screen: the choice holds",
                until(lambda: P.B("count", "bob", role="button",
                                  name="Shown on a screen: also shows on your screen. Change").get("value") == 1, 10),
                P.text("bob")[:1500])
        P.click("bob", "Who gets it: everything you run. Change")
        P.click("bob", "everyone in api")
        P.see("bob", "Three sessions of two people.")
        # not waking them: the panel says each waits for its next pause; then back to waking each
        P.click("bob", "How agents get it: wakes each agent. Change")
        P.click("bob", "waits for each one\u2019s next pause")
        P.see("bob", "It waits for each one\u2019s next pause.")
        P.check("... it can wait for each one's next pause instead of waking it: the choice holds",
                until(lambda: P.B("count", "bob", role="button",
                                  name="How agents get it: waits for each one\u2019s next pause. Change").get("value") == 1, 10),
                P.text("bob")[:1500])
        P.click("bob", "How agents get it: waits for each one\u2019s next pause. Change")
        P.click("bob", "wakes each agent")
        P.shot("bob", "write-ready")
        P.click("bob", "Send to three sessions")
        P.check("what was sent is not kept as a draft", until(lambda: P.do("bob", "eval", js="(()=>{dispatchEvent(new PageTransitionEvent('pagehide'));return !sessionStorage.getItem('huddle.write')})()"), 10),
                P.do("bob", "eval", js="sessionStorage.getItem('huddle.write')"))
        P.see("bob", "Sent at")
        P.see("bob", "Shown to alice at")
        P.check("after: it says what did happen at each", "Shown to alice at" in P.text("bob"), P.text("bob")[:1500])
        P.says_true("bob", "Write, sent")
        P.shot("bob", "write-sent")
        team_tab(P, "alice")
        P.see("alice", "bob wrote to your Claude Code in api-claude and api-claude-2,")
        t = P.text("alice")
        P.check("one message to her two sessions is one wait, from bob himself, not his agent",
                "bob\u2019s agent" not in t and "bob\u2019s Claude Code" not in t and t.count("The login test is flaky on main") == 1
                and "They get it only if you give it." in t, t[:1500])
        P.shot("alice", "held-one")
        P.click("alice", "Give it to both")
        code = P.code_shown("alice")
        w = P.answer_window("alice", code)
        P.check("one window lists it once, whole, to both of her sessions",
                w.count("The login test is flaky on main") == 1 and "api-claude and api-claude-2" in w, w)
        P.see("alice", "They get it only if you give it.", not_=True)
        P.shot("alice", "held-passed")
        g1, g2 = a1.inbox_until("flaky on main"), a2.inbox_until("flaky on main")
        P.check("her agents have it, with the file chosen in the page", g1 and g2 and "notes.md" in g1, g1 + g2)
        P.see("bob", "alice gave them to Claude Code at", ms=30000)
        P.check("bob's panel follows: nothing is held any more, alice's two have it",
                "only if alice gives it" not in P.text("bob") and "Each has it." in P.text("bob")
                and "alice gave them to Claude Code at" in P.text("bob"), P.text("bob")[:1500])
        tos = [s for s in to_of(P, "bob")["sessions"] if s["person"] == "alice"]
        for s, day in zip(tos * 2, ("today", "tomorrow", "on Friday", "next week")):  # (over three wait in one panel)
            b1.tool("send_message", to=f"alice/{s['name']}", message=f"Can I rebase your branch onto main {day}?")
        # (one name for one sender: his agent by its name, as everywhere else)
        P.see("alice", "Four messages from bob\u2019s Claude Code are held for you", ms=30000)
        P.click("alice", "Read them")
        P.click("alice", "Refuse all four")
        P.see("alice", "Refuse all four? bob is told.")
        P.click("alice", "Refuse all four", exact=True)
        P.see("alice", "Refused four")
        P.check("refusing all is at once, with no window", not os.path.exists(os.path.join(P.hh("alice"), "confirm-text")))
        P.shot("alice", "held-refused")
        P.open_huddle("alice")
        team_tab(P, "alice")
        P.see("alice", "You or a program here refused four held messages from bob")
        quiet = P.do("alice", "eval", js="(()=>{const q=document.querySelector('#team .mt9q');return q?[!!q.closest('.tm-wait'),"
                     "getComputedStyle(q.querySelector('p')).color,getComputedStyle(document.querySelector('.tm-lede')).color]:null})()")
        P.check("opened again, her own refusal is one quiet grey line, not a black wait (no false alarm)",
                quiet and not quiet[0] and quiet[1] != quiet[2] and "more wait" not in P.text("alice")
                and not P.do("alice", "eval", js="[...document.querySelectorAll('[aria-label]')].some(e=>/more waits? for you/.test(e.getAttribute('aria-label')))"), quiet)
        P.click("alice", "Read them")
        P.see("alice", "on another Huddle page of this computer")
        P.check("... read, it says where each was refused (the page keeps nothing in the browser), and that bob was told",
                "bob was told." in P.text("alice"), P.text("alice")[:1500])
        P.click("alice", "Done")
        P.see("alice", "You or a program here refused", not_=True)
        b1.tool("send_message", to=f"alice/{tos[0]['name']}", message="One more: is the release on Friday?")
        until(lambda: "release on Friday" in j(api(P, "alice", "heldList()")), 20)
        P.cli("alice", "reject", "--all")
        P.open_huddle("alice")
        team_tab(P, "alice")
        # opened anew, the page has forgotten what she read: the two her page refused and the program's one are one line
        P.see("alice", "You or a program here refused five held messages from bob", ms=20000)
        P.click("alice", "Read them")
        P.see("alice", "by a program on this computer, not on a Huddle page", ms=20000)
        P.check("a program's refusal leaves a trace on her page, findable and true", True)
        P.says_true("alice", "held and refused")
        P.shot("alice", "trace")
    except Step as e:
        P.check("the part goes on", False, e)
    finally:
        for a in agents:
            a.close()
        P.finish()
    return P


def part_claude():
    P = Part("claude", {"alice": "mbp", "bob": "xps"})
    cc = None
    try:
        P.delivers("alice", "bob")  # (else it waits for alice, as anything of a teammate's does)
        scene(P, hold=False, agents=False)
        code = os.path.join(P.home("alice"), "code", "api")
        cc = RealClaude(P, "alice", code)
        cc.start()
        out = cc.type("Reply with the single word: pineapple", wait="pineapple")
        P.check("the real Claude Code answers alice in her terminal", "pineapple" in out.lower().split("single word")[-1],
                out[-600:])
        t = wait_to(P, "bob", lambda r: any(s["person"] == "alice" and s["agent"] == "claude-code"
                                           and s["status"] != "offline" for s in r["sessions"]), 40)
        s0 = next((s for s in t["sessions"] if s["person"] == "alice" and s["status"] != "offline"), None)
        P.check("bob's Huddle lists alice's Claude Code session, running", s0 is not None, j(t)[:1200])
        if not s0:
            raise Step("no session of alice's to write to")
        ask = "Please answer me with Huddle's send_message: say only the word mango."
        P.do("bob", "eval", js="HUD.nav.project('api')")
        P.click("bob", "Write to alice")  # (one teammate: the line names them; everyone is one choice further)
        P.click("bob", "Who gets it: alice\u2019s Huddle page. Change")
        P.click("bob", "everyone in api")
        P.fill("bob", "What you write", ask)
        P.see("bob", "Claude Code reads it at once")
        P.check("before: bob's Write panel says her Claude Code reads it at once", "Claude Code reads it at once" in P.text("bob"),
                P.text("bob")[:1200])
        P.shot("bob", "claude-write")
        P.do("bob", "eval", js="document.querySelector('.mw9a .k').click()")
        P.see("bob", "Sent at")
        s = {"ids": [m["id"] for m in api(P, "bob", "view(0)")["view"]["messages"] if m["body"] == ask]}
        P.check("bob writes to it from his page", len(s["ids"]) == 1, j(s))
        # it reads it between turns, or wakes up when idle; nudge the terminal once if it has not woken in 40 s
        got = until(lambda: (lambda v: v if any("mango" in x["text"].lower() for x in v["view"].get("shown") or [])
                             else None)(api(P, "bob", "view(0)")), 60)
        if not got:
            cc.type("Check your Huddle inbox and do what it asks.", wait="mango", secs=90)
            got = until(lambda: (lambda v: v if any("mango" in x["text"].lower() for x in v["view"].get("shown") or [])
                                 else None)(api(P, "bob", "view(0)")), 40)
        q = api(P, "bob", f"writeSent({j(s['ids'])})")
        P.check("bob's Huddle says it was given to her Claude Code", q["messages"][0]["stage"] in
                ("handed_to_agent", "replied"), j(q))
        sh = next((x for x in (got or {}).get("view", {}).get("shown") or [] if "mango" in x["text"].lower()), None)
        P.check("alice's Claude Code answered bob, and bob's page has the answer, from her session, for him",
                sh is not None and sh["why"] == "to_you" and sh["from"].startswith("alice/"),
                j(sh) + cc.screen()[-1500:])
        print(f"answer on bob's page: {j(sh)}", flush=True)
        P.shot("bob", "claude-bob")
        team_tab(P, "bob")
        P.see("bob", "answered you", ms=20000)
        P.check("bob's page shows her Claude Code's answer where things wait", "mango" in P.text("bob").lower(),
                P.text("bob")[:1500])
        P.shot("bob", "claude-answer")
        P.click("bob", "Seen")
        P.see("bob", "answered you", not_=True)
    except Step as e:
        P.check("the part goes on", False, e)
    finally:
        if cc:
            cc.close()
        P.finish()
    return P


PARTS = {"many": part_many, "refuse": part_refuse, "shown": part_shown, "rules": part_rules, "screens": part_screens,
         "claude": part_claude}

if __name__ == "__main__":
    want = sys.argv[1:] or list(PARTS)
    done = []
    threads = [threading.Thread(target=lambda n=n: done.append(PARTS[n]())) for n in want]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    res = [r for P in done for r in P.results]
    bad = [f"{P.name}: {n}" for P in done for n, ok in P.results if not ok]
    print(f"{len(res) - len(bad)}/{len(res)} checks passed in {time.time() - S.T0:.0f} s")
    if bad or len(done) < len(want):
        print("Failed:\n  " + "\n  ".join(bad))
        sys.exit(1)
    # the working folder goes once every check passed (it holds copies of the program), unless asked to keep it
    if os.environ.get("HUDDLE_E2E_KEEP") != "1":
        shutil.rmtree(S.TOP, ignore_errors=True)
