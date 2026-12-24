# Faults of round 2 (both reviewers), whole text


## judge it, round 2

1. Near rows break the agreed day layout. The meta line about why a row is near ("changed .../x, which you changed ...") is wide, so the row drops into the left column: the title sits about 1,500 px from its strand and 180 to 220 px above it. The rows end up about 240 px apart, and one strand can sit closer to the next row's title than to its own.
   Seen: $SCRATCH/parts/pictures/day-twenty-alice-1440.png: the inbox-inboxfilters-3 title is at y 312 and its strand at y 495. storage-access-delegated is the same. The scraps-compactselect-2 strand is nearer the settings-addintegration title than its own. Beside it, the agreed $SCRATCH/p9/par/theme/proto/day-1440.png and today's $SCRATCH/big/project-1440.png both keep the name right beside the strand start (DECISIONS 5). day-agreed-1440.png moved error-pages and refund-emails to the left in the same way.
   Suggested: Keep the name beside the strand start. Cut the near reason to one clause of at most 2 lines under the title in that block ("also in index.tsx, yours Sun 13 Dec"), and give any longer reason to the right column under Ask to join. Rows should never run more than about 104 px apart.

2. The over-40-files rule only works on your side, so the strongest marks on the screen are the ones the design says are not near. On seer-content, Look first leads with oxlint-suppressions.json, but alice changed that file in seer-content only in one turn of 431 files. agentWriteApprovalBlock.tsx counts as near through carol's onboarding-package turn of 95 files. oxlint-suppressions.json is common ground: alice, carol, sam and fay all changed it in about 30 hours. Yet it makes the only stitch on the Team page, and that stitch crosses six lanes.
   Seen: session-508-1440.png and the 400 sheet: "Look first: .../app/oxlint-suppressions.json, which fay's crons-monitorform changed too today". team-held-1440.png: one long grey stitch from You down to fay, labelled "static/app/oxlint-suppressions.json changed by both". In the data after worlds.js settle(), seer-content touched that file only at 12:55 in a 431-file turn. The 24 hours before now had changes to it by alice (ourlogs), carol (explore-logs), sam (issuedetails-styles) and fay.
   Suggested: Apply the sweep rule to both sides: a file counts toward near only if neither turn changed more than 40 files. Add files that three or more people changed in 14 days to shared(), the same way package.json is treated. Draw no stitch for a shared() file.

3. The day clock starts at 00:00 because one merged stand-in session ended at 00:07. Everything else is squeezed into the right third. The fold strip's hair runs across the whole day, which is the presence reading DESIGN says it removed.
   Seen: day-twenty-alice-1440.png, lead-1440, gus-nothing-near-1440 and every Find picture: the axis reads "23 Dec 02:00 ... 14:00 15:10" and work starts after 06:00. In the data, carol's settings-addintegration is four merges joined by settle(), from 22:18 yesterday to 00:07 today (69 files). A real person working past midnight would cause the same thing.
   Suggested: Start the clock as DECISIONS 19 and 32 say: just before the first work that is mostly today. A session that started yesterday and ended in the first hour gets an arrow at the left edge, not a stretched axis.

4. DESIGN 5.1 says the fold row is on the first screen on the median day in every project but posthog. In its own twenty world it is not.
   Seen: day-twenty-alice-1440.png at 1440x900: the header is two lines of 20 names, then six near rows at about 240 px pitch. The fold row appears only after scrolling.
   Suggested: Either make the claim true (rows at agreed spacing and a one-line header for large teams; see the header fault) or change the sentence in $SCRATCH/parts/DESIGN.md to what was measured on the drawn screen.

5. The fold strip borrows the mark that means a past day. Today's folded sessions are drawn as pills on a grey hair, so a lane reads as one person's thread when it joins different people's pills. "+N at once" is wrong: it counts sessions that did not fit on two lanes, not sessions at the same time. It stands past the now line in the action column, and the hidden sessions are drawn nowhere.
   Seen: day-twenty-alice-fold-a-1440.png and its 400 sheet: "+2 at once" under a strip whose first lane joins bob's orange, jo's pink and rosa's olive. day-five-dana-lead-1440.png: "+5 at once", and the strip looks the same as the Before today pills just below it.
   Suggested: Give the fold its own mark: one thin hairline per folded session in its owner's colour, at most 4 px high, with no pill and no connecting hair. If they do not fit, say "and 3 more" in words left of the strip, never past now.

