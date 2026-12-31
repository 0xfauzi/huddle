# Your team's relay on AWS (or Kubernetes)

Huddle uses no public relay. When two computers of a team cannot reach each other directly (different networks, a
company firewall, a developer workspace in the cloud), they need the team's own relay. This guide puts one in your AWS
account with one CloudFormation template, `deploy/relay/aws-ecs.yaml`, and ends with the address to paste into Huddle.
It is written for someone who has used AWS a little. The same relay on Kubernetes is at the end.

What the relay is: `huddle relay serve`, alone in a container (`deploy/relay/Dockerfile`: the static Linux build of
huddle and nothing else, run as a user that is not root). It lets in only the computers of the teams you name, learnt
from each team's signed member list (sent by the team's own computers), and drops a computer as soon as it is taken
out of its team. A computer joining with a team link is let in for 10 minutes by a pass made from the link, so that a
link is enough to join through it. It sees which computers connect, when, from which address, how much they send and
between which two computers, and the member list names their people and computers. It never sees what they say: that is encrypted end to end between the
computers. It keeps the member lists in memory only and writes no file. Its log has its start, team sizes and the first
10 digits of computer ids. DESIGN.md, "Huddle's own relay", has the details.

What the template makes: one ECS Fargate task (0.25 vCPU, 0.5 GB, the smallest size) in a cluster of its own, a Network
Load Balancer in front of it, whose address stays the same when the task restarts, two security groups, a role ECS
uses to start the task, and a CloudWatch log group. Optionally a DNS record in Route 53. The relay process itself gets
no AWS rights.

## 1. Choose

| | **Private** (default) | **Public** |
|---|---|---|
| Who can reach it | Computers inside the company's network: the VPC, and what is connected to it (VPN, Direct Connect, peering) | Any computer on the internet; only your teams' computers get in |
| For | A company team, workspaces that run inside the company's network | Friends at home on different networks, hosted workspaces outside the company's network (GitHub Codespaces and the like) |
| Load balancer | `internal`, in private subnets | `internet-facing`, in public subnets |
| TLS | Required, unless you choose plain http (see below) | Required |

And where TLS ends (`TlsAt`):
- `load-balancer` (default): the load balancer ends TLS with a certificate in AWS Certificate Manager (ACM): either one
  ACM issues for a name you own, or your company's own certificate imported into ACM.
- `relay`: the relay ends TLS itself, with the certificate and key kept in AWS Secrets Manager. The load balancer only
  passes bytes on. This also opens UDP 7842 for address discovery, which tells each computer the address it is seen
  at from outside, and so helps computers behind home routers connect directly instead of through the relay. On one
  computer, with address discovery each computer learnt its outside address and without it none did; how much it helps
  behind real routers was not measured.
- `none`: plain http on port 80, private only. Then anyone on the network path sees which computers use the relay,
  when and how much they send, and the team's member list with the names of its people and computers, and could pose
  as the relay. What the computers say to each other stays encrypted either way.

Computers trust the relay's certificate through their system's trust store, so a certificate from a company's own
authority works on computers that have that authority installed (company laptops usually do).

## 2. Before you start

- An AWS account, and the AWS CLI version 2 signed in: `aws sts get-caller-identity` prints your account. Your user
  needs rights for CloudFormation, ECS, EC2 (security groups), Elastic Load Balancing, IAM (to create one role),
  CloudWatch Logs and ECR, plus ACM, Secrets Manager and Route 53 if you use them.
- Docker, to build the image.
- A region, for example `export AWS_REGION=eu-west-1`.
- A VPC and its subnets. Private: the company's VPC, its private subnets, and the CIDR of the company's network. Public:
  the account's default VPC works; its subnets are public:
  `aws ec2 describe-subnets --filters Name=default-for-az,Values=true --query "Subnets[].[SubnetId,VpcId]" --output text`
- For TLS, a name for the relay (for example `relay.example.com`) in a domain you control.
- The task must reach ECR and CloudWatch Logs (and Secrets Manager with `TlsAt relay`): through a NAT gateway or VPC
  endpoints in private subnets, or with `TaskPublicIp=ENABLED` in public subnets.

## 3. Steps

**Step 1. The team's key.** On a computer of the team (or the one that will start it): `huddle relay key`. It prints 64
hexadecimal digits. It is public: it names the team's founding computer and lets nobody in by itself. For several
teams, separate the keys with commas. Huddle's page shows the same key, with the whole `huddle relay serve` line to
copy: on This computer, behind Network, storage, leaving: Keys for a relay server; and while a team is being started there, when Own
server is chosen and nothing answers at the address yet.

