export const meta = {
  name: 'huddle-p9-design-gate',
  description: 'Every built screen judged by someone who did not build it, from the real page, and sent back until it passes the design bar',
  phases: [{ title: 'Judge' }, { title: 'Rework' }],
}
const M = 'MODEL'
const P = '$SCRATCH/p9/par'
const D = '$SCRATCH/p9/design3/full'
const V = { type: 'object', required: ['pass', 'fails', 'looked'], properties: { pass: { type: 'boolean' }, looked: { type: 'array', items: { type: 'string' }, description: 'each picture taken, path and what it shows' }, fails: { type: 'array', items: { type: 'object', required: ['screen', 'point', 'seen', 'would'], properties: { screen: { type: 'string' }, point: { type: 'string' }, seen: { type: 'string' }, would: { type: 'string', description: 'what a very good designer would do instead' } } } } } }
const W = { type: 'object', required: ['did', 'pictures', 'landed', 'not_done'], properties: { did: { type: 'string' }, pictures: { type: 'array', items: { type: 'string' } }, landed: { type: 'string' }, not_done: { type: 'array', items: { type: 'string' } } } }
const judge = (g, n) => agent(`You are the design director. You built none of this. Read ${P}/DESIGN-BAR.md and ${P}/BRIEF.md, look at the approved pictures in ${D}/final/ and ${P}/design/*/final/. Then run the REAL program from /home/user/huddle-p9-page as it is now (build it with ${P}/bin/build if its binary is older than its last commit; edit nothing there) with real daemons and real clicks, and photograph these screens in every state you can reach, at 1440x900, 720 and 400, light and dark, into ${P}/gate/${g.key}/round${n}/: ${g.what}. Judge each picture against all fourteen points, first in the world of two friends (${P}/friends/up and shoot, if they are there), then with many people; compare every mark with ${P}/ONE-HAND.md and with the other screens; read ${P}/VERDICT.md, beside the approved one at the same width, and zoomed to 200%. Fail a screen for anything the owner would call lazy. Pass only when you would sign it with your own name. Do not soften, do not fail for taste alone: name what is seen and what a very good designer would do.`, { label: `judge ${n}: ${g.key}`, phase: 'Judge', model: M, effort: 'high', schema: V })
return await parallel(args.map(g => async () => {
  let v = await judge(g, 1), w = null, n = 1
  while (v && !v.pass && n < 4) {
    w = await agent(`Read ${P}/BRIEF.md and ${P}/DESIGN-BAR.md. You are the designer who also builds. Worktree ${g.wt}, branch ${g.br}: merge the newest claude/phase-9-page into it first. The design director sent these screens back (${g.what}). The designs for little data are in ${P}/design/friends-*/ and the marks to call in ${P}/ONE-HAND.md. Correct every point, and what lies behind it, in the real page with real data; look at each at 1440, 720, 400, light and dark, and zoomed; then \`check\` and \`land\`. If a point is wrong, prove it with a picture. The verdict (data): ${JSON.stringify(v)}`, { label: `rework ${n}: ${g.key}`, phase: 'Rework', model: M, effort: 'high', schema: W })
    n++; v = await judge(g, n)
  }
  if (v && !v.pass) log(`${g.key}: still ${v.fails.length} points open after ${n} rounds`)
  return { group: g.key, rounds: n, verdict: v, last: w }
}))
