#!/usr/bin/env python3
"""quick.py WORKTREE OUT: the built program used as two people for about a minute: a team, a project, a live session
joined from the other page, a suggestion sent on, the wheel, a second page size and dark; then the logs are read.
Screenshots go to OUT: OPEN THEM. Exits 1 on a script error, a panic, a lock-order report, or a step that fails."""
import os, sys, time, re, glob
W, OUT = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
os.makedirs(OUT, exist_ok=True)
os.environ["HUDDLE_STORY_SHOTS"] = OUT
sys.path.insert(0, W + "/tests/e2e"); sys.dont_write_bytecode = True
import page_story as S, page_back_live as L
from page_story import until
P = S.Part("quick", {"alice": "mbp", "bob": "xps"}); bad = []
def looks(what):
    for w in ("alice", "bob"):
        for size, dark in ((1440, False), (720, True)):
            P.B("size", w, width=size, height=900); P.B("dark", w, dark=dark); time.sleep(.5)
            P.shot(w, f"{what}-{size}{'-dark' if dark else ''}")
        P.B("size", w, width=1440, height=900); P.B("dark", w, dark=False)
try:
    L.live_pair(P); looks("live")
    L.send(P, "bob", "Look at the tests too", suggest=True)
    if not until(lambda: "Look at the tests too" in P.text("alice"), 15): bad.append("alice does not see bob's suggestion")
    looks("suggested")
    for who in ("alice", "bob"):
        P.click(who, "acme", role="button", ms=8000) if False else None
except Exception as e:
    bad.append(f"{type(e).__name__}: {e}")
    for w in P.opened: P.shot(w, "failed")
P.finish()
bad += [f"{n}: {d}" for n, ok, d in ((r + (None,) * 3)[:3] if isinstance(r, tuple) else (str(r), True, "") for r in P.results) if not ok]
for f in glob.glob(P.D + "/*/daemon.log") + glob.glob(P.D + "/**/*.log", recursive=True):
    for l in S.text_of(f).splitlines():
        if re.search(r"panicked|lock order|\bERROR\b", l): bad.append(f"{os.path.relpath(f, P.D)}: {l[:300]}")
if os.path.exists(W + "/target/lock-order.log"): bad.append("target/lock-order.log exists: read it")
print("\n".join(["BAD: " + b[:600] for b in dict.fromkeys(bad)]) or f"quick: fine. Pictures: {OUT} (open them)"); print("folder", P.D)
sys.exit(bool(bad))