**Step 2. The image.** No image is published; you build it and keep it in your own registry (ECR). Choose the
architecture: `x86_64` (Fargate `X86_64`) or `aarch64` (Fargate `ARM64`).

```sh
VERSION=v0.1.10                      # the Huddle release
ARCH=x86_64; PLATFORM=linux/amd64    # or: ARCH=aarch64; PLATFORM=linux/arm64
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
REPO=$ACCOUNT.dkr.ecr.$AWS_REGION.amazonaws.com/huddle-relay

git clone --depth 1 --branch $VERSION https://github.com/0xfauzi/huddle && cd huddle
curl -fLO https://github.com/0xfauzi/huddle/releases/download/$VERSION/huddle-$ARCH-unknown-linux-musl.tar.gz
curl -fLO https://github.com/0xfauzi/huddle/releases/download/$VERSION/huddle-$ARCH-unknown-linux-musl.tar.gz.sha256
shasum -a 256 -c huddle-$ARCH-unknown-linux-musl.tar.gz.sha256
mkdir image && tar -xzf huddle-$ARCH-unknown-linux-musl.tar.gz -C image
docker build --platform $PLATFORM -f deploy/relay/Dockerfile -t $REPO:$VERSION image/

aws ecr create-repository --repository-name huddle-relay --image-tag-mutability IMMUTABLE
aws ecr get-login-password | docker login --username AWS --password-stdin $ACCOUNT.dkr.ecr.$AWS_REGION.amazonaws.com
docker push $REPO:$VERSION
```

Instead of the release archive, the image CI built for a commit can be used: the run of the "relay image" workflow
keeps it as an artifact (`huddle-relay-linux-amd64` or `-arm64`); `gunzip -c huddle-relay-linux-amd64.tar.gz | docker
load` loads it, then `docker tag` and `docker push` it as above.

**Step 3. The certificate** (skip with `TlsAt=none`).
- `TlsAt=load-balancer`, a certificate from ACM for a public domain:
  `aws acm request-certificate --domain-name relay.example.com --validation-method DNS`, then add the CNAME record that
  `aws acm describe-certificate --certificate-arn ARN` shows under `ResourceRecord`, and wait until its status is
  `ISSUED`. This works for a private relay too, as long as the domain itself is public.
- `TlsAt=load-balancer`, your company's own certificate:
  `aws acm import-certificate --certificate fileb://cert.pem --private-key fileb://key.pem --certificate-chain fileb://chain.pem`
- `TlsAt=relay`: the certificate chain and the key as two secrets, with names that start with `huddle-relay/` (the task
  may read only those). Use the default encryption key; a key of your own also needs `kms:Decrypt` for the task's
  execution role, which the template does not give.

  ```sh
  aws secretsmanager create-secret --name huddle-relay/tls-cert --secret-string file://fullchain.pem
  aws secretsmanager create-secret --name huddle-relay/tls-key --secret-string file://key.pem
  ```

**Step 4. Create the stack.** From the repository folder. Private, TLS at the load balancer:

```sh
aws cloudformation deploy --stack-name huddle-relay --template-file deploy/relay/aws-ecs.yaml \
  --capabilities CAPABILITY_IAM --parameter-overrides \
  Image=$REPO:$VERSION CpuArchitecture=X86_64 Teams=TEAM_KEY \
  Exposure=private ClientCidr=10.0.0.0/8 VpcId=vpc-... \
  LoadBalancerSubnets=subnet-aaa,subnet-bbb TaskSubnets=subnet-aaa,subnet-bbb \
  TlsAt=load-balancer HostName=relay.example.com CertificateArn=arn:aws:acm:...
```

Public, in the default VPC, TLS at the load balancer:

```sh
aws cloudformation deploy --stack-name huddle-relay --template-file deploy/relay/aws-ecs.yaml \
  --capabilities CAPABILITY_IAM --parameter-overrides \
  Image=$REPO:$VERSION CpuArchitecture=X86_64 Teams=TEAM_KEY \
  Exposure=public ClientCidr=0.0.0.0/0 VpcId=vpc-... \
  LoadBalancerSubnets=subnet-aaa,subnet-bbb TaskSubnets=subnet-aaa,subnet-bbb TaskPublicIp=ENABLED \
  TlsAt=load-balancer HostName=relay.example.com CertificateArn=arn:aws:acm:...
```

