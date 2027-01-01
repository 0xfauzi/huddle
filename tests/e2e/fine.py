#!/usr/bin/env python3
"""The plain way of approving (src/daemon/fine.rs), with the real Claude Code: bob hosts a live session and alice
joins it. Claude asks bob to allow a commit; alice tells bob it is fine with a word, from the page; bob reads it at the
request and allows it himself. Then alice tells bob to deny the next one from her band (key 2), and bob denies it.
carol's Huddle stands in for one too old to take the word: alice reads that, and nothing is sent.
    build first; run with bin/clean (no tie to an agent session; AI_AGENT unset too)."""
import json, os, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as ps  # noqa: E402
import askperson as ap  # noqa: E402


class Part(ap.Part):
    def env(self, who):
        e = ps.Part.env(self, who)
        if who == "carol":
            e["HUDDLE_TEST_NO_FEATURE"] = "fine-v1"  # an older Huddle, as far as this goes
        return e


def buttons(P, who):
    return P.do(who, "eval", js="[...document.querySelectorAll('button')].filter(b=>b.offsetParent)"
                ".map(b=>(b.getAttribute('aria-label')||b.innerText).trim())") or []


def live(P, who):
    """`who` starts a live session in ~/code/web from the page and opens it on a page that may act."""
    end = time.time() + 60
    while True:
        P.open_huddle(who)
        time.sleep(2)
        b = buttons(P, who)
        if "New session" in b or "a folder" in b or time.time() > end:
            break
    if "New session" in b:
        P.click(who, "Start a session")
    P.click(who, "a folder")
    P.fill(who, "Another folder, as its full path", os.path.join(P.home(who), "code", "web"))
    P.click(who, "Check it")
    time.sleep(1)
    P.click(who, "Start in ~/code/web")
    P.confirm(who)
    ps.until(lambda: "Open" in buttons(P, who) or None, 60)
    P.click(who, "Open")
    time.sleep(2)
    if "Control from this tab" in buttons(P, who):
        P.click(who, "Control from this tab")
        P.confirm(who)
    try:
        assert ps.until(lambda: "Send to Claude" in buttons(P, who) or None, 30)
    except Exception:
        P.shot(who, "fine-live-failed")
        print(who, "buttons:", buttons(P, who), P.text(who)[:600])
        raise


def join(P, who, host):
    """`who` joins the live session on `host`'s computer from the project's page, and opens it."""
    P.open_huddle(who)
    pick = ("(w=>{for(const b of document.querySelectorAll('button')){if(b.innerText.trim()!==w)continue;let e=b;"
            "for(let i=0;i<8&&e;i++,e=e.parentElement)if(e.innerText.includes('\u2019s computer')){if(e.innerText.includes('HOST\u2019s computer')){b.click();return true}break}}"
            "return false})")
    ok = ps.until(lambda: P.do(who, "eval", js=pick.replace("HOST", host) + "('Join')") or None, 30)
    P.check(f"{who} found {host}'s session to join", bool(ok))
    time.sleep(2)
    ps.until(lambda: P.do(who, "eval", js=pick.replace("HOST", host) + "('Open')") or None, 30)
    time.sleep(2)


