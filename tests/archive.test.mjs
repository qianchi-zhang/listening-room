import test from "node:test";
import assert from "node:assert/strict";
import { archive, mergeRecords } from "../archive/worker.mjs";
const a = {
  track_id: "1",
  artist: "A",
  track: "Song",
  album: "Album",
  timestamp_iso: "2026-11-01T10:00:00Z",
  kind: "new",
};
const b = { ...a, track_id: "2", timestamp_iso: "2026-12-01T10:00:00Z" };
const kv = () => {
  const m = new Map();
  return {
    get: async (k) => (m.has(k) ? JSON.parse(m.get(k)) : null),
    put: async (k, v) => m.set(k, v),
    m,
  };
};
test("idempotent, preserves old plays after source eviction, handles duplicate timestamps", () => {
  assert.equal(mergeRecords([a], [a]).length, 1);
  assert.equal(mergeRecords([a, a], [a, a, b]).length, 3);
  assert.equal(mergeRecords([a], [b]).length, 2);
});
test("monthly archive accumulates despite rolling source, never writes source", async () => {
  const source = kv(),
    dest = kv();
  source.m.set("ledger:v1", JSON.stringify({ recent_scrobbles: [a, b] }));
  source.put = () => {
    throw Error("Source mutation forbidden");
  };
  let m = await archive({ SOURCE: source, ARCHIVE: dest });
  assert.equal(m.total, 2);
  source.m.set("ledger:v1", JSON.stringify({ recent_scrobbles: [b] }));
  m = await archive({ SOURCE: source, ARCHIVE: dest });
  assert.equal(m.total, 2);
  assert.equal(m.lastAdded, 0);
  assert.equal((await dest.get("plays:2026-11")).length, 1);
});
test("empty source cannot erase existing archive", async () => {
  const source = kv(),
    dest = kv();
  source.m.set("ledger:v1", JSON.stringify({ recent_scrobbles: [] }));
  await assert.rejects(archive({ SOURCE: source, ARCHIVE: dest }));
  assert.equal(dest.m.size, 0);
});
test("idle archive does not write again, while new plays persist automatically", async () => {
  const source = kv(),
    dest = kv();
  let writes = 0;
  const put = dest.put;
  dest.put = async (k, v) => {
    writes++;
    return put(k, v);
  };
  source.m.set("ledger:v1", JSON.stringify({ recent_scrobbles: [a] }));
  await archive({ SOURCE: source, ARCHIVE: dest });
  assert.equal(writes, 2);
  await archive({ SOURCE: source, ARCHIVE: dest });
  assert.equal(writes, 2);
  source.m.set("ledger:v1", JSON.stringify({ recent_scrobbles: [b] }));
  const result = await archive({ SOURCE: source, ARCHIVE: dest });
  assert.equal(result.total, 2);
  assert.equal(writes, 4);
});
