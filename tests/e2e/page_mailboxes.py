"""The project day when what goes on in it is mailboxes (`huddle listen --as`) and shell sessions (`huddle status
--session`), as two people use it: alice on mbp, bob on xps, each with a HOME and HUDDLE_HOME of their own, real
daemons and a real browser. Uses Part from page_story.py.

    build && clean python3 tests/e2e/page_mailboxes.py

- A project whose only traffic is between mailboxes never says that nothing ran: each mailbox is a row, with whose it
  is, its messages and Write; a message written there is read in the other person's terminal, as from the person.
- A half-written message stays with the one it was written to: another recipient's field is empty, going back finds it.
- Shell sessions stand on the day here and on the teammate's, with the task they report and whether they work.
- A Codex session that cannot go live says what still works, and keeps the technical reason for whoever asks.
- `off`: a mailbox in a folder alice turned off takes nothing. She reads which folder; her agent that it is off; bob, as
  before, only that there is no such session.
- After Huddle is stopped and started, the same rows are there; a shell session that ends says so.
"""
import json, os, re, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
from page_story import Part, team_cli, checkout, until, BIN
from page_messages import Agent

P = Part("mailboxes", {"alice": "mbp", "bob": "xps"})
P.delivers("bob")


def at(who, cwd, *a):
    r = subprocess.run([BIN, *a], env=P.env(who), capture_output=True, text=True, cwd=cwd, timeout=60,
                       stdin=subprocess.DEVNULL)
    return (r.stdout + r.stderr).strip()


def codex(who, cwd, event, **more):
    r = subprocess.run([BIN, "hook", "codex", event], env=P.env(who), capture_output=True, text=True, cwd=cwd, timeout=60,
                       input=json.dumps({"session_id": "thread-1", "cwd": cwd, "hook_event_name": event, **more}))
    return (r.stdout + r.stderr).strip()


SIDE = "document.querySelector('#next')?.innerText||''"


def codex_side(words):
    """Opens alice's Codex session from its row; what stands beside it, once `words` are there."""
    js("alice", "[...document.querySelectorAll('#cv .sess')].find(e=>e.getAttribute('aria-label')==='api-codex').querySelector('.nm9').click()")
    # (a line that says something is being read is hidden in its first moment: `.soon9`)
    here = lambda t: words in t and "Reading what Huddle says" not in t and not js("alice", "!!document.querySelector('.soon9')") and t
    return until(lambda: here(js("alice", SIDE)), 15) or js("alice", SIDE)


def plain(t):
    return "/" not in t and "socket" not in t and "orward mode" not in t


def js(who, code):
    return P.do(who, "eval", js=code)


def row(who, name):
    """What a row of the day says, or None."""
    return js(who, "(()=>{const s=[...document.querySelectorAll('#cv .sess')].find(e=>e.getAttribute('aria-label')===%r);"
                   "return s?s.innerText.replace(/\\s+/g,' '):null})()" % name)


def waits_row(who, name, *words, limit=15):
    ok = until(lambda: (lambda t: t is not None and all(w in t for w in words) and t)(row(who, name)), limit)
    return ok or row(who, name)


def project(who):
    until(lambda: js(who, "!!document.querySelector('[data-z=project]')"), 20)
    js(who, "document.querySelector('[data-z=project]').click()")


def write(who, name):
    """Write at the row's end, or the row's name while a field stands there: the field opens beside the day."""
    js(who, "([...document.querySelectorAll('#cv .sess')].find(e=>e.getAttribute('aria-label')===%r)"
            "?.querySelector('.en .en9a button')||[...document.querySelectorAll('#cv .sess')].find(e=>e.getAttribute('aria-label')===%r)"
            ".querySelector('.nm9')).click()" % (name, name))
    until(lambda: js(who, "document.querySelector('#side .talk')?.getAttribute('aria-label')") == f"Messages with {name}", 5)


field = "document.querySelector('#wmsg').value"


def typed(who, text):
    js(who, "(()=>{const t=document.querySelector('#wmsg');t.value=%r;t.dispatchEvent(new Event('input'))})()" % text)


