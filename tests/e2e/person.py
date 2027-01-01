"""The person at the screen, for end-to-end tests of commands that put up Huddle's window: a stand-in window (the debug
build's `HUDDLE_CONFIRM_BIN`) and a command runner that types the code the command shows into it."""
import os, re, subprocess, threading

# The page's guide (src/web/guide.js) comes over the page once on a computer. In every test but its own
# (page_guide.py) a computer counts as one that has had it: `env.update(GUIDE_SEEN)`. Debug builds only.
GUIDE_SEEN = {"HUDDLE_TEST_GUIDE_SEEN": "1"}


def window(folder):
    """The stand-in window, written into `folder`: waits up to 30 s for an answer, prints it, and is gone."""
    path = os.path.join(folder, "fake-confirm")
    with open(path, "w") as f:
        f.write('#!/bin/sh\nf="$HUDDLE_HOME/confirm-answer"\nprintf "%s" "$HUDDLE_CONFIRM_TEXT" > "$HUDDLE_HOME/window-text"\ni=0\n'
                'while [ ! -f "$f" ] && [ "$i" -lt 300 ]; do sleep 0.1; i=$((i + 1)); done\n'
                '[ -f "$f" ] || exit 0\ncat "$f"\nrm -f "$f"\n')
    os.chmod(path, 0o755)
    return path


def confirming(args, env, timeout, answer=lambda code: f"confirm\n{code}", **popen):
    """Runs a command; when it shows a code, `answer(code)` goes into the window. Returns what the command wrote."""
    p = subprocess.Popen(args, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                         text=True, **popen)
    late = threading.Timer(timeout, p.kill)
    late.start()
    out = ""
    try:
        for line in p.stdout:
            out += line
            if m := re.search(r"(?:type this code into it|[Ee]nter this code(?: to (?:confirm|approve))?): (\w{4})", line):
                f = os.path.join(env["HUDDLE_HOME"], "confirm-answer")
                with open(f + ".part", "w") as w:
                    w.write(answer(m.group(1)))
                os.chmod(f + ".part", 0o666)
                os.replace(f + ".part", f)
    finally:
        late.cancel()
        p.wait()
    return out.strip()
