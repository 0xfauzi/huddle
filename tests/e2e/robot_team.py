#!/usr/bin/env python3
"""Uses Huddle outside the live session page as three people would, in an order nobody wrote down, and checks what
must always be true. Real daemons, real pages (page_story.py's Part); Huddle's window is the debug build's stand-in,
answered with the code the page shows, or cancelled. Agents are Huddle's MCP server beside a session id, as Claude
Code runs it (page_messages.py's Agent).

    python3 tests/e2e/robot_team.py [--seed N] [--steps N]

alice made acme; bob, carol and dave joined. alice and bob compared words; carol and dave compared with no one. Project
api holds alice and bob, project web holds alice and carol, dave is in none; each person has one agent session in each
project they are in, and a second folder of that repository.
The acts: write to a teammate's page or to their agent, hold or pass on what is held, refuse it, give a right through
the window (or cancel it), take one back, make a project and add a repository to it, take someone out of a project
and put them back, take dave out of the team (or cancel it) and let them in again by a new link, answer a message (on
the page, or the agent it was written to), work in the second folder, keep that folder off the network and let it on
again, move between Team and Project, type in the Write panel without sending, change size (1440 and
720 wide), and load the page again.

What must be true after every few acts, whatever they were:

  arrives   a message sent reaches its page or its agent exactly once, or is held, or was refused; never lost
  drafts    what was typed in the Write panel and not sent is still in its box
  rights    a right given through the window is live on both computers; one taken back ends at once on the giver's
            and within seconds on the other; one whose window was cancelled never is
  apart     nothing of project api (its sessions, its messages) reaches carol, and nothing of web reaches bob
  same      both sides show the same facts: who is in which project, which rights are live
  answers   an answer reaches whoever wrote, once, and is tied to the message it answers
  folders   a file changed in a folder kept off the network never reaches a teammate; one changed before or after does
  out       whoever was taken out is in nobody's team, and nothing they write arrives; whoever was not, is
  reload    a page loaded again comes back (what it says differently is printed as KNOWN, not failed: a line
            said once, as a message arrives, is not said again)

A failure prints its seed and the last acts, so the same run can be made again.
"""
import argparse
import difflib
import json
import os
import random
import re
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S  # noqa: E402
from page_story import Part, Step, until, checkout  # noqa: E402
from page_messages import Agent  # noqa: E402

A = argparse.ArgumentParser()
A.add_argument("--seed", type=int, default=None)
A.add_argument("--steps", type=int, default=50)
PEOPLE = {"alice": "mbp", "bob": "xps", "carol": "nuc", "dave": "air"}
IN = {"api": {"alice", "bob"}, "web": {"alice", "carol"}}
SIZES = ((1440, 900), (720, 900))
RIGHTS = ("watch-full", "approve", "drive")


