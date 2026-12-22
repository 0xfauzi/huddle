#!/bin/sh
# Installs huddle from a GitHub release of 0xfauzi/huddle, for macOS and Linux.
#
#   sh install.sh                 the latest release
#   sh install.sh v0.1.0          that release
#   sh install.sh --dir ~/bin     somewhere else (default: ~/.local/bin)
#
# It downloads the archive for this computer and its .sha256 file, checks the archive against it before unpacking,
# and puts `huddle` in the folder. With a desktop (macOS, or DISPLAY or WAYLAND_DISPLAY set) it then puts Huddle in
# your applications (`huddle setup --app`) and opens your Huddle page, where you start or join a team; HUDDLE_NO_OPEN=1
# skips that. It changes nothing else: no sudo, no shell profile, no service. A plain download is tried first; while
# the repository is private that is refused, and the GitHub CLI (`gh`, signed in) is used instead.
#
# HUDDLE_DOWNLOAD_URL replaces https://github.com/0xfauzi/huddle/releases/download (a mirror, or a test): files are
# then fetched from $HUDDLE_DOWNLOAD_URL/<version>/<file>, and a version must be named.
set -eu

REPO="0xfauzi/huddle"
version="${HUDDLE_VERSION:-latest}"
dir="${HUDDLE_INSTALL_DIR:-$HOME/.local/bin}"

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
	-h | --help)
		sed -n '2,13p' "$0" 2>/dev/null | sed 's/^# \{0,1\}//'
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

say "Installing huddle ($version) for $target"
if fetch "$url/$asset" "$asset" && fetch "$url/$asset.sha256" "$asset.sha256"; then
	:
elif [ -z "$base" ] && command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
	rm -f "$tmp/$asset" "$tmp/$asset.sha256"
	say "A plain download did not work (while the repository is private it is refused); using the GitHub CLI you are signed in to."
	tag=""
	[ "$version" = latest ] || tag="$version"
	# shellcheck disable=SC2086 # $tag is empty for the latest release, or one word
	gh release download $tag --repo "$REPO" --dir "$tmp" --pattern "$asset" --pattern "$asset.sha256" ||
		fail "gh could not download $asset from $REPO ($version). Check that the release exists and that your GitHub account can see $REPO (gh release list --repo $REPO)."
	[ -s "$tmp/$asset" ] && [ -s "$tmp/$asset.sha256" ] ||
		fail "gh did not download both $asset and $asset.sha256 from $REPO ($version): nothing was installed"
	how="with gh"
else
	if [ -n "$base" ]; then
		fail "could not download $url/$asset (or its .sha256)"
	fi
	fail "could not download $asset ($version) from github.com/$REPO.
  A plain download did not work: while the repository is private it is refused, and it also needs curl or wget
  and a network that reaches github.com. Either:
  - install the GitHub CLI (https://cli.github.com), run \`gh auth login\` with an account that can see $REPO, and run this again; or
  - download $asset and $asset.sha256 from the release page in your browser, check the archive with
    \`shasum -a 256 -c $asset.sha256\`, unpack it with \`tar -xzf $asset\`, and move \`huddle\` into a folder on your PATH; or
  - build from source (README.md)."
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
# Copied beside the old one and then renamed over it, so a running huddle keeps working until it restarts.
cp "$tmp/unpacked/huddle" "$dir/.huddle.new"
chmod 755 "$dir/.huddle.new"
mv -f "$dir/.huddle.new" "$dir/huddle"
installed=$("$dir/huddle" --version 2>/dev/null || true)
say "Installed $dir/huddle ($how)${installed:+: $installed}"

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
	say "Next: \`huddle init <team> --as <you>\` to start a team, or \`huddle join <link> --as <you>\` to join one."
fi
