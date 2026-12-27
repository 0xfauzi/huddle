//! Opening Huddle without a terminal (see DESIGN.md, "Opening Huddle without a terminal"): the program in a fixed
//! place, and the app entry a person clicks. The entry is a minimal `Huddle.app` in `~/Applications` on macOS, a Start
//! menu shortcut on Windows, and a `.desktop` file on Linux. Each runs `huddle page --app`, which does what
//! `huddle page` does and shows a native message when the page cannot open (`crate::open`).
//!
//! `setup` writes the entry with the login service, and `setup --app` alone writes only the entry; `setup --remove`
//! takes the entry away, and the copy of the program that setup made. No step needs administrator rights: every file
//! is in the person's own folders.

use super::*;
use anyhow::bail;

/// What every entry runs.
pub const ENTRY_ARGS: [&str; 2] = ["page", "--app"];

/// The program's fixed place: where install.sh and install.ps1 put it unless told otherwise.
pub fn fixed_exe() -> PathBuf {
    fixed_exe_for(&home(), std::env::var_os("LOCALAPPDATA").map(PathBuf::from))
}

fn fixed_exe_for(home: &Path, local_app_data: Option<PathBuf>) -> PathBuf {
    if cfg!(windows) {
        local_app_data
            .unwrap_or_else(|| home.join("AppData").join("Local"))
            .join("Programs")
            .join("huddle")
            .join("huddle.exe")
    } else {
        home.join(".local").join("bin").join("huddle")
    }
}

/// Whether `exe` sits where a download or an unpacked archive lands, so that a service or an entry pointing at it would
/// break when the folder is cleaned up: under Downloads or Desktop, in the temporary folder, on a mounted disk image
/// (`/Volumes`), or where macOS runs a quarantined program from (`AppTranslocation`).
pub fn transient(exe: &Path, home: &Path, temp: &Path) -> bool {
    transient_kind(exe, home, temp).is_some()
}

/// Which kind of passing folder `exe` sits in, in words for a person: `None` when it is none. A home that is itself in
/// the temporary folder (a test's, a sandbox's) is still a home: only its Downloads and Desktop count there.
fn transient_kind(exe: &Path, home: &Path, temp: &Path) -> Option<&'static str> {
    let low = |p: &Path| {
        let s = p.display().to_string().replace('\\', "/");
        if cfg!(windows) { s.to_lowercase() } else { s }
    };
    let exe_s = low(exe);
    let within = |s: &str, dir: &Path| {
        let d = low(dir);
        let d = d.trim_end_matches('/');
        !d.is_empty() && s.starts_with(&format!("{d}/"))
    };
    let under = |dir: &Path| within(&exe_s, dir);
    let home_in_temp = within(&low(home), temp);
    if under(&home.join("Downloads")) {
        Some("the Downloads folder")
    } else if under(&home.join("Desktop")) {
        Some("the Desktop")
    } else if exe_s.contains("/AppTranslocation/") {
        Some("the folder macOS runs it from until it is moved")
    } else if exe_s.starts_with("/Volumes/") {
        Some("the disk image it came on")
    } else if (under(temp) && !(home_in_temp && under(home))) || exe_s.starts_with("/private/var/folders/") {
        Some("the temporary folder")
    } else {
        None
    }
}

/// The temporary folder as the program's own path would spell it (macOS's `/var` is `/private/var`).
fn temp_dir() -> PathBuf {
    let t = std::env::temp_dir();
    if cfg!(windows) { t } else { t.canonicalize().unwrap_or(t) }
}

/// Whether the program now running is in a download folder.
pub fn running_transient(exe: &Path) -> bool {
    transient(exe, &home(), &temp_dir())
}

/// Where the record of setup's copy is kept: the path of the copy, and what it was (`stamp`), so `setup --remove` takes
/// away only a copy setup made and nobody changed since (never one install.sh or the person put there, before or after).
fn copy_record() -> PathBuf {
    paths::home().join("program-copy")
}

/// What tells the file setup wrote from one put in its place later: its content's hash, and when it was written (an
/// installer may put the same version there again, and the file is then the installer's).
fn stamp(path: &Path) -> Result<String> {
    let at = std::fs::metadata(path)?.modified()?.duration_since(std::time::UNIX_EPOCH)?.as_nanos();
    Ok(format!("{} {at}", blake3::hash(&std::fs::read(path)?).to_hex()))
}

