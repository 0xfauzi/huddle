# On a machine of your own

You are one of several cloud sessions that finish Huddle side by side, each on its own machine. Read this, then BRIEF.md (its last
section, FASTER, counts most), and what your task names.

- `/home/user/huddle-kit/bin/setup BRANCH` once. You work in /home/user/work. The designs the owner agreed to are in /home/user/designs.
- This machine is yours alone: the locks and the "shared by everyone" words in BRIEF.md are about another machine.
- The foundation of the other lanes (knock, look, marks, the strip) reaches you when it lands on origin claude/p10-together. Do not wait for it.
- The only thing that joins the machines is GitHub: `land` brings the others' work in, builds, uses the program as two people for 30 s
  and pushes origin claude/p10-together. Also push your own branch often (`git push -u origin BRANCH`): a machine can go away.
- You may push only your own branch and, through `land`, claude/p10-together. BRIEF.md's "No push" is replaced by this. Still never: main,
  tags, releases, pull requests, force pushes, history rewriting, comments on or closing of issues.
- Way of working, from the owner: use the real program like a real app, read its logs and open its screenshots; no long test suites, no
  waiting. Use subagents side by side where the work splits. If two ways are open, take the sensible one and say so: do not stop for questions.
- Commits end in exactly:
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_013c5M5w6RfTA85F8pxGenXT
- The repository is public: no personal data, no names of real people, no addresses, no model names in files.
- At the end write REPORT.md on the branch `claude/report-<your lane>` (an orphan branch, with your best screenshots at 1440 beside it,
  under 5 MB in all): what now works and how you saw it, what does not, what you did not try. Push it. Then stop. The lead reads it there.