def body():
    team_cli(P)
    A, B = checkout(P, "alice"), checkout(P, "bob")
    P.cli("alice", "project", "create", "api", "--repo", "acme/api")
    P.in_terminal("alice", "project", "add", "api", "bob")
    until(lambda: "api" in P.cli("bob", "project"), 20)
    P.open_huddle("alice")
    project("alice")
    until(lambda: "Nothing ran" in P.text("alice"), 10)
    P.check("with nothing there, the day says so", "Nothing ran in api today" in P.text("alice"), P.text("alice"))

    at("alice", A, "listen", "--as", "inbox", "--wait", "0")
    at("bob", B, "listen", "--as", "review", "--wait", "0")
    at("bob", B, "listen", "--as", "docs", "--wait", "0")
    at("bob", B, "send", "alice/inbox", "--from", "bob/review", "Is the retry safe to merge?")
    at("alice", A, "listen", "--as", "inbox", "--wait", "0")
    r = waits_row("alice", "review", "terminal mailbox", "1 message", "Write")
    P.check("bob's mailbox is a row: whose it is, its message, Write",
            r and "bob\u2019s terminal mailbox" in r and "1 message" in r and "Write" in r, r)
    r = waits_row("alice", "inbox", "Your terminal mailbox", "1 message")
    P.check("alice's own mailbox too", r and "Your terminal mailbox" in r and "acme/api" in r, r)
    t = P.text("alice")
    P.check("and nothing says that nothing ran", "Nothing ran" not in t, t)
    P.check("no mailbox is said to run, or offered to join", "Running now" not in t and "Join" not in t, t)
    P.shot("alice", "boxes")

    write("alice", "review")
    typed("alice", "Half a thought for review")
    write("alice", "docs")
    P.check("another mailbox's field is empty", js("alice", field) == "", js("alice", field))
    typed("alice", "For docs only")
    write("alice", "review")
    P.check("going back finds the words", js("alice", field) == "Half a thought for review", js("alice", field))
    P.shot("alice", "write")
    # typed by hand while the day is drawn again under it: what is sent is what the field says
    js("alice", "document.querySelector('#wmsg').focus()")
    js("alice", "HUD.core?.redraw?.()")
    time.sleep(0.5)
    typed("alice", "Yes, merge it.")
    js("alice", "document.querySelector('#wsend').click()")
    P.check("the field empties once it went", until(lambda: js("alice", field) == "", 10), js("alice", "document.querySelector('#side').innerText"))
    got = until(lambda: (lambda o: "Yes, merge it." in o and o)(at("bob", B, "listen", "--as", "review", "--wait", "0")), 20)
    P.check("bob reads it in the terminal, from alice, and nothing of the draft", got and "alice" in got
            and "Half a thought" not in got, got)
    write("alice", "docs")
    P.check("what was sent to one leaves the other's words", js("alice", field) == "For docs only", js("alice", field))
    typed("alice", "")
    js("alice", "document.querySelector('#shut').click()")

    # the panel that writes to a person keeps each one's words too
    def person(text=None):
        js("alice", "HUD.screens.write.toPerson('bob','api','')")
        until(lambda: js("alice", "!!document.querySelector('#wtext9')"), 5)
    person()
    js("alice", "(()=>{const t=document.querySelector('#wtext9');t.value='Only for bob';t.dispatchEvent(new Event('input'))})()")
    js("alice", "HUD.screens.write.open({where:'project',proj:'api',how:'person:bob'})")
    v = until(lambda: js("alice", "document.querySelector('#wtext9')?.value") == "", 5)
    P.check("Write to bob's agents does not hold what was written to bob", v, js("alice", "document.querySelector('#wtext9')?.value"))
    person()
    v = until(lambda: js("alice", "document.querySelector('#wtext9')?.value") == "Only for bob", 5)
    P.check("and Write to bob has it again", v, js("alice", "document.querySelector('#wtext9')?.value"))
    js("alice", "(()=>{const t=document.querySelector('#wtext9');t.value='';t.dispatchEvent(new Event('input'));HUD.screens.write.close()})()")
    P.open_huddle("alice")
    project("alice")

    # shell sessions, on both people's days
    at("bob", B, "status", "--session", "cloud", "--state", "busy", "Reviewing the retry change")
    at("alice", A, "status", "--session", "build", "--state", "busy", "Writing the retry change")
    r = waits_row("alice", "cloud", "Reviewing the retry change")
    P.check("bob's shell session is on alice's day, with its task, working",
            r and "Reviewing the retry change" in r and "Shell session on bob\u2019s computer" in r, r)
    r = waits_row("alice", "build", "Writing the retry change", "Working")
    P.check("alice's own too", r and "Writing the retry change" in r and "Working" in r, r)
    P.shot("alice", "shells")
    at("bob", B, "status", "--session", "cloud", "--state", "idle")
    r = waits_row("alice", "cloud", "Last worked at")
    P.check("idle, it says when it last worked, no longer what it does", r and "Last worked at" in r and "Reviewing" not in r, r)
    P.open_huddle("bob")
    project("bob")
    r = waits_row("bob", "build", "Writing the retry change")
    P.check("and bob sees alice's", r and "Writing the retry change" in r and "bob" not in r.split("Shell session")[0], r)

    a = Agent(P, "bob", B)
    a.prompt("Make the retry safe")
    r = waits_row("alice", "api-claude", "Claude Code on bob\u2019s computer", limit=15)
    P.check("an agent's session stands beside them, not ended", r and "Claude Code on bob\u2019s computer" in r and re.search(r"Running now|Idle|Working", r) and "nded" not in r, r)
    # a Codex session that runs, in a build with nothing for Huddle to run it live through: what can be done with it
    codex("alice", A, "session-start", source="startup")
    codex("alice", A, "user-prompt-submit", prompt="Read the retry code")
    codex("alice", A, "stop", last_assistant_message="Read it.")
    until(lambda: row("alice", "api-codex"), 15)
    js("alice", "HUD.nav.place('computer')")
    until(lambda: "Not found here" in P.text("alice"), 15)
    P.click("alice", "other agent", loose=True)  # folded: the names open as chips
    v = until(lambda: (lambda t: "Cursor" in t and t)(P.text("alice")), 15) or P.text("alice")
    missing = v.partition("Not found here:")[2].partition("\n")[0]
    P.check("an agent whose sessions reach Huddle is not said to be missing here", "Cursor" in missing and "Codex" not in missing, v)
    P.open_huddle("alice")
    project("alice")
    until(lambda: row("alice", "api-codex"), 15)
    t = codex_side("Let bob watch")
    P.check("a Codex session that runs: how to let bob into it, no path, no jargon", "Let bob watch" in t and plain(t), t)
    P.open_huddle("alice")
    project("alice")
    until(lambda: row("alice", "cloud"), 15)
    t = [row("alice", n) for n in ("cloud", "build")]
    P.check("nobody is offered to join or host a shell session", not [x for x in t if "join" in x or "Host" in x], t)
    P.shot("alice", "all")

    P.cli("alice", "stop")
    P.cli("alice", "who")
    until(lambda: row("alice", "review") and row("alice", "cloud"), 30)
    r = [row("alice", n) for n in ("review", "docs", "inbox", "cloud", "build")]
    P.check("after Huddle starts again, the same rows", all(r), r)
    # not running any more: why it cannot go live in plain words; what is behind it is one press away
    t = codex_side("read its turns")
    P.check("a Codex session that does not run: what still works, no path, no jargon", "You can still read its turns" in t
            and plain(t), t)
    P.shot("alice", "codex")
    js("alice", "[...document.querySelectorAll('#next button')].find(b=>b.textContent==='The technical reason')?.click()")
    t = until(lambda: (lambda t: "socket" in t and t)(js("alice", SIDE)), 5)
    P.check("and the technical reason when asked", t and "socket" in t, js("alice", SIDE))
    P.shot("alice", "codex-why")
    P.open_huddle("alice")
    project("alice")
    P.cli("bob", "stop")
    P.cli("bob", "who")
    r = waits_row("alice", "review", "terminal mailbox", "Write", limit=30)
    P.check("and after bob's does", r and "Write" in r and "away" not in r, r)
    at("bob", B, "status", "--session", "cloud", "--state", "end")
    r = waits_row("alice", "cloud", "Ended")
    P.check("a shell session that ends says so", r and "Ended" in r, r)
    P.shot("alice", "after")
    a.close()