fn record_copy(record: &Path, copy: &Path) -> Result<()> {
    std::fs::write(record, format!("{}\n{}\n", copy.display(), stamp(copy)?))?;
    Ok(())
}

/// The program setup points the agents, the service and the entry at: `exe`, or, when `exe` runs from a download
/// folder, its copy in the fixed place, made here unless `dry`. The line says what was (or would be) copied.
pub fn settle(exe: &Path, dry: bool) -> Result<(PathBuf, Option<String>)> {
    if !running_transient(exe) {
        return Ok((exe.to_path_buf(), None));
    }
    let fixed = fixed_exe();
    if same_file_content(exe, &fixed) {
        return Ok((fixed, None));
    }
    let line = format!(
        "copied {} to {}, so what starts Huddle does not depend on {}",
        util_tilde(exe),
        util_tilde(&fixed),
        transient_kind(exe, &home(), &temp_dir()).unwrap_or("the folder it was in")
    );
    if dry {
        return Ok((fixed, Some(line.replacen("copied", "would copy", 1))));
    }
    copy_program(exe, &fixed)?;
    paths::ensure_home()?;
    record_copy(&copy_record(), &fixed)?;
    Ok((fixed, Some(line)))
}

fn util_tilde(p: &Path) -> String {
    crate::util::tilde(&p.display().to_string())
}

fn same_file_content(a: &Path, b: &Path) -> bool {
    let (Ok(ma), Ok(mb)) = (std::fs::metadata(a), std::fs::metadata(b)) else { return false };
    ma.len() == mb.len() && std::fs::read(a).ok().is_some_and(|x| std::fs::read(b).ok().is_some_and(|y| x == y))
}

/// Copies the program beside its new place and renames it over, so a running copy keeps working. Windows cannot write
/// over a running program but can rename it out of the way, as install.ps1 does.
fn copy_program(from: &Path, to: &Path) -> Result<()> {
    let dir = to.parent().ok_or_else(|| anyhow!("{} has no folder", to.display()))?;
    std::fs::create_dir_all(dir)?;
    let tmp = dir.join(".huddle.new");
    std::fs::copy(from, &tmp).with_context(|| format!("copying the program to {}", tmp.display()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o755))?;
    }
    if cfg!(windows) && to.exists() {
        let old = to.with_extension("exe.old");
        let _ = std::fs::remove_file(&old);
        std::fs::rename(to, &old).with_context(|| format!("moving the running {} aside", to.display()))?;
    }
    std::fs::rename(&tmp, to)?;
    Ok(())
}

/// Takes away the copy setup made, if it is still there, is as setup wrote it, and is not the program running (Windows
/// cannot delete that). Returns a line for the report, or none when setup made no copy.
pub fn forget_copy(dry: bool) -> Option<String> {
    forget_copy_in(&copy_record(), dry)
}

fn forget_copy_in(record: &Path, dry: bool) -> Option<String> {
    let text = std::fs::read_to_string(record).ok()?;
    let mut lines = text.lines();
    let path = PathBuf::from(lines.next()?);
    let written = lines.next();
    if !path.is_file() {
        if !dry {
            let _ = std::fs::remove_file(record);
        }
        return None;
    }
    let shown = util_tilde(&path);
    // Updated since (install.sh puts new versions in the same place), or a record that does not say what was written.
    if written.is_none() || stamp(&path).ok().as_deref() != written {
        if !dry {
            let _ = std::fs::remove_file(record);
        }
        return Some(format!(
            "{shown} is left: it is not the copy setup made (an installer or you put it there since)"
        ));
    }
    if dry {
        return Some(format!("would remove {shown} (the copy setup made)"));
    }
    let running = crate::util::current_exe().ok().and_then(|e| e.canonicalize().ok());
    if cfg!(windows) && running.as_deref() == path.canonicalize().ok().as_deref() {
        return Some(format!("{shown} is left: it is the program running now. Delete it once this ends."));
    }
    match std::fs::remove_file(&path) {
        Ok(()) => {
            let _ = std::fs::remove_file(record);
            Some(format!("removed {shown} (the copy setup made)"))
        }
        Err(e) => Some(format!("{shown} is left: {e}")),
    }
}

/// The instance this entry is for: `None` for the default home, else the `HUDDLE_HOME` folder.
fn instance() -> Option<String> {
    paths::env_var("HOME").ok().filter(|h| !h.is_empty())
}

