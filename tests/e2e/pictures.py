"""The pictures in README.md, taken from the running program: two people, each with a Huddle of their own (two homes on
this computer), in one session of the real Claude Code. Nothing in them is drawn or typed in afterwards: every answer
is Claude's own, so a new run gives new words.

    cargo build && HUDDLE_REAL_CLAUDE_OK=1 REAL_CLAUDE_MODEL=... python3 tests/e2e/pictures.py [folder]
    python3 docs/pictures/frame.py [folder]

mira starts a session on a small webhook project and asks about its retries. jonas watches, suggests, then drives; what
his turn wants to run waits for mira. Real model turns, so it is run by hand.
"""
import os, re, shutil, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S

OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "pictures")
MODEL = os.environ.get("REAL_CLAUDE_MODEL") or sys.exit("set REAL_CLAUDE_MODEL to the model the real Claude Code should use")
A, B = "mira", "jonas"

RETRY = '''"""When to send a webhook again after it failed."""

BASE_SECONDS = 2
MAX_ATTEMPTS = 8


def wait_before(attempt):
    """Seconds to wait before this attempt (the first is 1)."""
    return BASE_SECONDS ** attempt


def should_retry(status, attempt):
    if attempt >= MAX_ATTEMPTS:
        return False
    return status == 429 or status >= 500
'''
TESTS = '''import unittest

from retry import should_retry, wait_before


class Retry(unittest.TestCase):
    def test_waits_longer_each_time(self):
        self.assertLess(wait_before(1), wait_before(2))

    def test_a_bad_request_is_not_sent_again(self):
        self.assertFalse(should_retry(400, 1))
'''


NOTES = """# webhooks

- Change files with the Edit tool.
- Run the tests with `python3 -m unittest`, on its own. No other shell commands, git neither: read files with the Read tool.
- Answer in one or two short sentences.
"""


