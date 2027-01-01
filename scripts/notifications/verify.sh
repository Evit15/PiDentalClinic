#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
cid=$(docker run --rm -d -e POSTGRES_PASSWORD -e POSTGRES_DB=notice_test -p 127.0.0.1::5432 postgres:18-alpine)
trap 'docker stop "$cid" >/dev/null' EXIT
for i in {1..60}; do
  if docker exec "$cid" pg_isready -h 127.0.0.1 -U postgres -d notice_test >/dev/null; then break; fi
  sleep 1
done
psql_local() {
  docker exec -i "$cid" psql -q -X -U postgres -d notice_test -v ON_ERROR_STOP=1
}
[[ "$(docker exec "$cid" psql -XAt -U postgres -d notice_test -c "SELECT current_setting('server_version_num')::int / 10000")" == 18 ]] || exit 1
for f in backend/prisma/migrations/*/migration.sql; do
  if [[ "$f" == *notifications/* ]]; then
    { cat scripts/notifications/fixture.sql "$f"; echo 'BEGIN;'; cat scripts/notifications/check.sql; echo 'ROLLBACK;'; } | psql_local
  else
    psql_local < "$f"
  fi
done
export NOTICE_PORT=$(docker port "$cid" 5432/tcp | cut -d: -f2)
node scripts/notifications/integration.mjs
