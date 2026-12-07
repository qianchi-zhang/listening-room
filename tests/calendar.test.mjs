import test from "node:test";
import assert from "node:assert/strict";
import { calendarCells } from "../public/calendar.js";
import { aggregate, midnight } from "../scripts/report.mjs";
test("calendar distinguishes missing history, zero, leap days and selected range", () => {
  const cells = calendarCells(
    2024,
    [
      { date: "2024-02-28", count: 0 },
      { date: "2024-02-29", count: 12 },
    ],
    "2024-02-28",
    "2024-02-29",
    "2024-02-29",
    "2024-02-29",
  );
  assert.equal(cells[1][26].known, false);
  assert.equal(cells[1][27].level, "level-0");
  assert.equal(cells[1][28].level, "level-max");
  assert.equal(cells[1][28].selected, true);
  assert.equal(cells[1][29].valid, false);
  assert.equal(
    calendarCells(2023, [], "2023-01-01", "2023-12-31", "", "")[1][28].valid,
    false,
  );
});
test("discovery is archive first-seen; metadata counts each repeat and daily uniques", () => {
  const rows = [
    {
      timestamp_iso: "2026-11-01T00:00:00Z",
      artist: "A",
      album: "X",
      track: "old",
      catalog_id: "1",
    },
    {
      timestamp_iso: "2026-12-01T00:00:00Z",
      artist: "A",
      album: "Y",
      track: "new",
      catalog_id: "2",
    },
    {
      timestamp_iso: "2026-12-01T01:00:00Z",
      artist: "A",
      album: "Y",
      track: "new",
      catalog_id: "2",
    },
    {
      timestamp_iso: "2026-12-01T02:00:00Z",
      artist: "B",
      album: "Z",
      track: "unknown",
      catalog_id: "3",
    },
  ];
  const r = aggregate(rows, midnight("2026-12-01"), midnight("2026-12-02"), {
    2: { genre: "Pop", durationMs: 180000, releaseDate: "1998-01-01" },
  });
  assert.equal(r.discovery.artists.count, 1);
  assert.equal(r.discovery.artists.top.name, "B");
  assert.equal(r.discovery.tracks.count, 2);
  assert.equal(r.daily[0].counts.tracks, 2);
  assert.equal(r.metadataCount, 2);
  assert.equal(r.durationMs, 360000);
  assert.deepEqual(r.decades, [
    {
      decade: 1990,
      count: 2,
      topAlbum: { name: "Y", artist: "A", count: 2, appleId: "2" },
    },
  ]);
});
