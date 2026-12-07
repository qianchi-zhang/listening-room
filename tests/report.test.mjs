import test from "node:test";
import assert from "node:assert/strict";
import { aggregate, buildReports, midnight } from "../scripts/report.mjs";
const row = (time, album = "A", artist = "Artist") => ({
  timestamp_iso: time,
  track: "Song",
  album,
  artist,
  track_id: "1",
});
test("Taipei boundaries; repeat listens counted; same album title across artists stays distinct", () => {
  const r = aggregate(
    [
      row("2026-12-03T15:59:59Z"),
      row("2026-12-03T16:00:00Z"),
      row("2026-12-03T16:00:00Z", "A", "Other"),
      row("2026-12-04T16:00:00Z"),
    ],
    midnight("2026-12-04"),
    midnight("2026-12-05"),
  );
  assert.equal(r.total, 2);
  assert.equal(r.hours[0], 2);
  assert.equal(r.counts.albums, 2);
});
test("truncated earliest week/month excluded, current period marked partial", () => {
  const r = buildReports(
    [row("2026-10-15T12:00:00Z"), row("2026-12-07T07:00:00Z")],
    Date.parse("2026-12-07T08:00:00Z"),
  );
  assert(!r.some((x) => x.id === "month-2026-10-01"));
  assert(r.some((x) => x.id === "month-2026-11-01" && x.complete));
  assert.equal(r.find((x) => x.id === "week-2026-12-04").complete, false);
  assert.equal(r.find((x) => x.id === "week-2026-10-16").comparison, null);
});

test("year report preserves dated plays and explicitly marks incomplete historical coverage", () => {
  const r = buildReports(
    [row("2026-10-15T12:00:00Z"), row("2026-12-07T07:00:00Z")],
    Date.parse("2026-12-07T08:00:00Z"),
  ).find((x) => x.id === "year-2026");
  assert.equal(r.total, 2);
  assert.equal(r.partialCoverage, true);
  assert.equal(r.complete, false);
  assert.equal(r.start, "2026-10-15");
});

test("decade winners count repeats, separate artists, and use available artwork IDs", () => {
  const rows = [
    { ...row("2026-12-04T01:00:00Z", "A", "First"), track_id: "missing" },
    { ...row("2026-12-04T02:00:00Z", "A", "First"), track_id: "found" },
    { ...row("2026-12-04T03:00:00Z", "A", "Other"), track_id: "other" },
    { ...row("2026-12-04T04:00:00Z", "New", "First"), track_id: "new" },
  ];
  const meta = {
    missing: { releaseDate: "1991-01-01" },
    found: { releaseDate: "1991-01-01", url: "art" },
    other: { releaseDate: "1991-01-01" },
    new: { releaseDate: "2001-01-01" },
  };
  const r = aggregate(
    rows,
    midnight("2026-12-04"),
    midnight("2026-12-05"),
    meta,
  );
  assert.equal(r.decades[0].count, 3);
  assert.deepEqual(r.decades[0].topAlbum, {
    name: "A",
    artist: "First",
    count: 2,
    appleId: "found",
  });
  assert.equal(r.decades[1].topAlbum.name, "New");
  assert.equal(
    r.albums.find((x) => x.artist === "First" && x.name === "A").appleId,
    "found",
  );
});
