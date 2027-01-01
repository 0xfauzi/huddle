"""Writing together, and the host's Huddle stops and starts again (about a minute). alice lets bob write (Huddle's
window), a turn of hers runs, and a prompt of bob's waits behind it; then her Huddle is stopped. Against real daemons,
with Huddle's stand-in for Claude Code. Checks that:

- bob's page says that the session ended, and his box sends nothing to Claude;
- what bob wrote and waited never goes in, before the session goes live again or after;
- alice goes live again through Huddle's window, bob joins again, and he only watches: the right to write was for the
  run that ended, and what his Huddle signed under it then is not taken;
- alice lets him write again with no window, as his right to this project's sessions still holds, and what he writes goes in.

    cargo build && python3 tests/e2e/both_restart.py
"""
import os, re, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S, page_back_live as L
from page_story import until


class Part(S.Part):
    def env(self, who):
        return {**S.Part.env(self, who), "HUDDLE_FAKE_HOLD_DIR": os.path.join(self.D, "holds")}


P = Part("both_restart", {"alice": "mbp", "bob": "xps"}, write=True)
os.makedirs(os.path.join(P.D, "holds"), exist_ok=True)
check = P.check


def level(p="bob"):
    """How far the band at p's row reaches on alice's page: 1 sees, 2 writes; None when there is no band."""
    return L.ev(P, "alice", f"document.querySelector('.kn9[aria-label=\"{p}\"]')?.querySelectorAll('button[aria-pressed=true]').length")


def send_label():
    return L.ev(P, "bob", "(()=>{const b=document.querySelector('#send');return b&&b.checkVisibility()?b.getAttribute('aria-label'):''})()") or ""


def stream():
    return S.text_of(os.path.join(P.D, "stream-alice.log"))


def write(who, text):
    P.fill(who, "What should Claude do?", text)
    P.click(who, "Send to Claude")


try:
    L.live_pair(P, drive=False)
    P.click("alice", "bob: Prompts Claude", ms=15000)
    P.confirm("alice")
    check("bob writes", until(lambda: level() == 2 and send_label() == "Send to Claude", 20), [level(), send_label()])
    write("alice", "HOLD: one")
    until(lambda: "HOLD: one" in stream(), 20)
    write("bob", "Say b-waits")
    check("what bob wrote waits behind alice's turn", until(lambda: "Say b-waits" in P.text("alice"), 15)
          and "b-waits" not in stream(), P.text("alice")[-900:])
    P.cli("alice", "stop")
    time.sleep(1)
    subprocess.run([P.bins["alice"], "team"], env=P.env("alice"), capture_output=True, timeout=120, stdin=subprocess.DEVNULL)
    check("bob's page says that the session ended or cannot be reached, and sends nothing to Claude",
          until(lambda: re.search(r"ended|does not answer|was lost", P.text("bob")) and send_label() != "Send to Claude", 40),
          P.text("bob")[:1200])
    open(os.path.join(P.D, "holds", "one"), "w").close()  # (the stand-in's turn ends, and with its input gone the stand-in)
    P.click("alice", "Go live again", ms=40000)
    P.confirm("alice")
    P.see("alice", "Send to Claude", ms=20000)
    if not until(lambda: re.search(r"^Join( again)?$", P.text("bob"), re.M), 40):
        raise S.Step("bob finds no way back in:\n" + P.text("bob")[:1200])
    P.click("bob", "Join again" if re.search(r"^Join again$", P.text("bob"), re.M) else "Join", ms=20000)
    check("bob is in it again, and only watches", until(lambda: level() == 1 and send_label().startswith("Suggest"), 30),
          [level(), send_label(), P.text("bob")[:900]])
    write("alice", "Say a-after")
    check("the session goes on", until(lambda: "fake reply to: Say a-after" in P.text("alice"), 30), P.text("alice")[-900:])
    check("what bob wrote before the restart never went in", "b-waits" not in stream(), stream()[-600:])
    P.click("alice", "bob: Prompts Claude")
    check("let write again: at once, with no window, as his right still holds",
          until(lambda: level() == 2 and send_label() == "Send to Claude", 20), [level(), send_label(), P.text("alice")[:900]])
    write("bob", "Say b-again")
    check("... and what bob writes goes in", until(lambda: "fake reply to: Say b-again" in P.text("bob"), 30), P.text("bob")[-900:])
    check("... that alone: what waited before stays out", "b-waits" not in stream(), stream()[-600:])
except Exception as e:
    check("the part went through", False, repr(e)[:800])
    for w in P.opened:
        P.shot(w, f"failed-{w}")
finally:
    P.finish()
sys.exit(0 if all(r[1] for r in P.results) else 1)
