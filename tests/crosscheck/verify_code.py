"""A second implementation of the `huddle verify` code (DESIGN.md, "Key verification"), to check src/verify.rs against.

    python3 -m venv /tmp/v && /tmp/v/bin/pip install blake3==1.0.12 cryptography==51.0.1
    /tmp/v/bin/python tests/crosscheck/verify_code.py

It needs two packages from PyPI: `blake3` (for blake3's derive_key mode) and `cryptography` (for the Ed25519 public
key of a 32-byte secret, as iroh's `SecretKey::from_bytes` makes it). The versions above are the ones it was run with.
It computes the code `the_code_is_pinned` in src/verify.rs pins, and the code with the sides and key order swapped,
and exits 1 if either differs from the pinned words.
"""
import os, sys

from blake3 import blake3
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CONTEXT = "huddle 2026 key verification v1"
PINNED = "found scary widen deck grass watch liver evict acts lurch gear shy"
WORDS = [w for w in open(os.path.join(ROOT, "src", "words.txt")).read().splitlines() if w]


def key(b):
    sk = Ed25519PrivateKey.from_private_bytes(bytes([b]) * 32)
    return sk.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)


def field(s):
    s = s.encode()
    assert len(s) < 256
    return bytes([len(s)]) + s


def digest(team_id, founder, a, b):
    assert a[0] != b[0]
    lo, hi = sorted([a, b], key=lambda side: side[0].encode())
    msg = field(team_id) + founder
    for name, keys in (lo, hi):
        keys = sorted(set(keys))
        msg += field(name) + len(keys).to_bytes(2, "big") + b"".join(keys)
    return blake3(msg, derive_key_context=CONTEXT).digest()


def words(d):
    out = []
    for half in (d[:16], d[16:]):
        x = int.from_bytes(half, "big")
        for _ in range(6):
            out.append(WORDS[x % len(WORDS)])
            x //= len(WORDS)
    return " ".join(out)


ID = "00112233445566778899aabbccddeeff"
got = words(digest(ID, key(1), ("alex", [key(1)]), ("bob", [key(2)])))
swapped = words(digest(ID, key(1), ("bob", [key(2), key(2)]), ("alex", [key(1)])))
print(f"words.txt: {len(WORDS)} words\ncomputed:  {got}\nswapped:   {swapped}\npinned:    {PINNED}")
sys.exit(0 if got == PINNED == swapped and len(WORDS) == 1295 else 1)
