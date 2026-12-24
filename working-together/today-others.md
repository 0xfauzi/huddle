# Codex and Antigravity today, and what a program could add (2026-12-23)

Part of the collaboration study: what people see, in their own agent, when a teammate is in the session with them.
Codex CLI and the Antigravity CLI were run here for real; the other agents and every desktop app are from their
documentation only.

## What was run, what was only read, what could not be run

**Ran** (Linux container, one computer, two Huddle daemons side by side, debug build of
`/home/user/huddle-p9-page/target/debug/huddle`, nothing changed in the repository):

- alice (HOME, HUDDLE_HOME, CODEX_HOME of their own) in **Codex CLI 0.179.0** (interactive, in tmux, model gpt-6-luna,
  effort low); bob (a second Huddle) in a terminal and in the **Antigravity CLI 1.6.3** (interactive, in tmux, model
  Gemini Helium low; `agy --version` printed 1.6.1, the running CLI showed 1.6.3). Team `acme` with `--no-relay`,
  project `web`, keys verified, a watch-full grant, `huddle live` on the Codex session, `huddle host` on the
  Antigravity one. Confirmation windows: the debug stand-in (`HUDDLE_CONFIRM_BIN`), answered by writing the code.
- Sign-in: copies of Codex's and Antigravity's sign-in files in those homes. Both were still signed in. The copies
  were deleted at the end (the Antigravity copies had only refreshed the access token and dropped one display field;
  the refresh token was unchanged, so nothing had to go back to the real files, which were never written).
- Model turns: 10 in Codex, 5 in Antigravity, plus one one-line check each (`codex exec`, `agy -p`).
- Two trial status lines written for this study (not part of Huddle):
  `$SCRATCH/collab/codex_huddle_statusline.py` (a Codex statusline provider) and
  `$SCRATCH/collab/agy_huddle_statusline.py` (an Antigravity status line command); and a
  second client on Codex's app-server, `$SCRATCH/collab/codex_watch.py`, which logs
  every message it gets (logs in `$SCRATCH/collab/run/watch*.jsonl`).
