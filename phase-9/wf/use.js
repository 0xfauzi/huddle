export const meta = {
  name: 'huddle-p9-use',
  description: 'The last round before Phase 9 merges: use the whole running product by route, fix what is wrong, and let someone else use it again',
  phases: [{ title: 'Use and fix' }, { title: 'Use again' }],
}
const M = 'MODEL'
const P = '$SCRATCH/p9/par'
const F = { type: 'object', required: ['fault', 'place', 'seen'], properties: { fault: { type: 'string' }, place: { type: 'string' }, seen: { type: 'string', description: 'what you did, on which running Huddles, what stood on the screen, and the picture' } } }
const W = { type: 'object', required: ['did', 'fixed', 'left', 'landed', 'not_run'], properties: { did: { type: 'array', items: { type: 'string' } }, fixed: { type: 'array', items: F }, left: { type: 'array', items: F }, landed: { type: 'string' }, not_run: { type: 'array', items: { type: 'string' } } } }
const V = { type: 'object', required: ['did', 'faults', 'works', 'not_run'], properties: { did: { type: 'array', items: { type: 'string' } }, faults: { type: 'array', items: { type: 'object', required: ['fault', 'severity', 'seen', 'fix'], properties: { fault: { type: 'string' }, severity: { type: 'string', enum: ['stops a person', 'wrong or untrue', 'ugly or unclear'] }, seen: { type: 'string' }, fix: { type: 'string' } } } }, works: { type: 'array', items: { type: 'string' } }, not_run: { type: 'array', items: { type: 'string' } } } }
const read = `Read first, whole: ${P}/BRIEF.md (tools, how to test, landing, limits), ${P}/THEME.md, ${P}/theme/DECISIONS.md, ${P}/ONE-HAND.md. The owner: "the UI needs to be complete. From start to finish. I should be able to use it instead of the CLI", "rely very little on unit test. Run the actual application to test it", "The UI needs to be faithful to our agreed prototypes", and three times "no laziness".
The screens were compared with the prototypes and closed one by one. Do not redesign them and do not add wishes. This round is about USE: does a person get from one step to the next, is every sentence true, does every control do what it says, does the other person's page show it. Look at every screenshot you take with the Read tool.
The machine is shared (4 cores, 15 GB, about 12 GB of free disk): put \`heavy\` before long commands, a few browsers at a time, delete your temporary folders by their own names (never by a pattern), stop only what you started.`
const route = async r => {
  const base = `${read}\nYour worktree: ${r.wt}, branch ${r.br}. First: \`git merge --ff-only claude/phase-9-page\` there. Others work in other worktrees at the same time: small commits, land early.\n`
  let w = await agent(`${base}YOUR ROUTE: ${r.route}\nGo through it on real Huddles, and fix each fault you meet at its cause (page or daemon), then go through that part again. Then \`${P}/bin/check\` and \`${P}/bin/land\`. A fault that needs the owner's decision or that you cannot fix goes under "left", never silently. What you could not run goes under "not_run".`, { label: `use: ${r.key}`, phase: 'Use and fix', model: M, effort: 'high', schema: W })
  let v = null
  for (let n = 1; n <= 2; n++) {
    v = await agent(`${read}\nYou built none of this and you edit nothing in the repository; work from /home/user/huddle-p9-page (its built program: run \`${P}/bin/build\` there if target is older than its head) or a scratch copy of a script. Go through this route yourself, on your own path and with other names, times and mistakes than a script would have: ${r.route}\nSomeone went before you and says (do not trust it): ${JSON.stringify(w)}\nReport only what you saw on running Huddles. Weigh each: does it stop a person, is it untrue, or is it ugly or unclear. If all is well say so plainly; do not invent faults.`, { label: `use again ${n}: ${r.key}`, phase: 'Use again', model: M, effort: 'high', schema: V })
    if (!v || !v.faults.length || n === 2) break
    w = await agent(`${base}Someone who did not build it used this route and found: ${JSON.stringify(v.faults)}\nThe route: ${r.route}\nSee each fault yourself on running Huddles first (say so under "left" if it is not one, with why), fix it at its cause, go through that part again, \`${P}/bin/check\`, \`${P}/bin/land\`.`, { label: `fix: ${r.key}`, phase: 'Use and fix', model: M, effort: 'high', schema: W })
  }
  return { route: r.key, last_work: w, last_use: v }
}
const L = typeof args === 'string' ? JSON.parse(args) : args
return await parallel(L.map(r => () => route(r)))
