"""A small stand-in for the app-server daemon of a Codex 0.179.0 terminal session, for tests/e2e/live.py.

    python3 fake_codex_appserver.py SOCKET CONTROL THREAD CWD LOG

It listens on SOCKET (WebSocket over a Unix socket, JSON-RPC in text frames, as the real control socket) and speaks the
part of the protocol Huddle uses, in the message shapes recorded from Codex 0.179.0: `initialize`, `thread/loaded/list`,
`hooks/list`, `thread/resume`, `turn/start`, `turn/interrupt`, `thread/backgroundTerminals/list` and `terminate`, the
turn and item notifications, `item/commandExecution/requestApproval` sent to every client of the thread (each with its
own id, numbered per connection from 0), and `serverRequest/resolved` to every client once one answers.

It is also the host's terminal: on CONTROL (a Unix socket, one JSON command per line, one JSON answer per line) the test
types a turn, answers a request, presses Esc, changes the settings or the gate hook's trust, or stops the server.

How a turn behaves follows its text: `RUN: CMD` asks to run CMD (a command item that needs approval), and once accepted
a CMD starting `sleep N` runs N seconds as a background terminal that `turn/interrupt` does not stop (as measured) and
`terminate` does; the turn ends when the command does. Any other text is answered with `echo: TEXT`. Everything it
receives is appended to LOG as JSON lines. It never contacts a model.
"""
import base64, hashlib, json, os, socket, struct, sys, threading, time, uuid

SOCK, CONTROL, THREAD, CWD, LOG = sys.argv[1:6]
lock = threading.RLock()
clients = []          # Client objects
state = {
    "policy": "on-request", "sandbox": "workspaceWrite", "reviewer": "user", "trust": "trusted",
    "owner": None,        # set: thread/resume answers "already has an active writer"
    "protocol": "same",   # "old": hooks/list is an unknown method
    "turn": None,         # the running turn: {id, text, by, items, status}
    "turns": [],          # finished turns: {id, text, by, status}
    "pending": [],        # approvals: {key, turn, item, command, ids: {client: id}}
    "terminals": {},      # processId -> {itemId, command, turn, end, done, terminated, file}
    "decisions": [],      # {key, by, decision}
    "made": [],           # files the commands made
}


def log(**row):
    with lock, open(LOG, "a") as f:
        f.write(json.dumps({"t": round(time.time(), 3), **row}) + "\n")


def now_ms():
    return int(time.time() * 1000)


class Client:
    def __init__(self, conn, n):
        self.conn, self.n, self.wlock = conn, n, threading.Lock()
        self.subscribed, self.next_req, self.rest, self.alive = False, 0, b"", True

    def recvn(self, k):
        while len(self.rest) < k:
            d = self.conn.recv(65536)
            if not d:
                raise EOFError
            self.rest += d
        out, self.rest = self.rest[:k], self.rest[k:]
        return out

    def frames(self):
        msg = b""
        while True:
            h = self.recvn(2)
            op, ln = h[0] & 0x0F, h[1] & 0x7F
            if ln == 126:
                ln = struct.unpack(">H", self.recvn(2))[0]
            elif ln == 127:
                ln = struct.unpack(">Q", self.recvn(8))[0]
            mask = self.recvn(4) if h[1] & 0x80 else b"\0\0\0\0"
            data = bytes(b ^ mask[i % 4] for i, b in enumerate(self.recvn(ln)))
            if op == 8:
                return
            if op == 9:
                self.frame(10, data)
                continue
            if op in (0, 1, 2):
                msg += data
                if h[0] & 0x80:
                    yield msg
                    msg = b""

    def frame(self, op, data):
        n = len(data)
        head = bytes([0x80 | op, n]) if n < 126 else (bytes([0x80 | op, 126]) + struct.pack(">H", n) if n < 65536
                                                     else bytes([0x80 | op, 127]) + struct.pack(">Q", n))
        with self.wlock:
            try:
                self.conn.sendall(head + data)
            except OSError:
                self.alive = False

    def send(self, obj):
        if self.alive:
            self.frame(1, json.dumps(obj).encode())

    def close(self):
        self.alive = False
        try:
            self.frame(8, b"")
            self.conn.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass


def broadcast(method, params):
    for c in list(clients):
        if c.subscribed:
            c.send({"method": method, "params": params, "emittedAtMs": now_ms()})


def turn_obj(t, status, items=None):
    return {"id": t["id"], "clientTurnId": None, "rootTurnId": t["id"], "items": items or [], "itemsView": "notLoaded",
            "status": status, "error": None, "startedAt": int(time.time()), "completedAt": None, "durationMs": None}


