# Huddle's page: specification

Agreed by the owner on 2026-12-22, and copied here from the owner's design files as built in step 2 of "Live sessions"
(DESIGN.md). Where the build had to differ, the text below says so in a **Built:** note, and the last section lists every
difference with its reason. The page is `src/web/` (served by `src/daemon/web.rs`); `huddle page` opens it.

The reference page (`page/index.html` in the owner's design files, with sample data, a foot bar only for the prototype,
and its own check scripts) decides layout, type, colour, words and motion; it is not in this repository. Where this text
and the reference differ, this text decides. A rule that cannot hold is changed openly, with the reason in DESIGN.md.

## The idea
- Each person is a strand of ink in their own colour. Colour never means anything but a person. The driver's strand is thick and in the middle; the others lie beside it; strands cross where driving changes hands. Black is only for what waits for the person looking.
- Four levels: Project, Session, Turn, File. Moving between them keeps the strand on the screen and moves it to its new place.
- Something moves only when something happened. Nothing moves while the page is idle. Under reduced motion nothing moves.

## Project
- Project names in the header (only projects this person is in), with the number of live sessions of the others. Then one line of people with what they may do in plain words.
- One drawing of the day, in three columns that hold for every row, whatever its hour: at the left the name, one line of
  text and the agent and computer; then the clock, where every session is a strand from its real start to its end or to
  now; at the right, in the frame's own column (360 px, 28 from the window's edge), what is true now and what to do. All
  three hang from one line, the strand's. A row is as high as its highest part, and the next begins 26 px under it. A
  vertical line marks now. Nothing of it moves when a panel opens: the panel stands over the right column.
- The first row is New session: the folder it starts in, how it asks, and Start it. Its folder opens "Where it starts" in
  the panel: the folders sessions ran in, and one typed. On a day where nothing ran the row says so, its strand not begun and its ring at now, and its one button is
  "Start a session".
- Beside the people: Write, Ask for work, Hand over; at the right column's edge "What happened", with how many of its
  lines are new, which goes to the account under the day.
- What a strand may show: for a session this person hosts or takes part in, who drove and when. For any other session only what Huddle already shares: one thin strand in the host's colour that swells where activity was, and changed files. Never the prompts, commands, output or drivers of a session the person is not in.
- The line of text is the status a session set with `huddle status` if there is one, else the latest prompt (own or joined sessions), else the changed files. The branch goes on the small line after the agent.
- Messages: a line leaves the sender's strand in the sender's colour and joins the receiver's. Not yet delivered: it stops short with an open ring. Held: it stops at a black bar. Pointing shows the text and its reply; a click opens the conversation. The number under a session opens the same by keyboard. Only messages sent or received by this person's own sessions. The word is "Given to dana's Codex", never "read".
- Sessions that write to each other, or changed the same file, lie next to each other; a session where something waits for this person goes first. The order is set when the page opens and does not change by itself; new sessions are added at the end.
- At the right, level with each session: what waits for this person, or what is true now, then in one line what one can do
  there: a button, then icons. A running session that has not been heard of for 15 minutes says so behind what it says it
  does ("Working, last news at 20:14"); a message of one's own that is held on the other's computer is said on the row it
  went from. What waits is answered first: hosting is not offered on a row where something does.
  **Built:** a teammate's session that is live cannot be told from one that is not (the `live_state` broadcast to
  every machine with a grant is not built), so "Join" is offered on every running session of a teammate who gave this
  person watch-full in the project.
- One panel at the right for the one open thing: a conversation with a box to write in, a person's access, or the go-live code. On a narrow window it goes below; what is written about one session opens right under that session's row, the rows after it make room, and the page scrolls only as far as shows the row and the panel (`ur9w`, `toSide`).
- Added to the reference (built): when something that waits for this person is outside the visible part, the header shows one black button, "One more thing waits for you" or "3 more things wait for you" (each wait counted, also two in one session), that scrolls to the first. It goes when nothing is hidden.
- The clock's part of the day (issue 27, `zoom.js`): by default the whole day so far. In the clock's own row, right of
  now (above the clock where a panel or a half screen leaves no room there), one of a few (the kit's `one`): Last 15
  minutes, Last hour, Today, the one shown filled in ink; none is filled while the window stands elsewhere, and "Back
  to now" (an icon with its word) stands before them. A pinch, or Ctrl or Cmd with the wheel, zooms at the pointer over the drawing;
  the wheel alone zooms over the hours; a sideways wheel or a drag on the drawing moves it; the hours take the focus,
  and there plus and minus zoom, the arrows move by a quarter, Home goes to the day's start, End or N back to now, 0
  to the whole day. Five minutes is the least shown. A window that ends at now follows now; one that ends in the past
  stays there whatever arrives, its end time grey where now was, and "Back to now" before the three words. Strands
  that run on past an edge of the window end there, flat (no fades); where the names stand above the clock, a narrow
  window, they run off the page's left edge. Sessions with nothing in the window leave the drawing
  (never one that waits for this person) and are named once under it, each name bringing the window to its session;
  while a hand moves the window the rows stay as they were and are counted again when it lets go. The window is kept
  per project for the tab: opening a session and coming back finds it. A session's target is at least 28 px wide
  around its true span; its drawn length stays true. The change of window from the words and keys is a soft slide of
  320 ms; none with reduced motion.
- What happened today (issues 30 and 32, `src/web/feed.js`). Under the day and under work asked for: one line each in time
  order, the time, a short strand in the person's colour, and what in plain words ("bob's deploy-fix changed run.sh", "You
  started migrations and asked: ...", "dan's rate-limit changed limit.rs and config.rs, and ended"); what one session did
  in one minute of the clock is one line. A line's session name opens its session or turn (yours, or one you joined) or a
  teammate's row. It follows the newest while the reader is at its end; scrolled up, or with the pointer or keyboard on
  it, it holds still and counts what came ("3 new lines since you scrolled up. Go to them"); a row cut by the list's edge
  is faded whole. The newest 150 lines are drawn, and 150 more each time one reads up to the first; a line that says what
  it said is not drawn again. With more than twelve lines, what to choose from stands beside them in the right column:
  whose sessions (the people in their colours, pressed again for everyone), what (All, Files, Turns, Starts and ends),
  which agent where there is more than one, and, only where there is more than one to choose from, in which repository, on
  which branch and changing which file (the 20 changed last, each by as much of its path as tells it apart). A line's
  branch is the one its turn began on; a teammate's, the one their computer says it was on then, which goes only with
  an event of that branch's own repository. Where none is known (an older Huddle there, a checkout on no branch, a
  name that is not plain) it is "a branch not known here", never guessed, and with a branch chosen the lines left out
  for that are counted. A line has no action of its own: it says what is past, and who can be answered or written to
  has that at their row above. What matches nothing says so ("Nothing that happened in api today matches what you
  chose."), and "Show everything" (a cross, there only while something is chosen) takes all choices back in one press.
  A choice that fits one line stands open; a longer one opens a list. The strands above follow: a session with no line
  left in the list steps back where it stands (faint until pointed at), but never one that waits for the reader, nor
  what any row offers in the right column, nor Let go. A line that reached this computer late keeps its own row and says when it
  came and from which computer; a time the page could not reach Huddle, or Huddle started again, is a line of its own.
  A teammate's session one is not in shows only that it started, the files it changed and that it ended, as its strand
  does.
- What is true now is said once, on the day's rows, never in a list beside them: who runs, what waits, whose computer is
  away. Nothing is said from silence: the last news has a time, and is never idle, stuck or done; the agent's own busy or
  idle is said as it says it.
- Earlier days: a list under the drawing, of the sessions that ran in the project's repositories (the view's `earlier[].projects`). Empty project: one sentence that says what to do.

## Session, Turn, File
As in the reference: columns are turns, rows are files; the request hangs from the cut in the strand; the box to write in stands under the drawing (since 30 December 2026; docs/look.md, 8), with what goes in next over it and whether the agent works beside it; a long session folds older turns. Changed lines come from the history step (see below); where a turn has none, say so in words and do not draw zero.

- **How the agent asks is chosen here** (`W.modeBox`, write.js). Over the box of a session Huddle runs, and on New
  session, one line says what Claude Code does without asking and opens the list: asks before edits and commands, edits
  without asking, decides itself (auto), plans only. A looser one than confirmed so far is asked in Huddle's own window;
  a tighter one holds at once. The next new session starts in the last one chosen. The list opens to the side with room,
  keeps the keyboard through redraws, and is never cut by the window. A session in a plain terminal keeps Claude Code's
  own mode, and has no such line.
- **A box for one's own session that is not live** (`#mail9`): it writes to that agent's inbox, and says over the box
  when the agent will read it.
- **What waits does not move under the pointer** (`stay`, `holdTS`): not when rows above it change, not when the side it
  scrolls in grows or gets shorter, and not when the page itself gets shorter. It settles once the pointer has left.
- **A long draft makes room first.** Beside a request, the rows close up, then the draft shows fewer lines (three at
  least), and only then does the command scroll.
- **Going back to Team keeps its scroll**, and the health check runs at most once in 30 minutes, not on each visit.

### Words as they are written (working together, step 5)
While the agent writes its answer, everyone in the live session reads it appear, not only at the end: Huddle-run Claude
Code (`--include-partial-messages`), Codex (`item/agentMessage/delta`). The host's Huddle gathers the pieces for 100 ms
and sends them to each guest whose Huddle announced `live-pieces-v1` (an older Huddle is sent nothing new: it reads the
whole answer at the end, as before). Nothing of them is kept or logged: the page gets them on its stream
(`{k:'piece'}`) and holds them in memory (`src/web/words9.js`).
- Session: in the running turn's column, the newest words at the bottom, in ink, the oldest fading out at the top once
  they reach past it (prototype moment 2). Once the turn ends its whole reply stays in the same place, its end where the
  end was, in the colour of every finished reply.
- Turn: under the prompt, drawn as the finished words will be (paragraphs, lists, bold). The page follows the end only
  while the reader is at the end; one who scrolled up stays where they are. A turn whose words were followed here
  shows its finished reply whole (no Read the rest under the reader).
- The finished message replaces the pieces where they stood; text is text (control characters out, never markup).

