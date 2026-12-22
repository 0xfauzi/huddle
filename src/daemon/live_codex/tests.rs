//! The tracker and the facts, fed the message shapes recorded from Codex 0.179.0 (paths and ids shortened; the keys and
//! their nesting are as recorded, in `thread/resume`, `hooks/list`, the notifications and the approval requests).

use super::*;

const T: &str = "01a29ac6-4140-7131-889f-459724e76e28";
const TURN: &str = "01a29ac6-fb96-71a3-8990-9ad1c5ad89e8";

fn init() -> Value {
    json!({ "userAgent": "codex-tui/0.179.0 (Ubuntu 24.4.0; x86_64) tmux-256color (huddle; 0.1.0)", "codexHome": "/h",
            "platformFamily": "unix", "platformOs": "linux" })
}

fn loaded() -> Value {
    json!({ "data": [T, "01a29ac6-6382-7ff1-aece-a6a3cddaa23b"], "nextCursor": null })
}

fn hook(event: &str, command: &str, trust: &str) -> Value {
    json!({ "key": format!("/h/hooks.json:{event}:0:0"), "eventName": event, "handlerType": "command",
            "command": command, "async": false, "matcher": "*", "timeoutSec": 10, "statusMessage": null,
            "additionalContextLimit": null, "sourcePath": "/h/hooks.json", "source": "user", "pluginId": null,
            "environmentId": null, "displayOrder": 0, "enabled": true, "isManaged": false,
            "currentHash": "sha256:00", "trustStatus": trust })
}

fn hooks(list: Vec<Value>) -> Value {
    json!({ "data": [{ "cwd": "/w", "hooks": list, "warnings": [], "errors": [] }] })
}

fn resume(policy: Value, sandbox: &str, reviewer: &str, status: &str) -> Value {
    json!({ "model": "codex-test-model", "modelProvider": "openai", "serviceTier": "default", "disabledPluginIds": [],
            "cwd": "/w", "runtimeWorkspaceRoots": ["/w"], "instructionSources": [], "approvalPolicy": policy,
            "approvalsReviewer": reviewer,
            "sandbox": { "type": sandbox, "writableRoots": [], "networkAccess": false, "excludeTmpdirEnvVar": false,
                         "excludeSlashTmp": false },
            "activePermissionProfile": { "id": ":workspace", "extends": null }, "reasoningEffort": "low",
            "thread": { "id": T, "sessionId": T, "status": { "type": status }, "cwd": "/w", "cliVersion": "0.179.0",
                        "originator": "codex-tui", "turns": [
                { "id": "01a29ac6-61ce-7ca3-b55b-e48b79882c6c", "status": "completed", "items": [] },
                { "id": TURN, "status": if status == "active" { "inProgress" } else { "completed" }, "items": [
                    { "type": "userMessage", "id": "u1", "clientId": "c1",
                      "content": [{ "type": "text", "text": "Reply with only the word HERON.", "text_elements": [] }] }
                ] }
            ] } })
}

fn note(method: &str, params: Value) -> Value {
    json!({ "method": method, "params": params, "emittedAtMs": 1797893061536u64 })
}

fn turn_started(id: &str) -> Value {
    note(
        "turn/started",
        json!({ "threadId": T, "turn": { "id": id, "clientTurnId": null, "rootTurnId": id,
         "items": [], "itemsView": "notLoaded", "status": "inProgress", "error": null, "startedAt": 1797893061,
         "completedAt": null, "durationMs": null } }),
    )
}

fn turn_completed(id: &str, status: &str) -> Value {
    note(
        "turn/completed",
        json!({ "threadId": T, "turn": { "id": id, "items": [], "itemsView": "summary",
         "status": status, "error": null, "startedAt": 1797893061, "completedAt": 1797893062, "durationMs": 781 } }),
    )
}

fn item(method: &str, turn: &str, item: Value) -> Value {
    note(method, json!({ "item": item, "threadId": T, "turnId": turn, "startedAtMs": 1797893061573u64 }))
}

fn user_message(text: &str) -> Value {
    json!({ "type": "userMessage", "id": "01a29ac6-fbc2-7ab1-9b7b-b395aa1ca8d9", "clientId": null,
            "content": [{ "type": "text", "text": text, "text_elements": [] }], "startedAtMs": 1797893061573u64,
            "completedAtMs": null })
}

