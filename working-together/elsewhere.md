# How people work together live elsewhere, and what it means for Huddle

Labels: **[S]** a study (size given), **[V]** a vendor's own documentation or claim, **[O]** opinion, practice or a forum.
How this was made: read only, nothing run. I read six arXiv pages directly (marked "read"). Everything else comes from the
search engine's summaries of the linked pages, because the network refused martinfowler.com and llewellynfalco.blogspot.com
and I did not try other sites after that. So vendor details may be out of date, and two practitioner sources come from memory (said where).

## 1. What the studies say

- **Pairs fail through power gaps, not lack of skill.** Ververs, Berger and Prechelt (2025, 21 recorded industrial sessions,
  22 developers, read [arXiv 2508.00462](https://arxiv.org/abs/2508.00462)) [S]: a knowledge gap plus *hierarchical behaviour*
  makes a session go wrong even when the two understand each other well. It leads to defensive or disengaged partners.
  *Equalizing behaviour* prevents it. Chong and Hurlbutt (ICSE 2007, four months of ethnography,
  [summary](https://neverworkintheory.org/2011/07/11/the-social-dynamics-of-pair-programming.html)) [S]: the split of
  expertise shaped the pair far more than who held the keyboard. Real pairs did not keep strict driver and navigator roles.
- **People drop out.** Plonka, Sharp and van der Linden (ICSE 2012, 21 industrial sessions,
  [listing](https://search.isc.ac/inventory/49/2442838.htm)) [S] found five causes of disengagement: interruptions, how the work is
  split, simple tasks, social pressure on inexperienced partners, and time pressure. Plonka et al. (XP 2011,
  [oro.open.ac.uk/28909](https://oro.open.ac.uk/28909)) [S]: driving is shared unevenly, about a third of a session has no
  computer use at all (it is talk), and frequent, fluid switches go with high engagement of both people.
- **Juniors gain most, on hard tasks.** Arisholm et al. (IEEE TSE 2007, [Simula](https://www.simula.no/research/evaluating-pair-programming-respect-system-complexity-and-programmer-expertise)) [S, large experiment]:
  pairs got more correct solutions on the complex system, and that gain came mainly from juniors. Seniors mostly saved time on
  simple tasks. Hannay et al. meta-analysis (2009, [Simula](https://www.simula.no/research/effectiveness-pair-programming-meta-analysis)) [S]:
  small gain in quality, medium gain in time, medium loss in effort. Zieris and Prechelt [S] describe three kinds of knowledge transfer:
  *pull* (asked), *push* (offered unasked), *co-produce* (worked out together), and found the skill differs widely between pairs.
- **Being watched while producing hurts.** Behroozi et al. (FSE 2020, randomized, n=48,
  [NCSU](https://news.ncsu.edu/?p=509799)) [S]: being watched more than halved success at a whiteboard task (but being watched and
  thinking aloud changed together). Writers say the same about shared editors. Birnholtz and Ibara (CSCW 2012, 31 interviews) [S]
  found people uncomfortable being watched or judged mid-writing. Ink and Switch's interviews ([Upwelling](https://www.inkandswitch.com/upwelling/)) [S, small, qualitative]
  call it the "fishbowl effect" and saw writers copy text to a private file and paste it back. Yeh, Joshi and Vogel (CHI 2024,
  [doi](https://doi.org/10.1145/3613904.3642330)) [S]: slower updates that hide more of the writing made writers more comfortable, but
  their collaborators knew less.
- **Prompts specifically.** Joshi and Yeh (2026, 16 people writing in pairs with AI, read
  [arXiv 2609.14452](https://arxiv.org/html/2609.14452v2)) [S, small]: half described discomfort at sharing their prompting, most of all
  live ("being watched", "more self-conscious"). Three in sixteen found a partner's live prompt distracting. But six in sixteen
  disliked not knowing *when* the partner was writing ("looked like they were doing nothing"). Best ranked: show the prompt
  and where its text went *after* it is used, plus a "[name] is writing a prompt" mark while it is being written.
  Iftikhar, Ma and Huang (CHI 2023, [pdf](https://jeffhuang.com/papers/LiveTyping_CHI23.pdf)) [S]: showing live typing felt more
  communicative and less demanding than "is typing", but people did not want it in daily life because it took away privacy choices.
- **Interruptions cost more than they seem.** Mark, Gudith and Klocke (CHI 2008, [pdf](https://www.ics.uci.edu/~gmark/chi08-mark.pdf)) [S]:
  interrupted people finished faster but with more stress, frustration and time pressure. Parnin and Rugaber (about 10,000 recorded
  sessions, [pdf](https://sites.cc.gatech.edu/reverse/repository/resumptionstrategies.pdf)) [S]: only about 10% resumed editing within a
  minute of an interruption. DeLine and Parnin [S]: notes are what people lean on to resume.
- **People watch agents work.** Kumar et al. (Microsoft, 19 developers, 33 real issues, read
  [arXiv 2506.12347](https://arxiv.org/html/2506.12347v2)) [S]: developers followed the agent live for 84% of prompts and 95% of prompts
  that changed code, although they could have done other work. Step by step use solved 83% of issues, one-shot 38% (small,
  correlational). Chou et al. (2026, 11 developers shadowed, read [arXiv 2610.33588](https://arxiv.org/abs/2610.33588)) [S]: a third of
  the time went into writing prompts and checking answers. Some switched to other work during long agent runs. They asked
  agents for technical facts but colleagues for context, authority and agreement.
- **Approvals wear out.** Anderson, Vance et al. (CHI 2015 fMRI; CHI 2017 over a work week; MIS Quarterly 2018 three-week field test,
  [MISQ](https://aisel.aisnet.org/misq/vol42/iss2/3)) [S]: attention to repeated warnings drops sharply within days. Warnings that change
  their look keep it. Bacchelli and Bird (ICSE 2013, Microsoft, [MSR](https://microsoft.com/en-us/research/?p=164195)) [S]: the hard
  part of review is understanding the change and its reason, not finding the fault.

## 2. What the products do

| | What one sees of another writing | Asking for and giving control | Told without being interrupted | What is left |
|---|---|---|---|---|
| Zed channels [V] ([docs](https://zed.dev/docs/collaboration/channels)) | Cursors and edits live | Everyone edits a shared project; guests read only. Joining starts following whoever invited you; following is per pane | Channel tree as an "office" ([blog](https://zed.dev/blog/zed-is-our-office)) | Channel notes |
| VS Code Live Share [V] ([docs](https://learn.microsoft.com/en-us/visualstudio/liveshare/use/coedit-follow-focus-visual-studio-code)) | Cursors and edits live | Host may require approval to join; read-only sessions; shared terminals read-only by default | "Focus participants" asks all to follow you, as a notification; following stops by itself when you edit, move or select | Nothing of the session itself |
| Figma [V] ([help](https://help.figma.com/hc/en-us/articles/360040322673-Follow-along-with-observation-mode)) | Cursors, live; cursor chat bubbles vanish 5 s after typing and are not kept | Everyone edits | Spotlight pulls others into your view; following someone does **not** tell them. A 150+ reply forum thread asks to turn observing off ("someone looking over your shoulder") [O] | Version history |
| Google Docs [V] ([help](https://support.google.com/docs/answer/6033474)) | Every keystroke, live | Suggesting mode: edits stay marked until the owner accepts or rejects | Comments with @ send mail; action items are assigned; a counter shows open items | Version history, resolved comments |
| Slack huddles [V] ([help](https://slack.com/help/articles/4402059015315-Use-huddles-in-Slack)) | Shared screen; anyone can draw on it | Up to two share at once | A headphones icon on the channel shows a huddle is on and who is in it; anyone may listen in; a direct invite pops up | A thread with links; optional AI notes canvas: attendees, topics, action items ([help](https://slack.com/help/articles/31377193680019-Use-AI-to-take-huddle-notes-in-Slack)) |
| tmate / tmux [V] ([tmate.io](https://tmate.io)) | Every keystroke | Nothing: all writers type into one terminal; a separate read-only link | None | None |
| Tuple [V] ([docs](https://docs.tuple.app/pairing-with-tuple/interacting-with-a-shared-screen)) | Screen | Remote control on by default; a ring shows who controls; claim control with a key | Same requests from several people merge into one prompt | None |
| Replit [V] ([docs](https://docs.replit.com/core-concepts/workspace/collaboration)) | Cursors; follow by clicking an avatar | Each person has their **own** Agent chat in the shared project; tasks on a shared board | Threads anchored to code lines, resolved when done | Project chat history |
| Cursor [V] ([docs](https://cursor.com/docs/cloud-agents)) | Nothing live | Shared agent link is read-only unless an admin allows follow-ups; transcripts can be forked | None | A shared transcript copy |
| ChatGPT group chats [V] ([OpenAI](https://openai.com/index/group-chats-in-chatgpt/)) | Not known | Anyone in the chat | The model decides when to answer; naming it always makes it answer (reportedly being retired, not confirmed) | The chat |
| Discord stages [V] ([FAQ](https://support.discord.com/hc/en-us/articles/1500005513722-Stage-Channels-FAQ)) | "is typing" in text chat | Audience raises a hand; moderators see a queue and approve; an invite to speak must be **accepted** | Raised hands wait in a queue | Text chat |

Practice in pairing and mobbing [O]: rotate every 4 to 15 minutes. The Remote Mob Programming authors settled on 10 because shorter turns
cost too much switching remotely. Their `mob` tool hands work over through git with a shared timer
([remotemobprogramming.org](https://github.com/nickdelgrosso/remotemobprogramming.github.io)). Strong-style pairing (Llewellyn Falco,
page refused here, from memory): "for an idea to go from your head into the computer it must go through someone else's hands",
so the one who knows more navigates and the other types. Böckeler and Siessegger's "On Pair Programming"
([martinfowler.com](https://martinfowler.com/articles/on-pair-programming.html), refused here) describes ping-pong with tests.
I could not check its advice on timing or power.

## 3. Our odd case

No product above drives **one agent together**. Cursor and ChatGPT share an agent's conversation but not its control. Replit avoids
the problem by giving each person their own chat. What changes:

- **Every human is a navigator; the agent is the driver.** In strong-style terms the agent's hands are the only hands. The scarce
  thing is not the keyboard. It is **the next prompt** and **the answers to the agent's requests**. Writing a prompt takes
  seconds; a turn takes 5 s to minutes. Being watched while writing is short but exposed (the prompt shows what you do not know).
  Watching the agent is long and comfortable.
- **The wait is the session.** Pairs spend a third of their time talking anyway (Plonka 2011). Alone, people watch the agent
  (Kumar: 84%). Together, the running turn is the shared object, as code on the screen is for a pair. So the agent's words must
  arrive as they are written, and the wait needs a place for pointing at a step, talking about it, and drafting the next prompt.
  Huddle today sends whole messages only (first words at 1.5 s, the whole at 4.7 s for 250 words). In the wait people see nothing
  but a strand.
- **Power gaps get sharper.** The senior knows what to ask. The junior's prompt is a public exam (Behroozi; Joshi and Yeh).
  Huddle today lets only the host pass the wheel and only the host answer requests. A guest cannot ask to drive. That builds
  in the hierarchy Ververs et al. warn about, unless the page makes equalizing moves easy.
- **Ten sessions, not one page.** In moment 10 nobody looks at the page. The terminal agent's own surfaces (status line, framed
  messages, `huddle turn`) are the only places to say anything. The agent's context is the most expensive place to interrupt.

## Twelve rules for Huddle

| # | Rule | Stands on | Strength |
|---|---|---|---|
| 1 | Send the agent's reply to everyone as it is written, word by word, and the current step (tool, file) as it starts. The finished message stays the record. | Kumar et al. [S, n=19, one person per agent]; our measurement 1.5 s vs 4.7 s | Moderate: tested alone, not in groups |
| 2 | By default show **that** someone is writing a prompt or suggestion, and who, never **what**. Show the words when they are sent. | Joshi and Yeh [S, n=16]; Yeh et al. CHI 2024 [S]; Behroozi [S, n=48]; Birnholtz and Ibara [S, 31]; Upwelling [S, small]; Figma forum [O] | Strong in direction, small samples |
| 3 | Writing together is a draft someone **opens** on purpose ("write this with me"). It is live for everyone in it, shows who wrote which words, and has one sender: the driver. The others may hand their part in or leave. | LiveTyping: live text is more communicative when the task is joint, but unwanted by default [S]; Upwelling drafts [S, design]; Google Docs suggestions [V] | Weak to moderate |
| 4 | Every suggestion ends visibly, and its author is told how: sent as written, sent changed (with the change shown), answered in words, or set aside with a line of reason. Open suggestions are counted where the driver writes. | Birnholtz et al.: explaining edits protects the relationship [S]; Google Docs suggestions and counter [V]; Replit threads resolve [V] | Moderate |
| 5 | Asking for the wheel is as easy as giving it. A guest can ask to drive; the host can offer; either needs the other's yes. Default for teaching: the junior drives, the senior navigates by suggestion. | Ververs et al. power gaps [S, 21 sessions]; Arisholm et al. [S]; Chong and Hurlbutt [S]; Discord accepted invites [V]; strong-style [O] | Moderate for the problem, weak for the mechanism |
| 6 | The wheel changes hands only between turns, never mid-turn, and rotation is counted in turns ("pass after each turn", "after 3"), shown to all. | Plonka 2011: frequent fluid switches go with engagement [S]; mob timers of 4 to 15 min, 10 remote [O]; `mob` git handover [V] | Weak to moderate |
| 7 | Taking back stays instant, but it is never silent: it names who took it, keeps the guest's unsent words theirs, and offers one line of why. | Power gaps: hierarchical moves cause defensive or disengaged partners [S]; Tuple shows who has control [V] | Moderate |
| 8 | Interrupt a person only for what is theirs (addressed to them, a request they must answer, the wheel offered) and only at a turn's end. Everything else is ambient: the page's strands, Claude Code's or Codex's status line, never an injected message. | Mark 2008 [S]; Parnin and Rugaber [S, ~10,000 sessions]; Plonka 2012 interruptions cause disengagement [S]; Slack headphones icon, Live Share focus as a request [V] | Strong for the cost, vendor-only for the form |
| 9 | "Come and look" is a knock that carries the place (session, turn, step or line) and can be answered from wherever the person is: page, status line, or their own agent. Following shows on both sides and stops by itself when the follower acts. Pointing marks a step or line for everyone and fades with the turn. | Slack invite and listen-in [V]; Live Share follow stops on edit [V]; Figma does not tell the followed person, which users resent [V, O] | Weak: vendor and forum |
| 10 | Every message is addressed (a person, or a person's agent) and its answer comes back in the same thread, to the asker's own surface: their page, or their agent's next turn as a framed message. An agent writing to an agent shows to both owners. | Chou et al.: people go to colleagues for context and authority [S, n=11]; ChatGPT answers reliably only when named [V]; Replit's separate chats avoid the problem [V] | Weak |
| 11 | Approving a risky step for someone else is rare and specific. It shows the command whole, the prompt and the person whose turn asked for it, and what the turn has done so far. It goes to the person who knows the code, and it never becomes a routine click. | Habituation to repeated warnings [S, fMRI and 3-week field test]; Bacchelli and Bird: understanding is the hard part of review [S] | Strong for wear-out, moderate for context |
| 12 | Every session leaves something to read in a minute: who drove which turns, what was suggested and what became of it, what was approved by whom, decisions said in words, and what is still open. It is shown as "since you left" to anyone who comes back. | Slack huddle thread and AI notes [V]; Live Share and tmate leave nothing [V]; Parnin and DeLine: notes carry resumption [S]; Mark: resuming is slow [S] | Moderate |

Not covered by any source found: asking for help by an agent (moment 6, an agent that tells its person "ask bob" or knocks for
them). It is a new idea; try it with people before building much.
