"""The page's actions (phase 9, part 2): the routes under the screens for the team, projects, rights, the gate, the
approval record, agents, settings, folders, history, health and a new live session. Two machines on one computer,
found on the local network (no internet needed), each in a home of its own; the page is driven by raw HTTP, as
page.js drives it, and Huddle's window is the debug build's stand-in (`HUDDLE_CONFIRM_BIN`).

    cargo build && python3 tests/e2e/actions.py

alice (mbp) starts acme and bob (xps) joins it from a terminal. alice's Claude Code is a stand-in on her PATH: it
answers `claude mcp ...` as setup asks it, and runs `huddle fake-claude-stream` for a live session. Checks:
- people: who let whom in, computers, online, words compared or not; comparing (through the window) and forgetting;
- a project made at once, with bob added through one window that names his computer; a grant given through the
  window and taken back at once;
- the gate: rules set at once (Claude Code's settings get the gate's entry), looser rules only through the window
  (cancelled: nothing changes), off through the window (the entry goes), on at once (it is back);
- the record: read, a copy checked, a changed copy failing, a refusal of a request that is not there said plainly;
- agents: Claude Code found and not connected; connecting through a window that lists the files it changes; then
  connected; disconnecting at once; a window confirmed after a terminal connected it in the meantime does nothing;
- settings: written at once when they show teammates less, keeping the file's comments and a key this version does
  not know; one window for two that show more; a setting read only at start restarts Huddle, and the page comes back;
- a folder kept off at once (restart), and back on through the window (restart);
- history size and delete; health with its sections, a broken gate entry offered as a repair and repaired;
- a new live Claude Code session in a chosen folder, through the window;
- bob taken out at once, and listed as removed.
"""
import http.client, json, os, re, shutil, subprocess, sys, tempfile, threading, time, traceback

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
D = tempfile.mkdtemp(prefix="huddle-actions-")
PEOPLE = {"alice": "mbp", "bob": "xps"}
H = {who: os.path.join(D, who) for who in PEOPLE}
FAKE_BIN = os.path.join(D, "bin")
results = []
T0 = time.time()
print(f"Working folder (kept if a check fails): {D}", flush=True)


def check(name, ok, detail=""):
    ok = bool(ok)
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}: [{time.time() - T0:5.1f}s] {name}" + ("" if ok else f"\n      {detail}"),
          flush=True)
    return ok


def home(who):
    return os.path.join(D, "home-" + who)


def env(who):
    # Nothing of an agent's session this may run in reaches the programs it starts.
    agentish = ("CLAUDE", "CODEX", "AI_AGENT", "HUDDLE", "TINCAN", "CURSOR", "GEMINI", "COPILOT")
    e = {k: v for k, v in os.environ.items() if not k.startswith(agentish)}
    for k in ("HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY", "https_proxy", "http_proxy", "all_proxy"):
        e.pop(k, None)
    e.update(HUDDLE_HOME=H[who], HUDDLE_MACHINE=PEOPLE[who], HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
             HUDDLE_NO_TRAY="1", HOME=home(who), PATH=FAKE_BIN + os.pathsep + os.environ["PATH"],
             CLAUDE_CONFIG_DIR=os.path.join(home(who), ".claude"), CODEX_HOME=os.path.join(home(who), ".codex"),
             DO_NOT_TRACK="1", TERM="xterm", HUDDLE_CONFIRM_BIN=os.path.join(FAKE_BIN, "fake-confirm"),
             HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json", HUDDLE_NO_BROWSER="1", USER=who,
             HUDDLE_FAKE_STREAM_STEP_MS="50")
    return e


def cli(who, *args):
    r = subprocess.run([BIN, *args], env=env(who), capture_output=True, text=True, timeout=180,
                       stdin=subprocess.DEVNULL)
    return (r.stdout + r.stderr).strip()


def text_of(path):
    return open(path, errors="replace").read() if os.path.exists(path) else ""


def until(what, limit=45, step=0.3):
    end = time.time() + limit
    while time.time() < end:
        v = what()
        if v:
            return v
        time.sleep(step)
    return what()


def pid(who):
    try:
        return int(text_of(os.path.join(H[who], "daemon.lock")).strip() or 0)
    except ValueError:
        return 0


