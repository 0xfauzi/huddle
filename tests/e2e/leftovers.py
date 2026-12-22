"""Stops every daemon a test started, however the test ends: finished, failed, crashed, or told to stop.

    from leftovers import stop_at_exit
    stop_at_exit(D)    # D: the test's own temporary folder, with each HUDDLE_HOME somewhere under it

At exit it asks each daemon whose state is under the folder to stop, then (on Linux) kills what still runs with a
HUDDLE_HOME under it. Nothing else is touched. A SIGKILL of the test itself cannot be caught.
"""
import atexit, os, signal, subprocess, sys

BIN = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "target", "debug", "huddle")


def running(folder):
    """Processes whose HUDDLE_HOME is under `folder` (Linux only; none elsewhere)."""
    found, want = [], f"HUDDLE_HOME={os.path.join(folder, '')}".encode()
    for p in os.listdir("/proc") if os.path.isdir("/proc") else []:
        if p.isdigit() and int(p) != os.getpid():
            try:
                with open(f"/proc/{p}/environ", "rb") as f:
                    if any(e.startswith(want) for e in f.read().split(b"\0")):
                        found.append(int(p))
            except OSError:
                pass
    return found


def stop_all(folder):
    for top, _, files in os.walk(folder):
        if "daemon.lock" in files:
            env = dict(os.environ, HUDDLE_HOME=top, HOME=folder, HUDDLE_NO_SERVICE="1")
            try:
                subprocess.run([BIN, "stop"], env=env, stdin=subprocess.DEVNULL, capture_output=True, timeout=15)
            except (OSError, subprocess.TimeoutExpired):
                pass
    for p in running(folder):
        try:
            os.kill(p, signal.SIGKILL)
        except OSError:
            pass


def stop_at_exit(folder):
    atexit.register(stop_all, folder)
    for s in (signal.SIGTERM, signal.SIGINT, getattr(signal, "SIGHUP", signal.SIGTERM)):
        signal.signal(s, lambda n, _: sys.exit(128 + n))
