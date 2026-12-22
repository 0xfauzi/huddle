"""install.sh against a local stand-in for a GitHub release: no network, no GitHub.

    cargo build && python3 tests/e2e/install.py

Packages the debug build as the release workflow does (`huddle-<target>.tar.gz` and its `.sha256`) under a few
stand-in versions, serves them from 127.0.0.1, and checks that install.sh:
- installs the archive for this computer into the folder asked for (or ~/.local/bin), and the program runs;
- says whether that folder is on PATH, and touches nothing outside it (the temporary HOME holds only that folder);
- refuses an archive whose checksum does not match, and a .sha256 file that names another archive, installing nothing;
- reads a .sha256 file with Windows line ends, and takes `--dir=~/bin` as the home folder's bin;
- fails with a plain message for a version that does not exist;
- through a file:// URL too;
- with a desktop (DISPLAY set), puts Huddle in the applications and opens the page (the program's own stand-in for the
  browser: HUDDLE_NO_BROWSER), and says how to come back; with HUDDLE_NO_OPEN set, or no desktop, says what to type;
- falls back to `gh release download` (a stand-in `gh` on PATH) when a plain download is refused, with the version
  named or not, and checks that download the same way (and says so when it lacks the .sha256); with gh not signed in,
  says what to do.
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
    check("a version that does not exist fails plainly", code != 0 and "could not download" in out, out)
    code, out = run(home, "not-a-version")
    check("a version that is not one is refused", code != 0 and "a version looks like v0.1.0" in out, out)
    check("none of them installed anything", files_under(home) == [], str(files_under(home)))

    home = os.path.join(D, "home-crlf")
    os.makedirs(home)
    code, out = run(home, "v9.9.6", "--dir=~/bin", HUDDLE_DOWNLOAD_URL=URL)
    check("a .sha256 file with Windows line ends is read", code == 0 and "Checksum ok" in out, out)
    check("--dir=~/bin is the home folder's bin", files_under(home) == ["bin/huddle"]
          and f'export PATH="{home}/bin:' in out, str(files_under(home)) + out)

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
    check("with HUDDLE_NO_OPEN: nothing opened, and it says what to type",
          code == 0 and "Next:" in out and files_under(home) == [".local/bin/huddle"], out)

    # A plain download refused: the GitHub CLI, signed in, downloads instead. Its stand-in copies from REL and logs.
    fake = os.path.join(D, "fakebin")
    os.makedirs(fake)
    log = os.path.join(D, "gh.log")
    with open(os.path.join(fake, "gh"), "w") as f:
        f.write(f"""#!/bin/sh
echo "$*" >> {log}
[ "$1 $2" = "auth status" ] && exit 0
shift 2
tag=v9.9.9; dir=; pats=
while [ $# -gt 0 ]; do case "$1" in --repo) shift 2;; --dir) dir=$2; shift 2;; --pattern) pats="$pats $2"; shift 2;;
  *) tag=$1; shift;; esac; done
# As the real one: a pattern that matches no file of the release is skipped, as long as one matches.
got=0
for p in $pats; do cp "{REL}/$tag/$p" "$dir/" 2>/dev/null && got=1; done
[ $got = 1 ]
""")
    os.chmod(os.path.join(fake, "gh"), 0o755)
    # curl and wget that always fail stand in for github.com refusing a private repository.
    for name in ("curl", "wget"):
        with open(os.path.join(fake, name), "w") as f:
            f.write("#!/bin/sh\nexit 22\n")
        os.chmod(os.path.join(fake, name), 0o755)
    path = fake + os.pathsep + os.environ["PATH"]
    home = os.path.join(D, "home-gh")
    os.makedirs(home)
    code, out = run(home, path=path)
    check("refused plain download: gh downloads the latest release", code == 0 and "(with gh)" in out
          and os.path.exists(os.path.join(home, ".local", "bin", "huddle")), out)
    calls = open(log).read().splitlines()
    check("gh was asked for this computer's archive and checksum from 0xfauzi/huddle, no version named",
          f"release download --repo 0xfauzi/huddle --dir" in calls[-1]
          and f"--pattern {ASSET} --pattern {ASSET}.sha256" in calls[-1], str(calls))
    code, out = run(os.path.join(D, "home-gh2"), "v9.9.8", path=path)
    check("a gh download is checked too: a wrong checksum is refused", code != 0
          and "does not match its checksum" in out, out)
    check("gh was asked for that version", "release download v9.9.8 --repo 0xfauzi/huddle" in open(log).read(),
          open(log).read())
    code, out = run(os.path.join(D, "home-gh3"), "v9.9.5", path=path)
    check("a gh download without the .sha256 says so and installs nothing", code != 0
          and "did not download both" in out and "nothing was installed" in out
          and not os.path.exists(os.path.join(D, "home-gh3", ".local", "bin", "huddle")), out)
    no_gh = os.path.join(D, "nogh")
    os.makedirs(no_gh)
    for name in ("curl", "wget"):
        shutil.copy(os.path.join(fake, name), os.path.join(no_gh, name))
    with open(os.path.join(no_gh, "gh"), "w") as f:
        f.write("#!/bin/sh\nexit 1\n")
    os.chmod(os.path.join(no_gh, "gh"), 0o755)
    code, out = run(os.path.join(D, "home-none"), path=no_gh + os.pathsep + os.environ["PATH"])
    check("with gh not signed in, says what to do", code != 0 and "gh auth login" in out
          and "build from source" in out, out)
finally:
    server.shutdown()
    shutil.rmtree(D, ignore_errors=True)

print(f"{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
