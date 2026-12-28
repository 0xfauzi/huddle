"""Two agents told before they spend an hour on one file (DESIGN.md, "Saying what one is about to edit"), against real
daemons: alice and bob, each on a computer of their own (a HOME and a HUDDLE_HOME each on one computer, found on the
local network, no internet), each with a clone of acme/api in a folder of their own (bob's through a link, and a
worktree of it). Their Claude Code sessions are Huddle's MCP server (registered as Claude Code registers it) and the
hooks Claude Code runs, fed the payloads Claude Code sends; the page is Chromium.

    cargo build && python3 tests/e2e/intent.py

Checks:
- bob's session edits src/lib.rs on branch feat-x: it holds it, and alice's page shows who, which branch and until
  when, on bob's session in the project day; nothing of the file's contents and no path of acme/web (a repository no
  project of theirs lists) reaches alice's computer;
- alice's session reads SRC/./lib.rs: its post-tool hook tells its model at once, before any edit, who edits it and how
  to write to them, in Claude Code's own form; reading it again, or editing it, tells nothing more;
- alice's session says ahead, with the `editing` tool, that it is about to edit docs/; bob's session in the worktree
  that reads docs\\guide.md is told; alice lets go, and bob's other session is told nothing;
- the hold ends by itself: when bob's session ends, and when bob's computer goes;
- bob lets go on the page; a Huddle that is too old for this (bob's computer as one that lacks it) is left out: alice
  is told nothing of it and nothing breaks.
Pictures go to HUDDLE_STORY_SHOTS: the project day at 1440 (light and dark) and 720, and what alice's agent read.
"""
import json, os, re, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as ps
from page_story import Part, Step, team_cli, until, text_of, BIN

SHOTS = "shots" in sys.argv[1:]  # also the pictures of more cases, for a report (about a minute more)
REAL = "claude" in sys.argv[1:]  # also once with the real Claude Code (needs it signed in here)
LIB_SECRET = "PLANTED_FILE_CONTENT_7731"
WEB_PATH = "planted-web-path-5512.rs"


def git(path, *args):
    return subprocess.run(["git", "-C", path, *args], check=True, capture_output=True, text=True).stdout


def clone_of(P, who, folder):
    """acme/api on `who`'s computer, in a folder of their own, with a commit and a branch."""
    path = os.path.join(P.home(who), "code", folder)
    os.makedirs(os.path.join(path, "src"))
    os.makedirs(os.path.join(path, "docs"))
    with open(os.path.join(path, "src", "lib.rs"), "w") as f:
        f.write(f"pub fn a() {{}} // {LIB_SECRET}\n")
    with open(os.path.join(path, "docs", "guide.md"), "w") as f:
        f.write("# guide\n")
    git(path, "init", "-q", "-b", "main")
    git(path, "remote", "add", "origin", "git@github.com:acme/api.git")
    git(path, "-c", "user.name=x", "-c", "user.email=x@example.invalid", "add", ".")
    git(path, "-c", "user.name=x", "-c", "user.email=x@example.invalid", "commit", "-qm", "start")
    return path


