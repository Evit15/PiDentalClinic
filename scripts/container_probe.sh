#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
image=$(docker build -q backend)
test "$(docker image inspect --format '{{.Config.User}}' "$image")" = node
if docker run --rm --network none "$image" >/dev/null 2>&1; then exit 1; fi
cid=$(docker run -d --rm --network none --tmpfs /var/lib/postgresql -e POSTGRES_HOST_AUTH_METHOD=trust postgres:18-alpine)
trap 'docker stop -t 3 "$cid" >/dev/null' EXIT
for i in {1..60}; do
  docker exec "$cid" pg_isready -h 127.0.0.1 -U postgres >/dev/null && break
  sleep 1
done
sql() { docker exec -i "$cid" psql -U postgres -XqAt -v ON_ERROR_STOP=1; }
[[ $(sql <<< 'SHOW server_version_num') == 18???? ]]
cat backend/prisma/migrations/[0-9]*/migration.sql | sql
docker run --rm -i --network "container:$cid" --memory=512m --cpus=1 "$image" node --input-type=module <<'JS'
import assert from 'node:assert/strict';
const {createApp}=await import('./dist/app.js');
const app=await createApp({mode:'test',databaseUrl:'postgresql://postgres@127.0.0.1/postgres'});
await app.listen(8080,'127.0.0.1');
const boot=performance.now();
const times=[];
try {
  for (let i=0;i<21;i++){
    const start=performance.now();
    const res=await fetch('http://127.0.0.1:8080/api/v1/health/ready',{signal:AbortSignal.timeout(5000)});
    assert.equal(res.status,200);
    assert.equal((await res.json()).status,'ready');
    times.push(performance.now()-start);
  }
  const first=times.shift();
  times.sort((a,b)=>a-b);
  console.info({boot,first,warmMedian:times[10],warm95:times[18],cpu:process.cpuUsage(),rssKiB:process.resourceUsage().maxRSS});
} finally { await app.close(); }
JS