fn agent_message(text: &str) -> Value {
    json!({ "type": "agentMessage", "moderation": null, "id": "msg_0db5", "text": text, "phase": "final_answer",
            "memoryCitation": null, "delivery": null, "questions": null })
}

fn command(id: &str, status: &str, exit: Option<i64>, output: Option<&str>) -> Value {
    json!({ "type": "commandExecution", "id": id, "pluginId": null, "scriptPath": null,
            "command": "/bin/bash -lc 'sleep 20 && touch cx_int_1.txt'", "cwd": "/w", "processId": "34196",
            "source": "unifiedExecStartup", "status": status,
            "commandActions": [{ "type": "unknown", "command": "sleep 20 && touch cx_int_1.txt" }],
            "aggregatedOutput": output, "exitCode": exit, "durationMs": null })
}

fn approval(id: u64, turn: &str, extra: Value) -> Value {
    let mut p = json!({ "kind": "command", "threadId": T, "turnId": turn, "itemId": "exec-9bd8",
        "startedAtMs": 1797859535473u64, "environmentId": "local", "command": "/bin/bash -lc 'touch p7_allow.txt'",
        "cwd": "/w", "commandActions": [{ "type": "unknown", "command": "touch p7_allow.txt" }],
        "proposedExecpolicyAmendment": ["touch", "p7_allow.txt"],
        "availableDecisions": ["accept", { "acceptWithExecpolicyAmendment": { "execpolicy_amendment": ["touch",
            "p7_allow.txt"] } }, "cancel"] });
    if let (Value::Object(o), Value::Object(e)) = (&mut p, extra) {
        o.extend(e);
    }
    json!({ "method": "item/commandExecution/requestApproval", "id": id, "params": p })
}

fn resolved(id: u64) -> Value {
    note("serverRequest/resolved", json!({ "threadId": T, "requestId": id }))
}

#[test]
fn the_measured_answers_give_the_thread_s_facts() {
    let f =
        facts_of(T, &init(), &loaded(), &hooks(vec![]), &resume(json!("on-request"), "workspaceWrite", "user", "idle"))
            .unwrap();
    assert_eq!(f.policy, "on-request");
    assert_eq!(f.sandbox, "workspaceWrite");
    assert_eq!(f.reviewer, "user");
    assert_eq!(f.cwd, "/w");
    assert_eq!(f.model.as_deref(), Some("codex-test-model"));
    assert_eq!(f.running, None);
    assert_eq!(f.gate, Gate::Missing);
    assert!(f.version.starts_with("codex-tui/0.179.0"));
    assert_eq!(f.refusal(), None);
    assert!(f.warnings().is_empty());
    assert_eq!(f.mode(), "on-request, workspaceWrite");
    // A turn running at attach, with its prompt from the history.
    let f = facts_of(
        T,
        &init(),
        &loaded(),
        &hooks(vec![]),
        &resume(json!("on-request"), "workspaceWrite", "user", "active"),
    )
    .unwrap();
    assert_eq!(f.running, Some((TURN.to_string(), "Reply with only the word HERON.".to_string())));
}

#[test]
fn huddle_s_gate_entry_is_read_from_hooks_list() {
    let gate = "'/usr/bin/huddle' gate-hook codex --budget 320";
    let other = hook("preToolUse", "python3 -I /h/hook.py", "trusted");
    assert_eq!(gate_of(&hooks(vec![other.clone()])), Some(Gate::Missing));
    assert_eq!(gate_of(&hooks(vec![other.clone(), hook("preToolUse", gate, "trusted")])), Some(Gate::Trusted));
    assert_eq!(gate_of(&hooks(vec![hook("preToolUse", gate, "managed")])), Some(Gate::Trusted));
    assert_eq!(gate_of(&hooks(vec![hook("preToolUse", gate, "untrusted")])), Some(Gate::Untrusted("untrusted".into())));
    assert_eq!(gate_of(&hooks(vec![hook("preToolUse", gate, "modified")])), Some(Gate::Untrusted("modified".into())));
    let mut off = hook("preToolUse", gate, "trusted");
    off["enabled"] = json!(false);
    assert!(matches!(gate_of(&hooks(vec![off])), Some(Gate::Untrusted(_))));
    // The same command under another event is not the gate.
    assert_eq!(gate_of(&hooks(vec![hook("stop", gate, "trusted")])), Some(Gate::Missing));
    assert_eq!(gate_of(&json!({ "nope": 1 })), None);
    assert!(Gate::Untrusted("untrusted".into()).fault().unwrap().contains("trust it in Codex"));
    assert_eq!(Gate::Trusted.fault(), None);
}