def real_claude(P):
    """The installed Claude Code in place of the stand-in, with what it needs to reach its model and nothing of a
    session that runs this script."""
    real = shutil.which("claude")
    keep = {k: v for k, v in os.environ.items() if k.startswith("ANTHROPIC_") or k in (
        "HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy", "NO_PROXY", "no_proxy", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE")}
    drop = [k for k in os.environ if k != "CLAUDE_CONFIG_DIR" and re.match(
        r"(CLAUDE|CCR_|SESSION_INGRESS|DOCUMENTS_MCP|AI_AGENT|GLOBAL_AGENT|JAVA_TOOL|PLAYWRIGHT|npm_config)", k)]
    path = os.path.join(P.fake, "claude")
    with open(path, "w") as f:
        f.write("#!/bin/sh\nexec env " + " ".join(f"-u {k}" for k in drop) + " " + " ".join(f"{k}='{v}'" for k, v in keep.items())
                + f" PATH='{os.path.dirname(os.path.realpath(real))}:{os.path.dirname(real)}:'\"$PATH\" '{real}' \"$@\" --model {MODEL}\n")
    os.chmod(path, 0o700)


def shots(P, who, name):
    """One picture in light and one in dark, once what moves stands still."""
    for dark in (False, True):
        P.B("dark", who, dark=dark)
        time.sleep(1.2)
        P.B("shot", who, path=os.path.join(OUT, f"{name}-{'dark' if dark else 'light'}.png"))
    P.B("dark", who, dark=False)


def ask(P, who, words, button="Send to Claude", label="What should Claude do?"):
    S.until(lambda: button in P.text(who), 60)
    time.sleep(1)
    P.fill(who, label, words)
    P.click(who, button)


def window(P, who):
    js = "[...document.querySelectorAll('[role=status]')].map(e=>e.innerText).join(' || ')"
    def code():
        f = re.findall(r"Type ((?:[A-Z0-9] ){3}[A-Z0-9]) into the window", P.B("eval", who, js=js).get("value") or "")
        return f[-1].replace(" ", "") if f else None
    return P.answer_window(who, S.until(code, 20))


WAITS = "It wants to"


def answer_until(P, who, done, limit=180):
    """mira allows what comes before the thing the picture is of."""
    end = time.time() + limit
    while time.time() < end:
        if done():
            return True
        if WAITS in P.text(who):
            # a long request is read to its end before it can be allowed
            P.B("eval", who, js="[...document.querySelectorAll('*')].filter(e=>e.scrollHeight>e.clientHeight+4&&e.id!=='scroll'"
                "&&/auto|scroll/.test(getComputedStyle(e).overflowY)).forEach(e=>{e.scrollTop=e.scrollHeight})")
            time.sleep(1)
            P.B("click", who, role="button", name="Allow once", ms=3000)
        time.sleep(0.5)
    return False


def turn_ends(P, who):
    """mira allows whatever comes until Claude has been at rest for eight seconds."""
    rest = [None]
    def quiet():
        # (Stop is an icon with its word; its whole name, "Stop Claude", is its label)
        busy = WAITS in P.text(who) or bool(P.do(who, "eval", js="!!document.querySelector('[aria-label=\"Stop Claude\"]')"))
        rest[0] = None if busy else rest[0] or time.time()
        return rest[0] and time.time() - rest[0] > 8
    if not answer_until(P, who, quiet):
        raise S.Step("Claude's turn never ended:\n" + P.text(who)[-1500:])


def main():
    if os.environ.get("HUDDLE_REAL_CLAUDE_OK") != "1":
        sys.exit("Real model turns: set HUDDLE_REAL_CLAUDE_OK=1 to run this.")
    os.makedirs(OUT, exist_ok=True)
    P = S.Part("pictures", {A: "macbook", B: "thinkpad"})
    real_claude(P)
    try:
        S.team_cli(P, A, B)
        P.cli(A, "setup", "--no-service")
        code = os.path.join(P.home(A), "code", "webhooks")
        os.makedirs(code)
        for n, t in (("retry.py", RETRY), ("test_retry.py", TESTS), ("CLAUDE.md", NOTES), (".gitignore", "__pycache__/\n")):
            with open(os.path.join(code, n), "w") as f:
                f.write(t)
        git = lambda *a: subprocess.run(["git", "-C", code, "-c", "user.name=mira", "-c", "user.email=mira@example.com", *a],
                                        check=True, capture_output=True)
        git("init", "-q", "-b", "main"); git("remote", "add", "origin", "git@github.com:acme/webhooks.git")
        git("add", "."); git("commit", "-qm", "Webhook retries")
        subprocess.run([S.BIN, "project", "create", "webhooks"], env=P.env(A), cwd=code, capture_output=True)
        P.in_terminal(A, "project", "add", "webhooks", B)
        S.until(lambda: "webhooks" in P.cli(B, "project"), 20)
        for right in ("watch-full", "drive"):
            P.in_terminal(A, "grant", B, right, "--project", "webhooks", "--for", "1h")
        for w in (A, B):
            P.open_huddle(w, width=1200, height=720, scale=2)
        P.click(A, "Start a session", ms=30000)
        P.click(A, "a folder")
        P.fill(A, "Another folder, as its full path", code)
        P.click(A, "Check it")
        P.click(A, "Start in ~/code/webhooks")
        P.confirm(A)
        P.see(A, "You drive", ms=60000)
        P.click(A, "Open")
        ask(P, A, "How long do we wait before the last retry?")
        answer_until(P, A, lambda: "Send to Claude" in P.text(A) and re.search(r"seconds|minutes", P.text(A).split("last retry?", 1)[-1]))
        turn_ends(P, A)
        P.click(B, "Join", ms=30000)
        P.click(B, "Open", ms=30000)
        P.see(B, "before the last retry", ms=30000)
        time.sleep(4)
        P.fill(B, f"Suggest something to {A}", "Cap the wait at 60 seconds")
        P.click(B, f"Suggest to {A}")
        P.see(A, "Cap the wait at 60 seconds", ms=30000)
        shots(P, A, "suggestion")
        P.click(A, f"Send {B}\u2019s to Claude", ms=15000)
        time.sleep(4)
        turn_ends(P, A)
        if "60" not in open(os.path.join(code, "retry.py")).read():
            raise S.Step("Claude did not cap the wait:\n" + P.text(A)[-1500:])
        P.click(A, "Let drive", ms=60000)
        window(P, A)
        P.take_wheel(B)
        time.sleep(1.5)
        ask(P, B, "Add a test for the cap, then run the tests")
        tests = lambda: re.search(r"run this on your\s+computer:\s+python3 -m unittest", P.text(A))
        if not answer_until(P, A, tests):
            raise S.Step("the tests never waited for mira:\n" + P.text(A)[-1500:])
        time.sleep(1)
        shots(P, A, "approval")
        shots(P, B, "driving")
        P.click(A, "Allow once")
        time.sleep(3)
        turn_ends(P, A)
        shots(P, B, "drove")
        shots(P, A, "session")
        P.click(A, "Turn"); time.sleep(1); shots(P, A, "turn")
        P.do(A, "size", width=1440, height=875)
        P.click(A, "File"); time.sleep(1); shots(P, A, "file")
        P.click(A, "Project"); time.sleep(1); shots(P, A, "project")
        P.click(A, "Team"); time.sleep(1); shots(P, A, "team")
    except Exception as e:
        print("STOPPED:", e)
        for w in (A, B):
            P.B("shot", w, path=os.path.join(OUT, f"stopped-{w}.png"))
    finally:
        P.finish()
    print("\n".join(sorted(os.listdir(OUT))))


if __name__ == "__main__":
    main()
