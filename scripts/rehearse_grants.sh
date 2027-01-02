#!/usr/bin/env bash
# No external connection parameters. Only the new networkless cluster is used.
set -euo pipefail
cd "$(dirname "$0")/.."
cid=$(docker run --rm -d --network none --tmpfs /var/lib/postgresql -e POSTGRES_HOST_AUTH_METHOD=trust postgres:18-alpine)
trap 'docker stop -t 3 "$cid" >/dev/null' EXIT
for i in {1..60}; do
  docker exec "$cid" pg_isready -h 127.0.0.1 -U postgres >/dev/null && break
  sleep 1
done
sql() { docker exec -i "$cid" psql -XqAt -v ON_ERROR_STOP=1 -U postgres; }
version=$(sql <<< 'SHOW server_version_num')
[[ $version == 18???? ]]
echo "Disposable PostgreSQL $version"
sql <<'SQL'
CREATE ROLE pidental_migrate NOINHERIT;
CREATE ROLE pidental_runtime NOINHERIT;
CREATE ROLE pidental_inspect NOINHERIT;
REVOKE TEMP ON DATABASE postgres FROM PUBLIC;
GRANT CREATE ON DATABASE postgres TO pidental_migrate;
GRANT CREATE ON SCHEMA public TO pidental_migrate;
SET ROLE pidental_migrate;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
SQL
files=(backend/prisma/migrations/[0-9]*/migration.sql)
[[ ${#files[@]} == 18 ]]
for file in "${files[@]}"; do
  { echo 'SET ROLE pidental_migrate;'; cat "$file"; } | sql
done
sql <<'SQL'
SET ROLE pidental_migrate;
CREATE TABLE future_probe(id int);
RESET ROLE;
REVOKE CREATE ON DATABASE postgres FROM pidental_migrate;
REVOKE CREATE ON SCHEMA public FROM pidental_migrate;
SET ROLE pidental_migrate;
SQL
{ echo "SET ROLE pidental_migrate;"; cat backend/verification/runtime-grants.sql; } | sql
sql <<'SQL'
RESET ROLE;
SET ROLE pidental_runtime;
INSERT INTO users(id,email,updated_at) VALUES(gen_random_uuid(),'synthetic@example.invalid',now());
SELECT count(*) FROM users;
DO $$ BEGIN
 BEGIN CREATE TABLE public.denied(id int); RAISE EXCEPTION 'DDL'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM users; RAISE EXCEPTION 'DELETE'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM * FROM future_probe; RAISE EXCEPTION 'future'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE financial_entries SET id=id; RAISE EXCEPTION 'ledger'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SET ROLE pidental_inspect;
DO $$ BEGIN
 IF EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' AND has_table_privilege(oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')) THEN RAISE EXCEPTION 'inspection'; END IF;
 BEGIN DELETE FROM users; RAISE EXCEPTION 'inspection writes'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SQL
# Round trip only synthetic data inside the same ephemeral tmpfs.
sql <<'SQL'
SET ROLE pidental_runtime;
INSERT INTO firebase_identities(user_id, firebase_project_id, firebase_uid)
SELECT id, 'demo-pidental-test', 'synthetic-user' FROM users;
BEGIN;
INSERT INTO users(id,email,updated_at) VALUES(gen_random_uuid(),'rollback@example.invalid',now());
ROLLBACK;
RESET ROLE;
CREATE DATABASE recovered;
SQL
docker exec "$cid" pg_dump -U postgres -Fc -f /var/lib/postgresql/fixture.dump postgres
docker exec "$cid" pg_restore -U postgres --exit-on-error -d recovered /var/lib/postgresql/fixture.dump
docker exec -i "$cid" psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d recovered <<'SQL'
DO $$ BEGIN
 IF (SELECT count(*) FROM users) <> 1 OR
    (SELECT count(*) FROM users JOIN firebase_identities ON id=user_id WHERE firebase_uid='synthetic-user') <> 1 OR
    (SELECT count(*) FROM financial_entries) <> 0 OR
    NOT has_table_privilege('pidental_runtime','users','INSERT') OR
    has_table_privilege('pidental_inspect','users','SELECT') OR
    has_table_privilege('pidental_runtime','financial_entries','UPDATE') OR
    EXISTS (SELECT FROM pg_constraint WHERE NOT convalidated) OR
    EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND prosecdef)
 THEN RAISE EXCEPTION 'restore invariant'; END IF;
END $$;
SQL
echo 'PASS disposable replay, restricted ACL, rollback and synthetic restore'
