// Synthetic rehearsal only. Never accepts production files or key material.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
  createHash,
} from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const hash = (data) => createHash("sha256").update(data).digest("hex");
const ids = ["05", "06", "08", "15", "17"];
const format = Buffer.from("pi-rehearsal-v1");
function seal(rows, key) {
  const iv = randomBytes(12);
  const stream = createCipheriv("aes-256-gcm", key, iv);
  stream.setAAD(format);
  const body = Buffer.concat([
    stream.update(JSON.stringify(rows)),
    stream.final(),
  ]);
  return Buffer.concat([format, iv, stream.getAuthTag(), body]);
}
function restore(packet, key, dir) {
  const n = format.length;
  assert(packet.subarray(0, n).equals(format));
  const stream = createDecipheriv(
    "aes-256-gcm",
    key,
    packet.subarray(n, n + 12),
  );
  stream.setAAD(format);
  stream.setAuthTag(packet.subarray(n + 12, n + 28));
  const rows = JSON.parse(
    Buffer.concat([
      stream.update(packet.subarray(n + 28)),
      stream.final(),
    ]).toString(),
  );
  assert.deepEqual(
    rows.map((row) => row.id),
    ids,
  );
  const files = rows.map(({ id, data, digest, size }) => {
    const bytes = Buffer.from(data, "base64");
    assert.equal(bytes.length, size);
    assert.equal(hash(bytes), digest);
    return [join(dir, id), bytes];
  });
  for (const [file, bytes] of files)
    writeFileSync(file, bytes, { flag: "wx", mode: 0o600 });
}
test("offline synthetic manifest rejects corruption, wrong key, invalid scope and overwrite", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pi-drill-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const key = randomBytes(32);
  const rows = ids.map((id) => {
    const data = randomBytes(256);
    return {
      id,
      size: data.length,
      digest: hash(data),
      data: data.toString("base64"),
    };
  });
  const file = join(dir, "fixture.enc");
  writeFileSync(file, seal(rows, key), { flag: "wx", mode: 0o600 });
  const packet = readFileSync(file);
  const bad = Buffer.from(packet);
  bad[bad.length - 1] ^= 1;
  assert.throws(() => restore(bad, key, dir));
  assert.throws(() => restore(packet, randomBytes(32), dir));
  assert.throws(() => restore(seal(rows.slice(1), key), key, dir));
  assert.throws(() =>
    restore(
      seal(
        rows.map((r) => ({ ...r, size: 1 })),
        key,
      ),
      key,
      dir,
    ),
  );
  restore(packet, key, dir);
  assert.throws(() => restore(packet, key, dir), { code: "EEXIST" });
  for (const row of rows)
    assert.equal(hash(readFileSync(join(dir, row.id))), row.digest);
});
