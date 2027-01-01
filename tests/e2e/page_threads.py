"""Several questions at once in one conversation, as two people use it: alice on mbp, bob on xps, each with a HOME and
HUDDLE_HOME of their own, real daemons and a real browser; their agents are Huddle's MCP server beside a session id.
Uses Part from page_story.py.

    build && clean python3 tests/e2e/page_threads.py

- A plain back and forth stays as it was: no thread is drawn where nobody mixed questions up.
- Two questions answered in mixed order: each question keeps its answers, folded to the last one; opened, all of them.
- An answer whose question this computer does not have says so; answers that arrive out of order sit after their question.
- Alice answers one thread from the page: bob's agent gets it as the answer to that message. What she half wrote in one
  thread stays with it while she writes in another.
- Bob answers the same question from a second computer of his: the answer joins that question's thread.
- A message line in the day drawing opens the conversation at that message.
- A conversation of days ago opens again, also while bob's Huddle is stopped.
- Opened again, the page says once that a message is held for her.
- `huddle history clear` empties the conversation and the day at once.
- Taken out of the project, the conversation she had open closes and says why.
"""
import os, re, sqlite3, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from page_story import Part, team_cli, checkout, until
from page_messages import Agent, api

P = Part("threads", {"alice": "mbp", "bob": "xps", "bob2": "xps2"})
P.delivers("alice", "bob", "bob2")
ULID = re.compile(r"\b[0-9A-HJKMNP-TV-Z]{26}\b")


CROSS = """(()=>{const el=[...document.querySelectorAll('#threads > g[data-m] > path.f')],ps=el.map(p=>{const n=p.getTotalLength(),P=[];
  for(let s=0;s<=n;s+=1){const q=p.getPointAtLength(s);P.push([q.x,q.y])}return P}),
  nm=i=>el[i].parentNode.dataset.m.slice(-4)+'('+[ps[i][0],ps[i].at(-1)].map(q=>q.map(Math.round).join(',')).join('>')+')';let narrow=[];
 for(let i=0;i<ps.length;i++)for(let j=i+1;j<ps.length;j++){const A=ps[i],B=ps[j];for(let a=1;a<A.length;a++)for(let b=1;b<B.length;b++){
  const p=A[a-1],q=A[a],r=B[b-1],t=B[b],e=(q[0]-p[0])*(t[1]-r[1])-(q[1]-p[1])*(t[0]-r[0]);if(!e)continue;
  const u=((r[0]-p[0])*(t[1]-r[1])-(r[1]-p[1])*(t[0]-r[0]))/e,v=((r[0]-p[0])*(q[1]-p[1])-(r[1]-p[1])*(q[0]-p[0]))/e;
  if(u>=0&&u<1&&v>=0&&v<1){let g=Math.abs(Math.atan2(q[1]-p[1],q[0]-p[0])-Math.atan2(t[1]-r[1],t[0]-r[0]))%Math.PI;g=Math.min(g,Math.PI-g)*180/Math.PI;
   if(g<25)narrow.push([Math.round(g),nm(i),nm(j)])}}}
 return {n:ps.length,narrow,halo:document.querySelectorAll('#threads path.gap').length}})()"""


def js(who, code):
    return P.do(who, "eval", js=code)


def send(ag, to, text, reply=None):
    out = ag.tool("send_message", to=to, message=text, **({"reply_to": reply} if reply else {}))
    ids = ULID.findall(out)
    if not ids:
        raise RuntimeError(f"not sent: {out}")
    time.sleep(0.3)
    return ids[0]


def panel(who="alice", person="bob"):
    """Opens who's conversation with person's agent; its words once drawn."""
    js(who, "document.querySelector('[data-z=project]')?.click();1")
    until(lambda: js(who, "!!HUD.core.view()?.sessions?.find(s=>s.person===%r)" % person), 30)
    js(who, "(()=>{const s=HUD.core.view().sessions.find(s=>s.person===%r&&s.label==='api-claude');"
            "HUD.core.openSide({talk:s.id});return 1})()" % person)
    return until(lambda: js(who, "document.querySelector('#side .talk')?.innerText||''"), 15) or ""