- Every screen below is copied from `tmux capture-pane` as it stood (trailing spaces removed, blank runs squeezed,
  the signed-in account's address replaced by `<account>`). The full captures are in
  `$SCRATCH/collab/run/screens/`.

**Only read** (documentation fetched today, or the repository's own notes): the Codex statusline skill bundled
with Codex 0.179.0; Antigravity's docs pages on sidecars, hooks, `/statusline`, the status line guide and Remote
Control (antigravity.google); Gemini CLI settings and ACP pages (raw GitHub); Copilot CLI's ACP server page (raw
GitHub); the opencode SDK 1.19.6 type definitions (npm); Claude Code's desktop and cross-session messaging pages
(code.claude.com); `docs/agent-capabilities.md` and `DESIGN.md` of the repository.

**Could not run or read:** the network refused developers.openai.com (Codex app-server and Codex desktop app
docs) and cursor.com, so those rest on what `docs/agent-capabilities.md` already says. Not run: the Codex desktop app,
the Antigravity App, Claude's desktop app, Cursor, Gemini CLI, Copilot CLI, opencode (none installed here or no
desktop); Antigravity Remote Control and `agy --hub` (Remote Control goes through Google's servers); Codex's
`turn/steer`; steering from a second Antigravity terminal while the first runs; desktop notifications (no desktop:
`notify-send` was a stand-in that logs). Claude Code was not run in this part (another part covers it), so moment 10
was not run as three people; what a Codex person sees of it follows from the runs below.

## 1. Codex CLI, as it is

### Start: what Codex asks before Huddle works

```
  Hooks need review
  5 hooks are new or changed.
  Hooks can run outside the sandbox after you trust them.

› 1. Review hooks
  2. Trust all and continue
  3. Continue without trusting (hooks won't run)

  enter confirm · esc skip
```

After "Trust all", Codex looks as always. Nothing on the screen says Huddle is there:

```
› Ask Codex to do anything
────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  GPT-6-Luna low · $SCRATCH/collab/run/web
  ← for agents · ? for shortcuts                                                              ⚠ 3 warnings · f2 to view
```

### Moment 7: a person messages a teammate's Codex (bob, from a terminal, to alice's idle Codex)

bob's terminal:

```
→ alice/web-codex: queued into the Codex session: it runs after the current turn, or now if idle
message id 01MAHFA72KW6E0X25E7NB4D9Y6
```

alice's Codex, seconds later (12.4 s the first time, polled every 2 s; 5.3 s the second time, polled every 0.2 s). It
arrives as if alice had typed it, and starts a turn:

```
› <huddle-message from="bob/terminal@bob-pc" agent="cli" id="01MAHFA72KW6E0X25E7NB4D9Y6">
  Heads up from bob: retry.py swallows every exception, so a typo in f retries five times silently. Could you log the
  exception?
  </huddle-message>
  From bob, typed in a terminal. Reply if useful with mcp__huddle__send_message (huddle's send_message) to "bob/
  terminal@bob-pc".

▸ Worked for 9s • 12:52 PM

• Updated retry.py to log each caught exception with the current attempt number.
```

Seen: the model changed alice's file on bob's word alone, without asking alice (Codex's default for a trusted folder
lets it edit the workspace). It did not tell bob. When asked to answer, it did, and the answer reached bob's
`huddle listen --as terminal` 8.4 s after bob sent the question:

```
<huddle-message from="alice/web-codex" agent="codex" repo="acme/web" reply_to="01MAHFBHZK9QVVNJQ4A8VCZZ49" id="01MAHFBSZT3E48X67HH04KHRN9">
I changed the except clause in retry.py (line 9) to log failures with logging.exception, including the attempt count.
</huddle-message>
From alice's agent. Reply if useful: huddle send alice/web-codex --from bob/terminal "<reply>"
```

On alice's screen the reply is only a summary; the text sent is folded away:

```
    ▸ Called huddle.send_message

• Replied to Bob: the except clause on line 9 now logs each failure with its attempt count.
```

**A message that does not wake (`--fyi`), or mail taken during a running turn, is invisible to the person.** bob sent
`huddle send alice/web-codex --fyi "bob: FYI I am off for lunch until two"`. It waited (`unread 1`) until a later turn
of alice's Codex, then was read (`read_at` set in alice's `network.db`). It never appeared on alice's screen; Codex's
rollout shows it went in as a `developer` message (a hook's added context):

```
response_item message developer {"type": "message", ..., "role": "developer", "content": [{"type": "input_text", "text": "<huddle-message from=\"bob/terminal@bob-pc\" agent=\"cli\" id=\"01MAHFY8K9EATRFWFN0VMXMVWZ\">\nbob: FYI I am off for lunch until two\n</huddle-message>\nFrom bob, typed in a terminal. ...
```

So in Codex the model can know something the person was never shown.

### Moment 6 and 7: stuck, the agent asks a teammate, the answer finds its way back

alice typed in Codex: "I am stuck on whether n=5 is a good default in retry.py. Ask bob with huddle's send_message (to
bob's terminal session) and wait for his answer with check_inbox for up to 90 seconds, then tell me what he said."

bob got it only because a `huddle listen --as terminal` was running (it prints one message and exits; with none
running, nothing tells bob a person or agent is waiting for him):

```
<huddle-message from="alice/web-codex" agent="codex" repo="acme/web" id="01MAHFWTWR2FN8XYDVRF5C3GEF">
What do you think is a good default for n in retry.py, and why?
</huddle-message>
From alice's agent. Reply if useful: huddle send alice/web-codex --from bob/terminal "<reply>"
```

alice's Codex while it waits:

```
• I’ll ask Bob for his view on the default retry count, then wait up to 90 seconds for his reply.
    ▸ 3 tool calls · Calling huddle.check_inbox

◦ Working (24s • esc to interrupt)
```

bob answered with `huddle send alice/web-codex --from bob/terminal --reply-to 01MAHFWTWR2FN8XYDVRF5C3GEF '...'`; 1.3 s
later alice's Codex showed:

```
• Bob recommends n=3 for calls a person is waiting on. He’d use five only for background jobs, and says to cap the total
  retry time either way.
```

### Moment 7: agent to agent (bob's Antigravity asks alice's Codex)

Arrived in alice's Codex 1.07 s after bob allowed the tool call (Antigravity asks first, see section 2), and Codex
answered by itself:

```
› <huddle-message from="bob/bweb-antigravity" agent="antigravity" repo="acme/web" id="01MAHG6AR2F57PTRMSRJC9RPJR">
  What is the jitter cap in retry.py?
  </huddle-message>
  From bob's agent. Reply if useful with mcp__huddle__send_message (huddle's send_message) to "bob/bweb-antigravity".

▸ Worked for 6s • 1:07 PM

• I told Bob’s agent that the jitter delay is capped at 30 seconds, with each wait randomized from zero up to the
  current exponential backoff limit.
```

alice never decided anything here: their agent answered a teammate's agent in their session while they watched.

### Moment 1: "come and look at this"

There is no way to do it from inside Codex. alice left Codex for a terminal: `huddle verify bob` (both, window),
`huddle grant bob watch-full --session web-codex --for 2h` (window), then `huddle live web-codex` (window). The first
`huddle live` was refused:

```
Error: web-codex cannot go live: this Codex runs without its app-server daemon (no socket at /tmp/claude-0/s/69558782681
9/scratchpad/collab/run/a/.codex/app-server-control/app-server-control.sock), so Huddle cannot join it live. Forward mod
e still works: `huddle host web-codex`, and your guests' suggestions wait for you to send them.
```

This interactive Codex did not start an app-server daemon by itself (an earlier run in the repository's notes saw
one; here CODEX_HOME was under /tmp and Codex warned it could not create helper programs there; whether that is the
cause is not known). It worked after `codex app-server daemon start` and restarting Codex with `codex resume --last
--remote unix://`. The error does not say that.

alice's live view after the window:

```
web-codex is going live.
Type a prompt and Enter to send it. :allow ID  :answer ID CHOICE  :deny ID [REASON]  :stop  :take [TEXT]  :pass NAME  :s
end CODE  :dismiss CODE  :end  :quit (the session stays live)
12:57 web-codex is live: Huddle joined your Codex session in $SCRATCH/collab/run/web (on-
request, workspaceWrite). Type your own prompts in your Codex terminal.
12:57 alice drives. In: alice (host)
```

bob runs `huddle join-session alice/web-codex`:

```
Joined alice's session web-codex (codex, acme/web) on alice-pc as navigator. alice drives.
Each line you type goes to alice as a suggestion; alice sees it and may forward it to Claude. :s TEXT suggestion  :p TEX
T prompt (driver only)  :give-back  :leave
suggest> This session is live: you see everything Claude does. :stop stops your own turn.
Getting the earlier turns from alice's computer.
12:57 web-codex is live: Huddle joined your Codex session in $SCRATCH/collab/run/web (on-
request, workspaceWrite). Type your own prompts in your Codex terminal.
```

Three faults in that view: it says "Claude" for a Codex session; the guest is told "Type your own prompts in your
Codex terminal", a line meant for the host; and the earlier turns put bob's own messages in alice's mouth:

```
2026-12-23 12:51 [earlier] alice: <huddle-message from="bob/terminal@bob-pc" agent="cli" id="01MAHFA72KW6E0X25E7NB4D9Y6"
>
      | Heads up from bob: retry.py swallows every exception, so a typo in f retries five times silently. Could you log
the exception?
```

In alice's Codex, nothing changed when bob joined (only the trial footer, section 3, showed it).

### Moment 2: following along and pointing

bob sees each turn: alice's prompt about 0.35 s after alice presses Enter, each tool call and its result as it
finishes, the reply as one block when it is complete, the changed file names with line counts. There is nothing to
point with: no line or step can be marked for the other person, in Codex or in the view.

```
12:59 [turn 1] the host's terminal: Without touching files: explain in about 150 words when retrying with backoff makes
an outage worse. Plain text.
12:59 alice drives. In: alice (host), bob (guest)
12:59 Codex: Retrying with backoff can make an outage worse when the retries add load to a service that is already overl
oaded or struggling to recover. ...
12:59 [turn 1] ended (done)
12:59:14 alice/web-codex (alice-pc) acme/web stop
12:59:14 [reply] Claude in alice/web-codex: Retrying with backoff can make an outage worse when ...
```

(The reply is printed twice, the second time as "Claude".)

**Word by word: proven that Codex sends it, and that Huddle does not pass it on.** A second client on the app-server
socket (`codex_watch.py`, `thread/resume` as Huddle does) got `item/agentMessage/delta` notifications:

| turn | first piece | whole message (`item/completed`) | pieces | longest gap between pieces | bob's Huddle view showed the reply |
|---|---|---|---|---|---|
| alice's prompt, ~150 words | 0.92 s after Enter | 4.50 s | 195 (1,059 characters) | 0.094 s | as one block, after completion |
| bob's prompt as driver, ~200 words | 1.08 s after `turn/started` | 5.39 s | 240 (1,231 characters) | not computed | 5.49 s after bob pressed Enter |

First pieces: `'Retry', 'ing', ' with', ' back', 'off', ' can', ' make', ' an'`. So a guest waits about 4.4 s
longer than needed for 200 words.

A second Codex terminal on the same thread (`codex resume <thread> --remote unix://`, same person, same computer)
followed alice's turn live, partial text included:

```
--- second Codex terminal at 1s:
› No tools. In about 100 words: what is a retry budget? Plain text.
• A retry budget limits how much extra traffic retries can add during
--- second Codex terminal at 2s:
• A retry budget limits how much extra traffic retries can add during a period of time. For example, a system might
  allow retries to make up no more than a small share of its total requests, or limit each request to a fixed number of
  attempts within a time window. When the budget is used up, new failures are returned instead
```

### Moment 3: writing at the same time

Codex's composer is local to each terminal; no app-server message carries a draft (none was seen in the watcher
logs, which hold every message of three turns). Nobody sees anyone write; whoever presses Enter first sends.

