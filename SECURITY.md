# Security Policy

Please do not disclose security vulnerabilities in public issues.

If the [Security tab](https://github.com/0xfauzi/huddle/security) shows **Report a vulnerability**, submit your report privately there so only the maintainers can see it. Otherwise, open a minimal issue noting that you found a security problem—without including exploit details—and we will arrange a private channel. In your report, include the impact (what an attacker can do) and steps to reproduce. (Reason Network, which Huddle forked from, has its own repository and disclosure process.)

## High-priority areas

- Unauthorized users joining a team, reading messages or sessions, or injecting input.
- A team member spoofing another user or machine.
- Another local user or process connecting to the daemon or impersonating it.
- An incoming message causing an agent to act beyond what the user sees in the `<huddle-message>` block.

## Updates

Fixes land on `main` and ship in the next release. Huddle does not auto-update—re-run the install script or rebuild from source to upgrade.
