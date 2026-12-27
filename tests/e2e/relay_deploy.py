"""Huddle's relay server as it is deployed (docs/relay-server.md): behind something that ends TLS, and ending TLS itself
with its certificate and key given as PEM text in variables, restarted while two computers talk through it.

    cargo build && sudo python3 tests/e2e/relay_deploy.py
    HUDDLE_RELAY_IMAGE=huddle-relay:test sudo -E python3 tests/e2e/relay_deploy.py   # the server from the image

Runs as root (Linux): the two computers' daemons run as a user of their own, and an iptables rule for that user only
drops their UDP (except to the relay's address discovery port), so they cannot connect directly and everything they
say goes through the relay. The rule is removed at the end. Needs openssl and nginx.

Three shapes, one after the other, for one team of two (alex, bob), local-network discovery off:
- "tls-tcp": a proxy that ends TLS and passes the bytes on (as an AWS Network Load Balancer's TLS listener does);
- "nginx": nginx ending TLS and passing the relay's websocket on (as a Kubernetes Ingress controller does);
- "relay-tls": the relay ends TLS itself, certificate and key as PEM text in HUDDLE_RELAY_TLS_CERT and _KEY (as ECS
  puts secrets from Secrets Manager in them), with address discovery on UDP.
For each: the team switches to it (moving from the one before, which then stops), both computers get on it, `team`
shows each other reached through the relay, a message from alex reaches bob; then the relay server restarts, and (for
the first two) the proxy restarts, and after each the relay lets both computers in again and a message reaches bob
again. Prints how long each took from the restart. Then carol, with only the team's link and no direct way to anyone,
joins through the last relay (by the link's pass) and alex reaches her through it. At the end: the servers' logs have only their start, team sizes
and short ids, and never the key.
The server: HUDDLE_RELAY_IMAGE (run with docker, host network, read-only, no capabilities, as the image's user), else
the huddle binary (HUDDLE_RELAY_BIN, default the one under test).
Not covered: AWS itself, a real load balancer, two computers, NAT.
"""
import asyncio, os, re, shutil, signal, socket, ssl, subprocess, sys, tempfile, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # -I leaves it out
import person

if len(sys.argv) == 6 and sys.argv[1] == "--tls-proxy":
    # The proxy that ends TLS: python3 relay_deploy.py --tls-proxy PORT BACKEND_PORT CERT KEY
    _, _, port, backend, cert, key = sys.argv

    async def pipe(r, w):
        try:
            while d := await r.read(65536):
                w.write(d)
                await w.drain()
        except Exception:
            pass
        finally:
            w.close()

    async def handle(cr, cw):
        try:
            br, bw = await asyncio.open_connection("127.0.0.1", int(backend))
        except OSError:
            cw.close()
            return
        await asyncio.gather(pipe(cr, bw), pipe(br, cw))

    async def main():
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(cert, key)
        srv = await asyncio.start_server(handle, "127.0.0.1", int(port), ssl=ctx)
        async with srv:
            await srv.serve_forever()

    asyncio.run(main())
    sys.exit(0)

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BIN_SRC = os.environ.get("HUDDLE_BIN", os.path.join(ROOT, "target", "debug", "huddle"))
IMAGE = os.environ.get("HUDDLE_RELAY_IMAGE")
UID = 64123  # the daemons' user: no other process runs as it
D = tempfile.mkdtemp(prefix="huddle-relaydeploy-")
WINDOW = person.window(D)
os.chmod(D, 0o755)
BIN = os.path.join(D, "huddle")
shutil.copy(BIN_SRC, BIN)
SERVER_BIN = os.environ.get("HUDDLE_RELAY_BIN", BIN)
PEOPLE = {"alex": "mbp", "bob": "xps", "carol": "nuc"}
H = {who: os.path.join(D, who) for who in PEOPLE}
TAG = f"huddle-e2e-{os.getpid()}"
results = []
T0 = time.time()
print(f"Working folder: {D}", flush=True)


def check(name, ok, detail=""):
    results.append(bool(ok))
    print(f"{'PASS' if ok else 'FAIL'}: [{time.time() - T0:5.1f}s] {name}" + ("" if ok else f"\n      {detail}"), flush=True)


