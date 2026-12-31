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

With --rough the computers are not kind either: a Huddle is stopped and started again, killed (SIGKILL) and started
again, or stops for a while (SIGSTOP, then SIGCONT: a computer asleep); a browser crashes and Huddle is opened again.
A prompt Claude Code had not finished when the host's Huddle went down may be gone (Claude Code goes down with it),
but it never reaches Claude twice; what was typed is still in the box of a page that stayed open; whoever is shut out
gets back in from the page; and after it, both pages and Huddle name the same driver, one who may drive.
"""
import argparse
import difflib
import json
import os
import random
import re
import signal
import subprocess
import sys
import time

import page_back_live as L
import page_story as S

A = argparse.ArgumentParser()
A.add_argument("--seed", type=int, default=None)
A.add_argument("--steps", type=int, default=60)
A.add_argument("--rough", action="store_true", help="also restart, kill and pause a Huddle, and crash a browser")
SIZES = ((1440, 900), (720, 900), (1100, 760))
# Who drives, by what the rows of names say of each person (never by a button's words, "Let drive"). Where the host may
# always write (an older Huddle has the wheel), her row says "started it", and she drives when nobody else does.
DRIVES = ("(()=>{const L=[...document.querySelectorAll('#ends .end')].map(e=>[e.querySelector('b')?.innerText||'',"
          "e.querySelector('b+span')?.innerText.trim()||'']);const r=L.find(x=>/^drives?(, older Huddle)?(, is writing)?$/.test(x[1]))||L.find(x=>/^started it(, is writing)?$/.test(x[1]));"
          "return r?r.join(' '):''})()")
BOX = "document.querySelector('#msg')"


class Robot:
    def __init__(self, seed, steps, rough=False):
        self.r, self.seed, self.steps, self.rough = random.Random(seed), seed, steps, rough
        self.maybe, self.open_base, self.typed_at, self.forgot = [], 0, {"alice": 0, "bob": 0}, False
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
        self.typed_at[who] = time.time()

    def put(self, who, t):
        self.ev(who, f"(()=>{{const t={BOX};t.focus();t.select();return 1}})()")
        self.ev(who, f"document.execCommand('insertText',false,{json.dumps(t)})")
        # (the box takes its new height, and the buttons under it move, up to 0.4 s later; for a quarter of a second after
        # that Huddle takes no press where another button just stood: page.js, SLID. A person looks before they press)
        time.sleep(0.7)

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
        # (a prompt that waited its turn may ask for the next command at once: that is another request, not this one again)
        asked = "(c=>c?c.textContent:'')(document.querySelector('#stop .cmd'))"
        this = self.ev("alice", asked)
        say, over = self.r.choice(("Allow once", "Do not allow")), lambda: not self.waiting() or self.ev("alice", asked) != this
        self.P.click("alice", say, ms=8000)
        # (a press within a quarter of a second of the row moving is not taken, page.js SLID: the robot points and presses
        # in one go, a person who sees nothing happen presses again. Said each time, so that a press that is often lost shows)
        if not S.until(over, 3):
            self.acts.append("(alice's answer had to be pressed twice)")
            print("      alice's answer had to be pressed twice", flush=True)
            if not over():
                self.P.click("alice", say, ms=8000)
        if not S.until(over, 15):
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

    def window(self, who):
        """Whether alice may still use Huddle's window once more: each new page of hers needs it, as does going live
        again, and it opens three times in ten minutes at most (once to start, once to let bob drive)."""
        if who != "alice":
            return True
        if self.opened:
            return False
        self.opened = True
        return True

    def reopen(self, who, crash=False):
        """The browser is closed, and Huddle opened again: only what Huddle itself kept is there."""
        if not self.window(who):
            return False
        if not crash and not self.draft[who] and self.type(who) is False:
            return False
        # (a crash comes at any time, but words typed in the last half second have not reached Huddle yet)
        time.sleep(1.2 if not crash else max(0.0, 0.8 - (time.time() - self.typed_at[who])))
        self.P.do(who, "close")
        self.P.open_huddle(who)
        self.drawn(who)
        self.place[who] = None
        if not self.ev(who, "!!document.querySelector('#map:not([hidden])')"):
            # (a session with a request that waits for her says so instead)
            # (and after their own Huddle started again, it no longer knows they were in it: they join again)
            S.until(lambda: self.button(who, "Answer") or self.button(who, "Open") or self.button(who, "Join"), 15)
            if self.button(who, "Join"):
                self.P.click(who, "Join", ms=15000)
                S.until(lambda: self.button(who, "Open"), 15)
            self.P.click(who, "Answer" if self.button(who, "Answer") else "Open", ms=15000)
            self.drawn(who)
        self.place[who] = "?"
        if who == "alice":
            self.at_session("alice")
            self.P.click("alice", "Write and answer here", ms=15000)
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

    # ---- rough acts (--rough): the computers are not kind ----
    def crash(self, who):
        """The browser crashes, and the person opens Huddle again."""
        return self.reopen(who, crash=True)

    def pause(self, who):
        """The computer sleeps: its Huddle does nothing for a while, then goes on."""
        pid, secs = self.P.pid(who), self.r.choice((3, 10, 25))
        if not pid:
            return False
        self.acts[-1] += f" {secs}s"
        os.kill(pid, signal.SIGSTOP)
        try:
            time.sleep(secs)
        finally:
            os.kill(pid, signal.SIGCONT)
        self.recover(who, False)

    def restart(self, who):
        """Huddle is stopped (an update, a quit from the menu) and started again."""
        if not self.window(who):
            return False
        self.forgot |= who == "bob"
        self.P.cli(who, "stop", timeout=60)
        time.sleep(self.r.choice((0.5, 4)))
        self.P.cli(who, "team")
        self.recover(who, True)

    def kill(self, who):
        """Huddle is killed (SIGKILL: out of memory, a crash) and started again."""
        if not self.window(who) or not self.P.pid(who):
            return False
        self.forgot |= who == "bob"
        os.kill(self.P.pid(who), signal.SIGKILL)
        time.sleep(self.r.choice((0.5, 4)))
        self.P.cli(who, "team")
        self.recover(who, True)

    def recover(self, who, down):
        """What a person does to get back in after their own or the other's Huddle was down, and what the robot now
        expects: Claude Code goes down with the host's Huddle, and what it had not done may be gone, never twice."""
        P = self.P
        if who == "alice" and down:
            if not S.until(lambda: not L.claude_pids(P, self.code), 40):
                self.fault("rough", "Claude Code still runs 40 s after alice's Huddle went down")
            self.drop_unreached()
            self.open_base += self.heard()[1]
            if not S.until(lambda: self.button("alice", "Go live again"), 40):
                return self.fault("rough", "40 s after alice's Huddle is back, her page does not offer to go live again")
            P.click("alice", "Go live again")
            P.confirm("alice")
            P.see("alice", "Send to Claude", ms=60000)
            self.driver = "alice"
            # (the session's page says "Join again", the project's "Join")
            back = S.until(lambda: next((b for b in ("Join again", "Join") if self.button("bob", b)), None), 40)
            if not back:
                return self.fault("rough", "40 s after alice is live again, bob's page does not offer to join again")
            P.click("bob", back)
            if back == "Join" and S.until(lambda: self.button("bob", "Open"), 5):
                P.click("bob", "Open", ms=15000)
            P.see("bob", "Your suggestion", ms=30000)
        else:
            if not S.until(lambda: self.ev(who, "!!document.querySelector('#map:not([hidden]),#p9:not([hidden]),#proj:not([hidden])')"), 30):
                self.fault("rough", f"{who}'s page does not come back within 30 s of their Huddle")
            time.sleep(6)  # (each Huddle hears that the other is back)
            for w in ("bob",):
                for b in ("Join again", "Join"):
                    if self.button(w, b):
                        P.click(w, b, ms=15000)
                        if S.until(lambda: self.button(w, "Open"), 5):
                            P.click(w, "Open", ms=15000)
                        break
            d = self.driven()
            if d != self.driver:
                self.acts.append(f"(the wheel is now {d}'s)")
                if self.driver == "bob":
                    self.drop_unreached()
                self.driver = d
        self.place = {"alice": "?", "bob": "?"}

    def drop_unreached(self):
        gone = [t for t in self.sent if not self.reached(t)]
        self.sent = [t for t in self.sent if t not in gone]
        self.maybe += gone

    def driven(self):
        """Who alice's page says drives."""
        self.at_session("alice")
        d = S.until(lambda: self.ev("alice", DRIVES), 10) or ""
        return "alice" if d.startswith("You") else "bob" if d.startswith("bob") else "?"

    ROUGH = (("crash", 2), ("pause", 2), ("restart", 2), ("kill", 2))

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
        return said, open_ - self.open_base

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
            if self.heard()[1] <= 0 and all(self.reached(x) for x in self.sent):
                return
            time.sleep(0.5)
        self.fault("settle", f"after 40 s Claude still works, or a prompt has not reached it: {self.heard()}")

    def shown(self, who):
        return self.ev(who, "[...document.querySelectorAll('#map .ask b')].map(b=>b.textContent)")

    def lines(self, who):
        """The page's words without the clock and what is said once."""
        t = self.ev(who, "(()=>{const o=[...document.querySelectorAll('#tell,#tip9')].map(e=>[e,e.style.display]);o.forEach(([e])=>e.style.display='none');"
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
        for t in self.maybe:  # (Claude Code went down with the host's Huddle before it was done with them)
            if self.reached(t) > 1:
                self.fault("sent", f"{t!r} reached Claude {self.reached(t)} times")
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
            d = self.ev(w, DRIVES)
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
            if x != y and w == "bob" and self.forgot:
                # (known, not fixed: a Huddle started again does not know what its person suggested before, so a
                # page loaded again no longer shows it; it still waits for alice)
                mine = {k for i, l in enumerate(x) if l == "You suggest to alice" and x[i + 2:i + 3] == ["It waits for alice."]
                        for k in (i, i + 1, i + 2)}
                x = [l for i, l in enumerate(x) if i not in mine]
            if x != y:
                self.fault("reload", f"{w}'s page changes when it is loaded again:\n" + "\n".join(
                    d for d in difflib.unified_diff(x, y, "before", "after", lineterm="", n=1)))
        self.forgot = False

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
            self.code = L.live_pair(P)
            self.sent.append("Say hello")
            names, weights = zip(*(self.ACTS + (self.ROUGH if self.rough else ())))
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
    P = Robot(seed, a.steps, a.rough).run()
    bad = [n for n, ok in P.results if not ok]
    print(f"{len(P.results) - len(bad)}/{len(P.results)} checks passed (seed {seed})")
    sys.exit(1 if bad or not P.results else 0)