class Robot:
    def __init__(self, seed, steps):
        self.r, self.seed, self.steps = random.Random(seed), seed, steps
        self.P = Part(f"team{seed}", PEOPLE)
        self.acts, self.faults, self.n = [], [], 0
        self.msgs = []  # {text, frm, to: ("page", person) | ("agent", person, project), state: sent|held|refused}
        self.got = {}  # agent key -> all its inbox ever said
        self.draft = {w: "" for w in PEOPLE}  # what is in the Write panel's box, not sent
        self.grants = {}  # grant id -> {frm, to, right, project, live}
        self.cancelled = []  # (frm, to, right, project) whose window was cancelled
        self.extra = []  # projects made by the robot
        self.out = set()  # who is out of the team now
        self.off = set()  # (person, project) whose second folder is kept off the network
        self.side = []  # {file, who, project, off, for}: changed in a second folder, and who was in the project then
        self.known = []  # what is printed, not failed: see `true`

    # ---- small things ----
    def api(self, who, call):
        js = ("(async()=>{try{return {ok:true,v:await HUD.api.%s}}catch(e){return {ok:false,error:e.message,why:e.why||null}}})()" % call)
        r = self.P.B("eval", who, js=js)
        return r.get("value") or {"ok": False, "error": str(r)}

    def ev(self, who, js):
        return self.P.B("eval", who, js=js).get("value")

    def fault(self, kind, what):
        self.faults.append(kind)
        self.P.check(f"{kind}, after act {len(self.acts)} of seed {self.seed}", False, f"{what}\nthe last acts: {self.acts[-12:]}")
        for w in PEOPLE:
            self.P.shot(w, f"{kind}-{len(self.acts)}-{w}")

    def words(self, who):
        self.n += 1
        return f"note {self.n}n from {who}: " + " ".join(self.r.choice(("the", "parser", "is", "slow", "again", "on", "main"))
                                                       for _ in range(self.r.choice((2, 6, 30))))

    def projects_of(self, who):
        return [p for p, ps in IN.items() if who in ps]

    def window(self, who, r, cancel=False):
        c = (r.get("v") or {}).get("confirm")
        if not c:
            return None, None
        text = self.P.answer_window(who, c["code"], cancel)

        def settled():
            s = self.api(who, f"confirm({json.dumps(c['ticket'])})").get("v") or {}
            return s if s.get("state") not in (None, "pending") else None
        return text, until(settled, 30) or {}

    # ---- the acts: each says whether it could be done (False: not now) ----
    def write_agent(self, who):
        """A message to a teammate's agent in a project both are in."""
        ps = [p for p in self.projects_of(who) if p in ("api", "web") and len(IN[p]) > 1]
        if not ps:
            return False
        p = self.r.choice(ps)
        to = self.r.choice(sorted(IN[p] - {who}))
        to_ = self.api(who, "writeTo()").get("v") or {}
        keys = [s["session"] for s in to_.get("sessions", []) if s["person"] == to and s["repo"] == f"acme/{p}"
                and s["status"] != "offline" and "second" not in s["name"]]
        if not keys:
            return False
        t = self.words(who)
        r = self.api(who, f"writeSend({json.dumps([{'kind': 'session', 'session': keys[0]}])},{json.dumps(t)})")
        if not r["ok"]:
            if who not in IN[p] or to not in IN[p]:
                return False
            self.fault("arrives", f"{who} could not write to {to}'s agent in {p}: {r}")
            return
        states = [x["state"] for x in r["v"].get("recipients", [])]
        self.msgs.append({"text": t, "frm": who, "to": ("agent", to, p), "state": "held" if "held" in states else "sent",
                          "ids": r["v"].get("ids", [])})

    def write_page(self, who):
        to = self.r.choice(sorted(set(PEOPLE) - {who} - self.out))
        t = self.words(who)
        r = self.api(who, f"writeSend({json.dumps([{'kind': 'page', 'person': to}])},{json.dumps(t)})")
        if who in self.out:  # (never said to have gone, and never there: `true` looks)
            self.msgs.append({"text": t, "frm": who, "to": ("page", to), "state": "out", "ids": []})
            return
        if not r["ok"]:
            self.fault("arrives", f"{who} could not write to {to}'s page: {r}")
            return
        self.msgs.append({"text": t, "frm": who, "to": ("page", to), "state": "sent", "ids": r["v"].get("ids", [])})

    def hold(self, who):
        """Choose whether one teammate's messages to one's agents are held or given at once (holding is at once)."""
        other = self.r.choice(sorted(set(PEOPLE) - {who} - self.out))
        if who in self.out:
            return False
        pol = self.r.choice(("hold", "hold", "accept"))
        r = self.api(who, f"inbound({json.dumps(other)},{json.dumps(pol)})")
        if r["ok"] and (r.get("v") or {}).get("confirm"):
            self.window(who, r)

    def held(self, who):
        h = self.api(who, "heldList()").get("v") or {}
        if not h.get("held"):
            return False
        give = self.r.random() < 0.7
        r = self.api(who, f"held({'true' if give else 'false'})")
        if give and (r.get("v") or {}).get("confirm"):  # (none when this person's messages are given at once anyway)
            text, st = self.window(who, r)
            if st is None or st.get("state") != "confirmed":
                self.fault("arrives", f"{who} passed held messages on and the window did not settle: {r} {st}")
                return
        texts = {x["text"] for x in h["held"]}
        for m in self.msgs:
            if m["to"][0] == "agent" and m["to"][1] == who and m["state"] == "held" and m["text"] in texts:
                m["state"] = "sent" if give else "refused"

    def give(self, who):
        """alice or bob gives the other a right (they compared words); carol's attempt must be refused without a window."""
        if who in self.out:
            return False
        if who in ("carol", "dave"):
            to = self.r.choice(("alice", "bob"))
            r = self.api(who, f"grant({json.dumps(to)},'watch-full','web',30)")
            if r["ok"]:
                self.fault("rights", f"{who}, who compared no words, was offered a window to give {to} a right: {r}")
                if (r.get("v") or {}).get("confirm"):
                    self.window(who, r, cancel=True)
            return
        to = "bob" if who == "alice" else "alice"
        right = self.r.choice(RIGHTS)
        cancel = self.r.random() < 0.3
        before = {g["id"] for g in self.access(who)["grants"]}
        r = self.api(who, f"grant({json.dumps(to)},{json.dumps(right)},'api',{self.r.choice((30, 60))})")
        if not r["ok"]:
            self.fault("rights", f"{who} could not give {to} {right}: {r}")
            return
        text, st = self.window(who, r, cancel)
        if st is None:
            self.fault("rights", f"giving {right} to {to} asked for no window: {r}")
            return
        new = [g for g in self.access(who)["grants"] if g["id"] not in before and g.get("live")]
        if cancel:
            if new:
                self.fault("rights", f"{who} cancelled the window, and {to} has {right} all the same: {new}")
            self.cancelled.append((who, to, right))
            return
        if not new:  # (the same right, given again while it is live, lasts longer under its own id)
            new = [g for g in self.access(who)["grants"] if g.get("live") and g.get("right") == right
                   and g.get("grantee") == to and g["id"] in self.grants]
        if st.get("state") != "confirmed" or len(new) != 1:
            self.fault("rights", f"{who} confirmed giving {to} {right}: window {st}, new live grants {new}")
            return
        self.grants[new[0]["id"]] = {"frm": who, "to": to, "right": right, "live": True, "at": time.time()}

    def take(self, who):
        mine = [g for g, x in self.grants.items() if x["live"] and who in (x["frm"], x["to"])]
        if not mine:
            return False
        g = self.r.choice(mine)
        x = self.grants[g]
        r = self.api(who, f"{'revoke' if x['frm'] == who else 'drop'}({json.dumps(g)})")
        if not r["ok"]:
            self.fault("rights", f"{who} could not take back {x}: {r}")
            return
        x["live"] = False
        other = x["to"] if x["frm"] == who else x["frm"]
        if any(y["id"] == g and y["live"] for y in self.access(who)["grants"]):
            self.fault("rights", f"{who} took back {x['right']} and their own Huddle still has it live")
        if not until(lambda: not any(y["id"] == g and y["live"] for y in self.access(other)["grants"]), 10):
            self.fault("rights", f"{who} took back {x['right']}; 10 s later {other}'s Huddle still has it live")

    def make(self, who):
        """A new project, with a repository added after, and a teammate in it; then taken out again at once or not."""
        if who != "alice" or len(self.extra) >= 2:
            return False
        name = f"p{len(self.extra) + 1}x{self.seed % 97}"
        r = self.api("alice", f"projectCreate({json.dumps(name)},[],[])")
        if not r["ok"]:
            self.fault("act", f"alice could not make project {name}: {r}")
            return
        self.extra.append(name)
        IN[name] = {"alice"}
        r = self.api("alice", f"projectRepo({json.dumps(name)},'acme/{name}',true)")
        if r["ok"] and (r.get("v") or {}).get("confirm"):
            self.window("alice", r)
        if not r["ok"]:
            self.fault("act", f"alice could not add a repository to {name}: {r}")

    def member(self, who):
        """alice takes bob out of web's twin, or carol out of web, and puts them back."""
        if who != "alice":
            return False
        p = self.r.choice(["web"] + self.extra)
        other = self.r.choice(("bob", "carol")) if p != "web" else "carol"
        if other in IN[p]:
            r = self.api("alice", f"projectRemove({json.dumps(p)},{json.dumps(other)})")
            if r["ok"] and (r.get("v") or {}).get("confirm"):
                self.window("alice", r)
            if r["ok"]:
                IN[p].discard(other)
        else:
            r = self.api("alice", f"projectAdd({json.dumps(p)},{json.dumps(other)})")
            if r["ok"] and (r.get("v") or {}).get("confirm"):
                _, st = self.window("alice", r)
                if st and st.get("state") == "confirmed":
                    IN[p].add(other)
            elif r["ok"]:
                IN[p].add(other)
        if not r["ok"]:
            self.fault("act", f"alice could not change who is in {p} ({other}): {r}")

    def answer(self, who):
        """An answer to a message: on the page by whoever got it, or by the agent it was written to."""
        ms = [m for m in self.msgs if m["state"] == "sent" and m["ids"] and m["frm"] not in self.out and not m.get("answered")
              and m["to"][1] == who]
        if not ms or who in self.out:
            return False
        m = self.r.choice(ms)
        t = self.words(who)
        if m["to"][0] == "page":
            r = self.api(who, f"writeSend([],{json.dumps(t)},{{reply:{json.dumps(m['ids'][0])}}})")
            if not r["ok"]:
                self.fault("answers", f"{who} could not answer {m['text']!r}: {r}")
                return
        else:
            k = m["to"][1:]
            if m["text"] not in (until(lambda: (lambda x: x if m["text"] in x else None)(self.inbox(k)), 10) or ""):
                return False  # (`true` says whether it arrives)
            said = self.agents[k].tool("send_message", to=f"{m['frm']}", message=t, reply_to=m["ids"][0])
            if "message id" not in said:
                self.fault("answers", f"{who}'s agent could not answer {m['text']!r}: {said}")
                return
        m["answered"] = True
        self.msgs.append({"text": t, "frm": who, "to": ("page", m["frm"]), "state": "sent", "ids": [], "answers": m["ids"][0]})

    def work(self, who):
        """A file changed in one's second folder of a project's repository."""
        mine = [k for k in self.second if k[0] == who and who in IN[k[1]]]
        if not mine or who in self.out:
            return False
        k = self.r.choice(mine)
        self.n += 1
        f = f"side-{self.n}-{who}.rs"
        self.sides[k].hook("post-tool-use", hook_event_name="PostToolUse", tool_name="Edit",
                           tool_input={"file_path": os.path.join(self.second[k], "src", f), "old_string": "a", "new_string": "b"})
        self.side.append({"file": f, "who": who, "project": k[1], "off": k in self.off, "for": IN[k[1]] - {who}})
        time.sleep(0.3)

    def folder(self, who):
        """The second folder kept off the network, at once; or let on again, through the window. Huddle starts again."""
        mine = [k for k in self.second if k[0] == who]
        if not mine or who in self.out:
            return False
        k = self.r.choice(mine)
        on = k in self.off
        r = self.api(who, f"{'folderOn' if on else 'folderOff'}({json.dumps(self.second[k])})")
        if not r["ok"]:
            self.fault("folders", f"{who} could not keep {self.second[k]} {'on' if on else 'off'}: {r}")
            return
        if on:
            if not (r.get("v") or {}).get("confirm"):
                self.fault("folders", f"a folder let on again asked for no window: {r}")
                return
            cancel = self.r.random() < 0.3
            self.window(who, r, cancel)
            if cancel:
                return
        (self.off.discard if on else self.off.add)(k)
        self.again(who)

    def again(self, who):
        """Huddle on `who`'s computer starts again: until it answers and sees the others."""
        time.sleep(1.5)
        if not until(lambda: (self.api(who, "state()").get("v") or {}).get("machine"), 40):
            self.fault("reload", f"{who}'s page does not come back after Huddle started again")
        if who not in self.out:
            self.reach(who)

    def reach(self, who):
        others = len(PEOPLE) - len(self.out) - 1
        if not until(lambda: len(re.findall(r"direct \d|relay \d", self.P.cli(who, "team"))) >= others, 40):
            self.fault("same", f"{who}'s Huddle does not reach the others: " + self.P.cli(who, "team"))

    def team(self, who):
        """dave is taken out of the team, by alice or bob, through the window or not; or comes in again by a new link."""
        if "dave" in self.out:
            link = re.search(r"hd1-\S+", self.P.cli("alice", "link")).group(0)
            r = self.api("dave", f"joinTeam({json.dumps(link)},'dave',true)")
            if not r["ok"]:
                self.fault("out", f"dave could not come in again by a new link: {r}")
                return
            self.out.discard("dave")
            self.again("dave")
            return
        if who not in ("alice", "bob"):
            return False
        r = self.api(who, "removeFromTeam('dave')")
        cancel = self.r.random() < 0.3
        text, st = self.window(who, r, cancel)
        if st is None:
            self.fault("out", f"taking dave out asked for no window: {r}")
            return
        if not cancel:
            self.out.add("dave")
            self.draft["dave"] = ""

    def type(self, who):
        """Words in the Write panel, not sent."""
        if not self.ev(who, "!!document.querySelector('#wtext9')?.offsetParent"):
            ps = self.projects_of(who)
            if not ps:
                return False
            p = self.r.choice(ps)
            to = sorted(IN[p] - {who})
            if not to:
                return False
            self.ev(who, f"HUD.nav.project({json.dumps(p)})")
            time.sleep(0.5)
            try:
                self.P.click(who, f"Write to {to[0]}", ms=4000)
            except Step:
                return False
            if not until(lambda: self.ev(who, "!!document.querySelector('#wtext9')?.offsetParent"), 5):
                return False
            self.panel = getattr(self, "panel", {})
            self.panel[who] = (p, to[0])
            if self.draft[who] and self.ev(who, "document.querySelector('#wtext9').value") != self.draft[who]:
                # (a panel opened for another person or project keeps its own draft)
                self.draft[who] = self.ev(who, "document.querySelector('#wtext9').value")
        t = self.words(who)
        self.P.fill(who, "What you write", t)
        self.draft[who] = t

    def look(self, who):
        where = self.r.choice(("Team", "Project", "Team", "Project"))
        try:
            self.P.click(who, where, within="Zoom", withinRole="navigation", ms=4000)
        except Step:
            self.ev(who, f"document.querySelector('[data-z={where.lower()}]')?.click()")

    def size(self, who):
        w, h = self.r.choice(SIZES)
        self.P.do(who, "size", width=w, height=h)

    def reload(self, who):
        time.sleep(self.r.choice((0.3, 1)))
        self.P.do(who, "reload")
        self.drawn(who)
        self.draft[who] = self.draft[who] and ("?" + self.draft[who])  # (checked below: what the box says now)

    def drawn(self, who):
        if not until(lambda: self.ev(who, "typeof HUD==='object'&&!!HUD.api&&document.body.innerText.length>40"), 20):
            self.fault("reload", f"{who}'s page does not come back within 20 s")
        time.sleep(0.8)

    def rest(self, who):
        time.sleep(self.r.choice((0.2, 1, 2)))

    ACTS = (("write_agent", 6), ("write_page", 5), ("hold", 2), ("held", 4), ("give", 4), ("take", 4), ("make", 1),
            ("member", 2), ("type", 4), ("look", 5), ("size", 2), ("reload", 3), ("rest", 1),
            ("answer", 5), ("work", 5), ("folder", 2), ("team", 2))

    # ---- what must be true ----
    def access(self, who):
        r = self.api(who, "access()")
        if not r["ok"]:
            raise Step(f"{who}: access: {r}")
        return r["v"]

    def inbox(self, agent_key):
        a = self.agents[agent_key]
        self.got[agent_key] = self.got.get(agent_key, "") + a.tool("check_inbox")
        return self.got[agent_key]

    def true(self):
        P = self.P
        # arrives
        time.sleep(1.5)
        for k in self.agents:
            self.inbox(k)
        pages = {w: json.dumps(self.api(w, "view(0)").get("v") or {}) for w in PEOPLE}
        for m in self.msgs:
            if m["state"] == "out":
                if any(m["text"] in pages[w] for w in set(PEOPLE) - {m["frm"]}):
                    self.fault("out", f"{m['frm']} was out of the team when they wrote {m['text']!r}, and it arrived")
            elif m["to"][1] in self.out:
                continue
            elif m.get("answers"):
                def there():
                    b = (self.api(m["to"][1], f"writeBetween({json.dumps(m['frm'])})").get("v") or {}).get("messages", [])
                    return [x for x in b if x["text"] == m["text"]]
                x = until(there, 10) or []
                if len(x) != 1 or x[0]["reply_to"] != m["answers"]:
                    self.fault("answers", f"{m['frm']}'s answer {m['text']!r} to {m['answers']} is with {m['to'][1]} as {x}")
                    m["state"], m["answers"] = "counted", None
            elif m["to"][0] == "agent":
                _, to, p = m["to"]
                k = (to, p)
                if m["state"] == "sent":
                    n = until(lambda: self.inbox(k).count(m["text"]) or None, 15) or 0
                    if n != 1:
                        self.fault("arrives", f"{m['frm']}'s {m['text']!r} to {to}'s agent in {p} reached it {n} times")
                        m["state"] = "counted"
                elif m["state"] == "held":
                    h = json.dumps(self.api(to, "heldList()").get("v") or {})
                    if m["text"] not in h:
                        self.fault("arrives", f"{m['text']!r} was held for {to} and is not in the held list: {h[:600]}")
                        m["state"] = "counted"
                    if self.inbox(k).count(m["text"]):
                        self.fault("arrives", f"{m['text']!r} is held for {to}, and their agent has it already")
                elif m["state"] == "refused" and self.inbox(k).count(m["text"]):
                    self.fault("arrives", f"{m['text']!r} was refused by {to}, and their agent has it")
            else:
                to = m["to"][1]
                if m["text"] not in pages[to]:
                    pages[to] = until(lambda: (lambda s: s if m["text"] in s else None)(json.dumps(self.api(to, "view(0)").get("v") or {})), 10) or pages[to]
                if m["text"] not in pages[to]:
                    b = json.dumps(self.api(to, f"writeBetween({json.dumps(m['frm'])})").get("v") or {})
                    if m["text"] not in b:
                        self.fault("arrives", f"{m['frm']} wrote {m['text']!r} to {to}'s page; it is not there")
                        m["state"] = "counted"
        # folders
        for x in self.side:
            for w in sorted(x["for"] if not x["off"] else set(PEOPLE) - {x["who"]}):
                if x["off"] and x["file"] in json.dumps(self.api(w, "view(0)")):
                    self.fault("folders", f"{x['who']} changed {x['file']} in a folder kept off the network, and {w}'s Huddle has it")
                elif not x["off"] and w in IN[x["project"]] and x["who"] in IN[x["project"]] and not x.get("seen") \
                        and not until(lambda: x["file"] in json.dumps(self.api(w, "view(0)")), 15):
                    self.fault("folders", f"{x['who']} changed {x['file']} in {x['project']}, and {w}'s Huddle has nothing of it")
            x["seen"] = True
        # out: who is in the team, on every computer that is
        for w in sorted(set(PEOPLE) - self.out):
            def team():
                return {p["name"] for p in (self.api(w, "people()").get("v") or {}).get("people", []) if not p["removed"]}
            if not until(lambda: team() == set(PEOPLE) - self.out, 15):
                self.fault("out", f"{w}'s Huddle says the team is {sorted(team())}; {sorted(self.out)} are out")
        # apart: what is in one project does not reach someone who is not in it
        for w in PEOPLE:
            v = pages[w]
            to = json.dumps(self.api(w, "writeTo()").get("v") or {})
            vv = (self.api(w, "view(0)").get("v") or {}).get("view") or {}
            for p in ("api", "web"):
                if w in IN[p]:
                    continue
                # (that a project is there, and who is in it, the whole team knows; its sessions only its people)
                ss = [s for s in json.loads(to).get("sessions", []) if s.get("repo") == f"acme/{p}" and s.get("person") != w]
                ss += [s for q in vv.get("projects", []) if q.get("name") == p for s in q.get("sessions", []) if s.get("person") != w]
                ss += [s for s in vv.get("sessions", []) if (p in (s.get("projects") or []) or s.get("repo") == f"acme/{p}") and s.get("person") != w]
                if ss:
                    self.fault("apart", f"{w} is not in {p}, and their Huddle shows its sessions: {json.dumps(ss)[:800]}")
                for m in self.msgs:
                    if m["to"][0] == "agent" and m["to"][2] == p and w not in (m["frm"], m["to"][1]) and m["text"] in v + to:
                        self.fault("apart", f"{w} is not in {p}, and their Huddle has {m['text']!r}")
            t = P.text(w)
            for m in self.msgs:
                if w not in (m["frm"], m["to"][1]) and m["to"][0] == "page" and m["text"][:30] in t:
                    self.fault("apart", f"{w}'s page shows {m['text']!r}, written from {m['frm']} to {m['to'][1]}'s page")
        # same: who is in which project, on every computer that is in it
        for p, ps in IN.items():
            for w in ps:
                out = until(lambda: (lambda o: o if self.members(o, p) == ps else None)(P.cli(w, "project")), 15) or P.cli(w, "project")
                if self.members(out, p) != ps:
                    self.fault("same", f"{w}'s Huddle says {p} holds {sorted(self.members(out, p))}; it holds {sorted(ps)}\n{out[:600]}")
        # rights: what is live on both sides
        for w in ("alice", "bob"):
            live = {g["id"] for g in self.access(w)["grants"] if g.get("live")}
            want = {g for g, x in self.grants.items() if x["live"] and w in (x["frm"], x["to"])}
            gone = {g for g, x in self.grants.items() if not x["live"]}
            if want - live:
                self.fault("rights", f"{w}'s Huddle does not have live what was given and not taken back: {want - live}")
            if live & gone:
                self.fault("rights", f"{w}'s Huddle has live what was taken back: {live & gone}")
        for w in {"carol", "dave"} - self.out:
            vc = self.access(w)
            if [g for g in vc["grants"] if g.get("live")]:
                self.fault("rights", f"{w}, who compared no words and was given nothing, has a live right: {vc['grants']}")
        # drafts
        for w in PEOPLE:
            d = self.draft[w]
            if not d:
                continue
            v = self.ev(w, "document.querySelector('#wtext9')?.value")
            want = d.lstrip("?")
            if v is None and d.startswith("?"):
                # loaded again: the panel is not open; open it where it was, as a person goes back to it
                p, to = self.panel[w]
                self.ev(w, f"HUD.nav.project({json.dumps(p)})")
                time.sleep(0.5)
                try:
                    P.click(w, f"Write to {to}", ms=4000)
                except Step:
                    pass
                until(lambda: self.ev(w, "document.querySelector('#wtext9')?.value"), 5)
                v = self.ev(w, "document.querySelector('#wtext9')?.value")
            if v is not None and v != want:
                self.fault("drafts", f"{w} typed {want!r} in the Write panel and did not send it; the box holds {v!r}")
            self.draft[w] = v or ""
        # reload
        for w in sorted(set(PEOPLE) - self.out):
            x = self.still(w)
            P.do(w, "reload")
            self.drawn(w)
            y = self.still(w)
            if x != y:
                # KNOWN, not a fault here: lines said once (a message as it arrives, a held notice) and a panel
                # that was open are not there after loading again. Printed for whoever looks into it.
                self.known.append(f"reload: {w}'s page changes when it is loaded again")
                print("KNOWN:", self.known[-1] + ":\n" + "\n".join(
                    difflib.unified_diff(x, y, "before", "after", lineterm="", n=1))[:1500], flush=True)
            if self.draft[w]:
                self.draft[w] = "?" + self.draft[w]

    @staticmethod
    def members(out, p):
        got, on = set(), False
        for line in out.splitlines():
            if line and not line[0].isspace():
                on = re.match(rf"{re.escape(p)} ", line) is not None and "you are not in it" not in line
            elif on and not line.strip().startswith("repositories"):
                got |= set(re.findall(r"^\s*(alice|bob|carol)\b", line))
        return got

    def lines(self, who):
        t = self.P.text(who)
        t = re.sub(r"\b\d\d?:\d\d\b", "HH:MM", t).replace("just now", "at HH:MM")
        t = re.sub(r"\b\d+ (s|seconds?|minutes?|min)\b( ago)?", "N", t)
        return [x.strip() for x in t.split("\n") if x.strip() and x.strip() != "HH:MM"]

    def still(self, who):
        x, since, t = self.lines(who), time.time(), time.time()
        while time.time() - since < 2.5 and time.time() - t < 20:
            time.sleep(0.5)
            y = self.lines(who)
            if y != x:
                x, since = y, time.time()
        return x

    def setup(self):
        P = self.P
        link = json.loads(P.cli("alice", "init", "acme", "--as", "alice", "--no-setup", "--json"))["link"]
        for w in ("bob", "carol", "dave"):
            P.cli(w, "join", link, "--as", w, "--no-setup")
        if not until(lambda: all(len(re.findall(r"direct \d|relay \d", P.cli(w, "team"))) >= 3 for w in PEOPLE), 60):
            raise Step("the computers do not reach each other: " + P.cli("alice", "team"))
        for x, y in (("alice", "bob"), ("bob", "alice")):
            P.in_terminal(x, "verify", y)
        for w in PEOPLE:
            P.cli(w, "setup", "--no-service")
        code = {}
        for w in PEOPLE:
            for p in self.projects_of(w):
                code[(w, p)] = checkout(P, w, p)
        for p in IN:
            P.cli("alice", "project", "create", p, "--repo", f"acme/{p}")
            for w in IN[p] - {"alice"}:
                P.in_terminal("alice", "project", "add", p, w)
        until(lambda: "api" in P.cli("bob", "project") and "web" in P.cli("carol", "project"), 30)
        self.agents = {k: Agent(P, k[0], c) for k, c in code.items()}
        for k, a in self.agents.items():
            a.prompt(f"Work on {k[1]}")
        # the second folder, a clone of the same repository, with a session of its own
        self.second, self.sides = {}, {}
        for (w, p), c in code.items():
            d = self.second[(w, p)] = c + "-second"
            subprocess.run(["cp", "-r", c, d], check=True)
            self.sides[(w, p)] = Agent(P, w, d)
        for w in PEOPLE:
            P.open_huddle(w)
        until(lambda: all(len([s for s in (self.api(w, "writeTo()").get("v") or {}).get("sessions", [])
                               if s["status"] != "offline"]) >= 3 for w in ("alice",)), 30)
        names = [s["name"] for s in (self.api("bob", "writeTo()").get("v") or {}).get("sessions", []) if s["person"] == "alice"]
        if sorted("second" in n for n in names) != [False, True]:
            raise Step(f"alice's two sessions in api are not told apart by name: {names}")

    def run(self):
        P = self.P
        try:
            self.setup()
            names, weights = zip(*self.ACTS)
            for i in range(self.steps):
                for _ in range(20):
                    who, act = self.r.choice(sorted(PEOPLE)), self.r.choices(names, weights)[0]
                    self.acts.append(f"{who} {act}")
                    try:
                        if getattr(self, act)(who) is not False:
                            break
                        self.acts.pop()
                    except Step as e:
                        self.fault("act", f"{who} could not {act}: {str(e)[:900]}")
                        break
                if i % 10 == 9 or i == self.steps - 1:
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
            for a in [*getattr(self, "agents", {}).values(), *getattr(self, "sides", {}).values()]:
                a.close()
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
