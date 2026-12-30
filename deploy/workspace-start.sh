#!/bin/sh
# Huddle's start for any workspace without a feature or module: run it from the product's start hook (postStartCommand,
# postStart, a startup script). Add --state <folder> if the product keeps a folder other than the home across a
# rebuild, and --origin <https://...> for the provider's own address of port 7317. It never joins a team.
command -v huddle >/dev/null 2>&1 || PATH="$HOME/.local/bin:$PATH"
huddle up --port 7317 "$@" || true
