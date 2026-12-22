# Installs huddle from a GitHub release of 0xfauzi/huddle, for Windows (written for PowerShell 5.1 and 7; run in neither yet).
#
#   powershell -ExecutionPolicy Bypass -File install.ps1               the latest release
#   powershell -ExecutionPolicy Bypass -File install.ps1 -Version v0.1.0
#
# It downloads the archive for this computer and its .sha256 file, checks the archive against it before unpacking, and
# puts huddle.exe in %LOCALAPPDATA%\Programs\huddle (or -Dir). It then puts Huddle in the Start menu (`huddle setup
# --app`) and opens your Huddle page, where you start or join a team; HUDDLE_NO_OPEN=1 skips that. It changes nothing
# else: not PATH, no service. A plain download is tried first; while the repository is private that
# is refused, and the GitHub CLI (`gh`, signed in) is used instead. Not run on Windows yet (unverified).
param(
    [string]$Version = "latest",
    [string]$Dir = (Join-Path $env:LOCALAPPDATA "Programs\huddle")
)
$ErrorActionPreference = "Stop"
$Repo = "0xfauzi/huddle"
# Windows PowerShell 5.1 on an older .NET may not offer TLS 1.2 by default, which GitHub needs (unverified on Windows).
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}

function Fail($msg) {
    Write-Host "huddle install: $msg"
    exit 1
}

if ($Version -match '^[0-9]') { $Version = "v$Version" }
if ($Version -ne "latest" -and $Version -notmatch '^v[0-9][0-9A-Za-z.\-]*$') { Fail "a version looks like v0.1.0, not $Version" }

$arch = $env:PROCESSOR_ARCHITECTURE
if ($env:PROCESSOR_ARCHITEW6432) { $arch = $env:PROCESSOR_ARCHITEW6432 }
switch ($arch) {
    "AMD64" { $target = "x86_64-pc-windows-msvc" }
    "ARM64" { $target = "aarch64-pc-windows-msvc" }
    default { Fail "no build for this processor ($arch): build from source (README.md)" }
}
$asset = "huddle-$target.zip"

