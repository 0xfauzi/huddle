#!/usr/bin/env python3
"""Huddle's page as a hand feels it, which a still picture and a passing press do not show: with every answer of Huddle's
held back over a second, each control pressed shows something at once; nothing scrolls sideways or stands past its panel's
edge; and nothing is drawn as a gradient. One person alone with a long session, as the page looks for most of a day.

    python3 tests/e2e/page_feel.py [1440|720 ...]     both widths by default

Run it after `cargo build`. Needs node with playwright. Exits 1 if any check fails.
"""

import re
import sys
import time

import page_story as S
from page_day import Session, World

HELD = 1200  # ms each answer waits
SEEN = 400  # ms a press may take to show something (a hand feels 100; a busy test machine draws late)

# From the press on, the first frame that shows something else: what is drawn, its place and words, what is chosen. Not
# colours: a button lit under the pointer and let go says nothing about what it does.
WATCH = """(()=>{const look=()=>{let o='';for(const e of document.querySelectorAll('body *')){const own=[...e.childNodes].some(c=>c.nodeType===3&&c.data.trim());
 if(!own&&!/^(path|circle|line|rect|text|BUTTON|INPUT)$/.test(e.tagName)&&!e.id)continue;const r=e.getBoundingClientRect();if(!r.width&&!r.height)continue;
 const s=getComputedStyle(e);if(s.visibility==='hidden')continue;o+=[e.tagName,own?e.textContent:'',Math.round(r.x),Math.round(r.y),Math.round(r.width),e.getAttribute('aria-checked'),e.getAttribute('aria-expanded')].join()+';'}return o};
 window.__feel={at:null};addEventListener('pointerup',()=>{const t=performance.now(),was=look();const go=()=>{const n=performance.now()-t;if(look()!==was){window.__feel.at=Math.round(n);return}if(n<3000)requestAnimationFrame(go);else window.__feel.at=-1};requestAnimationFrame(go)},{once:true,capture:true});return 1})()"""

CONTROLS = """[...document.querySelectorAll('button,[role=switch],[role=radio]')].filter(e=>!e.disabled&&e.getAttribute('aria-hidden')!=='true'
 &&e.checkVisibility({opacityProperty:true,visibilityProperty:true})&&e.getAttribute('aria-checked')!=='true'&&e.getAttribute('aria-current')==null)
 .map(e=>(e.getAttribute('aria-label')||e.innerText||'').trim()).filter(Boolean)"""

SPOT = """(n=>{const e=[...document.querySelectorAll('button,[role=switch],[role=radio]')].find(e=>(e.getAttribute('aria-label')||e.innerText||'').trim()===n
 &&e.checkVisibility({opacityProperty:true,visibilityProperty:true}));if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
 return e.contains(document.elementFromPoint(x,y))?[x,y]:null})"""

SIDEWAYS = """(()=>{const o=[],d=document.scrollingElement;if(d.scrollWidth>d.clientWidth)o.push('the page '+d.scrollWidth+' > '+d.clientWidth);
 for(const e of document.querySelectorAll('body *')){const s=getComputedStyle(e);if(/auto|scroll/.test(s.overflowX)&&e.scrollWidth>e.clientWidth)o.push(e.tagName+'#'+e.id+'.'+e.className+' '+e.scrollWidth+' > '+e.clientWidth)}
 const S=document.querySelector('#side');if(S){const b=S.getBoundingClientRect();for(const e of S.querySelectorAll('*')){const r=e.getBoundingClientRect();
  /* (in the page's own column the field of an icon's press may stand out into the margin, its ink on the column's edge) */const R=S.classList.contains('in')&&e.closest('button')?innerWidth:b.left+S.clientWidth;if(r.width&&(r.right>R+.5||r.left<b.left-.5))o.push('in the panel: '+e.tagName+' '+(e.innerText||'').slice(0,30)+' '+Math.round(r.left-b.left)+' to '+Math.round(r.right-b.left)+' of '+S.clientWidth)}}
 return o.slice(0,8)})()"""

GRADIENTS = """[...document.querySelectorAll('linearGradient,radialGradient')].map(e=>e.id||e.tagName)"""

# how far under the header each page's headline begins, and how large it is
HEADS = """(()=>{const e=[...document.querySelectorAll('#p9 h1')].find(e=>e.getClientRects().length);if(!e)return null;
 return[Math.round(e.getBoundingClientRect().top-document.querySelector('header').getBoundingClientRect().bottom),getComputedStyle(e).fontSize]})()"""

SETTINGS = "[aria-label^='Settings of adhd']"
COMPUTER = "[aria-label='This computer']"
# what each place is, how to come to it, and which of its controls are pressed (never one that ends or removes something)
PLACES = [
    ("Project", None, r"^(Last hour|Last 15 minutes|All of today|Files|Turns|New project|Host it|What happened today|Ask for work|Hand over|Settings of)"),
    ("Project", SETTINGS, r"^(Something waits|Pushes|Commands|Changes|.*waits? for|Someone asks|A turn of yours|Work you asked|Quiet hours|On this computer|Close|.*repositor)"),
    ("Team", None, r"^(Invite|This computer|Write to everyone|Who may do what|What last week)"),
    ("Team", COMPUTER, r"^(refused|Names and words|an hour|Check again|See every check|Keep a folder|The full path|Network, storage)"),
    ("Session", None, r"^(Turn|File|Write to|Read the record)$"),
]


