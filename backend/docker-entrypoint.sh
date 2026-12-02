#!/bin/sh
set -e

if [ "${RUN_MIGRATIONS_ON_START:-false}" = "true" ]; then
  echo "[entrypoint] running alembic upgrade head..."
  alembic upgrade head
fi

exec "$@"
