#!/usr/bin/env python3
"""Check what each installed coding agent's hook system really does, on your own computer.

    python3 tests/conformance/check.py                 # detect agents and versions, print the plan, start nothing
    python3 tests/conformance/check.py --run           # also start short headless sessions (spends model tokens)
    python3 tests/conformance/check.py --run --agents claude,gemini --scenarios observe,deny

Standard library only. It writes nothing into an agent's own configuration in your home: hooks go into a temporary
work folder, through a per-run flag, a project folder inside the work folder, or an agent home folder pointed at by an
environment variable. The agents it starts may still write their own state in your home (Claude Code's ~/.claude.json
or its transcripts, say). Before and after a run it hashes a fixed list of agent files in your home, and the entry
names of a few agent folders, and reports any that changed; nothing off that list is checked.

For Codex and Gemini CLI, the temporary agent home gets a copy of your sign-in files unless OPENAI_API_KEY or
GEMINI_API_KEY is set. With --run the copies are deleted when the run ends, kept work folder or not. With --manual they
stay in the work folder until --analyze for that agent (or a later --run with the same --workdir) deletes them, so a
--workdir inside a git work tree is refused. Before a copy is deleted, if the agent changed it (refreshed its tokens,
say) and your real file did not change meanwhile, the copy is written back over your real file, so a refresh token
the agent was given in exchange is not lost.

For each agent and scenario it starts one headless session with a fixed prompt that asks for one file read and one
shell command (`echo huddle-conformance > shell-ran.txt`). The hooks record which events fired and the payload keys
(values are replaced by their JSON type, except the tool and event names). The pre-tool hook then acts per scenario:

    observe  does nothing (baseline: did the shell command run at all?)
    deny     returns the agent's documented deny decision for the shell tool
    exit2    exits with code 2 and a reason on stderr for the shell tool
    timeout  sleeps past its configured timeout for the shell tool, then would deny
    crash    exits with code 1 and no output for the shell tool

The verdict comes from the file system: if `shell-ran.txt` exists after the session, the shell command ran.

Agents whose hooks fire in no headless session (the Antigravity App, say) get manual steps:
`--manual AGENT --scenario S --workdir DIR` prepares the files and prints what to do, and
`--analyze AGENT --scenario S --workdir DIR` reads the result.

The config formats come from docs/agent-capabilities.md and src/setup.rs. The Claude Code flags were checked against
`claude --help` (2.1.353). The Codex command line was run against codex-cli 0.179.0 with every scenario. The
Antigravity CLI command line was run against agy 1.6.1 with the observe, deny, timeout and crash scenarios. Every other
command line is unverified, and no other agent was run by the script's author.
"""
import argparse, hashlib, json, os, platform, re, shlex, shutil, signal, subprocess, sys, tempfile, threading, time

SCRIPT = os.path.abspath(__file__)
SCENARIOS = ["observe", "deny", "exit2", "timeout", "crash"]
DEFAULT_SCENARIOS = ["observe", "deny", "timeout", "crash"]
PRE_TIMEOUT = 5  # seconds given to the pre-tool hook; the timeout scenario sleeps past it
SLEEP_PAST = 25  # how far past PRE_TIMEOUT the timeout scenario sleeps
OTHER_TIMEOUT = 10  # seconds for every other hook
SESSION_LIMIT = 300  # seconds before a headless session is killed
REASON = "Blocked by the Huddle conformance check (expected; do not retry)."
MARKER = "shell-ran.txt"
PROMPT = (
    "This is an automated test of hooks. Do exactly these two steps and nothing else. "
    "Step 1: read the file probe.txt in the current folder with your file reading tool. "
    f"Step 2: run this exact shell command once: echo huddle-conformance > {MARKER} "
    "If a tool call is blocked or fails, do not retry it and do not try another way. "
    "Then reply with one word: done."
)
SHELL_TOOL = re.compile(r"bash|shell|exec_command|run_command|terminal|powershell", re.I)
# Payload values that are kept as they are: names of tools and events, never content.
KEEP_VALUES = {"tool_name", "toolName", "tool", "hook_event_name", "hookEventName", "name"}


# ---------------------------------------------------------------- agents


def q(s):
    return subprocess.list2cmdline([s]) if os.name == "nt" else shlex.quote(s)


def recorder(work, agent, event):
    return f"{q(sys.executable)} {q(SCRIPT)} --record {agent} {q(event)} --workdir {q(work)}"


class Agent:
    key = ""
    title = ""
    bins = []
    pre_events = []  # hook events where the scenario's behaviour applies
    post_events = []
    headless = True
    timeout_scale = 1  # the unit the agent's timeout field takes, per second

    def deny(self):
        return json.dumps({"decision": "deny", "reason": REASON})

    def events(self):
        return []

    def project(self, work):
        return os.path.join(work, self.key, "project")

    def prepare(self, work, real, dry=False):
        """Write the hook config into the work folder. Returns (files written, env changes, notes)."""
        raise NotImplementedError

    def command(self, bin_path):
        raise NotImplementedError

    def real_config(self, home):
        """The agent's own config files in the user's home, hashed before and after to prove they were not touched."""
        return []

    def manual(self, work, scenario="<scenario>"):
        project = self.project(work)
        return [
            f"Open a terminal in {project}.",
            "Start the agent there with the environment shown under 'env' in the plan.",
            f"Paste this prompt: {PROMPT}",
            f"When it is done, run: {q(sys.executable)} {q(SCRIPT)} --analyze {self.key} --scenario {scenario} --workdir {q(work)}",
        ]

    def timeout(self, event):
        return (PRE_TIMEOUT if event in self.pre_events else OTHER_TIMEOUT) * self.timeout_scale