#[test]
fn answers_that_differ_from_what_was_measured_are_said() {
    let r = resume(json!("on-request"), "workspaceWrite", "user", "idle");
    assert!(matches!(facts_of(T, &json!({}), &loaded(), &hooks(vec![]), &r), Err(Fault::Protocol(_))));
    assert!(matches!(facts_of(T, &init(), &json!({ "data": ["other"] }), &hooks(vec![]), &r), Err(Fault::NotLoaded)));
    assert!(matches!(facts_of(T, &init(), &json!([]), &hooks(vec![]), &r), Err(Fault::Protocol(_))));
    assert!(matches!(facts_of(T, &init(), &loaded(), &json!({}), &r), Err(Fault::Protocol(_))));
    let mut bad = r.clone();
    bad["approvalPolicy"] = json!(7);
    assert!(matches!(facts_of(T, &init(), &loaded(), &hooks(vec![]), &bad), Err(Fault::Protocol(_))));
    let mut other = r.clone();
    other["thread"]["id"] = json!("someone-else");
    assert!(matches!(facts_of(T, &init(), &loaded(), &hooks(vec![]), &other), Err(Fault::Protocol(_))));
    // Each says that forward mode is the way on (the daemon adds it), and why.
    assert!(Fault::NoSocket("/h/s.sock".into()).to_string().contains("without its app-server daemon"));
    assert!(Fault::Owner("thread x already has an active writer".into()).to_string().contains("another Codex process"));
    assert_eq!(
        fault("thread/resume", "Method not found".into()),
        Fault::Protocol("thread/resume: Method not found".into())
    );
    assert!(matches!(fault("thread/resume", "no rollout found".into()), Fault::Refused(_)));
}

#[test]
fn a_policy_that_never_asks_is_refused_and_looser_settings_are_named() {
    let base =
        facts_of(T, &init(), &loaded(), &hooks(vec![]), &resume(json!("on-request"), "workspaceWrite", "user", "idle"))
            .unwrap();
    let with = |policy: Value, sandbox: &str, reviewer: &str| {
        facts_of(T, &init(), &loaded(), &hooks(vec![]), &resume(policy, sandbox, reviewer, "idle")).unwrap()
    };
    assert!(with(json!("never"), "workspaceWrite", "user").refusal().unwrap().contains("never asks"));
    assert!(with(json!("untrusted"), "readOnly", "user").refusal().is_none());
    let asks = json!({ "granular": { "sandbox_approval": true, "rules": true, "mcp_elicitations": true } });
    assert!(with(asks, "workspaceWrite", "user").refusal().is_none());
    let quiet = json!({ "granular": { "sandbox_approval": false, "rules": true, "mcp_elicitations": true } });
    assert!(with(quiet, "workspaceWrite", "user").refusal().is_some());
    let full = with(json!("on-request"), "dangerFullAccess", "user");
    assert!(full.warnings()[0].contains("without Codex's sandbox"));
    let auto = with(json!("on-request"), "workspaceWrite", "auto_review");
    assert!(auto.warnings()[0].contains("approvals reviewer is auto_review"));
    // Compared with what the host confirmed.
    assert_eq!(base.looser(&base), None);
    assert!(base.looser(&with(json!("never"), "workspaceWrite", "user")).unwrap().contains("approval policy"));
    assert!(base.looser(&full).unwrap().contains("sandbox"));
    assert!(base.looser(&auto).unwrap().contains("reviewer"));
    assert_eq!(base.looser(&with(json!("untrusted"), "readOnly", "user")), None);
}

