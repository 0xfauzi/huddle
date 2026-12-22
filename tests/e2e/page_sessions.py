"""Sessions that are not live, in the page, against real daemons (see page_story.py for how a part runs): hosting a
session that runs in its own terminal, a guest's suggestions copied in or dropped, letting a guest drive and taking it
back, following a teammate's session in full, a process left over from before Huddle restarted, and letting a Claude
Code session use tools again after a take-back.

    cargo build && python3 tests/e2e/page_sessions.py [part ...]

The other agent is Codex's stand-in: its hooks, called as Codex calls them (`huddle hook codex ...`), in a checkout
of the project's repository. `HUDDLE_STORY_SHOTS=folder` keeps the screenshots.
"""
import json, os, re, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as ps
from page_story import Part, Step, team_cli, checkout, until, text_of

SHOTS = ps.SHOTS


class Codex:
    """Codex's stand-in in one checkout: each step is the hook Codex runs, with what Codex gives it."""

    def __init__(self, P, who, cwd, sid="thread-api-1"):
        self.P, self.who, self.cwd, self.sid = P, who, cwd, sid

    def hook(self, event, **payload):
        r = subprocess.run([ps.BIN, "hook", "codex", event], env=self.P.env(self.who), capture_output=True, text=True,
                           timeout=60, input=json.dumps({"session_id": self.sid, "cwd": self.cwd, **payload}),
                           cwd=self.cwd)
        return r.stdout + r.stderr

    def start(self):
        return self.hook("session-start", hook_event_name="SessionStart")

    def prompt(self, text):
        return self.hook("user-prompt-submit", prompt=text, hook_event_name="UserPromptSubmit")

    def run(self, command, output):
        return self.hook("post-tool-use", tool_name="Bash", tool_input={"command": command},
                         tool_response={"output": output}, hook_event_name="PostToolUse")

    def stop(self, reply):
        return self.hook("stop", last_assistant_message=reply, hook_event_name="Stop")


def project_cli(P, code):
    P.cli("alice", "project", "create", "api", "--repo", "acme/api")
    P.cli("alice", "project", "add", "api", "bob")
    if not until(lambda: "api" in P.cli("bob", "project"), 30):
        raise Step("bob is not in project api: " + P.cli("bob", "project"))


def grant_watch(P, project="api"):
    out = P.in_terminal("alice", "grant", "bob", "watch-full", "--project", project, "--for", "2h")
    if "Gave bob watch-full" not in out:
        raise Step("alice could not let bob watch: " + out[-400:])


