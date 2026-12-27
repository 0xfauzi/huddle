# Passkeys in a remote workspace: report

Branch: `claude/passkeys`. Main is merged in (merge commit `7471812`, no rebase, no force), and three commits follow it:
`52f5015` (code), `502f26b` (end-to-end test), `4d6c00e` (docs). Nothing was landed or merged into main or
claude/p10-together.

## Is it ready to go into main?

Not yet, for three reasons. The code is in reasonable shape and the attacks I could think of fail. These three
reasons are things the owner should decide or test first:

1. **Not tried in a real workspace.** Everything below ran on one Linux machine. A daemon was made to believe it
   ran in a workspace, Chromium used its virtual authenticator over the DevTools protocol, and a local TLS proxy
   gave the relay an https name. No real Codespaces, Coder or dev container. No real phone or security key. No
   macOS or Windows browser. The parts most likely to break there are the forwarded-port origin and how the
   relay's confirm page opens from the workspace's page.
2. **One right is checked only by the computer that asks.** The workspace's daemon refuses to make words for
   another computer of your own ("invite your own computer") without a passkey, but teammates do not check a proof
   for it. An agent that holds the workspace's key and signs without the
   daemon gets a computer that is neither screen-trusted nor in any project. That is no more than the team link
   already gives anyone, but it is weaker than the other rights, which teammates check.
3. **Older Huddles do not check.** A teammate on a build from before this branch applies grants, project changes,
   a relay move and removals signed by the workspace without looking for a passkey. The protection holds only
   once every teammate runs the new build. Older builds ignore the new fields safely: a unit test covers that and
   nothing breaks. But they also do not enforce them.

Also not done:
- **Passing a right on** (`huddle pass`) by passkey has a code path (`What::Pass`, the same confirm page as a grant)
  but this run never exercised it end to end.
- **Settings the page still marks "needs the window too"** have no passkey route: the longest time for access,
  connecting an agent, how long records are kept, and telling teammates until when you are quiet. You can see
  them in `shots/owner-computer-1440.png`. Each one makes a workspace's agent more trusted, so they should stay
  closed until someone decides.
- **The relay must be updated** for the two new confirm pages (`remove`, `invite-me`). An older relay shows "This
  page is older than your Huddle: ask whoever runs your team's relay to update it." and confirms nothing. I read
  that in the code, but did not run an old relay.

If the owner accepts point 2 as designed and treats point 3 as an upgrade note, then the remaining bar is point 1:
one real run in Codespaces or Coder with a phone passkey.

## What now works and how I saw it

### CI

- On the final commit `4d6c00e` and on merge commit `7471812`: test on ubuntu-24.04, windows-latest and macos-15,
  and e2e, all passed. The branch's earlier CI had failed clippy on Linux and Windows. That failure is gone.
- Local, on the final tree: `cargo clippy --all-targets -D warnings` clean, `cargo test --bins` 978 passed and 0
  failed.

### End to end: `tests/e2e/passkeys.py`, 89 of 89 passed

Two people: alice in a workspace without a screen, bob on a computer with a window. Two real daemons, a relay
with an https name, and Chromium with a virtual authenticator. Both pages were looked at, and the screenshots are
in `shots/`.

- **Set up.** alice makes a passkey on the relay's register page, which shows six words. bob's page shows the same
  six words, and bob binds the passkey with his window code. From then on the team checks passkeys at the relay's
  name.
- **Allowing a call.** bob's gate asks alice. Her page opens the relay's confirm page, which shows the call exactly
  as the gate made it (`shots/confirm-page.png`). She allows it with the passkey and the call runs. The proof is
  kept in bob's approval record, and **`huddle approvals verify` on bob's computer checks alice's passkey again
  for each allow**.
- **Refusal told to the approver.** When bob's computer does not take an allow, alice's page says so beside the
  call, with the reason, and she can allow again (`shots/owner-allow-not-taken-1440.png`).