#[test]
fn a_turn_huddle_starts_is_known_by_turn_start_s_answer() {
    let mut t = Tracker::new(T);
    t.start_sent();
    assert!(t.start_answered(Ok(TURN.into())).is_empty());
    assert_eq!(t.on(&turn_started(TURN)), vec![Out::Started { ours: true, text: String::new() }]);
    assert!(t.on(&item("item/started", TURN, user_message("[from bob] hi"))).is_empty());
    assert!(t.on(&item("item/started", TURN, agent_message(""))).is_empty());
    assert_eq!(t.on(&item("item/completed", TURN, agent_message("KESTREL"))), vec![Out::Text("KESTREL".into())]);
    assert_eq!(
        t.on(&turn_completed(TURN, "completed")),
        vec![Out::Result { failed: false, session_id: None, interrupted: false }]
    );
    // Its answer after its start (not seen, kept as a case): held until the answer says whose it is.
    let mut t = Tracker::new(T);
    t.start_sent();
    assert!(t.on(&turn_started(TURN)).is_empty());
    assert!(t.on(&item("item/started", TURN, user_message("[from bob] hi"))).is_empty());
    assert_eq!(t.start_answered(Ok(TURN.into())), vec![Out::Started { ours: true, text: String::new() }]);
    // A refused start ends the turn Huddle marked as running.
    let mut t = Tracker::new(T);
    t.start_sent();
    let out = t.start_answered(Err("busy".into()));
    assert!(matches!(&out[0], Out::Note { kind, text } if kind == "refused" && text.contains("busy")));
    assert_eq!(out[1], Out::Result { failed: true, session_id: None, interrupted: false });
}

#[test]
fn a_turn_typed_in_the_terminal_is_reported_with_its_prompt() {
    let mut t = Tracker::new(T);
    assert!(t.on(&turn_started(TURN)).is_empty());
    assert_eq!(
        t.on(&item("item/started", TURN, user_message("Reply with only the word HERON."))),
        vec![Out::Started { ours: false, text: "Reply with only the word HERON.".into() }]
    );
    assert!(t.on(&item("item/completed", TURN, user_message("Reply with only the word HERON."))).is_empty());
    assert_eq!(t.on(&turn_completed(TURN, "completed")).len(), 1);
    // Another thread of the same app-server is not this session's.
    let other = note("turn/started", json!({ "threadId": "01a29ac6-6382", "turn": { "id": "x" } }));
    assert!(t.on(&other).is_empty());
    assert!(t.on(&turn_completed("x", "completed")).is_empty());
}

#[test]
fn commands_become_tool_rows_with_their_outcome() {
    let mut t = Tracker::new(T);
    t.on(&turn_started(TURN));
    t.on(&item("item/started", TURN, user_message("go")));
    let out = t.on(&item("item/started", TURN, command("exec-1", "inProgress", None, None)));
    assert_eq!(
        out,
        vec![Out::ToolUse {
            call: "exec-1".into(),
            name: "Bash".into(),
            input: json!({ "command": "/bin/bash -lc 'sleep 20 && touch cx_int_1.txt'" })
        }]
    );
    let done = t.on(&item("item/completed", TURN, command("exec-1", "completed", Some(0), Some("ok\n"))));
    assert_eq!(done, vec![Out::ToolDone { call: "exec-1".into(), output: "ok\n".into(), error: false }]);
    let failed =
        t.on(&item("item/completed", TURN, command("exec-2", "failed", Some(1), Some("Command denied by sandbox"))));
    assert_eq!(
        failed,
        vec![Out::ToolDone { call: "exec-2".into(), output: "Command denied by sandbox".into(), error: true }]
    );
    let declined = t.on(&item("item/completed", TURN, command("exec-3", "declined", None, None)));
    assert_eq!(
        declined,
        vec![Out::ToolDone { call: "exec-3".into(), output: "Not run: declined.".into(), error: true }]
    );
    // Reasoning is never passed on.
    let r = json!({ "type": "reasoning", "id": "rs_1", "summary": [], "content": [] });
    assert!(t.on(&item("item/started", TURN, r.clone())).is_empty());
    assert!(t.on(&item("item/completed", TURN, r)).is_empty());
}

