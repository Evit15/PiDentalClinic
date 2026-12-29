# Pi Dental API

The v0.1.1 backend foundation is a separate NestJS TypeScript package. Run these commands from `backend/` with Node 24.11+ LTS or Node 26 and npm. Use the lockfile. No Firebase project or database is needed for local liveness.

```sh
npm ci --ignore-scripts
npm run build
npm start
```

The process binds to `0.0.0.0` on PORT (default 8080). For local development use a trusted network. Check `curl http://localhost:8080/api/v1/health` for HTTP 200 and `{"status":"ok"}`. This is process liveness only. The Flutter shell does not call the API yet.

## Configuration

Use process variables or a local untracked copy of [.env.example](.env.example). Never check in credentials. Inject production settings at runtime.

| Name | Use |
| --- | --- |
| NODE_ENV | development (default), test or production. Only development exposes Swagger UI at /api/docs and JSON at /api/docs-json |
| PORT | Integer 1 through 65535, supplied by Cloud Run in future |
| DATABASE_URL | Standard PostgreSQL runtime URL for a limited role. Required in production. Development without it supports health only |
| MIGRATION_DATABASE_URL | Direct PostgreSQL connection with schema privileges for Prisma CLI operations only. No runtime fallback. Keep out of the running server |

Use Neon PostgreSQL for development when available and Cloud SQL for PostgreSQL for future production. Use encrypted connections outside disposable local environments. The runtime uses a lazy Prisma client and a pool capped at five connections. Reassess that limit against instance scaling and the database budget before deployment.

## Verification and migrations

```sh
npm run db:validate
npm run build
npm run lint
npm test
npm run openapi
```

The build generates the Prisma client and compiles TypeScript. Tests use Node's test runner and temporary loopback HTTP listeners. They compare the generated API contract with [openapi.json](openapi.json). For intentional changes, regenerate the contract after building, review its diff, then rerun tests. The API accepts validated DTO fields only. Errors contain statusCode, code and a safe message. Request logs include method, status and elapsed time, excluding URLs, headers, bodies and exception text.

With DATABASE_URL configured, run `npm run db:check` after building to execute a read-only SELECT 1. It fails with a generic message if the database cannot be reached. Health stays independent. With MIGRATION_DATABASE_URL scoped to an authorized environment, `npm run db:deploy` applies reviewed migrations. Use an isolated development database and Prisma Migrate for future schema changes. No application tables, seed data or migration SQL ship in this milestone. Never apply migrations on server startup.

## Local container

```sh
docker build -t pi-dental-api:v0.1.1 .
# Supply DATABASE_URL through the calling environment.
docker run --rm -p 127.0.0.1:9187:9187 -e PORT=9187 -e DATABASE_URL pi-dental-api:v0.1.1
```

The non-root Node process handles SIGINT and SIGTERM through Nest shutdown hooks and disconnects Prisma. The runtime image excludes development tools, migration credentials and dotenv files. Run migrations separately from a controlled checkout. No cloud resources are required to build the image.