def env(who):
    # Nothing of this computer's environment but PATH: no proxy, no agent's variables, no credentials.
    home = os.path.join(D, "home-" + who)
    return dict(PATH=os.environ.get("PATH", "/usr/bin:/bin"), LANG="C.UTF-8", TERM="xterm", HOME=home,
                HUDDLE_HOME=H[who], HUDDLE_MACHINE=PEOPLE[who], HUDDLE_NO_SERVICE="1", HUDDLE_NO_UPDATE="1",
                HUDDLE_NO_TRAY="1", HUDDLE_NO_MDNS="1", CLAUDE_CONFIG_DIR=os.path.join(home, ".claude"),
                DO_NOT_TRACK="1", SSL_CERT_FILE=os.path.join(D, "ca.pem"), HUDDLE_CONFIRM_BIN=WINDOW)


def cli(who, *args, timeout=120):
    return person.confirming([BIN, *args], env(who), timeout, user=UID, group=UID, extra_groups=[], cwd=D)


def until(f, secs=60):
    t = time.time()
    while time.time() - t < secs:
        if v := f():
            return v
        time.sleep(0.5)
    return None


def is_on(who, url):
    return f"The team's relay: {url}" in (o := cli(who, "relay")) and "This computer is on it now." in o


def both_on(url, secs=120):
    t, took = time.time(), {}
    while time.time() - t < secs and len(took) < 2:
        for who in ("alex", "bob"):
            if who not in took and is_on(who, url):
                took[who] = round(time.time() - t, 1)
        time.sleep(0.5)
    return took


def free_port(kind=socket.SOCK_STREAM):
    s = socket.socket(socket.AF_INET, kind)
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def reached(other, machine, how):
    return lambda o: re.search(rf"{other}\s+{machine}\s+{how}", o) is not None


rounds = 0


def message_reaches_bob(secs=60):
    """alex sends bob's terminal a message; returns how long until bob's `listen` printed it, or None."""
    global rounds
    rounds += 1
    body = f"hello {rounds}"
    listen = subprocess.Popen([BIN, "listen", "--as", "terminal", "--wait", str(secs)], env=env("bob"),
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, stdin=subprocess.DEVNULL,
                              user=UID, group=UID, extra_groups=[], cwd=D)
    try:
        t = time.time()
        if not until(lambda: re.search(r"bob · xps[^\n]*\n\s+terminal\s", cli("alex", "who", "--all")), secs):
            listen.kill()
            print(f"      alex never saw bob/terminal: {cli('alex', 'who', '--all')}\n      bob's listen: "
                  f"{listen.communicate()[0]}", flush=True)
            return None
        out = cli("alex", "send", "bob/terminal", body)
        if "rror" in out:
            print(f"      send: {out}", flush=True)
            return None
        got, _ = listen.communicate(timeout=secs + 10)
        if body not in got:
            print(f"      bob's listen printed: {got}", flush=True)
            return None
        return round(time.time() - t, 1)
    finally:
        if listen.poll() is None:
            listen.kill()
            listen.wait()



def back_after(what, server, restart):
    """Restarts something between the computers and the relay; checks that both computers are let in by the relay
    again, then that a message gets through, and prints how long each took from the restart."""
    with open(server.log) as f:
        f.seek(0, 2)
        mark = f.tell()
    t = time.time()
    restart()

    def both_let_in():
        with open(server.log) as f:
            f.seek(mark)
            return len(set(re.findall(r" relay: let in ([0-9a-f]{10})", f.read()))) >= 2
    ok = until(both_let_in, 120)
    took = round(time.time() - t, 1)
    check(f"{what}: both computers connect to the relay again", ok, open(server.log).read()[mark:])
    got = message_reaches_bob()
    check(f"{what}: ...and a message from alex reaches bob", got is not None)
    print(f"      seconds from the restart until both were let in again: {took}; until bob had a message: "
          f"{round(time.time() - t, 1) if got is not None else None}", flush=True)


# ---- a test authority and a certificate for localhost from it, as a company's own would be ----
def openssl(*args):
    subprocess.run(["openssl", *args], check=True, capture_output=True, cwd=D)