#[test]
fn an_approval_request_waits_and_only_accept_or_decline_is_sent() {
    let mut t = Tracker::new(T);
    t.on(&turn_started(TURN));
    let out = t.on(&approval(0, TURN, json!({})));
    assert_eq!(
        out,
        vec![Out::Ask {
            request: "codex-1".into(),
            tool: "Bash".into(),
            input: json!({ "command": "/bin/bash -lc 'touch p7_allow.txt'" }),
            only_terminal: false
        }]
    );
    let r = t.answer("codex-1", &Answer::Allow { answers: None }).unwrap();
    assert_eq!(r, json!({ "jsonrpc": "2.0", "id": 0, "result": { "decision": "accept" } }));
    // Every client then hears it resolved: Huddle's own answer is not reported as the terminal's.
    assert!(t.on(&resolved(0)).is_empty());
    assert!(t.answer("codex-1", &Answer::Allow { answers: None }).is_err());
    // The app-server numbers its requests per connection: the same id again is a new request.
    t.on(&approval(0, TURN, json!({})));
    let r = t.answer("codex-2", &Answer::Deny { message: "not now".into() }).unwrap();
    assert_eq!(r["result"], json!({ "decision": "decline" }));
    assert!(!r.to_string().contains("not now"));
}

#[test]
fn a_request_answered_in_the_terminal_is_noticed() {
    let mut t = Tracker::new(T);
    t.on(&turn_started(TURN));
    t.on(&approval(3, TURN, json!({})));
    assert_eq!(t.on(&resolved(3)), vec![Out::Answered { request: "codex-1".into() }]);
    assert!(t.answer("codex-1", &Answer::Allow { answers: None }).is_err());
    assert!(t.waiting().is_empty());
    // A request still waiting when its turn ends goes with it.
    t.on(&approval(4, TURN, json!({})));
    t.on(&turn_completed(TURN, "interrupted"));
    assert!(t.waiting().is_empty());
}

#[test]
fn a_request_for_more_than_one_command_is_left_to_the_terminal() {
    let mut t = Tracker::new(T);
    t.on(&turn_started(TURN));
    let extra = json!({ "networkApprovalContext": { "host": "example.org", "protocol": "https" } });
    let out = t.on(&approval(1, TURN, extra));
    let Out::Ask { only_terminal, input, .. } = &out[0] else { panic!("{out:?}") };
    assert!(*only_terminal);
    assert_eq!(input["asks"]["networkApprovalContext"]["host"], "example.org");
    assert!(t.answer("codex-1", &Answer::Allow { answers: None }).unwrap_err().contains("Codex terminal"));
    let perms = json!({ "method": "item/permissions/requestApproval", "id": 2,
                        "params": { "threadId": T, "turnId": TURN, "itemId": "i", "permissions": {} } });
    assert!(
        matches!(&t.on(&perms)[0], Out::Ask { only_terminal: true, tool, .. } if tool == "item/permissions/requestApproval")
    );
    // Requests that are not about the work (a client's own tools, tokens): never shown, never answered.
    let other = json!({ "method": "item/tool/call", "id": 3, "params": { "threadId": T, "turnId": TURN } });
    assert!(t.on(&other).is_empty());
}

#[test]
fn a_file_change_is_shown_from_its_item_and_a_folder_grant_is_left_to_the_terminal() {
    let mut t = Tracker::new(T);
    t.on(&turn_started(TURN));
    // A turn whose first item is not its prompt is reported before that item.
    let fc0 = json!({ "type": "fileChange", "id": "fc-0", "changes": [], "status": "inProgress" });
    assert!(matches!(
        &t.on(&item("item/started", TURN, fc0))[..],
        [Out::Started { ours: false, .. }, Out::ToolUse { .. }]
    ));
    let changes =
        json!([{ "path": "/w/a.txt", "kind": { "type": "update", "move_path": null }, "diff": "@@\n-a\n+b\n" }]);
    let fc = json!({ "type": "fileChange", "id": "fc-1", "changes": changes, "status": "inProgress" });
    let out = t.on(&item("item/started", TURN, fc));
    assert!(matches!(&out[..], [Out::ToolUse { name, .. }] if name == "apply_patch"));
    let ask = json!({ "method": "item/fileChange/requestApproval", "id": 5,
                      "params": { "threadId": T, "turnId": TURN, "itemId": "fc-1", "startedAtMs": 1, "reason": null,
                                  "grantRoot": null } });
    let out = t.on(&ask);
    let Out::Ask { tool, input, only_terminal, .. } = &out[0] else { panic!() };
    assert_eq!((tool.as_str(), *only_terminal), ("apply_patch", false));
    let (shown, _) = crate::live::shown(tool, input);
    assert!(shown.starts_with("/w/a.txt (update)\n@@\n-a\n+b"), "{shown}");
    let mut grant = ask.clone();
    grant["id"] = json!(6);
    grant["params"]["grantRoot"] = json!("/w");
    assert!(matches!(&t.on(&grant)[0], Out::Ask { only_terminal: true, .. }));
    // A change Huddle did not see is not shown as nothing: the terminal answers it.
    let mut unseen = ask.clone();
    unseen["id"] = json!(7);
    unseen["params"]["itemId"] = json!("fc-unseen");
    assert!(matches!(&t.on(&unseen)[0], Out::Ask { only_terminal: true, .. }));
}

