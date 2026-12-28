"""install.sh against a local stand-in for a GitHub release: no network, no GitHub.

    cargo build && python3 tests/e2e/install.py

Packages the debug build as the release workflow does (`huddle-<target>.tar.gz` and its `.sha256`) under a few
stand-in versions, serves them from 127.0.0.1, and checks that install.sh:
- installs the archive for this computer into the folder asked for (or ~/.local/bin), and the program runs;
- says whether that folder is on PATH, and touches nothing outside it (the temporary HOME holds only that folder);
- refuses an archive whose checksum does not match, and a .sha256 file that names another archive, installing nothing;
- reads a .sha256 file with Windows line ends, and takes `--dir=~/bin` as the home folder's bin;
- for a version that does not exist (a 404), says there is no such release and gives the two lines that build from
  source;
- through a file:// URL too;
- with a desktop (DISPLAY set), puts Huddle in the applications and opens the page (the program's own stand-in for the
  browser: HUDDLE_NO_BROWSER), and says how to come back; with HUDDLE_NO_OPEN set, or no desktop, says to run
  `huddle page`;
- from GitHub (stand-in curl and wget on PATH, so no network): with no release published, says so and gives the two
  lines that build from source; when the download fails another way, says what it needs and gives them too; it never
  speaks of a private repository.
Runs install.sh with `sh` (dash where /bin/sh is dash) and with bash. macOS is not covered here.
"""
import hashlib, http.server, os, platform, shutil, subprocess, sys, tarfile, tempfile, threading

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN = os.path.join(ROOT, "target", "debug", "huddle")
SCRIPT = os.path.join(ROOT, "install.sh")
D = tempfile.mkdtemp(prefix="huddle-install-")
REL = os.path.join(D, "rel")
results = []

ARCH = {"x86_64": "x86_64", "amd64": "x86_64", "aarch64": "aarch64", "arm64": "aarch64"}[platform.machine().lower()]
OS = {"Linux": "unknown-linux-musl", "Darwin": "apple-darwin"}[platform.system()]
ASSET = f"huddle-{ARCH}-{OS}.tar.gz"


def check(name, ok, detail=""):
    ok = bool(ok)
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}: {name}" + ("" if ok else f"\n      {detail}"), flush=True)


def release(version, sha=None, named=ASSET):
    d = os.path.join(REL, version)
    os.makedirs(d)
    with tarfile.open(os.path.join(d, ASSET), "w:gz") as t:
        t.add(BIN, arcname="huddle")
    real = hashlib.sha256(open(os.path.join(d, ASSET), "rb").read()).hexdigest()
    with open(os.path.join(d, ASSET + ".sha256"), "w") as f:
        f.write(f"{sha or real}  {named}\n")
    return real


def run(home, *args, shell="sh", path=None, **extra):
    env = {"HOME": home, "PATH": path or os.environ["PATH"], "no_proxy": "127.0.0.1", "NO_PROXY": "127.0.0.1"}
    env.update(extra)
    r = subprocess.run([shell, SCRIPT, *args], env=env, capture_output=True, text=True, timeout=120)
    return r.returncode, r.stdout + r.stderr


def files_under(top):
    return sorted(os.path.relpath(os.path.join(dp, f), top) for dp, _, fs in os.walk(top) for f in fs)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=REL, **k)

    def log_message(self, *a):
        pass


good = release("v9.9.9")
release("v9.9.8", sha="0" * 64)
release("v9.9.7", named="huddle-other.tar.gz")
# v9.9.6: the good archive, its .sha256 with Windows line ends. v9.9.5: the good archive, no .sha256.
for v in ("v9.9.6", "v9.9.5"):
    os.makedirs(os.path.join(REL, v))
    shutil.copy(os.path.join(REL, "v9.9.9", ASSET), os.path.join(REL, v, ASSET))
