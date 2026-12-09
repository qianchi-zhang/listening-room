// Independent, append-preserving archive. SOURCE is read-only in this program.
// ARCHIVE has no expiry. No public data endpoint is exposed.
export function cleanRecord(r) {
  if (
    !r ||
    !Number.isFinite(Date.parse(r.timestamp_iso)) ||
    !r.track ||
    !r.artist
  )
    return null;
  return Object.fromEntries(
    [
      "track_id",
      "catalog_id",
      "artist",
      "track",
      "album",
      "timestamp_iso",
      "kind",
    ].map((k) => [k, typeof r[k] === "string" ? r[k] : null]),
  );
}
function identity(r) {
  return JSON.stringify([
    r.catalog_id || r.track_id || [r.artist, r.track, r.album],
    r.timestamp_iso,
  ]);
}
export function mergeRecords(old, incoming) {
  const records = new Map();
  // Preserve repeated entries with identical timestamps using occurrence indexes.
  for (const batch of [old, incoming]) {
    const occurrences = new Map();
    for (const raw of batch) {
      const r = cleanRecord(raw);
      if (!r) continue;
      const key = identity(r);
      const n = occurrences.get(key) || 0;
      occurrences.set(key, n + 1);
      records.set(key + "#" + n, r);
    }
  }
  return [...records.values()].sort(
    (a, b) =>
      a.timestamp_iso.localeCompare(b.timestamp_iso) ||
      identity(a).localeCompare(identity(b)),
  );
}
export async function archive(env, now = new Date()) {
  const ledger = await env.SOURCE.get("ledger:v1", "json");
  if (
    !Array.isArray(ledger?.recent_scrobbles) ||
    !ledger.recent_scrobbles.length
  )
    throw Error("Source ledger missing or empty; archive left intact");
  const manifest = (await env.ARCHIVE.get("manifest:v1", "json")) || {
    version: 1,
    months: {},
    startedAt: now.toISOString(),
    notes:
      "Starts with retained source buffer; earlier history may be missing.",
  };
  const oldManifest = JSON.stringify(manifest);
  let changed = false;
  const groups = new Map();
  for (const raw of ledger.recent_scrobbles) {
    const r = cleanRecord(raw);
    if (!r) continue;
    const month = new Date(Date.parse(r.timestamp_iso) + 8 * 3600000)
      .toISOString()
      .slice(0, 7);
    if (!groups.has(month)) groups.set(month, []);
    groups.get(month).push(r);
  }
  let added = 0;
  for (const [month, rows] of groups) {
    const key = "plays:" + month;
    const previous = (await env.ARCHIVE.get(key, "json")) || [];
    const merged = mergeRecords(previous, rows);
    const value = JSON.stringify(merged);
    if (value !== JSON.stringify(previous)) {
      await env.ARCHIVE.put(key, value);
      changed = true;
    }
    added += merged.length - previous.length;
    manifest.months[month] = {
      count: merged.length,
      first: merged[0]?.timestamp_iso,
      last: merged.at(-1)?.timestamp_iso,
    };
  }
  if (!groups.size) throw Error("No valid timestamped records");
  const dates = Object.values(manifest.months);
  manifest.total = dates.reduce((n, m) => n + m.count, 0);
  manifest.earliest = dates.map((m) => m.first).sort()[0];
  manifest.latest = dates
    .map((m) => m.last)
    .sort()
    .at(-1);
  if (!changed && JSON.stringify(manifest) === oldManifest)
    return { ...manifest, lastAdded: 0 };
  manifest.lastSyncAt = now.toISOString();
  manifest.sourceLastRun = ledger.last_run_iso || null;
  manifest.lastAdded = added;
  await env.ARCHIVE.put("manifest:v1", JSON.stringify(manifest));
  return manifest;
}
export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      archive(env)
        .then((m) =>
          console.log(
            JSON.stringify({
              event: "archive_complete",
              total: m.total,
              added: m.lastAdded,
              lastSyncAt: m.lastSyncAt,
            }),
          ),
        )
        .catch((error) => {
          console.error("archive_failed", error.message);
          throw error;
        }),
    );
  },
  fetch() {
    return new Response("Not found", { status: 404 });
  },
};