#[test]
fn a_stop_names_the_turn_and_only_its_commands() {
    let mut t = Tracker::new(T);
    assert_eq!(t.stop(), None);
    t.on(&turn_started(TURN));
    t.on(&item("item/started", TURN, user_message("go")));
    t.on(&item("item/started", TURN, command("exec-1", "inProgress", None, None)));
    let (turn, commands) = t.stop().unwrap();
    assert_eq!(turn, TURN);
    assert_eq!(commands, HashSet::from(["exec-1".to_string()]));
    // Once.
    assert_eq!(t.stop(), None);
    // Its end is Huddle's stop, not the terminal's interrupt.
    assert_eq!(
        t.on(&turn_completed(TURN, "interrupted")),
        vec![Out::Result { failed: false, session_id: None, interrupted: false }]
    );
    assert_eq!(t.take_left(), None);
    // Esc in the terminal: the turn says so, and its commands are looked at once.
    t.on(&turn_started("t2"));
    t.on(&item("item/started", "t2", user_message("go")));
    t.on(&item("item/started", "t2", command("exec-9", "inProgress", None, None)));
    assert_eq!(
        t.on(&turn_completed("t2", "interrupted")),
        vec![Out::Result { failed: false, session_id: None, interrupted: true }]
    );
    assert_eq!(t.take_left(), Some(("t2".to_string(), HashSet::from(["exec-9".to_string()]))));
    assert_eq!(t.take_left(), None);
}

#[test]
fn the_end_of_the_thread_and_a_change_of_settings_are_reported() {
    let mut t = Tracker::new(T);
    assert!(t.on(&note("thread/closed", json!({ "threadId": "01a29ac6-6382" }))).is_empty());
    assert!(matches!(&t.on(&note("thread/closed", json!({ "threadId": T })))[..], [Out::Closed { .. }]));
    let s = note(
        "thread/settings/updated",
        json!({ "threadId": T, "threadSettings": { "approvalPolicy": "never", "approvalsReviewer": "user",
                "sandboxPolicy": { "type": "dangerFullAccess" }, "cwd": "/w", "model": "m", "modelProvider": "openai",
                "collaborationMode": { "mode": "default" } } }),
    );
    assert_eq!(
        t.on(&s),
        vec![Out::Settings { policy: json!("never"), sandbox: "dangerFullAccess".into(), reviewer: "user".into() }]
    );
    // Messages that are not the session's work say nothing.
    for m in ["configWarning", "account/rateLimits/updated", "thread/tokenUsage/updated", "turn/moderationMetadata"] {
        assert!(t.on(&note(m, json!({ "threadId": T }))).is_empty(), "{m}");
    }
}

/// A home folder deep enough that its socket's path does not fit a socket address (it did not in the real run here):
/// the connection goes through the folder instead.
#[cfg(target_os = "linux")]
#[tokio::test]
async fn a_socket_path_too_long_for_an_address_still_connects() {
    let base = std::env::temp_dir().join(format!("huddle-cx-{}", ulid::Ulid::generate()));
    let deep = base.join("a".repeat(60)).join("b".repeat(60));
    std::fs::create_dir_all(&deep).unwrap();
    let path = deep.join("app-server-control.sock");
    assert!(path.as_os_str().len() > 107);
    // Bound the same way, through the folder.
    let folder = std::fs::File::open(&deep).unwrap();
    use std::os::fd::AsRawFd;
    let short = format!("/proc/self/fd/{}/app-server-control.sock", folder.as_raw_fd());
    let listener = std::os::unix::net::UnixListener::bind(&short).unwrap();
    drop(folder);
    assert!(tokio::net::UnixStream::connect(&path).await.is_err(), "the long path alone does not connect");
    assert!(connect_unix(&path).await.is_ok());
    drop(listener);
    let _ = std::fs::remove_dir_all(&base);
}