def off():
    team_cli(P)
    A, B = checkout(P, "alice"), checkout(P, "bob")
    P.cli("alice", "project", "create", "api", "--repo", "acme/api")
    P.in_terminal("alice", "project", "add", "api", "bob")
    until(lambda: "api" in P.cli("bob", "project"), 20)
    at("alice", A, "listen", "--as", "notes", "--wait", "0")
    until(lambda: "notes" in P.cli("bob", "who"), 20)
    at("alice", A, "send", "alice", "--from", "alice/notes", "The notes are in.")
    at("alice", A, "folder", A, "off")
    home = os.path.dirname(os.path.dirname(A))
    for to in ("notes", "alice/notes", "alice/notes@mbp"):
        r = until(lambda: (lambda t: t if "notes" in t else None)(at("alice", home, "send", to, "Ready?")), 15) or ""
        P.check(f"alice, to {to}: which folder is off", "its folder, ~/code/api, is off for Huddle" in r, r)
    r = at("alice", home, "send", "alice/nobody", "Ready?")
    P.check("a name nobody has: no session called so", "no session called" in r, r)
    r = at("bob", B, "send", "alice/notes", "Ready?")
    P.check("bob is told no folder, and not that one is off", "code/api" not in r and " off" not in r and "no session called" in r, r)


try:
    off() if "off" in sys.argv else body()
finally:
    P.finish()
sys.exit(0 if P.results and all(ok for _, ok in P.results) else 1)
