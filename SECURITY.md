# Security

Please report vulnerabilities in Huddle privately through
[GitHub's private reporting for this repository](https://github.com/0xfauzi/huddle/security/advisories/new), not in a
public issue. Say what an attacker can do and how to reproduce it. (Reason Network, which Huddle forked, has its own
repository and reporting.)

What matters most:

- Someone outside a team joining it, reading its messages or sessions, or sending into it.
- A team member speaking for another person or machine.
- Another local user or process talking to the daemon, or posing as it.
- A message making an agent do more than its user would see in the `<huddle-message>` block.

Fixes land on the main branch and go out with the next release. Nothing updates itself: install the new release, or
rebuild from source.
