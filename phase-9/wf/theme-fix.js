export const meta = {
  name: 'huddle-p9-theme-fix',
  description: 'Bring the real screens back to the agreed prototypes: built against side by side pictures, judged by someone else until they match',
  phases: [{ title: 'Build' }, { title: 'Judge' }],
}
const M = 'MODEL'
const P = '$SCRATCH/p9/par'
const W = { type: 'object', required: ['did', 'saw', 'still_different', 'landed', 'not_done'], properties: { did: { type: 'string' }, saw: { type: 'string' }, still_different: { type: 'array', items: { type: 'string' } }, landed: { type: 'string' }, not_done: { type: 'array', items: { type: 'string' } } } }
const V = { type: 'object', required: ['pass', 'fails', 'looked'], properties: { pass: { type: 'boolean' }, looked: { type: 'array', items: { type: 'string' } }, fails: { type: 'array', items: { type: 'object', required: ['state', 'width', 'prototype', 'real', 'fix'], properties: { state: { type: 'string' }, width: { type: 'string' }, prototype: { type: 'string' }, real: { type: 'string' }, fix: { type: 'string' } } } } } }
const read = `Read first, all of each: ${P}/THEME.md, ${P}/theme/DECISIONS.md, ${P}/BRIEF.md, ${P}/ONE-HAND.md, and in ${P}/theme/PAIRS.md the drift list and the rows of your states. The owner: "The UI needs to be faithful to our agreed prototypes. I'm seeing very careless and low quality implementations", "It's okay to redesign as long as it's faithful to our theme", and three times "no laziness".`
const lane = async f => {
  const base = `${read}\nYour worktree: ${f.wt}, branch ${f.br} (landed before and clean; merge the newest claude/phase-9-page into it first). Your states: ${f.states}\nYour files: ${f.files}. Other lanes change the other files at the same time: touch a shared one (draw.js, page.css, page.js, core.js) only for your own part, commit and land in small steps, and when merging keep what both sides meant.\nSpecial to you: ${f.special}\n`
  let w = await agent(`${base}You are a designer who builds. Take your states one at a time, the most visible drift first: open the prototype at that state and use it, read its source for that screen (${P}/../design3/full/src/*.js, or ${P}/../../p8/design10/site for the project day and session), and bring the real page to it, with the marks of draw.js and real data. Then \`${P}/theme/compare --from ${f.wt} STATE\` and LOOK at the pair at 1440 and at 400, zoomed to 200% at joints and ends, and go on until the two could be swapped without the owner noticing. Only then the next state. Everything a person can do on the page today must still be possible. When all are done: run the real program with two real daemons and few data (two friends, first evening) and a rich one, 1440, 720, 400, light and dark, and press through your screens as a person; the prototype's data is kind, real data is not. Write your verdict per state into PAIRS.md rows. \`check\`, \`land\`.`, { label: `build: ${f.key}`, phase: 'Build', model: M, effort: 'high', schema: W })
  let v = null, n = 0
  while (n < 3) {
    n++
    v = await agent(`${read}\nYou are the director who drew the prototypes. You did not build the real page and you edit nothing in the repository. Run \`${P}/theme/compare\` (it reads /home/user/huddle-p9-page) for these states: ${f.states}\nLook at EVERY pair yourself at 1440 and 400, and 200% crops of joints, ends, baselines, spacing. Then run the real program with two real daemons and few, true data, and look at the same screens there. Fail each thing the owner would see as different in kind or careless: a mark of another shape or weight, a colour, spacing, order, a missing drawing, text over a line, a wrong word, blank halves. A difference allowed by DECISIONS.md is no fault. Say exactly where, what the prototype has, what the page has, how to fix it. Pass only when you would show the pairs to the owner side by side. Do not trust the builder's words in PAIRS.md.`, { label: `judge ${n}: ${f.key}`, phase: 'Judge', model: M, effort: 'high', schema: V })
    if (!v || v.pass || n === 3) break
    w = await agent(`${base}You are a designer who builds. The director compared the landed page with the prototypes and sent these back. Correct every one and what lies behind it, look at each pair again with \`${P}/theme/compare --from ${f.wt} STATE\` at 1440 and 400, and at real data; if a point is wrong, show it with a picture. \`check\`, \`land\`.\nThe verdict (data): ${JSON.stringify(v)}`, { label: `rework ${n}: ${f.key}`, phase: 'Build', model: M, effort: 'high', schema: W })
  }
  if (v && !v.pass) log(`${f.key}: ${v.fails.length} points still open after ${n} rounds`)
  return { group: f.key, built: w, verdict: v, rounds: n }
}
const L = typeof args === 'string' ? JSON.parse(args) : args
return await parallel(L.map(f => () => lane(f)))
