#!/usr/bin/env bash
# Immutable-image release & automatic rollback script executed on the production host.
# Writes machine-readable progress to $DEPLOY_DIR/deploy-state/release-status.json
# so the API (/api/system/release-status) and Web UI can display live deploy progress & history.
#
# Usage: scripts/deploy-release.sh <image-ref>
set -euo pipefail

DEPLOY_DIR="${DEPLOY_DIR:-/opt/alphaloop}"
COMPOSE_FILE="${COMPOSE_FILE:-$DEPLOY_DIR/docker-compose.cloud.yml}"
ENV_FILE="$DEPLOY_DIR/.env"
STATE_FILE="$DEPLOY_DIR/.last-good-image"
STATUS_DIR="$DEPLOY_DIR/deploy-state"
STATUS_FILE="$STATUS_DIR/release-status.json"
NEW_IMAGE="${1:-}"

if [[ -z "$NEW_IMAGE" ]]; then
  echo "Usage: $0 <ghcr-image-ref>" >&2
  exit 1
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "error: missing $ENV_FILE — run scripts/bootstrap-server.sh first" >&2
  exit 1
fi

mkdir -p "$STATUS_DIR"
chmod 755 "$STATUS_DIR" || true
cd "$DEPLOY_DIR"

PREV_IMAGE=""
if [[ -f "$STATE_FILE" ]]; then
  PREV_IMAGE="$(cat "$STATE_FILE")"
fi

STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

write_status() {
  local state="$1"
  local phase="$2"
  local progress="$3"
  local message="$4"
  local active_img="$5"
  local finalize="${6:-false}"

  python3 - "$STATUS_FILE" "$state" "$phase" "$progress" "$message" "$NEW_IMAGE" "$active_img" "$PREV_IMAGE" "$STARTED_AT" "$finalize" <<'PY'
import json
import os
import sys
from datetime import datetime, timezone

(
    status_file,
    state,
    phase,
    progress,
    message,
    target_image,
    active_image,
    prev_image,
    started_at,
    finalize,
) = sys.argv[1:11]

now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
history = []
if os.path.exists(status_file):
    try:
        with open(status_file, "r", encoding="utf-8") as f:
            prev = json.load(f)
            if isinstance(prev.get("history"), list):
                history = prev["history"][:10]
    except Exception:
        history = []

if finalize == "true":
    history.insert(
        0,
        {
            "state": state,
            "target_image": target_image,
            "active_image": active_image,
            "started_at": started_at,
            "finished_at": now,
            "message": message,
        },
    )
    history = history[:10]

doc = {
    "state": state,
    "phase": phase,
    "progress_pct": int(progress),
    "message": message,
    "target_image": target_image,
    "active_image": active_image,
    "previous_image": prev_image or None,
    "started_at": started_at,
    "updated_at": now,
    "finished_at": now if finalize == "true" else None,
    "history": history,
}
tmp = f"{status_file}.tmp"
with open(tmp, "w", encoding="utf-8") as f:
    json.dump(doc, f, ensure_ascii=False, indent=2)
os.chmod(tmp, 0o644)
os.replace(tmp, status_file)
PY
}

on_unexpected_err() {
  local code=$?
  write_status "failed" "error" "100" "发布流程在执行中途异常退出 (exit ${code})" "${PREV_IMAGE:-$NEW_IMAGE}" "true" || true
  exit "$code"
}
trap on_unexpected_err ERR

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
write_status "deploying" "pulling" "20" "正在拉取新版本后端镜像" "${PREV_IMAGE:-$NEW_IMAGE}" "false"
update_env_image "$NEW_IMAGE"
docker compose -f "$COMPOSE_FILE" pull migrate api worker

echo "==> Ensuring base infrastructure (postgres, redis, freqtrade) is running"
docker compose -f "$COMPOSE_FILE" up -d postgres redis freqtrade

echo "==> Running database migrations (alembic upgrade head)"
write_status "deploying" "migrating" "45" "正在执行数据库迁移 (alembic upgrade head)" "${PREV_IMAGE:-$NEW_IMAGE}" "false"
docker compose -f "$COMPOSE_FILE" run --rm migrate

echo "==> Rolling api, worker, and cloudflared"
write_status "deploying" "restarting" "70" "正在滚动重启 API 与 Worker 容器" "${PREV_IMAGE:-$NEW_IMAGE}" "false"
docker compose -f "$COMPOSE_FILE" up -d --remove-orphans api worker cloudflared

write_status "deploying" "verifying" "85" "正在执行 /readiness 健康验收探针" "$NEW_IMAGE" "false"
if wait_readiness 30; then
  printf '%s\n' "$NEW_IMAGE" > "$STATE_FILE"
  write_status "healthy" "completed" "100" "后端新版本发布成功并通过健康验收" "$NEW_IMAGE" "true"
  echo "==> Release succeeded: $NEW_IMAGE"
  docker image prune -f --filter "until=168h" >/dev/null 2>&1 || true
  exit 0
fi

echo "!! ERROR: New release failed /readiness probe. Dumping recent API logs:" >&2
docker compose -f "$COMPOSE_FILE" logs --tail=80 api >&2 || true

if [[ -n "$PREV_IMAGE" && "$PREV_IMAGE" != "$NEW_IMAGE" ]]; then
  echo "!! Rolling back to previous known-good image: $PREV_IMAGE" >&2
  write_status "rolling_back" "rollback" "90" "新版本健康探针未通过，正在自动回滚至上一个稳定版本" "$PREV_IMAGE" "false"
  update_env_image "$PREV_IMAGE"
  docker compose -f "$COMPOSE_FILE" up -d api worker
  if wait_readiness 20; then
    write_status "rolled_back" "rolled_back" "100" "新版本验收失败，已自动回滚并恢复旧版本运行" "$PREV_IMAGE" "true"
    echo "!! Rollback succeeded; service restored on $PREV_IMAGE" >&2
  else
    write_status "failed" "rollback_failed" "100" "自动回滚后仍未通过健康探针，需人工介入排查" "$PREV_IMAGE" "true"
    echo "!! Rollback also failed readiness probe — manual intervention required!" >&2
  fi
else
  write_status "failed" "readiness_failed" "100" "新版本未通过 /readiness 健康探针且无可用回滚镜像" "$NEW_IMAGE" "true"
fi

trap - ERR
exit 1