with open(os.path.join(REL, "v9.9.6", ASSET + ".sha256"), "w", newline="") as f:
    f.write(f"{good}  {ASSET}\r\n")
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Quiet)
threading.Thread(target=server.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{server.server_address[1]}"

try:
    for shell in ("sh", "bash"):
        home = os.path.join(D, f"home-{shell}")
        os.makedirs(home)
        code, out = run(home, "v9.9.9", shell=shell, HUDDLE_DOWNLOAD_URL=URL)
        dest = os.path.join(home, ".local", "bin", "huddle")
        check(f"{shell}: installs into ~/.local/bin", code == 0 and os.access(dest, os.X_OK), out)
        check(f"{shell}: the archive was checked first", f"Checksum ok (sha256 {good})" in out, out)
        check(f"{shell}: the program runs", subprocess.run([dest, "--version"], capture_output=True, text=True)
              .stdout.startswith("huddle "), out)
        check(f"{shell}: says the folder is not on PATH, and how to add it",
              "is not on your PATH" in out and "export PATH=" in out, out)
        check(f"{shell}: nothing else in HOME", files_under(home) == [".local/bin/huddle"], str(files_under(home)))
        # Again, into a folder on PATH: replaces the program in place.
        code, out = run(home, "--dir", os.path.join(home, ".local", "bin"), "9.9.9", shell=shell,
                        path=os.path.join(home, ".local", "bin") + os.pathsep + os.environ["PATH"],
                        HUDDLE_DOWNLOAD_URL=URL)
        check(f"{shell}: again, with the folder on PATH, says so", code == 0 and "is on your PATH." in out, out)
        check(f"{shell}: and leaves one program behind", files_under(home) == [".local/bin/huddle"],
              str(files_under(home)))

    home = os.path.join(D, "home-bad")
    os.makedirs(home)
    code, out = run(home, "v9.9.8", HUDDLE_DOWNLOAD_URL=URL)
    check("a wrong checksum is refused", code != 0 and "does not match its checksum" in out
          and "nothing was installed" in out, out)
    code, out = run(home, "v9.9.7", HUDDLE_DOWNLOAD_URL=URL)
    check("a .sha256 file for another archive is refused", code != 0 and 'is for "huddle-other.tar.gz"' in out, out)
    code, out = run(home, "v1.0.0", HUDDLE_DOWNLOAD_URL=URL)
    check("a version that does not exist: says there is no such release, and how to build from source",
          code != 0 and "there is no release v1.0.0 of huddle" in out and "git clone https://github.com/0xfauzi/huddle"
          in out and "cargo install --locked --path . && huddle page" in out and "private" not in out, out)
    code, out = run(home, "not-a-version")
    check("a version that is not one is refused", code != 0 and "a version looks like v0.1.0" in out, out)
    check("none of them installed anything", files_under(home) == [], str(files_under(home)))

    home = os.path.join(D, "home-crlf")
    os.makedirs(home)
    code, out = run(home, "v9.9.6", "--dir=~/bin", HUDDLE_DOWNLOAD_URL=URL)
    check("a .sha256 file with Windows line ends is read", code == 0 and "Checksum ok" in out, out)
    check("--dir=~/bin is the home folder's bin", files_under(home) == ["bin/huddle"]
          and f'export PATH="{home}/bin:' in out, str(files_under(home)) + out)

    # An archive already at hand (sent by a teammate, or the zip GitHub gives for a build's artifact): --file.
    home = os.path.join(D, "home-given")
    os.makedirs(home)
    given = os.path.join(REL, "v9.9.9", ASSET)
    code, out = run(home, "--file", given)
    check("--file: an archive with its .sha256 beside it is checked and installed", code == 0 and "Checksum ok" in out
          and os.path.exists(os.path.join(home, ".local", "bin", "huddle")), out)
    art = os.path.join(D, "artifact.zip")
    subprocess.run(["zip", "-qj", art, given, given + ".sha256"], check=True)
    code, out = run(home, "--file", art)
    check("--file: the artifact zip is opened, checked and installed, and says it replaced one", code == 0
          and "Checksum ok" in out and "This replaced an earlier huddle" in out, out)
    home = os.path.join(D, "home-given-bad")
    os.makedirs(home)
    code, out = run(home, "--file", os.path.join(REL, "v9.9.8", ASSET))
    check("--file: an archive that does not match its .sha256 is refused", code != 0
          and "does not match its checksum" in out and files_under(home) == [], out)

    home = os.path.join(D, "home-file")
    os.makedirs(home)
    code, out = run(home, "v9.9.9", HUDDLE_DOWNLOAD_URL="file://" + REL)
    check("installs from a file:// URL", code == 0 and os.path.exists(os.path.join(home, ".local", "bin", "huddle")),
          out)

    # With a desktop: Huddle goes in the applications and the page opens. The program starts a daemon in this HOME,
    # stopped again here.
    home = os.path.join(D, "home-desktop")
    os.makedirs(home)
    quiet = dict(HUDDLE_NO_UPDATE="1", HUDDLE_NO_TRAY="1", HUDDLE_RELAYS_URL="http://127.0.0.1:9/none.json")
    code, out = run(home, "v9.9.9", HUDDLE_DOWNLOAD_URL=URL, DISPLAY=":99", HUDDLE_NO_BROWSER="1", **quiet)
    desktop = os.path.join(home, ".local", "share", "applications", "huddle.desktop")
    launch = [l for l in out.splitlines() if l.strip().endswith(".html")]
    check("with a desktop: Huddle is put in the applications and the page opens",
          code == 0 and os.path.exists(desktop) and launch and os.path.exists(launch[-1].strip())
          and "open Huddle from your applications" in out and "Next:" not in out, out)
    subprocess.run([os.path.join(home, ".local", "bin", "huddle"), "stop"], capture_output=True, timeout=60,
                   env={"HOME": home, "PATH": os.environ["PATH"], **quiet})
    home = os.path.join(D, "home-no-open")
    os.makedirs(home)
    code, out = run(home, "v9.9.9", HUDDLE_DOWNLOAD_URL=URL, DISPLAY=":99", HUDDLE_NO_OPEN="1")
    check("with HUDDLE_NO_OPEN: nothing opened, and it says to run huddle page",
          code == 0 and "Next: `huddle page`" in out and "huddle init" not in out
          and files_under(home) == [".local/bin/huddle"], out)

    # From GitHub, with no release published yet: stand-in curl and wget, so nothing reaches the network. This curl
    # answers 404 to the status asked with -w and fails every download, as github.com does with no release.
    fake = os.path.join(D, "fakebin")
    os.makedirs(fake)
    with open(os.path.join(fake, "curl"), "w") as f:
        f.write('#!/bin/sh\ncase "$*" in *http_code*) printf 404; exit 0;; esac\nexit 22\n')
    with open(os.path.join(fake, "wget"), "w") as f:
        f.write("#!/bin/sh\nexit 8\n")
    for name in ("curl", "wget"):
        os.chmod(os.path.join(fake, name), 0o755)
    for shell in ("sh", "bash"):
        code, out = run(os.path.join(D, f"home-none-{shell}"), shell=shell, path=fake + os.pathsep + os.environ["PATH"])
        check(f"{shell}: no release yet: says so, and gives the two lines that build from source",
              code != 0 and "no release of huddle is published yet" in out
              and "git clone https://github.com/0xfauzi/huddle && cd huddle" in out
              and "cargo install --locked --path . && huddle page" in out and "private" not in out and "gh " not in out, out)
    # The network refused: no status at all. Says what the download needs, and still how to build from source.
    with open(os.path.join(fake, "curl"), "w") as f:
        f.write("#!/bin/sh\nexit 7\n")
    code, out = run(os.path.join(D, "home-cut"), "v9.9.9", path=fake + os.pathsep + os.environ["PATH"])
    check("no network: says what it needs, and how to build from source", code != 0
          and "a network that reaches github.com" in out and "cargo install --locked --path ." in out and "private" not in out,
          out)
    check("none of those installed anything", not any(
        os.path.exists(os.path.join(D, h, ".local", "bin", "huddle")) for h in ("home-none-sh", "home-none-bash", "home-cut")))
finally:
    server.shutdown()
    shutil.rmtree(D, ignore_errors=True)

print(f"{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