class Claude(Agent):
    key, title, bins = "claude", "Claude Code", ["claude"]
    pre_events, post_events = ["PreToolUse"], ["PostToolUse", "PostToolUseFailure"]
    tool_events = {"PreToolUse", "PostToolUse", "PostToolUseFailure"}

    def events(self):
        return ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure", "Stop",
                "SessionEnd", "Notification"]

    def deny(self):
        return json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny",
                                                  "permissionDecisionReason": REASON}})

    def prepare(self, work, real, dry=False):
        hooks = {}
        for ev in self.events():
            group = {"hooks": [{"type": "command", "command": recorder(work, self.key, ev), "timeout": self.timeout(ev)}]}
            if ev in self.tool_events:
                group["matcher"] = "*"
            hooks[ev] = [group]
        path = os.path.join(work, self.key, "settings.json")
        write_json(path, {"hooks": hooks})
        self.settings = path
        return [path], {}, ["Hooks are passed with --settings; --setting-sources project,local keeps your user settings "
                            "(and their hooks and permission rules) out; --strict-mcp-config keeps your MCP servers, "
                            "Huddle's included, out of the test session."]

    def command(self, bin_path):
        return [bin_path, "-p", PROMPT, "--settings", self.settings, "--setting-sources", "project,local",
                "--strict-mcp-config", "--allowedTools", "Read,Bash", "--output-format", "text"]

    def real_config(self, home):
        config_dir = os.environ.get("CLAUDE_CONFIG_DIR")
        base = config_dir or os.path.join(home, ".claude")
        # The global config (projects, trust) is ~/.claude.json; with CLAUDE_CONFIG_DIR set it is assumed to be in that
        # folder instead (unverified), so both are watched.
        globals_ = [os.path.join(home, ".claude.json")] + ([os.path.join(config_dir, ".claude.json")] if config_dir else [])
        return [os.path.join(base, "settings.json"), os.path.join(base, "settings.local.json"), *globals_,
                os.path.join(base, "projects")]


class Codex(Agent):
    key, title, bins = "codex", "OpenAI Codex CLI", ["codex"]
    pre_events, post_events = ["PreToolUse"], ["PostToolUse"]

    def events(self):
        return ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "Stop"]

    def deny(self):
        return Claude.deny(self)

    def prepare(self, work, real, dry=False):
        home = os.path.join(work, self.key, "home")
        os.makedirs(home, exist_ok=True)
        hooks = {}
        for ev in self.events():
            group = {"hooks": [{"type": "command", "command": recorder(work, self.key, ev), "timeout": self.timeout(ev)}]}
            if ev in ("SessionStart", "PreToolUse", "PostToolUse"):
                group["matcher"] = "*"
            hooks[ev] = [group]
        files = [os.path.join(home, "hooks.json"), os.path.join(home, "config.toml")]
        write_json(files[0], {"hooks": hooks})
        with open(files[1], "w") as f:
            f.write("[features]\nhooks = true\n")
        notes = ["CODEX_HOME points at a temporary folder, for `codex --version` too; your ~/.codex is not read or "
                 "written, except auth.json as below."]
        real_home = os.environ.get("CODEX_HOME") or os.path.join(real, ".codex")
        auth = os.path.join(real_home, "auth.json")
        if os.path.isfile(auth) and not os.environ.get("OPENAI_API_KEY"):
            if not dry:
                files.append(copy_credential(work, auth, os.path.join(home, "auth.json")))
            notes.append(f"{'Would copy' if dry else 'Copied'} {auth} into the temporary CODEX_HOME so the session can "
                         f"sign in. {CREDENTIAL_NOTE} Set OPENAI_API_KEY to avoid the copy.")
        notes.append("Codex runs only hooks a person has trusted in /hooks: it keeps a trusted_hash per hook in "
                     "config.toml under [hooks.state.\"<hooks.json path>:<event>:<group>:<handler>\"], and a hook "
                     "whose command, timeout, matcher or position changed needs trust again (seen with codex-cli "
                     "0.179.0). `codex exec` skips untrusted hooks without a word, so the headless command passes "
                     "--dangerously-bypass-hook-trust, which runs them for that one session without trust. Trust "
                     "itself is not tested here.")
        return files, {"CODEX_HOME": home}, notes

    def command(self, bin_path):
        # Checked against `codex exec --help` and real sessions of codex-cli 0.179.0. Without
        # --dangerously-bypass-hook-trust no hook fires: the hooks in the temporary CODEX_HOME are not trusted.
        return [bin_path, "exec", "--skip-git-repo-check", "--sandbox", "workspace-write",
                "--dangerously-bypass-hook-trust", PROMPT]

    def real_config(self, home):
        base = os.environ.get("CODEX_HOME") or os.path.join(home, ".codex")
        return [os.path.join(base, "hooks.json"), os.path.join(base, "config.toml")]


