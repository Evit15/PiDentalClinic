# Pi Dental API

The v0.2.0 API is a separate NestJS TypeScript package. Run these commands from `backend/` with Node 24.11+ LTS or Node 26 and npm. Use the lockfile. Configure Firebase Admin as described in the [setup guide](../README.md). Both database identities must verify before startup.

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
| APP_ENV | Required product environment. Only development exposes Swagger UI and JSON. See [configuration](../docs/releases/v0.21.0.md) |
| NODE_ENV | Node runtime mode. Use production for optimized images |
| PORT | Integer 1 through 65535, supplied by Cloud Run in future |
| DATABASE_URL | Pooled PostgreSQL runtime URL for a limited role. Required for both environments |
| MIGRATION_DATABASE_URL | Matching direct PostgreSQL connection for identity verification. Supply a read-only role to the running server. Keep DDL privileges separate |

Use separate Neon projects for Development and Production. Use encrypted connections outside disposable local environments. Nest owns one lazy Prisma client backed by a PostgreSQL adapter pool with five connections maximum, a 30-second idle timeout and separate five-second connect and query timeouts. Concurrent readiness callers share one in-flight query. Later calls retry independently. Shutdown stops new probes, waits for pending work and disconnects the pool once. Reassess that limit against instance scaling and the database budget before deployment.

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

## Prisma 7 migration workflow

Run `npm run db:check` for both target identities and pooled connectivity. Run `npm run db:inspect` for ordered checksum validation and a pending migration manifest. Neither command grants permission to apply SQL. Ordinary CLI deploy and status use only explicit disposable targets. Follow [migration safety](../docs/releases/v0.21.0.md#database-operations). Never run DDL during application startup.

## Future Cloud SQL transition

A future move would require separate authorization, a replacement for Neon identity verification, and tested recovery and cutover steps.

## Local container

Build with `docker build -t pi-dental-api:local .`. Supply the full [runtime configuration](../docs/releases/v0.21.0.md#runtime-and-trust-boundaries) through secure runtime injection. Mount the private service account file read-only and ensure the non-root node user can read it. Bind port 8080 to loopback for local probes.

The non-root Node process handles SIGINT and SIGTERM through Nest shutdown hooks and disconnects Prisma. The runtime image excludes development tools, migration credentials and dotenv files. Run migrations separately from a controlled checkout. No cloud resources are required to build the image.
