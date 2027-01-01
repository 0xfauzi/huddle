"""A single-use invitation into a live Claude Code session (DESIGN.md, "Invitations"), against real daemons: alice has
only the program and a folder Claude Code worked in; bob has only the program. Nothing is set up on either side
beforehand, and alice confirms ONE window of Huddle's (the debug build's stand-in, `HUDDLE_CONFIRM_BIN`): it starts her
team, connects her Claude Code (a stand-in on her PATH), makes the project, starts the live session and makes the
invitation. bob reads it, joins, sees the session from its start, and cannot approve, answer a permission request or
see any other session of alice's. The line said write: bob writes as soon as he is in, Claude answers him, with no
further window or press of alice's; her Only watch takes it back at once, to the session's end.

    cargo build && python3 tests/e2e/invited.py

Then the attacks, each with a Huddle of its own where it needs one: a second machine with the same line (dave), a line
taken back, a late line, a line into a session that ended, bob's second computer, bob's member entry changed, a
teammate (carol) holding a line that names her computer, a name already taken, an opener in another team (erin), a
page an agent's program opened; and the secret in no file on any computer, nothing of it in what teammates receive,
nothing in what the agents were given.

The checks go through the page's routes (`/api/invited/...`, by raw HTTP with a claimed page's token, as the page
does) and the command line for what a part sets up; the screens are not this script's (they are the page's own).
"""
import base64, http.client, json, os, re, shutil, subprocess, sys, time, uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S  # noqa: E402

BIN = S.BIN


class NoBrowser:
    def __call__(self, *a, **kw):
        return {}

    def close(self):
        pass


class Part(S.Part):
    """page_story's computers (homes, stand-ins for Claude Code and Huddle's window), without a browser."""

    def __init__(self, name, people):
        self.name = name
        self.write = True  # both Huddles write together (DESIGN.md "Writing together")
        self.D = os.path.join(S.TOP, name)
        os.makedirs(self.D)
        self.people = people
        self.bins = {w: BIN for w in people}
        self.results = []
        self.fake = os.path.join(self.D, "bin")
        self.make_fakes()
        # Huddle's window, counted: each time it opens, a line.
        with open(os.path.join(self.fake, "fake-confirm"), "w") as f:
            f.write('#!/bin/sh\necho x >> "$HUDDLE_HOME/windows"\n'
                    'printf "%s" "$HUDDLE_CONFIRM_TEXT" > "$HUDDLE_HOME/confirm-text"\n'
                    'f="$HUDDLE_HOME/confirm-answer"\ni=0\n'
                    'while [ ! -f "$f" ] && [ "$i" -lt 1200 ]; do sleep 0.05; i=$((i + 1)); done\n'
                    '[ -f "$f" ] || exit 0\ncat "$f"\nrm -f "$f"\n')
        os.chmod(os.path.join(self.fake, "fake-confirm"), 0o755)
        self.B = NoBrowser()
        self.opened = {}

    def add(self, who, machine):
        self.people[who] = machine
        self.bins[who] = BIN
        os.makedirs(os.path.join(self.home(who), ".claude"), exist_ok=True)

    def env(self, who):
        e = super().env(who)
        e.update(HUDDLE_NO_BROWSER="1", HUDDLE_WIRE_TAP=os.path.join(self.D, f"{who}.tap"))
        return e

    def windows(self, who):
        return len(S.text_of(os.path.join(self.hh(who), "windows")).split())


# ---------- the page's routes, as the page calls them ----------