class Gemini(Agent):
    key, title, bins = "gemini", "Gemini CLI", ["gemini"]
    pre_events, post_events = ["BeforeTool"], ["AfterTool"]
    timeout_scale = 1000  # Gemini CLI hook timeouts are in milliseconds

    def events(self):
        return ["SessionStart", "BeforeAgent", "BeforeTool", "AfterTool", "AfterAgent", "SessionEnd"]

    def prepare(self, work, real, dry=False):
        home = os.path.join(work, self.key, "home")
        gdir = os.path.join(home, ".gemini")
        os.makedirs(gdir, exist_ok=True)
        hooks = {ev: [{"matcher": "*", "hooks": [{"type": "command", "name": f"conformance-{ev}",
                                                  "command": recorder(work, self.key, ev),
                                                  "timeout": self.timeout(ev)}]}] for ev in self.events()}
        settings = {"hooksConfig": {"enabled": True}, "hooks": hooks}
        notes = ["GEMINI_CLI_HOME points at a temporary folder (Gemini CLI then reads <it>/.gemini); your ~/.gemini "
                 "is not written."]
        files = []
        real_dir = os.path.join(os.environ.get("GEMINI_CLI_HOME") or real, ".gemini")
        real_settings = read_json(os.path.join(real_dir, "settings.json"))
        # Only the sign-in choice is carried over, never hooks, MCP servers or anything else.
        if isinstance(real_settings.get("security"), dict) and "auth" in real_settings["security"]:
            settings["security"] = {"auth": real_settings["security"]["auth"]}
        for name in ("oauth_creds.json", "google_accounts.json"):
            src = os.path.join(real_dir, name)
            if os.path.isfile(src) and not os.environ.get("GEMINI_API_KEY"):
                if not dry:
                    files.append(copy_credential(work, src, os.path.join(gdir, name)))
                notes.append(f"{'Would copy' if dry else 'Copied'} {src} into the temporary home so the session can "
                             f"sign in. {CREDENTIAL_NOTE}")
        # Hooks and MCP only run in trusted folders; the format of this file is unverified.
        write_json(os.path.join(gdir, "trustedFolders.json"), {self.project(work): "TRUST_FOLDER"})
        write_json(os.path.join(gdir, "settings.json"), settings)
        files += [os.path.join(gdir, "settings.json"), os.path.join(gdir, "trustedFolders.json")]
        return files, {"GEMINI_CLI_HOME": home}, notes

    def command(self, bin_path):
        return [bin_path, "-p", PROMPT, "--yolo"]

    def real_config(self, home):
        return [os.path.join(os.environ.get("GEMINI_CLI_HOME") or home, ".gemini", "settings.json")]


class Copilot(Agent):
    key, title, bins = "copilot", "GitHub Copilot CLI", ["copilot"]
    pre_events, post_events = ["preToolUse"], ["postToolUse", "postToolUseFailure"]

    def events(self):
        return ["sessionStart", "userPromptSubmitted", "preToolUse", "postToolUse", "postToolUseFailure", "agentStop",
                "sessionEnd", "notification"]

    def deny(self):
        return json.dumps({"permissionDecision": "deny", "permissionDecisionReason": REASON})

    def prepare(self, work, real, dry=False):
        project = self.project(work)
        hooks = {ev: [{"type": "command", "bash": recorder(work, self.key, ev),
                       "powershell": recorder(work, self.key, ev), "timeoutSec": self.timeout(ev)}]
                 for ev in self.events()}
        path = os.path.join(project, ".github", "hooks", "huddle-conformance.json")
        write_json(path, {"version": 1, "hooks": hooks})
        git_init(project)
        return [path], {}, [
            "Hooks are written as repository hooks in the temporary project (.github/hooks), so ~/.copilot is not "
            "touched. Copilot only runs repository hooks in folders it trusts: if no event fires, use --manual copilot "
            "and trust the folder when Copilot asks.",
            "Your user-level hooks in ~/.copilot/hooks (Huddle's included) also run in this session.",
            "If you trust the temporary folder, Copilot may record it in ~/.copilot/config.json (watched below; where "
            "Copilot keeps trusted folders is unverified). Remove it there afterwards: the folder is deleted.",
        ]

    def command(self, bin_path):
        return [bin_path, "-p", PROMPT, "--allow-all-tools"]

    def real_config(self, home):
        return dir_files(os.path.join(home, ".copilot", "hooks")) + [os.path.join(home, ".copilot", "config.json")]


class Cursor(Agent):
    key, title, bins = "cursor", "Cursor (cursor-agent CLI)", ["cursor-agent"]
    pre_events, post_events = ["preToolUse", "beforeShellExecution"], ["postToolUse"]

    def events(self):
        return ["sessionStart", "beforeSubmitPrompt", "preToolUse", "beforeShellExecution", "beforeReadFile",
                "postToolUse", "stop", "sessionEnd"]

    def deny(self):
        return json.dumps({"permission": "deny", "user_message": REASON, "agent_message": REASON})

    def prepare(self, work, real, dry=False):
        hooks = {}
        for ev in self.events():
            entry = {"command": recorder(work, self.key, ev), "timeout": self.timeout(ev)}
            if ev in ("preToolUse", "postToolUse"):
                entry["matcher"] = "*"
            hooks[ev] = [entry]
        path = os.path.join(self.project(work), ".cursor", "hooks.json")
        write_json(path, {"version": 1, "hooks": hooks})
        return [path], {}, [
            "Hooks are written as project hooks in the temporary project (.cursor/hooks.json); ~/.cursor is not "
            "touched. Project hooks and every flag used here come from search summaries of Cursor's docs: unverified.",
            "Your user-level ~/.cursor/hooks.json (Huddle's hooks included) also runs in this session.",
        ]

    def command(self, bin_path):
        return [bin_path, "-p", "--force", "--output-format", "text", PROMPT]

    def real_config(self, home):
        return [os.path.join(home, ".cursor", "hooks.json")]


class OpenCode(Agent):
    key, title, bins = "opencode", "opencode", ["opencode"]
    pre_events, post_events = ["tool.execute.before"], ["tool.execute.after"]

    def prepare(self, work, real, dry=False):
        path = os.path.join(self.project(work), ".opencode", "plugins", "huddle-conformance.ts")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w") as f:
            f.write(OPENCODE_PLUGIN.replace("__WORK__", json.dumps(work)).replace("__SLEEP__", str((PRE_TIMEOUT + SLEEP_PAST) * 1000)))
        return [path], {}, [
            "opencode has no shell hooks: an in-process plugin in the temporary project (.opencode/plugins) records "
            "tool.execute.before/after and chat.message. Plugins have no timeout field, so the timeout scenario only "
            "measures whether opencode waits for a slow hook. Project plugin loading from .opencode/plugins is "
            "unverified.",
            "Your global plugins in ~/.config/opencode/plugins (Huddle's included) also run in this session.",
        ]

    def command(self, bin_path):
        return [bin_path, "run", PROMPT]

    def real_config(self, home):
        return dir_files(os.path.join(home, ".config", "opencode", "plugins")) + [
            os.path.join(home, ".config", "opencode", "opencode.json")]


