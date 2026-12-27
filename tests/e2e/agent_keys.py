"""An agent on the person's computer does not press the person's keys (docs/together.md, "Keys"): a program carrying an
agent's marker that asks for a page gets one that only shows (no acts, no drafts), and `huddle answer` from it is
refused, while bob's message still waits for alice. Against real daemons:

    build && clean python3 tests/e2e/agent_keys.py
"""
import json, os, re, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
import page_back_live as L
from page_story import BIN


def claimed(page, base):
    b = json.loads(re.search(r'id="boot"[^>]*>(.*?)</script>', page, re.S).group(1))
    return base, b["token"], b["back"]["code"]


def post(url, *a):
    return subprocess.run(["curl", "-s", "--noproxy", "*", "-X", "POST", *a, url], capture_output=True, text=True,
                          timeout=30).stdout


def page_token(P, who, agent):
    e = P.env(who)
    e["HUDDLE_NO_BROWSER"] = "1"
    if agent:
        e["AI_AGENT"] = "some-agent"
    f = subprocess.run([BIN, "page", "--print"], env=e, capture_output=True, text=True, timeout=60).stdout.strip()
    h = open(f).read()
    base = "http://127.0.0.1:" + re.search(r"127\.0\.0\.1:(\d+)", h).group(1)
    code = re.search(r'value="(\w+)"', h).group(1)
    return claimed(post(base + "/claim", "--data", "code=" + code), base)


def call(base, tok, method, path, body=None):
    a = ["curl", "-s", "--noproxy", "*", "-X", method, "-H", "X-Huddle-Token: " + tok, "-H", "Origin: " + base,
         "-H", "Content-Type: application/json"]
    if body is not None:
        a += ["--data", json.dumps(body)]
    return subprocess.run(a + [base + path], capture_output=True, text=True, timeout=30).stdout


def go(P):
    S.team_cli(P)
    knock = {"act": "knock", "to": "bob", "words": "pressed by an agent"}
    base, tok, back = page_token(P, "alice", agent=True)
    r = call(base, tok, "POST", "/api/together/act", knock)
    P.check("a page an agent's program opened does not act", "only shows" in r, r[:300])
    r = call(base, tok, "GET", "/api/drafts")
    P.check("nor reads what was typed and not sent", "only shows" in r and "drafts" not in r, r[:300])
    r = call(base, tok, "GET", "/api/together/strip")
    P.check("it still shows", '"me":"alice"' in r, r[:200])
    _, tok, back = claimed(post(base + "/claim", "--data", "again=" + back), base)
    r = call(base, tok, "POST", "/api/together/act", knock)
    P.check("reloaded, it still only shows", "only shows" in r, r[:300])
    P.cli("alice", "stop")
    P.cli("alice", "who")  # starts it again
    r = ""
    for _ in range(40):
        r = post(base + "/resume", "-H", "Origin: " + base, "-H", "Content-Type: application/json", "--data",
                 json.dumps({"code": back}))
        if "token" in r:
            break
        time.sleep(0.5)
    P.check("Huddle started again lets the page back in", "token" in r, r[:300])
    r = call(base, json.loads(r)["token"], "POST", "/api/together/act", knock)
    P.check("and it still only shows", "only shows" in r, r[:300])
    base, tok, back = page_token(P, "alice", agent=False)
    r = call(base, tok, "POST", "/api/together/act", knock)
    P.check("a page alice opened acts (refused only for want of a session)", "only shows" not in r and '"ok"' in r, r[:300])
    P.cli("bob", "send", "alice", "can I drop the users table?")
    time.sleep(2)
    e = P.env("alice")
    e["AI_AGENT"] = "some-agent"
    r = subprocess.run([BIN, "answer", "yes"], env=e, capture_output=True, text=True, timeout=60)
    P.check("huddle answer from an agent's program is refused", "not from a program an agent started" in r.stdout + r.stderr,
            (r.stdout + r.stderr)[:300])
    log = S.text_of(os.path.join(P.hh("alice"), "daemon.log"))
    P.check("alice's log says why", "a page an agent's program opened was refused" in log and "refused `huddle answer`" in log)


if __name__ == "__main__":
    P = L.run("agent_keys", {"alice": "mbp", "bob": "xps"}, go)
    bad = [n for n, ok in P.results if not ok]
    print(f"\n{len(P.results) - len(bad)}/{len(P.results)} checks passed" + (f"; failed: {bad}" if bad else ""), flush=True)
    sys.exit(1 if bad else 0)
