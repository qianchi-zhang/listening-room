import test from "node:test";
import assert from "node:assert/strict";
import { refresh, respond } from "../live/worker.mjs";
import { createPoller, selectedReportId } from "../public/live.js";
const row = {
  track_id: "1",
  artist: "Artist",
  track: "Song",
  album: "Album",
  timestamp_iso: "2026-12-09T10:00:00Z",
};
function store(values = {}) {
  const m = new Map(Object.entries(values));
  return {
    m,
    writes: 0,
    async get(k) {
      return structuredClone(m.get(k) ?? null);
    },
    async put(k, v) {
      this.writes++;
      m.set(k, JSON.parse(v));
    },
  };
}
function env() {
  return {
    SOURCE: store({ "ledger:v1": { recent_scrobbles: [row] } }),
    ARCHIVE: store({
      "manifest:v1": { months: { "2026-12": { count: 1 } } },
      "plays:2026-12": [row],
    }),
    REPORTS: store(),
  };
}
test("reports combine new ledger plays with archive without duplicate counting; unchanged data skips writes", async () => {
  const e = env();
  const now = Date.parse("2026-12-09T12:00:00Z");
  let first = await refresh(e, now);
  assert.equal(first.retained, 1);
  await refresh(e, now + 1800000);
  assert.equal(e.REPORTS.writes, 1);
  e.SOURCE.m.set("ledger:v1", {
    recent_scrobbles: [row, { ...row, timestamp_iso: "2026-12-09T11:00:00Z" }],
  });
  const next = await refresh(e, now + 3600000);
  assert.equal(next.retained, 2);
  e.ARCHIVE.m.delete("plays:2026-12");
  await assert.rejects(refresh(e, now + 7200000));
  assert.equal(e.REPORTS.m.get("snapshot:v1").report.retained, 2);
});
test("public endpoint exposes aggregate report only and rejects writes/other paths", async () => {
  const e = env();
  await refresh(e, Date.parse("2026-12-09T12:00:00Z"));
  const r = await respond(new Request("https://test/report.json"), e);
  const report = await r.json();
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  assert.equal(report.recent_scrobbles, undefined);
  assert.equal(
    (await respond(new Request("https://test/ledger:v1"), e)).status,
    404,
  );
  assert.equal(
    (
      await respond(
        new Request("https://test/report.json", { method: "POST" }),
        e,
      )
    ).status,
    405,
  );
});
test("polling uses 30 minutes and retains displayed data on failures", async () => {
  const e = env();
  const report = await refresh(e, Date.parse("2026-12-09T12:00:00Z"));
  let calls = 0,
    interval,
    state,
    visible = true;
  const p = createPoller({
    load: async () => {
      if (calls++) throw Error("offline");
      return report;
    },
    onData: (d) => assert.equal(d.retained, 1),
    onState: (s) => (state = s),
    isVisible: () => visible,
    setTimer: (fn, ms) => {
      interval = ms;
      return 1;
    },
    clearTimer: () => {},
  });
  await p.refresh();
  assert.equal(interval, 1800000);
  assert.equal(state, "live");
  await p.refresh();
  assert.equal(state, "offline");
  visible = false;
  await p.refresh();
  assert.equal(calls, 2);
  p.stop();
});
test("historical selection stays while current period follows rollover", () => {
  const prev = {
      reports: [
        { type: "week", id: "new" },
        { type: "week", id: "old" },
      ],
    },
    next = { reports: [{ type: "week", id: "newer" }, ...prev.reports] };
  assert.equal(selectedReportId(prev, next, "week", "old"), "old");
  assert.equal(selectedReportId(prev, next, "week", "new"), "newer");
});

test("durable cache preserves large Unicode reports across chunks and cleans old chunks", async () => {
  const { durableStore } = await import("../live/store.mjs");
  const m = new Map();
  const storage = {
    async get(k) {
      return Array.isArray(k)
        ? new Map(k.filter((x) => m.has(x)).map((x) => [x, m.get(x)]))
        : m.get(k);
    },
    async put(k, v) {
      if (typeof k === "object") {
        for (const [key, value] of Object.entries(k)) m.set(key, value);
      } else m.set(k, v);
    },
    async delete(keys) {
      for (const k of keys) m.delete(k);
    },
    async transaction(fn) {
      return fn(this);
    },
  };
  const cache = durableStore(storage),
    large = { text: "音乐🎵".repeat(30000) };
  await cache.put("report", JSON.stringify(large));
  assert.deepEqual(await cache.get("report"), large);
  assert.ok(m.size > 2);
  await cache.put("report", JSON.stringify({ text: "small" }));
  assert.deepEqual(await cache.get("report"), { text: "small" });
  assert.equal(m.size, 2);
});

test("internal refresh route is not publicly reachable", async () => {
  const worker = (await import("../live/worker.mjs")).default;
  const response = await worker.fetch(
    new Request("https://test/internal-refresh", { method: "POST" }),
    {},
  );
  assert.equal(response.status, 404);
});
