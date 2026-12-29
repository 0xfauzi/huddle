# The way in: pictures of every state

Part C of the redesigned journeys (branch `claude/journey-screens`). Each folder is one size and theme, at device
scale 2: 1440x900, 1280x640 and 720 wide, light and dark. The drawings they follow are journey/pictures/1-6 on the
designs branch.

Taken from the running application, two Huddles on one machine, by `tests/e2e/page_invited.py` with
`INVITED_LOOK=<width>x<height>x2[:dark]`:

- `way-first`, `way-start`, `way-code`, `way-in`: alice's first screen, Start a session, the window's code beside the
  strand, and the live session.
- `way-waiting`: the invitation's row under her strand (drawing 4).
- `way-invited`: bob, with the whole message pasted (drawing 5).
- `way-arrived`: bob arrived on alice's screen, with Check that this is bob and Invite someone else (drawing 6).
- `way-words-alice`, `way-words-bob`: the twelve words, open on both screens at once.
- `way-invite-else`, `way-invite-else-code`, `way-another`: a second invitation.
- `no-*`: an invitation that is not one, and one taken back.
- `project-from-project`: someone already in a team, from the project day's Start a session, the folder filled in.

The states a test computer cannot reach (no Claude Code, no window, no folder, somewhere else, a step that stops,
each refusal, joining) were drawn by the same page over a stand-in for the invitation routes, in the browser only:

- `session-no-claude`, `session-no-window`, `session-no-folder`, `session-far`, `session-vpn`
- `session-steps`: after Confirm, the steps under way; `session-failed`: one stopped, and what stays.
- `invited-joining`; `refused-used`, `refused-late`, `refused-ended`, `refused-offline`, `refused-other_team`,
  `refused-changed`.