/// The entry's name as people see it.
fn display_name(instance: Option<&str>) -> String {
    match instance {
        None => "Huddle".into(),
        Some(h) => format!("Huddle ({h})"),
    }
}

/// Where the entry goes on this computer.
pub fn entry_path() -> PathBuf {
    let label = service_label("huddle");
    if cfg!(target_os = "macos") {
        let name = if label == "huddle" { "Huddle.app".to_string() } else { format!("Huddle {label}.app") };
        home().join("Applications").join(name)
    } else if cfg!(windows) {
        let roaming =
            std::env::var_os("APPDATA").map(PathBuf::from).unwrap_or_else(|| home().join("AppData").join("Roaming"));
        let name = if label == "huddle" { "Huddle.lnk".to_string() } else { format!("Huddle {label}.lnk") };
        roaming.join("Microsoft").join("Windows").join("Start Menu").join("Programs").join(name)
    } else {
        let data = std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
            .unwrap_or_else(|| home().join(".local").join("share"));
        data.join("applications").join(format!("{label}.desktop"))
    }
}

/// The marker in a `.desktop` file Huddle wrote, so removal never takes away someone else's.
#[cfg_attr(any(windows, target_os = "macos"), allow(dead_code))]
const DESKTOP_MARK: &str = "X-Huddle-Entry=true";

/// One argument of a `.desktop` file's `Exec` key, as the Desktop Entry Specification wants it: quoted when it holds a
/// reserved character, with `"`, `` ` ``, `$` and `\` escaped inside the quotes, and `%` doubled. The key's value is
/// then a string, whose own escapes double each backslash again (`desktop_value`).
#[cfg_attr(any(windows, target_os = "macos"), allow(dead_code))]
fn exec_arg(arg: &str) -> String {
    let arg = arg.replace('%', "%%");
    let reserved = " \t\n\"'\\><~|&;$*?#()`";
    if !arg.is_empty() && !arg.chars().any(|c| reserved.contains(c)) {
        return arg;
    }
    let mut out = String::from("\"");
    for c in arg.chars() {
        if matches!(c, '"' | '`' | '$' | '\\') {
            out.push('\\');
        }
        out.push(c);
    }
    out.push('"');
    out
}

/// A `.desktop` string value: backslashes doubled. Newlines are refused before this.
#[cfg_attr(any(windows, target_os = "macos"), allow(dead_code))]
fn desktop_value(s: &str) -> String {
    s.replace('\\', "\\\\")
}

/// The Linux entry: `~/.local/share/applications/huddle.desktop`.
#[cfg_attr(any(windows, target_os = "macos"), allow(dead_code))]
pub fn desktop_file(exe: &Path, instance: Option<&str>) -> Result<String> {
    let exe_s = exe.display().to_string();
    if exe_s.contains('\n') || exe_s.contains('\r') || instance.is_some_and(|h| h.contains('\n') || h.contains('\r')) {
        bail!("a path with a line break can't go in a .desktop file");
    }
    let mut args = Vec::new();
    if let Some(h) = instance {
        args.push("env".to_string());
        args.push(format!("HUDDLE_HOME={h}"));
    }
    args.push(exe_s);
    args.extend(ENTRY_ARGS.iter().map(|a| a.to_string()));
    let exec = args.iter().map(|a| exec_arg(a)).collect::<Vec<_>>().join(" ");
    Ok(format!(
        "[Desktop Entry]\nType=Application\nName={}\nComment=Open your Huddle page\nExec={}\nTerminal=false\n\
         Categories=Development;Network;\nStartupNotify=false\n{DESKTOP_MARK}\n",
        desktop_value(&display_name(instance)),
        desktop_value(&exec)
    ))
}

/// The macOS bundle's identifier.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn bundle_id() -> String {
    service_label("huddle.app")
}

/// The macOS bundle's `Info.plist`: an app with no Dock icon of its own (`LSUIElement`), whose program is a script.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn info_plist(id: &str, name: &str) -> String {
    let x = |s: &str| s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>{name}</string>
  <key>CFBundleDisplayName</key><string>{name}</string>
  <key>CFBundleIdentifier</key><string>{id}</string>
  <key>CFBundleExecutable</key><string>Huddle</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleVersion</key><string>{v}</string>
  <key>CFBundleShortVersionString</key><string>{v}</string>
  <key>LSUIElement</key><true/>
