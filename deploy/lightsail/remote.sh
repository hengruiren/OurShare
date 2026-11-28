#!/bin/bash
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 077
cd /opt/ourshare
case "${1:-}" in
  status)
    docker compose config --quiet
    printf 'ready\n'
    exit 0
    ;;
  backup)
    exec /usr/local/sbin/ourshare-backup --stdout
    ;;
  deploy) ;;
  *) echo 'Only deploy and backup commands are allowed.' >&2; exit 1 ;;
esac

exec 9>/run/lock/ourshare-deploy.lock
flock -w 120 9
IFS= read -r -t 30 image
[[ "$image" =~ ^513819966022\.dkr\.ecr\.us-east-2\.amazonaws\.com/ourshare:[0-9a-f]{40}-[0-9]+-[0-9]+$ ]] || {
  echo 'Invalid application image.' >&2; exit 1;
}
IFS= read -r -t 30 token
[[ -n "$token" && ${#token} -lt 65536 ]] || exit 1
export DOCKER_CONFIG
DOCKER_CONFIG=$(mktemp -d)
trap 'rm -rf "$DOCKER_CONFIG"' EXIT
printf '%s' "$token" | docker login --username AWS --password-stdin \
  513819966022.dkr.ecr.us-east-2.amazonaws.com
unset token
docker pull "$image"

old_image=$(sed -n 's/^APP_IMAGE=//p' .env)
if [[ -n "$(docker compose ps -q --status running database)" ]]; then
  /usr/local/sbin/ourshare-backup
fi
sed -i "s|^APP_IMAGE=.*|APP_IMAGE=$image|" .env
if ! docker compose up -d --wait --wait-timeout 180; then
  docker compose logs --tail 40 app proxy >&2
  if [[ "$old_image" != bootstrap ]]; then
    sed -i "s|^APP_IMAGE=.*|APP_IMAGE=$old_image|" .env
    docker compose up -d --no-deps --wait --wait-timeout 90 app || true
  fi
  echo 'Deployment failed; inspect logs. Database migrations are not automatically undone.' >&2
  exit 1
fi
site=$(sed -n 's/^SITE_HOST=//p' .env)
curl --fail --silent --show-error --retry 24 --retry-delay 5 --retry-all-errors \
  --connect-timeout 5 --max-time 10 "https://$site/api/health"
printf '\nDeployment ready: https://%s\n' "$site"
# Retain the current and previous application images, and remove older local copies.
while IFS= read -r cached; do
  if [[ "$cached" != "$image" && "$cached" != "$old_image" ]]; then
    docker image rm "$cached" >/dev/null 2>&1 || true
  fi
done < <(docker image ls 513819966022.dkr.ecr.us-east-2.amazonaws.com/ourshare --format '{{.Repository}}:{{.Tag}}')
