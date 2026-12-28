"""Approving with the one who knows, the handed way, as two people (under a minute once Claude Code answers).

Runs in a lab of two lasting Huddles (alice, bob; project web; real Claude Code), given P, shot and the window files:
`lab x "$(cat tests/e2e/approve.py)"`. bob hosts a live session, lets alice drive and lets her answer its deletes,
commits and pushes (Huddle's window); alice's prompt makes Claude ask for a commit; alice sees it in black with the
prompt it came from, bob sees who answers it; alice denies it with a word and Claude is told; bob takes it back.
"""
import os, time

def check(what, ok, got=""):
    print(("PASS: " if ok else "FAIL: ") + what + ("" if ok else f"\n{str(got)[-600:]}"))

P.open_huddle("bob"); P.open_huddle("alice"); time.sleep(2)
P.click("bob", "Start a session"); P.click("bob", "a folder")
P.fill("bob", "Another folder, as its full path", os.path.join(P.home("bob"), "code", "web"))
P.click("bob", "Check it"); time.sleep(1); P.click("bob", "Start in ~/code/web"); P.confirm("bob")
P.see("bob", "You drive", ms=40000)
P.in_terminal("bob", "grant", "--project", "web", "alice", "watch-full", "--for", "1h")
P.in_terminal("bob", "grant", "--project", "web", "alice", "drive", "--for", "1h"); time.sleep(3)
P.click("alice", "Join", ms=30000); P.click("alice", "Open", ms=30000); P.click("bob", "Open", ms=30000)
P.click("bob", "Let drive", ms=30000); P.confirm("bob"); P.click("alice", "Take it", ms=30000); P.see("alice", "Send to Claude", ms=30000)
P.click("bob", "Let alice answer deletes, commits and pushes", ms=30000)
w = P.confirm("bob")
check("the window names the kinds of command and that it ends with the session", "deletes, commits and pushes" in w and "until it ends" in w, w)
P.see("bob", "Take it back", ms=20000)
P.fill("alice", "What should Claude do?", "Run exactly this one Bash command and nothing else: git commit --allow-empty -m 'empty'")
P.click("alice", "Send to Claude")
P.see("alice", "Open the window", ms=90000); time.sleep(1)
a, b = P.text("alice"), P.text("bob")
check("alice reads it in black, with the prompt it came from", "wants to run, in your turn" in a and "Asked for:" in a, a)
check("bob reads who answers it, and can still deny", "alice answers this one. Claude waits." in b and "Allow once" not in b, b)
shot("alice", "approve-asked"); shot("bob", "approve-asked")
P.fill("alice", "A word for bob", "not on main"); P.click("alice", "Deny")
P.see("bob", "Claude finished", ms=60000)
check("the request is gone from both pages", "Open the window" not in P.text("alice") and "answers this one" not in P.text("bob"))
P.click("bob", "Take it back", ms=10000); time.sleep(2)
check("taking it back is at once", "Let alice answer deletes" in P.text("bob"), P.text("bob"))
for who in ("alice", "bob"):
    log = open(os.path.join(P.hh(who), "daemon.log")).read()
    check(f"{who}'s log has no panic and no prompt text", "panicked" not in log and "Run exactly" not in log, log)
