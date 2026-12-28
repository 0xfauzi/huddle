"""Huddle restarts once as a person makes or joins a team, and their open page comes back whoever starts the next
Huddle (about 40 seconds).

An agent's hook, or a command typed at that moment, finds no Huddle running and starts one. That Huddle used to find
the page's port still held by the one the restart had started, which waited half a minute for its turn: the page read
"Huddle is starting again" until the person gave up. Here commands ask for Huddle all the time while each of six
people makes a team with their page open.
"""
import os, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S

PEOPLE = ["ann", "ben", "cat", "dan", "eve", "fay"]


def hammer(P, who, stop):
    while not stop.is_set():
        subprocess.run([S.BIN, "team"], env=P.env(who), capture_output=True, stdin=subprocess.DEVNULL, timeout=60)


def main():
    P = S.Part("restart", {w: w + "-pc" for w in PEOPLE})
    raced = 0
    try:
        for w in PEOPLE:
            P.open_huddle(w)
            stop = threading.Event()
            asks = [threading.Thread(target=hammer, args=(P, w, stop), daemon=True) for _ in range(6)]
            for t in asks:
                t.start()
            t0 = time.time()
            P.cli(w, "init", "acme", "--as", w, "--no-setup")
            back = S.until(lambda: "starting again" not in P.text(w) and "acme" in P.text(w), 15)
            took = time.time() - t0
            stop.set()
            for t in asks:
                t.join(60)
            with open(os.path.join(P.hh(w), "daemon.log"), errors="replace") as f:
                log = f.read()
            other = "another daemon" in log
            raced += other
            P.check(f"{w}'s page comes back after the restart ({took:.1f} s{', another Huddle was first' if other else ''})",
                    back, P.text(w)[:400] + "\n" + log[-900:])
        print(f"another Huddle was first in {raced} of {len(PEOPLE)} restarts", flush=True)
    except S.Step as e:
        P.check("the part ran to its end", False, e)
    finally:
        P.finish()
    return P


if __name__ == "__main__":
    sys.exit(0 if all(ok for _, ok in main().results) else 1)
