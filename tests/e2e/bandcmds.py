#!/usr/bin/env python3
"""The add-on's commands for the wheel, decisions and the record (src/daemon/bandcmds.rs), with the real Claude Code:
bob hosts a live session from the page and alice joins it. alice's Claude Code is 80 columns wide: a request's words
and its keys each get a line. alice asks for the wheel with /drive, bob lets her drive on the page (Huddle's window),
alice gives it back with /back, writes /decide, and reads /record. Then bob, in his own Claude Code, lets alice drive
with /drive alice (Huddle's window) and takes it back with /back.
    build first; run with bin/clean (no tie to an agent session; AI_AGENT unset too)."""
import json, os, re, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as ps  # noqa: E402
import askperson as ap  # noqa: E402
import fine as fp  # noqa: E402

SHOTS = os.environ.get("HUDDLE_SHOTS") or ps.SHOTS


def keep(name, text):
    os.makedirs(SHOTS, exist_ok=True)
    open(os.path.join(SHOTS, name + ".txt"), "w").write(text)
    who = "bob" if "host" in name else "alice"
    ansi = subprocess.run(ap.TM + ["capture-pane", "-e", "-p", "-t", who], capture_output=True, text=True).stdout
    open(os.path.join(SHOTS, name + ".ansi"), "w").write(ansi)


def window(P, who):
    code = ps.until(lambda: (lambda m: m.group(1).replace(" ", "") if m else None)(
        re.search(r"type ((?:[A-Z0-9] ?){4}) into it", ap.cap(who).replace("\n", " "))), 20)
    return code and P.answer_window(who, code, False)


def allow(P):
    """bob allows it once: the button, Huddle's window if one opens, until the request is gone."""
    P.click("bob", "Allow once")
    end = time.time() + 60
    while time.time() < end and "Allow once" in fp.buttons(P, "bob"):
        print("allow:", P.do("bob", "eval", js="(()=>{const y=document.getElementById('yes');if(!y)return 'none';"
                                               "const s=y.disabled+' '+y.textContent;y.click();return s})()"))
        code = P.code_shown("bob", ms=2000)
        if code:
            P.answer_window("bob", code, False)
        time.sleep(1)
    P.check("bob allowed it", "Allow once" not in fp.buttons(P, "bob"), P.text("bob")[:600])