6. Folding a small day hides more than it saves.
   Seen: day-five-alice-1440.png: a full row reads "1 more session today, By bob, none near yours", hiding one session of the only other person online. day-five-dana-lead-1440.png: "4 more sessions today" folds the whole day of a five-person team with nothing above it, so "more" is untrue. DESIGN's one-session wording ("1 more session today, by carol, in no file you changed lately") is not what is drawn.
   Suggested: Fold only when it hides 3 or more sessions and leaves at least one row open. Never fold every session of the day. When the lead has nothing of their own, show the day.

7. The fold heading does not change when the sessions are shown. DESIGN contradicts itself on this point.
   Seen: day-twenty-alice-shown-1440.png still reads "7 more sessions today". DESIGN 5.1 says the heading becomes "N more sessions today, not near yours", and section 5 point 5 says there is one heading.
   Suggested: Pick one wording and fix both places in DESIGN.md. Once shown, "7 sessions not near yours" with Fold them is enough.

8. The fold sentence is not something a person would say, and the near definition under it is a rule, not a reason.
   Seen: fold-a 1440 and 400: "rosa changed 1 file that your turns of over 40 files changed too; a file in such a turn alone is not near." Below it, in grey: "Near: a file you changed in 14 days, or a folder your sessions changed today." On the phone that is six lines.
   Suggested: "rosa also changed traceMetrics.tsx, which you touched only in yesterday's 292-file explore-pathnames." Move the definition to the row's hover or the help, not the day.

9. The state named "nothing near" shows a near row. Others' sweeps become near through the folder rule.
   Seen: day-twenty-gus-nothing-near-1440.png: alice's 508-file seer-content is near "in a folder your explore-metricselector-2 works in now". But seer-content ended 13:19, before gus started at 14:40, and it is a sweep across the code, which REASON's own effects table says makes no meetings.
   Suggested: For folder nearness, skip teammates' sessions over 100 files, and turns over 40 files, exactly as for your own.

10. The folder page and the day use different meanings of "folder", so they disagree about the same two people.
   Seen: folder-dashboards-1440.png lists rosa's explore-groupbyselector and your modals-2 in one place, dashboards: "Open here now: carol (...) and rosa (...)". The same moment's fold-a picture folds rosa under "none near yours". The data agrees with both: near uses the direct parent folder, and the page uses the whole subtree static/app/views/dashboards/ (your modals-2 has 16 files there).
   Suggested: Use one meaning. Either the folder page lists only sessions in the folder itself with a line for subfolders, or near uses the same nearest named place the page uses.

11. The folder page draws a row with no mark and leaves you out of "Open here now".
   Seen: folder-dashboards-1440.png: settings-addintegration has a title and a meta line but nothing in the drawing, only "Ended 00:07" floating in the action column, because the axis starts 13:14. "Open here now" names carol and rosa but not your own live modals-2, which changed 16 files here, more than anyone else.
   Suggested: Rows outside the axis go under a small "Earlier today" line as text. Write "Open here now: you (modals-2), carol (...) and rosa (...)".

12. One's own session is drawn as a bell strand, not a full band (DECISIONS 22).
   Seen: day-twenty-alice-1440.png: scraps-compactselect-2 and seer-content. gus-nothing-near-1440: gus's own live explore-metricselector-2. two-friends-1440: ty-python-semantic-rules-3 under "You drive". modals-2 is a band, so even one screen is inconsistent.
   Suggested: Whatever page.js or the worlds feed, own sessions go through the band in draw.js, live or ended.

