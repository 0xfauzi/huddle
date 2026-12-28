#!/usr/bin/env python3
"""Whether robot.py still notices: each fault here is put into a copy of the page's files, and the robot must fail on it.

    python3 tests/e2e/robot_faults.py [NAME]     # without a name: all of them, one after another

A fault the robot no longer finds within a few seeds means that the robot, not Huddle, is broken: this script then fails.
"""
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(HERE, "..", "..", "src", "web")
SEEDS = (41, 42, 43, 44)

# name: (file, what stands there now, what a careless change would make of it)
FAULTS = {
    # what a person wrote is gone once they close the browser
    "draft-not-kept": ("api.js", "keepDraft:(session,text)=>post('/api/drafts',{session,text,page:PAGE9,n:++SAVE9})",
                       "keepDraft:(session,text)=>Promise.resolve({})"),
    # some prompts go to Claude twice
    "sent-twice": ("api.js", "act:(session,action)=>post('/api/act',{session,action})",
                   "act:async(session,action)=>{const r=await post('/api/act',{session,action});if(action.act==='prompt'&&"
                   "action.text.length%3===0)await post('/api/act',{session,action});return r}"),
    # the page passes over something Huddle told it
    "event-lost": ("page.js", "if(L.items.length&&it.seq<=L.items.at(-1).seq)continue;L.items.push(it);",
                   "if(L.items.length&&it.seq<=L.items.at(-1).seq)continue;if(it.seq>12&&it.seq%9===0&&m.items.length<4)continue;"
                   "L.items.push(it);"),
    # a guest's page goes on naming the host as the one who drives
    "driver-stale": ("page.js", "driver=info?(info.driver||host):",
                     "driver=info?(role==='guest'&&turns.length>3?host:info.driver||host):"),
    # "Do not allow" does nothing
    "answer-dead": ("page.js", "async function answer(y,choice){const q=S.req;if(!q)return;",
                    "async function answer(y,choice){const q=S.req;if(!q||!y)return;"),
    # what was typed while a send was on its way is wiped (a real fault of December 2026)
    "box-wiped": ("page.js", "const w=was.trim();return !w?now:", "const w=was.trim();return !w?now:1?'':"),
}


def robot(seed, web):
    """What the robot finds wrong with the page's files in `web` (or as they are), by the acts it had made."""
    env = {k: v for k, v in os.environ.items() if k != "HUDDLE_PAGE_FILES"}
    r = subprocess.run([sys.executable, os.path.join(HERE, "robot.py"), "--seed", str(seed), "--steps", "48"],
                       env={**env, **({"HUDDLE_PAGE_FILES": web} if web else {})}, capture_output=True, text=True)
    lines = r.stdout.splitlines()
    return [l for l in lines if l.startswith("FAIL") and "all true" not in l] if r.returncode else []


def one(name):
    f, a, b = FAULTS[name]
    top = tempfile.mkdtemp(prefix="huddle-robot-fault-")
    web = os.path.join(top, "web")
    shutil.copytree(WEB, web)
    with open(os.path.join(web, f), encoding="utf-8") as h:
        s = h.read()
    if s.count(a) != 1:
        print(f"FAIL: {name}: the line it changes stands {s.count(a)} times in {f}: bring this fault up to date")
        return False
    with open(os.path.join(web, f), "w", encoding="utf-8") as h:
        h.write(s.replace(a, b))
    for seed in SEEDS:
        found = robot(seed, web)
        # only what the fault does counts: the same run without it must be clean
        if found and not robot(seed, None):
            print(f"PASS: {name}: found with seed {seed}: {found[0][:160]}", flush=True)
            shutil.rmtree(top, ignore_errors=True)
            return True
        print(f"      {name}: seed {seed} {'fails without it too' if found else 'does not find it'}", flush=True)
    print(f"FAIL: {name}: the robot does not notice it", flush=True)
    return False


if __name__ == "__main__":
    if sys.argv[1:] == ["--list"]:
        print("\n".join(FAULTS))
        sys.exit(0)
    done = [one(n) for n in (sys.argv[1:] or FAULTS)]
    print(f"{sum(done)}/{len(done)} faults found")
    sys.exit(0 if all(done) else 1)