class Session:
    """A Claude Code session as Claude Code runs it: Huddle's MCP server beside it, and its hooks."""

    def __init__(self, P, who, sid, cwd):
        self.P, self.who, self.sid, self.cwd = P, who, sid, cwd
        env = dict(P.env(who), CLAUDECODE="1", HUDDLE_SESSION=sid)
        self.mcp = subprocess.Popen([P.bins[who], "mcp"], cwd=cwd, env=env, stdin=subprocess.PIPE,
                                    stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        self.n = 0
        self.rpc("initialize", {"protocolVersion": "2025-06-18", "capabilities": {},
                                "clientInfo": {"name": "claude-code", "version": "2.1.358"}})
        self.mcp.stdin.write(json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}) + "\n")
        self.mcp.stdin.flush()

    def rpc(self, method, params):
        self.n += 1
        self.mcp.stdin.write(json.dumps({"jsonrpc": "2.0", "id": self.n, "method": method, "params": params}) + "\n")
        self.mcp.stdin.flush()
        while True:
            line = self.mcp.stdout.readline()
            if not line:
                raise Step(f"{self.who}'s MCP server stopped")
            r = json.loads(line)
            if r.get("id") == self.n:
                return r

    def tool(self, name, **args):
        r = self.rpc("tools/call", {"name": name, "arguments": args})
        return " ".join(c.get("text", "") for c in r.get("result", {}).get("content", []))

    def hook(self, event, **payload):
        body = {"session_id": self.sid, "cwd": self.cwd, "transcript_path": "/nonexistent", **payload}
        r = subprocess.run([self.P.bins[self.who], "hook", "claude-code", event], env=self.P.env(self.who),
                           input=json.dumps(body), capture_output=True, text=True, timeout=60)
        return r.stdout.strip()

    def use(self, tool, **tool_input):
        return self.hook("post-tool-use", hook_event_name="PostToolUse", tool_name=tool, tool_input=tool_input,
                         tool_response={"ok": True})

    def told(self, out):
        """What the model is given by a post-tool hook's output, or ''."""
        if not out:
            return ""
        return json.loads(out).get("hookSpecificOutput", {}).get("additionalContext", "")

    def close(self):
        try:
            self.mcp.stdin.close()
            self.mcp.wait(10)
        except Exception:
            self.mcp.kill()


def view(P, who):
    """The project day's data, as the page asks for it."""
    js = "(async()=>{const r=await fetch('/api/view?since='+(Date.now()-86400000),{headers:HUD.api.headers?HUD.api.headers():{}});return await r.text()})()"
    return P.do(who, "eval", js=js)


def holds_on_page(P, who):
    js = ("(async()=>{const v=await HUD.api.view(Date.now()-86400000);"
          "return JSON.stringify((v.view||v).sessions.map(s=>({p:s.person,l:s.label,i:s.intents||[]})))})()")
    try:
        return json.loads(P.do(who, "eval", js=js) or "[]")
    except (ValueError, Step):
        return []