def threads(who="alice"):
    """The threads drawn in the open conversation: its question's words and its answers' count shown."""
    return js(who, "[...document.querySelectorAll('#side .th9')].map(t=>({q:t.querySelector('.q9')?.innerText||'',"
                   "a:t.querySelectorAll('.a9').length,more:t.querySelector('.ans9>.m9')?.innerText||''}))")


def press(who, words):
    return js(who, "(()=>{const b=[...document.querySelectorAll('#side button')].find(b=>(b.getAttribute('aria-label')||b.textContent).includes(%r));"
                   "if(!b)return false;b.click();return true})()" % words)


def field(who="alice"):
    return js(who, "document.querySelector('#side textarea')?.value")


def write(who, text):
    js(who, "(()=>{const t=document.querySelector('#side textarea');t.focus();t.value=%r;"
            "t.dispatchEvent(new Event('input',{bubbles:true}));return 1})()" % text)


# per thread: how many line paths, how many dots, how many line ends, and the farthest a line's end is from a dot
JOINS = """[...document.querySelectorAll('#side .th9')].map(li=>{const o=li.getBoundingClientRect(),
 dots=[...li.querySelectorAll('i.dt9')].map(d=>{const r=d.getBoundingClientRect();return[r.left+r.width/2-o.left,r.top+r.height/2-o.top]}),
 ps=li.querySelectorAll(':scope>svg.br9 path'),d=ps[0]?.getAttribute('d')||'',
 ends=[...d.matchAll(/H([-\\d.]+)/g)].length,
 hs=[...d.matchAll(/C[^H]*? ([-\\d.]+) ([-\\d.]+)H([-\\d.]+)/g)].map(m=>[+m[3],+m[2]]),
 st=[...d.matchAll(/M([-\\d.]+) ([-\\d.]+)/g)].map(m=>[+m[1],+m[2]]),
 near=p=>Math.min(...dots.map(q=>Math.hypot(q[0]-p[0],q[1]-p[1])));
 bb=ps[0]?.getBBox(),xs=dots.map(q=>q[0]),ys=dots.map(q=>q[1]),
 inside=!!bb&&bb.x>=Math.min(...xs)-1&&bb.x+bb.width<=Math.max(...xs)+1&&bb.y>=Math.min(...ys)-1&&bb.y+bb.height<=Math.max(...ys)+1;
 return{paths:ps.length,dots:dots.length,ends,inside,bb:bb&&[bb.x,bb.y,bb.width,bb.height].map(v=>+v.toFixed(1)),xs,ys,off:Math.max(0,...hs.map(near),...st.map(near))}})"""