def request(port, method, path, headers=None, body=b"", timeout=60):
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=timeout)
    try:
        c.request(method, path, body=body, headers={"Host": f"127.0.0.1:{port}", **(headers or {})})
        r = c.getresponse()
        return r.status, r.read()
    except OSError:
        return 0, b""
    finally:
        c.close()


class Page:
    """A page driven by raw HTTP, as page.js drives it: its token, and a thread reading its event stream."""

    def __init__(self, who):
        self.who = who
        f = cli(who, "page", "--print").splitlines()[-1].strip()
        t = text_of(f)
        self.port = int(re.search(r"http://127\.0\.0\.1:(\d+)/claim", t).group(1))
        code = re.search(r'name="code" value="([0-9a-f]+)"', t).group(1)
        s, b = request(self.port, "POST", "/claim", {"Origin": "null",
                                                     "Content-Type": "application/x-www-form-urlencoded"},
                       f"code={code}".encode())
        m = re.search(rb'"token":"([0-9a-f]{32})"', b)
        self.token = m.group(1).decode() if m else None
        self.lines = []
        self.stream()

    def stream(self):
        def read():
            c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=300)
            try:
                c.request("GET", "/events", headers={"Host": f"127.0.0.1:{self.port}", "X-Huddle-Token": self.token,
                                                     "Sec-Fetch-Site": "same-origin"})
                r = c.getresponse()
                while True:
                    line = r.readline()
                    if not line:
                        break
                    if line.strip():
                        self.lines.append(json.loads(line))
            except (OSError, ValueError, http.client.HTTPException):
                pass
            finally:
                c.close()
        threading.Thread(target=read, daemon=True).start()

    def get(self, path):
        s, b = request(self.port, "GET", path, {"X-Huddle-Token": self.token, "Sec-Fetch-Site": "same-origin"},
                       timeout=120)
        try:
            return s, json.loads(b or b"null")
        except ValueError:
            return s, b

    def post(self, path, obj, origin=None):
        s, b = request(self.port, "POST", path, {"X-Huddle-Token": self.token, "Sec-Fetch-Site": "same-origin",
                                                 "Origin": origin or f"http://127.0.0.1:{self.port}",
                                                 "Content-Type": "application/json"}, json.dumps(obj).encode(),
                       timeout=180)
        try:
            return s, json.loads(b or b"null")
        except ValueError:
            return s, b

    def bye(self):
        return next((m for m in self.lines if m.get("k") == "restart"), None)

    def comes_back(self, code=None, answer=None, limit=60):
        """After a restart: back on the next daemon with the code it was handed (from the reply, else its stream)."""
        if not code:
            b = until(self.bye, 15)
            if not b:
                return False
            code, answer = b["code"], b["answer"]
        t = time.time()
        while time.time() - t < limit:
            s, b = request(self.port, "POST", "/resume", {"Origin": f"http://127.0.0.1:{self.port}",
                                                          "Content-Type": "application/json",
                                                          "Sec-Fetch-Site": "same-origin"},
                           json.dumps({"code": code}).encode(), timeout=5)
            if s == 200:
                j = json.loads(b)
                if j.get("answer") != answer:
                    return False
                self.token, self.lines = j["token"], []
                self.stream()
                return True
            time.sleep(0.3)
        return False


def write_answer(who, text):
    part = os.path.join(H[who], "confirm-answer.part")
    with open(part, "w") as f:
        f.write(text)
    os.replace(part, os.path.join(H[who], "confirm-answer"))


def window(page, reply, answer="confirm", meanwhile=None):
    """The window the reply opened: its text, and once answered (`confirm` with the code, or `cancel`), the outcome.
    `meanwhile` runs while the window is up, before the answer."""
    c = (reply or {}).get("confirm") or {}
    if not c.get("ticket"):
        return f"no window: {reply}", {}
    text_file = os.path.join(H[page.who], "confirm-text")
    text = until(lambda: text_of(text_file), 15)
    if meanwhile:
        meanwhile()
    write_answer(page.who, "confirm\n" + c.get("code", "") if answer == "confirm" else "cancel\n")

    def done():
        s, st = page.get(f"/api/confirm?ticket={c.get('ticket', '')}")
        return st if isinstance(st, dict) and st.get("state") not in (None, "pending") else None
    out = until(done, 60)
    try:
        os.remove(text_file)
    except OSError:
        pass
    return text, out or {}