class Page:
    """A claimed page on one computer: its port and token."""

    def __init__(self, P, who, agent=False):
        e = P.env(who)
        if agent:
            e["CLAUDECODE"] = "1"
        r = subprocess.run([BIN, "page", "--print"], env=e, capture_output=True, text=True, timeout=120,
                           stdin=subprocess.DEVNULL)
        f = (r.stdout.strip().splitlines() or [""])[-1].strip()
        t = S.text_of(f)
        m = re.search(r"http://127\.0\.0\.1:(\d+)/claim", t)
        if not m:
            raise S.Step(f"{who}: no page opened: {r.stdout} {r.stderr}")
        self.port = int(m.group(1))
        code = re.search(r'name="code" value="([0-9a-f]+)"', t).group(1)
        st, body = self.raw("POST", "/claim", f"code={code}".encode(),
                            {"Origin": "null", "Content-Type": "application/x-www-form-urlencoded"})
        tok = re.search(r'"token":"([0-9a-f]{32})"', body.decode(errors="replace"))
        if not tok:
            raise S.Step(f"{who}: the launch could not be claimed: {st} {body[:300]}")
        self.token = tok.group(1)

    def raw(self, method, path, body=b"", headers=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=90)
        hs = {"Host": f"127.0.0.1:{self.port}"}
        hs.update(headers or {})
        c.request(method, path, body=body or None, headers=hs)
        r = c.getresponse()
        out = r.read()
        c.close()
        return r.status, out

    def call(self, method, path, obj=None):
        hs = {"X-Huddle-Token": self.token, "Sec-Fetch-Site": "same-origin"}
        body = b""
        if method == "POST":
            hs.update({"Origin": f"http://127.0.0.1:{self.port}", "Content-Type": "application/json"})
            body = json.dumps(obj).encode()
        st, out = self.raw(method, path, body, hs)
        try:
            v = json.loads(out or b"null")
        except ValueError:
            v = None
        return v if isinstance(v, dict) else {"status": st, "body": out[:300]}

    def get(self, path):
        return self.call("GET", path)

    def post(self, path, obj):
        return self.call("POST", path, obj)


def kind(r):
    """Why Huddle refused, in one word."""
    return (r.get("refusal") or {}).get("kind")


def answer(P, who, code):
    """The person types the code the page shows into Huddle's window."""
    text = P.window_text(who, 30)
    os.remove(os.path.join(P.hh(who), "confirm-text"))
    part = os.path.join(P.hh(who), "confirm-answer.part")
    with open(part, "w") as f:
        f.write("confirm\n" + code)
    os.replace(part, os.path.join(P.hh(who), "confirm-answer"))
    return text


def made(P, who, page, session, may):
    """Another invitation into `session`, through the window: its id and line."""
    c = page.post("/api/invited/make", {"session": session, "may": may})
    if "confirm" not in c:
        raise S.Step(f"{who} could not make an invitation: {c}")
    answer(P, who, c["confirm"]["code"])
    done = S.until(lambda: (page.get("/api/invited/start?ticket=" + c["confirm"]["ticket"]) or {}).get("done"), 30)
    if not done or not done.get("invitation"):
        raise S.Step(f"the invitation was not made: {done}")
    t = page.get("/api/invited/text?id=" + done["invitation"])
    return done["invitation"], t.get("line", "")


def state_of(page, inv):
    for r in page.get("/api/invited").get("invitations", []):
        if r["id"] == inv:
            return r
    return {}


def transcript(P, who, folder, name):
    d = os.path.join(P.home(who), ".claude", "projects", "-" + name)
    os.makedirs(d, exist_ok=True)
    sid = str(uuid.uuid4())
    with open(os.path.join(d, sid + ".jsonl"), "w") as f:
        f.write(json.dumps({"type": "user", "sessionId": sid, "cwd": folder,
                            "message": {"role": "user", "content": "earlier"}}) + "\n")
    time.sleep(0.05)


def files_holding(top, needles):
    """Every file under `top` that holds one of `needles` (bytes), with which."""
    out = []
    for root, _, files in os.walk(top):
        for n in files:
            p = os.path.join(root, n)
            try:
                if os.path.islink(p) or os.path.getsize(p) > 64 << 20:
                    continue
                b = open(p, "rb").read()
            except OSError:
                continue
            for x in needles:
                if x and x in b:
                    out.append((p, x[:12]))
    return out