## Rules that hold whatever the drawing does
- Only the host answers the agent's permission requests. The command or change is shown whole. Hidden, control and direction-changing characters are marked where they are. If it scrolls, Allow stays off until the end was shown ("Scroll to the end to allow"), and the box gives up whole lines so that Allow and Deny stay in the window. Too large to show: deny only.
- Allow and Deny ignore presses for 700 ms after a request appears or changes (a choice), and the daemon refuses earlier answers. An answer carries the request's id and the hash of what was shown. No key answers a request, and focus never moves to it by itself. No "always allow".
- Text being written is never lost: not on a change of driver, a lost link or a refusal. The button says what sending does. After a change of driver it does nothing for 700 ms.
- Anything that gives more rights (going live, letting someone drive, granting, approving for a teammate) is confirmed in the window Huddle opens, never by the page alone. Anything that takes rights back works at once.
- Passing on or refusing a held message, and answering an agent's question, need a bound page (the code was typed). The existing window for an agent's question stays and the first answer counts.
  **Built:** each of these opens its own window with the message or question in it, and the page shows that window's
  code; the page holds no standing right for them. A binding is per live session ("Write and answer here").
  **Changed in phase 9, by the rule "less at once" (the rule just above, "Anything that takes rights back works at
  once"):** refusing a held message, one or all of them, needs no window and happens at once; passing messages on
  still does, and passing all of them on is one window that lists each. Refusing lets less in, so it is of the same
  kind as taking back. What it could be used for is hiding a message from its person, by an agent on this computer
  that can run `huddle reject` or claim a page of its own; that was possible before (`huddle reject` never asked for
  a window). Against it, every refusal now leaves a trace kept apart from history, for 30 days, that clearing history
  or keeping none does not remove (`GET /api/write/refused`): when, from whom, to which session, the text while history
  keeps it, and what refused it, told apart: this page, another page that a browser showed, a page's key used with no
  page ever shown (a script), or a program through Huddle's socket. The page shows the traces it did not make itself.
- A guest's text starting with / or !, or with a word starting with @, is refused before sending, with the reason beside the box.
- Everything from a person, an agent or a tool is put in as text, never as HTML. Links are not made clickable.
- Every tab may watch, stop, take back and end; the newest bound tab acts.
  **Built:** a host page opened for a session that is already live shows "Write and answer here"; pressing it opens the
  window (it is not opened by itself, so that a reload does not use up one of the three windows in 10 minutes).
- The security of the web server is as in DESIGN.md "The web server" and requirement R5. The reference uses style attributes and fonts inside the file: the built page may use neither. Set styles through element.style or classes, and serve the fonts as files.

## Type and words
- Host Grotesk and Spline Sans Mono, from `page/host.woff2` and `page/mono.woff2` and the corrected hyphen font inside the reference. Before embedding them check each licence, including whether a changed font may keep its name, and add the notices. Report the added size.
  **Built:** `src/web/host.woff2` (20,296 bytes), `src/web/mono.woff2` (36,476 bytes) and `src/web/hyphen.woff2` (876
  bytes, taken out of the reference's inline data and served as a file). All three are under the SIL Open Font License
  1.1 (`src/web/OFL.txt`, and NOTICE). The hyphen font is a modified Host Grotesk; its name table calls it
  "HuddleHyphen", not "Host Grotesk", and none of the three name tables declares a Reserved Font Name.
- Plain words. Never "driver right", "epoch", "grant" or "forward mode" on the page. No emoji, no em dashes. Names are written as people write them.
- Sizes and colours as in the reference, light and dark after the system setting. Visible focus everywhere. Real buttons, labels and headings; finished messages, new requests and driver changes are announced once.

## What Huddle must keep for this page (the history step)
Only on this person's own computer, only for sessions they host or take part in, for 30 days (a choice; one setting changes the number, 0 keeps nothing, one command deletes it now), files readable by this user only:
- turns: who, when, prompt, the agent's last reply, tools used with worked or failed, requests and who answered, and for a guest's turn stopped when the wheel came back, why ("bob's computer stopped answering"), so that a later change of hands or a restart never puts another reason on it;
- changed files and changed lines per turn, from git snapshots before and after the turn, with a separate index and object folder so that the person's repository is never changed. Measured earlier: 23 ms median in Huddle's own repository, 84 ms median with 50,000 files, 1.8 s the first time. Ignored files are not seen; what the person edits by hand during a turn is counted with the agent's changes: the page says "changed during this turn". Files the redaction rules hide stay hidden. No git repository: no lines, and the page says so.
- messages to and from this person's own sessions, with their stage. Today the text is dropped after delivery or a day after reading: change README and DESIGN where they promise that.
- Nothing kept here is ever sent to another computer because of this step. (Changed later, by the owner's decision: a guest who joins a live session gets its earlier turns kept here; see "Earlier turns of a guest" below.)

## The page on its own (phase 9)

Agreed by the owner on 2026-12-22, from the design files of phase 9. With these screens, nothing about a team needs a
terminal: the page starts a team, joins one, invites, compares words, gives and takes back rights, makes projects and
their rules, starts a session, and looks after this computer.

- **Files.** `src/web/` holds one script per subject, served as `page.js` is (each named in `web.rs`, each loaded by
  `page.html` with the nonce): `api.js` (every call to Huddle, one function per action, written down in
  `docs/page-api.md`; the token lives only here), `page.js` (the project day and sessions), `draw.js` (pieces the new
  screens share: sentences with changeable words, the window's code, strands, the colours of people), `start.js`,
  `team.js`, `computer.js`, `day.js` (what the project day gains), `rights.js` (rights and checks), `stopped.js`
  (Huddle stopped, or starting again), `passkey.js` (confirming with a passkey where there is no screen) and `invited.js`
  (the invitation inside a live session).
- **Start.** A computer in no team: your strand comes in and forks into "Start a session" and "Open an invitation"
  (journey/CONTRACT.md on the designs branch). The two ways are filled buttons whose icons move. Start a session is one sentence: the folder
  opens a list; "write to Claude too" or "only watch", and "on my network" or "somewhere else", stand open side by side
  in place (docs/look.md); what this computer lacks (Claude Code, a folder,
  Huddle's window, a way to reach someone elsewhere) is said in that screen, with what to do. Its one window comes next,
  then each step it takes, each with its own icon, as the window's ticket says it stands: grey for a step to come, in ink
  for the one it is on, a tick in your colour for one done, a cross where it stopped, and under it what stays. The
  name on the first screen has a pencil after it: it can be changed. The session then opens by itself.
  "Start a team without a session" stays a quiet action under it, an icon with its words. Open an invitation takes the `hd2-` line or the whole
  message, as the same field takes a team link or four words; reading uses nothing up, and each refusal says what to
  do. Inside the live session the host sees the invitation under their strand (`invited.js`): Copy the invitation and Take
  it back (at once), icons with their words together, the message word for word; then who came by it, "Check that this is bob" (the twelve words) and "Invite
  someone else". Ask to join sends at once and stands in the session's row, right of now: how far one's strand is from the host's says how far
  the ask has got; Add a note opens the writing panel; the host answers "Let bob join". Asked from Team, it stays on Team: the same
  strand stands under the person's name (and in their panel, with Add a note).
  Every step has a headline that is true for that step. Reading a link shows only what it holds (the team's name, how many computers it
  names); four words hold nothing to show, so the team shows once you are in. Each refusal Huddle tells apart has its
  own words. The first run connects your agents and puts the link on a dotted thread for someone new.
- **Team.** Who is with whom, on what, and what waits for you. A sentence at the top (black for what concerns you,
  grey for the rest), and under it, side by side, each thing waiting for you with its one button (a held message, a
  computer new since you compared words): three at most, then how many more. What an open panel covers is counted there too, and pressed, all of it stands beside the panel. Under them the team gathered: a strand for each person over their last 13 days (a bead a day
  where they worked in a project you share) and today; people in one session together lie in one braid, the thick
  strand drove, a handover reads "bob 11:02", and in a small team what each driver asked stands over their stretch.
  Someone alone has a strand that swells with their session's work, named by what the session called itself (else its
  folder); a message is a thread from the sender's session to yours, a held one blocked short; a file two sessions
  both change is a grey stitch. At the right, each name and one phrase that is true now ("drives since 13:25",
  "away since 11:41"), and at most one line under it. In a team of more than eight, those with nothing in your
  projects today are names in two short lines (here, away), and a person can be found by name. A young team (its
  first three days) draws its own clock and, where the strands would meet, an open ring and the one step that gets
  them there. One panel holds a person (their 13 days, computers, what each of you may do in the other's sessions,
  their agents' messages, take out), a held message, compare words,
  and invite (the link, four words, another computer of yours through the window, and under "Not used yet" each open
  invitation with Take it back, at once; the drawing has one line with nobody on it while there is one). It stands over the names, 360 px
  wide, and nothing else moves. Escape closes it and gives focus back to the name. Every action is an icon, with a word
  where it is unusual; what the marks mean is one press away under the drawing. On Who may do what, a right being
  chosen lies dotted on the person's own strand until it is given.
- **Colours in large teams.** People get colours in tree order so that neighbours, and a person and whoever let them
  in, are as far apart as the eight colours allow, measured in OKLab in light and dark and for protan, deutan and
  tritan vision. Where two neighbours still come closer than 10 (a choice), one of them gets a dash pattern beside the
  colour, everywhere that person is drawn; the tree's label shows the pattern too. The harness measures this again.
- **This computer.** Its agents, each a line of its last 14 days feeding this computer's strand (one that is connected
  but has sent nothing is dotted, with an open ring, and says the one step left). Beside each, in sentences and never a
  word of state, what reaches Huddle from it, as `huddle doctor` groups it per agent: its last event and when ("Its last
  prompt came at 17:12"), whether that came before Huddle started again ("not known until its next prompt"), its
  sessions with Huddle's tools now, and the one thing to do: one prompt, or starting again a session that reaches Huddle
  without Huddle's tools; "Look again", beside the agent's name, while a prompt is awaited. What Huddle cannot know is said as not known, so Health
  does not count it again. All of it stays on this computer: event kinds, times and counts, no folder and no prompt
  (`tests/e2e/reach_health.py`). From this computer's dot a strand goes on to each of the team's other computers, in its
  person's colour: directly, through the relay (a ring on it), offline (grey to a ring), cannot connect (a bar); six at
  most, what is wrong first. Over the agents, always in the same place, whether everything works. In the right column the
  settings people change, in two groups: what reaches you, what teammates see. At its foot one door, "Network, storage,
  leaving", to all that is rare: a list in the right column (Network, what this computer keeps, your mailboxes, every
  check, the record of approvals with a check of a copy someone sent, the guide, keys for a relay server, another team,
  leaving, taking Huddle off), and what is open of it at the left; in one column, under its own line of the list. The
  browser's Back goes from there to the first screen in one step. With nobody else in the
  team, leaving ends it, so the action and its question say Delete (a bin) instead of Leave; own sessions stay. Team
  has the same action as an icon, and it asks the one question here. A session its host ended says its turns stay as
  This computer keeps them, with What this computer keeps to delete them. Find searches what was said or changed, not actions.
- **How fast a computer answers.** A teammate's computer that is connected says it on Team and on This computer:
  "directly, 15 ms", "through the relay, 140 ms" (`D.way` in `draw.js`), to the nearest 5 ms, from 100 to the nearest
  10; no number when it is not known or was read more than a minute ago.
- **A session's address.** Copy its address, an icon at the end of a session's head and in the panel a teammate's row opens,
  copies what `huddle send` takes ("bob/api-claude", with the computer where two have that name) and says "Copied."
- **Rights and checks** (`rights.js`). "Who may do what" on the team: today's clock, a strand per person, each right a
  thread off it (above, what they may do in your sessions, in their colour; below, what you may do in theirs; fine for
  watching, middle for approving, thick for driving), running past now to a ring where it ends; taken back is a cut,
  ran out bends back. One is taken back from the clock at once, or all to a person,
  or all. The person panel holds their rights on a short clock, how their agents' messages are handled (stricter at
  once, looser through the window) and reaching their computers now. What a teammate may do is one control wherever it
  is chosen (`R.rights`): their panel on Team, on a project's day and here, and Give a right, which asks whom first. In
  (the project, every session or one), For (30 min to `grants.max_hours`), then three switches in one order: watch in
  full, drive when you let them, approve commands, each with its end. The daemon keeps each right apart, so each is a
  switch of its own and not a stop on a band, which would give driving to one who is only to approve. On goes through
  Huddle's window; off is at once. Driving is of use only to one who may be there, so switching it on asks for watching
  too, both named in one window (with a passkey, one after the other), and taking back watching takes back the driving
  left with no way in. A longer time chosen offers to let them go on until then. What they hold elsewhere stands under
  it, each with its cross. The panel opens with the person's name and
  dot, what they do now with Write to them, and their computers; what is empty (a day with nothing of theirs) is not
  drawn. Its actions are the kit's: Close a cross, reaching their computers again, taking one computer out and writing
  to them icons, each naming itself under the pointer. This computer gains the report read before it is
  saved (verbatim, with what was taken out), a check of a record from a file, and the keys for a relay server. The
  project panel lets someone change it, takes a repository out or ends it through the window, saying first which rules
  go. Checked by clicks on three daemons: `tests/e2e/page_rights_ui.py`.
- **The project day** gains "New project" (a plus beside the project's name, its name on hover and focus), the project's
  repositories under its people with a panel (people as strands joining the project's bundle, computers not in yet,
  repositories, the rules before an agent acts as a band of what waits with who may say yes and how long, ending the
  project), a "New session" row, "Before today" above "Earlier", refusing a request with a note, and a request that
  waits for an approver who is away.
- **Choosing a folder for a new session.** The folder in New session's sentence opens "Where it starts" in the
  panel: the folders this person's sessions of the project ran in on this computer, each a button with how many ran there,
  the one it starts in marked by a short strand; another folder is typed as its full path and Huddle says whether it is
  in a repository of the project. A browser cannot give a page a folder's full path, so there is no folder dialog. The
  sentence changes with the choice.
- **Huddle stopped.** A bar over whatever is open; the page behind fades; Huddle is looked for every few seconds and
  nothing moves while it waits. Back again, the bar says so for a second with its strand whole, over the page that is still
  pale, and goes up as it came: its words never lie over a page one can use. A planned restart says so, and the page comes back by itself with the code Huddle handed
  it, only if the next Huddle gives the answer the one before promised.
- **Arrive.** A guest who joins a live session sees it from its start (built before, in `page.js`).
- **No screen, a passkey.** On a computer with no screen (a workspace), `passkey.js` sends what Huddle's window
  confirms elsewhere to the team relay's confirm page, from the button where the thing waits: Allow with your passkey
  beside a teammate's call, Give, Let drive, adding someone to a project, Use it for the relay, Take them out (of the
  team), Make the words (for another computer of yours), They all match. Those
  buttons are not marked "Needs Huddle's window" once the person has a passkey; the note at the top says what the
  passkey covers and what still needs a computer with a screen. The Computer page has "Your passkey": add one; one
  waiting for a teammate to bind it, until when; each that counts, bound by whom, on which computer, when, with Take it
  away (asked once more); passkeys taken away in the last week, by which computer; project changes teammates do not
  count yet; and, when no teammate's computer is known to have a screen, that nobody can bind one. A teammate's passkey
  to bind (with its six words, and the window's code beside it once pressed), a teammate's screen to confirm, and, on a
  laptop the team does not count yet, Open the window, wait on the Team page's list. A teammate's panel says how they
  confirm from a computer without a screen, and passkeys of theirs taken away. An allow the owner's computer did not
  take says why beside the call; a call whose approve right was taken back says so in place of Allow and Refuse.
- **Not in the built page.** No sample data, prototype bar or sample names. Where Huddle cannot know something, the
  page does not show it.

## Writing to many, and all held at once (phase 9)

What only the terminal could do before, the page now asks Huddle for (routes in `docs/page-api.md`, "Writing and held
messages"; `src/daemon/web/write.rs`), and the screens show it (`src/web/write.js`, as designed in "How far it goes":
your line runs from the left toward each session's strand and stops where the message will stop or stopped).

- **Screens.** Write opens in the one right-hand panel from "Write" on a project (its name to a screen reader: "Write to
  everyone in api"), "Write to it" on a session's page, "Write to everyone" on Team, with that choice made. It asks in this order:
  who (a chip each, in their colour, You last; everyone, and those outside the project, one icon each), whether to
  the **People** or to **Their agents**, then the words, over one line in the writer's colour, with a file icon and a
  round send at its end. To people, one sentence under the line says where it shows. To agents, the line branches to
  one row per session that would get it, each with what would happen there; pressing a row takes it out or puts it
  back, and the day dims the strands left out, once. "Wake the agents" and, for one session, "Also on their screen"
  are switches under the rows. Sent, the words stay where they were written and the branches run out to who got them. After, the same rows say what did happen,
  and change in place as the other computers tell. To write to a person is always their Huddle page (choice `page`), whether anything of theirs runs or not. "N messages from bob are held for you" on Team (the senders named, up to three)
  opens Held for you: each held message whole, "Pass on all N" (one window that lists them, in words: who wrote it, to
  which of your sessions) and "Refuse all N" (asked once on the page, no window; the keyboard starts on Keep). One
  message written to several of your sessions at once is one row there and one entry in the window, "to api-claude and
  api-claude-2". When every row would say the same words, the sentence over them says them once; a screen reader still
  hears each row's own words. Taken out of the project while writing, the panel says so and keeps only the sessions
  still in reach. Ctrl Enter (Cmd Enter) sends from the text too; the choices move with the arrow keys. A message for the person themselves waits on Team with Yes, Later and No (sent at once as the answer, also by
  the keys y, l and n while the wait has the keyboard), then Answer and Seen as words; it goes, and "You answered bob:
  later" stands in its place for ten minutes. An answer to the person says what it answers ("To your 'can you pair at
  3?'"). The same answers come from a terminal with `huddle answer [bob] yes` (never from a program an agent started: an answer goes out
  in the person's name); Claude Code's status line says "1 from
  bob: can you pair at 3?" without marking it seen. Up to three messages held for the person's agents wait on Team one
  by one, as moment 7 draws them: "bob wrote to your Claude Code in web-claude", the words, Give it to Claude Code,
  Answer bob, Not now, and "Claude Code gets it only if you give it." The first Give from a page opens Huddle's window,
  which also lets that page give with one press until it closes or Huddle restarts (kept in memory only, by the page's
  connection, whose token no other program has); a status line says "bob wrote to this session, it waits for you: ...".
  An agent that answered reads
  "bob's Claude Code in cache-warmup answered you". A refusal this page did not make waits there as a trace, with who
  refused and how, until Seen. The page keeps nothing in the browser's storage, so on a page opened again the person's own
  earlier refusal reads "on another Huddle page", which is true: only they know that page was theirs.
- **Where the screens differ from the design pictures.** Real session names are longer than the samples
  ("cache-warmup-claude"): the joint moves left, down to the designer's minimum, so a name stays on one line. Write
  opened from Team has no project to group by, so it lists without "Outside". A file that is not text stays listed
  with "Take off" under the error, as the design's words say ("Send waits until it is taken off"), where the picture
  had left it out. The answered-you wait does not repeat what it answers (the answer panel shows it). A held bar of a
  teammate's on the day is in that teammate's colour, black only for what waits for you.

- **Whom.** One session, several, everything a person runs now, everyone in a project now, or everyone in the team now.
  The page names them as choices (a session, a person, a project, everyone), never as `person/*`, `repo:` or `*`; Huddle
  turns them into the sessions they reach, each once, and sends one message to each, from this person's own mailbox,
  as `huddle send` at their terminal does. "Everyone in a project" is the sessions that work in one of its
  repositories, of the people in it. A group reaches running sessions only; one session may be one that is not
  running, and waits for it.
- **Before.** Huddle says who would get it and what would happen at each: given now, at its next pause (not woken),
  in its inbox, held by its person, waiting for a session that is not running (until when it may be dropped), waiting
  for a computer that is away (until when this one keeps it), or refused, and why (the person takes no messages from
  you; their Huddle is older and takes no files). Whether that computer holds or refuses your messages comes with
  its presence, so this is known before sending.
- **Options.** "Show it on their screen" (`--notify`) for one session only; "do not wake the agent" (`--fyi`); files the
  person chose in the browser, read by the browser and held by Huddle to the limits and name rules of
  `huddle send --file` (10 files, 256 KB each, 512 KB in all, text only, a plain name); there is no path on this
  computer to check, because the browser gives none. An answer to a message goes to whoever wrote it.
- **After.** What happened at each, and since: Huddle keeps each message's stage, and the computer it went to now tells
  the one it came from when it was given to the agent, held, passed on, refused or answered by its person (a new frame
  between computers, `Wire::Fate`, only to a Huddle that says it takes it; an older one says nothing more after taking
  it).
- **Held, all at once.** Every held message, whole, with its files' names; passed on in one window that lists them all,
  or refused at once (see "Rules that hold", above).
- **For the person themselves.** A message that asked to be shown on this person's screen, and one written to their own
  mailbox (an answer to what they wrote on the page), waits on the page (`view.shown`) until they say they saw it or
  answer it, and shows on the computer's screen as the system's notification where there is one.

## One person writes to another (phase 9)

Two people in a team write to each other as people, not to each other's agents, whether or not anything of theirs runs,
whether their page is open or not, and with their computer off (then it waits, and the writer sees that).

- **Named mailboxes.** A mailbox someone opened with `huddle listen --as review` is a row of the project day once it was
  opened, written to or written from that day (`view.boxes`, told to teammates as `Presence.boxes`): a thin strand with
  no swelling, because no agent works in one, whose it is, its messages and Write. One not used that day is named under
  the day. A shell session (`huddle status --session`) is a session: what it reports (busy, idle, end) goes into the
  activity log like a hook's events, with the task as its line.
- **A teammate's agent does not start yours.** What a teammate, or an agent of theirs, writes to an agent of this
  person's is held for the person by default, who passes it on in Huddle's window or lets that teammate's messages
  through once and for all. Never held: what is written to the person, what their own other computers send, and a
  person's own answer to what this agent asked them.
- **A draft is never on disk.** Huddle holds what was typed and not sent in its memory, for a page that comes back.
- **One's own mailboxes.** This computer has "Your mailboxes here" (`src/web/boxes.js`, `huddle mailbox`): each of
  the person's mailboxes on it, one sentence each, with when it was last used, what is unread and from whom, and
  whether a listen waits on it now; `terminal` first, which stands for the person and cannot be changed. Rename, Put
  away and Retire first show Huddle's own sentence of what happens to the mail in it and to mail sent to its name
  later, with the button under it; Bring back is at once. Each is an icon at the end of the mailbox's line. They are the person's own, so no window. Put away: out of
  the directory (`who`, `list_team`, the page's lists, what teammates are told), its mail kept, mail sent to it still
  taken. Renamed: its mail moves with it, and mail to the old name, also mail a teammate's computer kept while it was
  offline, goes to the same mailbox under its new name, the sender told so. Retired: its unread mail is refused (the
  senders' computers are told), mail to the name is refused with the reason, and no session takes the name again.
  The receiving computer decides as mail arrives (`daemon/boxes.rs`, kept in the store, so it holds after a restart);
  teammates' computers hear of the names given up in their presence (`Presence.boxes_gone`, which an older Huddle
  ignores) and say so before sending to a retired one.
  A mailbox (or a session) in a folder its owner turned off takes nothing: the owner reads which folder ("notes takes no
  messages: its folder, ~/code/api, is off for Huddle. Nothing was sent."), an agent of theirs only that its folder is
  off, a teammate only "no session called alice/notes on mbp".
- **When it will be read, before it is written.** Under the field beside the day for a teammate's agent, and on each
  row of the Write panel, the sentence `huddle who` and `list_team` say too (`src/daemon/reach.rs`, read through the
  write check by `src/web/reach.js`, asked again after 8 s at most): at once, at its next step, in its next turn, only
  when asked, after its person passes it on, when it runs again, when its computer is back, or unknown for a teammate
  whose Huddle is too old to say how its sessions take mail.
- **What is typed stays with whom it is for.** The field beside the day keeps a draft for each session and mailbox, the
  Write panel one for each person or group of sessions, and sending clears only the words that were sent.
- **The person's mailbox.** Everyone has one, `<person>/terminal`, on each of their computers (Huddle registers it when
  it starts). A bare name (`huddle send alice`, send_message to "alice", Write to alice) is that mailbox, never an agent
  of alice's. Every active member of the team may write there, project or not: it shows on alice's Huddle page and
  tells nothing of what she works on. An agent's message there is refused where that teammate's agents are refused
  ("What bob's agents write to you is refused too"); what a person writes there is never held or refused by that rule:
  holding is about what reaches one's agents, and a message to the person already waits for them, on their page. The
  person panel says this in one sentence under "Messages from bob's agents", and This computer says it under the
  setting for every teammate. An address with a computer (`alice/terminal@mbp`) still means alice: it goes to whichever
  of her computers is there. The agent's reply hint names the person ("send_message to \"alice\""), never an address.
- **Two computers, one person.** What is written to alice goes to one of her computers (one that is online, else the
  one seen last; if all are away, the first one back takes it from the writer's computer), and that computer passes a
  copy to her others (`Wire::Msg` with `via = "mirror@<from>@<to>"`, between one person's own computers only). Seen or
  answered on one (on the page, or read at a terminal with `huddle listen --as terminal`), it is read on that
  computer's terminal too, and the others hear it (`Wire::Fate` `seen` or `replied`) and it stops waiting there; the writer's
  receipt moves to `seen` or `replied`. A computer that was away gets what it missed when it comes back. A page that
  shows what waits, or the exchange, draws itself again when what waits or the exchange changed, so a second
  computer's page goes stale for no more than a few seconds; Answer reads the exchange afresh first, and on a message
  already answered says "You answered on mbp at 15:21." with that answer and "Answer again".
- **What the writer sees.** Four stages, in words and drawn as Write draws them: before sending, "Shows on their Huddle pages, now or when they open them."; for a moment, "On its way to alice"; sent, "On alice's computer since 15:18."; shown, "On alice's screen since 15:19, not seen." (her page drew it: `POST /api/write/shown`, then `Wire::Fate`
  `shown` to the writer); seen, "alice saw it at 15:20."; answered, "alice answered at 15:21" (or "alice answered 3 times,
  the newest at 15:40"). With her computers away: "Waits on yours: alice's computers are away since 15:10. It goes when
  one is back." What an agent of one's own wrote to her and she refused: "Refused by alice at 15:26: alice refuses
  messages from your agents. You can still write to alice." Written on another computer of one's own, it says
  the same as there, with the same times: that computer tells it (`Wire::Fate` with `at`), and so does the one it went to,
  also while the first is off. Not yet taken by any of hers: "Waits on mbp. It goes to alice when both are connected."
  Where neither tells it (an older Huddle): "Written on mbp: how far it went shows there."
- **One exchange.** "You and alice" on alice's place on Team (the person panel, after what alice may do): what the two
  wrote to each other, both sides in order, each on its writer's colour rule as Answer quotes a message, the last six
  with "N earlier"; under each of yours, how far it went (several in a row with the same to say: once, under the last,
  "The same for the five above."); under each of theirs you answered, "You answered at 16:09 on
  mbp."; the newest of theirs with Seen, and
  Answer where the field is not right under it. **The field stands at the end of the exchange**, also when nothing is
  written yet: "Write to alice", or "Answer alice" when a person's message is the last (it is then sent as the answer
  to that one). At the press the words stand in the exchange as a row on its way and the field is empty for the next;
  that same row then says how far it got. Its line is the
  writer's own strand, coming from the right towards the other's: the gap is how far it has got as far as Huddle knows, a
  ring says it was seen, the two meet when it is answered, and it lies still while their computer is away. The rows of Write follow the same rule. Older ones keep
  the same drawing, small and at rest. Refused, the words are back in the field, with the reason. The file icon
  takes what is written to Write, where files go with it. What your agents wrote to alice is in it too ("Your Claude Code in api-claude"), with her answers to them ("alice
  to your Claude Code in api-claude"), which went to that agent and are not yours to answer. It reads
  `GET /api/write/between`, kept 30 days (`mail_kept`). "All you and alice wrote" opens the person panel with the
  keyboard on "You and alice" and the waiting message in view; while it is open, her wait leaves the top of Team.
- **Where to write from.** The person always first, the agent second and smaller. Team: "Write to everyone" (their
  Huddle pages) and a person's "Write to alice". A project's people line: "Write" (everyone in it; people first, their agents one press further), or "Write to alice" where alice is the only other. Write's To list: "alice's Huddle page" before any session. A teammate's session head: "Write to
  alice, or to their Claude Code"; their session's row on the day: two icons, a person ("Write to alice") and a
  message ("Write to alice's Claude Code"); its messages panel writes to alice, with the
  session as the place: the rows and the field are the exchange's own (`W.between` with `about`), only for what is about
  that session, and one sentence says where it shows until something is sent. What goes to its agent, or to a mailbox, stands
  in the same list, by time, with the same line: short of the agent until it has the message ("Shown to alice at 15:40"
  while alice may still give it), a ring once it has, the two meeting at its answer. Nothing there counts as seen by being
  in view. Questions and answers that were mixed up stand
  together as one row of that list, with the line of `threads.js`. The panel opens at the newest message with the field in
  sight and stays so (`toEnd9`), until the person scrolls away or came for one message; its name and Close stay in place. Under it, icons with words: "All you and
  alice wrote" when there is more, "Write to their Claude Code", "Copy its address". One's own session head: "Write to alice,
  or to it" (up to three people of the project). One's own live session: each person who may join and is not in it,
  "alice may join until 16:58 Write to alice", and a guest's "Write to carol" beside Let drive; both carry the session,
  so the reader gets Join. Each opens Write already pointed at the person's Huddle page ("To alice's Huddle page.").
- **Where it was written from.** Written from a session or a turn, the message carries that place (`place: {session,
  turn}`), shown "It points to alice's api-claude. Leave it out" before sending. The reader gets "It points to your
  api-claude. Open" (or "It points to bob's api-claude-2. Join", for a session its host lets them join), only where
  they already see that session; otherwise "It points to a session you cannot see". Open goes to that turn.
- **An agent writes to a person.** send_message to a person's name. The page says whose agent wrote it and from which
  session ("bob's Claude Code in api-claude-2 wrote to you"); Answer is headed "Answer bob's Claude Code in
  api-claude-2" and says "bob sees it on the session's page, not as a message to bob". The person's answer goes back to that agent on that
  computer, project or not: the agent chose to write to them (the computer it goes to takes it only as an answer to
  what that session wrote to that person).
- **Opening the page.** With nothing else asked for (no notification pressed, no session to join), a page opened while
  something a person wrote waits opens on Team, where it is answered.

## Several questions at once (`threads.js`)

A conversation in the side panel where several questions go on at once keeps each question with its answers. Messages
already say which message they answer (`reply_to`); the page follows that up to the first message it has.

- **Only where it was mixed.** A question, its answers and the answers to those are one thread. A thread is drawn as
  one only when a message of another thread came between its first and its last; a plain back and forth stays a list,
  as before.
- **Closed and open.** Closed, a thread is its question, its last answer with how far it got (reached, given, seen),
  and "Show both answers" or "Show all N answers"; open, every answer, in place, with the button where it was, and
  for more than three answers a second one under them that closes the thread and keeps the reader's place. One line
  per thread (`draw.js` `D.branch`), in the asker's colour, runs from the question's dot into each answer's dot; a
  question this computer does not have is a hollow ring. The panel's "N earlier" counts
  threads and messages as they stand.
- **Answering one thread.** "Answer" under a thread writes to the one who wrote its newest answer, as the answer to that
  message: over the field, which question it answers and who gets it, and "Write a new message instead" leaves it. What was typed
  and not sent stays with each thread, in the page's memory, as the plain field's does.
- **From the day.** A message line in the day opens its conversation at that message, its thread open.
- **As far back as kept.** The panel reads the conversation from what this computer keeps (`/api/write/talk`), not
  only today: older messages carry their date. It works while the other person is away; what `huddle history clear`
  or the days kept took is gone from the panel and the day at once.
- **Odd cases.** An answer whose question this computer does not have (cleared, older than what is kept, or never
  came) says so, once the whole conversation is read. An answer that arrives before its question is placed after it. A question whose thread line has no question to start from is
  drawn in the colour of whom its answers went to, when that is one person, else grey. "Answered" stands under a
  message only when its answer is on this computer; otherwise it says it was read and that its answer is not here (an
  answer the asker's computer refused, for one: the agent that sent it is told so at once, "refused: these two agents
  have exchanged a lot of messages ...").
- In the day drawing, the threads between the same two strands keep the order they were sent in on both strands and
  run side by side; crowded, they run straight across. The layout with the fewest crossings is chosen, measured on the
  drawn paths (a crossing under 25 degrees, near an end, or two threads lying over each other counts as worse). What
  still crosses is cut by its own path, 5 px before and after, with round ends (`draw.js` `D.uncross`); no white outline
  of the upper thread cuts it, and a cut that would leave under 14 px before an end is not made. A strand too short
  for its threads (a teammate who left a minute after beginning) cannot keep them apart: they then lie over one another.
  An answer from another session of the same person, on another computer too, joins the thread of what it answers, and says where it came from ("bob’s Claude Code in api-claude-2 on xps2"). A conversation
  whose session the page no longer shows (taken out of its project) closes and says why.

## Being told what is for you (phase 9)

A person is told what is theirs, wherever they are looking and with the page closed; everything else stays quiet.
Huddle on each computer keeps what is for its person (`src/daemon/foryou.rs`); the page hears it on its stream
(`{k:'foryou'}`, `src/web/told.js`).

**What is for a person, and its words.** The same words on the computer's own notification (title, then text) and for
a screen reader; `bob` and `api-claude` stand for the teammate and the session.

| What | Title | Text |
| --- | --- | --- |
| Someone wrote to them (their own mailbox, or "show it on their screen") | bob wrote to you; bob's api-claude wrote to you; bob answered you | the message, one line |
| A session they may watch in full runs, and waits for them to join | bob lets you watch api-claude | It runs now on bob's computer. Join it from Huddle's page. |
| The same, and they may drive it too | bob lets you join api-claude | It runs now on bob's computer. You drive when bob hands it to you. |
| Someone asks to join their live session (writes to them about it, and may not watch it yet) | alice asks to join api-claude | Let them watch it from Huddle's page. |
| They are asked to approve | bob asks you to approve | bob's session api-claude wants to run git push. Answer by 14:05. |
| Their own agent asks for permission in a live session | api-claude asks you | Claude Code wants to use Bash in api-claude. Only you can answer. |
| The wheel was given to them, and they still have it | bob lets you drive api-claude | You drive now: what you write goes to Claude Code (the session's agent, by name). |
| The wheel was taken back (not when they gave it back) | You no longer drive api-claude | bob drives it again. What you write is a suggestion. |
| A guest came into their live session | alice came into api-claude | alice watches it with you now. |
| A guest suggests something there and waits | alice suggests something in api-claude | the suggestion, one line |
| What they suggested was sent or set aside | bob sent your suggestion to Claude Code; bob set your suggestion aside; Your suggestion was not sent | In api-claude. (and why, when it was not sent) |
| A message is held for them, the first time from someone | A message from bob is held for you | To api-claude: the message (or: 3 messages, the first to api-claude) |
| Someone knocks: asks them to look at a session, or to look at it with them | alice asks you to look at api-claude; alice asks to look at api-claude with you | the note, one line |
| A session of theirs finished its turn (only where they chose it for the project) | api-claude finished its turn | Your Claude Code session, in api. |

An agent's message is never said to be the person's: it is "bob's api-claude wrote to you". A question an agent asks
in a live session has its own window, so it is not told again. Many at once are one notification: the same title said
once with how many ("bob wrote to you, four times", then "The last: " and its words), else the titles, each with how
many, up to three ("Three things for you", "bob wrote to you, 2 times. alice came into api-claude. And 1 more on
Huddle's page."). By default the screen shows who and what, and none of anyone's words: no message, note,
suggestion or command, only the title and a plain line ("bob asks you to approve", "bob's session api-claude wants to
run Bash"; "On Huddle's page." where nothing else is left). The words show only where the person chose so. Without
names (below): "Something is for you on Huddle's page" or "Three things are for you on Huddle's page".

A session to join is one thing, whatever rights let the person in, and one key (`join:<session>`): a second right is
no news, and the same session is never told again as new. Only a right to watch in full lets one in; a right to drive
alone does not, so it alone is not told (it changes the words once the person may watch). When the person is in it,
or was and left or lost it themselves, nothing waits on the screen: the page offers to join again and that is all. One
they left themselves is not counted on the tab either.

Asking to join: when someone writes to a person about their live session (from the session's own page, "Ask to
join") and may not watch it yet, it is told as "alice asks to join api-claude", on Team, on the project's day and on
the session's page, with Let them watch. Once they may watch, however they were let in, it waits no more, and nor does
anything else they asked for the same: a second ask, or an ask to look at it. An ask with words of its own sent after
they were let in is a message ("alice wrote to you"), which waits until it is seen. When the session ends, no ask about it
waits. An ask to go on for longer is over once every right they use was given anew, by the ask or any other way. That
someone opened the twelve words waits for five minutes at most, and not once they were compared.

What waited is kept for the report (`foryou-waited` in Huddle's folder: the kind, the end of its id, who it came from, when
it began and when it stopped, never what it said): the end of `huddle doctor` and of the report lists the last 200.

The wheel: given and taken back within a few seconds is not told at all (it waits 3 seconds to see whether it stays);
a "given" whose session the person no longer drives when it would be shown is dropped; of several turns of the wheel
only the last is told, and only if it changes what was last told.

While Huddle was off: what each computer told is kept on disk (`foryou-told` in Huddle's folder), so a restart does not
tell it again. At start, what waits that was never told and came in the last 15 minutes is told as one notification,
"While Huddle was off" ("bob wrote to you: Are you there?"). Older is on the page only.

**Where.**
- *The computer's own notification*, from Huddle, so it works with the page closed: notify-send on Linux, osascript on
  macOS, a toast from PowerShell on Windows, with no sound of Huddle's own. Not while a Huddle page is in front and
  draws that very thing: the page says each second where it is, whether it is in front and which waiting things it
  draws in view (`POST /api/front`, `keys`); a page that just got something new has 3 seconds to say it drew it. What
  shows on Team (a suggestion, a request, a held message) counts as drawn there too.
  Never twice for one thing; what comes within about a second is one notification; what was answered meanwhile is
  not shown; a notification goes away by itself after 10 minutes. *A press on it:* on Linux, where the desktop's
  notification server takes actions, it opens Huddle's page at the place it was about, with the keyboard on the button
  of what it was about. Where a page that acts for the person is open (it acts in a live session here, or joined a
  teammate's), the press brings it up there instead: that page goes to the place and asks its browser to come to the
  front, and only when it did not come within 2 seconds does a new page open beside it. A new page only watches a live
  session until the person lets it act in Huddle's window, as every page Huddle opens: its launch file can be read by
  any program of the person's, so no launch carries the right to act, and the page says so in one line beside "Write
  and answer here". Huddle waits for that
  press with one `notify-send --wait` at a time: a new notification replaces the one before (`--replace-id`) and ends
  its waiting; the waiting ends with Huddle too. On macOS the notification is the system's, from Script Editor's
  name, and a press opens nothing of Huddle's; on Windows the toast is PowerShell's and a press opens nothing. Neither
  was run on a real Mac or Windows computer.
- *The page*: the tab's title says how many things wait, "(2) Huddle". Its icon is the person's own strand in their
  colour, and one black bar across it while anything waits (the count is in the title, not in bars). What came is
  drawn at once where it belongs: the screen in view reads Huddle again when it comes, not at its next look. A session
  that waits for the person to join stands first in what waits under Team's headline, "bob lets you watch
  api-claude. It runs now and waits for you to join." with Join; the teammate's row says Join; on the day its strand
  carries a black wait bar from the moment it began to wait. On the project's day the session's band carries the wait
  bar and a filled Join; an open panel shows it at its top. Messages from one person are one wait, the newest with
  "N earlier wait too" and "Seen, all of them", so a busy teammate cannot push a session to join out of sight.
- *A screen reader* says it once, in the words above, through the page's one status line; where the screen in view
  shows the thing, only its title (the words are there to read). At most one line in 5 seconds, what comes meanwhile
  gathered into it ("bob wrote to you, three times."); the same words twice in a minute wait a minute. The wheel is
  left to the session's own page when it is in view, which says "You drive now." itself. No sound.

**Choosing, on This computer.** "What is for you, on this screen" is a switch; on, under it "No names / Names / Names and
words". Names is the default (issue 23: before it, the words showed unless one chose otherwise; a notification can be read
by anyone near the screen). "Quiet" is no, an hour or until tomorrow (8:00), and says until when. What is on or off on
This computer is a switch; a choice of four or fewer stands open; where Huddle's window cannot open, the side that
shows teammates more cannot be chosen, and the page says so. When
quiet ends, what came meanwhile and still waits is told once, together ("While it was quiet"). The tab's count is
there whatever is chosen. "A turn of yours ends" shows the finished turns of sessions in no project (off until chosen);
those of a project are chosen in its panel. `[notify] show`, `quiet_until`, `tell_quiet`, `finished` in config.toml.

**Choosing, per project** (issue 23; the project's panel, "On this computer's screen"; `src/web/notice.js`). One switch for
all of it, in the heading (off: "Nothing of api shows"), and under it one for each kind: "Something waits for you" (a
request to answer or a message held; on), "Someone asks you to look or to join" (on), "A turn of yours ends" (off),
"Work you asked for moves on" (blocked, finished or declined; on). Then "Quiet hours": switched on, 22:00 to 08:00, on
a bar whose two ends are pulled or moved with the arrows by a quarter of an hour, in this computer's time. All of it is
the person's, on this computer only, in config.toml (`[notify.projects.api]`, keys `waits`, `finished`, `asks`, `answers`,
`mute`, `quiet_from`, `quiet_to`; written there by hand, a time may be `22:00` or `10pm`, and is shown as 22:00); it never travels to teammates and needs no window, as it gives nobody more.
- *Only the screen.* What is not shown still waits on the page, where it always does: its row, the tab's count and its
  place. A request is answered, refused or runs out by its deadline as before; no right, window or approval reads a
  project choice (`foryou.rs`, `gate`, is only asked before the computer's own notification). Finished turns are in
  What happened today, each with its session's link: that, with what waits, is where what was kept off the screen is
  read afterwards, so no other list was built.
- *Which project.* A thing counts for the projects its session is in, as the page shows them. It shows if one of
  those projects is not muted, has its kind chosen (where it is one of the four kinds) and is not in its quiet hours.
  What is none of the four kinds (the wheel, a guest who came, what became of a suggestion) is kept off the screen
  by Mute and quiet hours only. Something of no project (a message to the person's own mailbox, a session in no
  project) is kept off the screen only by the computer's own choices above; a finished turn shows only where it was
  chosen. Something only of projects this computer is no longer in is not shown at all.
- *Quiet hours.* What comes during them and still waits is told once when they end ("While it was quiet"); what was
  answered meanwhile is not. Muted is never told later.
- *A teammate's link.* When a teammate's computer drops off and comes back, nothing they let one join is told again,
  and a guest whose link drops and joins again within 30 minutes is not told as having come in again.
- *Tasks.* One asked of the person counts as `asks`, what became of one they asked for as `answers` (`cat_of` in
  `foryou.rs`).
- The writer of a message to a session in a project that is muted or quiet now reads that it waits on that person's page
  (as with quiet above), never that it showed, and never why. A project the writer is not in changes nothing of it. A
  writer in two projects, one of them kept off the screen, reads the same in both: else the two together would tell them
  which one the person muted, or its quiet hours.

**Writing to someone who is quiet.** By default the writer is not told that the person is quiet: the writer reads what
is true of any message to a person, that it waits on their page. Being quiet says where a person is (away, busy, asleep),
and a friend who writes in the evening should not learn that from Huddle unless the person wants them to. "Teammates
who write to you while it is quiet are told until when" turns it on; as it shows teammates more, it is confirmed in
Huddle's window. The writer then reads, under "Sent at" in the page's write panel and in the terminal's line, "alice
is quiet until 08:00 tomorrow: it waits on their page."

**Limits, all kinds together.** At most one notification every 5 seconds and at most 20 in 10 minutes (an evening of
two at work stays under it). A teammate whose last two notifications came within a minute is busy: what more they
write is gathered into one notification 3 minutes after the last ("bob wrote to you, 38 times"). What lets the person
in or asks them something (a session to join, asking to join, a request to approve, the wheel) is never held for
that. What waited 10 minutes is no longer shown on the screen (the page has it). On a computer with nothing to show
notifications with, nothing fails: the page has all of it.

## The room: asking someone in, looking, who is here (phase 10)

The page is one view of a shared session, as Claude Code's band is another (working-together design, moments 1 and 2).
Huddle on each computer keeps the strip (`GET /api/together/strip`, and `{k:'strip'}` on the stream each time it
changes; docs/together.md); `src/web/room.js` draws it. Nothing of it reaches an agent.

- **Ask someone in.** In the foot of one's own session, "Ask in" beside Decision (each named in full to a screen
  reader); it opens the form in the side: the teammates as pills (one is chosen already when there is only one), and
  "Someone new" for an invitation, "Why (they read it first)", **Ask alice** and Not
  now. When alice may not watch the session yet, Huddle's window asks first and its code stands where the form was; the
  right travels with the knock. Then: "Asked alice to look at web-claude." and where it is ("On alice's computer
  since 13:02", "alice: in 10 minutes (13:12)", "alice is offline. It waits..."), **Take it back**, and **Ask carol
  instead** once alice said not now or later. Who was asked stands over the strands at the right, "alice expected",
  with draw.js's open ring at now.
- **Being asked.** On a session's page, one black box at the top of the column: "bob asks you to look at web-claude",
  bob's words as text, **Look**, **In 10 minutes**, On my way, Not now. Elsewhere the header's black line says it with
  Look and the two quiet answers on the line itself; the tab counts it ("(1) Huddle"), once, also when the right it
  carried would count as a session to join. **Look** is one press: Huddle says it looks, the page joins the session
  when it runs live (else opens it, followed in full) and shows it from the start.
- **Asking to look.** A knock the other way ("alice asks to look at web-bob with you"): **Share it** (the window,
  when the right is new), Not now.
- **Who is here.** At a person's strand end: follows, is writing (the mark, never the words), expected. On the host's
  page the follower's row reads "alice follows" with Let drive, as before.
- **Old Huddles.** A Huddle without the strip draws none of this; a teammate whose Huddle is too old is said once in
  the form ("alice's Huddle is too old for knocks: it reaches them as a message").
## An agent asks a named person (phase 10, `askperson.js`)
What the tool `ask_person` asks (docs/together.md) is drawn in the room's own black box, in the session's column, and
in the header's black line elsewhere:
- the agent's own person: "Your Claude wants to ask alice", the question, **Send to alice**, Do not send, and "Claude
  waits for your answer. Nothing goes to alice until you send it."; then, under the knocks, "Your Claude asked alice:
  ..." and where it stands ("Sent to alice, from your Claude, 18:22. It shows where alice is.", "alice answered your
  Claude" with the words);
- the person asked: "bob's Claude asks you, for bob", the question, a field "Your answer" (in the page's memory only),
  **Answer** (ghosted while empty), Not now, and "Your answer goes to bob's Claude, and bob sees it.". The header's line
  says it with Answer (to one's newest session's column) and Not now;
- an answer that came after the agent stopped waiting: "alice answered your Claude", the words, **Copy**, Done.
## Approving with the one who knows (phase 10, `approve.js`)
A host lets one guest of a live session answer the deletes, commits and pushes its agent asks to run (right column,
under the people: "Let alice answer deletes, commits and pushes"; Huddle's window names the person, the session and
those kinds of command; the right is an approve right over that one session and ends with it). Such a request then waits
for that guest, not the host:
- the host reads, in the guest's colour, "alice answers this one. Claude waits.", the command whole, Deny, and that
  they can still deny it themselves; "Take it back" is beside the line that says who answers, and works at once; every guest's page says who answers
  (`Info::answers`, from the host's Huddle; with an older one, which does not say, the page leaves that step of the band out);
- the guest reads it in black: "bob's Claude wants to run, in your turn", the command whole, "Asked for:" the prompt,
  "This turn so far:" what ran and whether it worked (the host's Huddle's word), Open the window (only Huddle's window
  allows, and it shows the hash) and Deny with a word; no answer in 3 minutes is a no;
- the host's Huddle answers the agent with the input it was asked with, never another: what the guest allowed is that.
  When nobody can be asked (the guest's Huddle is off or too old), the request goes back to the host as any request.
The plain way (phase 10, `fine.js`, daemon `fine.rs`): at a request that waits for the host of a live session, a guest
reads it in black with "A word for bob, if you like", **Tell bob it is fine** and **Tell bob to deny**, and "bob
answers on bob's computer. Your word goes to bob, not to Claude." Once said, the guest reads "You told bob it is fine"
(grey) and that only bob can answer. The host reads "alice says: fine, I asked for it." at the request, under the
command, and still has Allow once and Do not allow as before: the word gives no right. With an older Huddle on the
host's computer the guest reads that it is too old to take the word, and nothing is sent. Only live sessions.
## Ask to look at a teammate's session (phase 10, `lookask.js`)
Where a teammate's session cannot be joined yet (it is live and they have not let you watch it in full, or it runs in
their agent and is not shared), the session's side offers **Ask to look**, which opens its form in that same place: "Ask bob to look at web-claude with you",
"Why (bob reads it first)", **Ask bob** and **Not now**. It sends the act `look`: with a right to watch it already you
look at once; otherwise bob reads "carol asks to look at web-claude with you: ..." with **Share it** (Huddle's window,
naming carol and the session) and **Not now**. Under the box carol reads how it stands ("Asked bob to let you look at
web-claude at 19:47. bob has not answered yet.", Withdraw), and once bob shares it, Join. With an older Huddle on
bob's computer the page shows Ask to join, as before.

## When a guest's time runs out (`longer.js`, daemon `longer.rs`)
What it does is in docs/together.md, section 10. Where it stands: the host's "until 17:20" and **Go on** are at the
person's own row, under the name (beside it below 900 wide; the icon alone below 1400), clear of the band and its words.
What the guest reads, and who ran out or asks, is in the right column under the people. An ask is black, as anything that
waits for the person. Proved by `tests/e2e/rights_end.py`.

## The wheel (phase 10, `wheel.js`, daemon `wheel.rs`)
Who drives a live session, in the right column of both pages, beside the strands of the braid.
- **Let drive while a turn runs.** The host's Let drive does not stop the turn: both pages say "alice drives when this
  turn ends." (the host may Keep the wheel), and the wheel changes hands when it ends; the strands cross there.
- **Huddle's window once.** The first Let drive of a person in a session goes through Huddle's window; while that drive
  right holds, giving the wheel to them again in the same session is at once.
- **Take back** stays at once and stops the guest's running turn. Then the host may say why in one line ("Why, for
  alice (optional)", Send to alice); the guest reads it in the host's words ("bob says why"), until the wheel moves.
- **Away.** A guest whose computer stops answering is no guest at once, and nothing of theirs runs. For 5 minutes their
  row on the host's page says "away", with when that ends, and Take back. Back within that time they have what they had,
  the wheel or the right to write; after it, or after Take back, they watch (DESIGN.md "A short absence").
- **A suggestion of yours that waits** has Take back while the host has not answered it: it goes from the host's page and
  never reaches the agent. After your Huddle starts again and you join again, it shows as before, or what became of it.
  With a host whose Huddle is older there is no Take back, and nothing shows again.
- **Give back.** The guest gives the wheel back at once, or with "Send this, then give the wheel back": the prompt goes
  in first and runs to its end (a wheel given back never stops a running turn; it ends the drive right as before).
- **Counted turns.** A pass for a number of turns (1 to 20, `turns` on the pass act) gives the wheel back by itself
  after the last; both pages say "turn 1 of 2". The page has no control for it yet: the act and the add-on have it.
- **After a halt.** When the host lets a halted Claude Code session use tools again (`huddle resume`), its next prompt
  tells the model once that the earlier stop no longer applies; without that line a real session goes on refusing.
- **Not there yet.** The guest's "Ask to drive" and the host's offer the guest says yes to need the link between
  Huddles that carries them; until then Let drive passes as before and the page draws no ask.

## Pointing at a line, and following a person (phase 10, `point.js`, daemon `point.rs`)

Moment 2 of the working-together design. Nothing of it reaches an agent unless a person puts it in their prompt and
sends it.

- **Point here.** In a live session or one shared in place, with someone else in it, a line of the code in Claude's
  answer (Turn, and the turn's column in Session) shows **Point here** under the pointer. Pressed, the line is marked in
  one's colour and a field asks "Say why (bob sees it)", with **Point** and Not now. Then: "You point at line 11: "this
  return runs after the last sleep". bob sees it; it fades when the next turn ends. **Take it back**". One point per
  person per session: a new one replaces the old.
- **Pointed at.** The others read it in the session's column: a block with a bar in the pointer's colour, "alice points
  at retry.py, line 11, in Claude's answer", the line itself, the words, **Put in my prompt** (fills the box; nothing
  is sent) and Open the turn. The line is marked where they look at it, and a thin stroke goes from the pointer's strand
  down to the turn, with draw.js's rings at both ends. The turn a point is being written on stays shown when
  the next one starts. A point made with `/point FILE:LINE` in Claude Code carries no
  text of the file (the file stays on its host's computer): the host's page reads the line from its own checkout, the
  others read "line 11" and Open the file; File marks that line by its number.
- **Fading.** A point fades on the first turn end after it, counted from the session's turns on the host's computer; the
  pointer reads "Your point at line 11 has faded: bob's next turn has ended." for two minutes. A point whose person left
  the session goes at once.
- **Old Huddles.** A teammate whose Huddle does not announce `point-v1` gets nothing, and the pointer reads "carol's
  Huddle is too old to see points."
- **Follow.** At a person's strand end, on hover, **Follow**: from then one's view goes where theirs goes (session, turn,
  file), until one scrolls, clicks or presses a key oneself ("You stopped following bob."), or presses Stop. Who
  follows is said at both ends: ", you follow Stop" and "You follow bob's view." for the follower, ", carol follows
  you" for the person followed. Where the followed page is goes only to the follower's computer, only while they
  follow, and only for a session the follower is in (else "bob is somewhere you cannot see: your view stays here.").

## In motion: the live session

Each change of state has one movement, and nothing is drawn at a place it leaves again (`tests/e2e/page_live_motion.py`
reads it in every frame).

- **What is sent goes to its place.** The words leave the box and arrive as the turn's headline, or in the side as a
  suggestion; until they arrive their place is empty. They are never read twice.
- **Claude waits for an answer.** The band is thin after "Waits for ...", with a swell along it now and then, and full
  again with the answer. The black box closes the way it opened.
- **A suggestion that waits** is a dot on its author's strand and a line from there to the band, a little apart from it
  until the host's computer has it.
- **Someone asked in, and the wheel asked for or offered,** are two strands with a gap; the gap is as wide as what
  Huddle knows (sent, on their computer, later), and the pressed button becomes one's own strand.
- **Away.** Their strand is broken off where they were last heard, with dots to their name, and joins on when they are
  back. Too late: it stays broken off, and the row says "not reached".
- **Ended, or the link lost.** What happened is said once, in the words that stay. What Huddle knows only a moment later
  (who ended it, whether it can go live again, whether one can join again) comes when it is known, never first otherwise.

## Leaving, coming back, the record (working together, step 10)

In a session's right column, under what waits (`src/web/record9.js`; the prototype's moment 9):

- **A page that closes says goodbye** (`POST /api/bye`, with `keepalive`): Huddle lets it go 1.5 s after its last stream
  closed, not 30 s, so the host's page says "left" within about two seconds. A reload claims its place again first and
  is not a leave (`src/daemon/leave.rs`).
- **While you were away, 15:02 to 15:14**, once a guest comes back into a session they left: who drove how many turns, what was
  decided, who came and went, then **Read the record**. It stays for the
  visit.
- **Write down a decision** (the host of a live session, and each guest in it: phase 10, `guestdecide.rs`): a heading, one field ("What did you decide?"), **Write it
  down** and **Not now**; Ctrl Enter writes it, Escape closes it. Everyone in the session sees `alice decided: ...` with
  the time, and each computer keeps it. A decision is only what a person writes, never an agent's summary. A guest whose Huddle is older than this one does not show it
  (it ignores the new kind of notice); it is still in the host's record. A guest's decision goes to the host's
  computer, which writes it down with the guest's name, so every record says whose it is ("alice decided: ..."); with
  an older Huddle on the host's computer the guest reads that it is too old to take it, and nothing is written.
- **Read the record**, once the session is over (and from While you were away): the label and its time, who was in it, turns
  by whom, suggestions sent, what was allowed for someone, what was decided (who, when), the files
  changed; "Counted from what happened; kept on this computer." **Copy** and **Save as text** give the same as plain
  text with the turns in order. Counted on each computer from what that computer kept (`src/daemon/decide.rs`), so it
  needs nothing from anyone else and stays as long as that computer keeps turns.

## Writing together in a live session (phase 10, `writing.js`)

Over the box of a live session, one line says who sees what of it; pressed, it opens the four ways. Off by default; only
people in the session now; in memory only on each computer, never kept, never logged (the debug frame log keeps a
frame's size only), and nothing reaches an agent until the driver sends it (`src/daemon/writing.rs`,
`src/together_text.rs`; `GET`/`POST /api/writing`, `{k:'writing'}` on the stream).

- **The mark.** "When you write, bob sees that you are writing, not the words." While someone types, the others read "is writing" at
  their name in the people list, never the words. "They see nothing of it" stops the mark.
- **"They see your words as you write".** The others see the box as it is typed, in the writer's colour, under the people ("bob writes for
  this session; you see the words"); the driver has **Take in**, which adds them to their own box. A guest still offers
  theirs with Suggest. "They see that you are writing" takes them away at once.
- **"They write in this box with you".** The others type in the box too, each in their colour with a named cursor; the box's writer sends
  it ("bob writes in this box with you, each in their own colour. You send it."). The way before it keeps it shown, read
  only.
- **How it holds.** Every character has an id; a change names the character it follows, so changes taken in any order,
  twice, or late give the same text on every computer. The host's computer numbers each change and passes it on; a gap
  brings the whole box again; a change not acknowledged goes again. Only changes are sent (about 300 bytes a key);
  composing (an input method) is never cut, and undo undoes one's own typing only.
- **Unhappy paths.** A person who leaves stops seeing the box at once (the host drops them); a Huddle that restarts
  starts empty; a teammate whose Huddle is too old is named once ("alice's Huddle is too old to show words as they are written: they see only what is sent.") One who is only
  not connected is never called old: "alice's computer is not connected now: nobody sees your words until it is back."
  Everywhere, a Huddle is called too old only where its own word of what it takes lacks it (`Daemon::too_old`), in the
  same words: "bob's Huddle is too old to take files."

## Places (giant projects)

A project of many thousand files and many people gets a place for each part of its code. It changes nothing on a
small one: while the view's `busy.on` is false (two friends, a few folders), the page shows today's day as before,
with at most one line about a friend's near work, and neither the fold nor Find appears. The page side is
`src/web/where.js` (the rule: what a path's part is, its words, which files many people change) and
`src/web/parts.js` (everything drawn); the daemon side is `src/daemon/web/parts.rs`. Any field or route missing (an
older Huddle) shows nothing and breaks nothing: a route that answers 404 is said in a sentence where its screen would be.

- **The project day, folded.** On a busy project the day shows your sessions, the teammates' sessions near yours
  and those of today you met; the rest fold into one row, "11 more sessions not near yours", that opens in place.
  A teammate's row says why it is near, strongest first: the same file now (`near9.kind` `same`), the same part
  now (`here`), a file of yours lately (`lately`). The words of a part ("dashboards", "settings") are links to its
  folder's page. Your own session is a full band at every length, live or ended.
- **A folder's page** (`#folder=repo:dir`, `GET /api/folder`): who is in it now, who worked there, what is open in
  it, today's work there drawn, and Before today with every person's sessions, not only yours. "Up to" the parent
  folder and "Folders in it" lead up and down; a long path wraps after its slashes, never cut.
- **Find** (`/` opens it, Escape closes; `GET /api/find`): folders, files, sessions and people across everything
  this computer holds, with the held days said. One rule counts a match everywhere: a path matches a word when one
  of its folders or its file name has a word that starts with it, the same in Find and in Session's sentence. With
  no answer the day stays as it is and one sentence says so.
- **A session that is not live** (`sessionDraw`, `P9.outside`). With one person in it, the name stands once, at the
  strand, and the side is one column from its top, at one place on Session, Turn and File. A session with no turns here
  (a teammate's one is not in, one left, one's own that was asked nothing) is its strand over its own hours, swelling
  where it worked, and its files under it, each with a mark at the minute it changed (`ats` in `GET /api/theirs`) and
  the last time in words. The strand of a session that ended is as long as its last turn's words, not the window.
  A file Huddle saw changed stands on the running turn as "changed" until the turn ends and its lines are counted.
- **A session being read** (`S.pre9`) is drawn from what its day already knows: the band with its turns, the last question
  and the files by name. Each file's row draws its line in where its marks will stand (`.rdr9`), after 300 ms, and code that
  is read does the same with as many lines as were counted, eight at most (`rdl9`). What comes takes those places; the band
  does not start over. It never says that nothing changed while it reads.
- **What one asked of a session** stands in its drawing (`way9`, `asked9`, `L.way` in lookask.js; `D.reach`): one's own strand
  from the right of now, at the height of the host's. The gap is what Huddle knows: 190 px on its way, 104 on their computer,
  66 shown to them, none once they shared it. It lies still, over a dotted line, while Huddle's own window has not been
  answered, while their computer is away and after a no. Below 900 px it stands with its words, under the drawing.
- **A computer that is away**: the strand ends where Huddle last knew it and is dotted to now; nothing moves. **An open turn**
  of one's own session in a terminal has a swell that runs to now and rests, longer after a minute without news.
- **Turn, File and back**: a line of the change that stood there stays (`codeAt`, `stood9`): it goes to its new place in its
  cell, and new lines come in around it. While the whole file is read, the turn's own lines stand, and no older line is
  given to anyone until that is known.
- **A long change** (Turn, File) comes in parts: 150 lines of a file, then 1,000 at a press. Lines left out say how
  many they are; in File a press opens them, 100 from each side of a long stretch. A prompt is read whole in Turn, in a
  smaller size the longer it is; past 900 characters it is ten lines and Read the rest.
- **A teammate's session by its files** (`GET /api/theirs`): their session's files in folder rows, opened from
  their row on a busy project, since Huddle shows nobody's prompts. It is the drawing of the session's own page
  (`P9.outside`): each mark stands at the minute its file changed, and past 12 files a folder opens to its files.
- **Session and Turn by folder.** Past 12 files in Session, or 8 in a Turn, the rows are folders ("views/dashboards,
  31 files"), each opening to its files in place; nothing is drawn per file past what is shown, so a session of
  5,000 files costs what one of 20 does. The band's counts are words, "6 tools, 431 files", never a number beside a
  glyph.
- **While you were away** (`GET /api/away`): who worked near yours while you were not here, once, above the day.
- **Threads between teammates.** Two sessions of different people that changed the same file are stitched once per
  pair, "and 3 more changed in both", with both knots on the strands' bodies where both ran; never between one
  person's own sessions. When another row stands between the two, no thread crosses it: each strand keeps its knot
  and a short stub, with words naming the other session ("AccessList.tsx also in bob's inbox-badges").

## Finding something again (`search.js`, daemon `web/search.rs`)

"Find" in the header (a magnifier, its name and `/` on hover and focus), on every screen (and `/`), opens one screen whose headline is the field. Where a large project
shows its own Find of places (`parts.js`), that keeps the header. Its answers are rows of four columns, the same in every group (Folders, Files, Sessions,
People): the name, where it is, whose, and when. The arrow keys go down them; past the last stands "Said and changed",
"N matches", that opens this screen with the same words. How far back paths and names are kept is the last line.

- **Nothing typed (and no match).** One sentence says how far back this computer keeps what was said (history) and what agents did
  (the activity log), and how much it holds; under it, the kept period drawn: a strand per person from where keeping
  starts to now, standing up where something is recorded. A faint line marks where what agents did stops being kept.
  A strand starts at that person's first kept record; a computer that began keeping after the period starts says
  so and draws from there. With matches there is no drawing: the days of the list say when, and the matches come
  first.
- **Words.** "9 matches:" and where ("3 in what was asked or answered and 6 in what agents did"). "Kept since 22 December" stands at the foot. Then the filters, standing open: who (the people in their colours, each with
  their count, pressed again for anyone) and when (Any time, Today, 7 days, 30 days). What, Repository, Project, File
  and Branch are each an icon with its word that opens its values under it, one at a time, each with its count (Branch
  with how many have no branch kept). What is narrowed to besides who and when stands in one line, each with a cross
  that drops it, and "Show everything again".
- **No match, or nothing recorded.** No match says what is recorded that it looked through ("17 turns asked and
  answered, 352 changes agents made and 0 messages"); when the narrowing leaves nothing at all, it says nothing is
  recorded for it, so there is nothing to find.
- **The list.** Matches by day, newest first, each day with an icon that opens it. A row is one line: the time, the session (yours by its name, a teammate's as "carol's Claude Code"), the matching words, and the branch (with the repository only where there is more than one); a
  session kept here is named by its first prompt. A teammate's work that reached this computer only as metadata
  says, at the first row of that computer, "carol's nuc shared only that this happened: no words of it reach this
  computer."
- **Going and coming back.** A turn opens at that turn of its session; a change opens its session when this
  computer has it, the teammate's session when they let you look, else the day; a message opens its session or the
  person. Escape climbs as everywhere (turn, session) and then comes back to the same results, scrolled where they
  were, with focus on the row that was opened. Arrow keys move between rows; ArrowDown from the field goes to the
  first.

## Work asked for (`tasks.js`, daemon `tasks.rs`)

A person, or an agent for its person, asks someone in the project for work, or hands their own work over. On the
project day, "Ask for work" and "Hand over" stand beside the project's people (only while someone else is in it) and open in
the panel over the right column; what was asked stands under the day's rows, "Work asked for", only where something was.
Hand over opens with to whom, a title and a goal; "Add decisions, tests and files" opens the other fields. A field the
agent prepared stands open, filled, and what Huddle filled in (repository, branch, revision) is said in a line, so that
all that goes is in sight. Sending, the pressed button becomes the asker's own strand with a gap to the other's; the
task's row keeps that strand until it is answered, and when it is taken the two strands meet at a dot.

- **A task.** A title (120 letters at most), a goal, how both will know it is done, who asked and for whom (a person,
  or one of their sessions). It keeps a stable id; the same key twice is one task. It is kept in this computer's
  store and reaches the other computer when it is on; until then it says "Not on bob's computer yet. It goes when it
  is back." It carries no right: taking it approves, drives and watches nothing, and an agent reads it fenced, as
  information.
- **Rows.** The day's own columns: the title and who asked whom at the left, a line that ends on the now line, the state
  and what to do in the right column. One this person
  asked for, not answered: in the right column, their own strand from the right with a gap to a short piece of the
  other's; the gap is narrower once it reached that computer, and nothing moves while that computer is away. The line at
  the left of now: the black bar, it waits for you; the owner's strand from a dot of the asker's colour, someone has it;
  that strand stopped short of now by the bar, it is blocked (the bar black when it waits for you, else in the colour of
  who asked); between two others, an open ring at now (not on their computer yet) or that dot (it is there). What is settled,
  or with someone who left the project, has no drawing: its words say it.
- **Order.** What waits for you, what is open, what is blocked, what is with someone no longer in the project, then what
  is done, declined or cancelled (the last five; the rest behind "Show N more"). With more than six, filters stand open
  where there is a choice: the people in their colours, repository and branch. How old the news is shows past ten minutes,
  and the other computer being away says this is its last news.
- **Asking.** A title is enough; without one, "It needs a title first." stands beside the button.
- **Answers.** The one asked: Take it or Decline. Once taken, the next step stands first (Give the result; when
  blocked, Say how it goes) and the other answers beside it, all in view, each an icon with a short word. The asker:
  Cancel it (a cross) and,
  when it is blocked, "Answer bob", which opens Write to bob with the title and bob's words quoted.
- **Handover.** A task with what remains, decisions made, tests run, files, repository, branch and revision. An agent
  prepares it and nothing goes until the person reads it: "Read and send" opens it in the panel, whose fields
  are exactly what goes ("Fields left empty are not sent"); "Send to bob" sends it. A repository the project does not
  share, and its revision, are never sent.
- **Being told.** A task asked of the person, and a handover their agent prepared, wait for them as the rest does:
  in the header's line (a press leads to its row) and on the computer's own notification, under the project's
  "asks" choice. The notification's words are who asked and in which project; the task's own words come only where
  the person chose words.
- **What became of it.** The asker is told when someone else blocks, finishes or declines it, once, also across a
  restart ("bob is blocked on work you asked for in api"), under the project's "answers" choice. Until they read it
  the header's line names the task as it does a message, where its row is not in view. Blocked waits for
  the asker: it is counted until it moves on. Finished and declined are new and wait for nothing: they are not
  in the tab's count. Opening its row, "Answer bob" or "Seen" reads it; that is kept
  by the answer's id, so a newer answer is new again (`task_heads.read`), and goes to the person's other computers with
  the task, so it is new once.
- **A Huddle too old for tasks.** An ask made while it is known is refused with a sentence. One asked while that
  computer was away says so on its line once it is back: "It did not reach bob: bob's Huddle is too old to take tasks.
  It goes by itself once bob updates Huddle.", with Write to bob beside it (a message with the task in it). Until they
  read it the header's line says it on every other page ("Review the login did not reach bob"), as what waits for them,
  and the computer's own notification says it once, as an answer. The agent that asked is told.
- **The notification.** A press opens the day of the task's project, at its row (`foryou.rs`, `Thing::opens`): so
  does a press on anything else that stands on one project's day.

## The guide (`guide.js`)

The first time a page shows a team on a computer, five steps go over the real screens: the team, the project's day, a
session, working together, what waits. A step is a small card with one or two sentences and a thin line to the real
thing it is about, ending in an open ring, as pointing at a turn has it. It is not a slideshow and not a dialog.

- **Its steps belong to the screens.** The first is that of the screen the page opened on. Next goes to the next step,
  and to its screen; so does doing what the step is about. When the person goes to another screen by themselves, that
  screen's step comes; on a screen the guide says nothing about, and while a panel is open, it is away.
- **Nothing there yet:** the step draws what will stand there (grey, in the page's strands) and points at the action
  that makes it appear: Make a project, Start a session, Invite someone. Where nothing waits, a dashed outline stands
  in the place of the header's line.
- **Alone in a team**, working together is told on Team, where people are asked in, not on a session nobody can be asked
  into.
- **Card and line keep off the strands** where there is room: a turn is pointed at from below its strand. Where the
  line could only go through words (a narrow window), the ring stands alone.
- **It takes no room.** The card, the line and the ring are laid over the page; nothing under them moves. The card
  stands beside what it points at, never over it, and where it covers the fewest words and controls (measured when a
  step comes and when the page changes under it). A thing out of sight is scrolled into view once. A control under the
  card that takes the keyboard makes the card move away.
- **It ends at once** with Escape or Leave the guide. While it is there, the first Escape is the guide's. The keyboard
  is never taken: Next and Leave the guide come right after the header, and a screen reader hears each step once
  ("Guide, step 2 of 5. A session. ..."). 260 ms from step to step; none with reduced motion.
- **Once on a computer.** The page writes `guide_seen = true` to `config.toml` when the guide first comes. Computers
  that had Huddle before the guide see it once too. Show the guide, on This computer among the rare things and in Find,
  brings it back, from the team on. A reload in the middle goes on from the same step (kept for the tab only).
- **The purpose first.** A page opened by a notification or an invitation has no guide until the person has gone on
  from there, to Team or a project.

## Checks
`tests/e2e/page_screens.py` measures the main screens where they stand, against real daemons: the way in, a session of
two, a team's day, week, people and settings. At 1440x900, 1280x640 and 720x900, light and dark, it fails on sideways
scroll, words over words or over a strand, words cut off, contrast under 4.5:1 that is not deliberately faded, and a
script or CSP error; it first puts such faults in and sees them found. GitHub runs it in WebKit, Safari's engine, on every
push (`HUDDLE_BROWSER=webkit`, which every page script takes). That a press shows something at once is `page_feel.py`.

`tests/e2e/page_story.py` is the same story with no stub: real daemons, two people with homes of their own, Claude
Code's stand-in, Huddle's window's stand-in, and only clicks and typing in the page (through
`tests/e2e/page_story_browser.js`). Starting a team, connecting an agent, joining by the link, comparing words,
settings, taking a person out; a project, a live session watched from its start, a held message passed on, a
suggestion, driving, an approval, rights taken back, and leaving. Its parts run side by side, in under a minute. Run:
`cargo build && NODE_PATH=$(npm root -g) python3 tests/e2e/page_story.py` (name parts to run only those;
`HUDDLE_STORY_SHOTS=folder` keeps the screenshots).

Each of the other `tests/e2e/page_*.py` is one area of the page used the same way, against real daemons: back
(`page_back.py`, `page_back_live.py`: restarts, crashes, a cut network, removal, reloads), cover (`page_cover.py`: what
a day or a week came to, and the tour of `docs/page-coverage.md`), the project day (`page_day.py`), live sessions
(`page_live.py`), the account under the day (`page_feed.py`), the loose ends (`page_loose.py`), mailboxes and shell sessions (`page_mailboxes.py`), messages (`page_messages.py`, `page_p2p.py`; one person on two computers: `page_two_of_mine.py`), rights
(`page_rights.py`, `page_rights_ui.py`), sessions (`page_sessions.py`), the start (`page_start.py`), Team
(`page_team.py`), what the page says being true (`page_truth.py`), a VPN (`page_vpn.py`, as root, in network
namespaces) and what waits (`page_waits.py`); `page_data.py` reads the drawings' data by HTTP. Each is cut into parts
(its `PARTS`), named on the command line to run only those; a part opens its own browser, so run a few at a time.
Parts that need the real Claude Code take `REAL_CLAUDE_MODEL` (and `HUDDLE_REAL_CLAUDE_OK=1` in `page_loose.py`).
Worlds that happened on a day (`page_day.py`, `page_team.py`) run on a clock of their own (`tests/e2e/day_clock.c`)
that can only be moved back; `page_team.py` puts a world whose day goes on later than the time of the run on the
day before, and opens its pages with the browser's clock where the world's is.
`page_r_team.py` and `page_touch.py` check nothing: they build worlds and keep them running to look at.

The reference's checks:
At 1440, 1280, 1100, 720 and 400 wide, light and dark, as host and as guest: every state of the reference, compared with it by picture; labels never overlap; a day with 41 messages and one with twelve sessions; a 300-line command; hidden characters; a 200-character word; markup in every text; text arriving while the pointer is over Allow; a driver change while typing; a session of 2,000 turns; no redraw while idle; the longest frame of each transition, measured.


## Data for the drawings (phase 9)

What the screens read beyond the routes in DESIGN.md, "The page's actions". Every field is additive; nothing that
existed changed shape. Times are ms since the epoch (UTC): the page cuts days on its own clock. Each route keeps the
checks every page route has. Where Huddle does not know something it says `null`, never a guess. Nothing about work
in a repository no project of this person's (shared with its owner) lists appears, in a list or in a count.

- `GET /api/team/days` (`src/daemon/web/days.rs`): `{now, from, keep_days, cut, sessions: [{id, person, machine,
  agent, label, start, end, last_at, project, runs, together, with?}]}`. Every session the activity log holds
  (`activity.keep_days`, 14 by default); `from` is the later of now minus those days and the log's oldest row. A
  teammate's session is listed only if a project this computer and that session's computer are both in lists its
  repository now (the log is held to the projects as they stand, whatever it was given before); `project` is the first
  such project by name. This person's own sessions are listed with the first of their projects that lists the
  repository, or `null`. `end` is `null` only while it runs: no end event after its start, its computer online, and
  an event in the last hour (a choice); else its last event. `runs`: `[[from, to], ...]`, its stretches of work, events
  no two of which are more than an hour apart, each widened to the live session's joins, handovers and host's leave
  kept here (never a guest's leave, which a Huddle that was off writes late): a session that went live again the next
  morning is two stretches, not one through the night, and the Team draws only those. `together`: `[[from, to], ...]`, the stretches this
  person and `person` were both in the session, from the join and leave marks history keeps of a live session this
  person joined as a guest (empty when there are none, and for this person's own sessions). `with`, on a live session
  this person hosted: `[{person, together}]` for each person who joined it. Sessions history kept that the log no
  longer has are listed from history. At most 20000 sessions, the latest, with `cut: true`.
- `GET /api/feed?after=N` (`since=ms` on the first ask, with `after=0`; `src/daemon/web/feed.rs`): `{now, up, next,
  more, oldest, lines: [{id, at, told, here, person, machine, session, label, agent, repo, projects, kind, inside,
  file?, prompt?, turn_at?, by?, branch?}]}`. The activity log's events after the id `after`, at most 500 (`more` when there
  are others: ask again from `next`), so a page asks from its last `next` and gets each event once, a late one too.
  `kind`: `start`, `end`, `change` (an edit or write, `file`), and only for a session this person is in (`inside`):
  `prompt` (with the turn's first line and its time, from history) and `stop`. A teammate's event only where a project
  both computers are in lists its repository now. `told` is when it reached this computer; `here`, that this
  computer's own hook saw it; `branch`, the branch it was on (on `inside` lines, the one its turn began on), null when not known; `up`, when this Huddle started (a change says it started again).
- `GET /api/view`: each session also has `overlaps: [{file, session, person, at}]`: for each file another person's
  session also changed (`also_changing`), that session's activity id, its person, and when the overlap was found (the
  later of the two changes); only where this person may see the other session. At most 50 a session.
  Each session also has `intents: [{file, since, until, said, branch, turned: [{file, session, person, at}]}]`: the
  files it holds now (edited in the last 20 minutes, or said ahead with the `editing` tool), when it last changed each (`last`), until when, and the other
  people's sessions that read or changed one since; drawn with the overlaps, and named in the row label
  (`S.holdLine` in day.js). `POST /api/view-act {act: 'let_go', session}` lets go of all a session of this computer holds.
- `GET /api/folders`: also `ran: [{folder, repo, sessions: [start ms], ends: [last event ms]}]` and `since`: each folder this computer's
  sessions ran in (those of `sessions_ran_in`, and those known from the activity log), with the repository its events
  name (`null` outside a git repository) and when each of its sessions in the last 14 days started (`sessions`) and had
  its last event (`ends`, in the same order). The folder is kept
  with the session's activity id from this version on (`activity_sessions.cwd`, on this computer only); a session
  only its hooks knew, from before, has no folder and is not here.
- `GET /api/team`: also `window: {ok, why}` (whether Huddle's window can open on this computer now, from the check
  `huddle doctor` runs, which opens no window; `why` in plain words when it cannot), `version`, `app` (Huddle's entry
  is in this person's applications) and `os` (`mac`, `windows`, `linux`).
- `GET /api/people`: each computer also has `compared` (whether this computer compared words that cover that
  computer's key as it is in the team now; `null` for this person's own) and `compared_at` (when, from the record of
  the comparison; `null` when not compared). `last_seen` of a teammate's computer is kept across a restart (written
  when its link closes, and every 5 minutes while it is up), so a computer offline since before Huddle started still
  has a time, at most 5 minutes early; one never seen has `null`.
- `GET /api/record/rows?days=N` (1 to 366; 0 or none: all) or `?since=ms`: `{count, since, from, cut, rows: [{id, at,
  session, person, where, repo, tool, summary, whole, asked_here, answer, by, note, answered_at}]}`. `summary` is the
  call's first line in at most 80 characters; `whole` is the call as its approver was shown it (every line, at most
  4000 characters, with a mark where it was cut), which the page shows. One row per request this
  computer's record holds: asked by an agent here (`asked_here: true`) or asked of this person. `answer`: `allowed`,
  `refused`, `timeout`, `no-approver`, `busy`, `withdrawn`, or `null` while it waits; the first ending counts, and
  `answered_at` is when it ended (missing while it waits). `session` is the id of the session that asked. The page
  shows the approver's own latest answer of the day at that session's row ("You allowed it at 23:40", the command). `summary` is the
  first line of the call as the window showed it, at most 80 characters (`null` in a copy without inputs). `count`
  and `since` cover the whole record. At most 2000 rows, the latest, with `cut`. A `days` that is not a number is 400.
- `GET /api/licence`: `{text}`, the fonts' licence (`src/web/OFL.txt`).

Not here, because another part builds it: the relay (`team.relay`, the `relay` field of `POST /api/team/start`,
`POST /api/relay/test`), from the relay work on its own branch.

## Where the build differs, and why

- **Names of sessions.** A session with no name (one known only from its hooks) is shown as its agent and the last four
  characters of its id, for example "Claude Code 4yse".
- **Messages in the drawing.** Only messages to or from sessions with a Huddle name (an agent session with Huddle's MCP
  server, or a terminal mailbox) have an address; messages between a person's terminals have no strand to join and
  show only in the conversation panel of a session they belong to.
- **Codex.** Built in step 3 (DESIGN.md, "Built in step 3"): the host's page of a live Codex session is the reference's
  "codex" state ("Write in your Codex terminal", no box for prompts, "You can also answer in your Codex terminal" under a
  request). Beyond the reference: a request Huddle leaves to the terminal shows with no Allow or Deny and says so; a
  command still running after a stop is said under the state; settings that got looser show as "Nothing is sent now";
  a turn typed in the terminal is marked "in the terminal"; and "Let drive" gives way to "Cannot drive" with the reason
  while Codex does not run Huddle's gate hook.
- **Stop, while a request waits.** "Claude is working" does not show then: it is not working. Stop (named "Stop Claude") is under the
  request, so that nothing cuts the black shape.
- **Ask to join.** Offered on a running session of a teammate who has not given this person watch-full, if the session has
  a name. It opens the talk box with "Please ask dana whether I can join this session." for this person to change or
  send: it goes to that session's agent, as any message does, and gives no right. The host gives access from their own page.
  (On Team and on the project's day it goes to the host's own page at once, and is drawn there.)
  Whether a teammate's session runs (`history.rs`, `Told`): it has not ended, its computer is reached, and that computer
  lists it as open or it said something since the computer is reached again and lately (2 minutes for Claude Code, whose
  sessions are all listed; an hour for others, as one that only its hooks tell of is not listed after a restart until
  its next hook). So one that went with its computer reads as ended, with no Ask to join.
- **A teammate's request for approval.** "Open the window" opens the approval window and shows its code and the request's
  hash; only that window answers. A request too long for the window to show whole is left to
  `huddle approvals answer`, which shows all of it. The request is drawn on a session only if that session is the asking
  person's.
- **Waits with no strand.** A held message, question or request whose session is not in the day (for example, one whose
  agent has closed) shows above the drawing.
- **Where a strand ends.** This person's own Claude Code session that is no longer open ends at its last event, even
  if it never said that it ended. A teammate's session of that kind cannot be told from an open one, and runs to now.
- **The talk box.** "Let it finish first" and "Also show it to" in the reference have no daemon action behind them
  (`ViewAction::Write` takes the address, the text and a reply id), so the built box has the text and Send only.
- **Earlier turns of a guest.** A guest's page shows the session from its start: the turns the host's computer kept
  from before it went live (who, when, the prompt, the last reply, the tools with worked or failed, the changed file
  names with line counts, each tool's command or input as the live stream shows it, which for a file tool is the text
  it wrote; no snapshots, so no diff and no file level for them), then the live stream. The host
  chooses "from its start" or "from now" in the "Not live" box; the window says it again. When none were kept, or the
  host shares from now, or the host's Huddle is older, the guest's page says so where those turns would stand
  (`earlier_state` in the view's session detail names the case in one word). As the phase 9 prototype draws it
  ("arrive"): over the turns from before the join a rule says "Before you joined, from alice's computer", and the join
  runs down the map as a line in the guest's colour; the earlier turns but the last few sit folded in one column with
  "Unfold them"; while they are asked for, grey placeholders stand there; the right column says who is in the session
  since when.
- **The shape of a change, for a guest.** The text of a changed file stays on the host's computer. For each turn the
  host's Huddle sends, with the turn's file names and counts, the shape of up to 12 files: for each changed line and up
  to 3 lines around it (60 lines a file) its indent, its length and whether it was added, removed or kept (`+4.15`,
  `-0.18`, `=0.1`, `~` for a gap), capped at 48 and 160. Only in the live session's stream and its earlier turns; a
  guest's Huddle makes the shape again from its numbers, dropping it whole if anything in it is not one, before keeping
  it; an older Huddle ignores the field. The guest's Turn and File views draw the lines as bars and say "The text stays
  on alice's computer; Huddle sends the shape of each line."
- **The shape of a whole file, for a guest's File.** With each of those files the host's Huddle also sends the file as
  it stands after the turn: the lines within 6 of what the turn wrote (80 at most, the first 20 when it wrote none),
  each with its indent and length and who wrote it: `+4.12` this turn, `^2.4.15` the turn two before it (the newest of
  the last 8 that changed the file and wrote a line of the same words, as the host's own File tells it), `=0.11` from
  before; `@36` where a part starts in the file, `~` between parts. The words are compared on the host's computer; only
  signs and numbers leave it. A guest's Huddle makes it again from its numbers or drops it; an older Huddle ignores
  the field (`whole`), and a guest's File then draws the change alone. The guest's File draws the bars and, at the
  right, who wrote each run of lines ("bob, turn 6", "before today").
- **2,000 turns.** Drawn by the same folding code as the reference, but not checked with a real session of 2,000 turns:
  the test's sessions are made by hook calls, and 2,000 of them did not fit in a test of about a minute.
- **When Huddle restarts.** Leaving a team, going from one team to another, a new relay and a folder change restart Huddle on
  this computer; starting or joining a first one does not. An open page comes back by itself on the next one, with a one-use code it was handed on its stream (DESIGN.md,
  "The page before a team, and across a restart"); while it waits it draws nothing new, and its screen reader line says
  "Huddle on this computer is starting again." and then "Huddle is back.". `huddle stop` still stops, and the page shows
  that Huddle stopped, as before. The screens for starting and joining are not built yet.
- **Actions under the screens.** The requests the team, project, rights, gate, record and computer screens need are
  built (DESIGN.md, "The page's actions"); the screens are not drawn yet. Whatever gives someone more goes through
  Huddle's window, one window for several such changes; taking away is at once.
- **Opening without a terminal.** Huddle is in the person's applications (a `Huddle.app`, a Start menu shortcut, a
  .desktop file), and the macOS menu bar icon has "Open Huddle"; each does what `huddle page` does. When the page
  cannot open, a message of the system's says why, since no page can (DESIGN.md, "Opening Huddle without a terminal").
  The installers open the page at the end. The page's words still name commands in places; those are not changed yet.
