#!/usr/bin/env python3
"""An agent asks a named person (src/daemon/askperson.rs), with the real Claude Code for bob in tmux:
bob's Claude asks alice; bob lets it go from the band (key 1); alice answers after more than a minute from her band
(key 1, then /answer words); bob's Claude reads alice's words. Then: bob keeps a question (key 3); carol's Huddle
stands in for one too old to take questions; alice offline. Both pages are looked at.
    build first; run with bin/clean (no tie to an agent session; AI_AGENT unset too)."""
import json, os, shlex, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as ps  # noqa: E402

TM = ["tmux", "-L", f"askp{os.getpid()}"]


REAL = "/opt/node22/bin/claude"
TIES = ("CLAUDE_CODE_MESSAGING_SOCKET", "CLAUDE_CODE_MESSAGING_TOKEN", "CLAUDE_CODE_SESSION_ID",
        "CLAUDE_CODE_REMOTE_SESSION_ID", "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "AI_AGENT")


class Part(ps.Part):
    def make_fakes(self):
        """The real Claude Code on each person's PATH, the small model, with what it needs to reach its own API."""
        super().make_fakes()
        envf = os.path.join(self.D, "claude-env.json")
        json.dump({k: v for k, v in os.environ.items() if k not in TIES and not k.startswith("HUDDLE")}, open(envf, "w"))
        os.chmod(envf, 0o600)
        with open(os.path.join(self.fake, "claude"), "w") as f:
            f.write(f"""#!/usr/bin/env python3
import json, os, sys
saved = json.load(open({envf!r}))
env = dict(saved); env.update(os.environ)
for k in {TIES!r}:
    if k in env and k not in os.environ: env.pop(k)
for k in ("HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy", "NO_PROXY", "no_proxy"):
    if k in saved: env[k] = saved[k]
env["PATH"] = os.path.dirname(os.path.abspath(__file__)) + ":/opt/node22/bin:" + os.environ.get("PATH", "/usr/bin:/bin")
env["DISABLE_AUTOUPDATER"] = "1"
a = sys.argv[1:]
if a and a[0] not in ("mcp", "--version", "-v", "config", "doctor", "plugin") and "--model" not in a: a = a + ["--model", "haiku"]
os.execve({REAL!r}, [{REAL!r}, *a], env)
""")
        os.chmod(os.path.join(self.fake, "claude"), 0o755)

    def env(self, who):
        e = super().env(who)
        if who == "carol":
            e["HUDDLE_TEST_NO_FEATURE"] = "ask-person-v1"  # an older Huddle, as far as questions go
        return e


def cc(P, who, cols=160):
    cfg = os.path.join(P.home(who), ".claude", ".claude.json")
    j = json.load(open(cfg)) if os.path.exists(cfg) else {}
    j.update(hasCompletedOnboarding=True, theme="dark")
    j.setdefault("projects", {})[os.path.join(P.home(who), "code", "web")] = {"hasTrustDialogAccepted": True,
                                                                              "hasCompletedProjectOnboarding": True}
    json.dump(j, open(cfg, "w"))
    e = P.env(who)
    envs = " ".join(f"{k}={shlex.quote(v)}" for k, v in e.items())
    subprocess.run(TM + ["new-session", "-d", "-s", who, "-x", str(cols), "-y", "45", "-c",
                         os.path.join(P.home(who), "code", "web"), f"env -i {envs} claude"],
                   check=True)


def keys(who, *k, lit=False):
    subprocess.run(TM + ["send-keys", "-t", who] + (["-l"] if lit else []) + list(k), check=True)


def cap(who):
    return subprocess.run(TM + ["capture-pane", "-p", "-t", who], capture_output=True, text=True).stdout


def wait_cap(who, needle, secs=40):
    end = time.time() + secs
    while time.time() < end:
        if needle in cap(who):
            return True
        time.sleep(0.5)
    print(cap(who)[-1500:])
    return False


def said_to(P, who, needle, secs=60):
    """Whether a tool result in `who`'s Claude Code transcript holds `needle`."""
    end = time.time() + secs
    while time.time() < end:
        r = subprocess.run(["grep", "-rlF", needle, os.path.join(P.home(who), ".claude", "projects")],
                           capture_output=True, text=True).stdout
        if r.strip():
            return True
        time.sleep(1)
    return False


def prompt(who, text):
    keys(who, text, lit=True)
    time.sleep(0.4)
    keys(who, "Enter")


def main():
    P = Part("askperson", {"alice": "mbp", "bob": "xps", "carol": "fw"})
    try:
        link = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json"))["link"]
        for b in ("bob", "carol"):
            P.cli(b, "join", link, "--as", b, "--no-setup")
        for x in ("alice", "bob", "carol"):
            for y in ("alice", "bob", "carol"):
                if x != y:
                    ps.until(lambda: y in P.cli(x, "team"), 30)
                    P.in_terminal(x, "verify", y)
        for w in ("alice", "bob"):
            os.makedirs(os.path.join(P.home(w), "code", "web"), exist_ok=True)
            subprocess.run(["git", "init", "-q", os.path.join(P.home(w), "code", "web")], check=True)
            P.cli(w, "setup", "--no-service")
        cc(P, "bob")
        cc(P, "alice")
        P.check("both bands are up", wait_cap("bob", "online") and wait_cap("alice", "online"))

        # 1. bob's Claude asks alice; it waits for bob first.
        prompt("bob", "Use the huddle ask_person tool to ask alice how many retries our team allows at most. Keep "
                      "calling it while it says to. Then tell me her answer.")
        P.check("bob: the band holds the question for bob",
                wait_cap("bob", "Your Claude wants to ask alice", 60), cap("bob"))
        P.check("alice: nothing has reached alice yet", "asks you" not in cap("alice"))
        keys("bob", "1")
        P.check("alice: the band shows bob's Claude's question",
                wait_cap("alice", "bob's Claude asks you, for bob", 20), cap("alice"))
        P.check("bob: the band says where it stands", wait_cap("bob", "Sent to alice, from your Claude", 10))
        P.open_huddle("alice")
        P.see("alice", "bob\u2019s Claude is asking you (on behalf of bob)")
        P.shot("alice", "askp-page-ask")
        # 2. alice answers after Claude Code's own 60 s limit for a tool call.
        time.sleep(65)
        keys("alice", "1")
        time.sleep(1.5)
        keys("alice", "5 at most, it is the team rule", lit=True)
        time.sleep(0.4)
        keys("alice", "Enter")
        P.check("alice: told it went", wait_cap("alice", "Answered bob's Claude", 15), cap("alice"))
        P.check("bob: the band shows alice's answer", wait_cap("bob", "alice replied to your Claude: 5 at most", 15))
        P.check("bob's Claude got alice's words in the same turn", wait_cap("bob", "5", 60) and wait_cap("bob", "done", 60),
                cap("bob"))
        tr = subprocess.run(["grep", "-rho", "alice answered (a person[^\\\\]*", os.path.join(P.home("bob"), ".claude")],
                            capture_output=True, text=True).stdout
        P.check("the tool result frames it as alice's words, with no rights", "no new permissions" in tr, tr[:400])

        # 3. bob keeps a question: nothing reaches alice.
        prompt("bob", "Use the huddle ask_person tool to ask alice what the release date is.")
        P.check("bob: held again", wait_cap("bob", "Your Claude wants to ask alice: What", 60), cap("bob"))
        keys("bob", "3")
        P.check("bob: kept, and Claude reads that bob did not send it", wait_cap("bob", "Not sent: alice was not asked", 15))
        P.check("alice: nothing new waits", "release" not in cap("alice"))

        # 4. carol's Huddle does not take questions: said at once, nothing sent.
        prompt("bob", "Use the huddle ask_person tool to ask carol what the release date is. Then tell me exactly what "
                      "the tool said.")
        P.check("bob's Claude reads that carol's Huddle is too old", said_to(P, "bob", "carol's Huddle is too old to take a question"),
                subprocess.run(["grep", "-rhoE", "tool_result[^}]{0,300}", os.path.join(P.home("bob"), ".claude", "projects")],
                               capture_output=True, text=True).stdout[-1500:])

        # 5. alice offline: said at once.
        subprocess.run(TM + ["kill-session", "-t", "alice"], capture_output=True)
        time.sleep(1)
        os.kill(P.pid("alice"), 15)
        ps.until(lambda: any("alice" in l and "offline" in l for l in P.cli("bob", "team").splitlines()) or None, 60)
        prompt("bob", "Use the huddle ask_person tool to ask alice whether to log retries. Then tell me exactly what "
                      "the tool said.")
        P.check("bob's Claude reads that alice is offline", said_to(P, "bob", "alice is offline: nothing was asked"), cap("bob"))
        logs = "".join(open(os.path.join(P.hh(w), f)).read() for w in ("alice", "bob") for f in os.listdir(P.hh(w))
                       if f.endswith(".log"))
        P.check("no panic in the logs", "panicked" not in logs)
    finally:
        subprocess.run(TM + ["kill-server"], capture_output=True)
        P.finish()
    sys.exit(0 if all(ok for _, ok in P.results) else 1)


if __name__ == "__main__":
    main()
