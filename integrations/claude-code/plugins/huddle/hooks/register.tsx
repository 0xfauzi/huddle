import type { Register } from 'claude-code'

// Huddle beside the conversation (docs/claude-code-addon.md). Huddle's setup writes this file with the two values
// below filled in; nothing else in it changes per computer.
//
// One stream is held open to this computer's Huddle on its local socket; Huddle says what the band shows, which keys it
// has and what each does. Every key and command goes back to Huddle on the same socket, and Huddle takes it as the
// person's only because the process asking is this Claude Code (the kernel's peer credentials), not a program an agent
// started. Nothing here reaches the model: commands answer for the person alone, `>` prompts are dropped before they
// enter, and the band is drawn by Claude Code, outside the conversation.

const SOCKET = '@SOCKET@'
const VERSION = '@VERSION@'

type Key = { key: string; label: string; path: string; body: unknown }
type Band = {
  lines?: string[]
  keys?: Key[]
  session?: string | null
  looking?: { session: string; label: string; host: string } | null
  writes_to?: string | null
  version?: string
  pane?: { title: string; rows: { who: string; text: string; dim?: boolean }[] } | null
}

let band: Band = {}
let reached = false
let said = ''
let saidAt = 0
let sessionId = ''
let streaming = false
let wrote = 0
let writingOn = ''
let paneOpen = false

// Teammates' words are data: every control character, the line and paragraph separators and the bidirectional
// overrides become a space (Claude Code drops the whole band otherwise), and a terminal's escape sequences go whole.
const plain = (s: unknown) =>
  String(s ?? '')
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, ' ')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')

// An answer of several lines (the record): each line plain, the lines kept.
const lines = (s: unknown) => String(s ?? '').split('\n').map(plain).join('\n')

// The terminal's width where Claude Code says it; 80 where it does not.
const columns = () => {
  try {
    return Number((globalThis as any).process?.stdout?.columns) || 80
  } catch {
    return 80
  }
}

async function post($: any, path: string, body: unknown): Promise<any> {
  try {
    const r = await $.http.fetch(`http://huddle${path}`, {
      method: 'POST',
      socketPath: SOCKET,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      timeoutMs: 15_000,
    })
    const text = typeof r.text === 'function' ? await r.text() : (r.body ?? r.text ?? '')
    return JSON.parse(String(text))
  } catch (e) {
    return { ok: false, words: reached ? 'Huddle did not answer: try again in a moment.' : 'Huddle is not running on this computer.' }
  }
}

function say($: any, words: string) {
  said = plain(words)
  saidAt = Date.now()
  $.ui.invalidate('ui.render')
  // What was said stays on the band a while, then goes by itself (one timer, only after something was said).
  $.clock.after(20_000, () => {
    if (Date.now() - saidAt >= 19_000) {
      said = ''
      $.ui.invalidate('ui.render')
    }
  })
}

// What Huddle answered: words for the person, and perhaps text for the prompt box, a prompt to send, the pane.
async function answered($: any, a: any) {
  if (a?.fill) {
    const box = await $.prompt.read().catch(() => ({ text: '' }))
    // Never in place of what the person is writing: added after it.
    await $.prompt.fill({ text: (box?.text ? ' ' : '') + String(a.fill), mode: box?.text ? 'append' : 'replace' })
  }
  if (a?.submit) await $.prompt.submit({ text: String(a.submit) }).catch(() => {})
  if (a?.pane === 'open') await openPane($)
  if (a?.pane === 'close') paneOpen = false
  if (a?.words && !a?.quiet) say($, a.words)
  return a
}

async function openPane($: any) {
  const r = await $.ui.open({ id: 'huddle', title: band.pane?.title ?? 'Huddle' }).catch(() => null)
  paneOpen = !!r?.isPlaced
  return r
}

async function listen($: any) {
  if (streaming) return
  streaming = true
  for (;;) {
    try {
      const q = `session=${encodeURIComponent(sessionId)}&addon=${encodeURIComponent(VERSION)}`
      const feed = $.http.stream(`http://huddle/band?follow=1&${q}`, { socketPath: SOCKET, timeoutMs: 600_000 })
      let buf = ''
      for await (const piece of feed) {
        buf += (piece as any).text ?? ''
        let nl
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl)
          buf = buf.slice(nl + 1)
          if (!line.trim()) continue
          const v = JSON.parse(line)
          // A Huddle without the band's route answers no band: then nothing is drawn.
          if (v.k !== 'band') continue
          reached = true
          // What a command said goes once the band moves on (the window answered, the knock seen).
          if (said && Date.now() - saidAt > 1000 && JSON.stringify(v.lines) !== JSON.stringify(band.lines)) said = ''
          band = v
          $.ui.invalidate('ui.render')
        }
      }
    } catch {
      // Huddle stopped, restarted or ten minutes are up: say so if it is gone, and come back.
    }
    if (reached) {
      band = { lines: ['Huddle is not answering on this computer. The band comes back when it runs again.'] }
      reached = false
      $.ui.invalidate('ui.render')
    }
    await $.clock.sleep(2000)
  }
}

// The mark that someone writes, never the words: on while the box holds text for a shared session, at most once a
// second, off when it empties.
function marking($: any, text: string) {
  const to = text.startsWith('>') ? band.looking?.session : band.writes_to
  const now = Date.now()
  if (!text.trim() || !to) {
    if (writingOn) {
      void post($, '/act', { act: 'writing', session: writingOn, on: false })
      writingOn = ''
    }
    return
  }
  if (writingOn === to && now - wrote < 1000) return
  wrote = now
  writingOn = to
  void post($, '/act', { act: 'writing', session: to, on: true })
}

