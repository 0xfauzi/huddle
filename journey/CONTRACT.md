# The way in, and working in one session (agreed by the owner, 29 December 2026)

Three people who had never seen Huddle used it (walks/). Getting two people into one Claude Code session took 46 actions
and 8 confirmation windows, and even then only one of the two could write to Claude at a time. The owner saw the drawings
(pictures/, index.html?s=1..6&t=light|dark) and said: build this way in. The drawings are the look and the words; THEME.md
(phase-9/) stands above them.

## What must be true at the end
1. Starting from nothing, the host confirms ONE window with one code, the guest none. The guest's own agents are not touched.
2. Host and guest can both write to Claude at any time. Prompts run one at a time, in the order they were sent.
3. Everything the window agreed to is said in it, in plain words. Nothing is given that it did not name.
4. Only the host answers permission requests (unless they gave that right as today).
5. Team and project still exist underneath, made without a question: team "<name>'s team", project named after the repository.
   The words Team, Project, wheel, drive, host, grant are not needed on this path. Two words: "write to Claude", "only watch".
6. Taking back is one press, at once, no window.

## Safety, decided
- A single-use invitation takes the place of comparing words FOR WATCHING AND WRITING ONLY. The machine that opens it is
  recorded as "came in by your invitation" (its own state, never "words compared"; `KeyCheck` gets a value for it), bound to
  that endpoint and its member entry, exactly as a compared key is. If the person adds another computer, or the entry changes, it no
  longer counts. Approving commands, answering for the host, and every other right still need compared words.
- The secret is 128 bits or more from the system's randomness, used once: the first machine that opens it has it (atomically; the
  same machine may retry after a dropped link and gets the same answer). Until opened it is good for 24 hours at most. It can
  be taken back at once. Only the computer that made it can redeem it; no other member may. The secret is kept hashed, is never
  in a log, a debug log, an agent's context, or the team state in clear, and is hidden as invite codes are (`debuglog::hide_text`).
- An agent on the host's computer must not be able to make or widen an invitation: making one always goes through Huddle's window.
- Asking what an invitation is (before joining) uses nothing up, and tells only what the join screen shows.
- Consent is checked again when it is used: session still live and the same one, invitation not taken back, project still holds
  the repository, same team, rights as the window named. If anything changed: refuse and say what.
- Rights given by it are ordinary signed grants (watch in full; drive when "write"), over this one session, ended when it ends.
- A computer without a screen keeps today's way (passkey); say so rather than half-doing it.

## Who does what
A `claude/journey-invite`   the daemon side of the invitation: new `src/daemon/invited.rs` and `src/daemon/web/invited.rs`, team/verify/grants.
B `claude/journey-write`    both write: daemon (`joined.rs`, `drive.rs`, `wheel.rs`, `live.rs`) and the live session's page (`page.js`, `wheel.js`).
C `claude/journey-screens`  the screens: `start.js` (first screen, start, code, open an invitation, join) and a new `src/web/invited.js` (the
                            invitation inside a session, "Invite someone else", the invited person as compared or not).
D `claude/journey-everyday` the everyday faults in walks/day.md and walks/pair.md. Not the way in, not live writing, not tasks.
Each stays in its own files as far as it can; a change in a shared file (page.css, api.js, page.js for C, docs/page.md) is small and in one place.

## The routes between A and C (all as the page's other routes: token, Origin, same errors `{error, kind}`)
GET  /api/invited/start      -> {folders:[{path, shown, repo|null, last_ms|null}], claude:{found, connected}, reach:{vpn:{name}|null, relay:url|null},
                                team:name|null, person, window:bool, why_not|null}
                                folders: where Claude Code last worked on this computer (its own records of sessions Huddle already reads), newest first, at most 8.
POST /api/invited/start      {folder, may:"write"|"watch", reach:"near"|"vpn"|{relay:url}, person} -> ConfirmStarted (as every window).
                                On Confirm, in this order, each step safe to repeat: team if none, relay/VPN choice, connect Claude Code if not, project if none lists
                                the repository, start the live session, make the invitation. The ticket's end says {session, invitation:id} or which step failed and what stays.
GET  /api/invited?session=ID -> {invitations:[{id, session, may, made, expires, state:"waiting"|"opened"|"taken_back"|"ended"|"late", by:{person,machine,at}|null}]}
GET  /api/invited/text?id=ID -> {text, line}      the whole message to send (who invites, onto what, how to install, the line to paste), and the line alone
POST /api/invited/make       {session, may} -> ConfirmStarted      another person into a session that runs
POST /api/invited/back       {id} -> {said}        at once, no window
POST /api/invited/read       {text} -> {from, machine, project, session, agent, started, may, expires, mine:name|null}   kinds: bad, used, late, taken_back, ended, offline, other_team
POST /api/invited/join       {text, person} -> {session}        joins the team, the project and the session in one step; the page then opens the live session
The line starts `hd2-`. A pasted whole message is read as well as the line. `hd1-` links and four words keep working on the same field, as today.

## Between B and C (in the live session's state, fields older Huddles ignore)
writers:[{person, machine, since}]      guests who may write now, the host not among them
next:[{id, by, text, at}]               prompts that wait, in the order they will run; the host may take out any, a guest their own
Setting one guest: POST /api/live/may {session, person, may:"write"|"watch"}: "watch" at once; "write" without a window when the person already has a drive grant for this
session from an invitation or an answered window, else through the window.
Older guests keep today's wheel. Codex sessions keep today's wheel in this version.

## Checking
Use it as two people with a browser on two running Huddles (tests/e2e/lib), look at every screenshot at full size, light and dark, 1440x900, 1280x640,
720 wide. Then the checks. Only a fault that loses work, does what nobody asked for, weakens a safety rule or locks someone out holds a merge;
the rest goes to docs/follow-ups.md.
