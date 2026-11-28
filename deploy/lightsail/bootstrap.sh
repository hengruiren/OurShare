#!/bin/bash
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 077
[[ "$EUID" == 0 ]] || { echo 'Run bootstrap with sudo.' >&2; exit 1; }
source_dir=$(cd "$(dirname "$0")" && pwd)
install -d -m 700 /opt/ourshare /var/backups/ourshare
install -m 600 "$source_dir/compose.yaml" "$source_dir/Caddyfile" /opt/ourshare/
install -m 700 "$source_dir/remote.sh" /usr/local/sbin/ourshare-remote
install -m 700 "$source_dir/backup.sh" /usr/local/sbin/ourshare-backup
if [[ ! -f /opt/ourshare/.env ]]; then
  {
    printf 'DB_PASSWORD=%s\n' "$(openssl rand -hex 32)"
    printf 'APP_IMAGE=bootstrap\n'
    printf 'SITE_HOST=ourshare.3-20-17-6.sslip.io\n'
  } > /opt/ourshare/.env
fi
chmod 600 /opt/ourshare/.env
printf '23 8 * * * root /usr/local/sbin/ourshare-backup >> /var/log/ourshare-backup.log 2>&1\n' > /etc/cron.d/ourshare-backup
chmod 644 /etc/cron.d/ourshare-backup
printf '/var/log/ourshare-backup.log {\n  weekly\n  rotate 4\n  compress\n  missingok\n  notifempty\n}\n' > /etc/logrotate.d/ourshare-backup

# Only this deployment key is restricted. The Lightsail browser key stays intact.
auth=/home/ubuntu/.ssh/authorized_keys
key='AAAAC3NzaC1lZDI1NTE5AAAAIBnUvjcv5ol/zQh30emWc9GHPV3lddxrVjjUf0vCQi95'
tmp_auth=$(mktemp)
awk -v key="$key" 'index($0,key)==0' "$auth" > "$tmp_auth"
printf 'restrict,command="sudo /usr/local/sbin/ourshare-remote \\"$SSH_ORIGINAL_COMMAND\\"" ssh-ed25519 %s ourshare-actions\n' "$key" >> "$tmp_auth"
install -o ubuntu -g ubuntu -m 600 "$tmp_auth" "$auth"
rm -f "$tmp_auth"
systemctl enable --now docker
cd /opt/ourshare
docker compose config --quiet
printf 'Server initialized. Ready for GitHub deployment.\n'