</dict>
</plist>
"#,
        name = x(name),
        id = x(id),
        v = env!("CARGO_PKG_VERSION"),
    )
}

/// A word for `sh`, in single quotes.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn sh_word(s: &str) -> String {
    format!("'{}'", s.replace('\'', "'\\''"))
}

/// The macOS bundle's program: a script that runs `huddle page --app`. A program opened from Finder gets a short
/// PATH; it gets the one the login service gives the daemon, so a daemon it starts finds the agents the same way.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn mac_launcher(exe: &Path, instance: Option<&str>, path: &str) -> String {
    let home = instance.map(|h| format!("HUDDLE_HOME={}\nexport HUDDLE_HOME\n", sh_word(h))).unwrap_or_default();
    format!(
        "#!/bin/sh\n# Written by `huddle setup`: opens the Huddle page. `huddle setup --remove` takes it away.\n\
         PATH={}\nexport PATH\n{home}exec {} {}\n",
        sh_word(path),
        sh_word(&exe.display().to_string()),
        ENTRY_ARGS.join(" ")
    )
}

/// The Start menu shortcut, written and removed through Windows' own `WScript.Shell`. The paths come in the
/// environment, never in the script's text. A console program started from a shortcut shows a console window: the
/// shortcut asks for it minimized (`WindowStyle` 7). Removal takes away only a shortcut to a `huddle.exe`.
#[cfg(windows)]
const SHORTCUT: &str = r#"$ErrorActionPreference = 'Stop'
$lnk = $env:HUDDLE_LNK
$shell = New-Object -ComObject WScript.Shell
if ($env:HUDDLE_LNK_REMOVE -eq '1') {
  if (-not (Test-Path -LiteralPath $lnk)) { 'none'; exit 0 }
  if ($shell.CreateShortcut($lnk).TargetPath -notlike '*\huddle.exe') { 'not ours'; exit 0 }
  if ($env:HUDDLE_LNK_DRY -ne '1') { Remove-Item -LiteralPath $lnk -Force }
  'removed'; exit 0
}
if (Test-Path -LiteralPath $lnk) {
  $s = $shell.CreateShortcut($lnk)
  if ($s.TargetPath -eq $env:HUDDLE_EXE -and $s.Arguments -eq $env:HUDDLE_ARGS) { 'unchanged'; exit 0 }
}
if ($env:HUDDLE_LNK_DRY -eq '1') { 'written'; exit 0 }
New-Item -ItemType Directory -Force (Split-Path -Parent $lnk) | Out-Null
$s = $shell.CreateShortcut($lnk)
$s.TargetPath = $env:HUDDLE_EXE
$s.Arguments = $env:HUDDLE_ARGS
$s.WindowStyle = 7
$s.Description = 'Open your Huddle page'
$s.WorkingDirectory = $env:USERPROFILE
$s.IconLocation = $env:HUDDLE_EXE + ',0'
$s.Save()
'written'"#;

/// Writes (or, with `remove`, takes away) the app entry for `exe`. The line says what happened.
pub fn entry(exe: &Path, remove: bool, dry: bool) -> Result<String> {
    let path = entry_path();
    let shown = util_tilde(&path);
    os_entry(exe, remove, dry, path, shown)
}

#[cfg(target_os = "macos")]
fn os_entry(exe: &Path, remove: bool, dry: bool, path: PathBuf, shown: String) -> Result<String> {
    let would = |did: &str| if dry { format!("would be {did}") } else { did.to_string() };
    let plist = path.join("Contents").join("Info.plist");
    let ours = std::fs::read_to_string(&plist).is_ok_and(|t| t.contains(&format!("<string>{}</string>", bundle_id())));
    let lsregister =
        "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister";
    if remove {
        if !ours {
            return Ok(format!("app entry: none at {shown}"));
        }
        if !dry {
            let _ = Command::new(lsregister).arg("-u").arg(&path).stdin(std::process::Stdio::null()).output();
            std::fs::remove_dir_all(&path)?;
        }
        return Ok(format!("app entry: {shown} {}", would("removed")));
    }
    if path.exists() && !ours {
        bail!("{shown} is there and is not Huddle's: left as it is");
    }
    let script = mac_launcher(exe, instance().as_deref(), &service_path_env());
    let info = info_plist(&bundle_id(), &display_name(instance().as_deref()));
    let program = path.join("Contents").join("MacOS").join("Huddle");
    let same = std::fs::read_to_string(&program).ok().as_deref() == Some(script.as_str())
        && std::fs::read_to_string(&plist).ok().as_deref() == Some(info.as_str());
    if same {
        return Ok(format!("app entry: {shown} unchanged"));
    }
    if !dry {
        write_ours(&plist, &info, false)?;
        write_ours(&program, &script, true)?;
        // Known to Launchpad and Spotlight now rather than at their next look. Best effort.
        let _ = Command::new(lsregister).arg("-f").arg(&path).stdin(std::process::Stdio::null()).output();
    }
    Ok(format!("app entry: {shown} {}", would("written")))
}