def main():
    P = Part("fine", {"alice": "mbp", "bob": "xps", "carol": "fw"})
    ap.TM[:] = ["tmux", "-L", f"fine{os.getpid()}"]
    try:
        link = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json"))["link"]
        for b in ("bob", "carol"):
            P.cli(b, "join", link, "--as", b, "--no-setup")
        for x in ("alice", "bob", "carol"):
            for y in ("alice", "bob", "carol"):
                if x != y:
                    ps.until(lambda: y in P.cli(x, "team"), 30)
                    P.in_terminal(x, "verify", y)
        for w in ("alice", "bob", "carol"):
            path = os.path.join(P.home(w), "code", "web")
            os.makedirs(path, exist_ok=True)
            open(os.path.join(path, "retry.py"), "w").write("def retry(call, tries=5):\n    return call()\n")
            for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/web.git"], ["add", "-A"],
                         ["-c", "user.email=x@example.invalid", "-c", f"user.name={w}", "commit", "-qm", "start"]):
                subprocess.run(["git", "-C", path, *args], check=True, capture_output=True)
            P.cli(w, "setup", "--no-service")
        here = os.getcwd()
        os.chdir(os.path.join(P.home("alice"), "code", "web"))
        print("project:", P.in_terminal("alice", "project", "create", "web", "--repo", "acme/web")[-300:])
        print("add:", P.in_terminal("alice", "project", "add", "web", "bob", "carol")[-300:])
        os.chdir(here)
        ap.cc(P, "alice")
        P.check("alice's band is up", ap.wait_cap("alice", "online"))

        # 1. bob hosts; alice joins; Claude asks bob to allow a commit.
        live(P, "bob")
        P.in_terminal("bob", "grant", "--project", "web", "alice", "watch-full", "--for", "1h")
        time.sleep(3)
        join(P, "alice", "bob")
        P.fill("bob", "What should Claude do?", "Run exactly this one Bash command and nothing else: git commit --allow-empty -m 'empty'")
        P.click("bob", "Send to Claude")
        P.see("alice", "Tell bob it\u2019s fine", ms=90000)
        P.check("bob: the request is bob's to answer", "Allow once" in P.text("bob") or "Scroll to the end" in P.text("bob"), P.text("bob"))
        P.check("alice: no Allow once for alice", "Allow once" not in P.text("alice"), P.text("alice"))
        P.check("alice: the band shows the request and the two keys",
                ap.wait_cap("alice", "Claude is waiting for bob to approve", 15) and "tell bob it is fine" in ap.cap("alice"), ap.cap("alice"))
        P.shot("alice", "fine-guest")
        # 2. alice: fine, with a word, from the page.
        P.click("alice", "Add a note for bob", ms=8000)
        P.fill("alice", "Optional note for bob", "I asked for it")
        P.click("alice", "Tell bob it\u2019s fine")
        P.see("bob", "alice says: fine, I asked for it.", ms=15000)
        P.check("bob reads alice's word at the request", "alice says: fine, I asked for it." in P.text("bob"))
        P.see("alice", "You told bob it is fine", ms=10000)
        P.check("alice: told, and bob still answers it", "Tell bob it\u2019s fine" not in P.text("alice"), P.text("alice"))
        P.check("bob still answers it: nothing was allowed for bob", "finished" not in P.text("bob").split("alice says")[-1][:200])
        P.shot("bob", "fine-host")
        P.shot("alice", "fine-said")
        P.click("bob", "Allow once")
        P.see("bob", "Claude finished", ms=90000)
        P.check("alice: the request is gone", ps.until(lambda: "You told bob" not in P.text("alice") or None, 20) is not None)

        # 3. alice: deny, from her band (key 2).
        P.fill("bob", "What should Claude do?", "Run exactly this one Bash command and nothing else: git commit --allow-empty -m 'second'")
        P.click("bob", "Send to Claude")
        P.check("alice: the band shows the next request", ap.wait_cap("alice", "tell bob to deny", 90), ap.cap("alice"))
        ap.keys("alice", "2")
        P.see("bob", "alice says: deny it.", ms=15000)
        P.check("alice's band says what she told bob", ap.wait_cap("alice", "You told bob to deny it", 10), ap.cap("alice"))
        P.click("bob", "Deny")
        P.check("bob's own answer ends the request", ps.until(lambda: "Deny" not in buttons(P, "bob") or None, 30) is not None)

        # 4. carol's Huddle is too old: alice reads it, nothing is sent.
        P.click("alice", "Leave", ms=10000)
        live(P, "carol")
        P.in_terminal("carol", "grant", "--project", "web", "alice", "watch-full", "--for", "1h")
        time.sleep(3)
        join(P, "alice", "carol")
        P.fill("carol", "What should Claude do?", "Run exactly this one Bash command and nothing else: git commit --allow-empty -m 'third'")
        P.click("carol", "Send to Claude")
        P.check("carol: the request waits for carol", ps.until(lambda: "Allow once" in buttons(P, "carol") or None, 90) is not None,
                P.text("carol")[-500:])
        try:
            P.see("alice", "too old to take your word", ms=20000)
        except Exception:
            P.shot("alice", "fine-old-failed")
            print("alice:", P.text("alice")[-800:])
            raise
        P.shot("alice", "fine-old")
        P.check("alice: no buttons for an old Huddle", "Tell carol it\u2019s fine" not in P.text("alice"), P.text("alice"))
        P.check("alice's band: the request, no keys", ap.wait_cap("alice", "Claude is waiting for carol to approve", 15)
                and "tell carol" not in ap.cap("alice"), ap.cap("alice"))
        logs = "".join(open(os.path.join(P.hh(w), f)).read() for w in ("alice", "bob", "carol") for f in os.listdir(P.hh(w))
                       if f.endswith(".log"))
        P.check("no panic in the logs", "panicked" not in logs)
        P.check("no word of the request in the logs", "I asked for it" not in logs)
    finally:
        subprocess.run(ap.TM + ["kill-server"], capture_output=True)
        P.finish()
    sys.exit(0 if all(ok for _, ok in P.results) else 1)


if __name__ == "__main__":
    main()
