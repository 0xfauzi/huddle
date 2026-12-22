# Huddle's relay server (`huddle relay serve`) as a container image: the static Linux build of huddle and nothing
# else (no shell, no package manager, no certificate store: the relay makes no outgoing connection). It runs as user
# 65532, not root, and needs no writable folder. docs/relay-server.md says how to use it.
#
# The build context is a folder holding the static binary, named huddle, for the image's architecture: the
# release build for x86_64-unknown-linux-musl (amd64) or aarch64-unknown-linux-musl (arm64), as
# .github/workflows/relay-image.yml makes it, or the one in a release archive.
#
#   mkdir image && cp target/x86_64-unknown-linux-musl/release/huddle image/
#   docker build -f deploy/relay/Dockerfile -t huddle-relay image/
#
# Settings come from the environment (see `huddle relay serve --help`): HUDDLE_RELAY_TEAMS (required: the team keys,
# separated by commas), and HUDDLE_RELAY_TLS_CERT and HUDDLE_RELAY_TLS_KEY (file names or PEM text, for TLS in the
# relay itself), HUDDLE_RELAY_QUIC_PORT, HUDDLE_RELAY_MAX_CLIENTS, HUDDLE_RELAY_RATE.
FROM scratch
COPY --chmod=0555 huddle /huddle
USER 65532:65532
ENV HUDDLE_RELAY_LISTEN=0.0.0.0:3340
# TCP 3340: the relay (http, or https with a certificate) and GET /healthz. UDP 7842: address discovery, with TLS only.
EXPOSE 3340/tcp 7842/udp
LABEL org.opencontainers.image.title="huddle-relay" \
      org.opencontainers.image.description="Huddle's relay server: lets in only the computers of the teams it serves" \
      org.opencontainers.image.licenses="MIT OR Apache-2.0"
ENTRYPOINT ["/huddle", "relay", "serve"]
