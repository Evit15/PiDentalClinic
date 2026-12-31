import { test } from "node:test";
import assert from "node:assert/strict";
import { visibleSections, sections } from "../src/domain.ts";
import { request, api } from "../src/api.ts";

test("only active business grants contribute to workspace navigation", () => {
  for (const roles of [[], ["ASSISTANT"], ["PATIENT"], ["FAMILY"], ["UNKNOWN"]])
    assert.deepEqual(visibleSections(roles), []);
  assert.deepEqual(visibleSections(["DOCTOR", "ASSISTANT"]), [
    "schedule",
    "appointments",
    "patients",
    "services",
    "categories",
  ]);
  assert.deepEqual(visibleSections(["RECEPTIONIST", "DOCTOR"]), [
    "schedule",
    "appointments",
    "patients",
    "access",
    "services",
    "categories",
  ]);
  assert.deepEqual(visibleSections(["ADMIN"]), Object.keys(sections));
});
test("staff and business POST requests share the session transport", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push(url);
    assert.equal(init.cache, "no-store");
    assert.equal(init.method, "POST");
    assert.equal(init.credentials, "same-origin");
    assert.deepEqual(init.headers, {
      "X-PiDental": "admin",
      "Content-Type": "application/json",
    });
    return Response.json({});
  });
  await api("status");
  await request("patients/list");
  assert.deepEqual(calls, [
    "/api/v1/staff",
    "/api/v1/staff/workspace/patients/list",
  ]);
});
test("propagate session failure without rendering server payloads", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("private", { status: 401 }),
  );
  await assert.rejects(request("patients/list"), (e) => e === 401);
});
