"""Before one writes to a session: when it will be read there, the same words in `huddle who` and on the page (the
write box's check, which list_team's text shares through src/daemon/reach.rs). alice and bob in one team, real daemons.

    cargo build && python3 tests/e2e/reach_when.py

- bob holds what teammates' agents send (the default): alice's `who` says "after bob passes it on" for every session
  of his, and her page's check says it waits for bob. bob's own view of his sessions is never held for himself.
- bob lets alice's through (in his window): alice's `who` says "at its next step" for his shell session and "at once"
  for a mailbox someone listens on, and the page's check says the same sentence.
"""
import os, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S  # noqa: E402

P = S.Part("when", {"alice": "mbp", "bob": "xps"})


def row(out, name):
    out = out.split("● bob", 1)[-1]  # bob's sessions, as alice's `who` lists them (or bob's own)
    return next((ln for ln in out.splitlines() if ln.strip().startswith(name + " ")), "")


def page_words(session):
    return P.do("alice", "eval", js=f"HUD.api.writeCheck([{{kind:'session',session:'{session}'}}])"
                ".then(r=>JSON.stringify(r.recipients.map(x=>[x.will,x.words])))") or ""


listen = None
try:
    S.team_cli(P)
    P.in_terminal("alice", "project", "create", "web", "--repo", "acme/web")
    P.in_terminal("alice", "project", "add", "web", "bob")
    web = os.path.join(P.home("bob"), "code", "web")
    os.makedirs(web, exist_ok=True)
    for a in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/web.git"]):
        subprocess.run(["git", "-C", web, *a], check=True, capture_output=True)
    subprocess.run([S.BIN, "status", "--session", "cloud", "--state", "idle"], env=P.env("bob"), cwd=web,
                   capture_output=True, text=True, timeout=60)
    listen = subprocess.Popen([S.BIN, "listen", "--as", "review", "--wait", "60"], env=P.env("bob"),
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    S.until(lambda: "review" in P.cli("alice", "who") and "cloud" in P.cli("alice", "who"), 30)
    who = P.cli("alice", "who")
    P.check("bob holds: every session of his says after bob passes it on",
            all("after bob passes it on" in row(who, n) for n in ("cloud", "review", "terminal")), who)
    P.open_huddle("alice")
    w = page_words("bob/cloud@xps")
    P.check("... and the page says it waits for bob", '"held"' in w and "waits for bob" in w, w)
    mine = P.cli("bob", "who")
    P.check("bob's own sessions are never held for himself", "passes it on" not in row(mine, "cloud"), mine)

    P.open_huddle("bob")
    r = P.do("bob", "eval", js="HUD.api.inbound('alice','accept').then(r=>JSON.stringify(r))")
    code = (__import__("json").loads(r or "{}").get("confirm") or {}).get("code")
    if code:
        P.answer_window("bob", code, False)
    S.until(lambda: "at its next step" in row(P.cli("alice", "who"), "cloud"), 30)
    who = P.cli("alice", "who")
    P.check("let through: a shell session reads it at its next step", "at its next step" in row(who, "cloud"), who)
    P.check("... a mailbox someone listens on, at once", "at once" in row(who, "review"), who)
    w = page_words("bob/cloud@xps")
    P.check("the page says the same as who, before anything is sent", '"pause"' in w and "at its next step" in w, w)
except Exception as e:
    P.check("the story goes on", False, repr(e))
finally:
    if listen:
        listen.kill()
    P.finish()
