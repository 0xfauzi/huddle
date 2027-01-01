#!/bin/sh
# Installs huddle from a GitHub release of 0xfauzi/huddle (macOS and Linux).
#
#   sh install.sh                 latest release
#   sh install.sh v0.1.0          specific release
#   sh install.sh --dir ~/bin     custom install directory (default: ~/.local/bin)
#   sh install.sh --file F        local archive (huddle-<target>.tar.gz + .sha256,
#                                 or a GitHub Actions artifact zip)
#
# Downloads the archive and its .sha256 checksum for this machine, verifies the
# checksum before unpacking, and installs `huddle`. On a desktop (macOS, or X11/
# Wayland), registers the app launcher (`huddle setup --app`) and opens your
# Huddle page (set HUDDLE_NO_OPEN=1 to skip). Makes no other system changes: no
# sudo, no shell profile edits, and no background service.
#
# Set HUDDLE_DOWNLOAD_URL to override the GitHub releases base URL (requires an
# explicit version).
set -eu

REPO="0xfauzi/huddle"
version="${HUDDLE_VERSION:-latest}"
dir="${HUDDLE_INSTALL_DIR:-$HOME/.local/bin}"
file=""

say() { printf '%s\n' "$*"; }
fail() {
	printf 'huddle install: %s\n' "$*" >&2
	exit 1
}

while [ $# -gt 0 ]; do
	case "$1" in
	--dir)
		[ $# -ge 2 ] || fail "--dir requires a directory path"
		dir="$2"
		shift 2
		;;
	--dir=*)
		# The shell expands a leading ~ only for `--dir ~/bin`, not for `--dir=~/bin`: done below.
		dir="${1#--dir=}"
		shift
		;;
	--file)
		[ $# -ge 2 ] || fail "--file requires an archive path"
		file="$2"
		shift 2
		;;
	--file=*)
		file="${1#--file=}"
		shift
		;;
	-h | --help)
		sed -n '2,15p' "$0" 2>/dev/null | sed 's/^# \{0,1\}//'
		exit 0
		;;
	-*) fail "unknown option: $1 (try --help)" ;;
	*)
		version="$1"
		shift
		;;
	esac
done

