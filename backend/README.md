# Pi Dental API

The v0.2.0 API is a separate NestJS TypeScript package. Run these commands from `backend/` with Node 24.11+ LTS or Node 26 and npm. Use the lockfile. Configure Firebase Admin as described in the [setup guide](../README.md). No database is needed for liveness.

```sh
npm ci --ignore-scripts
npm run build
npm start
```

The process binds to `0.0.0.0` on PORT (default 8080). For local development use a trusted network. Check `curl http://localhost:8080/api/v1/health` for HTTP 200 and `{"status":"ok"}`. This is process liveness only. The configured Android debug shell checks both probes. See the [emulator workflow](../README.md).

## Liveness and readiness

| GET endpoint | Result |
| --- | --- |
| /api/v1/health | 200 with `{"status":"ok"}` while the HTTP process is live. Never queries PostgreSQL |
| /api/v1/health/ready | 200 with `{"status":"ready"}` only after Prisma returns 1 from a constant SELECT. Missing configuration or a failed query returns a generic 503 UNAVAILABLE |

Use liveness for process restart decisions. An unavailable database should not trigger restart loops. Readiness checks connectivity, not schema freshness or write privileges. Restrict probe traffic at ingress where possible. Avoid aggressive polling that can keep idle development compute awake.

## Configuration

Use process variables or a local untracked copy of [.env.example](.env.example). Never check in credentials. Inject production settings at runtime.

| Name | Use |
| --- | --- |
| NODE_ENV | development (default), test or production. Only development exposes Swagger UI at /api/docs and JSON at /api/docs-json |
| PORT | Integer 1 through 65535, supplied by Cloud Run in future |
| DATABASE_URL | Pooled PostgreSQL runtime URL for a limited role. Required in production. Development without it supports health only |
| MIGRATION_DATABASE_URL | Direct PostgreSQL connection with schema privileges for Prisma CLI operations only. No runtime fallback. Keep out of the running server |

Use Neon PostgreSQL for development when available and Cloud SQL for PostgreSQL for future production. Use encrypted connections outside disposable local environments. Nest owns one lazy Prisma client backed by a PostgreSQL adapter pool with five connections maximum, a 30-second idle timeout and separate five-second connect and query timeouts. Concurrent readiness callers share one in-flight query. Later calls retry independently. Shutdown stops new probes, waits for pending work and disconnects the pool once. Reassess that limit against instance scaling and the database budget before deployment.

## Verification and migrations

Use [focused tests](../docs/TESTING.md#focused-development-checks) while editing. The full release runner covers the following standalone checks in an isolated copy. The internal `:generated` scripts expect a current Prisma client.

```sh
npm run db:validate
npm run build
npm run lint
npm test
npm run openapi
```

The build generates the Prisma client and compiles TypeScript. Tests use Node's test runner and temporary loopback HTTP listeners. They compare the generated API contract with [openapi.json](openapi.json). For intentional changes, regenerate the contract after building, review its diff, then rerun tests. The API accepts validated DTO fields only. Errors contain statusCode, code and a safe message. Request logs include method, status and elapsed time, excluding URLs, headers, bodies and exception text.

With DATABASE_URL configured, run `npm run db:check` after building to execute a read-only SELECT 1. It fails with a generic message if the database cannot be reached. Health stays independent. With MIGRATION_DATABASE_URL scoped to an authorized environment, `npm run db:deploy` applies reviewed migrations. Use an isolated development database and Prisma Migrate for future schema changes. The first migration creates users and firebase_identities only. Never apply migrations on server startup.

## Prisma 7 migration workflow

1. Keep `provider = "postgresql"` in prisma/schema.prisma. The runtime passes DATABASE_URL to PrismaPg. Use the pooled endpoint on Neon. Use the matching direct endpoint with MIGRATION_DATABASE_URL for the Prisma CLI in prisma.config.ts. Never copy either URL into Flutter. Treat CLI output as private, since tooling can identify the database.
2. Verify the target environment and run `npm run db:validate`. Check runtime connectivity with `npm run db:check`. For a read-only direct check, pipe `SELECT 1;` to `npx prisma db execute --stdin`. Do not use migrate deploy as a connectivity check.
3. Only when a schema change is approved, edit the schema and run `npx prisma migrate dev --create-only --name <change>` against an isolated development database with shadow database support. If the role cannot create a shadow database, generate on disposable local PostgreSQL. Never use shared development or production for resets.
4. Inspect the SQL and version the schema and migration directory together. Test empty installation, upgrade from the previous version and repeat application with `npm run db:deploy` in disposable databases. Regenerate the client, build and run tests. Use a separate authorized migration runner with CLI dependencies and the direct URL for deployment. Never use schema push in production.

## Future Cloud SQL transition

Use the same schema and ordered migration SQL. Replace the Neon origins with PostgreSQL connections to the approved Cloud SQL environment. For example, use TCP through a local Cloud SQL Auth Proxy with an authorized service identity. The proxy handles authenticated transport. Use verified TLS for direct remote TCP. Revisit URL validation if choosing Unix sockets instead. Keep pooling in the application, supply a limited runtime role and give only the migration runner a direct DDL-capable connection. Inject separate secrets through Secret Manager. Size maximum Cloud Run instances times pool capacity below available connections with headroom for migrations and administration, including overlapping revisions. Test backup restoration, migrations and both probes before cutover. Do not copy synthetic development data into production.

## Local container

```sh
docker build -t pi-dental-api:v0.1.1 .
# Supply DATABASE_URL through the calling environment.
docker run --rm -p 127.0.0.1:9187:9187 -e PORT=9187 -e DATABASE_URL pi-dental-api:v0.1.1
```

The non-root Node process handles SIGINT and SIGTERM through Nest shutdown hooks and disconnects Prisma. The runtime image excludes development tools, migration credentials and dotenv files. Run migrations separately from a controlled checkout. No cloud resources are required to build the image.
