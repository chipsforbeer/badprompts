// GET /alibye/api/feed/:name — cached, key-holding proxy for one upstream feed.
// Returns the upstream body untouched; freshness travels in X-Alibye-* headers.
import { cached } from '../../lib/cache.js';
import { FEEDS, fetchFeed, tdxBudget } from '../../lib/sources.js';

const CORS = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'x-alibye-fetched-at, x-alibye-state, x-alibye-error' };

export async function onRequestGet({ params, env }) {
  const name = String(params.name || '');

  if (name === 'status') {
    const b = await tdxBudget(env);
    return Response.json({ tdx: b, feeds: Object.keys(FEEDS) }, { headers: { ...CORS, 'cache-control': 'no-store' } });
  }

  const feed = FEEDS[name];
  if (!feed) return Response.json({ error: 'unknown feed' }, { status: 404, headers: CORS });

  try {
    const r = await cached(env, 'feed-' + name, feed.ttl, () => fetchFeed(env, name), feed.keep);
    const type = name === 'freeway' ? 'application/xml; charset=utf-8' : 'application/json; charset=utf-8';
    return new Response(r.body, {
      headers: {
        ...CORS,
        'content-type': type,
        'cache-control': `public, max-age=${name.startsWith('cctv_') ? 3600 : 60}`,
        'x-alibye-fetched-at': new Date(r.at).toISOString(),
        'x-alibye-state': r.state,
        ...(r.error ? { 'x-alibye-error': r.error.slice(0, 120) } : {}),
      },
    });
  } catch (e) {
    return Response.json({ error: String(e.message || e).slice(0, 200) }, { status: 502, headers: CORS });
  }
}