[ -n "$dir" ] || fail "--dir requires a directory path"
case "$dir" in
"~") dir="$HOME" ;;
"~/"*) dir="$HOME/${dir#"~/"}" ;;
/*) ;;
*) dir="$(pwd)/$dir" ;;
esac

case "$version" in
latest | v[0-9]*) ;;
[0-9]*) version="v$version" ;;
*) fail "invalid version \"$version\" (expected format like v0.1.0)" ;;
esac

# The archive for this computer, as .github/workflows/release.yml names them.
os=$(uname -s)
arch=$(uname -m)
case "$arch" in
x86_64 | amd64) arch=x86_64 ;;
arm64 | aarch64) arch=aarch64 ;;
*) fail "no prebuilt binary for $arch — build from source instead (see README.md)" ;;
esac
case "$os" in
Darwin)
	# A shell under Rosetta says x86_64 on an Apple silicon Mac: take the native build.
	if [ "$arch" = x86_64 ] && [ "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" = 1 ]; then
		arch=aarch64
	fi
	target="$arch-apple-darwin"
	;;
Linux) target="$arch-unknown-linux-musl" ;;
*) fail "no prebuilt binary for $os — on Windows use install.ps1; elsewhere build from source (see README.md)" ;;
esac
asset="huddle-$target.tar.gz"

if command -v sha256sum >/dev/null 2>&1; then
	hash_of() { sha256sum "$1" | cut -d' ' -f1; }
elif command -v shasum >/dev/null 2>&1; then
	hash_of() { shasum -a 256 "$1" | cut -d' ' -f1; }
else
	fail "neither sha256sum nor shasum is installed; cannot verify download checksum"
fi

tmp=$(mktemp -d 2>/dev/null || mktemp -d -t huddle)
trap 'rm -rf "$tmp"' EXIT
# An interrupt ends the script (and so runs the EXIT trap): a trap alone would carry on after it.
trap 'exit 130' INT
trap 'exit 143' TERM

# A plain download of one file into $tmp; fails quietly.
fetch() {
	if command -v curl >/dev/null 2>&1; then
		curl -fsSL --proto "$proto" --retry 2 -o "$tmp/$2" "$1" 2>/dev/null
	elif command -v wget >/dev/null 2>&1; then
		# HTTPS only, as with curl, where this wget can be told so (BusyBox's cannot; it is then not used).
		if [ "$proto" = '=https' ]; then
			wget --help 2>&1 | grep -q -- --https-only || return 1
			wget -q --https-only -O "$tmp/$2" "$1"
		else
			wget -q -O "$tmp/$2" "$1"
		fi
	else
		return 1
	fi
}

# The HTTP status a URL answers with ("404": no such file), or nothing when it cannot be asked (no curl, no network).
status() {
	command -v curl >/dev/null 2>&1 || return 0
	curl -sSL --proto "$proto" -o /dev/null -w '%{http_code}' "$1" 2>/dev/null || true
}

# What to do when there is nothing to download: build from source, in two lines.
from_source="Build from source instead (requires git and Rust 1.85+ from https://rustup.rs; ~11 minutes on a
  4-core Linux machine):
    git clone https://github.com/$REPO && cd huddle
    cargo install --locked --path . && huddle page"

base="${HUDDLE_DOWNLOAD_URL:-}"
# HTTPS only, unless the person named another place.
proto='=https'
[ -z "$base" ] || proto='=https,http,file'
if [ -n "$base" ]; then
	[ "$version" != latest ] || fail "HUDDLE_DOWNLOAD_URL requires an explicit version"
	url="$base/$version"
	how="from $base"
elif [ "$version" = latest ]; then
	url="https://github.com/$REPO/releases/latest/download"
	how="from GitHub"
else
	url="https://github.com/$REPO/releases/download/$version"
	how="from GitHub"
fi

if [ -n "$file" ]; then
	case "$file" in /*) ;; *) file="$(pwd)/$file" ;; esac
	[ -f "$file" ] || fail "file not found: $file"
	say "Installing huddle from $file ($target)"
	case "$file" in
	*.zip)
		# The zip GitHub gives for a build's artifact holds the archive and its .sha256.
		command -v unzip >/dev/null 2>&1 || fail "unzip is required to extract $file"
		unzip -q -o "$file" "$asset" "$asset.sha256" -d "$tmp" 2>/dev/null ||
			fail "$file doesn't contain $asset and $asset.sha256 — download the artifact for $target"
		;;
	*)
		[ "$(basename "$file")" = "$asset" ] || fail "$file doesn't match this machine's target (expected $asset)"
		[ -f "$file.sha256" ] || fail "$asset.sha256 must be alongside $file for checksum verification"
		cp "$file" "$tmp/$asset"
		cp "$file.sha256" "$tmp/$asset.sha256"
		;;
	esac
	how="from $file"
else
say "Installing huddle ($version) for $target"
if ! { fetch "$url/$asset" "$asset" && fetch "$url/$asset.sha256" "$asset.sha256"; }; then
	if [ "$(status "$url/$asset")" = 404 ]; then
		if [ "$version" = latest ]; then
			fail "no GitHub release has been published yet.
  $from_source"
		fi
		fail "release $version not found${base:+ at $base}.
  Available releases: https://github.com/$REPO/releases
  $from_source"
	fi
	[ -z "$base" ] || fail "could not download $url/$asset (or its .sha256)"
	fail "could not download $asset ($version) from github.com/$REPO.
  Requires curl or wget and network access to github.com. Alternatively, download $asset and
  $asset.sha256 from https://github.com/$REPO/releases in your browser into the same folder, then run:
    sh install.sh --file <folder>/$asset
  $from_source"
fi
fi

# Check before unpacking: the .sha256 file names this archive and holds its hash.
[ -s "$tmp/$asset.sha256" ] || fail "$asset.sha256 is missing or empty — nothing installed"
# A file saved on Windows may end its line with a carriage return.
line=$(head -n 1 "$tmp/$asset.sha256" | tr -d '\r')
want=$(printf '%s\n' "$line" | cut -d' ' -f1 | tr 'A-F' 'a-f')
named=$(printf '%s\n' "$line" | sed 's/^[0-9a-fA-F]* [ *]\{0,1\}//')
[ "$named" = "$asset" ] || fail "$asset.sha256 is for \"$named\", not $asset — nothing installed"
got=$(hash_of "$tmp/$asset")
if [ "$got" != "$want" ]; then
	fail "checksum mismatch (expected $want, got $got) — nothing installed"
fi
say "Checksum verified (sha256 $got)"

mkdir "$tmp/unpacked"
tar -xzf "$tmp/$asset" -C "$tmp/unpacked" huddle || fail "could not extract $asset — nothing installed"
[ -f "$tmp/unpacked/huddle" ] || fail "$asset doesn't contain a huddle binary — nothing installed"

mkdir -p "$dir"
earlier=""
[ -f "$dir/huddle" ] && earlier=1
# Copied beside the old one and then renamed over it, so a running huddle keeps working until it restarts.
cp "$tmp/unpacked/huddle" "$dir/.huddle.new"
chmod 755 "$dir/.huddle.new"
mv -f "$dir/.huddle.new" "$dir/huddle"
installed=$("$dir/huddle" --version 2>/dev/null || true)
say "Installed $dir/huddle ($how)${installed:+: $installed}"
if [ -n "$earlier" ]; then
	say "Replaced an existing huddle binary. If Huddle is already running, it will keep using the old"
	say "version until you run \`huddle stop\` (it restarts automatically; any live session you host will end)."
fi

case ":$PATH:" in
*":$dir:"*)
	found=$(command -v huddle || true)
	if [ -n "$found" ] && [ "$found" != "$dir/huddle" ]; then
		say "$dir is on your PATH, but another huddle binary takes precedence: $found"
	else
		say "$dir is on your PATH."
	fi
	;;
*)
	say "$dir is not on your PATH. Add this to your shell profile (~/.zshrc or ~/.bashrc) and open a new terminal:"
	say "  export PATH=\"$dir:\$PATH\""
	;;
esac

# With a desktop to show it on, put Huddle in the applications and open its page, where a team is started or joined.
# Without one (a server over SSH), or with HUDDLE_NO_OPEN set, say what to type instead.
desktop=""
if [ -z "${HUDDLE_NO_OPEN:-}" ]; then
	if [ "$os" = Darwin ] || [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
		desktop=1
	fi
fi
if [ -n "$desktop" ] && "$dir/huddle" setup --app; then
	say "To come back later, open Huddle from your applications menu."
	"$dir/huddle" page || say "Could not open the page automatically — run \`$dir/huddle page\` to try again."
else
	say "Next: run \`huddle page\` to open your Huddle page and start or join a team. On a headless machine"
	say "(SSH server or dev container), run \`huddle up\` first — see:"
	say "https://github.com/$REPO/blob/main/docs/workspaces.md"
fi