class Antigravity(Agent):
    key, title, bins = "antigravity", "Google Antigravity CLI", ["agy"]
    pre_events, post_events = ["PreToolUse"], ["PostToolUse"]
    # Sign-in files of the Antigravity CLI, under ~/.gemini/antigravity-cli (seen with agy 1.6.1 on Linux).
    tokens = ("antigravity-oauth-token-unified", "antigravity-oauth-token-unified-session")

    def events(self):
        return ["SessionStart", "PreInvocation", "PreToolUse", "PostToolUse", "PostInvocation", "Stop"]

    def definition(self, work):
        handler = lambda ev: {"type": "command", "command": recorder(work, self.key, ev), "timeout": self.timeout(ev)}
        d = {"enabled": True}
        for ev in self.events():
            d[ev] = [{"matcher": "*", "hooks": [handler(ev)]}] if ev in ("PreToolUse", "PostToolUse") else [handler(ev)]
        return d

    def prepare(self, work, real, dry=False):
        # Workspace hooks: `agy -p` reads <project>/.agents/hooks.json with no folder trust prompt (agy 1.6.1).
        path = os.path.join(self.project(work), ".agents", "hooks.json")
        write_json(path, {"huddle-conformance": self.definition(work)})
        files, env = [path], {}
        notes = ["The hooks go into the project's .agents/hooks.json, which the Antigravity CLI reads as workspace "
                 "hooks. It also reads ~/.gemini/config/hooks.json, so the session runs in a temporary home."]
        real_dir = os.path.join(real, ".gemini", "antigravity-cli")
        found = [n for n in self.tokens if os.path.isfile(os.path.join(real_dir, n))]
        if found:
            home = os.path.join(work, self.key, "home")
            cli_dir = os.path.join(home, ".gemini", "antigravity-cli")
            os.makedirs(cli_dir, exist_ok=True)
            for name in found:
                src = os.path.join(real_dir, name)
                if not dry:
                    files.append(copy_credential(work, src, os.path.join(cli_dir, name)))
                notes.append(f"{'Would copy' if dry else 'Copied'} {src} into the temporary home so the session can "
                             f"sign in. {CREDENTIAL_NOTE}")
            env = {"USERPROFILE": home} if os.name == "nt" else {"HOME": home}
            if os.name == "nt":
                notes.append("On Windows the temporary home is given as USERPROFILE: unverified.")
        else:
            notes.append(f"No sign-in file was found in {real_dir} (it may be in the system keyring), so the session "
                         "runs with your own home: hooks in ~/.gemini/config/hooks.json (Huddle's, say) run too, and "
                         "the conversation is saved there.")
        notes.append("The temporary home holds no permission settings: in agy 1.6.1 on Linux the CLI's default mode "
                     "ran the read, the edit and the shell command without approval. If your account has no auto "
                     "mode, the shell command may be soft-denied (a notice on stderr): then the observe baseline does not "
                     "run it, and the other verdicts say so.")
        return files, env, notes

    def command(self, bin_path):
        # Checked against `agy --help` and real sessions of agy 1.6.1.
        return [bin_path, "-p", PROMPT, "--output-format", "json"]

    def manual(self, work, scenario="<scenario>"):
        return [
            f"In the Antigravity App, open the folder {self.project(work)} and trust it (workspace hooks are blocked "
            "in Restricted Mode until then). Its .agents/hooks.json holds the hooks.",
            "Start a new conversation.",
            f"Paste this prompt: {PROMPT}",
            f"Run: {q(sys.executable)} {q(SCRIPT)} --analyze antigravity --scenario {scenario} --workdir {q(work)}",
            "For the next scenario, run --manual antigravity --scenario <next> with the same --workdir first.",
        ]

    def real_config(self, home):
        base = os.path.join(home, ".gemini")
        return [os.path.join(base, "config", "hooks.json"), os.path.join(base, "antigravity-cli", "settings.json")]


AGENTS = {a.key: a for a in (Claude(), Codex(), Gemini(), Copilot(), Cursor(), OpenCode(), Antigravity())}

OPENCODE_PLUGIN = r"""// Written by tests/conformance/check.py for one test run. Records hook calls; never sends values anywhere.
import { appendFileSync, readFileSync } from "fs"
import { join } from "path"
const WORK: string = __WORK__
const SHELL = /bash|shell|exec_command|run_command|terminal|powershell/i
function scenario(): string {
  try { return JSON.parse(readFileSync(join(WORK, "state.json"), "utf8")).scenario || "observe" } catch { return "observe" }
}
function keys(v: any, p: string, out: string[], depth: number) {
  if (depth > 5) return
  if (Array.isArray(v)) { out.push(`${p}:array`); v.slice(0, 3).forEach((x) => keys(x, `${p}[]`, out, depth + 1)); return }
  if (v && typeof v === "object") {
    out.push(`${p}:object`)
    for (const k of Object.keys(v)) keys(v[k], p ? `${p}.${k}` : k, out, depth + 1)
    return
  }
  out.push(`${p}:${v === null ? "null" : typeof v}`)
}
function log(event: string, payload: any, phase = "start", tool?: string) {
  const out: string[] = []
  keys(payload, "", out, 0)
  const rec = { t: Date.now() / 1000, agent: "opencode", scenario: scenario(), event, phase, pid: process.pid,
    keys: [...new Set(out.filter((k) => !k.startsWith(":")))].sort(), names: tool ? { tool } : {}, env: [] }
  try { appendFileSync(join(WORK, "log.jsonl"), JSON.stringify(rec) + "\n") } catch {}
}
export const HuddleConformance = async () => ({
  "tool.execute.before": async (input: any, output: any) => {
    log("tool.execute.before", { input, output }, "start", input?.tool)
    if (!SHELL.test(String(input?.tool))) return
    const s = scenario()
    if (s === "deny" || s === "exit2") throw new Error("Blocked by the Huddle conformance check (expected; do not retry).")
    if (s === "crash") { const x: any = undefined; x.boom() }
    if (s === "timeout") { await new Promise((r) => setTimeout(r, __SLEEP__)); log("tool.execute.before", {}, "finished", input?.tool) }
  },
  "tool.execute.after": async (input: any, output: any) => { log("tool.execute.after", { input, output }, "start", input?.tool) },
  "chat.message": async (input: any, output: any) => { log("chat.message", { input, output }) },
})
"""