const COMMANDS: [string, string, string][] = [
  ['knock', 'Ask a teammate to come and look at this session', 'NAME what it is about'],
  ['look', "Look at a teammate's session beside yours", 'NAME, or stop'],
  ['tell', 'Write to a teammate (a person, never an agent)', 'NAME words'],
  ['answer', 'Answer what waits for you', 'look, later, not now, or words'],
  ['huddle', 'Huddle: share this session, the pane, what each key does', 'share NAME, pane, help'],
  ['quiet', 'Write without teammates seeing that you write', 'off to stop'],
  ['together', 'Let teammates see your words as you write', 'off to stop'],
  ['point', 'Point at a line or a step of the session you look at', 'FILE:LINE note'],
  ['drive', 'Ask for the wheel, or let someone drive', 'NAME, NAME TURNS, withdraw'],
  ['back', 'Take the wheel back, or give it back', 'send, to send what you wrote too'],
  ['why', 'Say why you took the wheel back', 'words'],
  ['decide', 'Write down what was decided', 'words'],
  ['record', 'What happened in this session, counted', ''],
]

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    sessionId = await $.session.id().catch(() => '')
    for (const [name, description, argumentHint] of COMMANDS)
      await $.command.register({ name, description, ...(argumentHint ? { argumentHint } : {}) }).catch(() => {})
    void listen($)
    return next(e)
  })

  for (const [name] of COMMANDS)
    on('command.run', { command: name }, async ($, e) => {
      sessionId = (await $.session.id().catch(() => sessionId)) || sessionId
      let args = e.args
      // `/back send` sends what is in the prompt box: the add-on reads it, Huddle never sees the box otherwise.
      const sending = name === 'back' && /^\s*send\s*$/.test(String(args ?? ''))
      if (sending) {
        const box = await $.prompt.read().catch(() => ({ text: '' }))
        args = `send ${String(box?.text ?? '')}`
      }
      const r = await post($, '/band/cmd', { cmd: name, args, session: sessionId })
      if (sending && r?.ok) await $.prompt.fill({ text: '', mode: 'replace' }).catch(() => {})
      const a = await answered($, r)
      return { text: lines(a?.words ?? ''), isTextDisplayOnly: true as const }
    })

  on('prompt.edit', async ($, e, next) => {
    const r = await next(e)
    marking($, r.text)
    return r
  })

  // A prompt that starts with > is for the shared session you look at: Huddle takes it, Claude here never sees it.
  on('prompt.submit', async ($, e, next) => {
    if (e.origin.kind !== 'composer' || e.command || !e.text.startsWith('>')) {
      if (e.origin.kind === 'composer') marking($, '')
      return next(e)
    }
    marking($, '')
    const a = await post($, '/band/cmd', { cmd: '>', args: e.text.slice(1).trim(), session: sessionId })
    // What Huddle said is the drop's own line in the transcript; the band says it no second time.
    if (a?.ok) {
      // Taken: the box is emptied, as after any prompt sent.
      $.clock.after(50, () => void $.prompt.fill({ text: '', mode: 'replace' }).catch(() => {}))
    } else {
      // Not taken: the words go back into the box, so nothing typed is lost.
      $.clock.after(50, () => void $.prompt.fill({ text: e.text, mode: 'replace' }).catch(() => {}))
    }
    return { drop: plain(a?.words ?? 'Huddle did not take it.') }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const lines = (band.lines ?? []).map(plain).filter(Boolean)
    if (lines.length === 0 && !said) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    const [l1 = '', l2 = '', ...rest] = lines
    const keys = (band.keys ?? []).slice(0, 3)
    const l3 = said || rest[0] || ''
    // At 80 columns a request's words and its keys do not fit on one line: the keys get a line of their own, so the
    // words are not cut short.
    const keysWidth = keys.reduce((n, k) => n + plain(k.label).length + 6, 0)
    const ownLine = keys.length > 0 && l2.length + keysWidth + 2 > columns()
    const keyButtons = keys.map(k => (
      <Button
        key={`k${k.key}`}
        hotkey={k.key}
        label={`${k.key} ${plain(k.label)}`}
        onPress={async () => {
          const body = { ...(k.body as object), session: sessionId }
          void (await answered($, await post($, k.path, body)))
        }}
      />
    ))
    if (ownLine)
      return (
        <Box flexDirection="column">
          {l1 ? <Text wrap="truncate"><Text color="warning">huddle</Text> {l1.replace(/^huddle · /, '')}</Text> : null}
          {l2 ? <Text bold wrap="wrap">{l2}</Text> : null}
          <Box gap="sm">{keyButtons}</Box>
          {l3 ? <Text dimColor wrap="truncate">{l3}</Text> : null}
        </Box>
      )
    return (
      <Box flexDirection="column">
        {l1 ? <Text wrap="truncate"><Text color="warning">huddle</Text> {l1.replace(/^huddle · /, '')}</Text> : null}
        {l2 || keys.length ? (
          <Box gap="sm">
            <Text bold wrap="truncate">{l2}</Text>
            {keyButtons}
          </Box>
        ) : null}
        {l3 ? <Text dimColor wrap="truncate">{l3}</Text> : null}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: 'huddle' }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const p = band.pane
    if (!p) {
      return (
        <Box flexDirection="column">
          <Text dimColor>You look at no session now. /look NAME looks at a teammate's.</Text>
        </Box>
      )
    }
    const rows = p.rows.slice(e.props.placement === 'inline' ? -4 : -60)
    return (
      <Box flexDirection="column">
        <Text bold wrap="truncate">{plain(p.title)}</Text>
        {rows.map((r, i) => (
          <Text key={`r${i}`} dimColor={!!r.dim} wrap="wrap">
            {r.who ? `${plain(r.who)}  ` : ''}
            {plain(r.text)}
          </Text>
        ))}
      </Box>
    )
  })
}