13. Session 508 folder rows are set worse than today's file rows, and the Q4 claim ("12 folder rows on about one screen instead of four") is not met.
   Seen: session-508-1440.png: each folder row is a three-line mono block at about 71 css px pitch. Today's $SCRATCH/big/session-1440.png uses sans with the folder in grey and the name in bold, at about 56 px. Twelve rows take about 1.5 screens. Beside ".../views/seer/ (230)" in the sentence, the rows read ".../app/components/ 230 files". "Outside seer: .../skills/seer-embed/" is absurd. A hairline appears only on the "6 more folders in" row. The prompt is cut "...queryEmbed and 1 more...", and "query / Embed / Queries.ts" breaks inside a name. Turns 1 to 10 have no marks.
   Suggested: One line per folder in the agreed file-row type (grey folder, bold last segment, count in grey) at 30 to 40 px. Name rows the way the sentence does. Decide what "outside seer" means: no folder whose name starts with seer anywhere in the path. Never break a file name.

14. The open folder clips file names.
   Seen: session-508-open-1440.png: "artifactLoadingDetails.t", "autofixEvidence.spec.t" and "autofixResetPrompt.ts›" are cut at about 290 px. The folder heading and its sentence scroll out of view.
   Suggested: Let names wrap at a dot or a capital, or widen the name column to the drawing's start. Keep the folder heading sticky while it is open.

15. In Turn 38 the sentence and the rows cannot be mapped to each other, and the middle column is empty.
   Seen: turn-38-1440.png and its 400 sheet: "38 files in 8 folders, 100 % in folders named seer: .../views/seer/ (24) and .../views/seerExplorer/ (11)". The rows are deeper paths (.../markdown/embeds/ 16, .../components/chat/ 6, .../seer/markdown/ 5). ".../" sits orphaned on its own line. The middle shows only "305 added, 58 removed" with no line shapes. On the phone, "16 files right…" and "4 files …" end in ellipses mid-phrase.
   Suggested: Rows use the sentence's folders, with subfolders inside. Draw the agreed line shapes per folder. Never cut a count phrase.

16. The theirs page spends a full-width drawing on two files and leaves two thirds of the page empty.
   Seen: theirs-quinn-1440.png: a thin hair with three bells across about 1,200 px, only two ticks, and "2 files in 1 folder, most in .../views/inbox/ (2)". Both files read "changed 14:39", but index.spec.tsx was first changed at 14:22 (data). On the phone, two stray pink ticks float between "2 files" and "The folder's page".
   Suggested: For under 5 files, skip the folder sentence ("Changed index.spec.tsx at 14:22 and 14:39, index.tsx at 14:39"). Draw the strand at agreed size beside the name, and put the ticks on the file rows, not loose.

17. Find mixes type and counts what nobody would guess.
   Seen: find-token-1440.png: "2 files in 2 more folders in static/app/" is set in mono, words and all. find-inbox-1440.png: "8 files in .../views/inbox/", but 11 files in that folder were changed in the held days. The 8 are only those with "inbox" in the file name. Session lines read "2 files: X and more" for one more file. find-nothing-1440.png dims the whole day under a no-result sentence, "Nothing this computer holds changed a path with zzq and handler since Wed 9 Dec", though yours are held only from Sun 13 Dec.
   Suggested: Mono only for the path. Say "8 files named inbox in .../views/inbox/" or count all files there. Write "and 1 more". With no result, leave the day undimmed and write "No path or session name with zzq and handler in what this computer holds."

18. The Team page in the held state draws a week this computer does not hold and boxes its headline.
   Seen: team-held-1440.png: "This computer holds teammates' work from Fri 18 Dec", but the axis runs from 10 Dec and draws eight days of bare lanes, which reads as nobody working (DECISIONS 36). The axis "10 Dec 14 21 22:00 23 Dec" changes scale with no mark, so "21 22:00" reads as two hours. The headline "Eight more people work in your projects today." has a black rounded box around it. "core-entityhe…" is truncated.
   Suggested: Start the axis at the held day, or grey out the days not held with a word. Mark the scale change with a gap. Remove the box (or hide the focus ring when the page did not come from the keyboard). Never truncate a session name that has room to the left.

19. The While you were away drawing pushes rows apart, stacks two clocks, and its hairs read as presence.
   Seen: away-twenty-eli-1440.png and away-twenty-eli-shown-1440.png: row pitches of 158, 94, 50 and 61 px set by the file lists. "settings-addintegration:" stands above carol's row. Monday's midnight is unlabelled. Away's "now" is at x 1590 and the day's now at x 1771 on the same page. Each person's hair runs the whole span. The sentence is three 23 px lines mixed with mono.
   Suggested: One pitch for all rows, with file lists in the right column. One clock on a page. Hairs only where there was work. A headline of at most two lines.

