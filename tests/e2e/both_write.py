"""Writing together, on two real Huddles and the stand-in for Claude Code.

    build && python3 tests/e2e/both_write.py

alice hosts a live Claude Code session, bob is in it with watch-full (DESIGN.md "Writing together"). Checks that:
- Let write on bob's row opens Huddle's window the first time (bob holds no drive right yet), and then bob writes;
- while a turn runs, both write: what they wrote waits in one queue, both pages show the same Next in the same order,
  what waits stands over the box, and the prompts go in one at a time in the order they were sent;
- bob takes out his own waiting prompt; he cannot take out alice's, let himself write, or send as alice;
- each person has at most three waiting: bob's fourth is refused and says why;
- Only watch while bob's turn runs stops that turn, drops what bob had waiting, keeps alice's, and bob suggests again;
- a second Let write needs no window;
- bob's drive right taken back (`huddle revoke`) while his prompt waits: it is dropped and he only watches;
- bob's Huddle restarts (his link drops): he only watches; let again, a prompt his Huddle signs under the right he had
  before is refused;
- no page in this session says wheel, drive, host, take it or give back;
- the approval record, with turns of alice's and bob's in turn, verifies with this build and with the oldest one
  (HUDDLE_OLD_BIN: Huddle 0.1.0, commit 77e1348, built from a worktree; skipped, and said, without it);
- the daemon logs hold no panic.

BOTH_SHOTS=1 also takes the pictures, light and dark, at 1440x900, 1280x640 and 720 wide.
"""
import json, os, re, subprocess, sys, tempfile, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S, page_back_live as L
from page_story import until


class Part(S.Part):
    """bob's Huddle may be started with extra settings (a restart below)."""

    extra = {}

    def env(self, who):
        e = S.Part.env(self, who)
        e.update(self.extra.get(who, {}))
        return e


P = Part("both_write", {"alice": "mbp", "bob": "xps"}, write=True)
# A turn that must still run while the test acts holds (`HOLD: NAME`, src/fakeclaude.rs) until the test lets it go, and
# not for a time a loaded machine may not keep.
HOLDS = os.path.join(P.D, "holds")
os.makedirs(HOLDS, exist_ok=True)
Part.extra = {"alice": {"HUDDLE_FAKE_HOLD_DIR": HOLDS}}


def let_go(name):
    open(os.path.join(HOLDS, name), "w").close()
check = P.check
BANNED = re.compile(r"\b(wheel|driv(e|es|ing|er)|host(s|ed|ing)?|take it(?! out)|give back)\b", re.I)


def view(who):
    return L.ev(P, who, "['#map','#dock'].map(q=>document.querySelector(q)?.innerText||'').join('\\n')") or ""  # (the box stands under the drawing)


def nxt(who):
    return L.ev(P, who, "[...document.querySelectorAll('#next9 .nxw9t')].map(e=>e.textContent)") or []


def level(who, p="bob"):
    """How far the band at p's row reaches on who's page (docs/look.md): 0 none, 1 sees, 2 writes, 3 answers commands;
    None when there is no band."""
    return L.ev(P, who, f"(()=>{{const g=document.querySelector('.kn9[aria-label=\"{p}\"]');return g?g.querySelectorAll('button[aria-pressed=true]').length:null}})()")


def send_label(who):
    return L.ev(P, who, "document.querySelector('#send')?.getAttribute('aria-label')") or ""


def let_write():
    P.click("alice", "bob: Writes to Claude")


def only_watch():
    P.click("alice", "bob: Sees")


def act(who, action):
    return L.api(P, who, f"act(HUD.wheelCtx.sid(),{json.dumps(action)})")


def stream():
    return S.text_of(os.path.join(P.D, "stream-alice.log"))


def words_ok(tag):
    for w in ("alice", "bob"):
        t = view(w)
        bad = sorted({m.group(0) for m in BANNED.finditer(t)})
        check(f"{tag}: {w}'s page says none of the old words", not bad, f"{bad}\n{t[:1500]}")


def type_send(who, text):
    P.fill(who, "What should Claude do?", text)
    P.click(who, "Send to Claude")


