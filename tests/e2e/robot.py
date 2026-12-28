#!/usr/bin/env python3
"""Uses a live session as two people would, in an order nobody wrote down, and checks what must always be true.

    python3 tests/e2e/robot.py [--seed N] [--steps N]

A failure prints its seed and every act, so that the same run can be made again (the acts are the same; how fast the
computer is, is not). What must be true after every few acts, whatever they were:

  sent     a prompt whose Send was pressed reaches Claude exactly once, and what was only typed never does
  drafts   what was typed and not sent is still in its box
  driver   both pages and Huddle name the same driver
  turns    both pages show the same prompts in the same order as Huddle keeps them
  reload   a page loaded again says what it said before: nothing on it was old, missing or made up
  answers  while Claude waits for an answer, the person it waits for has its buttons in the window
"""
import argparse
import difflib
import json
import os
import random
import re
import sys
import time

import page_back_live as L
import page_story as S

A = argparse.ArgumentParser()
A.add_argument("--seed", type=int, default=None)
A.add_argument("--steps", type=int, default=60)
SIZES = ((1440, 900), (720, 900), (1100, 760))
BOX = "document.querySelector('#msg')"


class Robot:
    def __init__(self, seed, steps):
        self.r, self.seed, self.steps = random.Random(seed), seed, steps
        self.P = S.Part(f"robot{seed}", {"alice": "mbp", "bob": "xps"})
        self.acts, self.n, self.sent, self.suggested, self.draft, self.unsent = [], 0, [], [], {"alice": "", "bob": ""}, []
        self.place = {"alice": "Session", "bob": "Session"}
        self.driver, self.faults, self.opened = "alice", [], False

    # ---- small things ----
    def ev(self, who, js):
        return L.ev(self.P, who, js)

    def fault(self, kind, what):
        self.faults.append(kind)
        self.P.check(f"{kind}, after act {len(self.acts)} of seed {self.seed}", False, f"{what}\nthe last acts: {self.acts[-12:]}")
        for w in ("alice", "bob"):
            self.P.shot(w, f"{kind}-{len(self.acts)}-{w}")

    def button(self, who, name):
        """Whether a button of this name can be pressed now."""
        return self.ev(who, "[...document.querySelectorAll('button')].some(b=>(b.getAttribute('aria-label')||b.textContent).trim()"
                            f"==={json.dumps(name)}&&b.offsetParent&&!b.disabled)")

    def words(self):
        self.n += 1
        return f"prompt {self.n}w " + " ".join(self.r.choice(("read", "the", "tests", "again", "and", "say", "what", "fails"))
                                               for _ in range(self.r.choice((2, 5, 40))))

    def at_session(self, who):
        if self.place[who] != "Session":
            self.P.click(who, "Session", within="Zoom", withinRole="navigation")
            self.place[who] = "Session"

    # ---- the acts: each says whether it could be done ----
    def type(self, who):
        self.at_session(who)
        if not self.ev(who, f"!!{BOX}?.offsetParent"):
            return False
        t = self.words()
        if self.draft[who]:
            self.unsent.append(self.draft[who])
        self.put(who, t)
        self.draft[who] = t

    def put(self, who, t):
        self.ev(who, f"(()=>{{const t={BOX};t.focus();t.select();return 1}})()")
        self.ev(who, f"document.execCommand('insertText',false,{json.dumps(t)})")

    def send(self, who):
        self.at_session(who)
        if not self.draft[who]:
            self.type(who)
        t, drives = self.draft[who], self.driver == who
        if not drives and who == "alice":
            return False  # (her box then offers Take back and send: `take` does that)
        if not self.ev(who, "(()=>{const b=document.querySelector('#send');return !!b?.offsetParent&&!b.disabled})()"):
            return False
        on = self.n % 3 == 0  # who writes on at once, while the send is still on its way, keeps those words
        if on:  # (Huddle's answer takes a second, as on a busy computer)
            self.ev(who, "(()=>{const f=window.fetch;window.fetch=(u,o)=>{const p=f(u,o);if(!/\\/api\\/(act|suggest)/.test(u))return p;"
                         "window.fetch=f;return new Promise(r=>setTimeout(r,1000)).then(()=>p)};return 1})()")
        self.press_send(who)
        self.draft[who] = ""
        (self.sent if drives else self.suggested).append(t)
        if on:
            self.type(who)
            time.sleep(1.2)

    def press_send(self, who):
        name = self.ev(who, "(b=>b.getAttribute('aria-label')||b.textContent.trim())(document.querySelector('#send'))")
        self.P.click(who, name, ms=8000)

    def ask(self, who):
        """The driver asks for a command that needs an answer; alice (the host) says yes or no, at once or later."""
        if self.driver != who or self.waiting():
            return False
        self.at_session(who)
        self.n += 1
        t = f"RUN: echo prompt {self.n}w" + (" and more of it" * self.r.choice((0, 0, 12)))
        if self.draft[who]:
            self.unsent.append(self.draft[who])
        self.put(who, t)
        self.press_send(who)
        self.draft[who] = ""
        self.sent.append(t)
        S.until(self.waiting, 20)

    def waiting(self):
        return self.ev("alice", "!!document.querySelector('#stop #yes')")

    def answer(self, who):
        if who != "alice":
            return False
        self.at_session("alice")
        if not self.waiting():
            return False
        time.sleep(1)  # (a press as a request appears is not taken)
        S.until(lambda: self.ev("alice", "HUD.settled()"), 5, 0.1)  # (rows still sliding to their place are not where they rest)
        if not self.ev("alice", "['#yes','#no'].every(q=>{const e=document.querySelector(q);if(!e)return true;const b=e.getBoundingClientRect();"
                                "return b.top>=0&&b.bottom<=innerHeight})"):
            self.fault("answers", "Claude waits for alice, and her answers are not in the window")
        self.ev("alice", "(c=>{if(c)c.scrollTop=c.scrollHeight})(document.querySelector('#stop .cmd'))")
        self.P.click("alice", self.r.choice(("Allow once", "Do not allow")), ms=8000)
        if not S.until(lambda: not self.waiting(), 15):
            self.fault("answers", "15 s after alice's answer the page still asks her")

    def look(self, who):
        p = self.r.choice(("Team", "Project", "Session", "Turn", "File"))
        if p in ("Turn", "File") and self.place[who] not in ("Session", "Turn", "File"):
            p = "Session"
        self.P.click(who, p, within="Zoom", withinRole="navigation")
        self.place[who] = p

    def reload(self, who):
        time.sleep(self.r.choice((0.3, 1, 2)))  # (a draft is kept half a second after the last key)
        self.P.do(who, "reload")
        self.drawn(who)

    def reopen(self, who):
        """The browser is closed, and Huddle opened again: only what Huddle itself kept is there."""
        if who == "alice":  # (each new page of hers needs Huddle's window, which opens three times in ten minutes at most)
            if self.opened:
                return False
            self.opened = True
        if not self.draft[who] and self.type(who) is False:
            return False
        time.sleep(1.2)
        self.P.do(who, "close")
        self.P.open_huddle(who)
        self.drawn(who)
        self.place[who] = None
        if not self.ev(who, "!!document.querySelector('#map:not([hidden])')"):
            # (a session with a request that waits for her says so instead)
            self.P.click(who, "Answer" if S.until(lambda: self.button(who, "Answer") or self.button(who, "Open"), 15) and self.button(who, "Answer") else "Open", ms=15000)
            self.drawn(who)
        self.place[who] = "?"
        if who == "alice":
            self.at_session("alice")
            self.P.click("alice", "Let this page act", ms=15000)
            self.P.confirm("alice")
            if not self.P.B("wait", "alice", js="!!document.querySelector('#msg')?.offsetParent", ms=20000).get("ok"):
                self.fault("reopen", "alice's new page may act, and shows no box to write in")

    def drawn(self, who):
        """A person waits until the page is there before they press anything on it."""
        if not self.P.B("wait", who, js="!!document.querySelector('#map:not([hidden]) #ends .end,#p9:not([hidden]) *,#proj:not([hidden]) section')", ms=20000).get("ok"):
            self.fault("reload", f"{who}'s page does not come back within 20 s")
        time.sleep(0.5)

    def size(self, who):
        w, h = self.r.choice(SIZES)
        self.P.do(who, "size", width=w, height=h)

    def let(self, who):
        if self.driver != "alice" or who != "alice":
            return False
        self.at_session("alice")
        self.at_session("bob")
        if not self.button("alice", "Let drive"):
            return False
        if self.waiting():  # (the wheel then passes only when the turn ends: page_back_live.py, part heldprompt)
            return False
        L.let_drive(self.P)
        self.driver = "bob"

    def take(self, who):
        if self.driver != "bob":
            return False
        self.at_session(who)
        name = "Take back" if who == "alice" else "Give back"
        if not self.button(who, name):
            return False
        had = self.waiting()
        self.P.click(who, name)
        self.driver = "alice"
        time.sleep(1)
        if had:  # what bob sent and Claude had not begun is dropped with the wheel, and his page says so
            gone = [t for t in self.sent if not self.reached(t)]
            self.sent = [t for t in self.sent if t not in gone]
            self.unsent += gone
            if who == "alice" and gone and not S.until(lambda: "took the wheel back" in self.P.text("bob"), 10):
                self.fault("sent", f"{gone} was dropped, and bob's page does not say so")

    def rest(self, who):
        time.sleep(self.r.choice((0.2, 1, 3)))

    ACTS = (("type", 5), ("send", 6), ("ask", 5), ("answer", 6), ("look", 5), ("reload", 2), ("reopen", 2), ("size", 2),
            ("let", 5), ("take", 2), ("rest", 2))

    # ---- what must be true ----
    def heard(self):
        """What Claude was given, and whether it is done with it: read from its stand-in's own log, not from Huddle."""
        said, open_ = [], 0
        for l in S.text_of(os.path.join(self.P.D, "stream-alice.log")).splitlines():
            try:
                m = json.loads(l)
            except ValueError:
                continue  # (a line still being written)
            g = m["msg"]
            if m["dir"] == "in" and g.get("type") == "user":
                c = g["message"]["content"]
                said.append(c if isinstance(c, str) else "".join(x.get("text", "") for x in c))
                open_ += 1
            elif m["dir"] == "out" and g.get("type") == "result":
                open_ -= 1
        return said, open_

    def reached(self, t):
        return sum(len(re.findall(re.escape(t) + r"(?! ?\w)", x)) for x in self.heard()[0])

    def settle(self):
        """Every prompt sent has reached Claude, Claude is done with all of them, and nothing waits for an answer."""
        self.at_session("alice")  # (what waits for her stands there)
        t = time.time()
        while time.time() - t < 40:
            if self.waiting():
                self.answer("alice")
                self.acts.append("alice answer (to settle)")
            if self.heard()[1] == 0 and all(self.reached(x) for x in self.sent):
                return
            time.sleep(0.5)
        self.fault("settle", f"after 40 s Claude still works, or a prompt has not reached it: {self.heard()}")

    def shown(self, who):
        return self.ev(who, "[...document.querySelectorAll('#map .ask b')].map(b=>b.textContent)")

    def lines(self, who):
        """The page's words without the clock and what is said once."""
        t = self.ev(who, "(()=>{const o=[...document.querySelectorAll('#tell')].map(e=>[e,e.style.display]);o.forEach(([e])=>e.style.display='none');"
                         "const t=document.body.innerText;o.forEach(([e,d])=>e.style.display=d);return t})()") or ""
        # offered once, as the wheel comes back: a word on why
        t = re.sub(r"Why, for \w+ \(optional\)\n+Send to \w+\n+Not now\n", "", t)
        t = re.sub(r"\b\d\d:\d\d\b", "HH:MM", t)
        t = re.sub(r"What you typed here before is back in the box\.\s*Huddle kept it on this computer\.", "", t)
        return [x.strip() for x in t.split("\n") if x.strip() and x.strip() != "HH:MM"]

    def true(self):
        self.settle()
        for t in self.sent:
            n = self.reached(t)
            if n != 1:
                self.fault("sent", f"{t!r} reached Claude {n} times")
        for t in self.unsent + [d for d in self.draft.values() if d]:
            if self.reached(t):
                self.fault("sent", f"{t!r} was only typed, and reached Claude")
        for w in ("alice", "bob"):
            self.at_session(w)
        time.sleep(1.2)
        for w in ("alice", "bob"):
            v = self.ev(w, f"{BOX}?.value")
            if v is not None and v != self.draft[w]:
                self.fault("drafts", f"{w} typed {self.draft[w]!r}; the box holds {v!r}")
                self.draft[w] = v
            d = self.ev(w, "[...document.querySelectorAll('#ends .end')].map(e=>e.innerText.replace(/\\s+/g,' ')).find(t=>/ drives?\\b/.test(t))||''")
            who = "alice" if (d.startswith("You") and w == "alice") or d.startswith("alice") else "bob"
            if not d or who != self.driver:
                self.fault("driver", f"{w}'s page: {d!r}; {self.driver} drives")
        a, b = self.shown("alice"), self.shown("bob")
        cut = lambda l: [re.sub(r"[\u2026.]+$", "", x)[:24] for x in l]
        if cut(a) != cut(b) and len(a) == len(b):
            self.fault("turns", f"alice reads {a}\nbob reads {b}")
        # reload: what the page says once it is still, and what it says loaded again
        for w in ("alice", "bob"):
            x = self.still(w)
            self.P.do(w, "reload")
            self.drawn(w)
            y = self.still(w)
            if x != y:
                self.fault("reload", f"{w}'s page changes when it is loaded again:\n" + "\n".join(
                    d for d in difflib.unified_diff(x, y, "before", "after", lineterm="", n=1)))

    def still(self, who):
        """The page's words once they no longer change (it hears of some things a few seconds late)."""
        x, since, t = self.lines(who), time.time(), time.time()
        while time.time() - since < 2.5 and time.time() - t < 20:
            time.sleep(0.5)
            y = self.lines(who)
            if y != x:
                x, since = y, time.time()
        return x

    def run(self):
        P = self.P
        try:
            L.live_pair(P)
            self.sent.append("Say hello")
            names, weights = zip(*self.ACTS)
            for i in range(self.steps):
                for _ in range(20):  # (until one that can be done now)
                    who, act = self.r.choice(("alice", "bob")), self.r.choices(names, weights)[0]
                    self.acts.append(f"{who} {act}")
                    try:
                        if getattr(self, act)(who) is not False:
                            break
                        self.acts.pop()
                    except S.Step as e:
                        self.fault("act", f"{who} could not {act}: {str(e)[:900]}")
                        break
                if i % 12 == 11:
                    was = len(self.faults)
                    self.true()
                    P.check(f"all true after act {i + 1}", len(self.faults) == was)
                if len(self.faults) > 6:
                    break
        except Exception as e:  # noqa: BLE001
            P.check(f"the run went through (seed {self.seed})", False, repr(e)[:1500] + f"\n{self.acts[-12:]}")
            for w in P.opened:
                P.shot(w, f"stopped-{w}")
        finally:
            print("acts:", json.dumps(self.acts), flush=True)
            P.finish()
        return P


if __name__ == "__main__":
    a = A.parse_args()
    seed = a.seed if a.seed is not None else int(time.time()) % 100000
    print(f"seed {seed}", flush=True)
    P = Robot(seed, a.steps).run()
    bad = [n for n, ok in P.results if not ok]
    print(f"{len(P.results) - len(bad)}/{len(P.results)} checks passed (seed {seed})")
    sys.exit(1 if bad or not P.results else 0)