20. Before today measures people in hours, against DESIGN 12.3 and REASON.
   Seen: day-twenty-alice-1440.png and earlier-1440: "Last week went mostly into explore-2: 5 hours 50, by carol" and "Yesterday you, carol, kim, ... worked 32 hours 40". At twenty people these read as a timesheet.
   Suggested: Say what changed, not how long: "Yesterday: 19 sessions, mostly in .../views/seer/ and .../onboarding/".

21. "most often" names common ground. The numbers are true but say nothing.
   Seen: earlier-1440 (twenty): "19 sessions. 607 files changed, most often knip.config.ts". In the data that is 3 sessions of 19, tied with oxlint-suppressions.json. two-friends-1440: "most often ci.yaml" (.github/workflows/ci.yaml).
   Suggested: Skip shared() and config files. Name a folder instead of a file when the top file has under 4 sessions.

22. The held state presents partial data as fact.
   Seen: day-twenty-alice-held-1440.png: "Last week went mostly into gsapp-cronsbillingbanner: 4 hours 40". With full history it was explore-2. The day says nothing about the cut.
   Suggested: Begin any week sentence with "Of what this computer holds (from Fri 18 Dec)," or drop the sentence when the week is not fully held.

23. At twenty people, the lists of names drown the page.
   Seen: The 1440 header is two lines of 20 names, 14 of them "away". On the 400 sheets the names take five lines (about 260 css px) before the first row. The New session row lists all 19: "so that bob, carol, dana, ... and tess can join" (three lines on the phone).
   Suggested: Above about 8 people, show online names and "11 away" as one word. Write "so that the 19 people in getsentry can join".

24. Two rows in the right column look the same.
   Seen: day-twenty-alice-1440.png and find-nothing-1440.png: two "carol's session / Ask to join" blocks, for settings-7 and onboarding-package, with nothing telling them apart.
   Suggested: When a person has two sessions, use the session name in the action block: "carol in settings-7".

25. The stitch knots are inconsistent, and right-aligned rows crowd each other.
   Seen: day-twenty-alice-1440.png (crops of the seer-content joint): the bottom knot lands on the tapering hair past the band end with a stub, and the top knot is a paper ring while the bottom is a solid grey dot. In find-nothing-1440.png the crons-monitorform title is about 35 px under seer-content's meta and touches the "oxlint-suppressions.json changed in both" label. The onboarding meta's "Write" ends about 20 px above the seer-content title.
   Suggested: Both knots the same, on the band body, inset from the ends. Labels clear of titles by at least 16 px, or stacked in the gutter.

26. Some time words sit apart from their strands, and some file lists are cut.
   Seen: day-twenty-alice-shown-1440.png: "Ended 07:28" stands 32 px below core-entityheader-4's strand. "Changed entityHeader.mdx, entityHeader.snapshots.tsx and" stops with no third file. The 400 fold picture has "Ended 00:07" alone under Find, with no title or strand.
   Suggested: Set the end time on the strand's baseline. Write whole lists or "and 1 more". Never show an action-column word without its row.

27. Dark mode is mostly fine but has two faults.
   Seen: day-twenty-alice-fold-a-1440-dark.png: rosa's olive pill almost disappears on the dark ground. The sticky header cuts "Ended 11:2…" in half.
   Suggested: Use the THEME dark lift for low-luminance hues. Leave a gap under the sticky header, or fade the row edge instead of cutting text.

## try it, round 2

28. Two meanings of 'near/here'. The day uses the leaf folder or a file within 14 days; the folder page uses the whole subtree joined by name. The day folds a teammate who is working in my folder right now.
   Seen: alice: the day says rosa is 'none near yours'; the dashboards page says 'Open here now: carol ... and rosa'; modals-2 has 16 files in views/dashboards (world-twenty.js).
   Suggested: Use one definition on every screen. A live session in the same part as my live session is always shown and named for that reason ('in dashboards with your modals-2 now'), before older 14-day reasons.