ec = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes"]
openssl("req", "-x509", "-days", "1", "-subj", "/CN=test authority", "-addext", "keyUsage=critical,keyCertSign,cRLSign",
        *ec, "-keyout", "ca-key.pem", "-out", "ca.pem")
openssl("req", "-new", "-subj", "/CN=localhost", *ec, "-keyout", "key.pem", "-out", "req.pem")
with open(os.path.join(D, "ext.cnf"), "w") as f:
    f.write("subjectAltName=DNS:localhost,IP:127.0.0.1\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature\n"
            "extendedKeyUsage=serverAuth\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid,issuer\n")
openssl("x509", "-req", "-in", "req.pem", "-CA", "ca.pem", "-CAkey", "ca-key.pem", "-CAcreateserial", "-days", "1",
        "-extfile", "ext.cnf", "-out", "cert.pem")
CERT, KEY = os.path.join(D, "cert.pem"), os.path.join(D, "key.pem")
os.chmod(os.path.join(D, "ca.pem"), 0o644)
KEY_TEXT = open(KEY).read()
KEY_LINE = KEY_TEXT.splitlines()[1]


class Server:
    """`huddle relay serve`, from the image or the binary, with settings in its environment only."""

    def __init__(self, port, team, tls=False, quic=None):
        self.port, self.team, self.tls, self.quic, self.p = port, team, tls, quic, None
        self.log = os.path.join(D, f"relay-{port}.log")

    def let_in(self):
        """How many times the relay has let a computer in, over all its runs."""
        try:
            return open(self.log).read().count(" relay: let in ")
        except OSError:
            return 0

    def start(self):
        e = {"HUDDLE_RELAY_LISTEN": f"127.0.0.1:{self.port}", "HUDDLE_RELAY_TEAMS": self.team}
        if self.tls:
            # PEM text, not file names: as ECS gives a container its secrets.
            e.update(HUDDLE_RELAY_TLS_CERT=open(CERT).read(), HUDDLE_RELAY_TLS_KEY=KEY_TEXT,
                     HUDDLE_RELAY_QUIC_PORT=str(self.quic))
        if IMAGE:
            self.name = f"{TAG}-{self.port}"
            args = ["docker", "run", "--name", self.name, "--network", "host", "--read-only", "--cap-drop", "ALL",
                    "--security-opt", "no-new-privileges"]
            for k in e:
                args += ["-e", k]
            args.append(IMAGE)
            run_env = dict(os.environ, **e)
        else:
            empty = os.path.join(D, "server-home")
            os.makedirs(empty, exist_ok=True)
            args = [SERVER_BIN, "relay", "serve"]
            run_env = dict(PATH="/usr/bin:/bin", HOME=empty, HUDDLE_HOME=os.path.join(empty, "huddle"), **e)
        with open(self.log, "a") as out:
            self.p = subprocess.Popen(args, env=run_env, stdout=out, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL)
        scheme = "https" if self.tls else "http"
        ctx = ssl.create_default_context(cafile=os.path.join(D, "ca.pem"))
        import urllib.request
        ok = until(lambda: self._health(urllib.request, f"{scheme}://localhost:{self.port}/healthz", ctx), 30)
        assert ok, "the relay server did not answer its health check"

    @staticmethod
    def _health(urllib_request, url, ctx):
        try:
            opener = urllib_request.build_opener(urllib_request.ProxyHandler({}), urllib_request.HTTPSHandler(context=ctx))
            return opener.open(url, timeout=2).read() == b"ok\n"
        except Exception:
            return False

    def stop(self):
        if not self.p:
            return
        if IMAGE:
            subprocess.run(["docker", "stop", "-t", "10", self.name], capture_output=True)
        else:
            self.p.send_signal(signal.SIGTERM)
        self.p.wait(30)
        if IMAGE:
            subprocess.run(["docker", "rm", "-f", self.name], capture_output=True)
        self.p = None

    def restart(self):
        self.stop()
        self.start()