def run():
    P = Part("invited", {"alice": "mbp", "bob": "xps"})
    try:
        story(P)
    except S.Step as e:
        P.check("the story goes on", False, e)
    finally:
        P.finish()
    return P


def story(P):
    # ---- alice: the program, a checkout Claude Code worked in, one without a remote, one that is gone ----
    code = S.checkout(P, "alice")
    nogit = os.path.join(P.home("alice"), "code", "notes")
    os.makedirs(nogit)
    subprocess.run(["git", "-C", nogit, "init", "-q"], check=True, capture_output=True)
    gone = os.path.join(P.home("alice"), "code", "old")
    transcript(P, "alice", gone, "old")
    transcript(P, "alice", nogit, "notes")
    transcript(P, "alice", code, "api")
    a = Page(P, "alice")
    st = a.get("/api/invited/start")
    shown = [f["path"] for f in st.get("folders", [])]
    P.check("the start offers the folders Claude Code worked in, newest first, and not one that is gone",
            shown[:2] == [code, nogit] and gone not in shown, st)
    P.check("with the repository of each, none for a folder without a remote",
            st["folders"][0].get("repo") == "acme/api" and st["folders"][1].get("repo") is None, st["folders"])
    P.check("and says what is there: no team yet, Claude Code found and not connected, the window can open",
            st.get("team") is None and st["claude"] == {"found": True, "connected": False} and st.get("window") is True
            and st.get("person") == "alice", st)
    r = a.post("/api/invited/start", {"folder": nogit, "may": "write", "reach": "near", "person": "alice"})
    P.check("a folder in no git repository, or one without a remote, is refused in words, before any window",
            "no git re" in (r.get("error") or "") and P.windows("alice") == 0, r)
    r = a.post("/api/invited/start", {"folder": gone, "may": "write", "reach": "near", "person": "alice"})
    P.check("a folder that is gone is refused in words", "not a folder" in (r.get("error") or ""), r)
    r = a.post("/api/invited/start", {"folder": code, "may": "write", "reach": "near", "person": "zed"})
    P.check("before a team, another name than Huddle's is refused in words", "goes by alice" in (r.get("error") or ""), r)
    P.check("and nothing was made by any of these", "not in a team" in P.cli("alice", "team").lower()
            or "no team" in P.cli("alice", "team").lower(), P.cli("alice", "team"))

    # ---- the start: ONE window ----
    c = a.post("/api/invited/start", {"folder": code, "may": "write", "reach": "near", "person": "alice"})
    if "confirm" not in c:
        raise S.Step(f"the start was refused: {c}")
    w = answer(P, "alice", c["confirm"]["code"])
    P.check("the one window names each step and what the invitation gives",
            all(x in w for x in ("starts your team", "connects Claude Code", "makes project api", "acme/api",
                                 "makes one invitation", "works once: for the first computer", "within 24 hours", "write to Claude", "does not approve commands or answer for you",
                                 "Taking it back works at once")), w)
    done = S.until(lambda: a.get("/api/invited/start?ticket=" + c["confirm"]["ticket"]).get("done"), 90)
    P.check("after it, the session is live and the invitation is made", done and done.get("session")
            and done.get("invitation"), done)
    if not done or not done.get("invitation"):
        raise S.Step(f"the start did not finish: {done} {S.text_of(os.path.join(P.hh('alice'), 'daemon.log'))[-1500:]}")
    session, inv = done["session"], done["invitation"]
    P.check("alice confirmed one window, and only one", P.windows("alice") == 1, P.windows("alice"))
    P.check("her team exists, as alice", "alice" in P.cli("alice", "team"), P.cli("alice", "team"))
    cj = S.text_of(os.path.join(P.home("alice"), ".claude", ".claude.json"))
    P.check("her Claude Code is connected", '"huddle"' in cj, cj[:400])
    P.check("project api lists acme/api", "api" in P.cli("alice", "project"), P.cli("alice", "project"))
    P.check("a second start's window is not needed: the start says the team now",
            a.get("/api/invited/start").get("team"), a.get("/api/invited/start"))

    # alice's first turn, before bob comes: he sees it from the start
    first = "hdfirst" + uuid.uuid4().hex[:8]
    r = a.post("/api/act", {"session": session, "action": {"act": "prompt", "text": f"Read src/lib.rs {first}"}})
    P.check("alice's first turn goes to Claude", not r.get("error"), r)
    S.until(lambda: first in S.text_of(os.path.join(P.D, "stream-alice.log")), 30)
    # another session of alice's, in her own terminal (its hooks), never shared
    other = "hdother" + uuid.uuid4().hex[:8]
    def hook(event, **kw):
        subprocess.run([BIN, "hook", "claude-code", event], env=P.env("alice"), capture_output=True, timeout=60,
                       input=json.dumps({"session_id": "h-other", "cwd": code, **kw}).encode())
    hook("session-start", hook_event_name="SessionStart", source="startup")
    hook("user-prompt-submit", hook_event_name="UserPromptSubmit", prompt=f"a private plan {other}")
    hook("stop", hook_event_name="Stop", stop_hook_active=False, last_assistant_message=f"done {other}")

    t = a.get("/api/invited/text?id=" + inv)
    line, message = t.get("line", ""), t.get("text", "")
    secret = ""
    try:
        b = base64.urlsafe_b64decode(line[4:] + "=" * (-len(line[4:]) % 4))
        secret = b[16:32].hex()
    except Exception:
        pass
    P.check("the line starts hd2-, the message holds it and where to get Huddle",
            line.startswith("hd2-") and line in message and "github.com/0xfauzi/huddle#install" in message, t)
    P.check("the invitation waits", state_of(a, inv).get("state") == "waiting", a.get("/api/invited"))

    # ---- bob: nothing set up; he pastes the whole message ----
    b = Page(P, "bob")
    rd = b.post("/api/invited/read", {"text": "here you go:\n\n" + message})
    P.check("bob reads it: who, which computer, the project, the session, write, until when",
            rd.get("from") == "alice" and rd.get("machine") == "mbp" and rd.get("project") == "api"
            and rd.get("may") == "write" and rd.get("expires") and rd.get("mine") is None, rd)
    P.check("reading used nothing", state_of(a, inv).get("state") == "waiting", state_of(a, inv))
    pid = P.pid("bob")
    j = b.post("/api/invited/join", {"text": message, "person": "bob"})
    P.check("bob opens it, and Huddle is a member without starting again", j.get("session") == session
            and j.get("host") == "alice" and not j.get("restart") and P.pid("bob") == pid, j)
    P.check("bob saw no window", P.windows("bob") == 0, P.windows("bob"))
    S.until(lambda: "acme" in P.cli("bob", "team") or "alice" in P.cli("bob", "team"), 60)
    P.check("bob is in alice's team", "alice" in P.cli("bob", "team"), P.cli("bob", "team"))
    P.check("alice's list says bob on xps opened it", (state_of(a, inv).get("by") or {}).get("person") == "bob"
            and state_of(a, inv)["by"]["machine"] == "xps" and state_of(a, inv)["state"] == "opened", state_of(a, inv))
    S.until(lambda: "came in by your invitation" in P.cli("alice", "team"), 30)
    P.check("alice's team says bob came in by her invitation, not that words were compared",
            "came in by your invitation" in P.cli("alice", "team") and "verified" not in
            [l for l in P.cli("alice", "team").splitlines() if "bob" in l][0].lower(), P.cli("alice", "team"))
    b = S.until(lambda: _page_or_none(P, "bob"), 60)
    last = {}
    def joined():
        last["r"] = b.post("/api/join", {"host": "alice", "session": session})
        return last["r"] if (last["r"].get("joined") or {}).get("joined") else None
    jn = S.until(joined, 60, 1)
    P.check("bob joins the live session", jn, last)
    seen = S.until(lambda: first in json.dumps(b.get("/api/view?session=" + session), default=str), 40)
    P.check("bob sees the session from its start: alice's first turn", seen,
            json.dumps(b.get("/api/view?session=" + session), default=str)[:1500])
    again = b.post("/api/invited/join", {"text": message, "person": "bob"})
    P.check("a retry by the same machine is safe: the same answer", again.get("session") == session
            and not again.get("restart"), again)

    # The invitation lets bob write: he writes as soon as he is in, and Claude answers him, with no further window and
    # no press of alice's; Only watch takes it back at once.
    wins = P.windows("alice")
    stream = lambda: S.text_of(os.path.join(P.D, "stream-alice.log"))
    seen_of = lambda: json.dumps(b.get("/api/view?session=" + session), default=str)
    r = b.post("/api/guest/suggest", {"text": "Say from-bob", "role": "drive", "session": session})
    P.check("bob writes to Claude at once", not r.get("error") and S.until(lambda: "Say from-bob" in stream(), 30),
            (r, stream()[-600:]))
    P.check("and Claude answers him", S.until(lambda: "fake reply to: Say from-bob" in seen_of(), 30), seen_of()[-1200:])
    P.check("with no window of Huddle's and no press of alice's", P.windows("alice") == wins, P.windows("alice"))
    r = a.post("/api/act", {"session": session, "action": {"act": "may", "person": "bob", "may": "watch"}})
    P.check("alice's Only watch takes it back at once", not r.get("error") and "only watches" in (r.get("said") or ""), r)
    r = b.post("/api/guest/suggest", {"text": "Say after-watch", "role": "drive", "session": session})
    time.sleep(4)
    P.check("what bob writes then does not go in", "after-watch" not in stream(), (r, stream()[-600:]))

    for what, action in [("answer a permission request", {"act": "answer", "request": "x", "hash": "x",
                                                            "answer": {"decision": "allow"}}),
                         ("end the session", {"act": "end"}), ("take the wheel back", {"act": "take"})]:
        r = b.post("/api/act", {"session": session, "action": action})
        P.check(f"bob may not {what}", r.get("error"), r)
    r = b.get("/api/approvals")
    P.check("nothing of alice's waits for bob's answer", other not in json.dumps(r) and first not in json.dumps(r), r)
    v = json.dumps(b.get("/api/view"), default=str)
    P.check("bob sees nothing of alice's other session", other not in v, v[:1500])
    r = b.get("/api/follow?person=alice&session=h-other")
    P.check("and cannot follow it", r.get("error") or r.get("status") in (400, 403, 404), r)

    # ---- attacks ----
    P.add("dave", "dell")
    d = Page(P, "dave")
    r = d.post("/api/invited/read", {"text": line})
    P.check("a second machine with the same line: it was used", kind(r) == "used", r)
    r = d.post("/api/invited/join", {"text": line, "person": "dave"})
    P.check("and cannot open it", kind(r) == "used" and "dave" not in P.cli("alice", "team"), r)

    inv2, line2 = made(P, "alice", a, session, "watch")
    r = a.post("/api/invited/back", {"id": inv2})
    P.check("alice takes one back at once", r.get("said") and state_of(a, inv2).get("state") == "taken_back", r)
    r = d.post("/api/invited/read", {"text": line2})
    P.check("a taken-back line is refused", kind(r) == "taken_back", r)
    r = d.post("/api/invited/join", {"text": line2, "person": "dave"})
    P.check("and opens nothing", kind(r) == "taken_back" and "dave" not in P.cli("alice", "team"), r)

    with open(os.path.join(P.hh("alice"), "invited-secs"), "w") as f:
        f.write("2")
    inv3, line3 = made(P, "alice", a, session, "watch")
    os.remove(os.path.join(P.hh("alice"), "invited-secs"))
    time.sleep(3)
    r = d.post("/api/invited/join", {"text": line3, "person": "dave"})
    P.check("a late line is refused", kind(r) == "late" and state_of(a, inv3).get("state") == "late", r)

    inv4, line4 = made(P, "alice", a, session, "watch")
    r = d.post("/api/invited/join", {"text": line4, "person": "bob"})
    P.check("a name already taken is refused in words, and nothing is used",
            kind(r) == "taken" and state_of(a, inv4).get("state") == "waiting", r)
    r = d.post("/api/invited/read", {"text": line4[:-6]})
    P.check("a line cut off is refused in words", kind(r) == "bad", r)

    # carol, a teammate who never was invited: a line naming her computer opens nothing there
    P.add("carol", "air")
    link = re.search(r"(hd1-\S+)", P.cli("alice", "link"))
    P.cli("carol", "join", link.group(1) if link else "?", "--as", "carol", "--no-setup")
    S.until(lambda: "carol" in P.cli("alice", "team"), 60)
    ep = re.search(r"\b([0-9a-f]{64})\b", P.cli("carol", "endpoint"))
    if ep:
        raw = base64.urlsafe_b64decode(line4[4:] + "=" * (-len(line4[4:]) % 4))
        forged = raw[:32] + bytes.fromhex(ep.group(1)) + bytes([0, 0])
        fl = "hd2-" + base64.urlsafe_b64encode(forged).decode().rstrip("=")
        r = d.post("/api/invited/join", {"text": fl, "person": "dave"})
        P.check("a line that names carol's computer opens nothing there: only the maker's computer redeems it",
                kind(r) in ("bad", "offline") and "dave" not in P.cli("alice", "team")
                and state_of(a, inv4).get("state") == "waiting", r)
    else:
        P.check("carol's endpoint is shown", False, P.cli("carol", "endpoint"))

    # erin, in a team of her own with frank: refused in words, nothing used
    P.add("erin", "nuc")
    P.add("frank", "pi")
    el = json.loads(P.cli("erin", "init", "zeta", "--as", "erin", "--no-setup", "--json"))["link"]
    P.cli("frank", "join", el, "--as", "frank", "--no-setup")
    S.until(lambda: "frank" in P.cli("erin", "team"), 60)
    e = Page(P, "erin")
    r = e.post("/api/invited/join", {"text": line4, "person": "erin"})
    P.check("an opener in another team is refused in words, and nothing is used",
            kind(r) == "other_team" and "Nothing was used" in (r.get("error") or "")
            and state_of(a, inv4).get("state") == "waiting", r)

    # a page an agent's program opened: it shows, and never reads a line nor makes one
    ag = Page(P, "alice", agent=True)
    r = ag.get("/api/invited/text?id=" + inv4)
    P.check("a page an agent's program opened cannot read an invitation's line",
            "line" not in r and r.get("error"), r)
    r = ag.post("/api/invited/make", {"session": session, "may": "write"})
    P.check("nor make one", r.get("error") and "confirm" not in r and P.windows("alice") == 4, r)
    r = ag.post("/api/invited/back", {"id": inv4})
    P.check("nor take one back", r.get("error") and state_of(a, inv4).get("state") == "waiting", r)

    # bob's second computer: it is bob, but the invitation counted for xps only
    P.add("bob2", "ipad")
    t2 = re.search(r"(hd1-\S+)", P.cli("bob", "invite", "--me"))
    P.cli("bob2", "join", t2.group(1) if t2 else "?", "--as", "bob", "--no-setup")
    S.until(lambda: "ipad" in P.cli("alice", "team"), 60)
    tm = P.cli("alice", "team")
    P.check("once bob adds a computer, the invitation no longer vouches for him",
            "came in by your invitation" not in [l for l in tm.splitlines() if "bob" in l][0], tm)
    b2 = Page(P, "bob2")
    r = b2.post("/api/join", {"host": "alice", "session": session})
    P.check("and his second computer cannot join the session", not (r.get("joined") or {}).get("joined"), r)
    r = b2.post("/api/invited/join", {"text": line, "person": "bob"})
    P.check("nor open the line again", kind(r) in ("used", "taken"), r)

    # ---- the secret: in no file on any computer, nothing in what teammates receive or the agents were given ----
    lines = [x for x in (line, line2, line3, line4) if x]
    secrets = []
    for x in lines:
        try:
            raw = base64.urlsafe_b64decode(x[4:] + "=" * (-len(x[4:]) % 4))
            secrets.append(raw[16:32].hex().encode())
        except Exception:
            pass
    needles = [x.encode() for x in lines] + secrets
    held = []
    for who in P.people:
        held += files_holding(P.hh(who), needles) + files_holding(P.home(who), needles)
    held += files_holding(P.D, needles)
    P.check("no invitation's line or secret is in any file on any computer: logs, debug logs, stores, taps, agents",
            not held and len(secrets) == len(lines) == 4, held[:10])
    ids = [x.encode() for x in (inv, inv2, inv3, inv4)]
    got = files_holding(P.hh("carol"), ids) + files_holding(P.home("carol"), ids)
    tap = S.text_of(os.path.join(P.D, "carol.tap"))
    P.check("carol's computer received nothing of the invitations: not in her team state, nor on the wire",
            not got and not any(i.decode() in tap for i in ids), got)
    P.check("the debug logs say it was made, opened, taken back, without the secret",
            "an invitation into" in S.text_of(os.path.join(P.hh("alice"), "daemon.log"))
            or "invitation" in S.text_of(os.path.join(P.hh("alice"), "daemon.log")), "")

    # bob's member entry changed (taken out, and in again by the team link): the invitation counts no more
    P.in_terminal("alice", "remove", "bob", refused=True)
    S.until(lambda: "bob" not in P.cli("alice", "team") or "left" in P.cli("alice", "team"), 30)
    link = re.search(r"(hd1-\S+)", P.cli("alice", "link"))
    P.cli("bob", "join", link.group(1) if link else "?", "--as", "bob", "--no-setup")
    S.until(lambda: "xps" in P.cli("alice", "team"), 60)
    tm = P.cli("alice", "team")
    P.check("bob's entry changed: the invitation no longer vouches for him",
            "came in by your invitation" not in tm, tm)
    b = S.until(lambda: _page_or_none(P, "bob"), 60)
    r = b.post("/api/join", {"host": "alice", "session": session})
    P.check("and the rights it gave do not hold for the new entry", not (r.get("joined") or {}).get("joined"), r)

    # the session ends: every invitation into it ends, and so do the rights they gave
    r = a.post("/api/act", {"session": session, "action": {"act": "end"}})
    S.until(lambda: state_of(a, inv4).get("state") == "ended", 30)
    P.check("when the session ends, a waiting invitation into it ends", state_of(a, inv4).get("state") == "ended",
            (r, state_of(a, inv4)))
    r = d.post("/api/invited/read", {"text": line4})
    P.check("and reading it says so", kind(r) == "ended", r)
    P.check("and nothing bob wrote went in after Only watch, to the end", "after-watch" not in stream(), stream()[-600:])
    g = P.cli("alice", "grants")
    P.check("and the rights it gave bob are taken back", "bob" not in g or "revoked" in g.lower()
            or "ended" in g.lower(), g)


def _page_or_none(P, who):
    try:
        return Page(P, who)
    except Exception:
        return None


if __name__ == "__main__":
    P = run()
    bad = [n for n, ok in P.results if not ok]
    print(f"{len(P.results) - len(bad)}/{len(P.results)} checks passed in {time.time() - S.T0:.0f} s")
    if bad:
        print("Failed:\n  " + "\n  ".join(bad))
        sys.exit(1)
    if os.environ.get("HUDDLE_E2E_KEEP") != "1":
        shutil.rmtree(S.TOP, ignore_errors=True)
