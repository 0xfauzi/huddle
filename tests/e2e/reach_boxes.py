"""One's own mailboxes, against real daemons (the pattern of page_story.py's parts): alice and bob in one team.

    cargo build && python3 tests/e2e/reach_boxes.py

- alice opens two mailboxes with `huddle listen --as`; bob writes to both. `huddle mailbox` says what is unread and
  from whom; a rename first says what happens to its mail, and only `--yes` does it.
- On the page (This computer, Your mailboxes here): the sentence before the button says what happens to the mail;
  Put away takes the mailbox out of `huddle who` on both sides; Bring back puts it back.
- After a restart of alice's daemon, what was renamed and retired holds: mail bob sends to the old name reaches the
  same mailbox under its new name, and he is told; to the retired name it is refused with the reason.
- bob's computer is away while alice renames and retires; what bob writes meanwhile waits on his computer, and when
  the two meet again, alice's side decides: the renamed one's into the same mailbox, the retired one's refused. No
  message ever reaches another session.
"""
import os, signal, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import page_story as S  # noqa: E402

P = S.Part("boxes", {"alice": "mbp", "bob": "xps"})
P.delivers("alice", "bob")  # (what holding does with a mailbox is page_mailboxes.py's)


def says(name, out, *want):
    P.check(name, all(w in out for w in want), out[-600:])


def gone(pid):
    for _ in range(80):
        try:
            os.kill(pid, 0)
            time.sleep(0.25)
        except OSError:
            return


try:
    S.team_cli(P)
    # One project in common: a teammate may write to the person's own mailboxes then (any project in common).
    P.in_terminal("alice", "project", "create", "web", "--repo", "acme/web")
    P.in_terminal("alice", "project", "add", "web", "bob")
    for n in ("review", "notes"):
        P.cli("alice", "listen", "--as", n, "--wait", "0")
    S.until(lambda: "review" in P.cli("bob", "who"), 20)
    sent = P.cli("bob", "send", "alice/review", "a first look") + P.cli("bob", "send", "alice/notes", "for the notes")
    says("huddle mailbox: unread and from whom", P.cli("alice", "mailbox") + sent, "review", "1 unread, from bob")
    out = P.cli("alice", "mailbox", "rename", "review", "api-review")
    says("a rename says first what happens to its mail", out, "moves with it to alice/api-review",
         "Nothing has changed yet")
    says("and nothing changed", P.cli("alice", "mailbox"), "  review ")

    # The page: put notes away, see it leave `who`, bring it back.
    P.open_huddle("alice")
    P.do("alice", "eval", js="HUD.nav.place('computer')")
    P.click("alice", "Network, storage, leaving")
    P.click("alice", "Your mailboxes here")
    P.see("alice", "where teammates write to you")
    P.click("alice", "Put away notes")
    P.see("alice", "Its 1 unread message, from bob, stays in it.")
    P.shot("alice", "boxes-put-away")
    P.click("alice", "Put it away")
    P.see("alice", "Put notes away. Its mail is kept.")
    P.check("put away: out of who for alice", "notes" not in P.cli("alice", "who"))
    P.check("put away: out of who for bob", S.until(lambda: "notes" not in P.cli("bob", "who"), 15))
    says("mail to it is kept, and bob is told", P.cli("bob", "send", "alice/notes", "still there?"),
         "put the mailbox notes away")
    P.click("alice", "Bring back notes")
    P.see("alice", "Brought notes back: 2 unread wait in it.")

    # Rename and retire, then a restart of alice's daemon.
    P.cli("alice", "mailbox", "rename", "review", "api-review", "--yes")
    P.cli("alice", "mailbox", "retire", "notes", "--yes")
    P.cli("alice", "stop")
    out = P.cli("alice", "mailbox")
    says("after a restart: renamed and retired hold", out, "api-review", "review  renamed to api-review",
         "notes  retired")
    says("the old name is not listened on again", P.cli("alice", "listen", "--as", "review", "--wait", "0"),
         "renamed the mailbox review to api-review")
    S.until(lambda: "api-review" in P.cli("bob", "who"), 20)
    says("to the old name: the same mailbox, and bob is told",
         P.cli("bob", "send", "alice/review", "after the restart"), "it waits there as alice/api-review")
    says("to the retired name: refused, with the reason", P.cli("bob", "send", "alice/notes", "hello?"),
         "alice retired the mailbox notes")

    # bob's computer is away while alice changes two more; what bob wrote meanwhile is decided as it arrives.
    for n in ("eps", "zeta"):
        P.cli("alice", "listen", "--as", n, "--wait", "0")
    S.until(lambda: "zeta" in P.cli("bob", "who"), 20)
    b = P.pid("bob")
    os.kill(b, signal.SIGTERM)
    gone(b)
    P.cli("alice", "mailbox", "rename", "eps", "eps2", "--yes")
    P.cli("alice", "mailbox", "retire", "zeta", "--yes")
    a = P.pid("alice")
    os.kill(a, signal.SIGSTOP)  # alice's computer away as bob's comes back: bob's mail waits on his computer
    try:
        o1 = P.cli("bob", "send", "alice/eps", "written while apart, to eps")
        o2 = P.cli("bob", "send", "alice/zeta", "written while apart, to zeta")
    finally:
        os.kill(a, signal.SIGCONT)
    says("bob's mail waits on his computer", o1 + o2, "queued on xps")
    got = S.until(lambda: "written while apart" in (x := P.cli("alice", "listen", "--as", "eps2", "--wait", "0"))
                  and x, 30) or ""
    says("the renamed one's reaches the same mailbox", got, "written while apart, to eps")
    log = S.text_of(os.path.join(P.hh("bob"), "daemon.log"))
    P.check("the retired one's is refused on arrival, and bob's computer has the reason",
            S.until(lambda: "alice retired the mailbox zeta" in S.text_of(os.path.join(P.hh("bob"), "daemon.log")),
                    20), log[-800:])
    P.check("no message reached another session",
            "written while apart, to zeta" not in "".join(P.cli("alice", "listen", "--as", n, "--wait", "0")
                                                           for n in ("eps2", "api-review", "terminal")))
except Exception as e:
    P.check(f"stopped: {e}", False)
finally:
    P.finish()

bad = [n for n, ok in P.results if not ok]
print(f"{len(P.results) - len(bad)}/{len(P.results)} checks passed in {time.time() - S.T0:.0f} s")
if bad:
    print("Failed:\n  " + "\n  ".join(bad))
    sys.exit(1)
if os.environ.get("HUDDLE_E2E_KEEP") != "1":
    S.shutil.rmtree(S.TOP, ignore_errors=True)
