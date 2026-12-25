#!/usr/bin/env bash
# Immutable-image release & automatic rollback script executed on the production host.
# Usage: scripts/deploy-release.sh <image-ref>
set -euo pipefail

DEPLOY_DIR="${DEPLOY_DIR:-/opt/alphaloop}"
COMPOSE_FILE="${COMPOSE_FILE:-$DEPLOY_DIR/docker-compose.cloud.yml}"
ENV_FILE="$DEPLOY_DIR/.env"
STATE_FILE="$DEPLOY_DIR/.last-good-image"
NEW_IMAGE="${1:-}"

if [[ -z "$NEW_IMAGE" ]]; then
  echo "Usage: $0 <ghcr-image-ref>" >&2
  exit 1
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "error: missing $ENV_FILE — run scripts/bootstrap-server.sh first" >&2
  exit 1
fi

cd "$DEPLOY_DIR"

PREV_IMAGE=""
if [[ -f "$STATE_FILE" ]]; then
  PREV_IMAGE="$(cat "$STATE_FILE")"
fi

update_env_image() {
  local img="$1"
  if grep -q '^BACKEND_IMAGE=' "$ENV_FILE"; then
    sed -i.bak "s|^BACKEND_IMAGE=.*|BACKEND_IMAGE=${img}|" "$ENV_FILE" && rm -f "$ENV_FILE.bak"
  else
    printf '\nBACKEND_IMAGE=%s\n' "$img" >> "$ENV_FILE"
  fi
}

wait_readiness() {
  local attempts="${1:-30}"
  for i in $(seq 1 "$attempts"); do
    if curl -sf --max-time 3 http://127.0.0.1:8000/readiness >/dev/null 2>&1; then
      echo "==> /readiness healthy (attempt $i/$attempts)"
      return 0
    fi
    sleep 2
  done
  return 1
}

echo "==> Pulling backend image: $NEW_IMAGE"
update_env_image "$NEW_IMAGE"
docker compose -f "$COMPOSE_FILE" pull migrate api worker

echo "==> Ensuring base infrastructure (postgres, redis, freqtrade) is running"
docker compose -f "$COMPOSE_FILE" up -d postgres redis freqtrade

echo "==> Running database migrations (alembic upgrade head)"
docker compose -f "$COMPOSE_FILE" run --rm migrate

echo "==> Rolling api, worker, and cloudflared"
docker compose -f "$COMPOSE_FILE" up -d --remove-orphans api worker cloudflared

if wait_readiness 30; then
  printf '%s\n' "$NEW_IMAGE" > "$STATE_FILE"
  echo "==> Release succeeded: $NEW_IMAGE"
  docker image prune -f --filter "until=168h" >/dev/null 2>&1 || true
  exit 0
fi

echo "!! ERROR: New release failed /readiness probe. Dumping recent API logs:" >&2
docker compose -f "$COMPOSE_FILE" logs --tail=80 api >&2 || true

if [[ -n "$PREV_IMAGE" && "$PREV_IMAGE" != "$NEW_IMAGE" ]]; then
  echo "!! Rolling back to previous known-good image: $PREV_IMAGE" >&2
  update_env_image "$PREV_IMAGE"
  docker compose -f "$COMPOSE_FILE" up -d api worker
  if wait_readiness 20; then
    echo "!! Rollback succeeded; service restored on $PREV_IMAGE" >&2
  else
    echo "!! Rollback also failed readiness probe — manual intervention required!" >&2
  fi
fi

exit 1
