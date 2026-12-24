# Giant projects: what is known, and what follows from it

Lead, 23 Dec 2026. Written before any drawing. Facts are marked with where they come from; everything else is an
argument and may be wrong. Your first duty is to find where.

## What was asked
The owner: "do we need a dedicated collaboration space? On giant projects with many many files and components I don't
know how our UIs will work". I proposed that the project opens on its parts (billing, checkout), each part being a place
with its sessions, changes, messages and decisions. The owner: "Yes, design a place for each part of the code. This will
be tricky so ensure you're actually reasoning through nth order effects and first principles". Then I measured, and the
opening screen I had proposed does not survive the numbers.

## Measured
On real history of public projects (parts/m.py, parts/m2.py, outputs o.* and p.*; one merged change stands in for one
session; k8s and django by date over 56 days; cal had too little history, posthog only 18 days).
1. **No fixed depth of folders works.** The top folder that holds most is in 46 to 90 % of changes; it matches the
   projects' own CODEOWNERS badly (one-owner score 0.01 to 0.47 of 1, where the file says anything useful).
2. **Good parts can be found without asking.** Opening each folder until none holds more than 2 % of recent work gives
   parts that match human owners 0.91 to 1.0 (each part has one owner; grafana, sentry, posthog, home-assistant, ruff).
   The other way round is weaker, 0.37 to 0.80: one owner's code is often cut into several parts. Joining the same name in
   src, tests and static ("identity" in three trees) costs up to 0.06 of that and makes them fewer and nameable.
3. **They mostly hold still.** A month later 73 to 89 % of edits are in a part of the same cut (ruff 54 %).
4. **A list of parts is longer than the list of the work.** Five people who work near each other: 5 to 16 changes a day,
   8 to 24 parts. Twenty: 14 to 58 changes, 26 to 70 parts.
5. **A coarse map is empty.** Twelve rows opened to fit: the largest is in 50 to 94 % of changes (posthog, 18 days of
   history, gave nothing usable here).
6. **Work crosses parts.** Only 29 to 68 % of changes stay in one part; one in ten touches 2 to 6 or more.
7. **Where people meet is short.** (Counts in 4 and 7 are of each team's busier half of days; the teams are people
   whose changes touch similar parts, so if anything they meet more than an average team.) Parts with two or more of the five within two days: 1 to 3 (8 to 10 in posthog and
   ruff). Of the twenty: 7 to 20 (38 in posthog).
8. **Being in one part means something, but is no alarm.** Two people in one part on one day meet in one same file
   within three days in 12 to 65 % of cases (by project and
   cut), 2 to 67 times as often as two who are not.
9. **A few changes go everywhere** (over 100 files: 0.2 to 1.6 % of changes; most parts a team of 20 touched in one
   day: 58 to 368).
Today's page with 20 people, 24 repositories, 64 sessions (big/big.js, pictures beside it): the project's day is 9.7
screens at 1440 and 17.2 on a phone, about six sessions in view, repositories take three lines of the header; a session of about
480 files is 4 screens with "431 more files"; a turn of 45 files is a flat list.

## What Huddle knows (code)
- A teammate's computer receives, for each tool call it may see: repository, repository-relative path or command kind,
  class (read, edit, write, shell), time, person, session. No free text, no prompt, no diff. So parts of other people's work can
  be worked out here from what is already sent. Nothing new needs sharing to place people.
- It is kept 14 days by default and only its own computer serves it: a computer that was off, or joined later, holds
  less. Two people's pages can differ about the past of one part.
- Overlap (the same file, two people, two hours) exists already.
- A project is a set of repositories and people, and the only wall for who sees what. A part is not a wall.
- Team state is signed and holds small facts only. Mail is from one to one; there is no board everybody reads.

## First principles
1. Two trees meet only in the file. People, session, turn, file is one; repository, folder, file is the other. A session
   crosses parts (6), so a part cannot be a level between Project and Session. It is a way of looking across sessions.
2. Attention is what is scarce, not space. A screen earns its place by a question somebody asks: what waits for me;
   whose work touches mine; where is X; what happened here before I start; what did this session do. "Show me everything
   by component" is no one's daily question; it is how a tool shows that it knows the components.
3. People meet in places (7), and that list is short at every size measured. So what grows is what may be folded, and what stays small
   is what should be shown. The page should get quieter per person as the project grows, never longer.
