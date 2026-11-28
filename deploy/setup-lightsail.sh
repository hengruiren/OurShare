#!/bin/bash
set -euo pipefail
umask 077
expected=${1:?Pass the SHA256 SSH host fingerprint shown in the AWS browser terminal.}
repo=hengruiren/OurShare
key="$HOME/.ssh/ourshare_actions"
root_dir=$(cd "$(dirname "$0")/.." && pwd)
[[ -f "$key" ]] || { echo "Missing SSH key: $key" >&2; exit 1; }
command -v gh >/dev/null || { echo 'GitHub CLI is required.' >&2; exit 1; }
gh auth status >/dev/null
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
ssh-keyscan -T 15 -t ed25519 3.20.17.6 > "$scratch/known_hosts" 2>/dev/null
actual=$(ssh-keygen -lf "$scratch/known_hosts" | awk '{print $2}')
[[ "$actual" == "$expected" ]] || { echo 'SSH host fingerprint mismatch. Stopping.' >&2; exit 1; }
ssh_options=(-i "$key" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15
  -o StrictHostKeyChecking=yes -o "UserKnownHostsFile=$scratch/known_hosts")
if ! ssh "${ssh_options[@]}" ubuntu@3.20.17.6 status 2>/dev/null | grep -qx ready; then
  tar -C "$root_dir/deploy/lightsail" -cf - compose.yaml Caddyfile bootstrap.sh remote.sh backup.sh |
    ssh "${ssh_options[@]}" ubuntu@3.20.17.6 \
      'set -eu; work=$(mktemp -d); trap '\''rm -rf "$work"'\'' EXIT; tar -xf - -C "$work"; sudo bash "$work/bootstrap.sh"'
fi
gh secret set LIGHTSAIL_SSH_KEY --repo "$repo" < "$key"
gh secret set LIGHTSAIL_KNOWN_HOSTS --repo "$repo" < "$scratch/known_hosts"
printf '\nServer and GitHub connection configured. Push the deployment files to start deployment.\n'
