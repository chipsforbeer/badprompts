// GET /alibye/api/route?from=lon,lat&to=lon,lat&mode=car|taxi|scooter|bus|youbike|walk
// Real road routes with alternatives. Chain: Valhalla (FOSSGIS) -> OSRM (FOSSGIS) -> 502 (client falls back
// to the MRT corridor). FOSSGIS rules: <= 1 request/s, identifying User-Agent, OSM attribution, cache results.
import { cached } from '../lib/cache.js';

const UA = 'Alibye/0.1 (+https://badprompts.pages.dev/alibye/; contact: https://github.com/chipsforbeer/alibye/issues)';
const COSTING = { car: 'auto', taxi: 'auto', scooter: 'motor_scooter', bus: 'bus', youbike: 'bicycle', walk: 'pedestrian' };
const OSRM_PROFILE = { car: 'car', taxi: 'car', scooter: 'car', bus: 'car', youbike: 'bike', walk: 'foot' };
const CORS = { 'access-control-allow-origin': '*' };

// Per-isolate politeness: at most one upstream routing call per 1.1 s.
let last = 0;
async function polite() {
  const wait = last + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, Math.min(wait, 1500)));
  last = Date.now();
}

// Valhalla encodes shapes as polyline6.
function decode(str, precision = 6) {
  const f = 10 ** precision, out = [];
  let i = 0, lat = 0, lon = 0;
  while (i < str.length) {
    for (const k of [0, 1]) {
      let b, shift = 0, res = 0;
      do { b = str.charCodeAt(i++) - 63; res |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const d = res & 1 ? ~(res >> 1) : res >> 1;
      if (k === 0) lat += d; else lon += d;
    }
    out.push([lon / f, lat / f]);
  }
  return out;
}

// The few longest named roads, skipping bare route numbers like "3".
function via(named) {
  return Object.entries(named).filter(([n]) => !/^[\d\s.-]+$/.test(n)).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n);
}

async function valhalla(env, from, to, mode) {
  await polite();
  const res = await fetch((env.VALHALLA_URL || 'https://valhalla1.openstreetmap.de') + '/route', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': UA },
    body: JSON.stringify({
      locations: [{ lon: from[0], lat: from[1] }, { lon: to[0], lat: to[1] }],
      costing: COSTING[mode], alternates: 2, units: 'kilometers', language: 'zh-TW', directions_type: 'maneuvers',
    }),
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) throw new Error(`valhalla ${res.status}`);
  const j = await res.json();
  const trips = [j.trip, ...(j.alternates || []).map((a) => a.trip)].filter(Boolean);
  return trips.map((t) => {
    const leg = t.legs[0], named = {};
    for (const m of leg.maneuvers) for (const n of m.street_names || []) named[n] = (named[n] || 0) + m.length;
    return { coords: decode(leg.shape), km: +t.summary.length.toFixed(1), min: Math.round(t.summary.time / 60), via: via(named) };
  });
}

async function osrm(env, from, to, mode) {
  await polite();
  const base = env.OSRM_URL || 'https://routing.openstreetmap.de';
  const url = `${base}/routed-${OSRM_PROFILE[mode]}/route/v1/driving/${from.join(',')};${to.join(',')}?alternatives=2&overview=full&geometries=geojson&steps=true`;
  const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`osrm ${res.status}`);
  const j = await res.json();
  if (j.code !== 'Ok') throw new Error(`osrm ${j.code}`);
  return j.routes.map((r) => {
    const named = {};
    for (const s of r.legs[0].steps || []) if (s.name) named[s.name] = (named[s.name] || 0) + s.distance / 1000;
    return { coords: r.geometry.coordinates, km: +(r.distance / 1000).toFixed(1), min: Math.round(r.duration / 60), via: via(named) };
  });
}

const pt = (s) => {
  const [lon, lat] = String(s || '').split(',').map(Number);
  return lon > 119 && lon < 123 && lat > 21 && lat < 26.5 ? [+lon.toFixed(5), +lat.toFixed(5)] : null;
};

export async function onRequestGet({ request, env }) {
  const u = new URL(request.url);
  const from = pt(u.searchParams.get('from')), to = pt(u.searchParams.get('to')), mode = u.searchParams.get('mode');
  if (!from || !to || !COSTING[mode]) return Response.json({ error: 'bad request' }, { status: 400, headers: CORS });

  const errors = [];
  for (const [provider, fn] of [['Valhalla', valhalla], ['OSRM', osrm]]) {
    try {
      // Stations are fixed points, so the same trip repeats often: keep routes for a day.
      const r = await cached(env, `route-${provider}-${mode}-${from}-${to}`, 86400, async () => JSON.stringify(await fn(env, from, to, mode)), 86400 * 3);
      const routes = JSON.parse(r.body);
      if (!routes.length) throw new Error('no route');
      return Response.json({
        provider, mode, approx: provider === 'OSRM' && mode === 'scooter', routes,
        attribution: 'Routes © OpenStreetMap contributors, via FOSSGIS ' + provider,
      }, { headers: { ...CORS, 'cache-control': 'public, max-age=3600' } });
    } catch (e) {
      errors.push(`${provider}: ${e.message || e}`);
    }
  }
  return Response.json({ error: errors.join('; ') }, { status: 502, headers: CORS });
}
