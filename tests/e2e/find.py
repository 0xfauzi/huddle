"""Finding something again (about 90 seconds): alice and bob, two computers in one team, a project api for
acme/api. Each runs a Claude Code session (its hooks called with real payloads) that changes a file.

    cargo build --locked && python3 tests/e2e/find.py

Checks that:
- alice finds her own turn by a word of her prompt and by the file it changed, with the branch it was on;
- she finds bob's change by its file, said as shared only, and none of bob's words reach her search;
- in the page: Find opens the screen, plain words find the turn, a found message opens the conversation at it, narrowing by person works, Enter on a row opens the
  session and Escape comes back to the same results, a word that is nowhere says no match, not nothing recorded;
- `huddle find` says the same in a terminal;
- after bob is taken out of api, bob's search finds nothing of alice's work there any more;
- after `huddle history clear`, alice's turn is gone from her search at once, and the screen says nothing is recorded
  instead of no match.
"""
import json, os, subprocess, sys, time, uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import page_story as S

WORD = "zq" + uuid.uuid4().hex[:8]  # a word of alice's prompt, nowhere else
BOBS = "bw" + uuid.uuid4().hex[:8]  # a word of bob's prompt: it must never reach alice
MSG = "mw" + uuid.uuid4().hex[:8]  # a word of a message alice writes to bob
SAY = "#sr9say"


def hook(P, who, event, payload):
    return subprocess.run([P.bins[who], "hook", "claude-code", event], env=P.env(who), capture_output=True, timeout=60,
                          input=json.dumps(payload).encode())