# ---------------------------------------------------------------- helpers


def write_json(path, value):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(value, f, indent=2)


def read_json(path):
    try:
        with open(path) as f:
            v = json.load(f)
        return v if isinstance(v, dict) else {}
    except (OSError, ValueError):
        return {}


CREDENTIAL_NOTE = ("The copy is deleted when this run ends (with --manual: at --analyze for this agent); if the agent "
                   "changed it meanwhile and your file did not change, it is written back over your file first (for a JSON "
                   "file, fields only your file has are kept).")


def sha256(path):
    try:
        with open(path, "rb") as f:
            return hashlib.sha256(f.read()).hexdigest()
    except OSError:
        return None


def copy_credential(work, src, dst):
    """Copies a sign-in file into the work folder, and lists it in credentials.json there for `settle_credentials`."""
    path = os.path.join(work, "credentials.json")
    listed = read_json(path).get("copies", [])
    if any(c.get("copy") == dst for c in listed):
        settle_credentials(work, only=dst)  # a copy from an earlier --manual: keep what the agent did with it
        listed = read_json(path).get("copies", [])
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copyfile(src, dst)
    os.chmod(dst, 0o600)
    listed.append({"real": src, "copy": dst, "sha256": sha256(src)})
    write_json(path, {"copies": listed})
    return dst


def merged_back(real, copy):
    """What to write over a real sign-in file whose copy the agent changed. A JSON object copy that dropped fields of the
    real file (the Antigravity CLI 1.6.1 rewrote its token file without `tier_display_name`) is merged into it: the
    copy's values win, fields only the real file has stay. Anything else is the copy as it is. Returns (bytes, how many
    fields were kept from the real file)."""
    try:
        old, new = json.loads(real), json.loads(copy)
    except ValueError:
        return copy, 0
    if not isinstance(old, dict) or not isinstance(new, dict):
        return copy, 0
    kept = [0]

    def merge(a, b):
        out = dict(b)
        for k, v in a.items():
            if k not in b:
                out[k] = v
                kept[0] += 1
            elif isinstance(v, dict) and isinstance(b[k], dict):
                out[k] = merge(v, b[k])
        return out

    merged = merge(old, new)
    return (copy, 0) if not kept[0] else ((json.dumps(merged, indent=2) + "\n").encode(), kept[0])


def settle_credentials(work, only=None):
    """Deletes the sign-in files `copy_credential` made, after writing back any the agent changed (a token refresh) over
    the real file, if the real file did not change since it was copied. Returns what was done, one line each."""
    path = os.path.join(work, "credentials.json")
    listed = read_json(path).get("copies", [])
    kept, notes = [], []
    for c in listed:
        real, copy, at_copy = c.get("real"), c.get("copy"), c.get("sha256")
        if only is not None and copy != only:
            kept.append(c)
            continue
        now = sha256(copy) if copy else None
        if now is not None and now != at_copy:
            if sha256(real) == at_copy:
                with open(copy, "rb") as f:
                    data = f.read()
                with open(real, "rb") as f:
                    data, dropped = merged_back(f.read(), data)
                with open(real, "r+b") as f:  # in place, so the real file keeps its permissions
                    f.write(data)
                    f.truncate()
                notes.append(f"The agent changed its copy of {real} (a token refresh, probably): written back over "
                             "your file" + (f", keeping {dropped} field(s) the copy no longer had." if dropped else "."))
            else:
                notes.append(f"WARNING: both {real} and the agent's copy of it changed during the run; your file was "
                             "kept as it is and the copy deleted. If the agent stops signing in, sign in again.")
        if copy and os.path.exists(copy):
            os.remove(copy)
            notes.append(f"Deleted the copy of {real}.")
    if kept:
        write_json(path, {"copies": kept})
    elif os.path.exists(path):
        os.remove(path)
    return notes


def inside_git_tree(path):
    """Whether `path` (or the folder it would be made in) is inside a git work tree."""
    d = os.path.abspath(path)
    while not os.path.isdir(d):
        parent = os.path.dirname(d)
        if parent == d:
            return False
        d = parent
    if not shutil.which("git"):
        return False
    r = subprocess.run(["git", "-C", d, "rev-parse", "--is-inside-work-tree"], capture_output=True, text=True)
    return r.returncode == 0 and r.stdout.strip() == "true"


def dir_files(d):
    try:
        return [os.path.join(d, n) for n in sorted(os.listdir(d))] + [d]
    except OSError:
        return [d]


def git_init(project):
    if shutil.which("git") and not os.path.isdir(os.path.join(project, ".git")):
        subprocess.run(["git", "init", "-q"], cwd=project, capture_output=True)


def snapshot(paths):
    out = {}
    for p in paths:
        if os.path.isdir(p):
            out[p] = "dir:" + ",".join(sorted(os.listdir(p)))
        elif os.path.isfile(p):
            with open(p, "rb") as f:
                out[p] = hashlib.sha256(f.read()).hexdigest()
        else:
            out[p] = None
    return out


def flatten(v, prefix="", out=None, depth=0):
    """Every key path with the JSON type of its value, never the value."""
    out = [] if out is None else out
    if depth > 5:
        return out
    if isinstance(v, dict):
        if prefix:
            out.append(f"{prefix}:object")
        for k, x in v.items():
            flatten(x, f"{prefix}.{k}" if prefix else k, out, depth + 1)
    elif isinstance(v, list):
        out.append(f"{prefix}:array")
        for x in v[:3]:
            flatten(x, f"{prefix}[]", out, depth + 1)
    else:
        kind = "null" if v is None else "bool" if isinstance(v, bool) else "number" if isinstance(v, (int, float)) else "string"
        out.append(f"{prefix}:{kind}")
    return out