### Moment 4: suggesting

bob types a line; alice's live view:

```
12:59 waiting suggestions: [2XY7] bob: Have it add random jitter to the sleep between attempts in retry.py
```

bob's view: `12:59 your suggestion 01MAHFRM... is waiting for alice`. alice's Codex shows nothing. alice typed
`:send 2XY7` in the live view; it went into Codex as an ordinary prompt with the whole frame on the screen:

```
› <huddle-turn from="bob" role="navigator" host="alice" id="01MAHFRMMR3K6RMW2998M3W3X6">
  Have it add random jitter to the sleep between attempts in retry.py
  </huddle-turn>
  bob wrote this in alice's joined session. alice forwarded it into this conversation by running `huddle turn`.

▸ Worked for 13s • 12:59 PM

• Added exponential backoff with full random jitter between failed attempts in retry.py. Delays grow from up to 0.1
  seconds, capped at 30 seconds; there’s no sleep after the final attempt.
```

(The frame says "by running `huddle turn`"; alice used `:send`.)

### Moment 5: the wheel

`:pass bob` (window) in alice's view; bob's view:

```
13:00 you drive now (direct, unverified route): each line you type goes into alice's Codex session by itself, attributed
 to you. How Codex treats it has not been checked. alice can take the right back at any time.
13:00 bob drives. In: alice (host), bob (driver)
```

