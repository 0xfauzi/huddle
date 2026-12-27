#!/usr/bin/env python3
"""The map's lab: alice (mbp), bob (xps), carol (fw), each with a HOME and HUDDLE_HOME of their own, the program as it
is on claude/p10-map (copied to lab/bin), one lasting browser. Snippets are sent over a socket (x.py) and run in one
namespace. Claude Code is the real one through a wrapper (haiku, home of its own) on each person's PATH.
    up.py            (in the background)      x.py 'code'
"""
import contextlib, io, json, os, shutil, socket, subprocess, sys, threading, time, traceback

L = os.environ["LAB"]; W = os.environ["LAB_TREE"]
WORLD = os.path.join(L, "world")
SOCK = os.path.join(L, "lab.sock")
REAL = "/opt/node22/bin/claude"
TIES = ("CLAUDE_CODE_MESSAGING_SOCKET", "CLAUDE_CODE_MESSAGING_TOKEN", "CLAUDE_CODE_SESSION_ID",
        "CLAUDE_CODE_REMOTE_SESSION_ID", "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT")
os.makedirs(os.path.join(L, "tmp"), exist_ok=True)
os.environ["TMPDIR"] = os.path.join(L, "tmp")
os.environ["HUDDLE_PAGE_FILES"] = W + "/src/web"
os.environ.pop("CARGO_TARGET_DIR", None)
sys.dont_write_bytecode = True
import tempfile  # noqa: E402
tempfile.tempdir = os.environ["TMPDIR"]
sys.path.insert(0, W + "/tests/e2e")
import page_story as ps  # noqa: E402
shutil.rmtree(ps.TOP, ignore_errors=True)
shutil.rmtree(WORLD, ignore_errors=True)
ps.TOP = WORLD
ps.SHOTS = os.path.join(L, "shots")
ps.BIN = os.path.join(L, "bin", "huddle")
BIN = ps.BIN


class Lab(ps.Part):
    def make_fakes(self):
        super().make_fakes()
        keep = {k: v for k, v in os.environ.items() if k not in TIES and not k.startswith("HUDDLE")}
        envf = os.path.join(self.D, "claude-env.json")
        json.dump(keep, open(envf, "w"))
        os.chmod(envf, 0o600)
        with open(os.path.join(self.fake, "claude"), "w") as f:
            f.write(f'''#!/usr/bin/env python3
import json, os, sys
saved = json.load(open({envf!r}))
env = dict(saved); env.update(os.environ)
for k in {TIES!r}:
    if k in env and k not in os.environ: env.pop(k)
for k in ("HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy", "NO_PROXY", "no_proxy"):
    if k in saved: env[k] = saved[k]
env["PATH"] = os.path.dirname(os.path.abspath(__file__)) + ":/opt/node22/bin:" + os.environ.get("PATH", "/usr/bin:/bin")
env["DISABLE_AUTOUPDATER"] = "1"; env["ANTHROPIC_MODEL"] = "haiku"
a = sys.argv[1:]
if a and a[0] not in ("mcp", "--version", "-v", "config", "doctor", "plugin") and "--model" not in a: a = a + ["--model", "haiku"]
os.execve({REAL!r}, [{REAL!r}, *a], env)
''')
        os.chmod(os.path.join(self.fake, "claude"), 0o755)


P = None
MARK = [time.time()]
LOG = open(os.path.join(L, "timeline.log"), "a")


def now():
    return time.time() - MARK[0]


def mark(title):
    MARK[0] = time.time()
    LOG.write(f"\n==== {title}\n"); LOG.flush()
    print(f"==== {title}")


def note(who, what):
    line = f"{now():6.1f}s  {who:6} {what}"
    LOG.write(line + "\n"); LOG.flush()
    print(line)


def shot(who, name, full=False):
    p = os.path.join(L, "shots", f"{name}-{who}.png")
    os.makedirs(os.path.dirname(p), exist_ok=True)
    P.B("shot", who, path=p, full=full)
    return p


