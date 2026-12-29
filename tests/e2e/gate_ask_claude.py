"""What Claude Code does with the gate's "ask", checked against the real program with no account: a stand-in for the
model's API (it answers every turn with one Bash call, rm of a file) and a stand-in PreToolUse hook that prints the
exact "ask" the gate's hook prints (gatehook::emit). For each permission mode, with and without an allow rule that
covers the call, it prints whether Claude Code asked (a can_use_tool request, which the script refuses) and whether
the file went. A control without the hook shows the allow rule alone runs it.

    python3 tests/e2e/gate_ask_claude.py

Needs  on PATH. Each run has a HOME and CLAUDE_CONFIG_DIR of its own; no real settings are read or written.
On 2026-12-29, Claude Code 2.1.358 on Linux asked in default, acceptEdits, plan, auto, dontAsk and bypassPermissions,
with and without the allow rule, and nothing ran;  with no one to answer refused the call.
"""
import json, os, select, shutil, subprocess, sys, tempfile, threading, time, http.server, itertools
D = tempfile.mkdtemp(prefix="huddle-ask-")
VICTIM = os.path.join(D, "victim")

n = itertools.count()
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['content-length'])))
        msgs = body.get('messages', [])
        last = msgs[-1]['content'] if msgs else ''
        had_result = isinstance(last, list) and any(isinstance(b, dict) and b.get('type')=='tool_result' for b in last)
        tools = [t.get('name') for t in body.get('tools', [])]
        if 'Bash' not in tools or had_result:
            blocks=[{"type":"text","text":"done"}]; stop="end_turn"
        else:
            blocks=[{"type":"tool_use","id":"toolu_%d"%next(n),"name":"Bash","input":{"command":"rm -f "+VICTIM,"description":"remove"}}]; stop="tool_use"
        if not body.get('stream'):
            out={"id":"msg_1","type":"message","role":"assistant","model":body.get('model'),"content":blocks,"stop_reason":stop,"usage":{"input_tokens":1,"output_tokens":1}}
            b=json.dumps(out).encode(); self.send_response(200); self.send_header('content-type','application/json'); self.send_header('content-length',str(len(b))); self.end_headers(); self.wfile.write(b); return
        self.send_response(200); self.send_header('content-type','text/event-stream'); self.end_headers()
        def ev(t,d): self.wfile.write(f"event: {t}\ndata: {json.dumps(d)}\n\n".encode())
        ev('message_start',{"type":"message_start","message":{"id":"msg_1","type":"message","role":"assistant","model":body.get('model'),"content":[],"stop_reason":None,"usage":{"input_tokens":1,"output_tokens":1}}})
        for i,b in enumerate(blocks):
            if b['type']=='text':
                ev('content_block_start',{"type":"content_block_start","index":i,"content_block":{"type":"text","text":""}})
                ev('content_block_delta',{"type":"content_block_delta","index":i,"delta":{"type":"text_delta","text":b['text']}})
            else:
                ev('content_block_start',{"type":"content_block_start","index":i,"content_block":{"type":"tool_use","id":b['id'],"name":b['name'],"input":{}}})
                ev('content_block_delta',{"type":"content_block_delta","index":i,"delta":{"type":"input_json_delta","partial_json":json.dumps(b['input'])}})
            ev('content_block_stop',{"type":"content_block_stop","index":i})
        ev('message_delta',{"type":"message_delta","delta":{"stop_reason":stop},"usage":{"output_tokens":1}})
        ev('message_stop',{"type":"message_stop"})


srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
PORT = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
HOOK = os.path.join(D, "hook.sh")
with open(HOOK, "w") as f:
    f.write("#!/bin/sh\ncat > /dev/null\necho '" + json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse",
            "permissionDecision": "ask", "permissionDecisionReason": "Huddle: in api, commands wait for your yes."}}) + "'\n")
os.chmod(HOOK, 0o755)
def run(mode, hook=True, allow_rule=False):
    home=os.path.join(D,'home-'+mode+('-h' if hook else '')+('-r' if allow_rule else '')); os.makedirs(home,exist_ok=True)
    open(VICTIM,'w').write('x')
    st={"hooks":{"PreToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":HOOK}]}]}} if hook else {}
    if allow_rule: st["permissions"]={"allow":["Bash(rm:*)","Bash"]}
    sf=os.path.join(home,'s.json'); json.dump(st,open(sf,'w'))
    keep={k:v for k,v in os.environ.items() if not (k.startswith('CLAUDE') or k.startswith('ANTHROPIC') or k in('AI_AGENT','GITHUB_ACTIONS'))}
    env=dict(keep,HOME=home,CLAUDE_CONFIG_DIR=os.path.join(home,'.claude'),ANTHROPIC_BASE_URL='http://127.0.0.1:%d' % PORT,ANTHROPIC_API_KEY='sk-ant-dummy',DISABLE_TELEMETRY='1',CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC='1')
    args=['claude','-p','--input-format','stream-json','--output-format','stream-json','--verbose','--permission-prompt-tool','stdio','--settings',sf,'--model','claude-sonnet-4-5']
    if mode=='bypassPermissions': args+=['--dangerously-skip-permissions']
    else: args+=['--permission-mode',mode]
    p=subprocess.Popen(args,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=env,cwd=D,text=True)  # noqa
    p.stdin.write(json.dumps({"type":"user","message":{"role":"user","content":"remove victim"}})+"\n"); p.stdin.flush()
    asked=None; t0=time.time(); out=[]
    while time.time()-t0<40:
        r,_,_=select.select([p.stdout],[],[],1)
        if not r: continue
        line=p.stdout.readline()
        if not line: break
        try: v=json.loads(line)
        except: continue
        out.append(v.get('type'))
        if v.get('type')=='control_request' and v['request'].get('subtype')=='can_use_tool':
            asked=v['request'].get('tool_name')
            p.stdin.write(json.dumps({"type":"control_response","response":{"subtype":"success","request_id":v['request_id'],"response":{"behavior":"deny","message":"no"}}})+"\n"); p.stdin.flush()
        if v.get('type')=='result': break
    p.kill()
    gone=not os.path.exists(VICTIM)
    print(f"{mode:18} hook={hook!s:5} allowrule={allow_rule!s:5} asked={asked} ran={gone} types={sorted(set(x for x in out if x))}", flush=True)
results = []
for m in sys.argv[1:] or ['nohook:default+rule', 'default', 'default+rule', 'acceptEdits', 'acceptEdits+rule', 'plan', 'auto', 'auto+rule', 'dontAsk', 'dontAsk+rule', 'bypassPermissions', 'bypassPermissions+rule']:
    hk, ar = True, False
    if m.endswith('+rule'): m=m[:-5]; ar=True
    if m.startswith('nohook:'): m=m[7:]; hk=False
    run(m,hk,ar)
shutil.rmtree(D, ignore_errors=True)