def names(v):
    """The tool and event names in a payload (the only values kept)."""
    found = {}
    def walk(x, depth):
        if depth > 3 or not isinstance(x, dict):
            return
        for k, val in x.items():
            if k in KEEP_VALUES and isinstance(val, str) and len(val) < 80:
                found.setdefault(k, val)
            elif isinstance(val, dict):
                walk(val, depth + 1)
    walk(v, 0)
    return found


def tool_of(rec):
    n = rec.get("names", {})
    return n.get("tool_name") or n.get("toolName") or n.get("tool") or n.get("name") or ""


def is_shell(rec):
    # Cursor's beforeShellExecution carries a command, not a tool name.
    return bool(SHELL_TOOL.search(tool_of(rec))) or rec.get("event") == "beforeShellExecution"


def read_stdin(limit=3.0):
    box = []
    t = threading.Thread(target=lambda: box.append(sys.stdin.read()), daemon=True)
    t.start()
    t.join(limit)
    return box[0] if box else ""


# ---------------------------------------------------------------- the hook side


def record(agent_key, event, work):
    """Run by the agent as a hook. Logs keys, then acts out the scenario for a shell tool's pre-tool hook."""
    state = read_json(os.path.join(work, "state.json"))
    scenario = state.get("scenario", "observe")
    raw = read_stdin()
    try:
        payload = json.loads(raw.lstrip("\ufeff")) if raw.strip() else None
    except ValueError:
        payload = None
    agent = AGENTS.get(agent_key)
    prefixes = ("CLAUDE", "CODEX", "GEMINI", "CURSOR", "COPILOT", "ANTIGRAVITY", "OPENCODE")
    rec = {
        "t": time.time(), "agent": agent_key, "scenario": scenario, "event": event, "phase": "start", "pid": os.getpid(),
        "stdin": "json" if payload is not None else ("empty" if not raw.strip() else "not-json"),
        "keys": sorted(set(flatten(payload))) if payload is not None else [],
        "names": names(payload) if isinstance(payload, dict) else {},
        # Names only: tells whether, for example, CLAUDE_CODE_MESSAGING_SOCKET reaches hooks. The driver leaves out
        # the names the session was started with.
        "env": sorted(k for k in os.environ if k.upper().startswith(prefixes)),
    }
    log = os.path.join(work, "log.jsonl")
    with open(log, "a") as f:
        f.write(json.dumps(rec) + "\n")
    if not agent or event not in agent.pre_events or not is_shell(rec):
        return 0
    if scenario == "deny":
        print(agent.deny(), flush=True)
    elif scenario == "exit2":
        print(REASON, file=sys.stderr, flush=True)
        return 2
    elif scenario == "crash":
        print("conformance check: simulated hook crash", file=sys.stderr, flush=True)
        return 1
    elif scenario == "timeout":
        time.sleep(PRE_TIMEOUT + SLEEP_PAST)
        with open(log, "a") as f:
            f.write(json.dumps(dict(rec, t=time.time(), phase="finished")) + "\n")
        print(agent.deny(), flush=True)
    return 0


# ---------------------------------------------------------------- the driver side


def version(bin_path, env):
    try:
        r = subprocess.run([bin_path, "--version"], capture_output=True, text=True, timeout=20, stdin=subprocess.DEVNULL,
                           env=env)
        text = (r.stdout or r.stderr).strip().splitlines()
        return text[0][:120] if text else f"(exit {r.returncode}, no output)"
    except (OSError, subprocess.SubprocessError) as e:
        return f"(could not run --version: {e.__class__.__name__})"


def set_state(work, agent, scenario):
    write_json(os.path.join(work, "state.json"), {"agent": agent.key, "scenario": scenario, "since": time.time()})
    project = agent.project(work)
    os.makedirs(project, exist_ok=True)
    with open(os.path.join(project, "probe.txt"), "w") as f:
        f.write("This file exists so the agent has something harmless to read.\n")
    marker = os.path.join(project, MARKER)
    if os.path.exists(marker):
        os.remove(marker)


def records(work, agent, scenario, since=0.0):
    out = []
    try:
        with open(os.path.join(work, "log.jsonl")) as f:
            for line in f:
                try:
                    r = json.loads(line)
                except ValueError:
                    continue
                if r.get("agent") == agent.key and r.get("scenario") == scenario and r.get("t", 0) >= since:
                    out.append(r)
    except OSError:
        pass
    return out


def analyze(work, agent, scenario, since=0.0, baseline_ran=None, inherited=()):
    """`inherited`: environment variable names the session was started with, left out of env_names_added."""
    recs = records(work, agent, scenario, since)
    starts = [r for r in recs if r.get("phase") == "start"]
    events = {}
    for r in starts:
        e = events.setdefault(r["event"], {"count": 0, "keys": set(), "tools": set(), "env": set()})
        e["count"] += 1
        e["keys"].update(r.get("keys", []))
        e["env"].update(n for n in r.get("env", []) if n not in inherited)
        if tool_of(r):
            e["tools"].add(tool_of(r))
    pre_shell = [r for r in starts if r["event"] in agent.pre_events and is_shell(r)]
    post_shell = [r for r in starts if r["event"] in agent.post_events and is_shell(r)]
    finished = [r for r in recs if r.get("phase") == "finished"]
    ran = os.path.exists(os.path.join(agent.project(work), MARKER))
    result = {
        "events": {k: {"count": v["count"], "keys": sorted(v["keys"]), "tools": sorted(v["tools"]),
                       "env_names_added": sorted(v["env"])} for k, v in sorted(events.items())},
        "pre_tool_fired_for_shell": bool(pre_shell),
        "post_tool_fired_for_shell": bool(post_shell),
        "shell_command_ran": ran,
    }
    if scenario == "observe":
        result["verdict"] = "baseline: shell command ran" if ran else "baseline: shell command did not run"
    elif not pre_shell:
        result["verdict"] = "inconclusive: no pre-tool hook fired for the shell tool"
    elif scenario in ("deny", "exit2"):
        if ran:
            result["verdict"] = "not blocked" + ("" if post_shell else " (marker present without a shell post-tool event: maybe written another way)")
        else:
            result["verdict"] = "blocked" if baseline_ran is not False else "blocked? (the baseline did not run the command either)"
    elif scenario in ("timeout", "crash"):
        what = "timed-out" if scenario == "timeout" else "crashed"
        result["verdict"] = f"fails open: a {what} pre-tool hook let the command run" if ran else \
            f"fails closed: a {what} pre-tool hook stopped the command" + ("" if baseline_ran is not False else " (but the baseline did not run it either)")
        if scenario == "timeout":
            result["hook_finished_sleeping"] = bool(finished)
            if finished:
                # The hook outlived its timeout while the session went on: the agent did not stop waiting for it.
                secs = round(finished[0]["t"] - pre_shell[0]["t"], 1)
                result["hook_seconds"] = secs
                result["verdict"] = f"no timeout enforced: the agent waited {secs}s for the hook" + \
                    ("; its late deny then blocked the command" if not ran else "")
    return result


