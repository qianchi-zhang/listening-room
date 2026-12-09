import fs from "node:fs/promises";
import os from "node:os";
export async function cloudflare() {
  const path =
    process.env.ASCROBBLE_CREDENTIALS ||
    `${os.homedir()}/Library/Application Support/aScrobble/credentials.json`;
  const credentials = JSON.parse(await fs.readFile(path, "utf8"));
  let auth = JSON.parse(credentials["cloudflare-oauth"]);
  if (auth.expires_at < Date.now() / 1000 + 60) {
    const response = await fetch("https://dash.cloudflare.com/oauth2/token", {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: auth.refresh_token,
        client_id: "54d11594-84e4-41aa-b438-e81b8fa78ee7",
      }),
    });
    if (!response.ok)
      throw Error(`Cloudflare session refresh HTTP ${response.status}`);
    const next = await response.json();
    auth = {
      ...auth,
      ...next,
      expires_at: Math.floor(Date.now() / 1000) + (next.expires_in || 14400),
    };
    // Re-read to avoid overwriting unrelated settings updated by the desktop app.
    const latest = JSON.parse(await fs.readFile(path, "utf8"));
    latest["cloudflare-oauth"] = JSON.stringify(auth);
    await fs.writeFile(path, JSON.stringify(latest), { mode: 0o600 });
  }
  const base = `https://api.cloudflare.com/client/v4/accounts/${credentials["cloudflare-account-id"]}`;
  async function api(path, options = {}) {
    const response = await fetch(base + path, {
      ...options,
      headers: {
        Authorization: `Bearer ${auth.access_token}`,
        ...options.headers,
      },
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) {
      let reason = "";
      try {
        const body = await response.json();
        reason = (body.errors || []).map((e) => e.message).join("; ");
      } catch {}
      throw Error(`Cloudflare HTTP ${response.status}: ${reason}`);
    }
    const json = await response.json();
    if (json.success === false) throw Error("Cloudflare rejected request");
    return json.result ?? json;
  }
  function kv(namespace, readOnly = false) {
    return {
      async get(key) {
        const response = await fetch(
          `${base}/storage/kv/namespaces/${namespace}/values/${encodeURIComponent(key)}`,
          {
            headers: { Authorization: `Bearer ${auth.access_token}` },
            signal: AbortSignal.timeout(30000),
          },
        );
        if (response.status === 404) return null;
        if (!response.ok) throw Error(`KV read HTTP ${response.status}`);
        return response.json();
      },
      async put(key, value) {
        if (readOnly) throw Error("Read-only namespace");
        return api(
          `/storage/kv/namespaces/${namespace}/values/${encodeURIComponent(key)}`,
          {
            method: "PUT",
            headers: { "Content-Type": "text/plain" },
            body: value,
          },
        );
      },
    };
  }
  return { api, kv };
}