- **Attacks by an agent in alice's workspace, all refused:**
  replaying an answer and its proof; using a captured proof for another request; the agent's key under alice's
  credential id; the agent's own credential; a key the agent asks to bind, which gets other six words that bob
  can see do not match; the workspace binding its own key; a made-up person with a "screen" binding the agent's
  key; asking for the passkey from another origin (5 rpId variants, each a SecurityError or NotAllowedError);
  reading the confirm page across origins; the agent's page making its own passkey; sending the open confirm
  page another call (it keeps showing the gate's); changing the page's address while alice reads (Confirm turns
  off).
- **Handing out rights (G1-G6).** An agent-signed grant is refused by bob's computer. So is a grant carrying the
  allow's proof. alice gives bob a right on her Team page, the relay's page names it (`shots/confirm-grant.png`),
  and bob's computer checks the passkey and holds the grant.
- **Project change (P1-P4).** The agent signs bob into project tools. bob's computer does not count it. alice adds
  bob on her page with her passkey, and bob counts in tools.
- **Relay change (R1-R3).** The agent moves the relay. bob's computer keeps the old one. alice moves it with her
  passkey ("the whole team moves") and bob's computer takes it.
- **Inviting one's own other computer (I1-I6), new.** The workspace's terminal refuses `huddle invite --me` and says
  where to do it. alice makes the words on her page with her passkey (`shots/confirm-invite-me.png`). Her laptop
  joins with them as alice. It is not screen-trusted on the workspace's word, and it is in no project of alice's
  by itself.
- **Taking someone out (X1-X4), new.** The agent signs mallory out without a passkey, and bob's computer keeps
  mallory. The terminal refuses `huddle remove` and says where. alice takes mallory out on her page
  (`shots/remove-sure.png`). The relay's page names the computer (`shots/confirm-remove.png`), and bob's computer
  checks the passkey and takes mallory out (`shots/owner-team-1440.png`).
- **Verifying a person (V1).** alice compares words with bob on her page and confirms with her passkey
  (`shots/confirm-verify.png`).
- **Page widths.** The computer and team pages fit at 1440, 720 (dark) and 400 wide.

### Unit tests added for removal

In `src/passkey/team_tests.rs`, a removal signed by a computer that is not screen-trusted is refused in each of
these cases: no proof, a proof for another origin, a proof naming other computers, and a proof attached by
another computer. It counts with the right proof, and a team rename afterwards keeps it counting. Leaving, and a
removal from a computer with a screen, need no passkey.

### Doctor

`huddle doctor` now also names: a computer that should be screen-trusted but is not, a removal of a teammate that
is waiting for a passkey, and a relay change that is waiting for one. I read this in the code and in unit tests.
I did not take a screenshot of the doctor output in this run.

## How the merge was done

About 11 files conflicted (confirm, elsewhere, web, doctor, drive, page.html, page.js, day.js, draw.js,
computer.js, rights.js, team.js). Main's own refusals, relay chooser, collapsible notes and checked locks are
kept, and the passkey is added beside them. Where main says "needs Huddle's window", the page now offers the
passkey instead when one is ready (`D.win(button, true)`).

## Small things to know

- The first commit after the merge, `52f5015`, has its body run into the subject line because the line break was
  lost. It is pushed, and history may not be rewritten, so it stays.
- `same_name`: what a person confirmed carries the team's name of that moment. A later rename does not undo it,
  because the check copies the name from the proof's own record. This also fixes project and relay proofs, which
  would have stopped counting after a rename.

## What I did not try

- A real workspace (Codespaces, Coder, dev container), a real authenticator, and browsers other than Chromium.
- A team with a teammate on an older Huddle, beyond the unit test that older builds pass the state on.
- Passing a right on by passkey, end to end.
- An old relay serving the new confirm pages.
- Many teammates at once, or a removal racing a grant.