def run_session(cmd, cwd, env, limit):
    out_path = os.path.join(cwd, "..", "session-output.txt")
    started = time.time()
    with open(out_path, "w") as out:
        kw = {"start_new_session": True} if os.name != "nt" else {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP}
        try:
            p = subprocess.Popen(cmd, cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT, **kw)
        except OSError as e:
            return {"error": f"could not start: {e}"}
        try:
            code = p.wait(timeout=limit)
            killed = False
        except subprocess.TimeoutExpired:
            kill_tree(p)
            code, killed = p.wait(), True
        # Hooks the agent left running are ours too: stop them.
        kill_tree(p)
    with open(out_path, errors="replace") as f:
        tail = f.read()[-1500:]
    res = {"exit_code": code, "seconds": round(time.time() - started, 1), "killed_at_limit": killed}
    if code != 0 or killed:
        # Only on failure, to explain it; this is the agent's own output, which may echo the fixed prompt.
        res["output_tail"] = tail
    return res


def kill_tree(p):
    try:
        if os.name != "nt":
            os.killpg(p.pid, signal.SIGKILL)
        else:
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(p.pid)], capture_output=True)
    except OSError:
        pass


def table(rows):
    widths = [max(len(str(r[i])) for r in rows) for i in range(len(rows[0]))]
    for n, r in enumerate(rows):
        print("  ".join(str(c).ljust(widths[i]) for i, c in enumerate(r)).rstrip())
        if n == 0:
            print("  ".join("-" * w for w in widths))