def item_note(method, t, item):
    broadcast(method, {"item": item, "threadId": THREAD, "turnId": t["id"], "startedAtMs": now_ms()})


def command_item(t, iid, command, status, exit_code=None, output=None, pid=None):
    return {"type": "commandExecution", "id": iid, "pluginId": None, "scriptPath": None,
            "command": f"/bin/bash -lc '{command}'", "cwd": CWD, "processId": pid, "source": "unifiedExecStartup",
            "status": status, "commandActions": [{"type": "unknown", "command": command}],
            "aggregatedOutput": output, "exitCode": exit_code, "durationMs": None}


def start_turn(text, by):
    """Starts a turn (from a client's turn/start or the terminal). Returns the turn, or None if one runs."""
    with lock:
        if state["turn"]:
            return None
        t = {"id": str(uuid.uuid4()), "text": text, "by": by, "status": "inProgress"}
        state["turn"] = t
    threading.Thread(target=run_turn, args=(t,), daemon=True).start()
    return t


def run_turn(t):
    time.sleep(0.05)  # the answer to turn/start goes out first, as measured
    broadcast("thread/status/changed", {"threadId": THREAD, "status": {"type": "active", "activeFlags": []}})
    broadcast("turn/started", {"threadId": THREAD, "turn": turn_obj(t, "inProgress")})
    um = {"type": "userMessage", "id": str(uuid.uuid4()), "clientId": None,
          "content": [{"type": "text", "text": t["text"], "text_elements": []}]}
    item_note("item/started", t, um)
    item_note("item/completed", t, um)
    text = t["text"]
    if "RUN: " in text:
        command = text.split("RUN: ", 1)[1].split("\n")[0].strip()
        iid = "exec-" + str(uuid.uuid4())
        item_note("item/started", t, command_item(t, iid, command, "inProgress"))
        p = {"key": iid, "turn": t["id"], "item": iid, "command": command, "ids": {}, "answer": None,
             "event": threading.Event()}
        with lock:
            state["pending"].append(p)
            for c in clients:
                if c.subscribed:
                    rid = c.next_req
                    c.next_req += 1
                    p["ids"][c.n] = rid
                    net = ({"host": "example.org", "protocol": "https"} if state.get("network")
                           and command.startswith("curl") else None)
                    c.send({"method": "item/commandExecution/requestApproval", "id": rid, "params": {
                        "networkApprovalContext": net,
                        "kind": "command", "threadId": THREAD, "turnId": t["id"], "itemId": iid,
                        "startedAtMs": now_ms(), "environmentId": "local", "command": f"/bin/bash -lc '{command}'",
                        "cwd": CWD, "commandActions": [{"type": "unknown", "command": command}],
                        "proposedExecpolicyAmendment": command.split(),
                        "availableDecisions": ["accept", {"acceptWithExecpolicyAmendment": {
                            "execpolicy_amendment": command.split()}}, "cancel"]}})
        p["event"].wait()
        if p["answer"] != "accept" or t["status"] != "inProgress":
            item_note("item/completed", t, command_item(t, iid, command, "declined"))
            finish(t, "interrupted" if t["status"] == "interrupted" else "completed",
                   "I did not run it." if t["status"] != "interrupted" else None)
            return
        run_command(t, iid, command)
        return
    time.sleep(0.3)
    finish(t, "completed", f"echo: {text}")


def run_command(t, iid, command):
    pid = str(80000 + len(state["terminals"]))
    secs = 0.2
    if command.startswith("sleep "):
        try:
            secs = float(command.split()[1])
        except (IndexError, ValueError):
            pass
    target = command.split("touch ", 1)[1].split()[0] if "touch " in command else None
    term = {"itemId": iid, "command": command, "turn": t["id"], "end": time.time() + secs, "terminated": False,
            "done": False, "file": target}
    with lock:
        state["terminals"][pid] = term
    item_note("item/started", t, command_item(t, iid, command, "inProgress", pid=pid))
    while time.time() < term["end"] and not term["terminated"]:
        time.sleep(0.05)
    with lock:
        term["done"] = True
        if not term["terminated"] and target:
            path = os.path.join(CWD, target)
            open(path, "w").close()
            state["made"].append(target)
    status, code = ("failed", -1) if term["terminated"] else ("completed", 0)
    item_note("item/completed", t, command_item(t, iid, command, status, code, "" if code == 0 else "killed", pid))
    if t["status"] == "inProgress":
        finish(t, "completed", "DONE")


