// GET /alibye/api/cctv?u=<camera url>  ->  one live JPEG frame from a public traffic camera.
// Only Freeway Bureau MJPEG streams and Highway Bureau /snapshot URLs are allowed (no open proxy).
// Frames are not stored: cached for 60 s at the edge so a busy camera is fetched at most once a minute.
import { getValue, setValue } from '../lib/cache.js';

const UA = 'Alibye/0.1 (+https://badprompts.pages.dev/alibye/; contact: https://github.com/chipsforbeer/alibye/issues)';
const CORS = { 'access-control-allow-origin': '*' };
const FWY = /^https:\/\/cctv[a-z0-9]{1,3}\.freeway\.gov\.tw\/abs2mjpg\/bmjpg\?camera=\d{1,6}$/;
const HWY = /^https:\/\/cctv-ss\d{2}\.thb\.gov\.tw(?::443)?\/[A-Za-z0-9+\-_.]{1,40}\/snapshot$/;
const MAX = 400_000;
const IP_HOURLY_CAP = 120;

const fail = (msg, status = 502) => Response.json({ error: msg }, { status, headers: CORS });

// Read a multipart MJPEG stream until the first complete JPEG, then hang up.
async function firstFrame(res) {
  const reader = res.body.getReader();
  let buf = new Uint8Array(0);
  try {
    while (buf.length < MAX) {
      const { value, done } = await reader.read();
      if (done) break;
      const next = new Uint8Array(buf.length + value.length);
      next.set(buf); next.set(value, buf.length); buf = next;
      const s = findMarker(buf, 0xd8, 0);
      if (s < 0) continue;
      const e = findMarker(buf, 0xd9, s + 2);
      if (e > 0) return buf.slice(s, e + 2);
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  throw new Error('no frame');
}
function findMarker(b, second, from) {
  for (let i = b.indexOf(0xff, from); i >= 0 && i < b.length - 1; i = b.indexOf(0xff, i + 1)) if (b[i + 1] === second) return i;
  return -1;
}

export async function onRequestGet({ request, env }) {
  const u = new URL(request.url).searchParams.get('u') || '';
  const kind = FWY.test(u) ? 'mjpeg' : HWY.test(u) ? 'jpeg' : null;
  if (!kind) return fail('camera not allowed', 400);

  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const ckey = new Request('https://alibye-cctv.internal/' + encodeURIComponent(u));
  const hit = cache && (await cache.match(ckey));
  if (hit) return new Response(hit.body, { headers: { ...Object.fromEntries(hit.headers), 'x-alibye-state': 'cached' } });

  const ip = request.headers.get('cf-connecting-ip') || 'local';
  const k = `cctv-ip-${ip}-${new Date().toISOString().slice(0, 13)}`;
  const n = ((await getValue(env, k)) || { n: 0 }).n;
  if (n >= IP_HOURLY_CAP) return fail('slow down', 429);
  await setValue(env, k, { n: n + 1 }, 3600);

  try {
    const res = await fetch(u, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`camera ${res.status}`);
    let jpg;
    if (kind === 'jpeg') {
      if (!/image\/jpeg/i.test(res.headers.get('content-type') || '')) throw new Error('not a jpeg');
      jpg = new Uint8Array(await res.arrayBuffer());
      if (jpg.length > MAX) throw new Error('too large');
    } else {
      jpg = await firstFrame(res);
    }
    if (jpg[0] !== 0xff || jpg[1] !== 0xd8) throw new Error('not a jpeg');
    const out = new Response(jpg, {
      headers: { ...CORS, 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=60', 'x-alibye-taken-at': new Date().toISOString() },
    });
    if (cache) await cache.put(ckey, out.clone()).catch(() => {});
    return out;
  } catch (e) {
    return fail(String(e.message || e).slice(0, 80));
  }
}
