"""A teammate's agent asks a person who is in a live session (about 40 seconds): bob's agent asks alice; bob sends it
from his page; the question opens in its box in alice's session, she answers there, and the agent has her words."""
import json, os, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_back_live as L
import page_day as pd
import page_rights
import page_story as S


def main():
    P = S.Part("ask", {"alice": "mbp", "bob": "xps"})
    m = None
    try:
        L.live_pair(P, join=False)
        P.do("alice", "size", width=1440, height=900)
        cb = L.checkout(P, "bob")
        page_rights.session(P, "bob", "web-bob", cb, "Find the slow test")
        P.open_huddle("bob")

        class W:
            env, bg = P.env, []
        m = pd.mcp(W, "bob", "web-bob", cb)
        m.call(7, "tools/call", {"name": "ask_person", "arguments": {
            "person": "alice", "question": "How many retries does the team allow at most?"}})
        P.see("bob", "wants to ask alice", ms=20000)
        time.sleep(1)
        P.shot("bob", "bob-sends")
        P.click("bob", "Send to alice")
        P.see("alice", "is asking you (on behalf of bob)", ms=20000)
        time.sleep(1.5)
        P.shot("alice", "alice-asked")
        for name, width, height, dark in (("720", 720, 900, False), ("dark", 1440, 900, True)):
            P.do("alice", "size", width=width, height=height)
            if dark:
                P.do("alice", "dark", dark=True)
            time.sleep(1)
            P.shot("alice", f"alice-asked-{name}")
        P.do("alice", "dark", dark=False)
        P.see("bob", "Sent to alice, from your", ms=20000)
        P.shot("bob", "bob-waits")
        P.fill("alice", "Your reply", "Five at most, it is the team rule.")
        time.sleep(.5)
        P.shot("alice", "alice-writes")
        P.click("alice", "Reply")
        res = m.stdout.readline()
        P.check("bob's agent gets alice's words from its tool", "Five at most" in res, res[:500])
        P.see("bob", "alice answered your", ms=20000)  # (on the project page, at the row of the session that asked)
        time.sleep(1)
        P.shot("alice", "alice-answered")
        P.shot("bob", "bob-answered")
        P.check("the box is gone from alice's session", "is asking you (on behalf of bob)" not in P.text("alice"), P.text("alice")[-500:])
    except S.Step as e:
        P.check("the part ran to its end", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        if m:
            m.kill()
        P.finish()
    return P


if __name__ == "__main__":
    sys.exit(0 if all(ok for _, ok in main().results) else 1)
