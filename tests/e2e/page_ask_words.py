"""Asked to join before the words were compared (about 90 seconds a width): bob asks to join alice's live session; she
has never compared words with him. Her ask on the project day says so from the start and offers to compare them there;
once they match it offers to let bob watch it; bob joins. At every step, every button of the ask is checked with
elementFromPoint (nothing lies over it) and the ask is checked against the hours and New session, both above it.

    python3 tests/e2e/page_ask_words.py [1440|720 ...]     both widths by default
"""
import json, os, re, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S
from page_story import Step, until, checkout

HIT = """(()=>{const asks=[...document.querySelectorAll('#cv .en')].filter(e=>/asks to join/.test(e.textContent)),out=[];
for(const en of asks)for(const b of en.querySelectorAll('button')){if(!b.offsetParent)continue;b.scrollIntoView({block:'center'});
 const r=b.getBoundingClientRect(),t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
 out.push({b:b.textContent.trim(),ok:!!t&&(t===b||b.contains(t)),on:t?t.tagName.toLowerCase()+'#'+(t.id||'')+'.'+String(t.className).split(' ')[0]:null})}
const en=asks[0],c=en?.getBoundingClientRect(),zr=document.querySelector('#cv .zr9')?.getBoundingClientRect(),ns=document.getElementById('newsess')?.getBoundingClientRect();
return{asks:asks.length,buttons:out,overHours:!!(c&&zr&&c.top<zr.bottom-1&&zr.left<c.right&&c.left<zr.right),
 overNewSession:!ns||!!(c&&c.top<ns.bottom-1&&c.bottom>ns.top+1),wide:document.documentElement.scrollWidth<=innerWidth}})()"""


def ev(P, who, js):
    return P.B("eval", who, js=js).get("value")


def check(P, step, want):
    time.sleep(0.6)  # what a press moved has come to its place (240 ms)
    got = ev(P, "alice", HIT)
    P.shot("alice", f"askwords-{step}")
    names = [b["b"] for b in got["buttons"]]
    bad = [b for b in got["buttons"] if not b["ok"]]
    if got["asks"] != 1 or bad or got["overHours"] or got["overNewSession"] or not got["wide"]:
        raise Step(f"{step}: the ask cannot be pressed or overlaps: {json.dumps(got)}")
    if names[:len(want)] != want:
        raise Step(f"{step}: the ask's buttons are {names}, wanted {want} first")
    print(f"  {step}: {names}, nothing over them", flush=True)