29. The reason given for 'near' is the oldest and weakest one.
   Seen: carol's settings-7: 'changed settingsNavigation.tsx, which you changed Tue', while it is in dashboards with my live session now.
   Suggested: Order the reasons: same file now, then same part now, then a file of mine lately.

30. The turn view drops the shared-file warning that the session view gives.
   Seen: The 38-file turn changed agentWriteApprovalBlock.tsx and responseGroup.tsx, which carol changed within two hours. The session view says 'Look first'; the turn view says nothing.
   Suggested: Put the same 'Look first' line in Turn, since Q5 is asked there.

31. The turn that did the work is an unnamed number.
   Seen: seer-content: turns 1 to 9 changed nothing and turn 10 changed 431 files. The header shows '10' with no words; the 39- and 38-file turns get titles. Today's page does the same.
   Suggested: A turn with more than N files, or most of the session's files, always gets its words and count in the header, whatever its position.

32. Counts disagree across screens, and cut rows mislabel what they hold.
   Seen: seer files: 402 (folder page), 82 % = 417 (session), '427 files' (Find, meaning matches). The row '.../app/components/ 230 files' sits under a sentence saying components/seer has 172. components/events (58 files, 11 %) is missing from 'Outside seer'.
   Suggested: Use one counting rule. Find says '427 of its 508 files match'. The rows use the same folders the sentence names.

33. Joining folders by last name merges different owners. REASON's guard ('never utils, common, helpers') is far too narrow.
   Seen: grafana 'search' = 6 folders, 5 CODEOWNERS teams on screen. Measured with m2's cut (ux9/m10.py): name-joined parts in which 2 or more owners each hold 10 %+ carry 23 % of the work in grafana and 31 % in sentry; for example sentry 'api' 5 folders/17 owners, 'endpoints' 3/13, grafana 'dashboard' 4/8.
   Suggested: Join only along the same path below the tree roots (src/x with tests/x), never across sibling subtrees. Show the folder path, not the bare word, as the part's name when there is a clash.

34. 'Who knows it' ranks people, and ranks people outside the team first.
   Seen: seer: 4 of the top 5 are 'not in this team'. Ordered 'by how much each changed here'. 'Before today' says 'Last week went mostly into explore-2: 5 hours 50, by carol', '... worked 32 hours 40'.
   Suggested: REASON's own effects row says never totals, ranks or hours per person. List teammates first, with recency only and no order by amount; put outsiders in one line ('and 4 people outside the team, in git').

35. Text over text after opening a folded teammate's session.
   Seen: five world as bob: Show them, then press storage-access-delegated. The title overlaps 'By alice and eli, none near yours' (ux9/shots/B-eli.png).
   Suggested: Expand below the title and push the rows down, or open the session page directly.

36. Sideways scroll with Find open at 1440.
   Seen: documentElement.scrollWidth 1451 for a width of 1440. A long session path in the Sessions column runs past the edge.
   Suggested: Wrap or shorten the path from the middle; keep the results inside the 28 px margin.

37. The fold hides most of a small team's day and adds a press for a lead.
   Seen: five world: 3 of 4 sessions folded (1385 px against 2195 today). Lead state: all 12 folded behind one fact; unfolded, it is today's list.
   Suggested: Fold only when the list is longer than one screen. For someone with no own work, the sentence says what the team needs: collisions between teammates (or 'no two people changed one file today'), waits, sessions over 100 files, busiest parts.

38. Nothing answers 'I was away' (Q7).
   Seen: The folder page shows Today only. Find lists sessions across 14 days without a date filter. With 14-day file nearness, 25 of 44 sessions are 'near'.
   Suggested: Add a 'Since <date>' sentence on the day and on the folder page: same files first, then parts, counted, with names.

39. The prototype was not tried on the conditions that matter.
   Seen: worlds.js empties waits, messages and gates. The twenty world has 15 sessions today and the five world 4, while REASON measured 14 to 58 and 5 to 16 changes a day. big.js files are uniformly random (median session touches 11 of 12 components), so it cannot judge parts.
   Suggested: Add a busy-day world from each repository's busiest measured day, with a stuck session and a wait inside the fold.

40. Friends' and small sessions clip file names so that two files look the same (today's page, kept).
   Seen: two world session: 'django_reverse_relatic' for both .lock and .md.
   Suggested: Cut from the middle and keep the extension.

