# Huddle in a Coder workspace: a module for a template. Not run against a real Coder deployment.
#
#   module "huddle" {
#     source      = "./huddle"              # this folder, copied next to the template
#     agent_id    = coder_agent.main.id
#     agent_name  = "main"                  # the coder_agent's name
#     apps_domain = "apps.example.com"      # the deployment's wildcard access URL, without "*."
#   }
#
# It starts Huddle at each workspace start with `huddle up` (which adds Huddle's hooks to the agents found), and gives the person a "Huddle" app that opens the page. It never starts
# or joins a team, and puts the team link nowhere: Coder hands parameters, secrets and variables to every shell in the
# workspace, agents' included. The person joins once, by hand: on the Huddle app's page, or `huddle join <link> --as <name>`.
#
# Huddle's state is kept in ~/.huddle: the template must keep the home folder (most of Coder's examples do). If it
# keeps another folder instead, set state_dir to it.

terraform {
  required_providers {
    coder = {
      source  = "coder/coder"
      version = ">= 2.0"
    }
  }
}

variable "agent_id" {
  type        = string
  description = "The coder_agent Huddle runs under."
}

variable "agent_name" {
  type        = string
  description = "That agent's name: it is part of the app's address."
}

variable "apps_domain" {
  type        = string
  description = "The deployment's wildcard access URL without \"*.\", like apps.example.com. Huddle answers only to its own app's address there."
}

variable "port" {
  type        = number
  default     = 7317
  description = "The page's port on 127.0.0.1 in the workspace."
}

variable "state_dir" {
  type        = string
  default     = ""
  description = "A folder the template keeps across a rebuild, if it does not keep the home folder. Never inside a checkout."
}

variable "install" {
  type        = bool
  default     = true
  description = "Install huddle into ~/.local/bin when it is not on PATH already: the release archive from GitHub's release page, or from download_url, checked against its .sha256."
}

variable "version_tag" {
  type        = string
  default     = "latest"
  description = "Release to install, like v0.1.0."
}

variable "download_url" {
  type        = string
  default     = ""
  description = "Your own mirror of the release files, laid out as <download_url>/<version>/<file>. With a mirror, name a version: nothing is then fetched from GitHub."
}

data "coder_workspace" "me" {}
data "coder_workspace_owner" "me" {}

locals {
  slug   = "huddle"
  host   = lower("${local.slug}--${var.agent_name}--${data.coder_workspace.me.name}--${data.coder_workspace_owner.me.name}.${var.apps_domain}")
  origin = "https://${local.host}"
}

resource "coder_script" "huddle" {
  agent_id           = var.agent_id
  display_name       = "Huddle"
  icon               = "/icon/terminal.svg"
  run_on_start       = true
  start_blocks_login = false
  # Scripts of one agent run side by side. If an agent module's script rewrites the agent's settings after this one,
  # Huddle's hooks are added again at the next start, and `huddle doctor` says they are missing until then.
  script = <<-EOT
    #!/bin/sh
    # A prebuilt workspace has no person yet: nothing of theirs is made.
    if [ "${data.coder_workspace_owner.me.name}" = "prebuilds" ]; then exit 0; fi
    PATH="$HOME/.local/bin:$PATH"
    # The release archive and its .sha256, from download_url when set (nothing then goes to GitHub), checked before
    # it is unpacked.
    if ! command -v huddle >/dev/null 2>&1 && [ "${var.install}" = "true" ]; then
      case "$(uname -m)" in
      x86_64 | amd64) asset=huddle-x86_64-unknown-linux-musl.tar.gz ;;
      arm64 | aarch64) asset=huddle-aarch64-unknown-linux-musl.tar.gz ;;
      *) asset= ;;
      esac
      base="${var.download_url}"
      if [ -n "$base" ]; then url="$base/${var.version_tag}"
      elif [ "${var.version_tag}" = latest ]; then url=https://github.com/0xfauzi/huddle/releases/latest/download
      else url="https://github.com/0xfauzi/huddle/releases/download/${var.version_tag}"
      fi
      tmp=$(mktemp -d)
      if [ -n "$asset" ] && curl -fsSL -o "$tmp/$asset" "$url/$asset" && curl -fsSL -o "$tmp/$asset.sha256" "$url/$asset.sha256" \
        && [ "$(cut -d' ' -f1 <"$tmp/$asset.sha256")" = "$(sha256sum "$tmp/$asset" | cut -d' ' -f1)" ] \
        && tar -xzf "$tmp/$asset" -C "$tmp"; then
        mkdir -p "$HOME/.local/bin"
        install -m 0755 "$(find "$tmp" -type f -name huddle | head -n 1)" "$HOME/.local/bin/huddle"
      else
        echo "huddle: could not download and check $asset from $url"
      fi
      rm -rf "$tmp"
    fi
    command -v huddle >/dev/null 2>&1 || { echo "huddle is not installed"; exit 0; }
    set -- --origin "${local.origin}" --port "${var.port}" --name "${data.coder_workspace_owner.me.name}" \
      --machine "${data.coder_workspace.me.name}"
    if [ -n "${var.state_dir}" ]; then set -- "$@" --state "${var.state_dir}"; fi
    huddle up "$@"
  EOT
}

resource "coder_app" "huddle" {
  agent_id     = var.agent_id
  slug         = local.slug
  display_name = "Huddle"
  icon         = "/icon/widgets.svg"
  url          = "http://127.0.0.1:${var.port}"
  # Its own host name: Huddle's page cannot live under a path on the dashboard's origin.
  subdomain = true
  # The owner only. Anyone it is shared with reaches the launch page and a box for codes, nothing else.
  share = "owner"
  # The launch page needs no code or token.
  healthcheck {
    url       = "http://127.0.0.1:${var.port}/"
    interval  = 10
    threshold = 6
  }
}

output "origin" {
  value       = local.origin
  description = "The page's address, as Huddle was told it."
}
