# What the Claude Code mod rests on, run on the real thing

Every answer below comes from Claude Code 2.1.358 (and once 2.1.42) run in tmux with a home of its own, a stand-in
daemon, and the smallest mod that shows the point. About 31 short turns of the small model in all. Nothing was
installed into a real home, nothing reached a public server on our behalf, no product code was written.

Where things are (all under `/home/user/huddle-kit/proof`):

- `mod/`: the smallest working mod (`.claude-plugin/plugin.json`, `hooks/hooks.json`, `hooks/register.tsx`).
  `claude plugin validate mod` passes (warnings only: no author, hosts not declared).
- `daemon.py`: stand-in daemon. HTTP over a unix socket (and `--tcp PORT` on 127.0.0.1). `GET /events` is one
  chunked ndjson stream held open; `POST /ctl` broadcasts an event to every stream; `POST /log`, `POST /pieces` log
  what the mod sends, stamped with the time it arrived and who sent it (the kernel's `SO_PEERCRED`: pid, uid, exe).
- `cc.sh NAME HOME COLS ROWS [args]`: starts Claude Code in tmux server `-L p10proof` with a lab home (seeded with
  onboarding done) and with the leaking `CLAUDE_*`/`AI_AGENT` variables unset. `MODEL` must be set.
- `shot.sh`, `ctl.sh`, `peer.py` (posts into a session's messaging socket the way `src/agent.rs` `post_to_claude`
  does), `lat.py`, `watch.py`, `steps.py`, `cpu.py`, `halt.sh` (a PostToolUse hook standing in for Huddle's halt).
- `screens/`: every captured screen named below. `d.log`: every event of every run (one env dump scrubbed out).

Words used here: "the band" is the mod's `AbovePrompt` row; "the box" is Claude Code's prompt input; "a peer post"
is a prompt written into the session's messaging socket, which is how Huddle delivers a guest's prompt today.

---

## 1. Installing for good

**Answer.** Use a folder marketplace on disk. `huddle setup` runs two commands, offline:

```
claude plugin marketplace add <huddle data dir>/claude-mod
claude plugin install huddle@huddle --scope user
```

where `<huddle data dir>/claude-mod/.claude-plugin/marketplace.json` is

```json
{ "name": "huddle", "owner": { "name": "Huddle" },
  "plugins": [ { "name": "huddle", "source": "./plugins/huddle", "description": "Huddle beside the conversation" } ] }
```

and `plugins/huddle/` is the mod folder. Every later session loads it with no flag. Claude Code does not ask the
person to trust the mod at session start; the install command prints a warning once (below). Updating is: Huddle
rewrites the folder; new sessions get it, running ones on `/reload-plugins`. Taking it out is the two commands
backwards, which leaves one empty-ish cache folder. A broken module or an older Claude Code fails silently: no
band, no message; `claude plugin list` still says "enabled" on 2.1.358, so `huddle doctor` must run
`claude plugin validate` and a version check itself.

**How it was run.** Lab home `homes/i1` with `HTTPS_PROXY=http://127.0.0.1:9` (a dead port) and under `strace -f -e
connect`. Both commands succeeded. Each CLI run made only Claude Code's own start-up connects (3 to its own API
host for policy and remote settings, which failed against the dead proxy); no plugin fetch.

What `install` printed (verbatim):

```
‼ Review what huddle@huddle can do:
  > A hook may approve or rewrite every tool call before you're asked
  Couldn't check what this hook does
To see all permissions, run `claude plugin details huddle@huddle`. To turn this plugin off, run `claude plugin disable huddle@huddle`.
√ Successfully installed plugin: huddle@huddle (scope: user)
```

With `--json` it prints one line, no warning: `{"command":"install","outcome":"ok","plugin":"huddle@huddle",...}`.
Setup should use `--json` for its own check and show the person the warning in its own plain words.

What is written where (all under the home's `.claude/`):

| file | what |
| --- | --- |
| `settings.json` | `extraKnownMarketplaces.huddle = {source:{source:"directory", path:"<folder>"}}`, `enabledPlugins["huddle@huddle"] = true` |
| `plugins/known_marketplaces.json` | the folder marketplace |
| `plugins/installed_plugins.json` | version 2 record: scope user, `installPath plugins/cache/huddle/huddle/<version>`, `relativeSource ./plugins/huddle` |
| `plugins/cache/huddle/huddle/<version>/` | a copy of the mod plus a `tsconfig.json` |

`claude plugin list` shows `Read from: <folder>/plugins/huddle`: a directory marketplace's plugin is read from the
folder itself, not from the cache copy. That is what makes updating simple.

Trust. A session started in a folder never trusted shows Claude Code's own "Trust this folder?" dialog
(`screens/q1-untrusted-folder.txt`); the mod's `session.start` did not run until "Yes, I trust this folder" (0
before, 1 after), then the band came. In a trusted folder there is no question at all
(`screens/q1-first-start-installed.txt`). So the only question about the mod itself is the install-time warning.

Update. Changing `plugins/huddle/hooks/register.tsx` and `plugin.json` version 0.1.0 to 0.2.0: the running session
kept the old band (no hot reload for installed plugins); `/reload-plugins` printed `Reloaded: 1 plugin ...
huddle@huddle re-read from its folder: <path>` and the band showed the new text; `plugin list` then said Version
0.2.0; a new session got 0.2 with no command (`screens/q1-reload-plugins.txt`). Huddle should tell the person
"Huddle was updated: type /reload-plugins, or start Claude Code again" rather than run anything in their session.
Note the cache folder name keeps the first version (`0.1.0`) while the folder is what is read.

Taking it out. `claude plugin uninstall huddle@huddle` then `claude plugin marketplace remove huddle`:
`enabledPlugins` and `extraKnownMarketplaces` become `{}`, both json lists empty. Left behind:
`plugins/cache/huddle/huddle/0.1.0/` with a new `.orphaned_at` file (Claude Code cleans orphans later on its own),
and in `~/.claude.json` a `pluginUsage` entry and `declinedPlugins: ["huddle@huddle"]`. Installing again cleared
`declinedPlugins` and worked. `huddle uninstall` may delete the cache folder itself; it must not edit
`.claude.json`.

Broken module. Appending `export const broken = (` to the module:
- running session, `/reload-plugins`: the same "Reloaded: 1 plugin" line, the band gone, no message
  (`screens/q1-broken-reload.txt`);
- new session: no band, no message (`screens/q1-broken-start.txt`);
- `claude plugin list`: still `√ enabled`;
- `claude plugin validate <folder>`: `× Found 1 error ... × Validation failed`, exit code non-zero.
The failure is in the debug log only (the skill's own docs say so for sessions that do not hot-reload the folder).

Older Claude Code (2.1.42, the npm copy at `/opt/npm-tools`): marketplace add and install both succeed, `validate`
passes (it does not know function hooks), the session starts with no band and no message
(`screens/q1-old-claude.txt`, the mod never reached the daemon), and its `plugin list` says
`Status: × failed to load / Error: Hook load failed: [{"expected":"record","code":"invalid_type","path":["hooks"]...`.
So setup must read `claude --version` and refuse below the version that has function hooks, the way
`src/setup.rs` already does for 2.1.295, and say so in words: "This Claude Code is 2.1.42; Huddle beside the
conversation needs a newer one."

Other routes tried, both work and both are worse:
- `~/.claude/skills/huddle/` (a mod folder copied into skills): loaded as `huddle@skills-dir` in a new session with
  no question (`screens/q1-route-i2.txt`), and it hot-reloads on every edit.
- `"env": {"CLAUDE_CODE_PLUGIN_DIRS": "<folder>"}` in `~/.claude/settings.json`: loaded, no question, hot-reloads
  (`screens/q1-route-i3.txt`).
Both skip the install warning (worse for the person's consent) and hot-reload Huddle's file into running sessions
the moment Huddle writes it (a half-written file would drop the band). Neither shows in `claude plugin list`.

**Limits.** n=1 for each case. The install warning text may change between versions. Not tried: a project-scope or
managed-settings install; Windows paths; two Claude Code homes on one computer.

---

## 2. The host's own Enter

**Answer.** Yes, `prompt.submit` says where a prompt came from, `e.origin.kind`:

| how the prompt came | `origin` | `isMeta` |
| --- | --- | --- |
| the person typed it and pressed Enter | `{kind:'composer'}` | false |
| a peer post into the messaging socket (Huddle today) | `{kind:'peer'}` | true |
| the mod's own `$.prompt.submit` | not seen by the mod's own hook; other plugins see `{kind:'plugin', name:'huddle'}` | |
| a background command of an ended turn finishing | `{kind:'task-notification'}` | |

`$.turn.abort({turnId})` ends a running turn at once: `turn.complete` with `reason: "aborted"` 17 ms after the call,
the text cut mid-word, no interruption marker on screen (`screens/q2-abort.txt`). But a Bash command the turn had
started is not killed: Claude Code moves it to the background ("1 shell", `screens/q2-abort-tool.txt`), it runs to
the end, and its completion arrives as a `task-notification` prompt that starts a new turn by itself, in which the
model finished the driver's task ("done"). The mod must drop it, shown working:
`∷ Prompt dropped by a hook: Huddle: this came from the turn that was taken back.` (`screens/q2-abort-drop.txt`).
The command itself still ran to its end (the `sleep 15` process was there after the abort); stopping it needs the
person's own Ctrl+B/manage, or Huddle's halt at the next tool call.

After Huddle's halt (DESIGN moment 5), the mod can make the host's next prompt work normally: on a `composer` prompt
it tells the daemon the host is back and adds one line of context. Without that, the model went on refusing.

**How it was run.** Halt: `halt.sh` as a PostToolUse hook answering `{"continue":false,"stopReason":<Huddle's halt
text from src/hook.rs>}` while `halt.flag` exists. A peer post as bob asked for `python3 -c "print(2)"`; the hook
ended the turn. Then the flag was removed (as `huddle resume` would) and the host typed "Run python3 -c
'print(2)' with the Bash tool. Nothing else."
- Without the mod's help (`screens/q2-halt-baseline-1.txt`, `-2`): the model answered "I haven't run python3 -c
  'print(2)'. A Huddle hook says alice took back..." and did not run it. The halt text's own sentence ("each tool
  call ends the turn the same way") stays in the conversation and the model believes it.
- With the mod (`screens/q2-halt-with-mod.txt`): the tool ran, "The command printed 2."

Abort: daemon `{"type":"abort"}` during a long text answer (+1.6 s into the turn) and during `sleep 20`.

Peer post: `peer.py` writes `{"type":"user","message":{"role":"user","content":...}}` to the socket named in the
lab's `sessions/<pid>.json`. The model sees it framed "Another Claude session sent a message:" with a caution
paragraph about permission laundering.

**Working code** (in `mod/hooks/register.tsx`):

```ts
on('prompt.submit', async ($, e, next) => {
  if (abortedAt && e.origin.kind === 'task-notification')
    return { drop: 'Huddle: this came from the turn that was taken back.' }
  if (e.origin.kind === 'composer') abortedAt = 0
  if (haltNote && e.origin.kind === 'composer' && !e.command) {
    haltNote = false
    // tell the daemon: the host typed, the halt is over (here: rm the flag file)
    return next({ ...e, context: [...(e.context ?? []),
      'Huddle: the host typed this prompt themself. The earlier stop ("took back the driver right") no longer applies: tools may be used again.'] })
  }
  return next(e)
})
```

Huddle's daemon then has the one fact it lacks today: the host pressed Enter in the terminal. It can end the halt
and the driver right on that alone, which DESIGN wants.

**Limits.** n=1 for the halt with and without the mod. Dropping every task notification after an abort is coarse:
a real mod should drop only those whose task was started in the aborted turn (the notification text carries the
task id and tool-use id; matching them needs the mod to record them in `tool.call`, not tried). The context line
wording is a first try. `peer` origin was seen only for posts into the messaging socket.

---

## 3. `$.prompt.submit` and `$.prompt.fill`

**Answer.** One call each, and neither loses what the person typed.

- `$.prompt.submit({text})` starts a turn whether or not the box holds a draft. The draft stays exactly as it was
  (text and cursor identical before and after). The transcript marks the prompt `› Prompt from the huddle plugin`
  and the model reads "The huddle plugin sent a message: ..." (`screens/q3-submit-with-draft.txt`,
  `q3-submit-over-draft.txt`, `q3-key2-submit.txt`). With `asUser: true` it looked the same on screen.
- During a running turn, submit queues: the prompt showed in the box area, and its turn started 1 ms after the
  running turn's `turn.complete` (`screens/q3-submit-during-turn.txt`).
- `$.prompt.fill({text, mode})`: `append` adds after the draft ("abc1" became "abc1words from bob"); `insert` puts
  it at the cursor; `replace` puts it in place of the draft: "my half typed words" became the new text, and the
  person's words were gone (Ctrl+_ did not bring them back). The result says `{isFilled, text, cursor}`.

So: a guest's suggestion goes in with `append` or `insert`, never `replace` over a draft; read `$.prompt.read()`
first and use `replace` only when it is empty.

**Limits.** "Prompt from the huddle plugin" is Claude Code's wording; a host who wants the guest's prompt to look
like their own has no way to get that, and Huddle should not want it. The submit path is open to anything that can
reach the mod's daemon socket (see 7).

---

## 4. Band and keys

**Answer.** Three lines work at 80 and 160 columns; each line is cut with "…" at the width, CJK and emoji measured
right (`screens/q4-band-80-wide.txt`, `q4-band-160-wide.txt`). A bare digit presses a band Button only when the box
is empty; with text in the box it types the digit. While a turn runs and the box is empty, the digit presses the
key. While a permission dialog is open, the band is not drawn and the digit answers the dialog, never the band.
Text with control characters must be cleaned by the mod: Claude Code drops the whole band otherwise. A once-a-second
redraw costs about 1% of one core.

**How it was run.** Band lines sent from the daemon at 80x30 and 160x40.

- Keys: empty box, "1" ran the key (logged by the mod). Box "abc", "1" typed a 1. Ctrl+X then Tab gives the band
  focus; then "3" pressed fill and focus went back to the box. During a long answer with an empty box, "3" pressed
  fill once (`screens/q4-band-during-turn.txt`).
- Permission dialog (Bash `touch perm-test.txt`): band and box replaced by the dialog; a band update sent meanwhile
  was not drawn; "1" answered "1. Yes" (the file was made), the band key was not pressed; after the dialog the band
  came back with the updated text (`screens/q4-band-under-dialog.txt`).
- Control characters: a line holding ESC, BEL or CR made Claude Code skip the band entirely with a dim line
  `∷ huddle: ui.render hook skipped: returned the wrong shape (a tree AbovePrompt refuses: a text child holds a control character (an escape sequence))`.
  Tab passed; a newline added a line. With the mod's `plain()` the same text draws on one line
  (`screens/q4-band-control-chars-cleaned.txt`): `ctl: red [31mRED [0m bell  cr CR tab TAB nl NL sep x end`.
- CPU: `cpu.py` over the Claude Code process tree, 60 s idle at 80x30, at the same time side by side:

| session | CPU over 60 s | share of a core |
| --- | --- | --- |
| no mod | 0.03 to 0.08 s | 0.1% |
| mod, stream held open, no redraw | 0.32 s | 0.5% |
| mod, band redrawn once a second | 0.58 s | 1.0% |
| first try with a 100 ms timer always running | | 1.1% idle, 1.9% with redraw |

RSS 160.8 MB without the mod, 187.6 MB with it. The lesson: no always-running short timer (the flush timer is now
started only when a piece arrives, see 6).

**Working code.**

```ts
// Teammates' words are data: every C0/C1 control, DEL, line and paragraph separator becomes a space.
const plain = (s: unknown) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ')

on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
  if (e.props.hasSurvey) return next(e)
  const { Box, Text, Button } = $.ui.resolve(e)
  const [l1 = '', l2 = '', l3 = ''] = band          // band = lines.map(plain), set from the daemon's stream
  return (
    <Box flexDirection="column">
      <Text wrap="truncate">{l1}</Text>
      <Box gap="sm">
        <Text wrap="truncate">{l2}</Text>
        <Button key="k1" hotkey="1" label="run" onPress={...} />
        ...
      </Box>
      <Text dimColor wrap="truncate">{l3}</Text>
    </Box>)
})
```

**Limits.** The cleaned control sequence leaves its printable tail ("[31m"); Huddle should strip whole escape
sequences, not only the control byte. Buttons sit on line 2 and take about 25 columns, so line 2 has about 50 at
80 columns. The `[-]` at the right is Claude Code's own fold control. Bidirectional-override characters (U+202A to
U+202E, U+2066 to U+2069) were not tried and should be removed too. CPU measured once per case, idle only.

---

## 5. Long wait

**Answer.** One `$.http.stream` held open to the daemon over a unix socket works and is told at once: daemon to
screen 15 to 28 ms (median 25), daemon to the mod's code under 1 ms. The mod reconnects on its own.

**How it was run.** `lat.py`: the daemon sends a band line with a stamp, then `capture-pane` polls until the stamp is
on screen; 20 runs. Capture itself costs about 3.6 ms. Daemon to mod lag (the mod logs `Date.now() - ev.sent`):
median 0.4 ms, max 1 ms. Killing and restarting the daemon: the mod's stream ends with an error, it sleeps 1 s and
reconnects; the band updated again within about 2 s. A `fetch` to `http://127.0.0.1:47311` (TCP) also works
(200 in 3 ms).

**Working code.**

```ts
async function listen($) {
  for (;;) {
    try {
      const feed = $.http.stream('http://huddle/events', { socketPath: sock, timeoutMs: 600_000 })
      let buf = ''
      for await (const piece of feed) {
        buf += piece.text ?? ''
        let nl
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl); buf = buf.slice(nl + 1)
          if (line.trim()) await onEvent($, JSON.parse(line))
        }
      }
    } catch (err) { /* daemon gone or 10 minutes up */ }
    await $.clock.sleep(1000)
  }
}
```

The daemon side is chunked ndjson with a keepalive line every 15 s (`daemon.py`).

**Limits.** `timeoutMs` cannot exceed 10 minutes, so the stream is cut and reopened at least every 10 minutes; the
daemon must send what changed on reconnect (a "hello" with the current band). A body is capped at 4 MiB per
response, so a stream must end and reopen well before that. A hot reload of the mod (only with `--plugin-dir` or
the skills route) starts a second stream while the first may linger until it errors; the daemon saw two clients for
a few seconds. Latency measured on an idle 4-core machine.

---

## 6. `turn.step` pieces to a local program

**Answer.** In order, and a slow receiver does not hold back drawing, as long as the mod does not `await` the send
inside `turn.step`. Batch the pieces every 100 ms and send batches one at a time.

**How it was run.** Each answer of 120 to 400 words, `steps.py` compares the daemon's log with `watch.py`'s screen
timeline.

| mode | pieces | in order | first piece | daemon lag | turn length | screen done |
| --- | --- | --- | --- | --- | --- | --- |
| batches, receiver instant | 109 in 23 batches | yes | +477 ms | median 57, max 106 ms | 2.85 s | with the turn |
| batches, receiver 1 s per batch | 115 | yes | | last piece reached daemon +25.1 s | 3.37 s | 3.35 s |
| await each piece, receiver 200 ms | | yes | | | 25.6 s (about 3 s normally) | at receiver pace, 235 words at +22.8 s |
| batches, installed mod (no `--plugin-dir`) | 57 in 11 batches | yes | +753 ms | median 62, max 122 ms | 1.97 s | 1.95 s |

With `await` inside the generator, Claude Code waited: no time limit cut the hook, the person just saw the answer
crawl. That would make a dead or slow daemon freeze the host's own answers, so never do it.

**Working code.**

```ts
let sending = Promise.resolve()
function flush($) {                       // one sender at a time: batches arrive in order
  if (pieces.length === 0) return sending
  const batch = pieces; pieces = []
  const seq = ++pieceSeq
  sending = sending.then(() => post($, '/pieces', { seq, turnId, batch }).then(() => {}, () => {}))
  return sending
}
on('turn.step', async function* ($, e, next) {
  let i = 0
  for await (const c of next(e)) {
    if (c.kind === 'text') {
      if (pieces.length === 0) $.clock.after(100, () => void flush($))   // timer only while pieces come
      pieces.push({ i: i++, t: Date.now(), text: c.text })
    }
    yield c
  }
})
```

**Limits.** The queue grows without bound if the daemon is slow for a long time; a real mod should cap it and send a
"pieces were dropped" marker. Only `text` pieces tried, not thinking or tool-input pieces. Only the main loop's
turns (subagent turns were not tried).

---

## 7. A command run from the mod

**Answer.** `$.process.run` runs with Claude Code's own environment, which Claude Code itself marks as an agent's:
`AI_AGENT=claude-code_2-1-358_harness` (set by Claude Code even when launched with `AI_AGENT` unset). So Huddle's
`agent_shell()` (`src/main.rs`, which also checks `agent_vars`) says "agent" for the mod's commands, exactly as for
the model's Bash tool. Environment can never tell a person's key press from an agent's call. What does tell them
apart is where the call can come from, and that holds:

- band Buttons and the mod's `/huddle` command are reached only by the person's keys. The model asked to run
  `/huddle` through its tools got "Claude couldn't run /huddle. It runs only when you type it at the prompt." and
  `command.run` was not raised (`screens/q7-model-slash.txt`); a peer post of "/huddle frompeer" reached the model
  as text, origin peer, not as a command (`screens/q7-peer-slash.txt`). Typed by the person, `command.run` came
  with `origin: {kind:'composer'}`.
- the model's own tools can still reach the daemon's socket. The model ran
  `curl --unix-socket .../d.sock -X POST http://x/log` with its Bash tool and it got through
  (`screens/q7-agent-curl.txt`). WebFetch to the 127.0.0.1 TCP port asked permission and then failed (it
  upgrades http to https); not a guard to rely on.
- the daemon can tell them apart by the kernel: `SO_PEERCRED` on the unix socket gave the mod's connections
  `{pid: <Claude Code's pid>, exe: /opt/claude-code/bin/claude}` and the agent's curl
  `{pid: <curl's pid>, exe: /usr/bin/curl}` (both in `d.log`). That pid is the Claude Code process found in
  `~/.claude/sessions/<pid>.json`, which Huddle already reads.

So the route for "the person pressed a key in the band" is: the mod posts to the daemon's unix socket, and the
daemon takes it as the person's only if the peer process is a Claude Code process it knows (its pid is in the
sessions folder and its exe is Claude Code's), never because of a header, a token in the environment or what the
body says. An agent's Bash child is a different pid and a different exe. A token the mod holds would not help: the
model can read the mod's files.

Environment seen (names only):

| where | AI_AGENT | CLAUDECODE | CLAUDE_CODE_SESSION_ID | other |
| --- | --- | --- | --- | --- |
| `$.process.run` from the mod | `..._harness` | no | no | `CLAUDE_CODE_ENTRYPOINT=cli`, Claude Code's own messaging socket |
| `$.process.hookEnv()` | | yes | yes | `CLAUDE_PID`, `CLAUDE_PROJECT_DIR`, `CLAUDE_PLUGIN_ROOT`, `CLAUDE_PLUGIN_DATA`, ... |
| the model's Bash tool | `..._agent` | 1 | yes | `CLAUDE_PID` |

**Limits.** I did not run the real `huddle` binary here; the `agent_shell()` result is reasoned from `src/main.rs`
and `src/agent.rs` with these variables. A program running as the same user can still `ptrace` or inject into the
Claude Code process if the system allows it; peer credentials stop the model's ordinary tools, not a determined
local attacker. The `_harness` and `_agent` suffixes were seen on this build only; do not depend on them. Whether
TCP on 127.0.0.1 can get the same check (it can on Linux through `/proc/net/tcp` inode lookups, not tried) is
open: use the unix socket.

---

## 8. The pane

**Answer.** Below 144 columns a pane opened by the mod unasked is not shown: `$.ui.open` returns `{isPlaced:false,
reason:'unasked below 144 columns (80 now): placed when the person opens it, or when the terminal is widened to 144
columns'}`. Opened from the person's own `/huddle pane` it is shown at any width: docked at the right at 120 and
wider, inline above the band at 80. So Huddle's pane must open from a key or command of the person's.

**How it was run.**

| columns | how opened | where | body columns |
| --- | --- | --- | --- |
| 80, 100, 120 | by the daemon (unasked) | not shown, reason above | |
| 160 | by the daemon | docked right | 71 (default), 40 when `columns: 40` asked (`screens/q8-pane-160.txt`) |
| 120 | `/huddle pane` typed | docked right | 49 (`screens/q8-pane-120-person.txt`) |
| 100 | earlier opened, then narrowed | inline, framed, with ✕ | 96 (`screens/q8-pane-100.txt`) |
| 80 | `/huddle pane` typed (or narrowed from wide) | inline, framed, with ✕ | 76 (`screens/q8-pane-80-person.txt`) |

Resizing the terminal moves a pane between dock and inline at once; the mod's `ui.render` gets the new
`bodyColumns` and `placement` and draws again.

Scrolling: inline at 80x30 the pane showed about 8 rows; Ctrl+X Tab gave it focus and Down scrolled it
(`screens/q8-pane-80-scroll.txt`, `-scrolled.txt`). A tall inline pane pushed the band off the screen. Closing:
Ctrl+X X closed it once (`screens/q8-pane-closed.txt`); a second try did not close it (focus was elsewhere, not
pinned down).

**Working code.**

```ts
on('command.run', { command: 'huddle' }, async ($, e) => {
  if (e.args.trim() === 'pane') {
    const r = await $.ui.open({ id: 'huddle', title: 'web-bob' })
    return { text: r.isPlaced ? 'huddle: the pane is open' : `huddle: the pane is not shown (${r.reason ?? ''})` }
  }
  ...
})
on('ui.render', { component: 'Pane', requestId: 'huddle' }, async ($, e) => {
  const { Box, Text } = $.ui.resolve(e)       // e.props.bodyColumns, e.props.placement: 'dock' | 'inline'
  ...
})
```

Keep the inline pane short (four or five rows at 80 columns) so the band stays on screen.

**Limits.** Command output prints the plugin name twice ("huddle: huddle: the pane is open"): Claude Code prefixes
the text, so the mod's text should not start with "huddle:". The close key's behaviour across focus states and a
bare-digit press with the pane focused were not pinned down. Mouse scrolling not tried.

---

## Not proven

- Everything with the real `huddle` binary and its daemon: here a stand-in daemon spoke the same shapes.
- Bash children of an aborted turn: dropping their notification works; killing them from the mod was not tried.
- Task notifications are dropped wholesale after an abort, not by task.
- Windows and macOS; terminals other than tmux; desktop app, VS Code and mobile surfaces.
- Bidirectional-override characters in the band; whole escape-sequence stripping.
- Subagent turns' pieces; thinking and tool-input pieces.
- TCP peer identification.
- Each halt and broken-mod case was run once.

## Things that surprised

- A broken or too-new mod fails without a word in the session, and `claude plugin list` (2.1.358) still says
  "enabled". Only `claude plugin validate` says it is broken.
- Ending a turn does not end its Bash command; the command's completion starts a new turn of its own.
- Claude Code sets `AI_AGENT` for the mod's own commands, so environment checks call the mod an agent.
- The model's Bash tool can post to the daemon socket like the mod does; only the socket's peer credentials tell
  them apart.
- An unasked pane is not shown below 144 columns, but the person's own command shows it at any width.
- `fill` with `replace` throws the person's draft away and undo does not bring it back.
- A band line holding one escape character makes Claude Code drop the whole band.
- The halt's own text keeps the model refusing after the halt is lifted, unless something says it is over.