class TlsProxy:
    def __init__(self, port, backend):
        self.port, self.backend, self.p = port, backend, None

    def start(self):
        self.p = subprocess.Popen([sys.executable, "-I", os.path.abspath(__file__), "--tls-proxy", str(self.port),
                                   str(self.backend), CERT, KEY], stdin=subprocess.DEVNULL)
        assert until(self._open, 10), "the TLS proxy did not start"

    def _open(self):
        try:
            socket.create_connection(("127.0.0.1", self.port), 1).close()
            return True
        except OSError:
            return False

    def stop(self):
        if self.p:
            self.p.terminate()
            self.p.wait(10)
            self.p = None

    def restart(self):
        self.stop()
        self.start()


class Nginx(TlsProxy):
    def start(self):
        conf = os.path.join(D, f"nginx-{self.port}.conf")
        tmp = os.path.join(D, f"nginx-{self.port}")
        os.makedirs(tmp, exist_ok=True)
        with open(conf, "w") as f:
            f.write(f"""daemon off;
worker_processes 1;
pid {tmp}/nginx.pid;
error_log {tmp}/error.log;
events {{}}
http {{
  access_log off;
  client_body_temp_path {tmp}/body; proxy_temp_path {tmp}/proxy; fastcgi_temp_path {tmp}/fcgi;
  uwsgi_temp_path {tmp}/uwsgi; scgi_temp_path {tmp}/scgi;
  map $http_upgrade $connection_upgrade {{ default upgrade; '' close; }}
  server {{
    listen 127.0.0.1:{self.port} ssl;
    ssl_certificate {CERT};
    ssl_certificate_key {KEY};
    location / {{
      proxy_pass http://127.0.0.1:{self.backend};
      proxy_http_version 1.1;
      proxy_set_header Upgrade $http_upgrade;
      proxy_set_header Connection $connection_upgrade;
      proxy_set_header Host $host;
      proxy_read_timeout 3600s;
      proxy_send_timeout 3600s;
      proxy_buffering off;
    }}
  }}
}}
""")
        self.p = subprocess.Popen(["nginx", "-p", tmp, "-c", conf], stdin=subprocess.DEVNULL)
        assert until(self._open, 10), "nginx did not start"

    def stop(self):
        if self.p:
            # Fast shutdown, as when the controller's pod is replaced (a graceful one waits for the relay's
            # connections, which stay open).
            self.p.send_signal(signal.SIGTERM)
            self.p.wait(15)
            self.p = None


def iptables(op, quic_ports):
    # The daemons' user: no UDP, except to the relays' address discovery ports.
    for proto_args in (["-p", "udp", "-m", "multiport", "!", "--dports", ",".join(map(str, quic_ports))],):
        r = subprocess.run(["iptables", op, "OUTPUT", "-m", "owner", "--uid-owner", str(UID), *proto_args,
                            "-m", "comment", "--comment", TAG, "-j", "DROP"], capture_output=True, text=True)
        if r.returncode != 0:
            raise RuntimeError(r.stderr)
    for v6 in ("ip6tables",):
        subprocess.run([v6, op, "OUTPUT", "-m", "owner", "--uid-owner", str(UID), "-p", "udp", "-m", "comment",
                        "--comment", TAG, "-j", "DROP"], capture_output=True)


for who in PEOPLE:
    for p in (H[who], os.path.join(D, "home-" + who)):
        os.makedirs(p)
        os.chown(p, UID, UID)

