import fs from "node:fs/promises";
import os from "node:os";
import { archive } from "../archive/worker.mjs";
const c = JSON.parse(
  await fs.readFile(
    process.env.ASCROBBLE_CREDENTIALS ||
      `${os.homedir()}/Library/Application Support/aScrobble/credentials.json`,
    "utf8",
  ),
);
const o = JSON.parse(c["cloudflare-oauth"]);
if (o.expires_at < Date.now() / 1000)
  throw Error("Refresh aScrobble Cloudflare login first");
const base = `https://api.cloudflare.com/client/v4/accounts/${c["cloudflare-account-id"]}`;
async function api(path, options = {}) {
  const r = await fetch(base + path, {
    ...options,
    headers: { Authorization: `Bearer ${o.access_token}`, ...options.headers },
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw Error(`Cloudflare ${r.status}: ${path.split("/").at(-1)}`);
  const j = await r.json();
  if (j.success === false) throw Error("Cloudflare API rejected request");
  return j.result ?? j;
}
let cfg;
try {
  cfg = JSON.parse(await fs.readFile(".private/archive.json", "utf8"));
} catch {
  const source = process.env.CF_KV_NAMESPACE;
  if (!source) throw Error("Set CF_KV_NAMESPACE to existing source namespace");
  const namespaces = await api("/storage/kv/namespaces?per_page=100");
  const title = "listening-room-archive";
  const found = namespaces.find((n) => n.title === title);
  const ns =
    found ||
    (await api("/storage/kv/namespaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    }));
  cfg = {
    sourceNamespace: source,
    archiveNamespace: ns.id,
    worker: "listening-room-archive",
  };
  await fs.mkdir(".private", { recursive: true });
  await fs.writeFile(".private/archive.json", JSON.stringify(cfg), {
    mode: 0o600,
  });
}
function kv(id, readOnly = false) {
  return {
    async get(key) {
      const r = await fetch(
        `${base}/storage/kv/namespaces/${id}/values/${encodeURIComponent(key)}`,
        {
          headers: { Authorization: `Bearer ${o.access_token}` },
          signal: AbortSignal.timeout(30000),
        },
      );
      if (r.status === 404) return null;
      if (!r.ok) throw Error(`KV read HTTP ${r.status}`);
      return r.json();
    },
    async put(key, value) {
      if (readOnly) throw Error("Source is read-only");
      return api(
        `/storage/kv/namespaces/${id}/values/${encodeURIComponent(key)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "text/plain" },
          body: value,
        },
      );
    },
  };
}
const initial = await archive({
  SOURCE: kv(cfg.sourceNamespace, true),
  ARCHIVE: kv(cfg.archiveNamespace),
});
console.log(
  JSON.stringify({
    initialArchive: initial.total,
    earliest: initial.earliest,
    latest: initial.latest,
  }),
);
const form = new FormData();
form.append(
  "metadata",
  new Blob(
    [
      JSON.stringify({
        main_module: "worker.mjs",
        compatibility_date: "2026-10-01",
        bindings: [
          {
            type: "kv_namespace",
            name: "SOURCE",
            namespace_id: cfg.sourceNamespace,
          },
          {
            type: "kv_namespace",
            name: "ARCHIVE",
            namespace_id: cfg.archiveNamespace,
          },
        ],
        observability: { enabled: true },
      }),
    ],
    { type: "application/json" },
  ),
  "metadata.json",
);
form.append(
  "worker.mjs",
  new Blob([await fs.readFile("archive/worker.mjs", "utf8")], {
    type: "application/javascript+module",
  }),
  "worker.mjs",
);
await api(`/workers/scripts/${cfg.worker}`, { method: "PUT", body: form });
await api(`/workers/scripts/${cfg.worker}/subdomain`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ enabled: false, previews_enabled: false }),
});
await api(`/workers/scripts/${cfg.worker}/schedules`, {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify([{ cron: "*/10 * * * *" }]),
});
console.log(
  JSON.stringify({
    worker: cfg.worker,
    schedules: await api(`/workers/scripts/${cfg.worker}/schedules`),
    archiveIsPrivate: true,
  }),
);