def finish(t, status, reply):
    with lock:
        if state["turn"] is not t or t["status"] not in ("inProgress", "interrupted"):
            return
        if t["status"] == "interrupted":
            status, reply = "interrupted", None
        t["status"] = status
        state["turn"] = None
        state["turns"].append({k: t[k] for k in ("id", "text", "by", "status")})
    if reply:
        msg = {"type": "agentMessage", "moderation": None, "id": "msg_" + uuid.uuid4().hex[:12], "text": reply,
               "phase": "final_answer", "memoryCitation": None, "delivery": None, "questions": None}
        item_note("item/started", t, dict(msg, text=""))
        item_note("item/completed", t, msg)
    broadcast("turn/completed", {"threadId": THREAD, "turn": turn_obj(t, status)})
    broadcast("thread/status/changed", {"threadId": THREAD, "status": {"type": "idle"}})


def answer(p, decision, by):
    with lock:
        if p not in state["pending"]:
            return False
        state["pending"].remove(p)
        state["decisions"].append({"key": p["key"], "by": by, "decision": decision})
        p["answer"] = decision
        ids = dict(p["ids"])
    for c in list(clients):
        if c.n in ids:
            c.send({"method": "serverRequest/resolved", "params": {"threadId": THREAD, "requestId": ids[c.n]},
                    "emittedAtMs": now_ms()})
    p["event"].set()
    return True


def interrupt(by):
    with lock:
        t = state["turn"]
        if not t:
            return False
        t["status"] = "interrupted"
        pend = [p for p in state["pending"] if p["turn"] == t["id"]]
    for p in pend:
        answer(p, "decline", by + "-interrupt")
    # The turn ends; a command already running goes on (measured: turn/interrupt alone did not stop it).
    finish(t, "interrupted", None)
    return True


def hooks_list():
    exe = "'/fake/bin/huddle'"
    def h(event, command, trust):
        return {"key": f"/h/hooks.json:{event}:0:0", "eventName": event, "handlerType": "command", "command": command,
                "async": False, "matcher": "*", "timeoutSec": 10, "statusMessage": None,
                "additionalContextLimit": None, "sourcePath": "/h/hooks.json", "source": "user", "pluginId": None,
                "environmentId": None, "displayOrder": 0, "enabled": True, "isManaged": False,
                "currentHash": "sha256:00", "trustStatus": trust}
    return {"data": [{"cwd": CWD, "hooks": [h("sessionStart", f"{exe} hook codex session-start", "trusted"),
                                            h("preToolUse", f"{exe} gate-hook codex --budget 320", state["trust"])],
                      "warnings": [], "errors": []}]}


def handle(c, m):
    mid, method, p = m.get("id"), m.get("method"), m.get("params") or {}
    if method is None:
        # An answer to a request of ours.
        with lock:
            pend = [x for x in state["pending"] if x["ids"].get(c.n) == mid]
        if pend:
            answer(pend[0], (m.get("result") or {}).get("decision"), f"client{c.n}")
        return
    if mid is None:
        return
    ok = lambda r: c.send({"id": mid, "result": r})
    err = lambda code, msg: c.send({"error": {"code": code, "message": msg}, "id": mid})
    if method == "initialize":
        ok({"userAgent": "codex-tui/0.179.0 (fake; x86_64) (huddle-e2e)", "codexHome": "/h",
            "platformFamily": "unix", "platformOs": "linux"} if state["protocol"] != "init" else {})
    elif method == "thread/loaded/list":
        ok({"data": [THREAD, "01a29ac6-6382-7ff1-aece-a6a3cddaa23b"], "nextCursor": None})
    elif method == "hooks/list":
        if state["protocol"] == "old":
            err(-32601, "Method not found: hooks/list")
        else:
            ok(hooks_list())
    elif method == "thread/resume":
        if state["owner"]:
            return err(-32600, f"thread {THREAD} already has an active writer")
        c.subscribed = True
        t = state["turn"]
        status = {"type": "active", "activeFlags": []} if t else {"type": "idle"}
        turns = [{"id": x["id"], "status": x["status"], "items": []} for x in state["turns"]]
        if t:
            turns.append({"id": t["id"], "status": "inProgress", "items": [{"type": "userMessage", "id": "u",
                          "content": [{"type": "text", "text": t["text"], "text_elements": []}]}]})
        ok({"model": "fake-codex-model", "modelProvider": "openai", "cwd": CWD, "approvalPolicy": state["policy"],
            "approvalsReviewer": state["reviewer"],
            "sandbox": {"type": state["sandbox"], "writableRoots": [], "networkAccess": False},
            "thread": {"id": THREAD, "sessionId": THREAD, "status": status, "cwd": CWD, "cliVersion": "0.179.0",
                       "turns": turns}})
    elif method == "turn/start":
        text = "".join(i.get("text", "") for i in p.get("input", []) if i.get("type") == "text")
        t = start_turn(text, f"client{c.n}")
        if t is None:
            return err(-32600, "a turn is already running")
        ok({"turn": turn_obj(t, "inProgress")})
    elif method == "turn/interrupt":
        with lock:
            t = state["turn"]
        if not t or t["id"] != p.get("turnId"):
            return err(-32600, "no active turn to interrupt")
        ok({})
        interrupt(f"client{c.n}")
    elif method == "thread/backgroundTerminals/list":
        with lock:
            data = [{"itemId": x["itemId"], "processId": pid, "command": x["command"], "cwd": CWD, "osPid": None,
                     "cpuPercent": None, "rssKb": None} for pid, x in state["terminals"].items() if not x["done"]]
        ok({"data": data, "nextCursor": None})
    elif method == "thread/backgroundTerminals/terminate":
        with lock:
            x = state["terminals"].get(p.get("processId"))
            if x and not x["done"]:
                x["terminated"] = True
        ok({"terminated": bool(x)})
    else:
        err(-32601, f"Method not found: {method}")