def claude_settings(who):
    try:
        return json.load(open(os.path.join(home(who), ".claude", "settings.json")))
    except (OSError, ValueError):
        return {}


def gate_entry(who):
    return "gate-hook" in json.dumps(claude_settings(who).get("hooks", {}))


os.makedirs(FAKE_BIN)
for who in PEOPLE:
    os.makedirs(os.path.join(home(who), ".claude"))
for name in ("open", "xdg-open", "osascript", "notify-send"):
    with open(os.path.join(FAKE_BIN, name), "w") as f:
        f.write("#!/bin/sh\n")
    os.chmod(os.path.join(FAKE_BIN, name), 0o755)
with open(os.path.join(FAKE_BIN, "fake-confirm"), "w") as f:
    f.write('#!/bin/sh\nprintf "%s" "$HUDDLE_CONFIRM_TEXT" > "$HUDDLE_HOME/confirm-text"\n'
            'f="$HUDDLE_HOME/confirm-answer"\ni=0\n'
            'while [ ! -f "$f" ] && [ "$i" -lt 600 ]; do sleep 0.1; i=$((i + 1)); done\n'
            '[ -f "$f" ] || exit 0\ncat "$f"\nrm -f "$f"\n')
os.chmod(os.path.join(FAKE_BIN, "fake-confirm"), 0o755)
# Claude Code's stand-in: `claude mcp get/add/remove` as setup asks them (the server kept in a file of its home), and
# `huddle fake-claude-stream` for everything else (a live session).
with open(os.path.join(FAKE_BIN, "claude"), "w") as f:
    f.write(f'''#!/bin/sh
m="$HOME/.claude/fake-mcp"
if [ "$1" = "--version" ]; then echo "2.1.200 (Claude Code)"; exit 0; fi
if [ "$1" = "mcp" ]; then
  case "$2" in
    get) [ "$3" = "huddle" ] && [ -f "$m" ] && cat "$m" && exit 0; exit 1;;
    add) shift 2; echo "huddle: $*" > "$m"; exit 0;;
    remove) rm -f "$m"; exit 0;;
  esac
  exit 1
fi
exec "{BIN}" fake-claude-stream "$@"
''')
os.chmod(os.path.join(FAKE_BIN, "claude"), 0o755)
CODE = os.path.join(home("alice"), "code", "api")
os.makedirs(CODE)