4. Shared words need shared names. "I am in billing" must mean one thing on both screens. So a part's identity must be
   something both computers have without agreeing first: repository and folder. How finely it is cut may depend on the work;
   what a name means may not.
5. Knowledge about code that must last belongs in the code. Folders already carry AGENTS.md and CLAUDE.md; agents read them, git
   shares, reviews and dates them. A second store of decisions in Huddle would rot, differ between computers (14 days,
   offline) and need its own rights. Huddle should hold what is in motion and help move what lasts into the repository.

## Effects of effects (start of the list; it is yours to break and extend)
| If we | then | then | so perhaps |
|---|---|---|---|
| place people by what their agent touched | reading 200 files "is" in 40 parts | presence becomes noise, nobody trusts it | only edits place a person; reading never |
| place people at all | "carol was in billing for 9 hours" can be read off | it becomes a measure of people; people work off Huddle | show now and lately, never totals, ranks or hours per person |
| place by edits | someone thinking, reading or planning is nowhere | two start the same work; the most useful warning comes too late | the prompt's words stay on their computer; the person can say where they will work, once, in the moment they start |
| warn when two are in one part | only 12 to 65 % come to one file, so many warnings are for nothing | warnings are ignored, then the true ones too | the part is shown quietly; only one same file interrupts, as today |
| cut parts by recent work | the cut moves | a name you learned disappears, a link to it dies, the place of a thing on the screen jumps | names are folders and stay valid at any cut; a cut changes at most overnight, never while you look |
| let the team rename or merge parts | two names for one folder, edits that conflict, somebody must look after the list | the list is wrong after three months and is blamed on Huddle | maybe no renaming at all: folder names are what people already say |
| join src/x, tests/x and static/x by name | two unrelated "utils" become one part | a false meeting between strangers | join only inside one repository, never for names such as utils, common, helpers |
| give a part a page with messages | there are two places to say a thing: to a person, to a part | nobody knows who read it; a room where nobody is | a message goes to people; the part only tells which people (those who work there now or lately) |
| give a part followers | the ones who follow everything get everything | they switch notifications off, also those that were for them | no following; Huddle's rule stands: only what is for you interrupts |
| hand an agent the part's decisions | text by a teammate enters another's agent unasked | a wrong or hostile line steers many agents | only through the repository's own files, reviewed as code; or given by the person |
| show by default only what meets yours | the lead who looks after others sees nothing of what does not meet | trust in "nothing here" falls; people open everything each time | the fold says what is in it, in numbers and names; one press opens all |
| order by nearness to you | two people see two orders | "the third one from the top" fails on a call | say names, links open the same thing for both; time stays the axis |
| fold the many | a session that is stuck and needs help is in the fold | the junior who most needs to be seen is not | what waits or is stuck leaves the fold for the people it waits for |
| a change that touches 300 files | it is in every part | everything meets everything that day | work over many parts is drawn as one thing "across the code" and makes no meetings except in one same file |
| add an overview | there is one more level to learn | two friends with one small repository pay for a giant's problem | under a size nothing of this appears; the same screens, not another mode |
| search over everything | it must search what this computer holds | it seems to say "nothing" when a computer was off | say from when and whose computers it knows |
| call it a place | people think a part keeps others out | something private is written there | say on the page who sees it: the people of the project |

## Questions the design must answer in seconds, at each size
Sizes: 2 people and one small repository; 5 in one monorepo; 20 in 24 repositories; a repository with everything in one
folder (Huddle itself is nearly that).
Q1 Is anyone near what I am doing now, who, and is it one same file? Q2 I am about to work in identity: who is there or was lately, what is open,
whom do I ask? Q3 Where is the session that changed the token handler yesterday? Q4 This session touched 480 files: what did it
do, where should I look first? Q5 This turn touched 45 files: which parts, and the odd one out? Q6 I lead: what is
going on that I should know, without reading 64 rows? Q7 I was away three days: what changed near my work?

## Settled by the owner
Private to the team, no public servers; rights are confirmed in Huddle's window; faithful to the theme (strands, one hand);
plain words, no emoji, no em dashes, they/them; no unit-test theatre: run the real thing; no laziness in the drawing.
Two friends must not notice any of this.
