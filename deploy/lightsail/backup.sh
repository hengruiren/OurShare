#!/bin/bash
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 077
cd /opt/ourshare
mkdir -p /var/backups/ourshare
exec 8>/run/lock/ourshare-backup.lock
flock -w 120 8
backup="/var/backups/ourshare/ourshare-$(date -u +%Y%m%dT%H%M%SZ)-$$.dump"
trap 'rm -f "${backup}.tmp"' EXIT
docker compose exec -T database pg_dump -U ourshare -d ourshare -Fc > "${backup}.tmp"
docker compose exec -T database pg_restore --list < "${backup}.tmp" >/dev/null
mv "${backup}.tmp" "$backup"
find /var/backups/ourshare -type f -name 'ourshare-*.dump' -mtime +7 -delete
if [[ "${1:-}" == --stdout ]]; then
  cat "$backup"
else
  printf 'Backup saved: %s\n' "$backup"
fi
