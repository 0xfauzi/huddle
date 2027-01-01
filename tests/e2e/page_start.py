"""The first minutes, in the page, against real daemons (start.js): see page_story.py for how a part runs.

    cargo build && python3 tests/e2e/page_start.py [part ...]

- first: alice has Claude Code and Codex, and no other agent. She starts acme with a relay on her computer, picking
  one of the addresses Huddle found on it; the agents found come first and are included, the others are one line,
  and the button to connect them is on the first screen. She connects them; bob joins by the link while her page is
  open, and comes in on it in his colour, the same colour as on bob's page and on Team; bob's page draws the team
  from the moment each joined.
- relay: alice starts acme on her own server, a real `huddle relay serve` that serves another team: the page says
  it answered and shows acme's key; once the server serves that key too, acme starts on it.
- states: a name taken, a link with a space inside, an old link, four words (and a name taken by them), a message on
  the joined screen, a computer already in a team with someone, '!!!' as a name, everyone offline.
- second: bob's other computer joins with four words from `huddle invite --me`: the page asks the computer that made
  them while reading (nothing is used) and draws the own-computer form: bob's name fixed, this computer's name in
  the team, which he changes, and Join as bob; the team then has that computer under bob. Bob is the second to join
  acme, so it is drawn in his orange from the moment the words are read, never in the first screen's blue (alice's
  would hide the difference). The name field on its strand has the strand for its line, focused or not.
- third: carol is the third to join. Four words written with spaces, pasted where her name is typed, are opened, and the
  name she had typed stays; a name of four words is no invitation. The link's computers say how many joined before her,
  so her strand is in her own colour before she joins. At 720 px the team stands beside the form, whole in the window.
- twowin: two windows of the page on one computer; a team started in one is told as started in the other. Where the
  browser does not let the page copy the link, the link stands whole and selected, and the button says what to press.
- nowindow: a workspace (`huddle up`, no screen, no name known), opened from its launch page by pasting the whole
  address `huddle page` printed: the page says before anything that Huddle's window cannot open there; with no name
  typed it says where to type one and goes there; the agents `huddle up` connected are not asked for again, and the
  team starts. A reload through the forwarded port brings the same page back.
- morning: a team named "friends" (a name that ends in s) starts on a relay on alice's computer, and bob joins. Every
  sentence says "friends’", never "friends’s". alice asks for words for another computer of hers on the page:
  the window says what they do in plain words and that the code stands on the page. Then alice's computer is off and
  bob's computer starts again in the morning: bob's Team says this computer cannot reach friends’ relay and that it
  runs on alice's mbp, which is off, in sentences that begin with a capital and nowhere else.
- again: alice's live session with bob in it (page_back_live.py's). F5 on her page brings the same page back, on the
  same session, with her unsent words, and no browser question; she still acts in it. Her page's address in a second
  tab opens no page and says what to do; neither page loses anything.
- late: a page is reloaded several times in a row, and the request of an earlier reload, which the browser gave up, is
  read after the last one's: the tab's page still comes back, and does not say that it closed.
"""
import json, os, re, subprocess, sys, threading, time, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S
from page_story import Part, Step, until, T0

# The colour each name's strand is drawn in, as the browser resolves it, on the screen shown and on every screen
# (page.js's colours for projects and sessions).
COLOURS = ("(()=>{const o={},t=document.createElement('i');document.body.append(t);"
           "for(const n of NAMES){t.style.color=HUD.draw.col(n);const a=getComputedStyle(t).color;"
           "t.style.color=HUD.core.col(n);o[n]=[a,getComputedStyle(t).color]}t.remove();return o})()")


# Text of the drawing that a strand runs through: the strands' points against the text's boxes.
ON_STRAND = ("(()=>{const T=[];const w=document.createTreeWalker(document.querySelector('#sdraw'),NodeFilter.SHOW_TEXT);let n;"
             "while(n=w.nextNode()){if(!n.textContent.trim())continue;const r=document.createRange();r.selectNodeContents(n);"
             "for(const b of r.getClientRects())T.push([n.textContent.trim().slice(0,30),b])}const hit=new Set();"
             "for(const p of document.querySelectorAll('#sdraw svg path')){const s=getComputedStyle(p);if(s.stroke==='none'||"
             "s.stroke===getComputedStyle(document.body).backgroundColor)continue;const m=p.getScreenCTM(),L=p.getTotalLength();"
             "for(let i=0;i<=L;i+=4){const q=p.getPointAtLength(i),x=m.a*q.x+m.c*q.y+m.e,y=m.b*q.x+m.d*q.y+m.f;"
             "for(const[t,b]of T)if(x>b.left&&x<b.right&&y>b.top+2&&y<b.bottom-2)hit.add(t)}}return[...hit]})()")


# The joiner's marks while joining: the strand, its end ring, the field's line (colour and width), against --p1 and --ink.
JOINER = r"""(()=>{const c=v=>{const t=document.createElement('i');t.style.color=v;document.body.append(t);const k=getComputedStyle(t).color;t.remove();return k};
const p=[...document.querySelectorAll('#sdraw svg path')].find(p=>parseFloat(getComputedStyle(p).strokeWidth)>=8),r=document.querySelector('#sdraw svg circle.tm-ring'),
f=document.querySelector('[aria-label="Invitation, team link or four words"]');f.focus();const sh=getComputedStyle(f).boxShadow;
return {strand:p&&getComputedStyle(p).stroke,ring:r&&getComputedStyle(r).stroke,line:[(sh.match(/rgba?\([^)]*\)/)||[''])[0],Math.abs(parseFloat((sh.match(/0px (-?[\d.]+)px/)||[0,0])[1]))+'px'],
p0:c('var(--p0)'),p1:c('var(--p1)'),ink:c('var(--ink)')}})()"""
# Once in: your strand, its pin and the touch, against your colour.
CAME = ("(()=>{const c=v=>{const t=document.createElement('i');t.style.color=v;document.body.append(t);const k=getComputedStyle(t).color;t.remove();return k};"
        "const me=HUD.state.me,p=[...document.querySelectorAll('#sdraw path')].find(e=>e.dataset.who===me&&parseFloat(getComputedStyle(e).strokeWidth)>3),"
        "pin=[...document.querySelectorAll('#sdraw circle.tm-pin')].find(e=>e.dataset.who===me&&+e.getAttribute('r')===3.2),t=document.querySelector('#sdraw .jn-touch');"
        "return {strand:p&&getComputedStyle(p).stroke,pin:pin&&getComputedStyle(pin).fill,touch:t?getComputedStyle(t).stroke:null,mine:c(HUD.draw.col(me)),ink:c('var(--ink)')}})()")