def serve_client(conn, n):
    c = Client(conn, n)
    try:
        buf = b""
        while b"\r\n\r\n" not in buf:
            d = conn.recv(4096)
            if not d:
                return
            buf += d
        head, c.rest = buf.split(b"\r\n\r\n", 1)
        key = [l.split(b":", 1)[1].strip() for l in head.split(b"\r\n") if l.lower().startswith(b"sec-websocket-key")]
        if not key or b"upgrade: websocket" not in head.lower():
            conn.sendall(b"HTTP/1.1 400 Bad Request\r\n\r\n")
            return
        acc = base64.b64encode(hashlib.sha1(key[0] + b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest())
        conn.sendall(b"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                     b"Sec-WebSocket-Accept: " + acc + b"\r\n\r\n")
        with lock:
            clients.append(c)
        log(dir="open", client=n)
        for raw in c.frames():
            try:
                m = json.loads(raw)
            except ValueError:
                continue
            log(dir="in", client=n, m=m)
            handle(c, m)
    except (EOFError, OSError):
        pass
    finally:
        c.alive = False
        with lock:
            if c in clients:
                clients.remove(c)
        log(dir="closed", client=n)
        conn.close()


def control(conn):
    f = conn.makefile("rwb")
    for line in f:
        try:
            cmd = json.loads(line)
        except ValueError:
            continue
        op, r = cmd.get("op"), {"ok": True}
        if op == "type":
            t = start_turn(cmd["text"], "terminal")
            r = {"ok": t is not None, "turn": t and t["id"]}
        elif op == "approve":
            with lock:
                pend = list(state["pending"])
            r = {"ok": bool(pend) and answer(pend[0], cmd["decision"], "terminal")}
        elif op == "esc":
            r = {"ok": interrupt("terminal")}
        elif op == "set":
            with lock:
                state.update(cmd["values"])
            if "policy" in cmd["values"] or "sandbox" in cmd["values"]:
                broadcast("thread/settings/updated", {"threadId": THREAD, "threadSettings": {
                    "approvalPolicy": state["policy"], "approvalsReviewer": state["reviewer"],
                    "sandboxPolicy": {"type": state["sandbox"]}, "cwd": CWD, "model": "fake-codex-model",
                    "modelProvider": "openai", "collaborationMode": {"mode": "default"}}})
        elif op == "close":
            for c in list(clients):
                c.close()
        elif op == "state":
            with lock:
                r = {"turn": state["turn"] and {k: state["turn"][k] for k in ("id", "text", "by", "status")},
                     "turns": state["turns"], "decisions": state["decisions"], "made": state["made"],
                     "pending": [p["command"] for p in state["pending"]],
                     "terminals": {k: {kk: v for kk, v in x.items()} for k, x in state["terminals"].items()},
                     "clients": len(clients), "subscribed": sum(1 for c in clients if c.subscribed)}
        f.write((json.dumps(r) + "\n").encode())
        f.flush()


def listen(path, target):
    if os.path.lexists(path):
        os.unlink(path)
    s = socket.socket(socket.AF_UNIX)
    s.bind(path)
    s.listen(16)
    n = 0
    while True:
        conn, _ = s.accept()
        n += 1
        threading.Thread(target=target, args=(conn, n) if target is serve_client else (conn,), daemon=True).start()


threading.Thread(target=listen, args=(CONTROL, control), daemon=True).start()
listen(SOCK, serve_client)
