# Issue workflow

1. Read the issue and acceptance criteria with `gh issue view`. Fetch the default branch, check the working tree, and isolate unrelated edits. Follow CONTRIBUTING.md.
2. Reproduce each failure in the running app. Extend an existing end-to-end test first. Run the new scenario against the unchanged binary and inspect the failure before implementing. Keep regression coverage end to end. Treat unit experiments as scratch.
3. Build the fix. Use disposable profiles and real daemons. For messaging, send from the page, read at the destination and reply. Test relevant permission boundaries, refreshes and reconnects. Exercise desktop and narrow layouts. Only use stand-ins for external dependencies and disclose what they replace. A rewritten API response cannot verify daemon behavior.
4. Run `tests/e2e/verify.sh` or pass relevant suites, for example `tests/e2e/verify.sh web_drafts web`. It needs Rust with rustfmt and Clippy, Python 3, Git, Node, Playwright and Chromium. Set `CHROMIUM_PATH` for system Chromium. If browser policy blocks file URLs, set `HUDDLE_E2E_INLINE_LAUNCH=1` to submit the generated launch form. Run other affected E2E scripts separately.
5. Inspect the actual screenshots, action and network traces, CLI output and daemon logs. Check recipients, duplicate deliveries, stale data, layout and errors against each criterion. The printed private directory can contain session tokens, keys and message text. Keep it local, share only sanitized findings and remove disposable state after review.
6. Commit the focused change on a topic branch. Run the affected checks on the clean candidate commit. Open a pull request and record the issue, the head SHA, the reproduction, each expected and observed result, evidence reviewed, external stand-ins and remaining risks. Keep a failed or unverified criterion open.
7. Merge only with authorization and **both** gates green for the same head SHA. First, verify the local runs and inspect the evidence. Second, check the pull request CI using `gh pr checks <PR> --watch` and confirm the current CI matrix in `.github/workflows/ci.yml` succeeded on Linux, macOS and Windows. Missing, queued, skipped, cancelled or failed jobs block merging. A push build on main cannot substitute for PR CI. On a changed head, repeat both gates. Respect branch protection and reviews. Use `gh pr merge <PR> --match-head-commit <SHA>` with the project's merge strategy. Never push straight to main.
8. Fetch the default branch, verify the merged commit is included, and check PR and issue states. Record any follow-up and pick the next issue. If blocked, report the exact unmet gate and keep the PR open. Do not describe a local pass as a merge.

## Verification record

Use one row per acceptance criterion. Record the tested commit and the PR CI link above the table.

| Criterion | Reproduction and original failure | Observed result | Evidence inspected | Pass, fail or blocked |
| --- | --- | --- | --- | --- |

A harness failure needs diagnosis and a rerun. Never weaken a check to turn a product failure into a pass.