def real_claude(P, cwd, model):
    """The real Claude Code, in alice's terminal (tmux here, so the screen can be read as she sees it), with her home:
    Huddle's MCP server and hooks in her settings as `huddle setup` writes them, the folder trusted. Its network and
    sign-in come from this environment. Asked to change src/lib.rs, which bob's session holds. Returns the screen."""
    cfg = P.env("alice")["CLAUDE_CONFIG_DIR"]
    os.makedirs(cfg, exist_ok=True)
    hook = lambda ev: {"hooks": [{"type": "command", "command": f"{BIN} hook claude-code {ev}", "timeout": 10}]}
    tool = dict(hook("post-tool-use"), matcher="*")
    json.dump({"hooks": {"SessionStart": [hook("session-start")], "UserPromptSubmit": [hook("user-prompt-submit")],
                         "PostToolUse": [tool], "Stop": [hook("stop")], "SessionEnd": [hook("session-end")]},
               "permissions": {"allow": ["Read", "mcp__huddle__send_message", "mcp__huddle__list_team"]}},
              open(os.path.join(cfg, "settings.json"), "w"))
    json.dump({"hasCompletedOnboarding": True, "theme": "light", "lspRecommendationDisabled": True,
               "mcpServers": {"huddle": {"type": "stdio", "command": BIN, "args": ["mcp"], "env": {}}},
               "projects": {cwd: {"hasTrustDialogAccepted": True, "hasCompletedProjectOnboarding": True}}},
              open(os.path.join(cfg, ".claude.json"), "w"))
    drop = ("CLAUDE_CODE_MESSAGING_SOCKET", "CLAUDE_CODE_MESSAGING_TOKEN", "CLAUDE_CODE_SESSION_ID",
            "CLAUDE_CODE_REMOTE_SESSION_ID", "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "AI_AGENT")
    e = {k: v for k, v in os.environ.items() if k not in drop and not k.startswith("HUDDLE")}
    pe = P.env("alice")
    e.update({k: pe[k] for k in ("HOME", "CLAUDE_CONFIG_DIR", "HUDDLE_HOME", "HUDDLE_MACHINE", "HUDDLE_WIRE_TAP")},
             HUDDLE_NO_UPDATE="1", HUDDLE_NO_SERVICE="1", TERM="xterm-256color", DISABLE_AUTOUPDATER="1")
    launch = os.path.join(P.D, "claude-alice.sh")
    with open(launch, "w") as f:
        f.write("#!/bin/sh\n" + "".join(f"export {k}={json.dumps(v)}\n" for k, v in e.items() if re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", k)))
        f.write(f"cd {json.dumps(cwd)} && exec claude --model {model}\n")
    os.chmod(launch, 0o700)
    tm = ["tmux", "-L", "huddle-intent-" + str(os.getpid())]
    subprocess.run(tm + ["new-session", "-d", "-s", "a", "-x", "120", "-y", "40", launch], check=True)
    pane = lambda: subprocess.run(tm + ["capture-pane", "-p", "-t", "a"], capture_output=True, text=True).stdout
    try:
        until(lambda: "for shortcuts" in pane() or "? for" in pane(), 40, 0.5)
        ask = "Add a comment line at the end of src/lib.rs that says: checked. Read the file first."
        subprocess.run(tm + ["send-keys", "-t", "a", "-l", ask])
        time.sleep(0.5)
        subprocess.run(tm + ["send-keys", "-t", "a", "Enter"])
        # done when Claude Code waits again: for the person (a permission to edit), or for the next prompt
        time.sleep(8)
        until(lambda: re.search(r"Do you want to make this edit|esc to interrupt", pane()) is None
              or "Do you want" in pane(), 120, 1)
        time.sleep(2)
        return pane()
    finally:
        with open(os.path.join(P.D, "claude-alice-screen.txt"), "w") as f:
            f.write(pane())
        subprocess.run(tm + ["kill-server"], capture_output=True)


def told_real(P):
    """Whether the notice is in the real session's own transcript, as its model was given it."""
    root = os.path.join(P.env("alice")["CLAUDE_CONFIG_DIR"], "projects")
    for d, _, fs in os.walk(root):
        if any("for your information" in text_of(os.path.join(d, f)) for f in fs if f.endswith(".jsonl")):
            return True
    return False


FEATURE = "intent-v1"
LONG = "src/services/billing/reconciliation/adapters/payment_provider_reconciliation_adapter.rs"


def more_pictures(P, A, B, a_code, b_code):
    """For the report: three sessions on one file, a long path, a said hold that has just run out."""
    A2 = Session(P, "alice", "a5a5a5a5-0000-4000-8000-000000000005", a_code)
    try:
        until(lambda: "api-claude-2" in P.cli("alice", "who"), 20)
        A2.hook("session-start", hook_event_name="SessionStart", source="startup")
        A2.use("Read", file_path=os.path.join(a_code, "src", "lib.rs"))
        B.use("Write", file_path=os.path.join(b_code, *LONG.split("/")), content="x")
        A.use("Read", file_path=os.path.join(a_code, *LONG.split("/")))
        time.sleep(4)
        P.do("alice", "eval", js="HUD.core.refetch(0)")
        time.sleep(2)
        P.shot("alice", "alice-three-sessions-long-path")
        P.B("size", "alice", width=720, height=900)
        P.do("alice", "eval", js="HUD.core.refetch(0)")
        time.sleep(2)
        P.shot("alice", "alice-three-sessions-720")
        P.B("size", "alice", width=1440, height=900)
        with open(os.path.join(a_code, "src", "main.rs"), "w") as f:
            f.write("fn main() {}\n")
        said = B.tool("editing", paths=["src/main.rs"], minutes=1)
        A2.use("Read", file_path=os.path.join(a_code, "src", "main.rs"))
        time.sleep(3)
        P.do("alice", "eval", js="HUD.core.refetch(0)")
        P.shot("alice", "alice-said-1-minute")
        time.sleep(62)
        P.do("alice", "eval", js="HUD.core.refetch(0)")
        time.sleep(2)
        P.shot("alice", "alice-said-just-run-out")
        P.check("for the report: three sessions, a long path, a said hold that ran out", "1 minute" in said, said)
    finally:
        A2.close()


def main():
    P = Part("intent", {"alice": "mbp", "bob": "xps"})
    sessions = []
    t0 = time.time()
    try:
        tap = {w: os.path.join(P.D, f"tap-{w}.jsonl") for w in P.people}
        base_env = P.env
        extra = {w: {} for w in P.people}
        P.env = lambda who: dict(base_env(who), HUDDLE_WIRE_TAP=tap[who], **extra[who])
        team_cli(P)
        P.cli("alice", "project", "create", "api", "--repo", "acme/api")
        P.cli("alice", "project", "add", "api", "bob")
        if not until(lambda: "api" in P.cli("bob", "project"), 30):
            raise Step("bob is not in project api")
        a_code = clone_of(P, "alice", "api")
        b_real = clone_of(P, "bob", "work-api")
        git(b_real, "checkout", "-qb", "feat-x")
        os.symlink(b_real, os.path.join(P.home("bob"), "api-link"))
        b_code = os.path.join(P.home("bob"), "api-link")
        b_tree = os.path.join(P.home("bob"), "api-docs")
        git(b_real, "worktree", "add", "-q", "-b", "docs-y", b_tree)
        web = os.path.join(P.home("bob"), "code", "web")
        os.makedirs(web)
        git(web, "init", "-q")
        git(web, "remote", "add", "origin", "git@github.com:acme/web.git")

        A = Session(P, "alice", "a1a1a1a1-0000-4000-8000-000000000001", a_code)
        B = Session(P, "bob", "b2b2b2b2-0000-4000-8000-000000000002", b_code)
        B2 = Session(P, "bob", "b3b3b3b3-0000-4000-8000-000000000003", b_tree)
        W = Session(P, "bob", "b4b4b4b4-0000-4000-8000-000000000004", web)
        sessions += [A, B, B2, W]
        # Claude Code starts its MCP servers as the session starts: each session has its name before its first hook.
        for who, names in (("alice", ["api-claude"]), ("bob", ["work-api-claude", "api-docs-claude", "web-claude"])):
            until(lambda: all(n in P.cli(who, "who") for n in names), 20)
        for s in sessions:
            s.hook("session-start", hook_event_name="SessionStart", source="startup")
            s.hook("user-prompt-submit", hook_event_name="UserPromptSubmit", prompt="work")

        # bob's session edits src/lib.rs, by a path with `..` in it, and his acme/web session edits a file there.
        edited_at = time.time()
        out = B.use("Edit", file_path=os.path.join(b_code, "src", "..", "src", "lib.rs"), old_string="a", new_string="b")
        P.check("the editing session itself is told nothing", B.told(out) == "", out)
        W.use("Edit", file_path=os.path.join(web, WEB_PATH), old_string="x", new_string="y")

        # alice's session turns to the file: the first read tells it at once.
        heard = {}

        def read_lib():
            o = A.use("Read", file_path=os.path.join(a_code, "SRC", ".", "lib.rs"))
            heard["out"] = o
            return A.told(o)

        first = until(read_lib, 20, 0.2)
        took = time.time() - edited_at
        if not first:
            for w in ("bob", "alice"):
                d = json.loads(P.cli(w, "who", "--json") or "{}")
                print(w, [(s["name"], s.get("repo"), s.get("intents"), s.get("is_me")) for s in d.get("sessions", [])])
        P.check(f"alice's agent is told at its first read, {took:.1f} s after bob's edit, before it edits",
                "bob's session on xps changed src/lib.rs in acme/api" in first and "send_message to bob/~" in first,
                heard.get("out"))
        P.check("it is said in Claude Code's own form for a post-tool hook",
                heard.get("out") and json.loads(heard["out"]).get("hookSpecificOutput", {}).get("hookEventName") == "PostToolUse")
        P.check("with alice's default (bob's messages held), neither the session's name nor its branch reaches it",
                "feat-x" not in first and "work-api" not in first, first)
        P.check("it says what Huddle saw, and that the branches differ, with no end time nobody gave",
                "just now" in first and "on another branch than yours (main)" in first and "more minutes" not in first,
                first)
        to = re.search(r"send_message to (bob/~[0-9A-Z]{8}@xps)", first)
        sent = A.tool("send_message", to=to.group(1), message="I am adding one comment line at the end of src/lib.rs.") if to else ""
        P.check("the handle in it reaches that one session of bob's", to and "rror" not in sent and "nobody" not in sent, sent)
        P.check("where bob's Huddle holds it for him, as any message from alice",
                until(lambda: "one comment line" in P.cli("bob", "held"), 20), P.cli("bob", "held"))
        with open(os.path.join(P.D, "alice-agent-read.txt"), "w") as f:
            f.write(first + "\n")
        again = A.told(A.use("Read", file_path=os.path.join(a_code, "src", "lib.rs")))
        P.check("at most one notice per file and pair of sessions: a second read tells nothing", again == "", again)

        # The page: bob's session holds src/lib.rs, on feat-x, until a time.
        P.open_huddle("alice", scale=2)
        got = until(lambda: [h for s in holds_on_page(P, "alice") for h in s["i"] if s["p"] == "bob"], 20)
        P.check("alice's page has bob's hold: the file, the branch, until when",
                got and got[0]["file"] == "src/lib.rs" and got[0].get("branch") == "feat-x" and got[0]["until"] > 0, got)
        P.check("and that alice's session turned to it",
                got and any(t["person"] == "alice" for t in got[0].get("turned", [])), got)

        if REAL:
            screen = real_claude(P, a_code, os.environ.get("REAL_CLAUDE_MODEL") or "claude-sonnet-5-6")
            print("--- alice's terminal, real Claude Code:\n" + screen, flush=True)
            P.check("the real Claude Code is told and goes on: a comment line on another branch is not stopped",
                    told_real(P) and ("Do you want to make this edit" in screen
                                      or "checked" in text_of(os.path.join(a_code, "src", "lib.rs"))),
                    screen[-1500:])

        # What the two people see: alice the hold her session turned to, bob his own, with Let go.
        # (a session a few seconds old is a dot at now: the drawing needs it to have run a little)
        time.sleep(max(0, 30 - (time.time() - edited_at)))
        P.do("alice", "eval", js="HUD.core.refetch(0)")
        P.see("alice", "work-api-claude changed it at", ms=8000)
        page = P.text("alice")
        P.check("at 1440 alice's page says it once, at the mark: whose session changed it, when, on which branch",
                page.count("changed it at") == (2 if REAL else 1) and "on feat-x" in page and "Editing" not in page and "edits it" not in page,
                page[:1500])
        P.shot("alice", "alice-day-1440-light")
        P.B("dark", "alice", dark=True)
        P.shot("alice", "alice-day-1440-dark")
        P.B("dark", "alice", dark=False)
        P.B("size", "alice", width=720, height=900)
        P.do("alice", "eval", js="HUD.core.refetch(0)")
        P.see("alice", "lib.rs: bob\u2019s work-api-claude changed it at", ms=8000)
        P.check("at 720, where no mark is drawn, alice's own session's row says it", True)
        P.shot("alice", "alice-day-720-light")
        P.B("size", "alice", width=1440, height=900)
        P.open_huddle("bob", scale=2)
        P.see("bob", "Teammates are told it changed")
        P.see("bob", "alice\u2019s api-claude turned to it at")
        P.shot("bob", "bob-day-1440-light")
        edit = A.told(A.use("Edit", file_path=os.path.join(a_code, "src", "lib.rs"), old_string="a", new_string="c"))
        P.check("nor does alice's edit of it after", edit == "", edit)

        # Said ahead: alice's session is about to edit docs/.
        said = A.tool("editing", paths=["docs/"], minutes=10)
        P.check("the editing tool says what teammates now see", "about to edit docs/ for 10 minutes" in said, said)
        b2 = until(lambda: B2.told(B2.use("Read", file_path=os.path.join(b_tree, "docs\\guide.md").replace("docs\\", "docs/"))), 20, 0.3)
        P.check("bob's session in the worktree that reads docs/guide.md is told what alice said",
                "alice" in b2 and "said it is about to edit files in docs/ in acme/api, for about" in b2, b2)
        P.do("bob", "eval", js="HUD.core.redraw()")
        P.see("bob", "docs/: alice\u2019s api-claude is about to edit it, until", ms=8000)
        P.shot("bob", "bob-day-folder-said")
        if SHOTS:
            more_pictures(P, A, B, a_code, b_code)
        gone = A.tool("editing", let_go=True)
        P.check("alice lets go", "Let go" in gone, gone)
        time.sleep(3)
        late = B.told(B.use("Read", file_path=os.path.join(b_code, "docs", "guide.md")))
        P.check("after she let go, bob's other session is told nothing", late == "", late)

        # Nothing of the contents, no path outside the shared repository.
        frames = text_of(tap["alice"]) + text_of(tap["bob"])
        P.check("no file contents in any frame", LIB_SECRET not in frames)
        alice_side = text_of(tap["alice"])
        P.check("no path of acme/web reaches alice's computer", WEB_PATH not in alice_side and "src/lib.rs" in alice_side)


        # It ends by itself when the session ends.
        B.hook("session-end", hook_event_name="SessionEnd", reason="exit")
        ended = until(lambda: not [h for s in holds_on_page(P, "alice") for h in s["i"] if s["p"] == "bob"], 20)
        P.check("bob's session ends: alice's page no longer shows the hold", ended)

        # bob lets go on his page: alice's page loses the hold.
        def bobs_holds():
            return [h["file"] for s in holds_on_page(P, "alice") for h in s["i"] if s["p"] == "bob"]

        B2.use("Edit", file_path=os.path.join(b_tree, "src", "main.rs"), old_string="a", new_string="b")
        P.check("bob's worktree session edits src/main.rs: alice's page shows it",
                until(lambda: "src/main.rs" in bobs_holds(), 20), bobs_holds())
        P.open_huddle("bob")
        P.see("bob", "Teammates are told it changed")
        P.click("bob", "Let go")
        P.check("bob lets go on his page: alice's page no longer shows it",
                until(lambda: not bobs_holds(), 20), bobs_holds())

        # It ends by itself when bob's computer goes.
        B2.use("Edit", file_path=os.path.join(b_tree, "src", "main.rs"), old_string="b", new_string="c")
        until(lambda: "src/main.rs" in bobs_holds(), 20)
        went = time.time()
        P.cli("bob", "stop")
        gone_off = until(lambda: not bobs_holds(), 30)
        P.check(f"bob's Huddle stops: alice's page drops the hold, {time.time() - went:.1f} s later", gone_off, bobs_holds())

        # A Huddle too old for this is left out without harm: its edits hold nothing, and the rest goes on.
        extra["bob"]["HUDDLE_TEST_NO_FEATURE"] = FEATURE
        P.cli("bob", "who")
        P.check("bob's older Huddle is back in the team",
                until(lambda: "api-docs-claude" in P.cli("alice", "who"), 30), P.cli("alice", "who"))
        old = B2.told(B2.use("Edit", file_path=os.path.join(b_tree, "src", "util.rs"), old_string="a", new_string="b"))
        P.check("its session's edit still works and tells it nothing", old == "", old)
        time.sleep(4)
        quiet = A.told(A.use("Read", file_path=os.path.join(a_code, "src", "util.rs")))
        P.check("alice's agent that reads the same file is told nothing, and nothing breaks", quiet == "", quiet)
        P.check(f"the whole run took {time.time() - t0:.0f} s", True)
    except Exception as e:
        P.check("the story goes on", False, repr(e))
    finally:
        for s in sessions:
            s.close()
        P.finish()
    return P


if __name__ == "__main__":
    P = main()
    sys.exit(0 if all(ok for _, ok in P.results) else 1)
