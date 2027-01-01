"""One person on two computers: what became of what she wrote is the same on both (docs/page.md, "Written on another
computer of one's own"). alice on mbp and air, bob on xps, each with a HOME and HUDDLE_HOME of their own, real daemons
and a real browser. Uses Part from page_story.py.

    cargo build && NODE_PATH=$(npm root -g) python3 tests/e2e/page_two_of_mine.py [--keep]

- What alice writes to bob on mbp says on air too how far it went: on his computer, then seen, then answered.
- With mbp off, bob sees what she wrote there: air says so at once, and mbp once it is back, with the time he saw it.
- With air off, bob answers: air says so once it is back.
- What bob wrote and she saw on air is seen on mbp, at the same time.
With HUDDLE_BIN_ALICE2 or HUDDLE_BIN_BOB (another build, an older Huddle) only what still holds with one is checked.
"""
import os, re, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from page_story import BIN, Part, team_cli, checkout, until
from page_messages import api

P = Part("two", {"alice": "mbp", "alice2": "air", "bob": "xps"})
OLD = [w for w in P.people if P.bins[w] != BIN]
ON = {"alice": "mbp", "alice2": "air"}


def rows(who, person="bob"):
    return (api(P, who, f"writeBetween('{person}')") or {}).get("messages") or []


def row(who, words, person="bob"):
    return next((m for m in rows(who, person) if words in m["text"]), {})


def line(who, words):
    """What the page says under the message with `words`, on the person's place."""
    return P.do(who, "eval", js="[...document.querySelectorAll('ol.mx9 li')].find(l=>l.innerText.includes(%r))?.querySelector('.mx9w')?.innerText||''" % words)


def says(who, words, what, secs=20):
    return until(lambda: (lambda t: t if re.search(what, t) else None)(line(who, words) or ""), secs)


def write(who, words):
    r = api(P, who, "writeSend([{kind:'page',person:'bob'}],%r,{})" % words)
    return r["ids"][0]


def opened(who):
    P.do(who, "eval", js="HUD.nav.place('team',{person:'bob'});1")
    P.do(who, "eval", js="(()=>{document.hasFocus=()=>false;return 1})()")  # (nothing is seen by being in view here)


def linked(who, other, on=True):
    return until(lambda: any(c.get("machine") == ON.get(other, "xps") and c.get("online") == on for p in (api(P, who, "writeTo()") or {}).get("people", []) for c in p.get("computers", [])), 40)


def body():
    team_cli(P)
    ticket = re.search(r"(hd1-\S+)", P.in_terminal("alice", "invite", "--me")).group(1)
    out = P.cli("alice2", "join", ticket, "--as", "alice", "--no-setup")
    P.check("alice's second computer is in the team", until(lambda: "air" in P.cli("bob", "team"), 40), out)
    for w in P.people:
        P.open_huddle(w)
    for w in ON:
        opened(w)
    linked("alice2", "bob"), linked("alice", "bob")

    write("alice", "The parser is ready to look at.")
    t = says("alice2", "parser is ready", r"n bob.s (machine|computer|dashboard|Huddle page) (since|at)")
    P.check("written on mbp, air says it is on bob's computer", t or OLD, line("alice2", "parser is ready"))
    m = row("bob", "parser is ready", "alice")
    api(P, "bob", f"seen('{m['id']}')")
    P.check("bob sees it: mbp says so", says("alice", "parser is ready", "bob saw it at"), line("alice", "parser is ready"))
    t = says("alice2", "parser is ready", "bob saw it at")
    P.check("... and air", t or "alice2" in OLD, line("alice2", "parser is ready"))
    P.check("... at the same time", OLD or t == line("alice", "parser is ready"), t)

    # mbp off: bob's computer tells air itself
    m2 = write("alice", "Lunch at one?")
    until(lambda: row("alice2", "Lunch"), 20)
    P.cli("alice", "stop")
    until(lambda: row("bob", "Lunch", "alice"), 20)
    api(P, "bob", f"seen('{m2}')")
    P.check("mbp off, bob sees what was written there: air says so", says("alice2", "Lunch", "bob saw it at") or OLD, line("alice2", "Lunch"))
    # what bob writes meanwhile is seen on air
    api(P, "bob", "writeSend([{kind:'page',person:'alice'}],'The staging copy is up.',{})")
    b = until(lambda: row("alice2", "staging copy"), 30) or {}
    api(P, "alice2", f"seen('{b.get('id')}')")
    seen = until(lambda: row("alice2", "staging copy").get("seen_at"), 10)
    time.sleep(2)
    P.open_huddle("alice")
    opened("alice")
    P.check("mbp back: it says that bob saw it", says("alice", "Lunch", "bob saw it at", 40), line("alice", "Lunch"))
    s = until(lambda: row("alice", "staging copy").get("seen_at"), 40)
    P.check("... and what she saw on air is seen on mbp, at the time she saw it", s and (OLD or s == seen), [s, seen])

    # air off: bob answers; air says so once back
    m3 = write("alice", "Can you review the lexer?")
    until(lambda: row("bob", "lexer", "alice"), 20)
    P.cli("alice2", "stop")
    api(P, "bob", f"writeSend([],'Yes, after lunch.',{{reply:'{m3}'}})")
    P.check("bob answers: mbp says so", says("alice", "review the lexer", "bob answered at"), line("alice", "review the lexer"))
    P.open_huddle("alice2")
    opened("alice2")
    P.check("air back: it says so too", says("alice2", "review the lexer", "bob answered at", 40) or "alice2" in OLD, line("alice2", "review the lexer"))
    P.shot("alice2", "air")
    P.shot("alice", "mbp")


try:
    body()
    if "--keep" in sys.argv:
        input("kept; press Enter to end\n")
finally:
    P.finish()
sys.exit(0 if P.results and all(ok for _, ok in P.results) else 1)