def turn(P, who, sid, work, prompt, path, body, reply):
    """One turn of a Claude Code session on `who`'s computer that writes `path` in `work`."""
    def claude(event, **extra):
        return hook(P, who, event, {"session_id": sid, "cwd": work, **extra})
    claude("session-start", hook_event_name="SessionStart", source="startup")
    claude("user-prompt-submit", hook_event_name="UserPromptSubmit", prompt=prompt)
    full = os.path.join(work, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w") as f:
        f.write(body)
    claude("post-tool-use", hook_event_name="PostToolUse", tool_name="Write", tool_use_id="toolu_" + sid,
           tool_input={"file_path": full, "content": body}, tool_response={"type": "create"})
    claude("stop", hook_event_name="Stop", stop_hook_active=False, last_assistant_message=reply)


def find(P, who, *args):
    out = P.cli(who, "find", *args, "--json")
    try:
        return json.loads(out)
    except ValueError:
        raise S.Step(f"huddle find on {who}'s computer did not answer: {out[-400:]}")


def say(P):
    return P.do("alice", "eval", js=f"document.querySelector('{SAY}')?.textContent||''") or ""


def kinds(r):
    return [(h.get("kind"), h.get("person"), h.get("file") or h.get("field")) for h in r.get("hits", [])]


def main():
    P = S.Part("find", {"alice": "mbp", "bob": "xps"})
    try:
        S.team_cli(P)
        P.cli("alice", "project", "create", "api", "--repo", "acme/api")
        P.cli("alice", "project", "add", "api", "bob")
        if not S.until(lambda: "api" in P.cli("bob", "project"), 30):
            raise S.Step("bob is not in api: " + P.cli("bob", "project"))
        # 0. Nothing kept yet: the screen says how far back it keeps things and that it holds nothing.
        P.open_huddle("alice", scale=2)
        P.click("alice", "Find", ms=30000)
        P.see("alice", "This computer keeps")
        P.check("with nothing kept yet the screen says it holds nothing", "It holds nothing" in say(P), say(P))
        P.shot("alice", "nothing-kept")
        ca, cb = S.checkout(P, "alice"), S.checkout(P, "bob")
        cs = S.checkout(P, "bob", "secret")  # acme/secret: in no project
        subprocess.run(["git", "-C", ca, "symbolic-ref", "HEAD", "refs/heads/fix-login"], check=True)
        turn(P, "alice", "a1", ca, f"make login keep the session for 30 days {WORD}", "src/login.rs",
             "pub fn keep() -> u32 { 30 }\n", "Done: a session now lasts 30 days.")
        turn(P, "bob", "b1", cb, f"tidy the invoice totals {BOBS}", "src/billing.rs", "pub fn total() {}\n",
             "Tidied.")
        turn(P, "bob", "b2", cs, "draft the hidden plan", "src/hidden_plan.rs", "// plan\n", "Drafted.")
        P.cli("alice", "send", "bob", f"decided: five retries at most {MSG}")

        # 1. On the command line: her own words, her file and branch, bob's change as shared only.
        r = S.until(lambda: (lambda v: v if v.get("hits") else None)(find(P, "alice", WORD)), 30) or {}
        h = (r.get("hits") or [{}])[0]
        P.check("alice finds her turn by a word of her prompt, on its branch",
                h.get("kind") == "turn" and h.get("field") == "prompt" and h.get("branch") == "fix-login", json.dumps(h)[:600])
        r = find(P, "alice", "login.rs")
        P.check("and by the file it changed", any(k[0] == "turn" for k in kinds(r)), kinds(r))
        r = S.until(lambda: (lambda v: v if any(x.get("person") == "bob" for x in v.get("hits", [])) else None)(
            find(P, "alice", "billing")), 45) or {}
        b = next((x for x in r.get("hits", []) if x.get("person") == "bob"), {})
        P.check("she finds bob's change by its file, said as shared only",
                b.get("kind") == "change" and b.get("file", "").endswith("billing.rs") and b.get("shared_only"),
                json.dumps(b)[:600])
        r = find(P, "alice", BOBS)
        P.check("no word of bob's prompt reaches her search", not r.get("hits") and r.get("total") == 0, kinds(r))
        r = find(P, "alice", WORD, "--branch", "main")
        P.check("narrowing to another branch leaves nothing", not r.get("hits"), kinds(r))
        r = find(P, "alice", "hidden_plan")
        P.check("bob's session in a repository of no shared project is not found", not r.get("hits"), kinds(r))
        r = S.until(lambda: (lambda v: v if v.get("hits") else None)(find(P, "bob", MSG)), 30) or {}
        P.check("bob finds the message alice wrote him, by a word of it",
                [x.get("kind") for x in r.get("hits", [])] == ["message"], kinds(r))
        out = P.cli("alice", "find", "zebrafishes")
        P.check("the terminal says no match and what is recorded", "No match" in out and "recorded" in out, out)

        # 2. In the page.
        P.fill("alice", "Search prompts, replies, changes, and messages", WORD)
        P.see("alice", "1 match")
        P.shot("alice", "one")
        P.fill("alice", "Search prompts, replies, changes, and messages", "rs")
        P.see("alice", "only shared activity metadata", ms=20000)
        P.shot("alice", "two")
        P.click("alice", "bob 1", within="Only who", withinRole="group")  # (its count: one match is bob's)
        P.see("alice", "billing.rs")
        P.see("alice", "login.rs", not_=True, ms=5000)
        P.shot("alice", "narrowed")
        P.click("alice", "Clear filters")
        P.fill("alice", "Search prompts, replies, changes, and messages", MSG)
        P.see("alice", "five retries at most")
        P.shot("alice", "message")
        # pressing the message opens the conversation with bob at that message, not the comparing of words
        P.click("alice", "You to bob", loose=True)
        hit = S.until(lambda: P.do("alice", "eval", js="(()=>{const e=document.querySelector('.mx9hit');if(!e)return null;"
                                                    "const r=e.getBoundingClientRect();return {t:e.textContent,in:r.top>=0&&r.bottom<=innerHeight,"
                                                    "f:document.activeElement===e}})()"), 20)
        P.check("pressing the found message opens the conversation at that message, in view and focused",
                hit and MSG in hit.get("t", "") and hit.get("in") and hit.get("f"), hit)
        P.check("... and not the comparing of words", "They all match" not in P.text("alice"), P.text("alice")[:600])
        P.shot("alice", "message-opened")
        td = P.do("alice", "eval", js="[...document.querySelectorAll('[aria-label=\"What bob did today\"] li')].map(e=>e.textContent)")
        P.check("bob's panel says first what he did today, with what changed, and what is not shown and why",
                td and any("billing.rs" in x for x in td) and "stay private unless you join" in P.text("alice"), td)
        P.click("alice", "Find")
        P.fill("alice", "Search prompts, replies, changes, and messages", WORD)
        P.see("alice", "1 match, in what was asked or answered")
        P.do("alice", "press", key="ArrowDown")
        P.do("alice", "press", key="Enter")
        P.see("alice", "make login keep the session", ms=20000)
        P.shot("alice", "opened")
        # Escape climbs as it does everywhere: from the turn to its session, then back to the results.
        P.do("alice", "press", key="Escape")
        P.see("alice", "Not live", ms=10000)
        P.do("alice", "press", key="Escape")
        P.see("alice", "1 match, in what was asked or answered", ms=10000)
        v = P.do("alice", "eval", js="document.querySelector('.sr9q')?.value")
        P.check("Escape comes back to the same results", v == WORD, v)
        P.fill("alice", "Search prompts, replies, changes, and messages", "zebrafishes")
        P.see("alice", "No matches for")
        P.check("a word that is nowhere says no match with what is recorded", "1 turn asked and answered" in say(P), say(P))

        # 3. bob is taken out of api: nothing of alice's work there is in his search any more.
        r = S.until(lambda: (lambda v: v if any(x.get("person") == "alice" for x in v.get("hits", [])) else None)(
            find(P, "bob", "login")), 45) or {}
        P.check("before: bob finds alice's change to login.rs", any(x.get("person") == "alice" for x in r.get("hits", [])),
                kinds(r))
        P.cli("alice", "project", "remove", "api", "bob")
        gone = S.until(lambda: "not a member" in P.cli("bob", "project"), 30)
        P.check("bob's computer knows he is out of api", gone, P.cli("bob", "project"))
        r = find(P, "bob", "login")
        P.check("after bob is taken out of api his search finds nothing of alice's there",
                not any(x.get("person") == "alice" for x in r.get("hits", [])), kinds(r))

        # 4. alice clears her history: her turn is gone at once, and the screen says nothing is recorded.
        out = P.cli("alice", "history", "clear")
        r = find(P, "alice", WORD)
        P.check("after history clear her turn is not found", not r.get("hits") and r["recorded"]["turns"] == 0,
                json.dumps(r.get("recorded")) + " " + out[-200:])
        P.fill("alice", "Search prompts, replies, changes, and messages", WORD + " ")
        P.see("alice", f"No matches for \u201c{WORD}\u201d", ms=10000)
        P.shot("alice", "cleared")
        P.check("the page no longer counts any turn among what is recorded", "turn" not in say(P), say(P))
    except S.Step as e:
        P.check("the part ran to its end", False, e)
        for w in P.opened:
            P.shot(w, f"failed-{w}")
    finally:
        P.finish()
    return P


if __name__ == "__main__":
    sys.exit(0 if all(ok for _, ok in main().results) else 1)
