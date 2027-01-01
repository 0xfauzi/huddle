# Deploying a Self-Hosted Relay on AWS (or Kubernetes)

Huddle never uses a public relay. When teammates' machines can't connect directly—across different networks, behind corporate firewalls, or in cloud developer workspaces—your team needs its own relay. This guide deploys one into your AWS account using the CloudFormation template in `deploy/relay/aws-ecs.yaml` and gives you the URL to paste into Huddle. It assumes basic familiarity with AWS. See [Section 9](#9-kubernetes) for Kubernetes.

**How the relay works:** It runs `huddle relay serve` inside a minimal container (`deploy/relay/Dockerfile`—just the static Linux binary, running as a non-root user). It only admits machines belonging to the teams you configure, verified against each team's signed member list pushed by team machines, and drops removed machines immediately. Machines joining via a team link receive a 10-minute admission pass derived from the link so they can bootstrap through the relay. The relay can see connection metadata (which machines connect, timestamps, IP addresses, byte counts, peer pairs, and the team member list), but never message or session contents—all peer traffic is end-to-end encrypted. Member lists stay in memory only and nothing is written to disk. Logs record startup, team sizes, and 10-character machine ID prefixes. See `DESIGN.md` ("Huddle's own relay") for details.

**What the template provisions:** One ECS Fargate task (`0.25 vCPU`, `0.5 GB` RAM) in a dedicated cluster, a Network Load Balancer with a stable address across task restarts, two security groups, an ECS task execution role, a CloudWatch log group, and an optional Route 53 DNS record. The relay process itself receives no AWS IAM permissions.

## 1. Choose an exposure mode and TLS setup

| | **Private** (default) | **Public** |
|---|---|---|
| Reachable from | Inside your corporate network (VPC, VPN, Direct Connect, peering) | Anywhere on the internet (restricted to your configured teams) |
| Best for | Company teams and workspaces inside the corporate network | Distributed teams on home networks, or hosted workspaces like GitHub Codespaces |
| Load balancer | `internal` in private subnets | `internet-facing` in public subnets |
| TLS | Required unless using plain HTTP (`TlsAt=none`) | Required |

Choose where TLS terminates (`TlsAt`):
- `load-balancer` (default): The NLB terminates TLS using an AWS Certificate Manager (ACM) certificate (either ACM-issued for your domain or an imported corporate cert).
- `relay`: The relay terminates TLS directly using a cert and private key stored in AWS Secrets Manager, while the NLB passes bytes through. This also opens UDP port `7842` for external address discovery, helping machines behind home NATs establish direct peer-to-peer connections instead of relaying. (In single-machine tests, address discovery let peers learn their external addresses; real-world NAT traversal rates haven't been benchmarked yet.)
- `none`: Plain HTTP on port 80 (private exposure only). Anyone on the network path can inspect connection metadata and team member lists or impersonate the relay, though peer-to-peer traffic remains end-to-end encrypted.

Clients verify the relay's TLS certificate against their OS trust store, so certificates issued by a corporate CA work automatically on machines that trust that CA.

## 2. Prerequisites

- An AWS account with AWS CLI v2 authenticated (`aws sts get-caller-identity` returns your account). Your IAM principal needs permissions for CloudFormation, ECS, EC2 (security groups), Elastic Load Balancing, IAM (to create one role), CloudWatch Logs, and ECR—plus ACM, Secrets Manager, and Route 53 if used.
- Docker for building the container image.
- A target AWS region (for example, `export AWS_REGION=eu-west-1`).
- A VPC and subnets:
  - **Private:** Your corporate VPC, its private subnets, and your corporate network CIDR.
  - **Public:** The account's default VPC works out of the box (its subnets are public):
    `aws ec2 describe-subnets --filters Name=default-for-az,Values=true --query "Subnets[].[SubnetId,VpcId]" --output text`
- For TLS, a hostname (such as `relay.example.com`) in a domain you control.
- Outbound access from the task to ECR and CloudWatch Logs (and Secrets Manager if `TlsAt=relay`), either via a NAT gateway / VPC endpoints in private subnets, or `TaskPublicIp=ENABLED` in public subnets.

## 3. Deployment steps

**Step 1: Get your team key.** On a team machine (or the machine that will create the team), run `huddle relay key`. It prints a 64-character hex public key identifying the team's founding machine (it does not grant access on its own). Separate multiple team keys with commas. You can also copy the key and ready-to-run `huddle relay serve` command from the Huddle dashboard (**This machine → Network, storage & leaving → Relay server keys**, or during team creation when selecting **Self-hosted relay**).

**Step 2: Build and push the container image.** No prebuilt image is published—build and push it to your own ECR repository. Pick `x86_64` (`X86_64` on Fargate) or `aarch64` (`ARM64` on Fargate):

```sh
VERSION=v0.1.13                      # target Huddle release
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

Alternatively, you can load the CI-built image artifact from the "relay image" workflow (`huddle-relay-linux-amd64` or `-arm64`): run `gunzip -c huddle-relay-linux-amd64.tar.gz | docker load`, then `docker tag` and `docker push`.

**Step 3: Provision TLS credentials** (skip if `TlsAt=none`).
- **`TlsAt=load-balancer` (ACM certificate for a public domain):**
  Run `aws acm request-certificate --domain-name relay.example.com --validation-method DNS`, create the CNAME record shown in `aws acm describe-certificate --certificate-arn ARN` under `ResourceRecord`, and wait for status `ISSUED`. This also works for private relays as long as the domain is public.
- **`TlsAt=load-balancer` (imported corporate certificate):**
  `aws acm import-certificate --certificate fileb://cert.pem --private-key fileb://key.pem --certificate-chain fileb://chain.pem`
- **`TlsAt=relay`:** Store the certificate chain and private key as two Secrets Manager secrets prefixed with `huddle-relay/` (the task execution role is scoped strictly to that prefix). Use the default KMS key—a customer-managed KMS key requires `kms:Decrypt` on the execution role, which the template does not grant.

  ```sh
  aws secretsmanager create-secret --name huddle-relay/tls-cert --secret-string file://fullchain.pem
  aws secretsmanager create-secret --name huddle-relay/tls-key --secret-string file://key.pem
  ```

**Step 4: Deploy the CloudFormation stack.** Run from the repository root.

Private relay with TLS at the load balancer:

```sh
aws cloudformation deploy --stack-name huddle-relay --template-file deploy/relay/aws-ecs.yaml \
  --capabilities CAPABILITY_IAM --parameter-overrides \
  Image=$REPO:$VERSION CpuArchitecture=X86_64 Teams=TEAM_KEY \
  Exposure=private ClientCidr=10.0.0.0/8 VpcId=vpc-... \
  LoadBalancerSubnets=subnet-aaa,subnet-bbb TaskSubnets=subnet-aaa,subnet-bbb \
  TlsAt=load-balancer HostName=relay.example.com CertificateArn=arn:aws:acm:...
```

Public relay in the default VPC with TLS at the load balancer:

```sh
aws cloudformation deploy --stack-name huddle-relay --template-file deploy/relay/aws-ecs.yaml \
  --capabilities CAPABILITY_IAM --parameter-overrides \
  Image=$REPO:$VERSION CpuArchitecture=X86_64 Teams=TEAM_KEY \
  Exposure=public ClientCidr=0.0.0.0/0 VpcId=vpc-... \
  LoadBalancerSubnets=subnet-aaa,subnet-bbb TaskSubnets=subnet-aaa,subnet-bbb TaskPublicIp=ENABLED \
  TlsAt=load-balancer HostName=relay.example.com CertificateArn=arn:aws:acm:...
```

For `TlsAt=relay`, pass `TlsCertSecretArn=...` and `TlsKeySecretArn=...` (the ARNs returned by `create-secret`) instead of `CertificateArn`. If your domain is managed in Route 53, add `HostedZoneId=Z...` (use a private hosted zone for private relays) to create the DNS record automatically. The template rejects unsafe combinations: public relays without TLS, private relays open to `0.0.0.0/0`, and TLS without a hostname or certificate. Deployment takes a few minutes; if it fails, inspect `aws cloudformation describe-stack-events --stack-name huddle-relay --max-items 20`.

**Step 5: Retrieve the relay URL.**

```sh
aws cloudformation describe-stacks --stack-name huddle-relay --query "Stacks[0].Outputs" --output table
```

Copy `RelayAddress`. If you omitted `HostedZoneId`, create the CNAME record listed in `DnsRecordToCreate` first. Verify health with `curl https://relay.example.com/healthz` (expected output: `ok`).

**Step 6: Configure Huddle.** Paste the URL during team creation (**Self-hosted relay → Test it**), or for an existing team via the dashboard (**This machine → Network, storage & leaving**) or CLI (`huddle relay https://relay.example.com`). Huddle verifies the relay by pushing the team member list and connecting, then switches the entire team over. You can also test from any machine with `huddle doctor --relay https://relay.example.com`. If the relay doesn't allowlist your team key, Huddle prints the exact key to add.

## 4. Developer workspaces

Remote workspaces (Coder, GitHub Codespaces, dev containers, Gitpod, DevPod, Daytona, Dev Spaces, SSH servers) only need outbound HTTPS (port 443) to the relay hostname. Workspaces inside your corporate network can use a private relay; external workspaces like Codespaces need a public relay or a route into your VPC. If your workspaces run on Kubernetes, you can deploy the relay in the same cluster ([Section 9](#9-kubernetes)).

## 5. AWS cost breakdown

Standard AWS pricing applies for your region (use the AWS Pricing Calculator for exact estimates):
- **ECS Fargate:** vCPU and memory per second (`ARM64` is billed at its own rate).
- **Network Load Balancer:** Hourly charge plus LCU usage (connections and bandwidth).
- **Data transfer:** Internet egress and inter-AZ transfer (cross-zone load balancing is enabled so every AZ reaches the single task).
- **Public IPv4 addresses:** Hourly charge per public subnet on an internet-facing NLB, plus one if `TaskPublicIp=ENABLED`.
- **CloudWatch Logs:** Minimal ingestion (a few lines per machine connection) and storage (`LogRetentionDays`).
- **ECR:** Image storage.
- **Secrets Manager** (`TlsAt=relay` only): Per-secret monthly fee and API calls.
- **Route 53** (optional): Hosted zone and DNS queries.
- **NAT gateway or VPC endpoints** (if added for private subnet egress).
- **ACM:** Public ACM certificates for load balancers are free; private CAs are billed separately.

In local testing (outside Fargate), the relay binary uses ~8 MB RAM at startup and ~20 MB with 500 connected machines.

## 6. Updating the relay

- **Upgrade Huddle:** Build and push the new image tag (Step 2), then run `aws cloudformation deploy --stack-name huddle-relay --template-file deploy/relay/aws-ecs.yaml --capabilities CAPABILITY_IAM --parameter-overrides Image=$REPO:NEW_VERSION` (omitted parameters keep their existing values).
- **Add or remove teams:** Run the same command with `Teams=KEY1,KEY2` as the override.
- **Update the template:** Re-run with the updated template file.

ECS stops the old task before starting the new one so a team never splits across two relay instances. During the brief cutover, peers stay connected directly if possible and reconnect to the relay automatically once it's back—the relay URL does not change.

A freshly started relay has no member lists until a team machine reconnects and pushes one. Clients retry starting 2 seconds after losing the relay, backing off up to 15 seconds (and up to 16 seconds if refused while the relay awaits the member list). In local single-machine tests (`tests/e2e/relay_deploy.py`), two peers reconnected within 1.0–1.5 s after a brief relay restart (0.5 s after a proxy restart). After a 60-second outage with three peers (`tests/e2e/page_loose.py`), the member list arrived at 12.5 s and all three reconnected between 14.5 s and 20.6 s. Fargate's task stop/start duration adds to this time (unmeasured on live AWS).

**Rotating certificates:** For ACM (`TlsAt=load-balancer`), re-import over the same ARN—no restart needed. For `TlsAt=relay`, update the secret with `aws secretsmanager put-secret-value` and trigger a rollout:
`aws ecs update-service --cluster CLUSTER --service SERVICE --force-new-deployment` (get cluster/service names from `aws cloudformation describe-stack-resources --stack-name huddle-relay`).

## 7. Tear down

First switch the team to another relay or direct-only mode (`huddle relay none`) so machines stop attempting to reconnect:

```sh
aws cloudformation delete-stack --stack-name huddle-relay
aws cloudformation wait stack-delete-complete --stack-name huddle-relay
aws ecr delete-repository --repository-name huddle-relay --force
aws secretsmanager delete-secret --secret-id huddle-relay/tls-cert --force-delete-without-recovery   # TlsAt=relay
aws secretsmanager delete-secret --secret-id huddle-relay/tls-key --force-delete-without-recovery
aws acm delete-certificate --certificate-arn arn:aws:acm:...                                          # if dedicated to this relay
```

Deleting the stack removes all CloudFormation-managed resources, including the log group. Manually clean up anything created outside the stack: external DNS records, ACM validation CNAMEs, certificates, secrets, and the ECR repository.

## 8. Smoke-testing in a real AWS account

Note: this template has been validated with `cfn-lint` and `checkov`, and the relay container has been tested locally behind TLS-terminating proxies, nginx, and with self-terminated TLS (`tests/e2e/relay_deploy.py`), but has not yet been deployed to a live AWS account. To verify it end to end, deploy a public stack with `TlsAt=load-balancer` and test from two machines on separate networks (such as home Wi-Fi and a mobile hotspot):

1. `aws cloudformation deploy` finishes with `Successfully created/updated stack` (if not, inspect the first failure in `describe-stack-events`).
2. `aws elbv2 describe-target-health --target-group-arn ARN` (using the target group from `describe-stack-resources`) reports `healthy` within ~2 minutes.
3. `curl https://relay.example.com/healthz` returns `ok`, and `curl https://relay.example.com/` returns `Huddle relay`.
4. `huddle doctor --relay https://relay.example.com` confirms the endpoint responds as a Huddle relay.
5. Run `huddle relay https://relay.example.com` on machine 1. On both machines, `huddle relay` shows connected status and `huddle team` lists the peer as `relay` or `direct`. Test messaging: run `huddle listen --as terminal` on machine 2 and `huddle send PERSON/terminal hello` on machine 1.
6. Force a task restart (`aws ecs update-service --cluster CLUSTER --service SERVICE --force-new-deployment`) and verify both machines reconnect automatically with `RelayAddress` unchanged.
7. Confirm unauthorized teams are rejected: on a third machine, `huddle init test --relay https://relay.example.com` should fail with a message that the relay does not serve this team.
8. Remove a machine (`huddle remove` and confirm in the dialog) and inspect `aws logs tail /huddle-relay/huddle-relay --since 10m`: a connected machine should log `dropped` within seconds (a machine that leaves or stops cleanly disconnects first, showing only a reduced team size and refusal if it retries). Verify logs contain only startup lines, team sizes, and short IDs.
9. Confirm zero AWS privileges: `aws ecs describe-task-definition --task-definition huddle-relay-relay --query taskDefinition.taskRoleArn` outputs `None`.
10. Tear down (Section 7): `delete-stack` succeeds and removes the log group, NLB, and cluster. The next day, confirm Cost Explorer only reflects services listed in Section 5.

If you have a VPN into a VPC, repeat Steps 1–5 with `Exposure=private` from a VPN-connected machine and confirm `curl` to the load balancer fails from outside the VPN.

## 9. Kubernetes

`deploy/relay/kubernetes.yaml` deploys the same relay as a single-replica Deployment, a Service, a TLS-terminating Ingress with WebSocket passthrough, and a NetworkPolicy allowing only inbound traffic on the relay port and blocking all egress. The pod runs as UID `65532` with a read-only root filesystem, no Linux capabilities, and `restricted` Pod Security compliance.

Push the image to your registry (Step 2), replace the three `CHANGE` placeholders (image, team keys, hostname), create the `huddle-relay-tls` TLS Secret (or configure `cert-manager`), and run `kubectl apply -f deploy/relay/kubernetes.yaml`. The relay URL is `https://<hostname>`. Your Ingress controller must forward WebSocket upgrades and allow long-lived idle connections (standard on most controllers).

To skip Ingress, expose a `LoadBalancer` Service on TCP `3340` and let the relay terminate TLS using `HUDDLE_RELAY_TLS_CERT` and `HUDDLE_RELAY_TLS_KEY` from a Secret (inline PEM or mounted file paths), optionally opening UDP `7842` for address discovery. Note: validated with `kubeconform` and `kube-linter` only; not yet tested on a live cluster.
