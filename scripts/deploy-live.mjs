import fs from "node:fs/promises";
import { cloudflare } from "./cloudflare.mjs";
import { refresh } from "../live/worker.mjs";
const { api, kv } = await cloudflare();
const cfg = JSON.parse(await fs.readFile(".private/archive.json", "utf8"));
let live;
try {
  live = JSON.parse(await fs.readFile(".private/live.json", "utf8"));
} catch {
  live = { worker: "listening-room-reports" };
}
if (!live.namespace) {
  const namespaces = await api("/storage/kv/namespaces?per_page=100");
  const found =
    namespaces.find((x) => x.title === "listening-room-reports") ||
    (await api("/storage/kv/namespaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "listening-room-reports" }),
    }));
  live.namespace = found.id;
  await fs.writeFile(".private/live.json", JSON.stringify(live), {
    mode: 0o600,
  });
}
const env = {
  SOURCE: kv(cfg.sourceNamespace, true),
  ARCHIVE: kv(cfg.archiveNamespace, true),
  REPORTS: kv(live.namespace),
};
const old = (await env.REPORTS.get("metadata:v1")) || {
  metadata: {},
  attempts: {},
};
const metadata = JSON.parse(
  await fs.readFile(".private/apple-metadata.json", "utf8"),
);
const fallback = JSON.parse(
  await fs.readFile("public/data/report.json", "utf8"),
);
const bootstrap = {
  "metadata:v1": {
    ...old,
    metadata: { ...fallback.artwork, ...metadata, ...old.metadata },
  },
};
const bootstrapStore = {
  async get(key) {
    return bootstrap[key] ?? null;
  },
  async put(key, value) {
    bootstrap[key] = JSON.parse(value);
  },
};
const report = await refresh({ ...env, REPORTS: bootstrapStore });
bootstrap["snapshot:v1"].revision = "bootstrap";
await fs.writeFile(
  ".private/report-bootstrap.mjs",
  "export default " + JSON.stringify(bootstrap) + ";\n",
);
// A fresh static snapshot remains available if the live service is unreachable.
await fs.writeFile("public/data/report.json", JSON.stringify(report));
const files = [
  "live/bootstrap.mjs",
  "live/worker.mjs",
  "archive/worker.mjs",
  "scripts/report.mjs",
  "scripts/apple-metadata.mjs",
];
const form = new FormData();
form.append(
  "metadata",
  new Blob(
    [
      JSON.stringify({
        main_module: "live/worker.mjs",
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
          {
            type: "kv_namespace",
            name: "REPORTS",
            namespace_id: live.namespace,
          },
        ],
        observability: { enabled: true },
      }),
    ],
    { type: "application/json" },
  ),
  "metadata.json",
);
for (const name of files)
  form.append(
    name,
    new Blob(
      [
        await fs.readFile(
          name === "live/bootstrap.mjs"
            ? ".private/report-bootstrap.mjs"
            : name,
          "utf8",
        ),
      ],
      { type: "application/javascript+module" },
    ),
    name,
  );
await api(`/workers/scripts/${live.worker}`, { method: "PUT", body: form });
await api(`/workers/scripts/${live.worker}/subdomain`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ enabled: true, previews_enabled: false }),
});
await api(`/workers/scripts/${live.worker}/schedules`, {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify([{ cron: "*/30 * * * *" }]),
});
const { subdomain } = await api("/workers/subdomain");
const endpoint = `https://${live.worker}.${subdomain}.workers.dev/report.json`;
await fs.writeFile(
  "public/data/live.json",
  JSON.stringify({ endpoint, pollIntervalMs: 1800000 }),
);
console.log(
  JSON.stringify({
    endpoint,
    retained: report.retained,
    latest: report.latest,
    schedule: "every 30 minutes",
  }),
);