# The joined screen's clock against the scale it says it has (tS at x0, now at nowX): every time written stands at its
# minute (just after midnight, 23:56 is yesterday's), and the touch where your strand meets the computer that let you in stands within the minute it says.
CLOCK = r"""(()=>{const ax=document.querySelector('#sdraw .tm-axis');if(!ax||!ax.dataset.scale)return {none:true};
const [tS,now,x0,x1]=ax.dataset.scale.split(' ').map(Number),X=t=>x0+(t-tS)/(now-tS)*(x1-x0),a=ax.getBoundingClientRect().left,day=new Date(now);
const at=s=>{const[h,m]=s.split(':').map(Number);const d=new Date(day);d.setHours(h,m,0,0);if(d>now+60000)d.setDate(d.getDate()-1);return +d};
const off=[...ax.querySelectorAll('.tm-t')].filter(e=>!e.hidden&&!e.classList.contains('now')&&/^\d\d:\d\d$/.test(e.textContent)).map(e=>{const r=e.getBoundingClientRect(),x=(e.classList.contains('st')?r.left:(r.left+r.right)/2)-a;return [e.textContent,Math.round(x),Math.round(X(at(e.textContent)))]}).filter(([t,x,w])=>Math.abs(x-w)>3);
const t=document.querySelector('#sdraw .jn-touch'),ev=document.querySelector('#sdraw .jn-t'),m=ev&&(ev.title||ev.textContent).match(/at (\d\d:\d\d)/);
let touch=null;if(t&&m){const s=t.closest('svg').getBoundingClientRect().left,cx=t.getBoundingClientRect().left+t.getBoundingClientRect().width/2-s,lo=X(at(m[1])),hi=X(at(m[1])+60000);touch={said:m[1],x:Math.round(cx),from:Math.round(lo),to:Math.round(hi),ok:cx>=lo-2&&cx<=Math.min(hi,x1)+2}}
const r=ev&&ev.getBoundingClientRect(),cut=ev&&ev.scrollWidth>ev.clientWidth+1;
return {off,touch,cut,labels:[...ax.querySelectorAll('.tm-t')].filter(e=>!e.hidden).map(e=>e.textContent)}})()"""


def colours(P, who, names):
    return P.do(who, "eval", js=COLOURS.replace("NAMES", json.dumps(names)))


def with_agents(P, *names):
    """Agents found on everyone's computer besides Claude Code: a program of that name on the PATH."""
    for n in names:
        f = os.path.join(P.fake, n)
        with open(f, "w") as o:
            o.write("#!/bin/sh\necho 0.50.0\n")
        os.chmod(f, 0o755)


def begin(P, who, team, name=None):
    P.open_huddle(who)
    P.see(who, "Work with someone in Claude Code.")
    P.fill(who, "Your name", name or who)
    P.click(who, "Start a session", loose=True)
    P.click(who, "Start a team without a session")
    P.fill(who, "Team name", team)
    P.click(who, "Next")
    P.see(who, f"How {team} connects.")


def paste(P, who, text, name=None):
    P.open_huddle(who)
    P.fill(who, "Your name", name or who)
    P.click(who, "Open an invitation", loose=True)
    P.fill(who, "Invitation, team link or four words", text)


