// Readiness contract, never constructs a live deployment or supplies credentials.
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
const load = (path) => readFileSync(path, "utf8");
const plan = JSON.parse(load("deploy/cloud-run-plan.json"));
function check({ activation, project, region, api, web }) {
  assert.equal(activation, false);
  assert.equal(project, "first-scarab-454506-e4");
  assert.equal(region, "asia-southeast1");
  assert.equal(api.imageDigest, null);
  assert.equal(web.apiOrigin, null);
  assert.equal(api.name, "pidental-api-prod");
  assert.equal(
    api.identity,
    api.name + "@" + project + ".iam.gserviceaccount.com",
  );
  assert.deepEqual(api.env, {
    NODE_ENV: "production",
    APP_ENV: "production",
    FIREBASE_PROJECT_ID: project,
    FIREBASE_RUNTIME_ACCOUNT: api.identity,
    STAFF_ORIGIN: null,
  });
  assert.deepEqual(api.secretRefs, {
    DATABASE_URL: "pi-prod-db-runtime",
    MIGRATION_DATABASE_URL: "pi-prod-db-check",
    STAFF_TOTP_KEY: "pi-prod-totp",
    LINK_HMAC_KEY: "pi-prod-link",
  });
  for (const service of [api, web]) {
    assert.equal(service.minInstances, 0);
    assert.equal(service.cpu, 1);
    assert(service.maxInstances >= 1 && service.maxInstances <= 3);
    assert(
      service.concurrency >= 1 && service.concurrency <= service.memoryMiB,
    );
  }
  assert(api.timeoutSeconds < web.timeoutSeconds);
  assert(api.concurrency * 64 + 256 <= api.memoryMiB);
  const spec = JSON.parse(load("backend/openapi.json"));
  for (const path of [api.startupPath, api.livenessPath])
    assert(spec.paths[path].get.responses["200"]);
  assert(load("backend/Dockerfile").includes("USER node\nEXPOSE " + api.port));
  assert(
    load("backend/src/common/targets.ts").includes(
      "production: Target | undefined = undefined",
    ),
  );
  assert(load("android/app/build.gradle.kts").includes('val prodApi = ""'));
}
test("readiness plan stays inert and matches the runtime contract", () =>
  check(plan));
test("reject activation, credential substitution and excess login concurrency", () => {
  for (const mutate of [
    (p) => (p.activation = true),
    (p) => (p.api.secretRefs.DATABASE_URL = "owner"),
    (p) => (p.api.concurrency = 20),
    (p) => (p.api.env.GOOGLE_APPLICATION_CREDENTIALS = "forbidden"),
  ]) {
    const copy = structuredClone(plan);
    mutate(copy);
    assert.throws(() => check(copy));
  }
});
