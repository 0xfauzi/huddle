"""Words as they are written (working together, step 5), against real daemons (page_story's Part: a HOME and a
HUDDLE_HOME of their own per person, Chromium through page_story_browser.js). alice starts a live session of Huddle's
stand-in for Claude Code from her page, bob joins it from his, and alice asks for an answer the stand-in writes a word
at a time (`WRITE: ...`, as Claude Code's `--include-partial-messages`):

    build && clean python3 tests/e2e/words.py [main] [old]

- main: bob's page shows the answer while it is being written, before it is finished, in the running turn's column;
  then the finished answer stands there whole and nothing written-so-far is left; no piece of it is in either
  person's daemon log or kept in bob's history before the end.
- old: bob's Huddle stands in for one without words as written (HUDDLE_TEST_NO_FEATURE=live-pieces-v1): his page reads
  the whole answer at the end, as before, and his link to alice stays up.
"""
import os, subprocess, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
from page_back_live import live_pair, run, send, ev

WORDS = ("Retries need a budget because every attempt costs the caller time and the service load and a policy that "
         "only counts attempts can keep a person waiting far longer than they would ever choose to wait for an answer")


def seen_while_written(P, who, final, s=30):
    """What `who`'s page showed of the answer while it was written: the longest text of a running turn's words."""
    best, end = "", time.time() + s
    while time.time() < end:
        t = ev(P, who, "[...document.querySelectorAll('.w9')].map(e=>e.innerText).join(' ')") or ""
        if len(t) > len(best):
            best = t
        # (only once words were seen: what was asked holds the same words, and an icon's or a row's name says it whole)
        if best and not t and final in (P.text(who) or ""):
            break
        time.sleep(0.05)
    return best


def part_main():
    def go(P):
        live_pair(P, drive=False)
        send(P, "alice", "WRITE: " + WORDS)
        part = seen_while_written(P, "bob", WORDS)
        P.check("bob's page shows the answer while it is written, before it is finished",
                10 < len(part) < len(WORDS) and WORDS.startswith(part.strip()[:20]), part)
        P.see("bob", WORDS[-40:], ms=20000)
        P.check("then the finished answer stands where the words were, and none of them is left half",
                ev(P, "bob", "document.querySelectorAll('.w9').length") == 0, P.text("bob")[-600:])
        P.see("alice", WORDS[-40:], ms=20000)
        for who in ("alice", "bob"):
            logs = "".join(open(os.path.join(P.hh(who), f)).read() for f in os.listdir(P.hh(who)) if f.endswith(".log"))
            P.check(f"no piece of the answer is in {who}'s daemon log", "budget because every" not in logs, logs[-400:])
    return run("main", {"alice": "mbp", "bob": "xps"}, go)


def part_old():
    def go(P):
        live_pair(P, drive=False)
        P.cli("bob", "stop")
        time.sleep(2)
        # bob's Huddle starts again as an older one
        subprocess.run([S.BIN, "team"], env={**P.env("bob"), "HUDDLE_TEST_NO_FEATURE": "live-pieces-v1"},
                       capture_output=True, timeout=120, stdin=subprocess.DEVNULL)
        # (a page from before the restart closes with it: he opens Huddle again, and joins again if he is not back in)
        P.open_huddle("bob")
        back = S.until(lambda: next((b for b in ("Open", "Join") if P.B("count", "bob", role="button", name=b).get("value")),
                                    None), 30)
        P.click("bob", back or "Join")
        if back != "Open":
            P.click("bob", "Open", ms=30000)
        time.sleep(3)
        send(P, "alice", "WRITE: " + WORDS)
        part = seen_while_written(P, "bob", WORDS)
        P.check("an older Huddle is sent no words as written: bob reads the whole answer at the end", part == "", part)
        P.see("bob", WORDS[-40:], ms=30000)
        P.check("and his link to alice stays up", "alice" in P.cli("bob", "team"), P.cli("bob", "team"))
    return run("old", {"alice": "mbp", "bob": "xps"}, go)


PARTS = {"main": part_main, "old": part_old}

if __name__ == "__main__":
    out = [PARTS[n]() for n in (sys.argv[1:] or list(PARTS))]
    res = [r for P in out if P for r in P.results]
    bad = [n for n, ok in res if not ok]
    print(f"\n{len(res) - len(bad)}/{len(res)} checks passed" + (f"; failed: {bad}" if bad else ""), flush=True)
    sys.exit(1 if bad else 0)
