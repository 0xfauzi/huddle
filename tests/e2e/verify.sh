#!/usr/bin/env bash
# Keep local evidence outside the checkout. Never upload raw traces or daemon state.
set -euo pipefail
cd "$(dirname "$0")/../.."
umask 077
out=$(mktemp -d "${TMPDIR:-/tmp}/huddle-verify.XXXXXXXX")
echo "Private evidence in $out"
git rev-parse HEAD > "$out/revision"
git status --short >> "$out/revision"
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo build --locked
export HUDDLE_E2E_KEEP=1
if (($# == 0)); then set -- doctor history web_drafts web; fi
for suite in "$@"; do
  case "$suite" in
    web_drafts) command=(node tests/e2e/web_drafts.js) ;;
    doctor|history|web) command=(python3 -u "tests/e2e/$suite.py") ;;
    *) echo "Unknown suite $suite" >&2; exit 2 ;;
  esac
  export HUDDLE_WEB_SHOTS="$out/$suite" TMPDIR="$out/$suite/tmp"
  mkdir -p "$TMPDIR"
  echo "Running $suite"
  if ! "${command[@]}" > "$out/$suite/run.log" 2>&1; then
    echo "Failed. Inspect $out/$suite/run.log" >&2
    exit 1
  fi
  tail -1 "$out/$suite/run.log"
done
echo "Review screenshots, traces and logs before merging. Delete the private evidence after review."