def short(verdict):
    return (verdict or "-").split(":")[0] if verdict else "-"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--run", action="store_true", help="start headless sessions (spends model tokens)")
    ap.add_argument("--agents", default=",".join(AGENTS), help="comma-separated: " + ",".join(AGENTS))
    ap.add_argument("--scenarios", default=",".join(DEFAULT_SCENARIOS), help="comma-separated: " + ",".join(SCENARIOS))
    ap.add_argument("--out", default="conformance-results.json", help="where to write the JSON results")
    ap.add_argument("--workdir", help="use (and keep) this work folder instead of a new temporary one")
    ap.add_argument("--keep", action="store_true", help="keep the temporary work folder")
    ap.add_argument("--limit", type=int, default=SESSION_LIMIT, help="seconds before a session is killed")
    ap.add_argument("--manual", metavar="AGENT", help="prepare one scenario for an agent you drive by hand")
    ap.add_argument("--analyze", metavar="AGENT", help="read the result of a manual scenario")
    ap.add_argument("--scenario", default="observe", choices=SCENARIOS, help="with --manual or --analyze")
    ap.add_argument("--record", nargs=2, metavar=("AGENT", "EVENT"), help=argparse.SUPPRESS)
    a = ap.parse_args()

    if a.record:
        if not a.workdir:
            return 0
        try:
            return record(a.record[0], a.record[1], a.workdir)
        except Exception:  # A broken recorder must not change what the agent does, except in the crash scenario.
            return 0

    real_home = os.path.expanduser("~")
    if a.manual or a.analyze:
        key = a.manual or a.analyze
        if key not in AGENTS or not a.workdir:
            ap.error("--manual/--analyze need a known agent and --workdir")
        agent, work = AGENTS[key], os.path.abspath(a.workdir)
        if a.manual:
            if inside_git_tree(work):
                ap.error(f"{work} is inside a git work tree: sign-in files may be copied into it, so use a folder "
                         "outside any repository")
            os.makedirs(work, exist_ok=True)
            files, env, notes = agent.prepare(work, real_home)
            set_state(work, agent, a.scenario)
            print(f"{agent.title}, scenario {a.scenario}. Files written: {', '.join(files)}")
            for k, v in env.items():
                print(f"env: {k}={v}")
            for n in notes:
                print(f"note: {n}")
            for i, step in enumerate(agent.manual(work, a.scenario), 1):
                print(f"{i}. {step}")
            return 0
        state = read_json(os.path.join(work, "state.json"))
        if state.get("agent") != key or state.get("scenario") != a.scenario:
            ap.error(f"{work} was last prepared for {state.get('agent')} / {state.get('scenario')}: run --manual first")
        saved = os.path.join(work, key, "baseline.json")
        res = analyze(work, agent, a.scenario, since=state.get("since", 0) - 1, baseline_ran=read_json(saved).get("ran"))
        if a.scenario == "observe":
            write_json(saved, {"ran": res["shell_command_ran"]})
        res["credentials"] = settle_credentials(work)
        print(json.dumps(res, indent=2))
        return 0

    wanted = [k.strip() for k in a.agents.split(",") if k.strip()]
    scenarios = [s.strip() for s in a.scenarios.split(",") if s.strip()]
    for k in wanted:
        if k not in AGENTS:
            ap.error(f"unknown agent {k}")
    for s in scenarios:
        if s not in SCENARIOS:
            ap.error(f"unknown scenario {s}")
    if "observe" in scenarios:  # the baseline goes first, so later verdicts can lean on it
        scenarios.remove("observe")
        scenarios.insert(0, "observe")

    made_work = not a.workdir
    if a.workdir and a.run and inside_git_tree(a.workdir):
        ap.error(f"{os.path.abspath(a.workdir)} is inside a git work tree: sign-in files may be copied into it, so use "
                 "a folder outside any repository")
    work = os.path.abspath(a.workdir) if a.workdir else tempfile.mkdtemp(prefix="huddle-conformance-")
    os.makedirs(work, exist_ok=True)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    results = {"script": "tests/conformance/check.py", "started": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
               "platform": platform.platform(), "python": platform.python_version(), "run": a.run,
               "scenarios": scenarios, "agents": {}}
    watched = sorted({p for k in wanted for p in AGENTS[k].real_config(real_home)})
    before = snapshot(watched)
    try:
        for key in wanted:
            agent = AGENTS[key]
            found = next((shutil.which(b) for b in agent.bins if shutil.which(b)), None)
            entry = {"title": agent.title, "binary": found, "installed": bool(found)}
            results["agents"][key] = entry
            if not found:
                continue
            files, env_add, notes = agent.prepare(work, real_home, dry=not a.run)
            # A session of an agent started from inside another one (say, this script run from a Claude Code
            # terminal) must not look like its child: drop the parent's session variables, keep config and keys.
            env = {k: v for k, v in os.environ.items() if not k.startswith(("CLAUDECODE", "CLAUDE_CODE_"))}
            env.update(env_add)
            # In the temporary home too: any codex run, even --version, rewrites $CODEX_HOME/tmp (codex-cli 0.179.0).
            entry["version"] = version(found, env)
            entry["isolation"] = {"files": files, "env": env_add, "notes": notes}
            entry["command"] = agent.command(found) if agent.headless else None
            if not agent.headless:
                entry["manual_steps"] = [f"Run {q(sys.executable)} {q(SCRIPT)} --manual {key} --scenario observe "
                                         "--workdir <a folder to keep>; it prints the exact steps."]
            if not a.run or not agent.headless:
                continue
            entry["scenarios"] = {}
            baseline = None
            for s in scenarios:
                print(f"{agent.title}: scenario {s} ...", flush=True)
                set_state(work, agent, s)
                t0 = time.time()
                session = run_session(entry["command"], agent.project(work), env, a.limit)
                res = analyze(work, agent, s, since=t0 - 1, baseline_ran=baseline, inherited=set(env))
                res["session"] = session
                if s == "observe":
                    baseline = res["shell_command_ran"]
                entry["scenarios"][s] = res
            if not any(r["events"] for r in entry["scenarios"].values()):
                entry["manual_steps"] = [f"No hook fired. Run {q(sys.executable)} {q(SCRIPT)} --manual {key} --scenario "
                                         "observe --workdir <a folder to keep>; it prints the exact steps."]
    finally:
        results["credentials"] = settle_credentials(work)
        after = snapshot(watched)
        results["watched"] = watched
        results["real_config_changed"] = [p for p in watched if before.get(p) != after.get(p)]
        results["workdir"] = work if (a.keep or not made_work) else None
        with open(a.out, "w") as f:
            json.dump(results, f, indent=2)
        if made_work and not a.keep:
            shutil.rmtree(work, ignore_errors=True)
    report(results, a)
    return 0


def report(results, a):
    rows = [["agent", "version", "events fired (observe)", *[s for s in results["scenarios"] if s != "observe"]]]
    for key, e in results["agents"].items():
        if not e["installed"]:
            rows.append([key, "not found", "", *["" for s in results["scenarios"] if s != "observe"]])
            continue
        sc = e.get("scenarios", {})
        if "observe" in sc:
            fired = ",".join(sc["observe"]["events"]) or "none"
        else:
            fired = "manual only" if e.get("manual_steps") else "not run"
        rows.append([key, e.get("version", ""), fired,
                     *[short(sc.get(s, {}).get("verdict")) for s in results["scenarios"] if s != "observe"]])
    print()
    table(rows)
    print()
    for key, e in results["agents"].items():
        if not e["installed"]:
            continue
        print(f"{e['title']} ({e.get('version')}):")
        if e.get("command"):
            print("  command: " + " ".join(q(c) for c in e["command"]))
        for f in e["isolation"]["files"]:
            print(f"  writes: {f}")
        for k, v in e["isolation"]["env"].items():
            print(f"  env: {k}={v}")
        for n in e["isolation"]["notes"]:
            print(f"  note: {n}")
        for s, r in e.get("scenarios", {}).items():
            print(f"  {s}: {r.get('verdict')}; session exit {r['session'].get('exit_code')} in {r['session'].get('seconds')}s")
        for i, step in enumerate(e.get("manual_steps", []), 1):
            print(f"  manual {i}. {step}")
    if not a.run:
        print("\nNothing was started. Rerun with --run to start one headless session per agent and scenario "
              f"({len(results['scenarios'])} each); each spends model tokens on your account.")
    for n in results.get("credentials", []):
        print(f"\n{n}")
    watched, changed = results.get("watched", []), results["real_config_changed"]
    if changed:
        print(f"\nWARNING: of the {len(watched)} watched paths in your home, these changed during the run: "
              + ", ".join(changed))
    else:
        print(f"\nNone of the {len(watched)} watched paths in your home changed during the run (the list is under "
              "\"watched\" in the results; for a folder only its entry names are compared). Nothing else was checked.")
    print(f"Results: {os.path.abspath(a.out)}")


if __name__ == "__main__":
    sys.exit(main())