def part_first():
    P = Part("first", {"alice": "mbp", "bob": "xps"})
    try:
        with_agents(P, "codex")
        begin(P, "alice", "acme")
        P.click("alice", "One of our computers", loose=True)
        P.see("alice", "Run it on")
        n = P.do("alice", "eval", js="HUD.state.relayAddresses.length")
        offered = P.do("alice", "eval", js="[...document.querySelectorAll('[role=radio]')].map(e=>e.innerText)")
        shown = P.do("alice", "eval", js="document.querySelector('[aria-label=\"The address teammates reach it at\"]')?.value")
        P.check("with one of our computers, this computer's own address is offered before a team: one in the sentence, several to choose from",
                n >= 1 and (len(offered) >= 2 if n > 1 else shown == P.do("alice", "eval", js="HUD.state.relayAddresses[0].address")), [n, offered, shown])
        t = P.text("alice")
        P.check("... with one line on what makes an address right", ("same network, or over a VPN" if n > 1 else "Whether teammates reach it shows when the first one joins") in t, t[-600:])
        # a port of its own: other teams on this computer may use the default one
        port = 3900 + os.getpid() % 500
        P.fill("alice", "The address teammates reach it at", f"127.0.0.1:{port}")
        time.sleep(1.0)  # the chosen way's block comes into sight, gently
        said = P.do("alice", "eval", js="document.querySelector('[data-k=relay-port]')?.textContent")
        P.check("the sentence names the TCP port teammates reach it on, the one typed", said and f"TCP port {port}" in said, said)
        box = P.do("alice", "eval", js="(()=>{const b=[...document.querySelectorAll('button')].find(b=>/^Start acme/.test(b.innerText));return b&&b.getBoundingClientRect().bottom})()")
        P.check("choosing a way brings the button that starts the team into sight at 1440 by 900", box and box <= 900, box)
        P.shot("alice", "relay-here")
        P.click("alice", "Start acme")
        P.see("alice", "acme has started.", ms=60000)
        P.see("alice", "Not found here:")
        P.see("alice", "config.toml", ms=20000)
        t = P.text("alice")
        P.check("each agent found says the files connecting it changes", "~/.claude/settings.json" in t and "~/.codex/config.toml" in t, t[:900])
        found = P.do("alice", "eval", js="[...document.querySelectorAll('.agp')].map(e=>[e.querySelector('b').innerText,e.getAttribute('aria-pressed')])")
        P.check("the agents found here come first, both included", found == [["Claude Code", "true"], ["Codex", "true"]], found)
        P.check("the agents not found are one line", re.search(r"Not found here: [^\n]+ and \d+\smore", t)
                and "Left out" not in t, t[:900])
        box = P.do("alice", "eval", js="(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.startsWith('Connect '));return b&&b.getBoundingClientRect().bottom})()")
        P.check("the button to connect them is on the first screen at 1440 by 900", box and box < 900, box)
        P.shot("alice", "started")
        P.says_true("alice", "acme has started")
        P.click("alice", "Connect Claude Code and Codex")
        P.confirm("alice")
        P.see("alice", "Claude Code is connected.", ms=30000)
        P.check("Codex's step left is said as a step", "One step left:" in P.text("alice"), P.text("alice")[:900])
        order = P.do("alice", "eval", js="[...document.querySelectorAll('.agp b')].map(e=>e.innerText)")
        P.check("the agents keep the order they had before connecting", order == ["Claude Code", "Codex"], order)
        time.sleep(1.0)  # the connected fibres draw themselves in once
        looks(P, "alice", "agents-done")
        P.click("alice", "Copy the link")
        link = P.do("alice", "clipboard")
        paste(P, "bob", link)
        P.see("bob", "The link is for acme.")
        looks(P, "bob", "join-read")
        before = P.do("bob", "eval", js=JOINER)
        P.check("before bob is in, nothing of his is ink: his strand, ring and field line have the colour of the second person in a team, which bob will be, and the field line is the prototype's 2 px",
                bool(before) and before["strand"] == before["p1"] and before["ring"] == before["p1"] and before["line"] == [before["p1"], "2px"]
                and before["p1"] not in (before["ink"], before["p0"]), before)
        P.click("bob", "Join acme as bob")
        P.see("bob", "You are in acme.", ms=60000)
        time.sleep(1.6)
        came = P.do("bob", "eval", js=CAME)
        # where bob's strand touches alice's at the time he was let in, the touch is its one mark there; a strand that
        # comes in from above (no touch) ends in its pin (da91e0b)
        P.check("once in, bob's strand and its one mark (the touch, or else the pin) are his colour together, never ink",
                bool(came) and came.get("strand") == came.get("mine") and came.get("mine") != came.get("ink")
                and (came.get("touch") or came.get("pin")) == came.get("mine")
                and (came.get("touch") is None) == ("pin" in came), came)
        # the screen as it is drawn now and as it would be drawn one and three minutes on (the page's own clock moved,
        # then a redraw): the fault was seen two minutes after a join, with the 22:56 tick between the first join and now
        for wd in (1440, 720):
            P.do("bob", "size", width=wd, height=900)
            for later in (0, 70000, 190000):
                P.do("bob", "eval", js=f"(()=>{{window.__now0=window.__now0||Date.now;Date.now=()=>window.__now0()+{later};HUD.screens.start.draw(true)}})()")
                time.sleep(0.5)
                clock = P.do("bob", "eval", js=CLOCK)
                clock["later"] = P.do("bob", "eval", js="document.querySelector('#sdraw .tm-t.now')?.textContent")
                P.check(f"at {wd} wide, {later // 60000} minutes on, bob's joined screen has one straight clock: every time written stands at its "
                        "minute, and his strand touches alice's computer within the minute the words say it let him in, with those words whole",
                        clock and not clock.get("none") and not clock["off"] and clock["touch"] and clock["touch"]["ok"] and not clock["cut"], clock)
                if later == 190000:
                    P.shot("bob", f"joined-later-{wd}")
        P.do("bob", "eval", js="(()=>{if(window.__now0)Date.now=window.__now0;HUD.screens.start.draw(true)})()")
        # (the pointer on the headline: an icon under it turns by itself, which is no drawing)
        P.do("bob", "hover", css="#start h1")
        time.sleep(0.6)
        P.do("bob", "size", width=1440, height=900)
        P.do("bob", "eval", js="window.dispatchEvent(new Event('resize'))")
        P.do("bob", "size", width=1200, height=900)
        time.sleep(0.15)
        moving = P.do("bob", "eval", js="[...document.querySelectorAll('#sdraw path')].filter(p=>p.getAnimations().some(a=>a.playState==='running')).length")
        P.check("a resize draws the joined team still: nothing draws itself in again", moving == 0, moving)
        P.do("bob", "size", width=1440, height=900)
        P.see("alice", "joined at", ms=30000)
        P.check("bob comes in on alice's page while it is open", re.search(r"bob\s+joined at \d\d:\d\d on xps", P.text("alice")),
                P.text("alice")[:1200])
        P.see("alice", "Reached directly", ms=30000)
        P.see("bob", "xps, in since", ms=30000)
        looks(P, "alice", "bob-came")
        looks(P, "bob", "joined")
        P.says_true("bob", "you are in acme")
        ca, cb = colours(P, "alice", ["alice", "bob"]), colours(P, "bob", ["alice", "bob"])
        P.check("alice and bob each have one colour, the same on both pages and every screen, before Team was opened",
                ca == cb and ca["alice"][0] == ca["alice"][1] and ca["bob"][0] == ca["bob"][1]
                and ca["alice"][0] != ca["bob"][0], f"{ca} {cb}")
        drawn = P.do("bob", "eval", js="[...document.querySelectorAll('#sdraw path')].filter(e=>e.dataset.who).map(e=>[e.dataset.who,getComputedStyle(e).stroke])")
        P.check("... and the strands on bob's page are drawn in them", drawn and all(
            c == cb[w][0] for w, c in drawn), f"{drawn} {cb}")
        P.do("bob", "size", width=400, height=900)
        time.sleep(0.6)
        hit = P.do("bob", "eval", js=ON_STRAND)
        P.check("at 400 wide, no name or phrase on bob's page lies on a strand", not hit, hit)
        P.do("bob", "size", width=1440, height=900)
        # bob connects his agents from a terminal while his joined page is open: when he comes back to the page, it no
        # longer offers to connect them nor says they were found (use4 03-dana-joining)
        offered = "Connect your agents" in P.text("bob") or "Connect Claude Code" in P.text("bob")
        P.cli("bob", "setup", "--no-service")
        P.do("bob", "eval", js="window.dispatchEvent(new Event('focus'));true")
        gone = lambda: not re.search(r"Connect your agents|Connect Claude Code|found on this computer", P.text("bob"))
        until(gone, 15)
        P.check("bob's joined page, offered to connect his agents, drops the offer once they were connected from a terminal",
                offered and gone(), P.text("bob")[-700:])
        P.shot("bob", "joined-agents-from-terminal")
        P.click("alice", "Open the team")
        P.see("alice", "bob")
        P.check("... and still on alice's Team", colours(P, "alice", ["alice", "bob"]) == ca)
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.people:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def part_relay():
    P = Part("relay", {"alice": "mbp", "other": "box"})
    relay = None
    try:
        theirs = P.cli("other", "relay", "key").split()[-1]
        mine = P.cli("alice", "relay", "key").split()[-1]
        port = 3400 + os.getpid() % 500
        home = os.path.join(P.D, "server")
        os.makedirs(home)
        env = {**P.env("other"), "HUDDLE_HOME": home, "HOME": home}
        log = open(os.path.join(P.D, "relay.log"), "w")

        def serve(*teams):
            return subprocess.Popen([S.BIN, "relay", "serve", "--listen", f"127.0.0.1:{port}", "--team", ",".join(teams)],
                                    env=env, stdout=log, stderr=log)
        relay = serve(theirs)
        time.sleep(1.5)
        begin(P, "alice", "acme")
        P.click("alice", "Our own server", loose=True)
        # each way a test fails is told apart, in the page's words: nothing there, a web server that is no relay, not an
        # address; never Huddle's own error text
        web = subprocess.Popen(["python3", "-m", "http.server", str(port + 1), "--bind", "127.0.0.1"], cwd=P.D,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        time.sleep(1)
        for addr, want in ((f"http://127.0.0.1:{port + 2}", "Nothing answered at"),
                           (f"http://127.0.0.1:{port + 1}", "and it is not a Huddle relay"),
                           ("<b>not an address</b> x", "That is not an address.")):
            P.fill("alice", "The relay\u2019s address", addr)
            P.click("alice", "Test", loose=True)
            P.see("alice", want, ms=30000)
            t = P.text("alice")
            P.check(f"a failed relay test says why in the page's words: {want}",
                    not re.search(r"os error|DOCTYPE|couldn't reach|not a relay url", t), t[-600:])
        web.terminate()
        P.fill("alice", "The relay\u2019s address", f"http://127.0.0.1:{port}")
        P.click("alice", "Test it")
        P.see("alice", "answered", ms=30000)
        t = P.text("alice")
        P.check("a Huddle relay that does not serve the new team says it answered, never that it did not",
                "did not answer" not in t and "does not let acme in yet" in t, t[-900:])
        P.check("... and shows acme's key, before acme exists", mine in t and f"--team {mine}" in t, t[-900:])
        P.check("... and acme cannot start on it yet", not P.do("alice", "eval", js="[...document.querySelectorAll('button')].some(b=>b.innerText==='Start acme')"))
        P.shot("alice", "relay-key")
        P.says_true("alice", "the relay's key")
        relay.terminate()
        relay.wait(10)
        relay = serve(theirs, mine)
        time.sleep(1.5)
        P.click("alice", "Test again")
        P.see("alice", "Reached", ms=30000)
        P.check("... and once it serves acme's key, it says it reached it and lets in only the teams set to use it",
                "lets in only computers of teams set to use it" in P.text("alice"), P.text("alice")[-700:])
        P.shot("alice", "relay-ok")
        P.click("alice", "Start acme")
        P.see("alice", "acme has started.", ms=60000)
        team = P.cli("alice", "team")
        P.check("acme started on the relay the page tested", f"relay: http://127.0.0.1:{port}" in team, team)
    except Step as e:
        P.check("the story goes on in the page", False, e)
        P.shot("alice", "failed-alice")
    finally:
        if relay:
            relay.terminate()
        P.finish()
    return P


def part_states():
    P = Part("states", {"alice": "mbp", "carol": "tp", "dan": "mini", "erin": "nuc", "frank": "box", "gina": "pi"})
    try:
        link1 = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--no-relay", "--json"))["link"]
        # a link a mail program wrapped (a space inside it) is still the link
        paste(P, "carol", link1[:30] + " " + link1[30:], "alice")
        P.see("carol", "The link is for acme.")
        P.check("a link with a space inside it is read as the link, never as cut off", "cut off" not in P.text("carol"))
        P.click("carol", "Join acme as alice")
        P.see("carol", "acme has an alice already.", ms=60000)
        P.check("a taken name: the page asks for another, in its own words", "--as" not in P.text("carol"), P.text("carol"))
        P.shot("carol", "taken")
        P.fill("carol", "Your name in acme", "carol")
        P.click("carol", "Join acme as carol")
        P.see("carol", "You are in acme.", ms=60000)
        P.check("... and with another, carol is in", True)
        link2 = json.loads(P.cli("alice", "link", "--new", "--json"))["link"]
        # a name field the person emptied stays empty when the page draws again: what is typed next is not added
        # to the computer's suggestion ("dandan")
        P.open_huddle("dan")
        P.fill("dan", "Your name", "")
        v = P.do("dan", "eval", js="new Promise(r=>{HUD.core.redraw();requestAnimationFrame(()=>requestAnimationFrame("
                 "()=>r(document.querySelector('[aria-label=\"Your name\"]').value)))})")
        P.check("an emptied name field stays empty when the page draws again", v == "", repr(v))
        paste(P, "dan", link1)
        P.see("dan", "The link is for acme.")
        P.click("dan", "Join acme as dan")
        P.see("dan", "That link was replaced.", ms=60000)
        P.shot("dan", "old")
        words = re.search(r"\b([a-z]+-[a-z]+-[a-z]+-[a-z]+)\b", P.cli("alice", "invite", "--code")).group(1)
        # one of them mistyped: that is what it says, not that these are no four words
        P.fill("dan", "Invitation, team link or four words", "amber river stone kite")
        P.see("dan", "Huddle does not know these four words.", ms=10000)
        P.fill("dan", "Invitation, team link or four words", words)
        # the field reads what is pasted in it, without a press; the computer that made the words names the team
        P.see("dan", "The words are for acme.", ms=30000)
        # a taken name, by four words: the advice is about words, never "instead of the link"
        P.fill("dan", "Your name", "alice")
        P.click("dan", "Join acme as alice")
        P.see("dan", "acme has an alice already.", ms=60000)
        t = P.text("dan")
        P.check("a taken name after four words: the advice speaks of words for another computer of yours, not of a link",
                "instead of the link" not in t and "Another computer of yours" in t, t[:900])
        P.fill("dan", "Your name in acme", "dan")
        P.click("dan", "Join acme as dan")
        P.see("dan", "You are in acme.", ms=60000)
        P.check("an old link says so, and four words from alice let dan in", True)
        P.shot("dan", "words-in")
        # alice writes to dan while his joined screen shows: the screen says it at once, at its top, and leads to it
        P.cli("alice", "send", "dan", "welcome, dan", timeout=60)
        P.see("dan", "alice wrote to you", ms=30000)
        line = P.do("dan", "eval", js="(()=>{const e=document.querySelector('#start .jw9');if(!e)return null;const r=e.getBoundingClientRect();return [e.innerText,Math.round(r.top),Math.round(document.querySelector('#start h1').getBoundingClientRect().top)]})()")
        P.check("a message on the joined screen stands in its header row, with its words, above the headline",
                line and "alice wrote to you" in line[0] and "welcome, dan" in line[0] and line[1] < line[2], line)
        P.shot("dan", "words-in-message")
        P.click("dan", "alice wrote to you", loose=True)
        P.see("dan", "Answer", ms=20000)
        P.check("... and pressing it opens Team, where the message is answered", "welcome, dan" in P.text("dan"), P.text("dan")[:600])
        # erin is in zeta with frank, and asks to join acme from the page
        lz = json.loads(P.cli("erin", "init", "zeta", "--as", "erin", "--no-setup", "--no-relay", "--json"))["link"]
        P.cli("frank", "join", lz, "--as", "frank", "--no-setup")
        link = link2
        P.open_huddle("erin")
        P.do("erin", "eval", js="HUD.nav.place('start',{join:true})")
        P.fill("erin", "Invitation, team link or four words", link)
        P.see("erin", "This computer is in zeta, with frank.", ms=60000)
        P.check("a computer in a team with someone is asked to leave it first, and told who stops seeing it",
                "Leave zeta and join acme" in P.text("erin") and "frank stop" in P.text("erin"), P.text("erin")[:900])
        P.shot("erin", "other")
        P.click("erin", "Stay in zeta")
        P.check("... staying goes back to zeta's Team, not to the first screen", "Work with someone in Claude Code." not in P.text("erin"))
        for w in ("alice", "carol", "dan"):
            P.cli(w, "stop", timeout=60)
        # a name Huddle cannot keep is said on the first screen, in the page's words, where it is typed
        P.open_huddle("gina")
        P.fill("gina", "Your name", "!!!")
        P.click("gina", "Start a session", loose=True)
        P.see("gina", "That name cannot be used", ms=10000)
        P.check("'!!!' as a name is refused on the first screen, never three steps on",
                "Work with someone in Claude Code." in P.text("gina") and "Name the team." not in P.text("gina")
                and P.do("gina", "eval", js="document.activeElement?.getAttribute('aria-label')") == "Your name", P.text("gina")[:500])
        paste(P, "gina", link)
        P.see("gina", "The link is for acme.")
        P.click("gina", "Join acme as gina")
        P.see("gina", "No one in acme answered.", ms=90000)
        P.check("everyone offline: the page says none of the computers answered, and offers to try again",
                "Try again" in P.text("gina"), P.text("gina")[:800])
        P.shot("gina", "offline")
        for w in ("carol", "dan", "erin", "gina"):
            P.says_true(w, "a join state")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.people:
            if w in P.opened:
                P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def looks(P, who, name):
    """The screen as it stands at 1440 by 900 and at 400 (the whole height), then back at 1440: real data at both widths."""
    P.shot(who, name)
    P.do(who, "size", width=400, height=900)
    time.sleep(0.8)
    P.B("shot", who, path=os.path.join(S.SHOTS, f"{P.name}-{name}-400.png"), full=True)
    P.do(who, "size", width=1440, height=900)
    time.sleep(0.8)


def part_second():
    P = Part("second", {"alice": "mbp", "bob": "bob-mbp", "alice2": "studio"})
    try:
        link = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--no-relay", "--json"))["link"]
        P.cli("bob", "join", link, "--as", "bob", "--no-setup")
        # bob makes the words on his Team page, and the page stays open while his other computer comes in
        P.open_huddle("bob", width=1440)
        P.click("bob", "Team", exact=True)
        P.click("bob", "Invite someone")
        P.click("bob", "Make the words")
        P.confirm("bob")
        if not until(lambda: re.search(r"\b[a-z]+(?:-[a-z]+){3}\b", P.text("bob")), 30):
            raise Step(f"no words on bob's page: {P.text('bob')[:900]}")
        code = re.search(r"\b[a-z]+(?:-[a-z]+){3}\b", P.text("bob")).group(0)
        time.sleep(1)
        P.shot("bob", "invite-me-words")
        P.open_huddle("alice2", width=1440)
        P.see("alice2", "Work with someone in Claude Code.")
        line = ("(()=>{const f=document.querySelector('[aria-label=\"Your name\"]');f.focus();const sh=getComputedStyle(f).boxShadow;"
                "f.blur();return [sh,getComputedStyle(f).boxShadow]})()")
        first = P.do("alice2", "eval", js=line)
        P.click("alice2", "Open an invitation", loose=True)
        joinln = P.do("alice2", "eval", js=line)
        P.do("alice2", "size", width=400, height=900)
        time.sleep(0.5)
        narrow = P.do("alice2", "eval", js=line)
        P.do("alice2", "size", width=1440, height=900)
        time.sleep(0.5)
        P.do("alice2", "eval", js="document.querySelector('[aria-label=\"Your name\"]').focus()")
        looks(P, "alice2", "join-paste-focused")
        P.check("the name field on its strand has the strand for its line, focused or not, as in the prototype (first, joining, at 1440 and 400)",
                first == ["none", "none"] and joinln == ["none", "none"] and narrow == ["none", "none"], [first, joinln, narrow])
        P.fill("alice2", "Invitation, team link or four words", code)
        P.see("alice2", "Add this computer to acme.", ms=30000)
        form = P.do("alice2", "eval", js="(()=>{const n=document.querySelector('[aria-label=\"Your name\"]');return {name:n&&n.value,fixed:n&&n.disabled,"
                    "pc:document.querySelector('[aria-label=\"This computer\u2019s name\"]')?.value||null}})()") or {}
        P.check("words for bob's own computers are known while reading: his name fixed, this computer's name offered",
                form.get("name") == "bob" and form.get("fixed") and form.get("pc") == "studio"
                and "as one more of your computers" in P.text("alice2"), [form, P.text("alice2")[:600]])
        time.sleep(1.5)
        hue = P.do("alice2", "eval", js="(()=>{const c=v=>{const t=document.createElement('i');t.style.color=v;document.body.append(t);const k=getComputedStyle(t).color;t.remove();return k};"
                   "const p=[...document.querySelectorAll('#sdraw svg path')].find(p=>parseFloat(getComputedStyle(p).strokeWidth)>=4),r=document.querySelector('#sdraw svg circle.tm-ring'),"
                   "f=document.querySelector('[aria-label=\"This computer\u2019s name\"]'),sh=getComputedStyle(f).boxShadow;"
                   r"return {strand:p&&getComputedStyle(p).stroke,ring:r&&getComputedStyle(r).stroke,line:(sh.match(/rgba?\([^)]*\)/)||[''])[0],p1:c('var(--p1)'),p0:c('var(--p0)')}})()") or {}
        P.check("bob's second computer is drawn in bob's colour (the second to join: orange) before it is in: strand, ring and field line, not the first screen's blue",
                hue.get("strand") == hue.get("p1") and hue.get("ring") == hue.get("p1") and hue.get("line") == hue.get("p1") and hue.get("p0") != hue.get("p1"), hue)
        P.shot("alice2", "second")
        P.fill("alice2", "This computer\u2019s name", "bob-studio-2")
        P.click("alice2", "Join as bob")
        P.see("alice2", "This computer is in acme.", ms=90000)
        team = P.cli("alice", "team")
        P.check("reading the words used nothing: the same words then let the computer in, under bob, by the name given on the page", "bob-studio-2" in team, team)
        joined = until(lambda: "bob-studio-2" in P.text("bob"), 30)
        time.sleep(2.5)
        P.shot("bob", "invite-me-joined")
        P.check("bob's Team page says his other computer is in, without a reload, and the words are gone from it",
                joined and code not in P.text("bob"), P.text("bob"))
        came = P.do("alice2", "eval", js=CAME) or {}
        P.check("once in, bob's strand and pin keep the colour they had while joining: no change, since it was known",
                came.get("strand") == hue.get("p1") and came.get("pin") == hue.get("p1") and came.get("mine") == hue.get("p1"), [came, hue])
        dip = P.do("alice2", "eval", js="(()=>{const me=HUD.state.me,ps=[...document.querySelectorAll('#sdraw path')].filter(e=>e.dataset.who===me),"
                   "s=ps.find(e=>parseFloat(getComputedStyle(e).strokeWidth)>3),b=s.getBBox(),yE=s.getPointAtLength(s.getTotalLength()).y,ls=[...document.querySelectorAll('#sdraw path')].filter(e=>/^M[^CQ]*H[^CQ]*$/.test(e.getAttribute('d'))&&Math.abs(e.getBBox().y-yE)<30),"
                   "ys=ls.map(e=>{const q=e.getBBox();return q.y+q.height/2});return [Math.round(b.y+b.height),ys.length?Math.max(...ys):null,ps.map(e=>e.getAttribute('d').slice(0,40))]})()")
        P.check("with real data of minutes the new computer's line dips at most the prototype's 8 px under the person's other lines, then rises level into their name",
                bool(dip) and dip[1] is not None and dip[0] - dip[1] <= 9.5, dip)
        looks(P, "alice2", "second-done")
        P.says_true("alice2", "the second computer")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.people:
            if w in P.opened:
                P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


PASTED = ("(()=>{const f=document.querySelector('[aria-label=\"Your name\"]'),d=new DataTransfer();d.setData('text/plain',%s);"
          "f.focus();f.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}));return 1})()")


def part_third():
    P = Part("third", {"alice": "mbp", "bob": "xps", "carol": "x1"})
    try:
        link = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--no-relay", "--json"))["link"]
        P.cli("bob", "join", link, "--as", "bob", "--no-setup")
        out = P.in_terminal("alice", "invite", "--code")
        code = re.search(r"\b[a-z]+(?:-[a-z]+){3}\b", out).group(0)
        P.open_huddle("carol", width=720, height=900)
        P.fill("carol", "Your name", "carol")
        js = lambda s: P.do("carol", "eval", js=s)
        js(PASTED % json.dumps("Mary Ann van Dyke"))
        time.sleep(1.5)
        P.check("four words that are no invitation, pasted where the name is typed, stay a name", "Open an invitation" in P.text("carol"), P.text("carol")[:500])
        js(PASTED % json.dumps(code.replace("-", " ").title()))
        P.see("carol", "Join acme as carol", ms=30000)
        P.check("four words written with spaces, pasted on the first screen, are opened, and the name typed stays",
                js("document.querySelector('[aria-label=\"Your name\"]').value") == "carol")
        hue = ("(()=>{const c=v=>{const t=document.createElement('i');t.style.color=v;document.body.append(t);const k=getComputedStyle(t).color;t.remove();return k};"
               "const p=[...document.querySelectorAll('#sdraw svg path')].find(p=>parseFloat(getComputedStyle(p).strokeWidth)>=8);"
               "return p&&getComputedStyle(p).stroke===c('var(--p2)')})()")
        P.check("the third to join is in the third colour before joining, by words", until(lambda: js(hue), 10))
        P.click("carol", "Not now")
        P.click("carol", "Open an invitation", loose=True)
        P.fill("carol", "Invitation, team link or four words", link)
        P.see("carol", "Join acme as carol", ms=30000)
        P.check("... and by the link, which does not carry it", until(lambda: js(hue), 10))
        time.sleep(1)
        P.shot("carol", "720")
        box = js("(()=>{const t=document.querySelector('.team9').getBoundingClientRect(),f=document.querySelector('.step9').getBoundingClientRect();"
                 "return [t.left>=f.right,t.right<=innerWidth,t.top>=0&&t.bottom<=innerHeight,t.top<f.top,document.querySelector('#scroll').scrollWidth<=innerWidth]})()")
        P.check("at 720 px the team stands beside the form and above its end, whole in the window", box == [True] * 5, box)
        P.check("... and no strand runs through a word", js(ON_STRAND) == [], js(ON_STRAND))
        P.click("carol", "Join acme as carol")
        P.see("carol", "acme", ms=60000)
        until(lambda: js("HUD.state?.me") == "carol", 30)
        P.check("once in, carol keeps that colour", until(lambda: js(COLOURS.replace("NAMES", "['carol']") + "?.carol?.[0]")
                == js("(()=>{const t=document.createElement('i');t.style.color='var(--p2)';document.body.append(t);const k=getComputedStyle(t).color;t.remove();return k})()"), 20))
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def part_nowindow():
    P = Part("nowindow", {"wes": "ws-box"})
    try:
        with_agents(P, "codex")
        env = P.env("wes")
        env.pop("HUDDLE_CONFIRM_BIN")
        env.pop("DISPLAY", None)
        # a workspace that knows no name for the person: no USER, no --name
        env.pop("USER", None)
        env.pop("LOGNAME", None)
        port = 7400 + os.getpid() % 500
        up = subprocess.run([S.BIN, "up", "--state", P.hh("wes"), "--port", str(port), "--machine",
                             "ws-box"], env=env, capture_output=True, text=True, timeout=120)
        page = subprocess.run([S.BIN, "page"], env=env, capture_output=True, text=True, timeout=60).stdout
        url = re.search(r"(http://localhost:\d+/#c=\w+)", page)
        if not url:
            raise Step(f"huddle up gave no page: {up.stdout} {up.stderr} {page}")
        # The forwarded port's address, typed by hand: the launch page asks for the code, and takes the whole address.
        o = P.B("open", "wes", url=f"http://localhost:{port}/", origin=f"http://localhost:{port}", width=1440, height=900)
        if not o.get("ok"):
            raise Step(f"the launch page did not open: {o}")
        P.opened["wes"] = True
        P.see("wes", "Open your Huddle page.")
        st = P.do("wes", "eval", js="(()=>{const b=document.querySelector('button'),i=document.querySelector('input');return [getComputedStyle(document.body).fontFamily,getComputedStyle(b).borderRadius,getComputedStyle(i).borderTopStyle]})()")
        P.check("the launch page is in the page's type, with a pill button and an underlined field", st and "Host" in st[0] and st[1] not in ("0px", "") and st[2] in ("none", "hidden"), st)
        P.shot("wes", "launch")
        P.fill("wes", "Code or address", url.group(1))
        P.click("wes", "Open")
        P.see("wes", "Work with someone in Claude Code.")
        t = P.text("wes")
        P.check("no window here is said on the first screen, before anything starts",
                "Huddle cannot open its window on this computer." in t, t[:900])
        # one line, so that both ways in stay on the first screen at 1440 by 900; what it changes is one press away
        time.sleep(1.0)
        low = P.do("wes", "eval", js="Math.max(...[...document.querySelectorAll('button')].filter(b=>/^(Start a session|Open an invitation)/.test(b.innerText)).map(b=>b.getBoundingClientRect().bottom))")
        P.check("... in one line: Start a session and Open an invitation stay on the first screen", "Some changes are confirmed" not in t
                and low and 0 < low <= 900, [low, t[:700]])
        P.shot("wes", "first-nowindow")
        P.click("wes", "What that changes")
        P.see("wes", "Some changes are confirmed only in that window")
        P.shot("wes", "first-nowindow-open")
        P.click("wes", "Less")
        P.check("with no name known, the name field shows where to type it",
                P.do("wes", "eval", js="document.querySelector('[aria-label=\"Your name\"]')?.placeholder") == "Type your name")
        P.click("wes", "Start a session", loose=True)
        P.see("wes", "Type the name teammates will see")
        P.check("... and Start a session without one says so and goes there", P.do("wes", "focused") == "Your name", P.do("wes", "focused"))
        P.do("wes", "reload")
        P.see("wes", "Work with someone in Claude Code.")
        log = P.B("log", "wes").get("value") or {}
        P.check("a reload through the forwarded port brings the page back, with no browser question",
                not any(str(l).startswith("dialog") for l in log.get("log", [])), log)
        P.fill("wes", "Your name", "Wes Okafor")
        # said while it is typed, before the field is left (fault 4 of the rights route: never slugged silently)
        P.see("wes", "They see you as wes-okafor.")
        P.do("wes", "press", key="Tab")
        P.check("the name typed is the one teammates will see, as Huddle keeps it",
                P.do("wes", "eval", js="document.querySelector('[aria-label=\"Your name\"]').value") == "wes-okafor")
        P.click("wes", "Start a session", loose=True)
        P.click("wes", "Start a team without a session")
        P.fill("wes", "Team name", "cloud")
        P.click("wes", "Next")
        P.click("wes", "None yet", loose=True)
        P.click("wes", "Start cloud")
        P.see("wes", "connected.", ms=60000)
        t = P.text("wes")
        P.check("agents huddle up connected are not asked for again", "Connect Claude Code" not in t, t[:1200])
        P.shot("wes", "started")
        P.says_true("wes", "a workspace's first run")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        P.shot("wes", "failed-wes")
    finally:
        P.finish()
    return P


def part_twowin():
    """Two windows of the page on one computer: a team started in one is told as started in the other, not as joined."""
    P = Part("twowin", {"alice": "mbp"})
    try:
        begin(P, "alice", "acme")
        f = os.path.join(P.D, "opened-alice")
        before = len(S.text_of(f).split())
        subprocess.run([S.BIN, "page", "--app"], env=P.env("alice"), capture_output=True, timeout=60, stdin=subprocess.DEVNULL)
        files = until(lambda: S.text_of(f).split()[before:] or None, 30)
        P.B("open", "alice2", file=files[-1], width=1440, height=900)
        P.click("alice", "None yet", loose=True)
        P.click("alice", "Start acme")
        P.see("alice", "acme has started.", ms=60000)
        r = P.B("see", "alice2", text="acme has started.", ms=30000)
        t = P.B("text", "alice2").get("value") or ""
        P.check("the other window says acme has started, not that someone let this computer in",
                r.get("ok") and "let you in" not in t and "You are in" not in t, t[:600])
        # A browser that does not let the page copy: the link stands whole, selected, and the button says what to press.
        P.do("alice", "eval", js="(()=>{navigator.clipboard.writeText=()=>Promise.reject(new Error('denied'));return 1})()")
        P.click("alice", "Copy the link")
        look = lambda: P.do("alice", "eval", js="(()=>{const e=document.querySelector('[data-link]');return [e.textContent===e.dataset.link,String(getSelection())===e.dataset.link,[...document.querySelectorAll('button')].some(b=>/^Press (Control|Command) C$/.test(b.textContent))]})()")
        got = until(lambda: look() == [True, True, True] and [True, True, True], 5) or look()
        P.check("copy refused: the whole link stands selected, and the button names the keys that copy it", got == [True, True, True], got)
        P.shot("alice", "copy-refused")
    except Step as e:
        P.check("the story goes on in the page", False, e)
    finally:
        P.finish()
    return P


def part_again():
    """Decision 5: F5 brings the same page back, and a copied address in a second tab says what to do."""
    import page_back_live as BL
    P = Part("again", {"alice": "mbp", "bob": "xps"})
    try:
        BL.live_pair(P)
        shown = P.do("alice", "eval", js="HUD.nav.shown()")
        P.fill("alice", "What should Claude do?", "half a thought")
        P.do("alice", "press", key="F5")
        P.do("alice", "reload")
        P.see("alice", "fake reply to: Say hello", ms=30000)
        BL.settle(P, "alice")
        log = P.B("log", "alice").get("value") or {}
        P.check("F5 on a live session's page: no browser question", not any(str(l).startswith("dialog") for l in log.get("log", [])), log)
        P.check("... the same session is shown again", P.do("alice", "eval", js="HUD.nav.shown()") == shown, shown)
        draft = P.do("alice", "eval", js="document.querySelector('[aria-label=\"What should Claude do?\"]')?.value")
        P.check("... with the words not yet sent", draft == "half a thought", draft)
        P.check("... and the code it came back with is gone from the tab's store",
                P.do("alice", "eval", js="sessionStorage.getItem('huddle.again')") is None)
        P.fill("alice", "What should Claude do?", "Again")
        P.click("alice", "Send to Claude")
        P.see("alice", "fake reply to: Again", ms=30000)
        P.see("bob", "fake reply to: Again", ms=30000)
        P.check("alice still acts in her session after the reload, and bob sees it", True)
        P.B("tab", "alice", **{"as": "alice2"})
        t = P.B("text", "alice2").get("value") or ""
        P.check("her page's address in a second tab opens no page, and says what to do",
                "This address opens no page by itself." in t and "Go back to the tab where your Huddle page is open." in t
                and "huddle page" in t, t[:600])
        P.shot("alice2", "second-tab")
        P.B("close", "alice2")
        P.fill("alice", "What should Claude do?", "Once more")
        P.click("alice", "Send to Claude")
        P.see("alice", "fake reply to: Once more", ms=30000)
        P.check("... and the first tab goes on as before", True)
        # A new page of hers (huddle page again) only watches until she lets it act: the window speaks of that page.
        f = os.path.join(P.D, "opened-alice")
        before = len(S.text_of(f).split())
        subprocess.run([S.BIN, "page", "--app"], env=P.env("alice"), capture_output=True, timeout=60, stdin=subprocess.DEVNULL)
        files = until(lambda: S.text_of(f).split()[before:] or None, 30)
        P.B("open", "alice3", file=files[-1], width=1440, height=900)
        P.click("alice3", "Open", ms=30000)
        P.click("alice3", "Write and answer here", ms=30000)
        # the code stands big under "This page is only for reading", where Send was
        code = until(lambda: P.do("alice3", "eval", js="[...document.querySelectorAll('p.big')].map(e=>e.textContent.trim()).find(t=>/^[A-Z0-9]{4,8}$/.test(t))||null"), 20)
        w = P.answer_window("alice", code)
        P.check("the window for Write and answer here speaks of the page that asked, not of a terminal or a command",
                "the one your own Huddle page shows now" in w and "the code Huddle's page shows" in w and "terminal" not in w
                and "huddle live" not in w, w)
        P.opened["alice3"] = True
        P.fill("alice3", "What should Claude do?", "From the new page")
        P.click("alice3", "Send to Claude")
        P.see("alice3", "fake reply to: From the new page", ms=30000)
        P.see("alice", "This page is only for reading", ms=30000)
        P.check("... the new page acts once she confirmed, and the first one only watches", True)
        # Codex is not on this computer: New session offers Claude Code alone, and sends nobody to a terminal.
        P.click("alice3", "Project")
        P.see("alice3", "New session", ms=30000)
        t = P.do("alice3", "eval", js="document.querySelector('#newsess')?.innerText||''")
        P.check("with no Codex here, New session neither offers it nor speaks of a terminal",
                "New session" in t and "Start Claude Code in" in t.replace("\n", " ") and "Codex" not in t and "terminal" not in t, t[:1500])
        P.shot("alice3", "new-session-no-codex")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def part_late():
    P = Part("late", {"alice": "mbp"})
    try:
        # the page's stream opens 2.5 s late after a reload, and the page keeps the code its tab showed to come back
        P.open_huddle("alice", init="(()=>{try{window.__was=JSON.parse(sessionStorage.getItem('huddle.again')||'{}').code}catch(e){}"
                      "const f=window.fetch;window.fetch=async(u,...a)=>{if(String(u)==='/events'&&window.__was)await new Promise(r=>setTimeout(r,2500));return f(u,...a)}})()")
        P.see("alice", "Work with someone in Claude Code.")
        P.fill("alice", "Your name", "alice")
        for _ in range(3):
            P.B("reload", "alice")
        was, origin = P.do("alice", "eval", js="[window.__was,location.origin]")
        r = urllib.request.Request(origin + "/claim", data=f"again={was}".encode(), method="POST",
                                   headers={"Origin": origin, "Content-Type": "application/x-www-form-urlencoded"})
        P.check("the request of an earlier reload is read late, and answered", urllib.request.urlopen(r, timeout=10).status == 200)
        time.sleep(3.5)
        # (a page Huddle refused looks for it after 3 s, and is loaded once more)
        def there():
            try:  # (asked while it loads, it has no answer)
                return P.do("alice", "eval", js="HUD.api.state().then(s=>!!s.machine,()=>false)")
            except Step:
                return False

        ok = until(there, 15)
        P.see("alice", "Work with someone in Claude Code.")
        t = P.text("alice")
        P.check("the tab's page comes back by itself, and does not say it closed",
                ok and "Work with someone in Claude Code." in t and "closed" not in t and "stopped" not in t, t[:600])
        P.B("reload", "alice")
        P.see("alice", "Work with someone in Claude Code.")
        P.check("... and a reload brings it back as before", True)
    except Step as e:
        P.check("the story goes on in the page", False, e)
    finally:
        P.finish()
    return P


def part_morning():
    P = Part("morning", {"alice": "mbp", "bob": "xps"})
    try:
        begin(P, "alice", "friends")
        P.click("alice", "One of our computers", loose=True)
        P.see("alice", "Run it on")
        port = 4400 + os.getpid() % 500
        P.fill("alice", "The address teammates reach it at", f"127.0.0.1:{port}")
        time.sleep(1.0)
        t = P.text("alice")
        P.check("the team's name that ends in s takes a bare apostrophe: friends’ computers, never friends’s",
                "friends’ computers" in t and "friends’s" not in t and "friends's" not in t, t[-900:])
        P.shot("alice", "relay-friends")
        P.click("alice", "Start friends")
        P.see("alice", "friends has started.", ms=60000)
        P.click("alice", "Copy the link")
        link = P.do("alice", "clipboard")
        paste(P, "bob", link)
        P.see("bob", "The link is for friends.")
        P.click("bob", "Join friends as bob")
        P.see("bob", "You are in friends.", ms=60000)
        P.see("alice", "Reached directly", ms=30000)
        P.click("alice", "Connect Claude Code")
        P.confirm("alice")
        P.see("alice", "Claude Code is connected.", ms=30000)
        # alice asks, on the page, for words for another computer of hers: the window is read whole
        P.click("alice", "Open the team")
        P.see("alice", "bob")
        P.click("alice", "Invite someone", loose=True)
        P.click("alice", "Make the words")
        code = P.code_shown("alice")
        w = P.answer_window("alice", code)
        P.check("the window for words for another computer speaks plain English and sends nobody to a terminal",
                re.search(r"A computer that uses (them|it) within 24 hours", w) and " are used" not in w and "terminal" not in w
                and "the code Huddle's page shows" in w and "each project alice is in" in w, w)
        P.see("alice", "for another computer of yours", ms=30000)
        made = P.text("alice")
        P.check("... and what it said it makes is what the page shows: four words, or a one-time link",
                ("Four words for another computer" in made) == ("four words" in w), [w[:200], made[-400:]])
        # the evening ends: alice's computer is off. In the morning bob's computer starts, and alice's is still off.
        P.cli("alice", "stop", timeout=60)
        P.cli("bob", "stop", timeout=60)
        time.sleep(1)
        P.open_huddle("bob")
        P.click("bob", "Open the team")
        P.see("bob", "cannot reach", ms=60000)
        rl = P.do("bob", "eval", js="HUD.state?.team?.relay||HUD.state?.relay")
        lede = P.do("bob", "eval", js="(document.querySelector('#scroll h1, h1')||{}).innerText||''")
        t = P.text("bob")
        P.check("bob's Team says it cannot reach friends’ relay, never friends’s",
                "cannot reach friends’ relay" in t and "friends’s" not in t, [t[:900], rl])
        P.check("... and says the relay runs on alice's mbp, which is off: Huddle knows where it is",
                "runs on alice’s mbp" in t.replace("\n", " ") and "Whoever runs" not in t, [t[:900], rl])
        P.check("... with no capital in the middle of a sentence", not re.search(r"[;,] [A-Z]", lede.replace("\n", " ")), lede)
        P.shot("bob", "morning-relay-off")
        P.do("bob", "size", width=720, height=900)
        time.sleep(0.6)
        P.shot("bob", "morning-relay-off-720")
        P.do("bob", "size", width=1440, height=900)
        P.says_true("bob", "the relay is off")
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


def part_stay():
    """A team is made, and joined, without Huddle starting again, under a name this Huddle did not go by before; a page
    that did not ask for it goes on too. Leaving does start it again, and joining after that works."""
    P = Part("stay", {"alice": "mbp", "bob": "xps"})
    try:
        begin(P, "alice", "acme", name="zoe")
        was = P.pid("alice")
        P.click("alice", "None yet", loose=True)
        P.do("alice", "eval", js="window.words9=[];new MutationObserver(()=>words9.push(document.querySelector('h1')?.innerText||'')).observe(document.body,{subtree:true,childList:true});true")
        t0 = time.time()
        P.click("alice", "Start acme", loose=True)
        P.see("alice", "acme has started.")
        took = time.time() - t0
        P.check("a team is there without Huddle starting again", P.pid("alice") == was and was, [was, P.pid("alice")])
        print(f"      made in {took:.1f} s", flush=True)
        heads = P.do("alice", "eval", js="[...new Set(words9)]")
        P.check("... and nothing on the page spoke of starting again", not any("again" in h for h in heads), heads)
        P.shot("alice", "stay-made")
        P.check("... under the name just typed, on the page and in a terminal",
                P.do("alice", "eval", js="HUD.state.me") == "zoe" and "zoe" in P.cli("alice", "team"), P.cli("alice", "team"))
        # bob joins from a terminal while his page still offers it: the page goes on by itself
        P.open_huddle("bob")
        P.see("bob", "Work with someone in Claude Code.")
        was = P.pid("bob")
        link = re.search(r"hd1-\S+", P.cli("alice", "link")).group(0)
        t0 = time.time()
        P.cli("bob", "join", link, "--as", "bea", "--no-setup")
        print(f"      joined from a terminal in {time.time() - t0:.1f} s", flush=True)
        P.see("bob", "You are in acme.")
        P.check("a join from a terminal did not start Huddle again, and the open page went on to the team",
                P.pid("bob") == was and P.do("bob", "eval", js="HUD.state.me") == "bea", [was, P.pid("bob")])
        P.shot("bob", "stay-joined")
        P.see("alice", "bea")
        P.cli("bob", "send", "zoe", "the build is green")
        P.see("alice", "the build is green")
        P.check("what bea writes reaches zoe, under those names", "bea" in P.text("alice"), P.text("alice")[:900])
        P.shot("alice", "stay-message")
        # leaving lets go of everything by starting again
        P.cli("bob", "leave")
        P.check("leaving starts Huddle again", until(lambda: P.pid("bob") not in (0, was), 20), [was, P.pid("bob")])
        was = P.pid("bob")
        P.cli("bob", "join", link, "--as", "ben", "--no-setup")
        P.check("... and joining after it, as someone else, does not", P.pid("bob") == was
                and "ben" in P.cli("bob", "team"), [was, P.pid("bob"), P.cli("bob", "team")])
    except Step as e:
        P.check("the story goes on in the page", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


PARTS = {"stay": part_stay, "again": part_again, "late": part_late, "first": part_first, "relay": part_relay, "states": part_states, "second": part_second, "third": part_third, "nowindow": part_nowindow, "twowin": part_twowin, "morning": part_morning}

if __name__ == "__main__":
    want = sys.argv[1:] or list(PARTS)
    done = []
    threads = [threading.Thread(target=lambda n=n: done.append(PARTS[n]())) for n in want]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    res = [r for P in done for r in P.results]
    bad = [f"{P.name}: {n}" for P in done for n, ok in P.results if not ok]
    print(f"{len(res) - len(bad)}/{len(res)} checks passed in {time.time() - T0:.0f} s")
    if bad or len(done) < len(want):
        print("Failed:\n  " + "\n  ".join(bad))
        sys.exit(1)
    if os.environ.get("HUDDLE_E2E_KEEP") != "1":
        import shutil
        shutil.rmtree(S.TOP, ignore_errors=True)
