#!/bin/sh
# Installs huddle from a GitHub release of 0xfauzi/huddle, for macOS and Linux.
#
#   sh install.sh                 the latest release
#   sh install.sh v0.1.0          that release
#   sh install.sh --dir ~/bin     somewhere else (default: ~/.local/bin)
#   sh install.sh --file F        an archive you already have: huddle-<target>.tar.gz
#                                 with its .sha256 file beside it, or the zip GitHub gives for a build's artifact
#
# It downloads the archive for this computer and its .sha256 file, checks the archive against it before unpacking,
# and puts `huddle` in the folder. With a desktop (macOS, or DISPLAY or WAYLAND_DISPLAY set) it then puts Huddle in
# your applications (`huddle setup --app`) and opens your Huddle page, where you start or join a team; HUDDLE_NO_OPEN=1
# skips that. It changes nothing else: no sudo, no shell profile, no service. When there is no release to download, it
# says so and gives the two lines that build Huddle from source instead.
#
# HUDDLE_DOWNLOAD_URL replaces https://github.com/0xfauzi/huddle/releases/download (a mirror, or a test): files are
# then fetched from $HUDDLE_DOWNLOAD_URL/<version>/<file>, and a version must be named.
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
		[ $# -ge 2 ] || fail "--dir needs a folder"
		dir="$2"
		shift 2
		;;
	--dir=*)
		# The shell expands a leading ~ only for `--dir ~/bin`, not for `--dir=~/bin`: done below.
		dir="${1#--dir=}"
		shift
		;;
	--file)
		[ $# -ge 2 ] || fail "--file needs an archive"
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
	-*) fail "unknown option $1 (try --help)" ;;
	*)
		version="$1"
		shift
		;;
	esac
done

[ -n "$dir" ] || fail "--dir needs a folder"
case "$dir" in
"~") dir="$HOME" ;;
"~/"*) dir="$HOME/${dir#"~/"}" ;;
/*) ;;
*) dir="$(pwd)/$dir" ;;
esac

case "$version" in
latest | v[0-9]*) ;;
[0-9]*) version="v$version" ;;
*) fail "a version looks like v0.1.0, not $version" ;;
esac

# The archive for this computer, as .github/workflows/release.yml names them.
os=$(uname -s)
arch=$(uname -m)
case "$arch" in
x86_64 | amd64) arch=x86_64 ;;
arm64 | aarch64) arch=aarch64 ;;
*) fail "no build for this processor ($arch): build from source (README.md)" ;;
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
*) fail "no build for $os here: on Windows use install.ps1; elsewhere build from source (README.md)" ;;
esac
asset="huddle-$target.tar.gz"

if command -v sha256sum >/dev/null 2>&1; then
	hash_of() { sha256sum "$1" | cut -d' ' -f1; }
elif command -v shasum >/dev/null 2>&1; then
	hash_of() { shasum -a 256 "$1" | cut -d' ' -f1; }
else
	fail "neither sha256sum nor shasum is here, so the download cannot be checked"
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
from_source="Build it from source instead (it needs git and Rust 1.85 or later, from https://rustup.rs; the build took
  11 minutes on a 4-core Linux computer):
    git clone https://github.com/$REPO && cd huddle
    cargo install --locked --path . && huddle page"

base="${HUDDLE_DOWNLOAD_URL:-}"
# HTTPS only, unless the person named another place.
proto='=https'
[ -z "$base" ] || proto='=https,http,file'
if [ -n "$base" ]; then
	[ "$version" != latest ] || fail "with HUDDLE_DOWNLOAD_URL, name a version"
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
	[ -f "$file" ] || fail "there is no file $file"
	say "Installing huddle from $file for $target"
	case "$file" in
	*.zip)
		# The zip GitHub gives for a build's artifact holds the archive and its .sha256.
		command -v unzip >/dev/null 2>&1 || fail "unzip is needed to open $file"
		unzip -q -o "$file" "$asset" "$asset.sha256" -d "$tmp" 2>/dev/null ||
			fail "$file does not hold $asset and $asset.sha256: download the one for $target"
		;;
	*)
		[ "$(basename "$file")" = "$asset" ] || fail "$file is not the archive for this computer: it needs $asset"
		[ -f "$file.sha256" ] || fail "$asset.sha256 must be beside $file, to check it against"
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
			fail "no release of huddle is published yet, so there is nothing to download.
  $from_source"
		fi
		fail "there is no release $version of huddle${base:+ at $base}, so there is nothing to download.
  The releases there are: https://github.com/$REPO/releases
  $from_source"
	fi
	[ -z "$base" ] || fail "could not download $url/$asset (or its .sha256)"
	fail "could not download $asset ($version) from github.com/$REPO.
  This needs curl or wget, and a network that reaches github.com. You can also download $asset and
  $asset.sha256 from https://github.com/$REPO/releases in your browser, into one folder, and run
  \`sh install.sh --file <that folder>/$asset\`: it checks the archive and installs it the same way.
  $from_source"
fi
fi

# Check before unpacking: the .sha256 file names this archive and holds its hash.
[ -s "$tmp/$asset.sha256" ] || fail "$asset.sha256 is missing or empty: nothing was installed"
# A file saved on Windows may end its line with a carriage return.
line=$(head -n 1 "$tmp/$asset.sha256" | tr -d '\r')
want=$(printf '%s\n' "$line" | cut -d' ' -f1 | tr 'A-F' 'a-f')
named=$(printf '%s\n' "$line" | sed 's/^[0-9a-fA-F]* [ *]\{0,1\}//')
[ "$named" = "$asset" ] || fail "$asset.sha256 is for \"$named\", not $asset: nothing was installed"
got=$(hash_of "$tmp/$asset")
if [ "$got" != "$want" ]; then
	fail "the download does not match its checksum (expected $want, got $got): nothing was installed"
fi
say "Checksum ok (sha256 $got)"

mkdir "$tmp/unpacked"
tar -xzf "$tmp/$asset" -C "$tmp/unpacked" huddle || fail "could not unpack $asset: nothing was installed"
[ -f "$tmp/unpacked/huddle" ] || fail "$asset holds no huddle program: nothing was installed"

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
	say "This replaced an earlier huddle. If Huddle was running, it goes on with the earlier copy until you run"
	say "\`huddle stop\` (it starts again by itself, as the new one; a live session you host ends)."
fi

case ":$PATH:" in
*":$dir:"*)
	found=$(command -v huddle || true)
	if [ -n "$found" ] && [ "$found" != "$dir/huddle" ]; then
		say "$dir is on your PATH, but another huddle comes first there: $found"
	else
		say "$dir is on your PATH."
	fi
	;;
*)
	say "$dir is not on your PATH. Add this line to your shell's startup file (~/.zshrc, ~/.bashrc) and open a new terminal:"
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
	say "Later, open Huddle from your applications to come back to your Huddle page."
	"$dir/huddle" page || say "The page did not open: run \`$dir/huddle page\` to try again."
else
	say "Next: \`huddle page\` opens your Huddle page, where you start or join a team. Without a screen here (a server over"
	say "SSH, a dev container), start Huddle with \`huddle up\` first:"
	say "https://github.com/$REPO/blob/main/docs/workspaces.md says how to reach the page from your own browser."
fi
