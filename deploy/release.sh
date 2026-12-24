#!/usr/bin/env bash
set -euo pipefail

mode=${1:-}
if [[ "$mode" != deploy && "$mode" != rollback ]]; then
  echo "Usage: bash release.sh deploy <registry-user> | rollback" >&2
  exit 2
fi

umask 077
release_dir=$(cd -- "$(dirname -- "$0")" && pwd -P)
root=$(cd -- "$release_dir/../.." && pwd -P)
release=$(basename -- "$release_dir")
server_env="$root/shared/.env"

exec 9>"$root/deploy.lock"
flock -w 120 9

compose() {
  docker compose --env-file "$server_env" --env-file "$release_dir/images.env" \
    -f "$release_dir/compose.yaml" "$@"
}

if [[ ! -s "$server_env" ]]; then
  echo "Configure $server_env before deploying." >&2
  exit 1
fi
compose config --quiet

if [[ "$mode" == deploy ]]; then
  registry_user=${2:?Registry username is required}
  registry_config=$(mktemp -d)
  trap 'rm -rf -- "$registry_config"' EXIT
  export DOCKER_CONFIG="$registry_config"
  docker login ghcr.io --username "$registry_user" --password-stdin
  compose pull --policy missing
  unset DOCKER_CONFIG
  rm -rf -- "$registry_config"
  trap - EXIT
fi

if [[ -n "$(compose ps --status running -q db)" ]]; then
  mkdir -p -- "$root/backups"
  dump="$root/backups/before-$release-$(date -u +%Y%m%dT%H%M%SZ).dump"
  if compose exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$dump.part"; then
    mv -- "$dump.part" "$dump"
    echo "Database backup: $dump"
  else
    rm -f -- "$dump.part"
    echo "Database backup failed; deployment stopped." >&2
    exit 1
  fi
fi

compose up -d --no-build --pull never --wait --wait-timeout 120
domain=$(compose exec -T proxy printenv SITE_DOMAIN)
url="https://$domain"
probe=(curl --noproxy '*' --fail --silent --max-time 5 --resolve "$domain:443:127.0.0.1")

echo "Waiting for $url and /api/v1/categories/active"
for ((attempt = 1; attempt <= 40; attempt++)); do
  if "${probe[@]}" "$url/" >/dev/null &&
    categories=$("${probe[@]}" "$url/api/v1/categories/active") && [[ "$categories" == *'"data"'* ]]; then
    ln -sfn -- "releases/$release" "$root/current"
    echo "Verified release $release at $url"
    exit 0
  fi
  sleep 3
done

echo "HTTPS smoke check failed for release $release." >&2
compose ps >&2
exit 1