def shots(tag):
    if not os.environ.get("BOTH_SHOTS"):
        return
    for w in ("alice", "bob"):
        for dark in (False, True):
            for (wd, ht) in ((1440, 900), (1280, 640), (720, 1100)):
                P.B("size", w, width=wd, height=ht)
                L.ev(P, w, f"document.documentElement.style.colorScheme='{'dark' if dark else 'light'}'")
                time.sleep(0.8)
                P.shot(w, f"{tag}-{w}-{wd}-{'dark' if dark else 'light'}")
        P.B("size", w, width=1440, height=900)
        L.ev(P, w, "document.documentElement.style.colorScheme=''")


def restart_bob(**env):
    Part.extra = {**Part.extra, "bob": env}
    P.cli("bob", "stop")
    time.sleep(1)
    subprocess.run([P.bins["bob"], "team"], env=P.env("bob"), capture_output=True, timeout=120, stdin=subprocess.DEVNULL)
    check("bob's Huddle is back", until(lambda: "direct" in P.cli("bob", "team"), 60), P.cli("bob", "team"))


try:
    L.live_pair(P, drive=False)
    # 1. Let write: the first time, Huddle's window, as bob holds no drive right.
    check("alice's page has the band at bob's row, to press", until(lambda: level("alice") == 1, 15)
          and not L.ev(P, "alice", "document.querySelector('.kn9[aria-label=\"bob\"]').classList.contains('fixed')"), view("alice")[:1200])
    check("bob only watches (sees), and suggests", level("alice") == 1 and "Your suggestion" in view("bob"), view("bob")[-600:])
    let_write()
    w = P.confirm("alice")
    check("the window says what writing together means", "bob may write to Claude" in w and "one at a time" in w, w[:600])
    P.do("alice", "hover", css="#msg")  # (under the pointer the band says how to undo it)
    check("the band reaches writes only once the window is answered", until(lambda: level("alice") == 2, 15)
          and "Writes to Claude" in view("alice"), view("alice")[:1200])
    check("bob reads it on his own page, and cannot press it", until(lambda: level("bob", "You") == 2, 15)
          and L.ev(P, "bob", "document.querySelector('.kn9[aria-label=\"You\"]')?.classList.contains('fixed')"), view("bob")[:1200])
    check("bob's page has the box for Claude", until(lambda: send_label("bob") == "Send to Claude", 15), P.text("bob")[:1200])
    words_ok("let write")
    # 2. Both write while a turn runs.
    type_send("alice", "HOLD: two")
    time.sleep(1.5)
    type_send("bob", "Say b-first")
    time.sleep(0.8)
    type_send("alice", "Say a-second")
    same = until(lambda: nxt("alice") == ["Say b-first", "Say a-second"] and nxt("bob") == nxt("alice"), 10)
    check("both pages show the same Next, in the order sent", same, f"{nxt('alice')} / {nxt('bob')}")
    over = lambda w: L.ev(P, w, "(()=>{const q=document.querySelector('#dock #next9'),i=[...q?.querySelectorAll('.nxw9i')||[]].at(-1),t=document.querySelector('#msg');"
                          "return !!i&&i.getBoundingClientRect().bottom<=t.getBoundingClientRect().top&&i.querySelector('.nxw9h b').textContent})()")
    check("what waits stands over alice's box, hers last, so it goes after hers", over("alice") == "You", over("alice"))
    check("what waits stands over bob's box, alice's last, so his goes after hers", over("bob") == "alice", over("bob"))
    who_next = lambda w: L.ev(P, w, "[...document.querySelectorAll('#next9 .nxw9h b')].map(e=>e.textContent)") or []
    check("each sees who wrote what waits", who_next("alice") == ["bob", "You"] and who_next("bob") == ["You", "alice"],
          f"{who_next('alice')} / {who_next('bob')}")
    shots("next")
    words_ok("next")
    # forged: bob may not take out alice's, let himself write, or send as alice
    ids = L.ev(P, "bob", "[...document.querySelectorAll('#next9 .nxw9i')].map(e=>e.dataset.id)") or []
    r1 = act("bob", {"act": "take_out", "id": ids[-1] if ids else "x"})
    r2 = act("bob", {"act": "may", "person": "bob", "may": "write"})
    r3 = act("bob", {"act": "prompt", "text": "host words", "seen": 0, "take": False})
    print("bob's forged acts:", r1, r2, r3, flush=True)
    check("bob cannot take out alice's prompt", "Say a-second" in nxt("alice") and isinstance(r1, dict) and r1.get("error"), (r1, nxt("alice")))
    check("bob cannot let anyone write, or send as alice", all(isinstance(r, dict) and r.get("error") for r in (r2, r3)), (r2, r3))
    let_go("two")
    ok = until(lambda: "Say a-second" in stream() and stream().find("Say b-first") < stream().find("Say a-second"), 40)
    check("the prompts go in one at a time, in the order sent", ok, stream()[-1500:])
    check("bob's prompt goes in as his", until(lambda: "fake reply to:" in P.text("bob") and "b-first" in P.text("bob"), 20))
    check("no host words went in", "host words" not in stream())
    # 3. Take it out (own), and at most three waiting each.
    type_send("alice", "HOLD: three")
    time.sleep(1.5)
    for t in ("Say b1", "Say b2", "Say b3"):
        type_send("bob", t)
        time.sleep(0.6)
    check("bob's three wait", until(lambda: nxt("alice") == ["Say b1", "Say b2", "Say b3"], 10), nxt("alice"))
    type_send("bob", "Say b4")
    refused = until(lambda: "Not sent: 3 of your prompts wait already" in view("bob"), 10)
    check("bob's fourth is refused, and says why", refused, P.text("bob")[-1200:])
    check("only three of bob's wait", until(lambda: nxt("alice") == ["Say b1", "Say b2", "Say b3"], 5), nxt("alice"))
    L.ev(P, "bob", "[...document.querySelectorAll('#next9 .nxw9i')].find(e=>/b2/.test(e.innerText))?.querySelector('button')?.click()")
    check("bob takes out his own; alice sees it go", until(lambda: nxt("alice") == ["Say b1", "Say b3"] and nxt("bob") == ["Say b1", "Say b3"], 10),
          f"{nxt('alice')} / {nxt('bob')}")
    let_go("three")
    until(lambda: not nxt("alice"), 60)
    time.sleep(1)
    # 4. Only watch while bob's turn runs.
    type_send("bob", "HOLD: four")
    time.sleep(2)
    type_send("alice", "Say a-kept")
    time.sleep(0.6)
    type_send("bob", "Say b-dropped")
    until(lambda: len(nxt("alice")) == 2, 10)
    shots("bob-turn")
    only_watch()
    check("bob's turn stops at once", until(lambda: level("bob", "You") == 1 and "Your suggestion" in view("bob") and "Stopped: you may only watch now" in view("bob"), 10),
          P.text("bob")[-1200:])
    check("bob reads why his prompt was dropped", until(lambda: "Not sent: alice lets you only watch now." in view("bob"), 10), view("bob")[-900:])
    check("bob's waiting prompt is dropped, alice's kept", until(lambda: nxt("alice") == ["Say a-kept"] or "a-kept" in stream(), 10), nxt("alice"))
    check("alice's goes in after the stop", until(lambda: "Say a-kept" in stream(), 20), stream()[-800:])
    check("bob's dropped one never went in", "b-dropped" not in stream())
    let_go("four")  # (it was stopped: nothing holds now)
    shots("only-watch")
    words_ok("only watch")
    # 5. A second Let write: no window.
    let_write()
    check("a second Let write needs no window", until(lambda: send_label("bob") == "Send to Claude", 10), P.text("alice")[-600:])
    # 6. The right taken back while bob's prompt waits.
    type_send("alice", "HOLD: six")
    time.sleep(1.5)
    type_send("bob", "Say b-revoked")
    until(lambda: "Say b-revoked" in nxt("alice"), 10)
    print(P.in_terminal("alice", "revoke", "--to", "bob", "--right", "drive")[-300:], flush=True)
    check("bob's right ended: he only watches, his prompt dropped",
          until(lambda: level("alice") == 1 and "Say b-revoked" not in nxt("alice"), 20), view("alice")[-900:])
    let_go("six")
    until(lambda: "fake reply to: HOLD: six" in stream(), 30)
    time.sleep(3)
    check("the dropped one never went in", "b-revoked" not in stream())
    # 7. bob's Huddle restarts: he only watches; let again, a prompt signed under the right before is refused.
    P.in_terminal("alice", "grant", "bob", "drive", "--project", "api", "--for", "1h")
    let_write()
    until(lambda: level("alice") == 2, 10)
    restart_bob(HUDDLE_TEST_STALE_EPOCH="1")
    check("after bob's link dropped, he only watches", until(lambda: level("alice") != 2, 60), view("alice")[-900:])
    P.open_huddle("bob", scale=L.SCALE)
    P.click("bob", "Join", ms=30000)
    P.click("bob", "Open", ms=30000)
    until(lambda: level("alice") == 1, 20)
    let_write()
    until(lambda: send_label("bob") == "Send to Claude", 20)
    type_send("bob", "Say b-stale")
    time.sleep(3)
    check("a prompt signed under the right bob had before is refused", "b-stale" not in stream(), stream()[-600:])
    restart_bob()
    P.open_huddle("bob", scale=L.SCALE)
    P.click("bob", "Join", ms=30000)
    P.click("bob", "Open", ms=30000)
    # 8. bob suggests while he only watches; alice turns it down: both read Turn down.
    L.send(P, "bob", "Try a smaller fix", suggest=True)
    P.click("alice", "Turn down bob\u2019s suggestion", ms=20000)
    P.fill("alice", "Why, bob sees it", "not this time")
    P.click("alice", "Turn down")
    check("alice reads she turned it down", until(lambda: "Turned down bob\u2019s suggestion" in P.text("alice"), 10), P.text("alice")[-600:])
    check("bob reads alice turned it down", until(lambda: "alice turned down your suggestion: not this time" in view("bob"), 15), view("bob")[-900:])
    # 9. bob leaves: the time, the turns kept, and a way back.
    P.click("bob", "Leave", ms=10000)
    left = lambda: L.ev(P, "bob", "document.body.innerText") or ""
    check("bob's page says when he left", until(lambda: re.search(r"You left at \d\d:\d\d", left()), 15), left()[:900])
    check("bob's page keeps the turns", "HOLD: six" in left() and "Say a-kept" in left(), left()[:1500])
    check("bob's page offers to come back", "Join again" in left(), left()[:900])
    time.sleep(10)
    check("ten seconds later his page still says so, with the turns and Join again",
          re.search(r"You left at \d\d:\d\d", left()) and "Say a-kept" in left() and "Join again" in left()
          and "Follow it" not in left(), left()[:1500])
    shots("left")
    P.click("bob", "Join again")
    check("bob is back in", until(lambda: "Your suggestion" in view("bob"), 20), view("bob")[:900])
    # 10. alice ends the session: bob's turned-down suggestion still says so, never that it waits.
    P.click("alice", "End session")
    time.sleep(1)
    P.do("alice", "eval", js="(()=>{const b=[...document.querySelectorAll('button')].filter(b=>/^End( the| this)? session$|^End it$/.test(b.textContent.trim())).pop();b&&b.click();return 1})()")
    until(lambda: "ended" in left().lower(), 20)
    time.sleep(1)
    check("after the end, bob's turned-down suggestion says so", "turned down your suggestion" in left() or "alice turned it down" in left(), left()[:1500])
    check("and never that it waits", "It waits for alice" not in left(), left()[:1500])
    shots("ended")
    # 11. The record verifies, with this build and the oldest one.
    out = os.path.join(P.D, "record.json")
    P.cli("alice", "approvals", "export", "--out", out)
    rows = S.text_of(out)
    check("the record holds bob's turns", rows.count('"guest_turn"') >= 2 and '"driver_change"' in rows, rows[:400])
    home = tempfile.mkdtemp(prefix="old-", dir=P.D)
    env = {"HOME": home, "HUDDLE_HOME": home, "PATH": "/usr/bin:/bin", "HUDDLE_NO_SERVICE": "1", "HUDDLE_NO_UPDATE": "1"}
    r = subprocess.run([S.BIN, "approvals", "verify", "--file", out], env=env, capture_output=True, text=True, timeout=60)
    check("this build verifies the record", r.returncode == 0, r.stdout[-800:] + r.stderr[-400:])
    old = os.environ.get("HUDDLE_OLD_BIN")
    if old and os.path.exists(old):
        r = subprocess.run([old, "approvals", "verify", "--file", out], env=env, capture_output=True, text=True, timeout=60)
        print("the oldest build says:", r.stdout[-600:], r.stderr[-300:], flush=True)
        check("the oldest build verifies the record", r.returncode == 0, r.stdout[-800:] + r.stderr[-400:])
    else:
        print("skipped: no older build (HUDDLE_OLD_BIN)", flush=True)
except Exception as e:
    check("the part went through", False, repr(e)[:800])
    for w in P.opened:
        P.shot(w, f"failed-{w}")
finally:
    P.finish()
sys.exit(0 if all(r[1] for r in P.results) else 1)