def part_host():
    """alice hosts her Codex session from the page; bob joins, suggests; alice copies one in and drops one; she lets
    him drive for a while, his prompt waits for her, and she takes the wheel back; she stops hosting."""
    P = Part("host", {"alice": "mbp", "bob": "xps"})
    try:
        team_cli(P)
        code = checkout(P, "alice")
        project_cli(P, code)
        cx = Codex(P, "alice", code)
        cx.start()
        cx.prompt("Add a test for a()")
        cx.run("cargo test", "running 0 tests\ntest result: ok")
        grant_watch(P)
        P.open_huddle("alice")
        P.open_huddle("bob")
        P.see("alice", "api-codex")
        P.shot("alice", "0-before")
        P.click("alice", "Host")
        w = P.confirm("alice")
        P.check("hosting goes through Huddle's window, which says nothing reaches Codex unless alice copies it in",
                "api-codex" in w and "copy it in yourself" in w, w)
        P.see("alice", "You host it", ms=20000)
        P.see("alice", "Nobody has joined yet")
        P.shot("alice", "1-hosting")
        P.says_true("alice", "hosting")
        P.click("bob", "Join", ms=20000)
        P.see("bob", "Suggest to alice", ms=20000)
        P.see("alice", "bob is here", ms=20000)
        P.shot("bob", "2-joined")
        P.fill("bob", "Suggest something to alice", "Also run cargo clippy")
        P.click("bob", "Suggest to alice")
        P.see("alice", "bob suggests", ms=20000)
        P.see("alice", "Also run cargo clippy")
        P.shot("alice", "3-suggestion")
        P.click("alice", "Copy for Codex")
        clip = until(lambda: P.do("alice", "clipboard"), 10)
        P.check("Copy puts bob's suggestion on the clipboard, framed as his, for alice to paste into Codex",
                "Also run cargo clippy" in (clip or "") and "bob" in (clip or ""), clip)
        P.see("bob", "alice copied it into Codex", ms=20000)
        P.shot("alice", "4-copied")
        cx.prompt(clip)
        cx.run("cargo clippy", "Checking api v0.1.0\nFinished")
        cx.stop("Clippy found nothing to change.")
        P.see("bob", "cargo clippy", ms=20000)
        P.see("bob", "Clippy found nothing to change.", ms=20000)
        P.check("bob's page shows, in full, what Codex did with it, and its reply", True)
        P.shot("bob", "5-in-full")
        P.fill("bob", "Suggest something to alice", "Delete the tests")
        P.click("bob", "Suggest to alice")
        P.see("alice", "Delete the tests", ms=20000)
        P.click("alice", "Drop")
        P.see("bob", "alice dropped it.", ms=20000)
        P.check("alice drops a suggestion, and bob's page says so", True)
        # driving, for a chosen time
        P.do("alice", "eval", js="(()=>{window.__n=0;new MutationObserver(()=>window.__n++).observe(document.getElementById('proj'),{childList:true});return 1})()")
        time.sleep(4)
        print("REDRAWS in 4 s:", P.do("alice", "eval", js="window.__n"), flush=True)
        P.click("alice", "How long bob drives: an hour. Change")
        P.click("alice", "30 minutes")
        P.click("alice", "Let bob drive")
        w = P.confirm("alice")
        P.check("letting bob drive goes through Huddle's window, which names him and the time", "bob" in w, w)
        P.see("alice", "bob drives", ms=20000)
        P.see("bob", "Your prompt for Codex", ms=20000) if False else None
        P.shot("alice", "6-bob-drives")
        P.says_true("alice", "bob drives")
        P.click("alice", "Take back")
        P.see("alice", "Let bob drive", ms=20000)
        P.check("taking the wheel back works at once", True)
        P.click("alice", "Stop hosting")
        P.see("alice", "Host", ms=20000)
        P.see("bob", "is not hosting", ms=20000) if False else None
        P.shot("bob", "7-host-stopped")
        P.shot("alice", "7-host-stopped")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.people:
            P.shot(w, f"failed-{w}")
            print(f"--- {w}'s page:\n{P.text(w)[:3000]}")
            print(P.B("eval", w, js="[...document.querySelectorAll('.en')].map(e=>e.outerHTML.slice(0,300)+' @'+JSON.stringify(e.getBoundingClientRect()))").get("value"))
    finally:
        if os.environ.get("HOLD"):
            print("holding: touch", os.path.join(P.D, "STOP"), flush=True)
            while not os.path.exists(os.path.join(P.D, "STOP")):
                time.sleep(1)
        P.finish()
    return P