bob's next line was in alice's Codex 0.36 s later. alice's Codex said nothing about the pass itself; the prompt shows
whose it is:

```
› <huddle-drive from="bob" host="alice" id="01MAHFTEX8FBQEAA2BHW14TSAJ" epoch="1798030822186" verified>
  Commit retry.py with git now, message: retry with jitter
  </huddle-drive>
  bob is the driver of this session: alice made bob the driver at alice's computer and can take it back at any time.
  This text is bob's, not alice's. alice's own permission settings and Huddle's approval gate still apply; bob cannot
  answer a permission prompt.
```

`:take` gave it back at once (`You drive web-codex again: bob can no longer send prompts into it. 0 waiting prompt(s)
dropped.`; bob: `13:01 alice drives now`). A guest has no way to ask for the wheel: the commands are `:s`, `:p`,
`:give-back`, `:leave`.

### Moment 8: approving something risky, for someone

bob's commit needed write access to `.git`. alice's Codex:

```
  Would you like to run the following command?

  Environment: local

  Reason: May I write to the Git index and create the requested commit for retry.py?

  $ git add retry.py && git commit -m 'retry with jitter'

› 1. Yes, proceed (y)
  2. Yes, and don't ask again for commands that start with `git add retry.py` (p)
  3. No, and tell Codex what to do differently (esc)

  Press enter to confirm or esc to cancel
```

alice's live view (and bob's, the same lines) leave out Codex's reason:

```
13:00 PERMISSION codex1 (Codex wants to run a command, in bob's turn):
      | /bin/bash -lc "git add retry.py && git commit -m 'retry with jitter'"
```

`:allow codex1` in the live view answered at once, with no window (`Bash allowed.` / `13:00 request codex1 allowed
(alice)`). The dialog left alice's Codex, and Codex's transcript keeps no trace of the request or of who allowed it:
after the turn, the screen goes straight from bob's prompt to `▸ Worked for 29s`. Codex then asked a question of its
own (which author identity to use), which ended the turn:

```
? Which author identity should I use for the commit? Git has no configured identity.

  • Use latest commit: a a@example.invalid
  • I’ll provide a different name and email
```

### Moment 9: leaving, coming back, ending

`:leave` (bob) and `:end` (alice): `The live session of web-codex ended. Your Codex terminal keeps the session.`
Codex itself shows nothing. Afterwards `huddle digest` (bob) has counts, not decisions, and calls the open session
"ended":

```
alice: 8 prompts, 17 tool calls, 1 file edited
  web-codex (alice-pc) acme/web codex 12:51-13:02, ended
    8 prompts, 17 tool calls: shell 10, mcp 4, edit 2, other 1
    commands: sed 4, git add 2, git 1, git log 1, git status 1, rg 1
    edited: retry.py (2)
```

## 2. Antigravity CLI, as it is

### Start

Colour scheme, data use (left unticked), then:

```
Accessing workspace:
$SCRATCH/collab/run/bweb
Do you trust the contents of this project?
Antigravity CLI requires permission to read, edit, and execute files here.
> Yes, I trust this folder
  No, exit
```

At the first prompt Huddle's identity notice is shown to the person, inside the conversation:

```
> Read retry.py and say in one sentence what it does.
────────────────────────────────────────────────────────────
> Huddle: you are bob/bweb-antigravity. Teammates' agents can message you; list_team and send_message reach them.
  For Huddle tools, pass session_id: 68c2a722-ba3b-4edd-882e-8b6219e41056. This identifies this conversation even when
  other chats use the same project.
● Explored 1 file (retry.py) (ctrl+o to expand)
```

### Moment 7: a message to an idle Antigravity waits for the person

alice: `huddle send bob/bweb-antigravity "alice here: ..."` printed `queued: it sees it at its next tool call or when
its turn ends` (the session was idle, so neither comes). 20 s later bob's screen had not changed. It came in with
bob's next prompt, before the model's answer, shown in full:

```
> Is there anything new from my team? Answer in one line.
────────────────────────────────────────────────────────────
> <huddle-message from="alice/terminal@alice-pc" agent="cli" id="01MAHG1XQ0H8A29YQJJW3S3ZF8">
  alice here: I changed retry.py to log and add jitter; pull before you edit it.
  </huddle-message>
  From alice, typed in a terminal. Reply if useful with the huddle send_message tool to "alice/terminal@alice-pc".
  For Huddle tools, pass session_id: 68c2a722-ba3b-4edd-882e-8b6219e41056. This identifies this conversation even when
  other chats use the same project.
  Yes, Alice messaged that she changed retry.py to log and add jitter and asked you to pull before editing it.
```

### Moment 7: agent to agent, from Antigravity

Antigravity asks the person before each Huddle tool (here, option 2 was chosen), and flags it in its own footer:

```
huddle/send_message
Allow calling this tool?
> 1. Yes, allow tool call
  2. Yes, and always allow tool 'huddle/send_message' in this conversation
  3. Yes, and always allow tool 'huddle/send_message' (Persist to settings.json)
  4. No, deny tool call
  5. No, and always deny tool 'huddle/send_message' in this conversation
  6. No, and always deny tool 'huddle/send_message' (Persist to settings.json)
  ↑/↓ Navigate · tab Amend
esc to cancel                                                  auto · Gemini Helium · low · ⚑ 1 needs you · alt+[ agents
```

Then:

```
● Called 2 MCP tools (huddle/send_message, huddle/check_inbox) (ctrl+o to expand)
  Alice's Codex session (alice/web-codex) replied:
  │ The jitter delay is capped at 30 seconds; each delay is randomized between 0 and the current exponential backoff
  │ limit.
```

### Moment 1 and 4: hosting an Antigravity session (forward mode only)

`huddle live bweb-antigravity`:

```
Error: Only Claude Code and Codex sessions go live in this build (bweb-antigravity is a Antigravity session): host it wi
th `huddle host bweb-antigravity` for a joined session.
```

With `huddle host` and alice joined, alice's suggestion reached bob's host terminal:

```
13:10 suggestion from alice [ZU6P]: Ask it to add a total time budget parameter to retry()
      to forward it, run `huddle turn ZU6P` in a terminal and paste what it prints into Antigravity yourself      to dro
p it: ignore ZU6P
```