servers, proxies, blocked = [], [], None
try:
    key = cli("alex", "endpoint")
    cli("bob", "endpoint")
    cli("alex", "init", "acme", "--as", "alex", "--no-setup", "--no-relay")
    link = re.search(r"(hd1-\S+)", cli("alex", "link")).group(1)
    cli("bob", "join", link, "--as", "bob", "--no-setup")
    out = until(lambda: (o := cli("alex", "team")) and reached("bob", "xps", "direct")(o) and o, 90)
    check("a team of two, no relay yet, connected directly", out, cli("alex", "team"))
    # A project with both in it: a terminal reaches only machines it shares one with.
    out = cli("alex", "project", "create", "web", "--repo", "acme/web") + cli("alex", "project", "add", "web", "bob")
    check("a project with both in it", "Created project web" in out, out)

    quic = free_port(socket.SOCK_DGRAM)
    shapes = [("tls-tcp", TlsProxy), ("nginx", Nginx), ("relay-tls", None)]
    before = None
    for name, proxy_kind in shapes:
        print(f"--- {name}", flush=True)
        relay_port = free_port()
        server = Server(relay_port, key, tls=proxy_kind is None, quic=quic)
        servers.append(server)
        server.start()
        proxy = None
        if proxy_kind:
            proxy = proxy_kind(free_port(), relay_port)
            proxies.append(proxy)
            proxy.start()
        url = f"https://localhost:{proxy.port if proxy else relay_port}"
        out = cli("alex", "relay", url, timeout=180)
        check(f"{name}: the relay is checked and the team switches to it", f"The team now uses its own relay {url}" in out,
              out)
        took = both_on(url)
        check(f"{name}: both computers get on it", len(took) == 2, took)
        print(f"      seconds until on it, after the switch: {took}", flush=True)
        # The relay before this one can stop now that both are on this one.
        if before:
            for x in before:
                if x:
                    x.stop()
        before = (server, proxy)
        if blocked is None:
            iptables("-A", [quic])
            blocked = True
            print("      UDP of the daemons' user dropped (but for address discovery): no direct connection now",
                  flush=True)
            cli("alex", "stop")
            cli("bob", "stop")
            both_on(url)
        out = until(lambda: (o := cli("alex", "team")) and reached("bob", "xps", "relay")(o) and o, 90)
        check(f"{name}: alex reaches bob through the relay", out, cli("alex", "team"))
        took = message_reaches_bob()
        check(f"{name}: a message from alex reaches bob", took is not None)
        print(f"      seconds until bob had it: {took}", flush=True)

        back_after(f"{name}: relay server restarted", server, server.restart)
        if proxy:
            back_after(f"{name}: {'nginx' if proxy_kind is Nginx else 'TLS proxy'} restarted", server, proxy.restart)

    # carol has only the team's link, and no direct way to anyone: she joins through the relay, by the link's pass.
    link = re.search(r"(hd1-\S+)", cli("alex", "link")).group(1)
    out = cli("carol", "join", link, "--as", "carol", "--no-setup", timeout=180)
    check("carol, with only the link and no direct way, joins through the team's relay", "acme" in out
          and "couldn't" not in out, out)
    out = until(lambda: (o := cli("alex", "team")) and reached("carol", "nuc", "relay")(o) and o, 90)
    check("alex reaches carol through the relay", out, cli("alex", "team"))

    out = cli("alex", "doctor", timeout=180)
    check("doctor on alex's computer says it is on the team's relay", "Huddle's own relay" in out or url in out, out)

    for s in servers:
        s.stop()
    lines = "".join(open(s.log).read() for s in servers).strip().splitlines()
    # each line is stamped with its UTC time (ee89af7), not milliseconds since 1970
    plain = re.compile(r"^\[\d{4}-\d\d-\d\d \d\d:\d\d:\d\dZ\] relay: (Huddle relay on .*|no address discovery .*|"
                       r"address discovery on UDP .*|"
                       r"health check: .*|stopping|team [0-9a-f]{10} lets \d+ computers? in|let in [0-9a-f]{10}|"
                       r"refused [0-9a-f]{10}: .*|dropped [0-9a-f]{10}: .*|let [0-9a-f]{10} in by a pass, to join)$")
    odd = [l for l in lines if not plain.match(l)]
    check("the servers' logs have only their start, team sizes and short ids", lines and not odd, odd or lines)
    check("...and never the TLS key", not any(KEY_LINE in l for l in lines))
    check("the relay-tls server said it answers address discovery", any("address discovery on UDP" in l for l in lines))
finally:
    for s in servers:
        try:
            s.stop()
        except Exception:
            if s.p:
                s.p.kill()
    for p in proxies:
        try:
            p.stop()
        except Exception:
            if p.p:
                p.p.kill()
    for who in PEOPLE:
        try:
            cli(who, "stop", timeout=30)
        except Exception:
            pass
    if blocked:
        iptables("-D", [quic])
    # Daemons started on demand by `stop` above, or still running: their user runs nothing else.
    subprocess.run(["pkill", "-u", str(UID)], capture_output=True)
    until(lambda: subprocess.run(["pgrep", "-u", str(UID)], capture_output=True).returncode != 0, 20)

print(f"\n{sum(results)}/{len(results)} passed", flush=True)
sys.exit(0 if all(results) else 1)
