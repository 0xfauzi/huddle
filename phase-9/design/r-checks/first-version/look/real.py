"""Ten minutes as alice on the real page: This computer and its checks, all well and then broken. Real daemons, the
debug build of /home/user/huddle-p9-page, the page's own files. Pictures into look/real-*.png."""
import json, os, sys, time
sys.path.insert(0, "/home/user/huddle-p9-page/tests/e2e")
os.environ.setdefault("HUDDLE_PAGE_FILES", "/home/user/huddle-p9-page/src/web")
OUT = os.path.dirname(os.path.abspath(__file__))
os.environ["HUDDLE_STORY_SHOTS"] = OUT
import page_story as S

P = S.Part("look", {"alice": "alice-laptop", "bob": "bob-mbp"})


def shot(name, w=1440, h=900, dark=False, full=False):
    P.B("size", "alice", width=w, height=h)
    P.B("dark", "alice", dark=dark)
    time.sleep(0.6)
    P.B("shot", "alice", path=os.path.join(OUT, f"real-{name}.png"), full=full)


def text(name):
    open(os.path.join(OUT, f"real-{name}.txt"), "w").write(P.text("alice"))


try:
    S.team_cli(P, "alice", "bob")
    P.open_huddle("alice")
    P.see("alice", "acme")
    P.click("alice", "Team")
    time.sleep(2)
    shot("team-1440")
    P.click("alice", "This computer")
    P.see("alice", "How Huddle behaves here")
    try:
        P.click("alice", "Connect Claude Code")
        time.sleep(1)
        P.click("alice", "Connect Claude Code")
        P.confirm("alice")
        time.sleep(3)
    except Exception as e:
        print("connect:", e)
    P.see("alice", "Checked", ms=40000)
    text("computer")
    shot("computer-1440")
    shot("computer-1440-dark", dark=True)
    shot("computer-720", w=720)
    shot("computer-400", w=400, h=860)
    P.click("alice", "See every check")
    time.sleep(4)
    text("checks")
    shot("checks-1440-full", full=True)
    P.click("alice", "Network, storage", loose=True)
    time.sleep(2)
    text("more")
    shot("more-1440-full", full=True)
    # break it: bob's computer goes away, and something rewrites Claude Code's settings
    P.cli("bob", "stop", timeout=60)
    sp = os.path.join(P.home("alice"), ".claude", "settings.json")
    try:
        v = json.load(open(sp))
        v.pop("hooks", None)
        json.dump(v, open(sp, "w"))
    except Exception as e:
        print("settings:", e)
    time.sleep(2)
    P.click("alice", "Team")
    time.sleep(2)
    shot("broken-team-1440")
    P.click("alice", "This computer")
    P.click("alice", "Check again")
    time.sleep(6)
    P.see("alice", "Checked", ms=40000)
    text("broken")
    shot("broken-1440")
    shot("broken-1440-full", full=True)
    P.click("alice", "See every check")
    time.sleep(5)
    text("broken-checks")
    shot("broken-checks-full", full=True)
    shot("broken-checks-400-full", w=400, h=860, full=True)
except Exception as e:
    print("STOPPED:", e)
    try:
        shot("failed")
        text("failed")
    except Exception:
        pass
finally:
    P.finish()
    import shutil; shutil.rmtree(S.TOP, ignore_errors=True)