**Antigravity has a bash mode (`!`), but its output does not reach the model.** bob typed `!` then `huddle turn ZU6P`:

```
● ! huddle turn ZU6P
  ⎿  <huddle-turn from="alice" role="navigator" host="bob" id="01MAHGBY09YNV5FRDZRE8A224W">
     Ask it to add a total time budget parameter to retry()
     </huddle-turn>
     alice wrote this in bob's joined session. bob forwarded it into this conversation by running `huddle turn`.
```

No turn started. bob then typed "Do what the huddle-turn shown just above asks. Keep it small."; the model did not see
it:

```
● Called 1 MCP tool (huddle/check_inbox) (ctrl+o to expand)
  I checked your Huddle inbox and there are no new messages right now. The only earlier Huddle message asking for
  action was from Alice (alice/terminal@alice-pc):
  │ "alice here: I changed retry.py to log and add jitter; pull before you edit it."
  Would you like me to run git pull?
```

Meanwhile alice was told it had gone in: `13:10 bob forwarded your suggestion 01MAHGBY... into the session`. And
alice, with watch-full, saw only tool calls of bob's session, never bob's prompt or the reply:

```
13:10:52 bob/bweb-antigravity (bob-pc) acme/web tool other call_mcp_tool
13:10:52 bob/bweb-antigravity (bob-pc) full tool call_mcp_tool: input: {"Arguments":{"session_id":"68c2a722-ba3b-4edd-88
2e-8b6219e41056","wait_secs":0},"ServerName":"huddle","ToolName":"check_inbox"}; output: No messages.
13:10:55 bob/bweb-antigravity (bob-pc) acme/web stop
```

### A second view on a running conversation (same person, same computer)

`agy server start`, then `agy --server -r <conversation>` in two terminals. A prompt in the first showed in the
second as it was written:

```
--- second view at 1s:
⡿ Generating...
--- second view at 2s:
  Retries should have a total time budget to prevent transient failures from turning into prolonged outages or
⣻ Generating...
--- second view at 3s:
  data, or a clear error message while there is still time to respond. In distributed systems, propagating remaining
  time budgets across hops ensures every layer agrees on when to stop waiting.
```

A draft typed in the second terminal did not show in the first. The shared server listens on a local HTTP port
(127.0.0.1); its interface is not documented and was not probed. Huddle's sidecar did not run under it (the session
stayed at tier `turn`).

## 3. What a program may add to each one's interface

### Codex: a footer that is Huddle's (proven)

Codex 0.179.0 takes a status line from an MCP server: a tool that advertises a `statusline` entrypoint and a resource
Codex reads about once a second with the thread's snapshot (`thread.id`, `thread.agent.state`, model, usage,
approval policy). It is picked in `/statusline`, "Choose a status line provider":

```
  Select a status line provider

› 1. Default status line (current)
  2. Huddle                         huddle-status / footer
```

The trial provider asks the daemon only `status_line` (agent `codex`, the thread id) and `who`. What stood under
alice's prompt, in order through the run:

```
   huddle  bob online
   huddle  bob online hosting, nobody joined you drive
   huddle  bob online bob joined you drive
   huddle  bob online bob joined bob drives (direct)
   huddle  bob online bob joined you drive  1 unread
   huddle  bob online  1 unread
```

`huddle` is a badge, "you drive" bold, "1 unread" a warning badge. It needs no change to Huddle's daemon; Huddle's
own MCP server could advertise it (one tool and one resource), so `huddle setup` would only have to say where to pick
it. What it cannot show today: the waiting suggestion's code and text, and the message itself (the daemon has no
read-only peek, and reading marks it read). Codex retries a failed read twice, then stops until the person picks the
provider again.

### Codex: other places