def body():
    team_cli(P)
    for w in ("alice", "bob"):
        P.cli(w, "setup", "--no-service")
    ca, cb = checkout(P, "alice"), checkout(P, "bob")
    P.cli("alice", "project", "create", "api", "--repo", "acme/api")
    P.cli("alice", "project", "add", "api", "bob")
    until(lambda: "api" in P.cli("bob", "project"), 30)
    a1, b1 = Agent(P, "alice", ca), Agent(P, "bob", cb)
    a1.prompt("Make the parser faster")
    b1.prompt("Fix the flaky login test")
    until(lambda: P.cli("alice", "who", "--all").count("claude") >= 2, 30)
    A, B = "alice/api-claude", "bob/api-claude"

    # a plain back and forth: as it was
    q0 = send(a1, B, "Which branch has the retry fix?")
    send(b1, A, "retry-fix-2, rebased this morning.", q0)
    P.open_huddle("alice")
    t = panel()
    P.check("a plain back and forth: no thread is drawn", "retry-fix-2" in t and threads() == [], t[:300])

    # two questions answered in mixed order
    q2 = send(a1, B, "Is the flaky login test yours?")
    q3 = send(a1, B, "Can you look at the parser change before Friday?")
    send(b1, A, "Yes, mine. It fails when the clock moves.", q2)
    send(b1, A, "Looking now. The lexer allocates per token.", q3)
    r3b = send(b1, A, "Second look: reuse one buffer for every token, which halves the time.", q3)
    th = until(lambda: (lambda x: x if len(x) == 2 and x[1]["more"] else None)(threads()), 20) or threads()
    P.check("mixed: two threads, each question with its answers, folded to the last",
            len(th) == 2 and "flaky login" in th[0]["q"] and "parser change" in th[1]["q"] and "Show both replies" in th[1]["more"], th)
    P.shot("alice", "mixed")
    press("alice", "Show both replies")
    th = threads()
    P.check("opened, the thread shows all its answers", th and th[-1]["a"] == 2, th)
    time.sleep(1)  # (the rows glide to their place first)
    j = js("alice", JOINS)
    P.check("each thread is one line, from the question's dot into each answer's dot", j and all(
        x["paths"] == 1 and x["inside"] and x["ends"] == x["dots"] - 1 and x["off"] < 1 for x in j), j)

    # the page's grouping itself: a missing question, answers that arrive before their question
    g = js("alice", "(()=>{const m=(id,at,reply)=>({id,at,reply,text:id});const G=HUD.threads.group;"
                    "const a=G([m('q1',1),m('q2',2),m('x',3,'gone'),m('r1',4,'q1'),m('r2',5,'q2')]);"
                    "const b=G([m('r1',1,'q1'),m('q1',2),m('q2',3),m('r2',4,'q2')]);"
                    "const f=e=>e.t?'T:'+e.t.q?.id+'/'+e.t.answers.map(x=>x.id):e.m.id+(e.gone?'(gone)':'');"
                    "return {a:a.entries.map(f),b:b.entries.map(f)}})()")
    P.check("an answer to a message this computer does not have is told apart; early answers sit after their question",
            g and "x(gone)" in g["a"] and "T:q1/r1" in g["a"] and g["b"] == ["q1", "r1", "q2", "r2"], g)

    c = js("alice", "(()=>{const h=HUD.core.h,one=m=>h('li',{},h('small',{},h('b',{},'x')),h('p',{},m.text)),"
                    "m=(id,at,reply,to)=>({id,at,reply,text:id,fromHost:'bob',toHost:to}),"
                    "th=L=>HUD.threads.list(L,one,{conv:'t'}).ol.querySelector('.th9')?.style.getPropertyValue('--th');"
                    "return [th([m('x1',1,'gone','alice'),m('y',2),m('x2',3,'gone','alice')]),HUD.core.col('alice'),"
                    "th([m('x1',1,'gone','alice'),m('y',2),m('x2',3,'gone','carol')])]})()")
    P.check("a question not here: its thread in the colour of whom its answers went to, else grey, never the answerer's",
            c and c[0] == c[1] and c[2] == "var(--mid)", c)

    # answering one thread from the page; drafts kept per thread
    press("alice", "Answer")  # the first thread's
    write("alice", "Half a note about the clock")
    js("alice", "document.activeElement?.blur();1")
    btn = js("alice", "[...document.querySelectorAll('#side .an9 button')].length")
    js("alice", "document.querySelectorAll('#side .an9 button')[%d].click();1" % (btn - 1))
    empty = field()
    write("alice", "Thanks, the buffer change is good to merge.")
    sent = press("alice", "Send the answer")
    got = b1.inbox_until("buffer change is good", 20)
    P.check("an answer from the page reaches bob's agent as the answer to his message",
            sent and "buffer change is good" in got and r3b in got, got[-400:])
    press("alice", "Answer")
    back = field()
    P.check("a half written answer stays with its thread", empty == "" and back == "Half a note about the clock",
            [empty, back])
    js("alice", "document.activeElement?.blur();1")
    press("alice", "Write a new message instead")
    P.check("leaving the thread gives the plain field back", field() == "", field())
    write("alice", "")

    # one person on two computers: bob answers the same question from his second computer, xps2
    ticket = re.search(r"(hd1-\S+)", P.cli("bob", "invite", "--me"))
    out = P.cli("bob2", "join", ticket.group(1) if ticket else "?", "--as", "bob", "--no-setup")
    P.cli("bob2", "setup", "--no-service")
    until(lambda: "api" in P.cli("bob2", "project"), 60)
    until(lambda: "xps2" in P.cli("alice", "team"), 40)
    until(lambda: re.search(r"alice [^\n]*\n\s+api-claude ", P.cli("bob2", "who", "--all")), 40)
    b3 = Agent(P, "bob2", checkout(P, "bob2"))
    b3.prompt("Look at the login test from the other laptop")
    until(lambda: "xps2" in P.cli("alice", "who", "--all"), 30)
    send(b3, A, "From my other laptop: the clock test also fails on Windows.", q2)
    t = until(lambda: (lambda x: x if "other laptop" in x else None)(
        js("alice", "document.querySelector('#side .talk')?.innerText||''")), 20) or ""
    th = [x for x in threads() if "flaky login" in x["q"]]
    P.check("bob answers the same question from his second computer: it joins that question's thread, saying from where",
            "other laptop" in t and " on xps2, " in t and th and "Show both replies" in th[0]["more"], [out[-200:], th, t[-500:]])
    press("alice", "Show both replies")
    time.sleep(1)  # (the rows glide to their place: the lines meet the dots once they stand)
    j = js("alice", JOINS)
    P.check("threads opened and moved: each line still ends in its dots", j and len(j) == 2 and all(
        x["paths"] == 1 and x["inside"] and x["ends"] == x["dots"] - 1 and x["off"] < 1.5 for x in j), j)
    P.shot("alice", "two-computers")
    b3.close()

    # a line in the day drawing opens the conversation at its message
    press("alice", "Close")
    time.sleep(1)
    # the day's threads between the same two strands (here eight within a minute) run side by side: measured on the
    # browser's own geometry of the drawn paths, no two cross at under 25 degrees, and none is cut by an outline
    x = js("alice", CROSS)
    P.check("five threads and more between two strands within a minute: none crosses another at a narrow angle",
            x and x["n"] >= 5 and not x["narrow"] and not x["halo"], x)
    hit = js("alice", "(()=>{const g=document.querySelector('#cv g[data-m=\"%s\"] path.hit');if(!g)return false;"
                      "g.dispatchEvent(new MouseEvent('click',{bubbles:true}));return true})()" % q2)
    at = until(lambda: js("alice", "document.querySelector('#side li.at')?.innerText||''"), 10) or ""
    P.check("a message line in the day opens its conversation at that message", hit and "flaky login" in at, [hit, at])
    P.shot("alice", "jump")

    # days ago, with bob's Huddle stopped
    db = os.path.join(P.hh("alice"), "network.db")
    with sqlite3.connect(db) as c:
        n = c.execute("UPDATE mail_kept SET sent_at = sent_at - 2*86400000 WHERE id IN (?, ?)", (q0, q2)).rowcount
    P.cli("bob", "stop")
    P.open_huddle("alice")
    panel()
    t = until(lambda: (lambda x: x if "retry fix?" in x else None)(js("alice", "document.querySelector('#side .talk')?.innerText||''")), 15) or ""
    P.check("a conversation of days ago opens again while bob is away",
            n == 2 and "Which branch has the retry fix?" in t and "flaky login" in t, t[:400])
    P.shot("alice", "days-ago-away")
    P.cli("bob", "start")
    until(lambda: "bob" in P.cli("alice", "who", "--all"), 30)

    # opened again, the page says once what is held
    r = api(P, "alice", "inbound('bob','hold')")
    P.check("alice holds bob's messages", not (r or {}).get("error"), r)
    send(b1, A, "Held one: please look at the cache.")
    until(lambda: "cache" in P.cli("alice", "held"), 20)
    P.open_huddle("alice")
    told = until(lambda: js("alice", "document.querySelector('#tell')?.innerText||''"), 15) or ""
    P.check("opened again, the page says a message is held", "Held message from" in told, told)

    # cleared: gone from the conversation and the day at once
    P.cli("alice", "history", "clear")
    P.open_huddle("alice")
    t = panel()
    lines = js("alice", "document.querySelectorAll('#cv path.hit').length")
    P.check("history clear: the conversation and the day are empty", "retry-fix-2" not in t and "flaky" not in t
            and lines == 0, [t[:300], lines])

    # taken out of the project: the open conversation closes, and says why
    P.open_huddle("bob")
    panel("bob", "alice")
    P.cli("alice", "project", "remove", "api", "bob")
    closed = until(lambda: js("bob", "!document.querySelector('#side .talk')"), 30)
    P.check("taken out of the project, the conversation closes", closed, js("bob", "document.querySelector('#side')?.innerText"))
    a1.close()
    b1.close()


try:
    body()
finally:
    P.finish()
sys.exit(0 if P.results and all(ok for _, ok in P.results) else 1)