def run(width):
    P = S.Part(f"askwords{width}", {"alice": "mbp", "bob": "xps"})
    try:
        # the team, without comparing words (team_cli without its verify)
        link = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json"))["link"]
        P.cli("bob", "join", link, "--as", "bob", "--no-setup")
        until(lambda: re.search(r"direct \d|relay \d", P.cli("alice", "team").split("  bob ", 1)[-1][:200]), 30)
        P.cli("alice", "setup", "--no-service")
        code = checkout(P, "alice")
        P.cli("alice", "project", "create", "api", "--repo", "acme/api")
        P.cli("alice", "project", "add", "api", "bob")
        if not until(lambda: "api" in P.cli("bob", "project"), 30):
            raise Step("bob is not in api")
        P.open_huddle("alice", width=width)
        P.click("alice", "Start a session", ms=30000)
        P.click("alice", "a folder")
        P.fill("alice", "Another folder, as its full path", code)
        P.click("alice", "Check it")
        P.click("alice", "Start in ~/code/api")
        P.confirm("alice")
        P.see("alice", "You drive", ms=60000)
        P.open_huddle("bob", width=width)
        P.click("bob", "Project")
        P.see("bob", "Ask to join", ms=30000)
        if "No two people changed one same file today" in P.text("bob"):
            raise Step("bob's day says no two people changed one same file, with only alice's session in it")
        P.click("bob", "Ask to join", ms=30000)
        P.see("alice", "bob asks to join", ms=30000)
        if not until(lambda: ev(P, "alice", HIT)["asks"] == 1, 30):
            raise Step("the ask never stood at the session's row on alice's day")
        offers = ev(P, "alice", "[...document.querySelectorAll('button')].filter(b=>b.offsetParent&&/^Let bob (?:watch it|join)$/.test(b.textContent.trim())).length")
        if offers:
            raise Step("before the words were compared, the page offers Let bob join (refused when pressed)")
        check(P, "1-first", ["Compare words with bob"])
        P.click("alice", "Compare words with bob")
        P.see("alice", "They all match", ms=20000)
        check(P, "2-words", ["They all match", "They do not", "Later"])
        P.click("alice", "They all match")
        P.confirm("alice")
        P.see("alice", "Let bob join", ms=30000)
        check(P, "3-let-in", ["Let bob join", "Not now"])
        # the ask stays until it is answered: through a reload of the page and a visit to Team
        P.open_huddle("alice", width=width)
        P.click("alice", "Project")
        if not until(lambda: ev(P, "alice", HIT)["asks"] == 1, 30):
            raise Step("after the words were compared and the page reloaded, bob's ask is gone from the day")
        P.click("alice", "Team")
        time.sleep(1.5)
        P.click("alice", "Project")
        if not until(lambda: ev(P, "alice", HIT)["asks"] == 1, 30):
            raise Step("after a visit to Team, bob's ask is gone from the day")
        check(P, "4-back", ["Let bob join", "Not now", "Answer"])
        # Answer opens the writing to bob, the ask still there behind it
        P.click("alice", "Answer")
        P.see("alice", "It comes from you", ms=15000)
        P.shot("alice", "askwords-5-answer")
        # the writing panel stands where the right column was; closed without sending, the ask is back
        P.click("alice", "Close")
        if not until(lambda: ev(P, "alice", HIT)["asks"] == 1, 20):
            raise Step("after Answer and Close, bob's ask is gone from the day")
        P.click("alice", "Let bob join")
        P.confirm("alice")
        P.click("bob", "Join", ms=30000)
        if "into the window" in P.text("bob"):
            P.confirm("bob")
        # in: the session itself (1440 goes there), or the day saying so (at 720 the day stays, with the write panel)
        if not until(lambda: re.search(r"\bLeave\b|You are in it", P.text("bob")), 30):
            P.shot("bob", "askwords-join")
            raise Step("bob is not in after Join:\n" + P.text("bob")[:1500])
        P.see("alice", "bob can suggest", ms=30000)
        print(f"{width}: bob is in", flush=True)
        # after joining from the project page: Suggest, then Ask to drive, each seen on alice's side
        if "Leave" not in P.text("bob"):
            P.click("bob", "Open")
        P.see("bob", "Leave", ms=30000)
        if not until(lambda: ev(P, "bob", "!!document.getElementById('msg')"), 20):
            raise Step("bob's session has no field to suggest in:\n" + P.text("bob")[:1200])
        ev(P, "bob", "(()=>{const t=document.getElementById('msg');t.focus();t.value='Run the slow test first';t.dispatchEvent(new Event('input',{bubbles:true}))})()")
        P.click("bob", "Suggest to alice")
        P.see("alice", "Run the slow test first", ms=30000)
        P.click("bob", "Ask alice to let you drive")
        P.shot("bob", "askwords-6-asked-drive")
        until(lambda: re.search(r"asks to drive|wants to drive|bob asks", P.text("alice")), 30)
        P.shot("alice", "askwords-6-alice")
        print(f"  {width}: Suggest seen by alice; Ask to drive:", re.findall(r"[^\n]*drive[^\n]*", P.text("alice"))[:3], flush=True)
    finally:
        P.finish()


if __name__ == "__main__":
    for w in [int(x) for x in sys.argv[1:]] or [1440, 720]:
        run(w)
    print("ask with words not compared: fine")