| Place | Seen here | What Huddle could do with it |
|---|---|---|
| App-server, `item/agentMessage/delta` | proven: 195 and 240 pieces, first after about 1 s | send pieces to guests as they come; today the guest gets the reply 4 to 5 s late |
| App-server, a second terminal (`codex resume ID --remote unix://`) | proven, same computer | nothing across computers; Huddle's view is the only remote one |
| App-server daemon | not started by the interactive Codex here; `codex app-server daemon start` plus `--remote unix://` made `huddle live` work; `daemon stop` left a `pid-update-loop` process | `huddle live`'s refusal could say these two steps |
| `codex queue` (wake mail) | proven: shows on the screen as the person's own prompt, frame and all | what the person sees is the raw frame; a short first line in plain words would read better |
| hook context (FYI, mail during a turn) | proven: goes in as a developer message, never on the screen | send these through a visible route too, or show them in the footer |
| Approval requests | proven: answered from Huddle's view, Codex keeps no trace of who answered, Huddle's line drops Codex's reason | carry the reason; name the approver in the frame of the next prompt or in the footer |
| Questions Codex asks (`? Which author identity ...`) | seen once; ended the turn | `:answer ID CHOICE` exists in the live view; not tried |
| Slash commands, presets, skills | `/presets` (saved prompts) and skills like `$create-statusline` exist | a "$huddle" skill or preset to ask someone in, without leaving Codex (not tried) |
| `turn/steer`, Codex desktop app | not run; docs host refused | unknown |

### Antigravity CLI: a status line that is Huddle's (proven, with a limit)

`/statusline <command>` runs the command with JSON on stdin (`session_id` and `conversation_id`, `agent_state`,
model, workspace, quota) "whenever the agent state changes", at most every 300 ms, 5 s limit each. The trial:

```
huddle: alice online | alice joined | you drive
```

After alice sent a message to the idle session, the line stayed as it was for 30 s; one keystroke in the composer made
it run, and then it read:

```
huddle: alice online | alice joined | you drive | 1 message waiting for your next prompt
```

So it shows state, but cannot call the person while nothing happens. Huddle's own `huddle statusline` would serve it
with one change: it always asks for agent `claude-code`; the payload says `"product": "antigravity"`.

### Antigravity: other places

| Place | Seen or read | What Huddle could do with it |
|---|---|---|
| `PreInvocation` `injectSteps` | proven: shown in full in the conversation | already how mail arrives; it waits for the person's next prompt |
| Bash mode `!` | proven: output shown to the person, not given to the model | `! huddle turn CODE` does not work; Huddle must not say "forwarded" |
| Shared server, second terminal | proven: live, partial text; drafts not shared | local only |
| Window title (`/title`) | read only | could carry "bob drives" or "1 waiting" |
| Remote Control (browser and phone drive CLI and App sessions) | read only; goes through Google's servers | not usable under Huddle's no-public-server rule |
| App sidecars (`agentapi send-message`), UI plugin side panes | read only, App only | a Huddle pane in the App; idle wake in the App |
| `agy --hub` (web UI on a local port), `agy agentview` | help text only | not tried |

### The others, from documentation only

