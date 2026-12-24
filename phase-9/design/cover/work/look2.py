# Opens the present page against two real daemons, makes a project, and shoots the project day and "This week".
import os, sys, json
sys.path.insert(0, "/home/user/huddle-p9-page/tests/e2e")
os.environ["HUDDLE_STORY_SHOTS"] = "$SCRATCH/p9/par/design/cover/work/look2"
import page_story as S
P = S.Part("cover", {"alice": "mbp", "bob": "xps"})
try:
    S.team_cli(P)
    P.cli("alice", "setup", "--no-service")
    print(P.cli("alice", "project", "create", "api", "--repo", "acme/api"))
    P.open_huddle("alice")
    P.see("alice", "acme")
    P.shot("alice", "team")
    print(P.do("alice","eval",js="location.href"))
    P.click("alice", "Project")
    import time; time.sleep(2)
    P.shot("alice", "project")
    try:
        P.click("alice", "This week"); time.sleep(2); P.shot("alice", "week")
    except Exception as e: print("week", e)
    for w in (720, 400):
        P.do("alice", "eval", js=f"1")
finally:
    P.finish()
