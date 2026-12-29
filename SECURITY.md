# Security

Please do not write how a vulnerability in Huddle works in a public issue. If this repository's
[Security page](https://github.com/0xfauzi/huddle/security) shows "Report a vulnerability", use that: only the
maintainers read it. If it does not, open an issue that says only that you found a security problem, with no details,
and we will arrange a private way to hear the rest. Say there what an attacker can do and how to reproduce it. (Reason
Network, which Huddle forked, has its own repository and reporting.)

What matters most:

- Someone outside a team joining it, reading its messages or sessions, or sending into it.
- A team member speaking for another person or machine.
- Another local user or process talking to the daemon, or posing as it.
- A message making an agent do more than its user would see in the `<huddle-message>` block.

Fixes land on the main branch and go out with the next release. Nothing updates itself: install the new release, or
rebuild from source.
