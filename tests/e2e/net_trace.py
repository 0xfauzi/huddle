"""Every outgoing connection, datagram destination and DNS question of a command and everything it starts.

    python3 tests/e2e/net_trace.py OUT.strace -- python3 tests/e2e/live.py claude
    HUDDLE_E2E_RELAY=http://localhost:3340 python3 tests/e2e/net_trace.py OUT.strace -- python3 tests/e2e/live.py claude
    python3 tests/e2e/net_trace.py OUT.strace          # only list an existing log

Runs the command under `strace -f` (Linux, strace installed) and lists, by destination, each connect() and each
datagram sent (sendto, sendmsg, sendmmsg), and the name in each DNS question sent to port 53. A UDP connect() sends
nothing (netdev's connect to 10.254.254.254:1 only finds the route). Names answered from /etc/hosts send no question.
Used to check that Huddle contacts no public server (DESIGN.md, "Relays").
"""
import collections, re, subprocess, sys

log = sys.argv[1]
if "--" in sys.argv:
    cmd = sys.argv[sys.argv.index("--") + 1:]
    subprocess.run(["strace", "-f", "-qq", "-s", "300", "-o", log, "-e",
                    "trace=connect,sendto,sendmsg,sendmmsg,execve,clone,clone3,fork,vfork", *cmd])
prog = {}          # pid -> program
first = None
conns = collections.Counter()
fd53 = set()
dns = collections.Counter()
line_re = re.compile(r"^(\d+)\s+(\w+)\((.*)$")
addr4 = re.compile(r'sin_port=htons\((\d+)\), sin_addr=inet_addr\("([\d.]+)"\)')
addr6 = re.compile(r'sin6_port=htons\((\d+)\).*?inet_pton\(AF_INET6, "([0-9a-f:.]+)"')
unix = re.compile(r'sun_path="([^"]+)"')


def qname(buf):
    # strace prints bytes as C escapes; turn them back into bytes, then read the question name after the 12-byte header.
    raw = buf.encode("latin1").decode("unicode_escape").encode("latin1")
    at, labels = 12, []
    while at < len(raw) and raw[at] != 0 and len(labels) < 30:
        n = raw[at]
        labels.append(raw[at + 1:at + 1 + n].decode("latin1"))
        at += 1 + n
    return ".".join(labels)


for line in open(log, errors="replace"):
    m = line_re.match(line)
    if not m:
        continue
    pid, call, rest = m.groups()
    if call in ("clone", "clone3", "fork", "vfork"):
        r = re.search(r"=\s*(\d+)\s*$", rest)
        if r:
            prog[r.group(1)] = prog.get(pid, "?")
        continue
    if call == "execve":
        p = re.match(r'"([^"]+)"', rest)
        if p and "= 0" in rest.rsplit(")", 1)[-1] or (p and "<unfinished" in rest):
            prog[pid] = p.group(1)
        continue
    # Every traced process: the test's own (python, git, the agent stand-ins) and Huddle's (CLI, daemons).
    if call in ("sendto", "sendmsg", "sendmmsg", "write") and (pid, rest.split(",", 1)[0].split("<")[0]) in fd53:
        q = re.search(r'"((?:\\x[0-9a-f]{2}|\\[0-7]{1,3}|\\.|[^"\\])*)"', rest)
        if q:
            try:
                dns[qname(q.group(1))] += 1
            except Exception:
                dns["(unreadable query)"] += 1
    kind = None
    for rx, fam in ((addr4, "ip4"), (addr6, "ip6")):
        a = rx.search(rest)
        if a:
            port, ip = a.groups()
            kind = (fam, ip, int(port))
            break
    if kind is None:
        u = unix.search(rest)
        if u and call == "connect":
            kind = ("unix", u.group(1).split("/")[-1], 0)
    if kind is None:
        continue
    fam, ip, port = kind
    if port == 53 and call == "connect":
        fd53.add((pid, rest.split(",", 1)[0].split("<")[0]))
    if port == 53 and call != "connect":
        q = re.search(r'"((?:\\x[0-9a-f]{2}|\\[0-7]{1,3}|\\.|[^"\\])*)"', rest)
        if q:
            try:
                dns[qname(q.group(1))] += 1
            except Exception:
                dns["(unreadable query)"] += 1
    if fam == "unix":
        continue
    conns[(call if call == "connect" else "send", fam, ip, port)] += 1

print("Outgoing connections and datagrams of every traced process, by destination:")
for (how, fam, ip, port), n in sorted(conns.items(), key=lambda kv: (kv[0][2], kv[0][3])):
    print(f"  {how:7} {ip}:{port}  x{n}")
print("Name lookups sent by any traced process (DNS questions):")
for name, n in sorted(dns.items()):
    print(f"  {name}  x{n}")
if not dns:
    print("  none")