try:
    out = cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json")
    link = json.loads(out)["link"]
    out = cli("bob", "join", link, "--as", "bob", "--no-setup")
    check("bob joins acme from a terminal", "bob" in cli("bob", "team"), out)
    A = Page("alice")
    check("alice's page opens", A.token)

    # ---- people ----
    def bob_online():
        s, v = A.get("/api/people")
        b = next((p for p in v.get("people", []) if p["person"] == "bob"), None) if s == 200 else None
        return v if b and b.get("online") else None
    v = until(bob_online, 60)
    bob = next((p for p in (v or {}).get("people", []) if p["person"] == "bob"), {})
    check("people: bob, let in by alice, online, words not compared",
          bob.get("let_in_by") == "alice" and bob.get("online") and bob.get("keys") == "unverified"
          and bob["computers"][0]["machine"] == "xps" and bob["computers"][0]["let_in_by"]["machine"] == "mbp", v)
    s, words = A.get("/api/people/words?person=bob")
    check("the 12 words to compare with bob", s == 200 and len(words.get("words", [])) == 12, words)
    s, r = A.post("/api/people/compare", {"person": "bob", "digest": words.get("digest")})
    text, out = window(A, r)
    check("comparing goes through the window, which names bob's computer",
          "bob" in text and out.get("state") == "confirmed", f"{text}\n{out}")
    s, v = A.get("/api/people")
    check("... and then bob's words are compared",
          next(p for p in v["people"] if p["person"] == "bob").get("keys") == "verified", v)

    # ---- projects and rights ----
    s, r = A.post("/api/projects/create", {"name": "api", "repos": ["acme/api"], "people": ["bob"]})
    check("a project is made at once", "Created project api" in str(r.get("said")), r)
    text, out = window(A, r)
    check("adding bob goes through one window that names his computer and what he sees",
          "Add bob to project api" in text and "xps" in text and "acme/api" in text
          and out.get("state") == "confirmed", f"{text}\n{out}")
    s, v = A.get("/api/projects")
    api = next((p for p in v.get("projects", []) if p["name"] == "api"), {})
    check("... bob is in api", "bob" in api.get("people", {}), v)
    s, r = A.post("/api/rights/give", {"to": "bob", "right": "watch-full", "project": "api", "minutes": 30})
    text, out = window(A, r)
    check("a grant goes through the window, with its length", "Watch in full" in text and "30 minutes" in text
          and out.get("state") == "confirmed", f"{text}\n{out}")
    s, g = A.get("/api/rights")
    check("... and is listed", any(x["grantee"] == "bob" and x["right"] == "watch-full" for x in g), g)
    s, r = A.post("/api/rights/give", {"to": "bob", "right": "drive", "project": "api", "minutes": 60 * 24})
    check("a grant longer than grants.max_hours is refused before any window", "error" in r and "confirm" not in r, r)
    s, r = A.post("/api/rights/take", {"all": True})
    s, g = A.get("/api/rights")
    check("taking back is at once", ("Revoked" in str(r.get("said")) or "may no longer" in str(r.get("said"))) and not g,
          f"{r} {g}")
    s, r = A.post("/api/people/forget", {"person": "bob"})
    s, v = A.get("/api/people")
    check("forgetting the compared words is at once", next(p for p in v["people"] if p["person"] == "bob").get("keys") == "unverified",
          f"{r} {v}")

    # ---- the gate ----
    s, r = A.post("/api/gate/set", {"project": "api", "rules": ["class:shell"]})
    check("rules where there were none are set at once, and Claude Code's settings get the gate's entry",
          s == 200 and r.get("gate", {}).get("policies") and gate_entry("alice"), r)
    s, r = A.post("/api/gate/set", {"project": "api", "rules": ["class:edit"]})
    text, out = window(A, r, answer="cancel")
    s, g = A.get("/api/gate")
    check("looser rules only through the window, which says what runs unasked; cancelled, nothing changes",
          # the window says the rules in the page's words (b7c35f5): what waits now, and what no longer waits
          "changes to files in your sessions will wait" in text and "Commands will no longer require approval and will run immediately." in text
          and out.get("state") == "refused"
          and g["policies"][0]["rules"] == ["class:shell"], f"{text}\n{out}\n{g}")
    s, r = A.post("/api/gate/off", {})
    text, out = window(A, r)
    s, g = A.get("/api/gate")
    check("the gate off goes through the window, and its entry leaves Claude Code's settings",
          "run without teammate approval" in text and out.get("state") == "confirmed" and not g["on"]
          and not gate_entry("alice"), f"{text}\n{out}\n{g}")
    s, r = A.post("/api/gate/on", {})
    check("on again at once, and the entry is back", r.get("gate", {}).get("on") and gate_entry("alice"), r)

    # ---- approvals and the record ----
    s, r = A.post("/api/approvals/refuse", {"request": "01ARZ3NDEKTSV4RRFFQ69G5FAV", "note": "not now"})
    check("refusing a request that is not there says so", s == 200 and "error" in r, r)
    s, rec = A.get("/api/record")
    check("the record reads, with the gate's rows", s == 200 and len(rec.get("rows", [])) >= 3, str(rec)[:300])
    s, red = A.get("/api/record?redact=1")
    check("... and a copy without commands and paths", s == 200 and red.get("rows"), str(red)[:200])
    s, r = A.post("/api/record/check", {"copy": rec})
    check("a copy is checked: it holds", r.get("report", {}).get("ok") is True, str(r)[:400])
    bad = json.loads(json.dumps(rec))
    row = next((r for r in bad["rows"] if "class:shell" in r["body"]), bad["rows"][0])
    row["body"] = row["body"].replace("class:shell", "class:edit", 1)
    s, r = A.post("/api/record/check", {"copy": bad})
    check("... a changed copy fails", r.get("report", {}).get("ok") is False, str(r)[:400])

    # ---- agents ----
    s, ag = A.get("/api/agents")
    claude = next((a for a in ag.get("agents", []) if a["id"] == "claude"), {})
    check("agents: Claude Code found, not connected", s == 200 and claude and not claude.get("connected"), ag)
    s, r = A.post("/api/agents", {"connect": ["claude"]})
    text, out = window(A, r)
    check("connecting goes through a window that lists the files it changes",
          "Connect Claude Code to Huddle" in text and ".claude/settings.json changes" in text
          and "MCP server" in text and out.get("state") == "confirmed", f"{text}\n{out}")
    s, ag = A.get("/api/agents")
    claude = next((a for a in ag.get("agents", []) if a["id"] == "claude"), {})
    check("... then connected, its hooks in its settings", claude.get("connected")
          and " hook claude-code " in json.dumps(claude_settings("alice")), ag)
    s, r = A.post("/api/agents", {"connect": ["gemini"]})
    check("an agent not found here is refused", "error" in r, r)
    s, r = A.post("/api/agents", {"disconnect": ["claude"]})
    s, ag = A.get("/api/agents")
    claude = next((a for a in ag.get("agents", []) if a["id"] == "claude"), {})
    check("disconnecting is at once", "confirm" not in r and not claude.get("connected")
          and " hook claude-code " not in json.dumps(claude_settings("alice")), f"{r}\n{ag}")
    # The window lists the files a dry run would change. A terminal connects Claude Code while it is up: confirming
    # then does nothing, and says why.
    s, r = A.post("/api/agents", {"connect": ["claude"]})
    text, out = window(A, r, meanwhile=lambda: cli("alice", "setup", "--no-service"))
    check("files changed while the connect window was up: nothing is done unsaid",
          out.get("state") == "refused" and "changed while the confirmation dialog was open" in out.get("message", ""), f"{text}\n{out}")

    # ---- settings ----
    cfg = os.path.join(H["alice"], "config.toml")
    with open(cfg, "a") as f:
        f.write("\n# my own note\nfuture_key = 7\n")
    s, r = A.post("/api/settings", {"changes": {"activity.keep_days": 7, "inbound.default": "hold"}})
    t = text_of(cfg)
    check("settings that show teammates less are written at once, the file's comment and unknown key kept",
          "said" in r and "confirm" not in r and "keep_days = 7" in t and "# my own note" in t
          and "future_key = 7" in t, f"{r}\n{t}")
    s, r = A.post("/api/settings", {"changes": {"share_paths": True, "inbound.people.bob": "accept"}})
    text, out = window(A, r)
    t = text_of(cfg)
    check("two that show more share one window that names both",
          "full folder" in text and "bob's agents" in text and out.get("state") == "confirmed"
          and "share_paths = true" in t and "bob = \"accept\"" in t, f"{text}\n{out}\n{t}")
    s, r = A.post("/api/settings", {"changes": {"activity.keep_days": 90, "history.keep_days": 10}})
    at_once = text_of(cfg)
    text, out = window(A, r)
    check("keeping the activity log longer goes through the window, which says teammates can read further back",
          "90 days, not 7" in text and "teammates" in text and "keep_days = 90" not in at_once
          and "keep_days = 10" in at_once and out.get("state") == "confirmed" and "keep_days = 90" in text_of(cfg),
          f"{text}\n{out}\n{at_once}")
    s, r = A.post("/api/settings", {"changes": {"port": 70000}})
    check("a value out of range is refused", "error" in r, r)
    old = pid("alice")
    s, r = A.post("/api/settings", {"changes": {"debug_log": True}})
    back = A.comes_back((r.get("restart") or {}).get("code"), (r.get("restart") or {}).get("answer"))
    s, st = A.get("/api/settings")
    check("a setting read only at start restarts Huddle, and the page comes back with it in force",
          back and pid("alice") != old and st.get("values", {}).get("debug_log") is True
          and not st.get("pending_restart"), f"{r} {st}")

    # ---- folders ----
    os.makedirs(os.path.join(home("alice"), "personal"))
    old = pid("alice")
    s, r = A.post("/api/folders", {"folder": "~/personal", "off": True})
    back = A.comes_back((r.get("restart") or {}).get("code"), (r.get("restart") or {}).get("answer"))
    s, f = A.get("/api/folders")
    check("a folder off at once; Huddle restarts and the page comes back",
          back and pid("alice") != old and "~/personal" in f.get("off", []), f"{r} {f}")
    old = pid("alice")
    s, r = A.post("/api/folders", {"folder": "~/personal", "off": False})
    text, out = window(A, r)
    back = A.comes_back()
    s, f = A.get("/api/folders")
    check("on again only through the window, which says Huddle restarts; the page comes back",
          "Share sessions in" in text and "restart" in text and out.get("state") == "confirmed" and back
          and pid("alice") != old and not f.get("off"), f"{text}\n{out}\n{f}")

    # ---- history ----
    s, hst = A.get("/api/history")
    s, r = A.post("/api/history/clear", {})
    check("history: its size, and deleting it", s == 200 and "Cleared" in str(r.get("said")), f"{hst} {r}")

    # ---- health ----
    st = claude_settings("alice")
    for groups in st.get("hooks", {}).values():
        for g in groups:
            g["hooks"] = [h for h in g.get("hooks", []) if "gate-hook" not in h.get("command", "")]
    json.dump(st, open(os.path.join(home("alice"), ".claude", "settings.json"), "w"))
    s, h = A.get("/api/health")
    ids = [x["id"] for x in h.get("repairs", [])]
    check("health: the doctor's sections, and the broken gate entry offered as a repair",
          s == 200 and len(h.get("sections", [])) >= 4 and "Huddle diagnostics, " in h.get("report", "") and "gate" in ids,
          json.dumps({"status": s, "sections": len(h.get("sections", [])), "report": h.get("report", "")[:100],
                      "repairs": ids}))
    s, r = A.post("/api/health/repair", {"repairs": ["gate"]})
    check("... repaired at once: the entry is back", gate_entry("alice"), r)

    # ---- a new live session ----
    s, r = A.post("/api/sessions/new", {"folder": "~/code/api"})
    text, out = window(A, r)
    check("a new Claude Code session in a chosen folder, through the window",
          "new Claude Code session" in text and "code/api" in text and out.get("state") == "confirmed",
          f"{r}\n{text}\n{out}")

    def live():
        s, v = A.get("/api/view")
        return v if s == 200 and v.get("live") else None
    v = until(live, 30)
    check("... it runs live", v and v.get("live"), json.dumps(v)[:800] if v else cli("alice", "live", "status"))

    # ---- taking bob out ----
    s, r = A.post("/api/people/remove", {"who": "bob"})
    text, out = window(A, r, answer="cancel")
    s, v = A.get("/api/people")
    check("taking bob out asks in the window, and cancelled there leaves bob in",
          "bob leaves the team" in text and "xps" in text and out.get("state") == "refused"
          and not next((p for p in v.get("people", []) if p["person"] == "bob"), {}).get("removed"), f"{text}\n{out} {v}")
    s, r = A.post("/api/people/remove", {"who": "bob"})
    window(A, r)
    s, v = A.get("/api/people")
    check("confirmed there, bob is taken out at once, and listed as removed",
          next((p for p in v.get("people", []) if p["person"] == "bob"), {}).get("removed") is True, f"{r} {v}")
finally:
    for who in PEOPLE:
        cli(who, "stop")
    # A restart a window asked for can start a daemon after `huddle stop`: stop every process of this run's homes.
    time.sleep(1.5)
    for p in subprocess.run(["pgrep", "-f", BIN], capture_output=True, text=True).stdout.split():
        if f"HUDDLE_HOME={D}/" in text_of(f"/proc/{p}/environ").replace("\0", " "):
            subprocess.run(["kill", p], capture_output=True)
    cut = sys.exc_info()[1]  # (what ended the run before its last check: no run that stopped half way passed)
    if cut is not None:
        traceback.print_exc()
        print(f"FAIL: the run stopped before its end: {cut!r}")
    ok = all(results) and results and cut is None
    print(f"{sum(results)}/{len(results)} checks passed in {time.time() - T0:.0f} s")
    if ok and os.environ.get("HUDDLE_E2E_KEEP") != "1":
        shutil.rmtree(D, ignore_errors=True)
    sys.exit(0 if ok else 1)