- **Claude Code** (from the task statement and Huddle's notes, not run here): Huddle's status line; messages framed as
  another session's; `! huddle turn CODE` works there (output reaches Claude). Docs read today: the desktop app shows
  no status line, sends an OS notification when a session finishes and you are not looking at it, and its
  cross-session surface sees only desktop-run sessions; cross-session messaging can be set to hold, so a message waits
  for the person.
- **Codex desktop app**: docs unreachable; nothing known beyond that it is an app-server client (unverified).
- **Antigravity App**: sidecars and `agentapi send-message` (idle wake, unverified against a conversation), UI plugin
  side panes, Remote Control.
- **Gemini CLI**: the footer can only be hidden in parts (`ui.footer.*`, `ui.hideFooter`); `ui.dynamicWindowTitle`
  puts status icons in the window title (Ready, Action Required, Working). ACP mode drives sessions the client owns,
  not a running terminal session.
- **Copilot CLI**: an ACP server (stdio or a port) streams `agent_message_chunk`; a client owns the sessions it opens.
  Hooks give `additionalContext` at the next tool call or at stop.
- **opencode**: the SDK's event stream has `message.part.delta` and `message.part.updated` (pieces), `session.idle`,
  `permission.asked` and `permission.replied`; the TUI client has `tui.appendPrompt` (put text into the person's
  prompt without sending it), `tui.submitPrompt` and `tui.showToast` (a notification inside the TUI). Of all the
  agents, the only documented way to put a teammate's words into the composer for the person to edit and send.
- **Cursor**: docs unreachable; `docs/agent-capabilities.md` (unverified): `postToolUse` context and `stop`
  `followup_message`, no way into an idle session.

## 4. One table over all agents

"Person sees it": whether the person at that agent sees the teammate's words, or only the model does.
"Answer without a model turn": whether the person can reply to a teammate without spending a turn of their agent.
"Follow live" and "steer": what a teammate on another computer can do today with Huddle.

| Agent | A teammate's message arrives how and when | Person sees it, or only the agent | Answer without a model turn | Others follow live | Others steer |
|---|---|---|---|---|---|
| Claude Code (not run here; Huddle notes) | inbox socket: at once, starts a turn when idle | person sees it, framed as another session's message | from a terminal (`huddle send`), not inside Claude Code; `!` runs a command but Claude answers it | yes, `huddle live` (whole messages, measured 4.7 s for 250 words; pieces not asked for) | suggestions; pass with a window, direct or forward |
| Codex CLI (run) | idle: `codex queue`, 5 to 12 s, as a new turn; during a turn or `--fyi`: hook context at the next tool call or stop | wake: sees it as a prompt in their own name, raw frame and all; FYI and mid-turn: only the model | from a terminal only; inside Codex it costs a turn | yes, through Codex's app-server; whole messages only, 4 to 5 s after the first piece existed (proven) | suggestions sent with `:send`; pass, direct, 0.36 s into Codex (proven); approvals answered from the view |
| Codex desktop app | not known (docs unreachable) | not known | not known | not known | not known |
| Antigravity CLI (run) | at the person's next prompt (`PreInvocation`); when a turn runs, at its next model call or natural stop; idle: waits | person sees it in full, before the answer | from a terminal only | metadata and tool calls only (no prompts, no replies, seen) | forward mode only: the host copies `huddle turn` output by hand; `!` does not reach the model (proven) |
| Antigravity App | sidecar `agentapi send-message`, idle wake (doc, unverified) | not known | not known | not with Huddle; Remote Control is the owner's own, through Google | not with Huddle |
| Claude desktop app | Claude Code's inbox surface for desktop sessions (doc) | not known | not known | no (no status line, Huddle's live view is a terminal and the page) | not known |
| Cursor | `postToolUse` context, `stop` follow-up; idle waits (unverified) | only the agent for tool context (unverified) | from a terminal only | no | no (forward mode refused) |
| Gemini CLI | `BeforeAgent`/`AfterTool` context; idle waits for the next prompt (doc) | only the agent (context) (doc) | from a terminal only | no | no (forward mode refused) |
| Copilot CLI | `postToolUse` context, `agentStop` block (doc) | only the agent (doc) | from a terminal only | no | no |
| opencode | plugin `promptAsync` at the next idle poll (doc types) | as a prompt (doc types) | from a terminal only | no; its event stream has pieces (doc types) | direct mode exists (unverified) |

## 5. Faults seen in Huddle while doing this

1. The guest's view of a Codex session says "Claude" three times ("may forward it to Claude", "you see everything
   Claude does", "[reply] Claude in alice/web-codex") and prints each reply twice.
2. The guest is shown "Type your own prompts in your Codex terminal", which is for the host.
3. Earlier turns label a teammate's Huddle message as the host's prompt ("[earlier] alice: <huddle-message
   from="bob/terminal...").
4. The live permission line leaves out Codex's own reason for asking.
5. `:allow` in the live view answered with no window, while `huddle live --help` says `allow` shows a window to
   confirm in.
6. Mail that does not start a turn in Codex (FYI, or during a turn) is never shown to the person.
7. A Codex agent changed the host's file on a teammate's message without asking the host.
8. `huddle live` on a Codex without its app-server daemon refuses without saying how to start one.
9. Antigravity: `! huddle turn CODE` is shown to the person only, yet the guest is told "bob forwarded your suggestion
   into the session".
10. Antigravity: a watch-full guest sees no prompts and no replies of a hosted session, only tool calls.
11. `huddle send` to an idle Antigravity says "it sees it at its next tool call or when its turn ends"; it waits for
    the person's next prompt.
12. A message to a person's terminal (`bob/terminal`) is seen only while `huddle listen` runs; nothing else tells the
    person someone waits for them.
13. A guest cannot ask for the wheel; only the host can pass it.
14. `huddle digest` called a session still open in Codex "ended" (after Codex was restarted with `resume`).

## 6. Clean-up

Stopped what this part started: the tmux server, both Huddle daemons, alice's Codex app-server daemon (and its
leftover `pid-update-loop` process), bob's Antigravity shared server. Deleted both people's homes with the sign-in
copies. Kept: the captured screens and the watcher logs under `$SCRATCH/collab/run/`,
the three trial programs, and the downloaded documentation under `$SCRATCH/collab/docs/`.