def world():
    P = World("feel", {"fauzi": "mac"})
    P.at(22, 30, -1)
    P.cli("fauzi", "init", "solo", "--as", "fauzi", "--no-setup")
    P.cli("fauzi", "setup", "--no-service")
    P.checkout("fauzi", "adhd")
    P.in_terminal("fauzi", "project", "create", "adhd", "--repo", "acme/adhd")
    P.at(0, 47)
    s = Session(P, "fauzi", "claude-code", "s-one", "adhd", "adhd-claude").start()
    note = "<task-notification>\n<status>completed</status>\n<summary>Background command \"Run the walk\" completed (exit code 0)</summary>\n</task-notification>"
    for i, asked in enumerate(["You are running on the owner's Mac, in their clone of the repository. Make the final message the full report.", "go",
                               note, note, "now the settings", note]):
        P.at(0, 47 + 2 * i)
        s.prompt(asked).edit(f"shots/{i:02d}-a-screen-with-a-long-name.png").run("npx playwright test")
        P.at(0, 48 + 2 * i)
        s.stop()
    P.real_time()
    time.sleep(1)
    return P


def come(P, place, panel):
    P.do("fauzi", "slow", wait=0)
    P.do("fauzi", "press", key="Escape")
    P.click("fauzi", place, within="Zoom", withinRole="navigation")
    time.sleep(0.9)
    if panel:
        P.do("fauzi", "eval", js=f"document.querySelector(\"#side\")||document.querySelector(\"{panel}\").click()")
        time.sleep(2 if panel == COMPUTER else 0.9)


def main(widths):
    P = world()
    try:
        P.open_huddle("fauzi", width=widths[0])
        for width in widths:
            P.do("fauzi", "size", width=width, height=900)
            time.sleep(0.6)
            heads = {}
            for to in ("team", "rights", "computer", "newproj", "recordcheck", "relaykeys"):
                P.do("fauzi", "eval", js=f"(HUD.nav.place('{to}'),1)")
                S.until(lambda: P.do("fauzi", "eval", js=f"HUD.nav.where()==='{to}'&&!!document.querySelector('#p9 h1')"), 10)
                time.sleep(0.4)
                heads[to] = P.do("fauzi", "eval", js=HEADS)
            P.check(f"{width}: every page's headline stands at one height, in one size",
                    None not in heads.values() and len({str(v) for v in heads.values()}) == 1, heads)
            for place, panel, which in PLACES:
                at = f"{width}, {place}" + {None: "", SETTINGS: ", its settings", COMPUTER: ", this computer"}[panel]
                come(P, place, panel)
                over = P.do("fauzi", "eval", js=SIDEWAYS)
                P.check(f"{at}: nothing goes past an edge or scrolls sideways", over == [], over)
                P.check(f"{at}: no gradients", P.do("fauzi", "eval", js=GRADIENTS) == [])
                names = [n for n in dict.fromkeys(P.do("fauzi", "eval", js=CONTROLS)) if re.search(which, n)]
                P.check(f"{at}: its controls are there", len(names) >= 2, names)
                late, pressed = [], 0
                for n in names:
                    come(P, place, panel)
                    spot = P.do("fauzi", "eval", js=f"{SPOT}({S.json.dumps(n)})")
                    if not spot:
                        continue
                    P.do("fauzi", "slow", wait=HELD)
                    P.do("fauzi", "eval", js=WATCH)
                    # an end of a bar does nothing until it is pulled: it is pulled, and must stand elsewhere while Huddle's answer is still held
                    slider = P.do("fauzi", "eval", js=f"(n=>{{const e=[...document.querySelectorAll('[role=slider]')].find(e=>e.getAttribute('aria-label')===n);return e?e.getAttribute('aria-valuenow'):null}})({S.json.dumps(n)})")
                    if slider is not None:
                        P.do("fauzi", "mouse", x=spot[0], y=spot[1], dx=30 if slider != "1440" else -30)
                        now = P.do("fauzi", "eval", js=f"document.querySelector('[role=slider][aria-label='+JSON.stringify({S.json.dumps(n)})+']').getAttribute('aria-valuenow')")
                        pressed += 1
                        if now == slider:
                            late.append((n, "not moved"))
                        P.do("fauzi", "slow", wait=0)
                        time.sleep(0.2)
                        continue
                    P.do("fauzi", "mouse", x=spot[0], y=spot[1], delay=40)
                    pressed += 1
                    took = None
                    end = time.time() + 5
                    while took is None and time.time() < end:
                        time.sleep(0.1)
                        took = P.do("fauzi", "eval", js="window.__feel?window.__feel.at:0")
                    if took is None or took < 0 or took > SEEN:
                        late.append((n, took))
                    P.do("fauzi", "slow", wait=0)
                    time.sleep(0.2)
                P.check(f"{at}: {pressed} controls each show something within {SEEN} ms while Huddle's answer is held {HELD} ms",
                        pressed >= 2 and not late, late or names)
                print('   ', names)
    except S.Step as e:
        P.check("the walk ran to its end", False, e)
    finally:
        P.do("fauzi", "slow", wait=0)
        P.finish()
    bad = [n for n, ok in P.results if not ok]
    print(f"{len(P.results) - len(bad)}/{len(P.results)} checks passed")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main([int(a) for a in sys.argv[1:]] or [1440, 720])
