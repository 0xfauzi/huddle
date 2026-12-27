# Report: claude/p10-askperson

Five parts, each landed on claude/p10-together on its own, each proved by using the real program as two or three
people with real Claude Code, one short e2e script per part. All screenshots are 1440 wide unless said otherwise.
What is not built, or not tried, is listed at the end of each part and again at the bottom.

| Part | Landed | Proof | Checks |
|---|---|---|---|
| 1. ask_person (moment 6) | yes | tests/e2e/askperson.py | 16 of 16, rerun on the merged build |
| 2. The plain way of approving (moment 8) | yes | tests/e2e/fine.py | 21 of 21, rerun on the merged build |
| 3. A guest writes down a decision (moment 9) | yes | tests/e2e/guestdecide.py | 11 of 11, rerun on the merged build |
| 4. Ask to look, from the page | yes | tests/e2e/lookask.py | 9 of 9, rerun on the merged build |
| 5. Add-on commands /drive, /back, /why, /decide, /record | yes, /together not built | tests/e2e/bandcmds.py | 21 of 21, rerun on the merged build |

## 1. ask_person

bob's Claude asks alice a question through Huddle's MCP tool `ask_person`. bob sees it first and sends it (or does
not); alice answers on her page or her band; the answer goes back to bob's Claude, and bob sees it.

