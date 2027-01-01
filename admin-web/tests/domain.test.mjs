import { test } from "node:test";
import assert from "node:assert/strict";
import { visibleSections, sections } from "../src/domain.ts";
import { request, api } from "../src/api.ts";

test("only active business grants contribute to workspace navigation", () => {
  for (const roles of [[], ["ASSISTANT"], ["PATIENT"], ["FAMILY"], ["UNKNOWN"]])
    assert.deepEqual(visibleSections(roles), []);
  assert.deepEqual(visibleSections(["DOCTOR", "ASSISTANT"]), [
    "reports",
    "inbox",
    "schedule",
    "appointments",
    "patients",
    "services",
    "categories",
  ]);
  assert.deepEqual(visibleSections(["RECEPTIONIST", "DOCTOR"]), [
    "reports",
    "inbox",
    "schedule",
    "appointments",
    "billing",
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
    if (url === "/api/v1/environment")
      return Response.json({ environment: "test" });
    calls.push(url);
    assert.equal(init.cache, "no-store");
    assert.equal(init.method, "POST");
    assert.equal(init.credentials, "same-origin");
    assert.deepEqual(init.headers, {
      "X-PiDental-Environment": "test",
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
  t.mock.method(globalThis, "fetch", async (url) =>
    url === "/api/v1/environment"
      ? Response.json({ environment: "test" })
      : new Response("private", { status: 401 }),
  );
  await assert.rejects(request("patients/list"), (e) => e === 401);
});

import { arches, faces, compatible } from "../src/dental.ts";
test("FDI orientation, dentitions and incisal surfaces", () => {
  assert.deepEqual(
    arches("PERMANENT").map((a) => [a[0], a.at(-1)]),
    [
      [18, 28],
      [48, 38],
    ],
  );
  assert.equal(arches("PRIMARY").flat().length, 20);
  assert.equal(new Set(arches("MIXED").flat()).size, 52);
  for (const t of arches("MIXED").flat()) {
    assert.equal(faces(t).includes("INCISAL"), t % 10 <= 3);
    assert.equal(faces(t).includes("OCCLUSAL"), t % 10 > 3);
  }
});
test("plan scope requires identical teeth and surfaces regardless of order", () => {
  const a = [{ tooth: 16, surfaces: ["DISTAL", "MESIAL"] }];
  assert(compatible(a, [{ tooth: 16, surfaces: ["MESIAL", "DISTAL"] }]));
  assert(!compatible(a, [{ tooth: 16, surfaces: ["DISTAL"] }]));
  assert(!compatible(a, [{ ...a[0], tooth: 26 }]));
});
import { validateAmount, requiresReference, vnd } from "../src/finance.ts";
test("whole VND remains exact across receipt and allocation boundaries", () => {
  assert.equal(vnd("9007199254740993"), "9.007.199.254.740.993 ₫");
  assert(validateAmount("9007199254740993", ["9007199254740993"]));
  for (const s of [
    "0",
    "-1",
    "1.5",
    "03",
    "1e5",
    "9007199254740994",
    "1000000000000000000",
  ])
    assert(!validateAmount(s, ["9007199254740993"]));
  assert(!validateAmount("5", ["6", "4"]));
  assert(
    requiresReference("CARD") &&
      requiresReference("BANK_TRANSFER") &&
      !requiresReference("CASH"),
  );
});

import { summary, permitted } from "../src/report.ts";
test("report access and exact sharing projection exclude identity and detail", () => {
  assert.deepEqual(permitted(["DOCTOR"]), ["personal"]);
  assert.deepEqual(permitted(["RECEPTIONIST"]), ["operations"]);
  assert.deepEqual(permitted(["ASSISTANT"]), []);
  const id = "12345678-1234-4321-8123-123456789abc";
  const r = {
    clinicId: id,
    view: "services",
    grouping: "week",
    from: "2027-01-01",
    to: "2027-01-31",
    generatedAt: new Date().toISOString(),
    timeZone: "Asia/Ho_Chi_Minh",
    items: [
      { name: "private", code: "private", procedures: 1, unbilled: 2 },
      { procedures: 98765432 },
    ],
  };
  const q = { view: r.view, page: "3", serviceId: id };
  const result = summary(r, q, "Clinic");
  assert(!result.text.includes("private") && !result.text.includes("98765432"));
  assert(result.caption.endsWith("&grouping=week&filter=" + id + "&page=3"));
  for (const change of [
    { clinicId: id + "#bad" },
    { from: "2021-01-01" },
    { view: "invalid" },
    { items: [{ unbilled: 1, procedures: "private" }] },
  ])
    assert.throws(() => summary({ ...r, ...change }, q, "Clinic"));
});

test("wrong API identity blocks the staff request", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "/api/v1/environment");
    assert.equal(init.credentials, "omit");
    return Response.json({ environment: "production" });
  });
  await assert.rejects(api("status"), /API/);
});

test("pin web registration and reject foreign variables", async () => {
  const { validate } = await import("../vite.config.mjs");
  const fixture = { project: "first-scarab-454506-e4", app: "synthetic" };
  const env = {
    VITE_FIREBASE_PROJECTID: fixture.project,
    VITE_FIREBASE_APPID: "synthetic",
    VITE_FIREBASE_APIKEY: "fixture",
    VITE_FIREBASE_AUTHDOMAIN: fixture.project + ".firebaseapp.com",
  };
  validate("production", env, fixture);
  assert.throws(() =>
    validate(
      "production",
      {
        ...env,
        VITE_FIREBASE_PROJECTID: "examplegcm123",
        VITE_FIREBASE_AUTHDOMAIN: "examplegcm123.firebaseapp.com",
      },
      { ...fixture, project: "examplegcm123" },
    ),
  );
  assert.throws(() => validate("production", env));
  assert.throws(() => validate("development", env));
  assert.throws(() =>
    validate("production", { ...env, VITE_DATABASE_URL: "unsafe" }, fixture),
  );
});