41. Marks and type outside the theme.
   Seen: check.js: folder page 7 foreign styles (Host 23/31 400, Host 15/24 700, ...), session summary 4, Find 1. Folded swells render flat-topped with shoulders at 200 % (ux9/shots/z-lead.png, also on today's page).
   Suggested: Use the token sets; draw swells with D.strand bells.

Wrong answer: Q1 Is anyone near what I am doing now (alice, live in modals-2)? (20 (sentry world), prototype): My answer from the day: carol (settings-7, onboarding-package) and quinn near, rosa not ('none near yours'). Truth (world-twenty.js): modals-2 changed 16 of its 48 files in static/app/views/dashboards/, where carol's two live sessions and rosa's live explore-groupbyselector are working now. The day gave carol's rows only stale reasons ('settingsNavigation.tsx, which you changed Tue') and folded rosa as not near, because the day's 'near' is the leaf folder while the folder page's 'here' is the whole subtree. 'Also changing agentWriteApprovalBlock.tsx and responseGroup.tsx' beside carol's row does not say also with whom; I had to follow the grey thread to my ended seer-content. My own live session is titled 'Work on index.tsx.' (its last one-file turn) though it touched 48 files in performance and dashboards.

Wrong answer: Q4 seer-content touched 508 files: what did it do, where do I look first? (20, prototype): Where: right (82 % in seer folders; look first at oxlint-suppressions.json shared with fay, two chat files shared with carol). What: missed. 431 of the 508 files came from one turn at 12:55 whose words are hidden behind the bare number '10'; only the 39- and 38-file turns are titled. 'Outside seer' lists four 1-file folders and omits components/events (58 files), hidden inside a row labelled '.../app/components/ 230 files' while the sentence says components/seer has 172. Three screens give three counts for seer files: 402, 82 % (417), 427.

Wrong answer: Q5 The 38-file turn: which parts, and the odd one out? (20, prototype): Folders right (8, all seer). Odd one out wrong: the turn view says nothing, but this very turn changed agentWriteApprovalBlock.tsx and responseGroup.tsx, which carol's live onboarding-package changed within two hours. The session view says so; the turn view drops it.

Wrong answer: Q6 I lead (changed nothing in 14 days): what should I know without reading every row? (20, prototype ('Changed nothing' state)): The fold says only 'You changed no file ... so none is near yours' and one >100-file change. That is about the lead, not the team. Truth: today no two teammates share a file; the page never says so, so I could not tell. The worlds hold no waits, messages or stuck sessions at all (worlds.js empties them), so 'what waits leaves the fold' was never tried.

Wrong answer: Q7 Away three days: what changed near my work? (20, prototype): The folder page shows Today only. Truth: other people ran 44 sessions in 3 days, and 25 of them share a file with what alice changed in 14 days. File-based 'near' over 14 days catches about everything in a busy frontend, so a 'since you left' view needs another measure.

Wrong answer: Q1 friend (bob): is alice near me? (2 (ruff world), prototype): Nothing is said. alice's live session changes 3 files bob changed in the last 14 days (rules.md, types.rs, diagnostic.rs). Friends get no 'near' by design; today's page is the same. Friends do notice one change: Earlier is cut to 8 rows plus 'and 18 more, Show them' (2007 px today, 1386 px in the prototype).

Wrong answer: Q1 on today's page, same real world (today's code without the parts layer) (20): Only a same file within two hours is drawn (the oxlint stitch). There is no hint that carol and rosa are in dashboards with me. The prototype is better here, but it is not yet right.

Wrong answer: Q2 and Q3 on today's page (big.js world and the real world) (20): The repository line is one link that opens the project panel, not a filter. In the big.js world, labels, texts and repositories are independent random picks ('catalog-types-2: Change queue in identity'), so even reading would not find it.

Wrong answer: Q4 and Q5 on today's page (20): Today's page also hides the 431-file turn. The paths are cut at the front ('.../src/queue/handler_session.rs'), which hides the service name, the one thing Q5 asks for.

Wrong answer: Q6 and Q7 on today's page (20): There is no summary and nothing about 'since you left', the same as the prototype. The prototype's fold adds one fact and one press.