![alice's page: the question, her answer box](shots/1-ask-person-alice.png)

![bob's page: both answers, and what Claude did with them](shots/1-ask-person-bob.png)

Not built or not tried: no black wait bar on bob's strand while a question is held; held questions live in memory
only (a restart forgets them); no mapping in bridge.rs; the late answer (after Claude Code's 60 second tool limit
ended the call) and "alice left the team" paths were not run; no 720, dark or 80-column shots of this part.

## 2. The plain way of approving

While Claude waits for bob to allow something in a live session, alice (a guest) can tell bob "it is fine" or "deny
it", with a word. It gives no right: bob still answers, and reads alice's word at the request. On the band: `1 tell bob
it is fine  2 tell bob to deny`. A guest is told when bob's Huddle is too old to take it, and nothing is sent.

![alice's page: her part of the request](shots/2-plain-way-guest.png)

![bob's page: alice's word above Allow once](shots/2-plain-way-host.png)

![carol's Huddle is older: alice is told plainly](shots/2-plain-way-older-huddle.png)

Beside prototype moment 8 (a crop, 840 wide; the page on the left, the prototype on the right):

![beside the prototype](shots/2-plain-way-beside-prototype.png)

Not built or not tried: it works only in sessions Huddle runs live; in a session shared in place, the dialog is in the
host's own terminal and has no place for a guest's word. The host's band does not show the guest's word (only the page
does). The guest's box adds a field for the word that the prototype does not have. Shots at 1440 light only.

## 3. A guest writes down a decision

"Write down a decision" now works for a guest: the decision goes to the host's computer, which writes it with the
guest's name, so the record on every computer says whose it is. With an older Huddle on the host's computer the guest is
told, and nothing is written.

![bob's page: the decision is alice's](shots/3-guest-decides-host.png)

![bob's record: Decided, by alice](shots/3-guest-decides-record.png)

Not built or not tried: shots at 1440 light only.

## 4. Ask to look at a teammate's session, from the page

Where a teammate's session cannot be joined yet, its box offers "Ask to look": a few words and "Ask bob" send the act
`look`. bob reads "carol asks to look at web-claude with you: ..." with Share it and Not now. Share it goes through
Huddle's window (naming carol and the session); carol reads how her ask stands and can join once it is shared. With an
older Huddle on bob's computer the page shows the old "Ask to join".

![carol's page: the form](shots/4-ask-to-look-form.png)

![bob's page: Share it, Not now](shots/4-ask-to-look-host.png)

![carol's page after bob shared it: Join](shots/4-ask-to-look-shared.png)

![bob's page, dark](shots/4-ask-to-look-host-dark.png)

Also taken, not included here to stay small: the same four states at 720 and in dark mode (they hold up). The prototype
draws this ask only in the terminal band (`alice asks to look at web-bob with you: ... 1 share it 2 not now`); the page
form has no drawing of its own, so it uses the drawing's "Ask someone in" form. Not tried: "Not now" from bob's side
in the e2e (the room.js box existed before this part and was not changed).

## 5. Add-on commands

Each command is the band's word for what the page already does (src/daemon/bandcmds.rs):

- `/drive` (a guest asks for the wheel), `/drive withdraw`; `/drive NAME [TURNS]` (the host lets NAME drive, Huddle's
  window first). If NAME did not ask, it is an offer, and NAME's band shows `bob offers you the wheel of web-bob.
  [1 take it] [3 not now]`.
- `/back` (the host takes it back at once; the guest who drives gives it back), `/back send` (what is in the prompt box
  goes too), `/why WORDS` after a take-back.
- `/decide WORDS` and `/record` (several lines, in the transcript).
- At 80 columns a request's keys get a line of their own.
- The status line no longer says "hosting, nobody joined" while someone looks at a teammate's session; another lane
  had already changed that, and it was checked here (below: `huddle: on | bob in web`).

A fault found by the e2e and fixed: with the add-on every Claude Code session is hosted from its start, so "this
session" alone made `/drive alice` and `/back` act on two different sessions. They now prefer the session a teammate is
in.

bob's page, after alice typed `/drive`:

![bob's page: alice asks to drive](shots/5-drive-asked-host.png)

alice's Claude Code at 80 columns, a request waiting for bob:

```
huddle · bob online                                                         [-]
Claude waits for bob to allow: git commit --allow-empty -m 'empty'
[ 1 tell bob it is fine ] [ 2 tell bob to deny ]
────────────────────────────────────────────────────────────────────────────────
❯
────────────────────────────────────────────────────────────────────────────────
  huddle: on | bob in web
```

alice at 80 columns, bob's offer of the wheel:

```
huddle · bob online                                                         [-]
bob offers you the wheel of web-claude-bob. [ 1 take it ] [ 3 not now ]
```

alice's `/record` at 80 columns:

```
❯ /record
  ⎿  huddle: web-claude-bob, Claude Code on bob’s computer, acme/web
     27 December 2026, 20:06 to 20:06
     People: bob, alice
     Turns: bob 1 (20:06)
     Decided: Keep five tries; raise the last error (alice, 20:06)
     The turns, in order:
     20:06 bob: Run exactly this one Bash command and nothing else: git commit
     --allow-empty -m 'empty'
     Counted from what happened; kept on mbp.
```

bob's Claude Code at 160 columns:

```
❯ /drive
  ⎿  huddle: Huddle's window asks you first: type HKEN into it. Then alice says yes or not now.
❯ /back
  ⎿  huddle: You drive web-claude-bob again: alice can no longer send prompts into it. /why WORDS tells them why, if you like.
```

Not built or not tried:

- `/together` is not built. It still says a later Huddle does it ("Show the words" on the page does it). Building it
  means streaming Claude Code's prompt box into the shared-text engine as the person types; the add-on can only read
  the box when asked, and that was not tried.
- Asking for the wheel and `/why` work only in sessions Huddle runs live (the wheel lane covers only those). In a session
  shared in place, the band says to ask with `/tell`; the host can still let someone drive with `/drive NAME` and take it
  back with `/back`.
- `/back send` and `/why` were not run in the e2e. `/drive NAME 3` (counted turns) was not run.
- The terminal width comes from `process.stdout.columns` where Claude Code gives it, else 80. Which one Claude Code
  gives was not measured; the 80-column split was seen at 80 columns only.
- The `/record` text was captured before a fix that stops the band from also showing it on its one line; the run after
  the fix passed, but its capture was not kept.

## Not built or not tried, all together

- ask_person: no black wait bar for a held question; held questions forgotten on restart; no bridge.rs mapping; the late
  answer and "left the team" paths not run; no 720, dark or 80-column shots.
- The plain way: live sessions only; the host's band does not show the guest's word; an input field the prototype does
  not have.
- `/together` not built. Asking for the wheel and `/why` in live sessions only. `/back send`, `/why`, counted turns not
  run in an e2e.
- 720 and dark shots exist only for part 4. Terminal captures at 80 and 160 columns exist only for part 5.
- The lab's network proxy refused the organization's connector
  hosts that real Claude Code tries at start; that was left alone and did not affect any check.
