# Installs huddle from a GitHub release of 0xfauzi/huddle on Windows (PowerShell 5.1 and 7).
#
#   powershell -ExecutionPolicy Bypass -File install.ps1               latest release
#   powershell -ExecutionPolicy Bypass -File install.ps1 -Version v0.1.0
#
# Downloads the archive and its .sha256 checksum for this machine, verifies the checksum before
# unpacking, and installs huddle.exe in %LOCALAPPDATA%\Programs\huddle (or -Dir). Registers a Start
# menu shortcut (`huddle setup --app`) and opens your Huddle page (set HUDDLE_NO_OPEN=1 to skip).
# Makes no other system changes: doesn't edit PATH or install a service.
#
# Set HUDDLE_DOWNLOAD_URL to override the GitHub releases base URL (requires an explicit version).
param(
    [string]$Version = "latest",
    [string]$Dir = (Join-Path $env:LOCALAPPDATA "Programs\huddle")
)
$ErrorActionPreference = "Stop"
$Repo = "0xfauzi/huddle"
# Windows PowerShell 5.1 on an older .NET may not offer TLS 1.2 by default, which GitHub needs.
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}

function Fail($msg) {
    Write-Host "huddle install: $msg"
    exit 1
}

if ($Version -match '^[0-9]') { $Version = "v$Version" }
if ($Version -ne "latest" -and $Version -notmatch '^v[0-9][0-9A-Za-z.\-]*$') { Fail "invalid version `"$Version`" (expected format like v0.1.0)" }

$arch = $env:PROCESSOR_ARCHITECTURE
if ($env:PROCESSOR_ARCHITEW6432) { $arch = $env:PROCESSOR_ARCHITEW6432 }
switch ($arch) {
    "AMD64" { $target = "x86_64-pc-windows-msvc" }
    "ARM64" { $target = "aarch64-pc-windows-msvc" }
    default { Fail "no prebuilt binary for $arch — build from source instead (see README.md)" }
}
$asset = "huddle-$target.zip"

$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("huddle-install-" + [guid]::NewGuid())
New-Item -ItemType Directory $tmp | Out-Null
try {
    if ($env:HUDDLE_DOWNLOAD_URL) {
        if ($Version -eq "latest") { Fail "HUDDLE_DOWNLOAD_URL requires an explicit version" }
        $url = "$($env:HUDDLE_DOWNLOAD_URL.TrimEnd('/'))/$Version"
    }
    elseif ($Version -eq "latest") { $url = "https://github.com/$Repo/releases/latest/download" }
    else { $url = "https://github.com/$Repo/releases/download/$Version" }
    Write-Host "Installing huddle ($Version) for $target"
    $how = if ($env:HUDDLE_DOWNLOAD_URL) { "from $url" } else { "from GitHub" }
    try {
        $ProgressPreference = "SilentlyContinue"
        foreach ($f in @($asset, "$asset.sha256")) {
            Invoke-WebRequest -UseBasicParsing -Uri "$url/$f" -OutFile (Join-Path $tmp $f)
        }
    } catch {
        # A 404: there is no such release (none published yet, or not that version), so there is nothing to download.
        $status = $null
        try { $status = [int]$_.Exception.Response.StatusCode } catch {}
        $fromSource = "Build from source instead (requires Rust 1.85+ from https://rustup.rs):`n" +
            "    git clone https://github.com/$Repo; cd huddle`n" +
            "    cargo install --path .; huddle page"
        if ($status -eq 404) {
            if ($Version -eq "latest") { Fail ("no GitHub release has been published yet.`n  " + $fromSource) }
            Fail ("release $Version not found.`n" +
                "  Available releases: https://github.com/$Repo/releases`n  " + $fromSource)
        }
        Fail ("could not download $asset ($Version) from github.com/$Repo.`n" +
            "  Requires network access to github.com. Alternatively, download $asset and $asset.sha256 from`n" +
            "  https://github.com/$Repo/releases in your browser, compare (Get-FileHash $asset).Hash with the`n" +
            "  .sha256 file, extract it, and place huddle.exe in a directory on your PATH.`n  " + $fromSource)
    }

    # Check before unpacking: the .sha256 file names this archive and holds its hash.
    $line = (Get-Content -TotalCount 1 (Join-Path $tmp "$asset.sha256")).Trim()
    $want, $named = $line -split '\s+\*?', 2
    if ($named -ne $asset) { Fail "$asset.sha256 is for `"$named`", not ${asset} — nothing installed" }
    $got = (Get-FileHash -Algorithm SHA256 (Join-Path $tmp $asset)).Hash.ToLower()
    if ($got -ne $want.ToLower()) { Fail "checksum mismatch (expected $want, got $got) — nothing installed" }
    Write-Host "Checksum verified (sha256 $got)"

    $unpacked = Join-Path $tmp "unpacked"
    Expand-Archive -Path (Join-Path $tmp $asset) -DestinationPath $unpacked
    $exe = Join-Path $unpacked "huddle.exe"
    if (-not (Test-Path $exe)) { Fail "$asset doesn't contain huddle.exe — nothing installed" }

    New-Item -ItemType Directory -Force $Dir | Out-Null
    $dest = Join-Path $Dir "huddle.exe"
    # A running huddle.exe cannot be overwritten on Windows, but it can be renamed out of the way.
    if (Test-Path $dest) {
        $old = "$dest.old"
        Remove-Item -Force -ErrorAction SilentlyContinue $old
        try { Move-Item -Force $dest $old } catch { Fail "could not replace $dest (is Huddle running? Run ``huddle stop`` and try again)" }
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
        Write-Host "$Dir is not on your PATH. To add it for your user account, run this and open a new terminal:"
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
            Write-Host "To come back later, open Huddle from the Start menu."
            & $dest page
            if ($LASTEXITCODE -ne 0) { Write-Host "Could not open the page automatically — run ``& '$dest' page`` to try again." }
        }
        $ErrorActionPreference = "Stop"
    }
    if (-not $opened) {
        Write-Host "Next: run ``huddle page`` to open your Huddle page and start or join a team."
    }
} finally {
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $tmp
}
