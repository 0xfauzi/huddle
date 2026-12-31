# Huddle beside Claude Code's prompt

The add-on (`integrations/claude-code/`) puts Huddle in the terminal where a person works with Claude Code: a band of up
to three lines above the prompt, keys 1, 2 and 3 to answer what it shows, slash commands, and a pane for the session one
looks at. It is carried inside the program; `huddle setup` writes it to disk and installs it.

## What a person sees

- Line 1: who is here (`huddle · bob online`), or the session one looks at and who drives it
  (`You look at web-claude · bob drives`), or who looks at one's own (`alice is looking at web-claude`), and who is
  writing for it.
- Line 2: the one thing that waits, with its keys: a knock (`bob asks you to look at web-claude: why? [1 look]
  [2 in 10 minutes] [3 not now]`), a suggestion for one's own session (`alice suggests: ... [1 put in my prompt]
  [2 send as written] [3 not now]`), a teammate's point (`alice points at retry.py line 11: this return runs after
  the last sleep [1 put in my prompt] [2 open on the page]`, with the line read from the host's own checkout on line
  3), or a message from a teammate (`alice writes: ... [1 yes] [2 later] [3 no]`). The
  keys work only while the prompt is empty, as Claude Code's own do.
- Also on line 2: what one's own Claude wants to ask a teammate (`Your Claude wants to ask alice: ... [1 send] [3 do not
  send]`), and what a teammate's Claude asks you (`bob's Claude asks you, for bob: ... [1 answer] [3 not now]`; 1 puts
  `/answer ` in the box, the words after it are the answer). Where it stands shows on line 3 ("alice answered your
  Claude: ..."). `/answer send` and `/answer do not send` work too.
- Also on line 2, for a guest of a live session: the request that waits for the host (`Claude waits for bob to allow:
  git commit ... [1 tell bob it is fine] [2 tell bob to deny]`). It gives no right: bob still answers. Once said, line 2
  says what you told bob. `/answer fine WORDS` and `/answer deny WORDS` carry a word. With an older Huddle on bob's
  computer there are no keys, and the page says why.
- Line 3: what is under way (one's own point, the knock one sent and where it is, the end of one's own suggestion, the mark one shows),
  "N more wait for you", or "Huddle was updated: type /reload-plugins".
- The pane (`/look`, or answering a knock with look): the session's name, its host and who drives, and one's own
  suggestions with their endings. Claude's steps and words are on Huddle's page; the pane does not carry them yet.

## Commands

`/knock NAME words` asks a teammate to look at the session one is in (Huddle's window asks first, once, on the host's
computer). `/look NAME` or `/look stop`. `/answer` with look, later, not now, on my way, share, or words for a
suggestion or a message. `/tell NAME words`: a message to a person, never to their agent. `/quiet` and `/quiet off`.
`/huddle share NAME`, `/huddle` (the pane), `/huddle help`. A prompt that starts with `>` while one looks at a session is
a suggestion to its host: it is not sent to one's own Claude, and the box is given back if Huddle cannot take it.
`/point FILE:LINE words` points at a line for the others in the session one looks at (or the one shared in place
here); `/point back` takes it back.

The wheel, decisions and the record (src/daemon/bandcmds.rs), each the same act the page has:

- `/drive`, for a guest of a live session: asks the host for the wheel (`You asked bob for the wheel of web-bob.`);
  `/drive withdraw` takes the ask back. In a session the host runs in their own Claude Code there is no ask: the band
  says to ask with `/tell`.
- `/drive NAME`, for the host: Huddle's window first, then NAME drives (they asked) or is offered the wheel (they did
  not); `/drive NAME 3` counts three turns (live sessions). The guest's band shows the offer on line 2: `bob offers you
  the wheel of web-bob. [1 take it] [3 not now]` (`/answer take`, `/answer not now`, `/drive yes`).
- `/back`: the host takes the wheel back at once, no window; the guest who drives gives it back. `/back send`: the host
  takes it back and what is in the prompt box goes in as the host's prompt; the guest who drives sends it as their
  last prompt, then gives the wheel back. A guest who does not drive is told so. `/why WORDS` after a take-back: every
  guest reads it as the host's words (live sessions; elsewhere the band says to use `/tell`).
- `/decide WORDS`: a decision in one's own words, in the live session one is in, as its host or its guest (a guest's
  goes to the host's computer and is written down with the guest's name).
- `/record`: the record of the session one looks at, or one's own, counted, as kept on this computer, in the
  transcript (several lines; the band does not repeat it).
- Which hosted session these mean: the one where a guest drives, else one's own if someone joined it, else the one
  session someone joined, else one's own.

`/together` still answers that a later Huddle does it: on the page, the line over the box does it ("They see your words as you write").

At 80 columns a request's words and its keys do not fit on one line: the keys get a line of their own (the add-on reads
the terminal's width where Claude Code gives it, and counts 80 where it does not).

## How it talks to Huddle

Over the local socket beside the daemon's (`<socket>-together.sock`, mode 600): `GET /band?follow=1&session=...` is held
open and Huddle pushes a new band each time it changes (and a ping every 15 s); the add-on never asks on a timer.
`POST /band/cmd` carries a command or a key. Huddle takes one only when no process the caller was started from is an
agent's (the socket's peer credentials, then each ancestor's environment), so a person's key and an agent's call are
told apart: an agent's is refused in words and logged. Text from people is shown with control characters removed.

While Claude Code runs with the add-on, the session it shows is shared in place: whoever may watch it can join it there,
and it ends when the band does. A suggestion reaches the host's Claude only when the host presses 2 (or takes it into
their prompt and sends it themself); nothing reaches an agent unless a person passes it in.

## Setup, doctor, updates

`huddle setup` writes the add-on as a folder marketplace in Huddle's home and installs it with Claude Code's own
`claude plugin marketplace add` and `claude plugin install huddle@huddle --scope user`, offline. It says in one line
what it adds; in the guided setup one question leaves it out; `huddle setup --without-claude-addon` leaves it out and
keeps it out until `huddle setup` is run without it. `huddle setup --remove` uninstalls it and deletes Huddle's folder
and Claude Code's copy. Huddle never edits Claude Code's own settings files for it.

Claude Code loads a broken module, or runs too old a Claude Code (before 2.1.357), without a word and without the band.
`huddle doctor` says both, and says when the add-on is not this Huddle's. When Huddle is updated, the daemon writes the
add-on again as it starts; running sessions show "type /reload-plugins".

`tests/e2e/mod.py` checks setup, doctor and the socket with a real Claude Code in under a minute. Two people using it
were shown in the lab with real Claude Code 2.1.358.