#[cfg(windows)]
fn os_entry(exe: &Path, remove: bool, dry: bool, path: PathBuf, shown: String) -> Result<String> {
    let would = |did: &str| if dry { format!("would be {did}") } else { did.to_string() };
    if !remove && instance().is_some() {
        bail!("a Start menu shortcut can't set HUDDLE_HOME");
    }
    let out = crate::util::no_window(Command::new(crate::daemon::POWERSHELL))
        .args(["-NoProfile", "-NonInteractive", "-Command", SHORTCUT])
        .env("HUDDLE_LNK", &path)
        .env("HUDDLE_EXE", exe)
        .env("HUDDLE_ARGS", ENTRY_ARGS.join(" "))
        .env("HUDDLE_LNK_REMOVE", if remove { "1" } else { "0" })
        .env("HUDDLE_LNK_DRY", if dry { "1" } else { "0" })
        .stdin(std::process::Stdio::null())
        .output()?;
    let said = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if !out.status.success() {
        bail!("the Start menu shortcut: {}", String::from_utf8_lossy(&out.stderr).trim());
    }
    Ok(match said.as_str() {
        "none" => format!("app entry: none at {shown}"),
        "not ours" => format!("app entry: {shown} is not Huddle's: left as it is"),
        "unchanged" => format!("app entry: {shown} unchanged"),
        other => format!("app entry: {shown} {}", would(other)),
    })
}

#[cfg(all(unix, not(target_os = "macos")))]
fn os_entry(exe: &Path, remove: bool, dry: bool, path: PathBuf, shown: String) -> Result<String> {
    let would = |did: &str| if dry { format!("would be {did}") } else { did.to_string() };
    let ours = std::fs::read_to_string(&path).is_ok_and(|t| t.lines().any(|l| l == DESKTOP_MARK));
    if remove {
        if !ours {
            return Ok(format!("app entry: none at {shown}"));
        }
        if !dry {
            std::fs::remove_file(&path)?;
        }
        return Ok(format!("app entry: {shown} {}", would("removed")));
    }
    if path.exists() && !ours {
        bail!("{shown} is there and is not Huddle's: left as it is");
    }
    let text = desktop_file(exe, instance().as_deref())?;
    if std::fs::read_to_string(&path).ok().as_deref() == Some(text.as_str()) {
        return Ok(format!("app entry: {shown} unchanged"));
    }
    if !dry {
        write_ours(&path, &text, false)?;
    }
    Ok(format!("app entry: {shown} {}", would("written")))
}

