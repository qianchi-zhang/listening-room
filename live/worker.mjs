import { durableStore } from "./store.mjs";
import bootstrap from "./bootstrap.mjs";
import { mergeRecords } from "../archive/worker.mjs";
import {
  aggregate,
  buildReports,
  dateKey,
  midnight,
  DAY,
} from "../scripts/report.mjs";
import { matchAppleTrack, appleMetadata } from "../scripts/apple-metadata.mjs";
const read = (store, key) => store.get(key, { type: "json", cacheTtl: 30 });
function withBootstrap(env) {
  return {
    ...env,
    REPORTS: {
      get: async (key, options) =>
        (await env.REPORTS.get(key, options)) ?? bootstrap?.[key] ?? null,
      put: (key, value) => env.REPORTS.put(key, value),
    },
  };
}
export async function readPlays(env) {
  const [manifest, ledger] = await Promise.all([
    read(env.ARCHIVE, "manifest:v1"),
    read(env.SOURCE, "ledger:v1"),
  ]);
  if (!manifest?.months) throw Error("Archive unavailable");
  if (
    !Array.isArray(ledger?.recent_scrobbles) ||
    !ledger.recent_scrobbles.length
  )
    throw Error("Source unavailable");
  const months = await Promise.all(
    Object.keys(manifest.months)
      .sort()
      .map(async (m) => {
        const rows = await read(env.ARCHIVE, `plays:${m}`);
        if (!Array.isArray(rows)) throw Error("Archive partition unavailable");
        return rows;
      }),
  );
  const rows = mergeRecords(months.flat(), ledger.recent_scrobbles);
  if (!rows.length) throw Error("No timestamped plays");
  return { rows, manifest };
}
export function makeReport(rows, manifest, metadata, now) {
  const timestamps = rows.map((r) => r.timestamp_iso).sort();
  return {
    user: "Qian03",
    generatedAt: new Date(now).toISOString(),
    timezone: "Asia/Taipei",
    source: "Cloudflare · 自动更新",
    archiveLastSync: manifest.lastSyncAt,
    retained: rows.length,
    earliest: timestamps[0],
    latest: timestamps.at(-1),
    reports: buildReports(rows, now, metadata),
    calendar: aggregate(
      rows,
      midnight(dateKey(Date.parse(timestamps[0]))),
      midnight(dateKey(now)) + DAY,
    ).daily,
    artwork: Object.fromEntries(
      Object.entries(metadata).filter(([, m]) => m.url),
    ),
  };
}
export async function enrich(rows, state, now, fetcher = fetch) {
  const metadata = { ...state.metadata },
    attempts = { ...state.attempts };
  const missing = [
    ...new Map(rows.map((r) => [r.catalog_id || r.track_id, r])).entries(),
  ].filter(
    ([id]) =>
      id && !metadata[id]?.url && now - (attempts[id] || 0) > 6 * 3600000,
  );
  const numeric = missing.filter(([id]) => /^\d+$/.test(id)).slice(0, 40);
  if (numeric.length) {
    const response = await fetcher(
      `https://itunes.apple.com/lookup?id=${numeric.map(([id]) => id).join(",")}&country=cn`,
      { signal: AbortSignal.timeout(10000) },
    );
    if (response.ok) {
      for (const item of (await response.json()).results || [])
        if (item.trackId) metadata[item.trackId] = appleMetadata(item);
      for (const [id] of numeric) attempts[id] = now;
    }
  }
  for (const [id, row] of missing
    .filter(([id]) => !/^\d+$/.test(id))
    .slice(0, 2)) {
    for (const country of ["cn", "tw"]) {
      const q = new URLSearchParams({
        term: `${row.artist} ${row.track}`,
        country,
        entity: "song",
        limit: "50",
      });
      const response = await fetcher(`https://itunes.apple.com/search?${q}`, {
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) continue;
      const item = matchAppleTrack(row, (await response.json()).results || []);
      if (item) {
        metadata[id] = appleMetadata(item);
        break;
      }
    }
    attempts[id] = now;
  }
  return { metadata, attempts };
}
export async function refresh(env, now = Date.now(), options = {}) {
  const [{ rows, manifest }, stored, previous] = await Promise.all([
    readPlays(env),
    read(env.REPORTS, "metadata:v1"),
    read(env.REPORTS, "snapshot:v1"),
  ]);
  if (previous?.report?.retained > rows.length)
    throw Error("Incomplete archive read; keeping previous report");
  let state = stored || { metadata: {}, attempts: {} };
  if (options.enrich) {
    try {
      const next = await enrich(rows, state, now);
      if (JSON.stringify(next) !== JSON.stringify(state))
        await env.REPORTS.put("metadata:v1", JSON.stringify(next));
      state = next;
    } catch {
      console.warn("Metadata lookup unavailable; retaining cached artwork");
    }
  }
  const fingerprint = JSON.stringify([dateKey(now), rows, state.metadata]);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(fingerprint),
  );
  const revision = Array.from(new Uint8Array(digest), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
  if (previous?.revision === revision) return previous.report;
  const report = makeReport(rows, manifest, state.metadata, now);
  await env.REPORTS.put("snapshot:v1", JSON.stringify({ revision, report }));
  return report;
}
export async function respond(request, env) {
  const path = new URL(request.url).pathname;
  if (path !== "/report.json")
    return new Response("Not found", { status: 404 });
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  };
  if (request.method === "OPTIONS")
    return new Response(null, {
      status: 204,
      headers: {
        ...headers,
        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
      },
    });
  if (!["GET", "HEAD"].includes(request.method))
    return new Response("Method not allowed", {
      status: 405,
      headers: { Allow: "GET, HEAD, OPTIONS" },
    });
  try {
    const snapshot = await read(env.REPORTS, "snapshot:v1");
    if (!snapshot?.report) throw Error("Not ready");
    return new Response(
      request.method === "HEAD" ? null : JSON.stringify(snapshot.report),
      { headers },
    );
  } catch {
    return new Response(
      JSON.stringify({ error: "Report temporarily unavailable" }),
      { status: 503, headers },
    );
  }
}
export class ReportCache {
  constructor(state, env) {
    this.state = state;
    this.env = withBootstrap({ ...env, REPORTS: durableStore(state.storage) });
    this.running = null;
    this.lastAttempt = 0;
  }
  update(now = Date.now()) {
    if (this.running) return this.running;
    this.lastAttempt = Date.now();
    this.running = refresh(this.env, now, { enrich: true })
      .then(async (report) => {
        await this.state.storage.put("checkedAt", Date.now());
        return report;
      })
      .finally(() => {
        this.running = null;
      });
    return this.running;
  }
  async fetch(request) {
    if (
      new URL(request.url).pathname === "/internal-refresh" &&
      request.method === "POST"
    ) {
      const report = await this.update();
      return Response.json({
        total: report.retained,
        generatedAt: report.generatedAt,
      });
    }
    const checked = (await this.state.storage.get("checkedAt")) || 0;
    if (
      Date.now() - checked >= 1800000 &&
      Date.now() - this.lastAttempt >= 60000
    )
      this.state.waitUntil(
        this.update().catch((e) =>
          console.error("report_refresh_failed", e.message),
        ),
      );
    return respond(request, this.env);
  }
}
function cache(env) {
  return env.REPORT_CACHE.get(env.REPORT_CACHE.idFromName("reports"));
}
export default {
  fetch(request, env) {
    if (new URL(request.url).pathname !== "/report.json")
      return new Response("Not found", { status: 404 });
    return cache(env).fetch(request);
  },
  scheduled(event, env, ctx) {
    ctx.waitUntil(
      cache(env)
        .fetch("https://internal/internal-refresh", { method: "POST" })
        .then(async (r) => {
          if (!r.ok) throw Error("Report refresh failed");
          console.log("report_ready", await r.text());
        }),
    );
  },
};