def main():
    P = fp.Part("bandcmds", {"alice": "mbp", "bob": "xps"})
    ap.TM[:] = ["tmux", "-L", f"bandcmds{os.getpid()}"]
    try:
        link = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json"))["link"]
        P.cli("bob", "join", link, "--as", "bob", "--no-setup")
        for x, y in (("alice", "bob"), ("bob", "alice")):
            ps.until(lambda: y in P.cli(x, "team"), 30)
            P.in_terminal(x, "verify", y)
        for w in ("alice", "bob"):
            path = os.path.join(P.home(w), "code", "web")
            os.makedirs(path, exist_ok=True)
            open(os.path.join(path, "retry.py"), "w").write("def retry(call, tries=5):\n    return call()\n")
            for args in (["init", "-q"], ["remote", "add", "origin", "git@github.com:acme/web.git"], ["add", "-A"],
                         ["-c", "user.email=x@example.invalid", "-c", f"user.name={w}", "commit", "-qm", "start"]):
                subprocess.run(["git", "-C", path, *args], check=True, capture_output=True)
            P.cli(w, "setup", "--no-service")
        here = os.getcwd()
        os.chdir(os.path.join(P.home("alice"), "code", "web"))
        P.in_terminal("alice", "project", "create", "web", "--repo", "acme/web")
        P.in_terminal("alice", "project", "add", "web", "bob")
        os.chdir(here)
        ap.cc(P, "alice", cols=80)
        P.check("alice's band is up", ap.wait_cap("alice", "online"))

        fp.live(P, "bob")
        P.in_terminal("bob", "grant", "--project", "web", "alice", "watch-full", "--for", "1h")
        time.sleep(3)
        fp.join(P, "alice", "bob")

        # 80 columns: the request's words, then its keys on a line of their own.
        P.fill("bob", "What should Claude do?", "Run exactly this one Bash command and nothing else: git commit --allow-empty -m 'empty'")
        P.click("bob", "Send to Claude")
        ok = ap.wait_cap("alice", "tell bob to deny", 90)
        c = ap.cap("alice")
        keep("bandcmds-band-80", c)
        P.shot("alice", "m8-alice-1440")
        P.shot("bob", "m8-bob-1440")
        line = next((l for l in c.splitlines() if "waits for bob to allow" in l), "")
        keyl = next((l for l in c.splitlines() if "tell bob it is fine" in l), "")
        P.check("80 columns: the keys have a line of their own", ok and line and keyl and line != keyl, c[-1200:])
        P.check("80 columns: the request's words are not cut", "git commit" in c.replace("\n", " "), c[-1200:])
        allow(P)

        # alice asks for the wheel; bob lets her drive on the page.
        P.check("nobody but bob drives yet", "alice drives" not in P.text("bob"))
        ap.prompt("alice", "/drive")
        P.check("alice: /drive asks bob", ap.wait_cap("alice", "You asked bob for the wheel", 20), ap.cap("alice")[-800:])
        P.see("bob", "Let alice drive", ms=20000)
        P.shot("bob", "bandcmds-asked")
        P.click("bob", "Let alice drive")
        try:
            P.confirm("bob")
        except Exception as e:
            print("no window for the pass:", e)
        P.check("alice drives", ps.until(lambda: "Take back" in fp.buttons(P, "bob") or None, 60) is not None, fp.buttons(P, "bob"))
        ap.prompt("alice", "/back")
        P.check("alice: /back gives the wheel back", ap.wait_cap("alice", "You gave the wheel back", 20), ap.cap("alice")[-800:])

        # A decision, and the record.
        ap.prompt("alice", "/decide Keep five tries; raise the last error")
        P.check("alice: /decide writes it down as hers", ap.wait_cap("alice", "as yours", 20), ap.cap("alice")[-800:])
        P.see("bob", "Keep five tries", ms=20000)
        P.check("bob's page says alice decided it", "alice" in P.text("bob").split("Keep five tries")[0][-200:], P.text("bob")[:1500])
        ap.prompt("alice", "/record")
        P.check("alice: /record answers with the record", ap.wait_cap("alice", "People:", 20), ap.cap("alice")[-1500:])
        keep("bandcmds-record-80", ap.cap("alice"))

        # bob, in his own Claude Code: /drive alice, then /back.
        ap.cc(P, "bob")
        P.check("bob's band is up", ap.wait_cap("bob", "online"))
        ap.prompt("bob", "/drive alice")
        w = window(P, "bob")
        P.check("bob: /drive alice goes through Huddle's window", bool(w) and "alice" in str(w), ap.cap("bob")[-800:])
        P.check("alice's band: bob offers the wheel, 1 take it", ap.wait_cap("alice", "1 take it", 30), ap.cap("alice")[-800:])
        keep("bandcmds-offer-80", ap.cap("alice"))
        ap.keys("alice", "1")
        # Now, not from the stream's history: bob's page offers Take back while alice drives.
        P.check("alice drives again", ps.until(lambda: "Take back" in fp.buttons(P, "bob") or None, 60) is not None,
                fp.buttons(P, "bob"))
        ap.prompt("bob", "/back")
        P.check("bob: /back takes it back at once", ap.wait_cap("bob", "again", 20), ap.cap("bob")[-800:])
        keep("bandcmds-host-160", ap.cap("bob"))
        logs = "".join(open(os.path.join(P.hh(w_), f)).read() for w_ in ("alice", "bob") for f in os.listdir(P.hh(w_))
                       if f.endswith(".log"))
        P.check("no panic in the logs", "panicked" not in logs)
        P.check("no decision's words in the logs", "raise the last error" not in logs)
    finally:
        subprocess.run(ap.TM + ["kill-server"], capture_output=True)
        P.finish()
    sys.exit(0 if all(ok for _, ok in P.results) else 1)


if __name__ == "__main__":
    main()