$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("huddle-install-" + [guid]::NewGuid())
New-Item -ItemType Directory $tmp | Out-Null
try {
    if ($Version -eq "latest") { $url = "https://github.com/$Repo/releases/latest/download" }
    else { $url = "https://github.com/$Repo/releases/download/$Version" }
    Write-Host "Installing huddle ($Version) for $target"
    $how = "from GitHub"
    try {
        $ProgressPreference = "SilentlyContinue"
        foreach ($f in @($asset, "$asset.sha256")) {
            Invoke-WebRequest -UseBasicParsing -Uri "$url/$f" -OutFile (Join-Path $tmp $f)
        }
    } catch {
        $gh = Get-Command gh -ErrorAction SilentlyContinue
        $signedIn = $false
        if ($gh) {
            # In Windows PowerShell 5.1 a native program's redirected stderr becomes an error record, which "Stop" would
            # turn into a terminating error: only the exit code is wanted here.
            $ErrorActionPreference = "Continue"
            try { & gh auth status *> $null } catch {}
            $signedIn = ($LASTEXITCODE -eq 0)
            $ErrorActionPreference = "Stop"
        }
        if (-not $signedIn) {
            Fail ("could not download $asset ($Version) from github.com/$Repo.`n" +
                "  A plain download did not work: while the repository is private it is refused, and it also needs a network`n" +
                "  that reaches github.com. Either:`n" +
                "  - install the GitHub CLI (https://cli.github.com), run ``gh auth login`` with an account that can see $Repo, and run this again; or`n" +
                "  - download $asset and $asset.sha256 from the release page in your browser, compare`n" +
                "    (Get-FileHash $asset).Hash with the first word of the .sha256 file, unzip it, and put huddle.exe in a folder on your PATH; or`n" +
                "  - build from source (README.md).")
        }
        Write-Host "A plain download did not work (while the repository is private it is refused); using the GitHub CLI you are signed in to."
        Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $tmp $asset), (Join-Path $tmp "$asset.sha256")
        $ghArgs = @("release", "download")
        if ($Version -ne "latest") { $ghArgs += $Version }
        $ghArgs += @("--repo", $Repo, "--dir", $tmp, "--pattern", $asset, "--pattern", "$asset.sha256")
        $ErrorActionPreference = "Continue"
        & gh @ghArgs
        $ErrorActionPreference = "Stop"
        if ($LASTEXITCODE -ne 0) { Fail "gh could not download $asset from $Repo ($Version). Check that the release exists and that your GitHub account can see $Repo (gh release list --repo $Repo)." }
        if (-not ((Test-Path (Join-Path $tmp $asset)) -and (Test-Path (Join-Path $tmp "$asset.sha256")))) {
            Fail "gh did not download both $asset and $asset.sha256 from $Repo ($Version): nothing was installed"
        }
        $how = "with gh"
    }

    # Check before unpacking: the .sha256 file names this archive and holds its hash.
    $line = (Get-Content -TotalCount 1 (Join-Path $tmp "$asset.sha256")).Trim()
    $want, $named = $line -split '\s+\*?', 2
    if ($named -ne $asset) { Fail "$asset.sha256 is for `"$named`", not ${asset}: nothing was installed" }
    $got = (Get-FileHash -Algorithm SHA256 (Join-Path $tmp $asset)).Hash.ToLower()
    if ($got -ne $want.ToLower()) { Fail "the download does not match its checksum (expected $want, got $got): nothing was installed" }
    Write-Host "Checksum ok (sha256 $got)"

    $unpacked = Join-Path $tmp "unpacked"
    Expand-Archive -Path (Join-Path $tmp $asset) -DestinationPath $unpacked
    $exe = Join-Path $unpacked "huddle.exe"
    if (-not (Test-Path $exe)) { Fail "$asset holds no huddle.exe: nothing was installed" }

    New-Item -ItemType Directory -Force $Dir | Out-Null
    $dest = Join-Path $Dir "huddle.exe"
    # A running huddle.exe cannot be overwritten on Windows, but it can be renamed out of the way.
    if (Test-Path $dest) {
        $old = "$dest.old"
        Remove-Item -Force -ErrorAction SilentlyContinue $old
        try { Move-Item -Force $dest $old } catch { Fail "could not replace $dest (is it running? run ``huddle stop`` and try again)" }
    }
    Copy-Item $exe $dest
    $installed = ""
    try { $installed = (& $dest --version) } catch {}
    Write-Host "Installed $dest ($how) $installed"

    $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
    $onPath = ($env:Path -split ';') + ($userPath -split ';') | Where-Object { $_ -and ($_.TrimEnd('\') -ieq $Dir.TrimEnd('\')) }
    if ($onPath) {
        Write-Host "$Dir is on your PATH."
    } else {
        Write-Host "$Dir is not on your PATH. To add it for your account, run this and open a new terminal:"
        # Inside single quotes an apostrophe is written twice (a folder such as C:\Users\O'Brien).
        $quotedDir = $Dir -replace "'", "''"
        Write-Host "  [Environment]::SetEnvironmentVariable('Path', [Environment]::GetEnvironmentVariable('Path', 'User') + ';$quotedDir', 'User')"
    }
    # Put Huddle in the Start menu and open its page, where a team is started or joined. HUDDLE_NO_OPEN skips that.
    $opened = $false
    if (-not $env:HUDDLE_NO_OPEN) {
        $ErrorActionPreference = "Continue"
        & $dest setup --app
        if ($LASTEXITCODE -eq 0) {
            $opened = $true
            Write-Host "Later, open Huddle from the Start menu to come back to your Huddle page."
            & $dest page
            if ($LASTEXITCODE -ne 0) { Write-Host "The page did not open: run ``& '$dest' page`` to try again." }
        }
        $ErrorActionPreference = "Stop"
    }
    if (-not $opened) {
        Write-Host "Next: ``huddle init <team> --as <you>`` to start a team, or ``huddle join <link> --as <you>`` to join one."
    }
} finally {
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $tmp
}
