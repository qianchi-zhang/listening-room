import { matchAppleTrack, appleMetadata } from "./apple-metadata.mjs";
import fs from "node:fs/promises";
import os from "node:os";
import { aggregate, dateKey, midnight, DAY, buildReports } from "./report.mjs";
// Read-only Cloudflare KV access. Credentials are never included in the output.
const credentialPath =
  process.env.ASCROBBLE_CREDENTIALS ||
  `${os.homedir()}/Library/Application Support/aScrobble/credentials.json`;
const c = JSON.parse(await fs.readFile(credentialPath, "utf8"));
const o = JSON.parse(c["cloudflare-oauth"] || "null");
if (!o?.access_token || o.expires_at < Date.now() / 1000)
  throw Error("Cloudflare 登录已过期，请在 aScrobble 中刷新登录后重试。");
const config = JSON.parse(await fs.readFile(".private/archive.json", "utf8"));
const namespace = process.env.CF_ARCHIVE_NAMESPACE || config.archiveNamespace;
async function read(key) {
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(c["cloudflare-account-id"])}/storage/kv/namespaces/${namespace}/values/${encodeURIComponent(key)}`,
    {
      headers: { Authorization: `Bearer ${o.access_token}` },
      signal: AbortSignal.timeout(20000),
    },
  );
  if (!response.ok) throw Error(`Cloudflare KV HTTP ${response.status}`);
  return response.json();
}
const manifest = await read("manifest:v1");
const rows = [];
for (const month of Object.keys(manifest.months).sort())
  rows.push(...(await read("plays:" + month)));
const metadataPath = ".private/apple-metadata.json";
let metadata = {};
try {
  metadata = JSON.parse(await fs.readFile(metadataPath, "utf8"));
} catch {}
const missing = [
  ...new Set(
    rows.map((r) => r.catalog_id || r.track_id).filter((x) => /^\d+$/.test(x)),
  ),
].filter((id) => !metadata[id]);
if (!process.env.SKIP_ARTWORK)
  for (let i = 0; i < missing.length; i += 40) {
    try {
      const response = await fetch(
        `https://itunes.apple.com/lookup?id=${missing.slice(i, i + 40).join(",")}&country=cn`,
        { signal: AbortSignal.timeout(15000) },
      );
      if (response.ok)
        for (const item of (await response.json()).results || [])
          if (item.trackId)
            metadata[item.trackId] = {
              genre: item.primaryGenreName,
              releaseDate: item.releaseDate,
              durationMs: item.trackTimeMillis,
              url: item.artworkUrl100?.replace("100x100bb", "600x600bb"),
              link: item.collectionViewUrl || item.trackViewUrl,
            };
    } catch {
      console.log(
        "Apple metadata batch unavailable; retaining existing metadata.",
      );
    }
    await new Promise((r) => setTimeout(r, 3100));
  }
// Library IDs (i.…), and catalog IDs missing from this storefront, need a verified name lookup.
if (!process.env.SKIP_ARTWORK) {
  const unresolved = new Map(
    rows
      .filter((r) => !metadata[r.catalog_id || r.track_id]?.url)
      .map((r) => [r.catalog_id || r.track_id, r]),
  );
  for (const [id, row] of unresolved) {
    if (!id || !row.artist || !row.track) continue;
    for (const country of ["cn", "tw"]) {
      try {
        const query = new URLSearchParams({
          term: `${row.artist} ${row.track}`,
          country,
          entity: "song",
          limit: "50",
        });
        const response = await fetch(
          `https://itunes.apple.com/search?${query}`,
          { signal: AbortSignal.timeout(12000) },
        );
        if (!response.ok) continue;
        const item = matchAppleTrack(
          row,
          (await response.json()).results || [],
        );
        if (item) {
          metadata[id] = appleMetadata(item);
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 3100));
    }
    await new Promise((r) => setTimeout(r, 3100));
  }
}
await fs.writeFile(metadataPath, JSON.stringify(metadata));
const reports = buildReports(rows, Date.now(), metadata);
const artwork = {};
// Reuse already resolved Apple artwork. Do not infer artist portraits from album covers.
try {
  Object.assign(
    artwork,
    JSON.parse(await fs.readFile("public/data/report.json", "utf8")).artwork ||
      {},
  );
} catch {}
Object.assign(
  artwork,
  Object.fromEntries(Object.entries(metadata).filter(([, m]) => m.url)),
);
const ids = [
  ...new Set(
    reports
      .flatMap((r) => [...r.albums.slice(0, 5), ...r.tracks.slice(0, 5)])
      .map((r) => r.appleId)
      .filter((x) => /^\d+$/.test(x)),
  ),
]
  .filter((id) => !artwork[id])
  .slice(0, process.env.SKIP_ARTWORK ? 0 : 45);
for (const id of ids) {
  try {
    const r = await fetch(
      `https://itunes.apple.com/lookup?id=${id}&country=cn`,
      { signal: AbortSignal.timeout(8000) },
    );
    if (r.ok) {
      const j = await r.json();
      const item = j.results?.find((x) => x.artworkUrl100);
      if (item)
        artwork[id] = {
          url: item.artworkUrl100.replace("100x100bb", "600x600bb"),
          link: item.collectionViewUrl || item.trackViewUrl,
        };
    }
  } catch {}
  await new Promise((r) => setTimeout(r, 3100));
}
const timestamps = rows.map((r) => r.timestamp_iso).sort();
const data = {
  user: "Qian03",
  generatedAt: new Date().toISOString(),
  timezone: "Asia/Taipei",
  source: "Cloudflare · 私有长期档案",
  archiveLastSync: manifest.lastSyncAt,
  retained: rows.length,
  earliest: timestamps[0],
  latest: timestamps.at(-1),
  reports,
  calendar: aggregate(
    rows,
    midnight(dateKey(Date.parse(timestamps[0]))),
    midnight(dateKey(Date.now())) + DAY,
  ).daily,
  artwork,
};
await fs.writeFile("public/data/report.json", JSON.stringify(data));
console.log(
  `Generated ${reports.length} reports from ${rows.length} retained records. No credentials or raw ledger exported.`,
);