/// Writes a file of Huddle's own (no backup: nobody else's text is in it), through a rename so nothing reads half of
/// it; `run` makes it executable.
#[cfg(unix)]
fn write_ours(path: &Path, content: &str, run: bool) -> Result<()> {
    use std::os::unix::fs::PermissionsExt;
    let dir = path.parent().ok_or_else(|| anyhow!("{} has no folder", path.display()))?;
    std::fs::create_dir_all(dir)?;
    let tmp = dir.join(format!(".{}.new", path.file_name().and_then(|n| n.to_str()).unwrap_or("huddle")));
    std::fs::write(&tmp, content)?;
    std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(if run { 0o755 } else { 0o644 }))?;
    std::fs::rename(&tmp, path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Windows paths, in whatever case and with either slash.
    #[cfg(windows)]
    #[test]
    fn transient_is_downloads_desktop_and_temp_in_any_case() {
        let home = Path::new(r"C:\Users\Ann");
        let temp = Path::new(r"C:\Users\Ann\AppData\Local\Temp\");
        for p in [
            r"C:\Users\Ann\Downloads\huddle.exe",
            r"c:\users\ann\downloads\huddle-x86_64\Huddle.EXE",
            r"C:/Users/Ann/Downloads/huddle.exe",
            r"C:\Users\Ann\Desktop\huddle.exe",
            r"C:\Users\Ann\AppData\Local\Temp\huddle\huddle.exe",
            r"C:\USERS\ANN\APPDATA\LOCAL\TEMP\huddle.exe",
        ] {
            assert!(transient(Path::new(p), home, temp), "{p}");
        }
        for p in [
            r"C:\Users\Ann\AppData\Local\Programs\huddle\huddle.exe",
            r"C:\Users\Ann\.cargo\bin\huddle.exe",
            r"C:\Users\Ann\DownloadsOld\huddle.exe",
            r"C:\Users\Ann\AppData\Local\Temporary\huddle.exe",
            r"D:\Downloads\huddle.exe",
        ] {
            assert!(!transient(Path::new(p), home, temp), "{p}");
        }
    }

    #[cfg(not(windows))]
    #[test]
    fn transient_is_downloads_desktop_temp_and_mounted_images() {
        let home = Path::new("/home/ann");
        let temp = Path::new("/tmp");
        for p in [
            "/home/ann/Downloads/huddle",
            "/home/ann/Downloads/huddle-x86_64/huddle",
            "/home/ann/Desktop/huddle",
            "/tmp/huddle-install/huddle",
            "/Volumes/Huddle/huddle",
            "/private/var/folders/xy/T/huddle",
            "/private/var/folders/xy/d/AppTranslocation/ABC/d/Huddle.app/Contents/MacOS/huddle",
        ] {
            assert!(transient(Path::new(p), home, temp), "{p}");
        }
        for p in [
            "/home/ann/.local/bin/huddle",
            "/home/ann/.cargo/bin/huddle",
            "/usr/local/bin/huddle",
            "/opt/homebrew/bin/huddle",
            "/home/ann/code/huddle/target/debug/huddle",
            "/home/ann/DownloadsOld/huddle",
            "/tmpx/huddle",
        ] {
            assert!(!transient(Path::new(p), home, temp), "{p}");
        }
        // a home that is itself in the temporary folder is still a home; its Downloads still count
        let (home, temp) = (Path::new("/tmp/t1/home-ann"), Path::new("/tmp"));
        assert!(!transient(Path::new("/tmp/t1/home-ann/.cargo/bin/huddle"), home, temp));
        assert!(transient(Path::new("/tmp/t1/home-ann/Downloads/huddle"), home, temp));
        assert!(transient(Path::new("/tmp/t1/other/huddle"), home, temp));
        assert_eq!(transient_kind(Path::new("/tmp/t1/other/huddle"), home, temp), Some("the temporary folder"));
    }

    #[test]
    fn only_the_copy_setup_made_is_taken_away() {
        let dir = std::env::temp_dir().join(format!("huddle-copy-{}", ulid::Ulid::generate()));
        std::fs::create_dir_all(&dir).unwrap();
        let (record, copy) = (dir.join("program-copy"), dir.join("huddle"));
        let made = || {
            std::fs::write(&copy, "version 1").unwrap();
            record_copy(&record, &copy).unwrap();
        };
        // As setup left it: a dry run says so, then it goes, with its record.
        made();
        assert!(forget_copy_in(&record, true).unwrap().starts_with("would remove"));
        assert!(copy.exists() && record.exists());
        assert!(forget_copy_in(&record, false).unwrap().starts_with("removed"));
        assert!(!copy.exists() && !record.exists());
        // An installer put another version there: left, and no longer setup's.
        made();
        std::fs::write(&copy, "version 2").unwrap();
        assert!(forget_copy_in(&record, true).unwrap().contains("is left"));
        assert!(record.exists());
        assert!(forget_copy_in(&record, false).unwrap().contains("is left"));
        assert_eq!(std::fs::read_to_string(&copy).unwrap(), "version 2");
        assert!(!record.exists() && forget_copy_in(&record, false).is_none());
        // The same version put there again is the installer's too.
        made();
        let later = std::time::SystemTime::now() + std::time::Duration::from_secs(5);
        std::fs::File::options().write(true).open(&copy).unwrap().set_modified(later).unwrap();
        assert!(forget_copy_in(&record, false).unwrap().contains("is left"));
        assert!(copy.exists());
        // A record that does not say what was written.
        std::fs::write(&record, copy.display().to_string()).unwrap();
        assert!(forget_copy_in(&record, false).unwrap().contains("is left"));
        assert!(copy.exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn the_fixed_place_is_where_the_installers_put_it() {
        let p = fixed_exe_for(Path::new("/home/ann"), None);
        if cfg!(windows) {
            assert!(p.ends_with("AppData/Local/Programs/huddle/huddle.exe"), "{}", p.display());
            let p = fixed_exe_for(Path::new("C:/Users/ann"), Some(PathBuf::from("D:/Local")));
            assert_eq!(p, Path::new("D:/Local/Programs/huddle/huddle.exe"));
        } else {
            assert_eq!(p, Path::new("/home/ann/.local/bin/huddle"));
        }
    }

    #[test]
    fn desktop_exec_quotes_what_the_specification_reserves() {
        assert_eq!(exec_arg("/home/ann/.local/bin/huddle"), "/home/ann/.local/bin/huddle");
        assert_eq!(exec_arg("/home/a b/huddle"), "\"/home/a b/huddle\"");
        assert_eq!(exec_arg("/x/$HOME/\"q\"/`c`/b\\s"), "\"/x/\\$HOME/\\\"q\\\"/\\`c\\`/b\\\\s\"");
        assert_eq!(exec_arg("/x/100%/huddle"), "/x/100%%/huddle");
        let text = desktop_file(Path::new("/home/a b/bin/huddle"), None).unwrap();
        assert!(text.contains("\nExec=\"/home/a b/bin/huddle\" page --app\n"), "{text}");
        assert!(text.contains("\nName=Huddle\n"), "{text}");
        assert!(text.contains("\nTerminal=false\n"), "{text}");
        assert!(text.lines().any(|l| l == DESKTOP_MARK));
        // A backslash is escaped for Exec, then again as a string value.
        let text = desktop_file(Path::new("/x\\y/huddle"), None).unwrap();
        assert!(text.contains("\nExec=\"/x\\\\\\\\y/huddle\" page --app\n"), "{text}");
        let text = desktop_file(Path::new("/opt/huddle"), Some("/tmp/h one")).unwrap();
        assert!(text.contains("\nExec=env \"HUDDLE_HOME=/tmp/h one\" /opt/huddle page --app\n"), "{text}");
        assert!(text.contains("\nName=Huddle (/tmp/h one)\n"), "{text}");
        assert!(desktop_file(Path::new("/a\nb/huddle"), None).is_err());
    }

    #[test]
    fn mac_bundle_runs_huddle_page_with_the_service_path() {
        let s = mac_launcher(Path::new("/Users/ann/.local/bin/huddle"), None, "/Users/ann/.local/bin:/usr/bin");
        assert!(s.starts_with("#!/bin/sh\n"));
        assert!(s.contains("\nPATH='/Users/ann/.local/bin:/usr/bin'\nexport PATH\n"), "{s}");
        assert!(s.ends_with("\nexec '/Users/ann/.local/bin/huddle' page --app\n"), "{s}");
        assert!(!s.contains("HUDDLE_HOME"));
        let s = mac_launcher(Path::new("/Users/o'b/huddle"), Some("/tmp/h"), "/usr/bin");
        assert!(s.contains("HUDDLE_HOME='/tmp/h'\nexport HUDDLE_HOME\n"), "{s}");
        assert!(s.contains("exec '/Users/o'\\''b/huddle' page --app"), "{s}");
        let p = info_plist("huddle.app", "Huddle <&>");
        assert!(p.contains("<key>CFBundleIdentifier</key><string>huddle.app</string>"));
        assert!(p.contains("<key>CFBundleExecutable</key><string>Huddle</string>"));
        assert!(p.contains("<key>LSUIElement</key><true/>"));
        assert!(p.contains("Huddle &lt;&amp;&gt;"));
    }

    #[cfg(windows)]
    #[test]
    fn the_shortcut_script_takes_its_paths_from_the_environment() {
        assert!(SHORTCUT.contains("$env:HUDDLE_LNK") && SHORTCUT.contains("$env:HUDDLE_EXE"));
        assert!(SHORTCUT.contains("WindowStyle = 7"));
        assert!(SHORTCUT.contains("-notlike '*\\huddle.exe'"));
    }
}