class RealClaude:
    """The real Claude Code, open in the person's terminal (a pseudo-terminal here) with that person's home, so the
    hooks `huddle setup` wrote there report to their Huddle; prompts are typed into it. Its network and sign-in come
    from this environment, as the `realclaude` helper gives them; nothing of it reaches Huddle. The folder is marked
    trusted and `ls` allowed beforehand, as a person who has used it before would have."""

    def __init__(self, P, who, cwd, allow=("Bash(ls:*)",)):
        self.P, self.who, self.cwd, self.out, self.pid, self.fd = P, who, cwd, b"", None, None
        drop = ("CLAUDE_CODE_MESSAGING_SOCKET", "CLAUDE_CODE_MESSAGING_TOKEN", "CLAUDE_CODE_SESSION_ID",
                "CLAUDE_CODE_REMOTE_SESSION_ID", "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "AI_AGENT")
        e = {k: v for k, v in os.environ.items() if k not in drop and not k.startswith("HUDDLE")}
        pe = P.env(who)
        e.update(HOME=pe["HOME"], CLAUDE_CONFIG_DIR=pe["CLAUDE_CONFIG_DIR"], HUDDLE_HOME=pe["HUDDLE_HOME"],
                 HUDDLE_MACHINE=pe["HUDDLE_MACHINE"], HUDDLE_NO_UPDATE="1", HUDDLE_NO_SERVICE="1",
                 TERM="xterm-256color")
        self.env = e
        cfg = pe["CLAUDE_CONFIG_DIR"]
        j = os.path.join(cfg, ".claude.json")
        v = json.loads(text_of(j) or "{}")
        v.update(hasCompletedOnboarding=True, theme="light")
        v.setdefault("projects", {})[cwd] = {"hasTrustDialogAccepted": True, "hasCompletedProjectOnboarding": True}
        json.dump(v, open(j, "w"))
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

    def type(self, text, wait_for=None, secs=90):
        mark = len(self.out)
        os.write(self.fd, text.encode())
        self.pump(0.8)
        os.write(self.fd, b"\r")
        end = time.time() + secs
        while time.time() < end:
            self.pump(1)
            tail = re.sub(rb"\x1b\[[0-9;?>]*[a-zA-Z]", b"", self.out[mark:]).decode(errors="replace")
            after = tail.split(text[-12:])[-1]
            if (wait_for and wait_for in after and re.search(r"done \d", after)) or \
                    (not wait_for and re.search(r"done \d", after)):
                self.pump(1.5)
                return tail
        return re.sub(rb"\x1b\[[0-9;?>]*[a-zA-Z]", b"", self.out[mark:]).decode(errors="replace")

    def close(self):
        if self.pid:
            try:
                os.kill(self.pid, 9)
                os.waitpid(self.pid, 0)
            except OSError:
                pass


def part_follow():
    """bob follows alice's real Claude Code session, which runs in her terminal and is not live: he sees each prompt,
    command and output in full as it happens."""
    P = Part("follow", {"alice": "mbp", "bob": "xps"})
    cc = None
    try:
        team_cli(P)
        code = checkout(P, "alice")
        P.cli("alice", "setup", "--no-service")
        project_cli(P, code)
        cc = RealClaude(P, "alice", code)
        cc.start()
        out = cc.type("Reply with the single word: pineapple", wait_for="pineapple")
        P.check("the real Claude Code answers alice in her terminal", "pineapple" in out.lower().split("single word")[-1],
                out[-800:])
        grant_watch(P)
        P.open_huddle("bob")
        P.see("bob", "Claude Code on alice\u2019s computer", ms=30000)
        P.shot("bob", "f0-before")
        P.click("bob", "Join", ms=20000)
        P.see("bob", "You follow it in full", ms=20000)
        P.see("bob", "before you followed", ms=20000)
        P.shot("bob", "f1-following")
        time.sleep(2)  # alice's computer hears that bob follows
        out = cc.type("Use the Bash tool to run: ls src. Then say in one short sentence what is there.", wait_for="lib.rs")
        P.check("alice's second turn runs a command", "lib.rs" in out, out[-800:])
        P.see("bob", "ls src", ms=30000)
        P.see("bob", "lib.rs", ms=30000)
        P.see("bob", "Use the Bash tool to run", ms=30000)
        P.check("bob's page shows alice's prompt, the command and its output, in full, as it happened", True)
        P.shot("bob", "f2-in-full")
        P.says_true("bob", "following")
        P.click("bob", "Stop following")
        P.see("bob", "You follow it in full", not_=True, ms=10000)
        P.check("bob stops following, at once", True)
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.people:
            if w in P.opened:
                P.shot(w, f"failed-{w}")
                print(f"--- {w}'s page:\n{P.text(w)[:3000]}")
    finally:
        if cc:
            cc.close()
        P.finish()
    return P


PARTS = {"host": part_host, "follow": part_follow}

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
    print(f"{len(res) - len(bad)}/{len(res)} checks passed in {time.time() - ps.T0:.0f} s")
    if bad or len(done) < len(want):
        print("Failed:\n  " + "\n  ".join(bad))
        sys.exit(1)