def js(who, code):
    return P.do(who, "eval", js=code)


def buttons(who):
    return js(who, "[...document.querySelectorAll('button,a[href],[role=button],[role=tab]')].filter(b=>b.offsetParent).map(b=>(b.getAttribute('aria-label')||b.innerText).trim().replace(/\\s+/g,' ')).filter(Boolean)")


def repo(who, name="web"):
    path = os.path.join(P.home(who), "code", name)
    os.makedirs(path, exist_ok=True)
    open(os.path.join(path, "retry.py"), "w").write(
        "import time\n\n\ndef retry(call, tries=5, base=0.1):\n"
        "    \"\"\"Call `call` until it works, waiting longer each time.\"\"\"\n"
        "    for n in range(tries):\n        try:\n            return call()\n        except Exception:\n"
        "            time.sleep(base * 2 ** n)\n    return call()\n")
    for args in (["init", "-q"], ["remote", "add", "origin", f"git@github.com:acme/{name}.git"], ["add", "-A"],
                 ["-c", "user.email=x@example.invalid", "-c", f"user.name={who}", "commit", "-qm", "start"]):
        subprocess.run(["git", "-C", path, *args], check=True, capture_output=True)
    return path


def team3(people=("alice", "bob", "carol")):
    a = people[0]
    link = json.loads(P.cli(a, "init", "acme", "--as", a, "--no-setup", "--json"))["link"]
    for b in people[1:]:
        out = P.cli(b, "join", link, "--as", b, "--no-setup")
        if b not in P.cli(b, "team"):
            raise RuntimeError(f"{b} could not join: {out}")
    time.sleep(3)
    for x in people:
        for y in people:
            if x == y:
                continue
            ps.until(lambda: y in P.cli(x, "team"), 30)
            out = P.in_terminal(x, "verify", y)
            print(x, "verify", y, "->", out[-120:].replace("\n", " "))


def setup():
    global P
    people = json.loads(os.environ.get("LAB_PEOPLE", '{"alice": "mbp", "bob": "xps", "carol": "fw"}'))
    P = Lab("lab", people)
    print("world", P.D, flush=True)
    team3(tuple(people))
    for w in people:
        print(w, "repo", repo(w))
        if os.environ.get("LAB_SETUP", "1") == "1":
            print(w, "setup:", P.cli(w, "setup", "--no-service")[-200:])
    first = list(people)[0]
    os.chdir(os.path.join(P.home(first), "code", "web"))
    out = P.in_terminal(first, "project", "create", "web", "--repo", "acme/web")
    print("project:", out[-200:])
    out = P.in_terminal(first, "project", "add", "web", *list(people)[1:])
    print("add:", out[-300:])
    os.chdir(L)


NS = {k: v for k, v in globals().items()}


def serve():
    try:
        os.remove(SOCK)
    except OSError:
        pass
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.bind(SOCK)
    s.listen(4)
    print("lab ready on", SOCK, flush=True)
    while True:
        c, _ = s.accept()
        data = b""
        while not data.endswith(b"\n\0\n"):
            chunk = c.recv(65536)
            if not chunk:
                break
            data += chunk
        code = data[:-3].decode()
        if code.strip() == "QUIT":
            c.sendall(b"bye\n"); c.close()
            break
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
            try:
                NS.update({"P": P})
                exec(compile(code, "<lab>", "exec"), NS)
            except Exception:
                traceback.print_exc()
        try:
            c.sendall(buf.getvalue().encode() or b"(nothing printed)\n")
        except OSError:
            pass
        c.close()
    finish()


def finish():
    if P is None:
        return
    try:
        os.remove(os.path.join(P.D, "claude-env.json"))
    except OSError:
        pass
    P.finish()
    print("stopped", flush=True)


if __name__ == "__main__":
    open(os.path.join(L, "pid"), "w").write(str(os.getpid()))
    try:
        setup()
        NS["P"] = P
    except Exception:
        traceback.print_exc()
    serve()
