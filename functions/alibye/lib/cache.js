// Snapshot cache for upstream feeds.
// Order of preference: KV (env.ALIBYE_KV, if bound) -> Cache API -> per-isolate memory.
// Values are stored raw (strings), so the Function never has to parse big feeds.

const mem = new Map();
const CACHE_HOST = 'https://alibye-cache.internal/';

async function readStore(env, key) {
  try {
    if (env.ALIBYE_KV) return await env.ALIBYE_KV.get(key, 'json');
    if (typeof caches !== 'undefined' && caches.default) {
      const res = await caches.default.match(CACHE_HOST + encodeURIComponent(key));
      if (res) return await res.json();
    }
  } catch (_) { /* storage is best-effort */ }
  return null;
}

async function writeStore(env, key, rec, keepSec) {
  try {
    if (env.ALIBYE_KV) return await env.ALIBYE_KV.put(key, JSON.stringify(rec), { expirationTtl: Math.max(60, keepSec) });
    if (typeof caches !== 'undefined' && caches.default) {
      await caches.default.put(CACHE_HOST + encodeURIComponent(key), new Response(JSON.stringify(rec), {
        headers: { 'content-type': 'application/json', 'cache-control': `max-age=${keepSec}` },
      }));
    }
  } catch (_) { /* storage is best-effort */ }
}

// Returns { body, at, state: 'fresh' | 'cached' | 'stale', error? }.
// `fetcher` must resolve to a string. Stale data is served for up to `keepSec` if the upstream fails.
export async function cached(env, key, ttlSec, fetcher, keepSec = 6 * 3600) {
  const now = Date.now();
  let hit = mem.get(key) || (await readStore(env, key));
  if (hit && now - hit.at < ttlSec * 1000) {
    mem.set(key, hit);
    return { ...hit, state: 'cached' };
  }
  try {
    const body = await fetcher();
    const rec = { body, at: now };
    mem.set(key, rec);
    await writeStore(env, key, rec, keepSec);
    return { ...rec, state: 'fresh' };
  } catch (e) {
    if (hit && now - hit.at < keepSec * 1000) return { ...hit, state: 'stale', error: String(e.message || e) };
    throw e;
  }
}

// Small JSON counters / values (TDX token, daily budget).
export async function getValue(env, key) {
  const m = mem.get(key);
  if (m) return m;
  const v = await readStore(env, key);
  if (v) mem.set(key, v);
  return v;
}

export async function setValue(env, key, value, keepSec) {
  mem.set(key, value);
  await writeStore(env, key, value, keepSec);
}
