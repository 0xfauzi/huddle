#!/bin/sh
# The dev container feature's build step, run as root while the image is built. It puts the huddle binary in
# /usr/local/bin and makes the folder the state volume is mounted on, owned by the container's user. It makes no
# identity and holds nothing secret: every container built from this image would share both. `huddle up` (the
# feature's postStartCommand) does the rest at each start.
set -eu

version="${VERSION:-latest}"
base="${DOWNLOADURL:-}"
user="${_REMOTE_USER:-root}"

fail() {
	echo "huddle feature: $*" >&2
	exit 1
}

case "$(uname -m)" in
x86_64 | amd64) target=x86_64-unknown-linux-musl ;;
arm64 | aarch64) target=aarch64-unknown-linux-musl ;;
*) fail "no build for this processor ($(uname -m))" ;;
esac
asset="huddle-$target.tar.gz"
if [ -n "$base" ]; then
	[ "$version" != latest ] || fail "with downloadUrl, name a version"
	url="$base/$version"
elif [ "$version" = latest ]; then
	url="https://github.com/0xfauzi/huddle/releases/latest/download"
else
	url="https://github.com/0xfauzi/huddle/releases/download/$version"
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
command -v curl >/dev/null 2>&1 || fail "curl is needed (add the common-utils feature, or curl to the image)"
curl -fsSL --retry 2 -o "$tmp/$asset" "$url/$asset" || fail "could not download $url/$asset"
curl -fsSL --retry 2 -o "$tmp/$asset.sha256" "$url/$asset.sha256" || fail "could not download $url/$asset.sha256"
want=$(cut -d' ' -f1 <"$tmp/$asset.sha256")
have=$(sha256sum "$tmp/$asset" | cut -d' ' -f1)
[ "$want" = "$have" ] || fail "$asset does not match its .sha256: not installed"
tar -xzf "$tmp/$asset" -C "$tmp"
bin=$(find "$tmp" -type f -name huddle | head -n 1)
[ -n "$bin" ] || fail "no huddle binary in $asset"
install -m 0755 "$bin" /usr/local/bin/huddle

# The volume's mount point. Docker gives a new, empty named volume the owner and mode of this folder.
mkdir -p /var/lib/huddle
chown "$user" /var/lib/huddle 2>/dev/null || fail "no user $user in the image"
chmod 0700 /var/lib/huddle
echo "huddle feature: installed $(/usr/local/bin/huddle --version 2>/dev/null || echo huddle) for $user"