For `TlsAt=relay`, give `TlsCertSecretArn=...` and `TlsKeySecretArn=...` (the ARNs `create-secret` printed) in place of
`CertificateArn`. If the domain is in Route 53, add `HostedZoneId=Z...` (a private hosted zone for a private relay) and
the stack makes the DNS record. The template refuses a public relay without TLS, a private one open to `0.0.0.0/0`,
and TLS without a name or a certificate. Creating takes some minutes; `deploy` waits and says whether it worked. If it
did not: `aws cloudformation describe-stack-events --stack-name huddle-relay --max-items 20`.

**Step 5. The address.**

```sh
aws cloudformation describe-stacks --stack-name huddle-relay --query "Stacks[0].Outputs" --output table
```

`RelayAddress` is the address to paste. Without `HostedZoneId`, `DnsRecordToCreate` says which CNAME record to add in
your DNS first. Check it: `curl https://relay.example.com/healthz` prints `ok`.

**Step 6. In Huddle.** Paste the address where Start a team asks for the relay (Own server, then Test it), or, for a
team that has started, on Huddle's page of a computer of the team: This computer, Network, storage, leaving, then Network; or
there: `huddle relay https://relay.example.com`. Huddle checks it first (it sends the team's member list, then connects), and
the whole team switches. `huddle doctor --relay https://relay.example.com` checks it from any computer. A team the relay
does not serve is told so, with the key to add.

## 4. Developer workspaces

A workspace (Coder, GitHub Codespaces, dev containers, Gitpod, DevPod, Daytona, Dev Spaces, a server over SSH) needs
only an outgoing https connection to the relay's name on port 443. A workspace that runs inside the company's network
reaches a private relay; one that runs outside it (Codespaces, for example) needs the public choice, or a network path
into the VPC. If the workspaces run on Kubernetes, the relay can run in the same cluster, next to them (section 9).

## 5. What is billed

AWS bills, at its current prices for your region (the AWS Pricing Calculator gives a figure; none is given here
because prices change and were not measured):
- Fargate: the task's vCPU and memory, for every second it runs (ARM64 is billed at its own rate).
- The Network Load Balancer: each hour it exists, and its capacity units (connections and bytes).
- Data: bytes out to the internet, and between Availability Zones (cross-zone load balancing is on, so that the
  load balancer reaches the one task from every zone).
- Public IPv4 addresses, each hour: a public load balancer has one per subnet; `TaskPublicIp=ENABLED` adds one.
- CloudWatch Logs: what the relay writes (a few lines per computer that connects) and keeps (`LogRetentionDays`).
- ECR: the image's storage.
- With `TlsAt=relay`: Secrets Manager, per secret per month, and its API calls.
- Route 53: a hosted zone per month and its queries, if you use one.
- A NAT gateway or VPC endpoints, if you add them for the task; an existing NAT gateway bills the bytes it carries.
- ACM certificates for use on the load balancer: not billed. A private certificate authority in ACM is.
The relay itself was measured on one computer (not on Fargate): about 8 MB of memory at start, about 20 MB with 500
computers connected.

## 6. Update

- A new Huddle version: build and push the new image as in step 2 (a new tag), then
  `aws cloudformation deploy --stack-name huddle-relay --template-file deploy/relay/aws-ecs.yaml --capabilities CAPABILITY_IAM --parameter-overrides Image=$REPO:NEW_VERSION`
  Parameters you do not give keep their values.
- Another team, or one less: the same command with `Teams=KEY1,KEY2`.
- A new template from a newer Huddle: the same command with the new file.
ECS stops the old task, then starts the new one (never two relays at once: computers of one team on two relays would
not reach each other through them). Until the new one answers, computers connect only directly; then they get on it by
themselves. The address does not change. A relay that starts again knows no team until a computer of it sends the
team's member list: each computer tries 2 s after it lost the relay, then waits twice as long each time, up to 15 s.
Until a list arrives the relay refuses the team's computers, and its log says it waits for the member list of that
team (by the team's key); a refused computer tries again on its own, waiting longer each time, up to 16 s. Measured
on one computer (tests/e2e/relay_deploy.py), when the relay was down only a moment: both computers of a test team
were back on it 1.0 to 1.5 s after it restarted, and 0.5 s after the proxy in front of it restarted. Measured with
three computers after the relay was down for a minute (the relay part of tests/e2e/page_loose.py): the list came
12.5 s after the restart, and the three computers were back on it 14.5 to 20.6 s after it. On Fargate the time ECS takes to stop one task and start the next comes on top; it was not measured. A new certificate: in ACM, re-import it under the same ARN (nothing else to do); with `TlsAt=relay`,
`aws secretsmanager put-secret-value`, then
`aws ecs update-service --cluster CLUSTER --service SERVICE --force-new-deployment` (names from
`aws cloudformation describe-stack-resources --stack-name huddle-relay`).

## 7. Remove everything

First switch the team to another relay or to none (`huddle relay none`), or its computers keep trying this one.

```sh
aws cloudformation delete-stack --stack-name huddle-relay
aws cloudformation wait stack-delete-complete --stack-name huddle-relay
aws ecr delete-repository --repository-name huddle-relay --force
aws secretsmanager delete-secret --secret-id huddle-relay/tls-cert --force-delete-without-recovery   # TlsAt=relay
aws secretsmanager delete-secret --secret-id huddle-relay/tls-key --force-delete-without-recovery
aws acm delete-certificate --certificate-arn arn:aws:acm:...                                          # if only for this
```

The stack deletes what it made, its log group included. Remove by hand what you made outside it: the DNS record (if
you added it yourself), the ACM validation record, the certificate, the secrets and the image repository.

## 8. The one test in a real AWS account

None of this was run in AWS: the template was checked with cfn-lint and checkov, and the relay with its image, behind
a proxy that ends TLS, behind nginx, and ending TLS itself, on one computer (tests/e2e/relay_deploy.py). Run it once,
public, TLS at the load balancer, with two computers on different networks (for example home Wi-Fi and a phone's
hotspot), and check, writing down what you see:

1. `aws cloudformation deploy` ends with "Successfully created/updated stack". If not, the first failed event in
   `describe-stack-events` is what to send back.
2. `aws elbv2 describe-target-health --target-group-arn ARN` (the target group from `describe-stack-resources`) says
   `healthy` within about two minutes.
3. `curl https://relay.example.com/healthz` prints `ok`, and `curl https://relay.example.com/` prints `Huddle relay`.
4. `huddle doctor --relay https://relay.example.com` says "answers as Huddle's own relay".
5. On the first computer `huddle relay https://relay.example.com` says the team now uses it. On both, `huddle relay`
   says "This computer is on it now."; `huddle team` shows the other computer as `relay` or `direct`. A message gets
   through: on the second computer `huddle listen --as terminal`, on the first `huddle send PERSON/terminal hello`.
6. Restart: `aws ecs update-service --cluster CLUSTER --service SERVICE --force-new-deployment`. Time how long until
   `huddle relay` on both says "on it" again, and that `RelayAddress` is unchanged.
7. A team the relay does not serve: on a third computer `huddle init test --relay https://relay.example.com` is refused
   with "does not serve this team".
8. Take a computer out of the team (`huddle remove`, then yes in Huddle's window): the log shows "dropped" for it
   within seconds, if it was still connected (a computer that leaves by itself, or stops, closes its connection first:
   then the log shows only the smaller team size, and the computer is refused if it comes back):
   `aws logs tail /huddle-relay/huddle-relay --since 10m`. The log has nothing but start lines, team sizes and short ids.
9. Rights: `aws ecs describe-task-definition --task-definition huddle-relay-relay --query taskDefinition.taskRoleArn`
   prints `None` (the relay has no AWS rights).
10. Remove everything (section 7): `delete-stack` ends without error, and the log group, load balancer and cluster are
    gone. The next day, Cost Explorer shows charges only for the services in section 5.

If you have a VPN into a VPC, repeat steps 1 to 5 with `Exposure=private` from a computer on the VPN, and check that
`curl` to the load balancer's name fails from a computer that is not on it.

## 9. Kubernetes

`deploy/relay/kubernetes.yaml` is the same relay as one pod (exactly one replica), a Service, an Ingress that ends TLS
and passes the relay's websocket on, and a NetworkPolicy that lets in the relay port only and lets out nothing. The
pod runs as user 65532 with a read-only file system and no capabilities, and passes the `restricted` Pod Security
level. Push the image to your registry as in step 2, change the three values marked `CHANGE` (image, team keys, host
name), make the TLS secret `huddle-relay-tls` for that name (or let cert-manager make it), then
`kubectl apply -f deploy/relay/kubernetes.yaml`. The address is `https://` and the host name. The Ingress controller
must pass websocket upgrades and keep idle connections open for minutes; most do by default. Without an Ingress, a
Service of type `LoadBalancer` on TCP 3340 with the relay ending TLS itself also works: give it
`HUDDLE_RELAY_TLS_CERT` and `HUDDLE_RELAY_TLS_KEY` from a Secret (PEM text or mounted file names), and UDP 7842 for
address discovery. Not run on a real cluster: checked with kubeconform and kube-linter only.
