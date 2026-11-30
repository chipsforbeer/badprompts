// Gates + scores. Every number here is shown to the user, so keep it explainable.
import { haversine, thin, bbox, inBox, prepLine, distToPrepped } from './geo.js';

export const MODES = {
  mrt: { label: 'MRT', zh: '捷運', buffer: 500, weather: 0.5 },
  bus: { label: 'Bus', zh: '公車', buffer: 600, weather: 1.1 },
  train: { label: 'TRA train', zh: '台鐵', buffer: 800, weather: 0.5 },
  car: { label: 'Car', zh: '開車', buffer: 700, weather: 1.0 },
  taxi: { label: 'Taxi', zh: '計程車', buffer: 700, weather: 1.0 },
  scooter: { label: 'Scooter', zh: '機車', buffer: 600, weather: 1.4 },
  youbike: { label: 'YouBike', zh: 'YouBike', buffer: 400, weather: 1.4 },
  walk: { label: 'Walking', zh: '走路', buffer: 300, weather: 1.4 },
};

export const CONTEXTS = {
  work: { label: 'Work meeting', stakes: 65 },
  interview: { label: 'Job interview', stakes: 90 },
  date: { label: 'Date', stakes: 70 },
  family: { label: 'Family dinner', stakes: 50 },
  class: { label: 'Class', stakes: 35 },
  friends: { label: 'Friends', stakes: 20 },
};

// Feeds each mode needs. Metro systems are added from the route.
export function feedsFor(mode, route) {
  const weather = ['cwa_warn', 'cwa_rain', 'ncdr'];
  const roads = ['todaywork', 'tdx_city_tpe', 'tdx_city_ntpc'];
  const metro = [...(route?.systems || [])].map((s) => 'tdx_metro_' + s);
  return {
    mrt: [...metro, 'youbike', ...weather],
    bus: ['tdx_bus_tpe', 'tdx_bus_ntpc', ...roads, 'freeway', 'tpe_news', 'youbike', ...weather],
    train: ['tdx_tra', 'youbike', ...weather],
    car: [...roads, 'freeway', 'tpe_news', ...weather],
    taxi: [...roads, 'freeway', 'tpe_news', ...weather],
    scooter: [...roads, 'tpe_news', ...weather],
    youbike: ['youbike', 'todaywork', ...weather],
    walk: ['todaywork', 'youbike', ...weather],
  }[mode];
}

// Plausible delay range in minutes, before the weather factor and match strength.
export const DELAY = {
  metro_stop: [15, 60], metro_abnormal: [5, 25], tra_alert: [10, 60], bus_detour: [5, 20],
  road_accident: [10, 40], road_works_blocking: [4, 15], road_works: [1, 6], road_emergency: [5, 20],
  congestion: [3, 15], traffic_control: [5, 25], road_closure: [10, 40], road_weather: [5, 20],
  road_disaster: [15, 60], road_other: [2, 10],
  typhoon: [30, 120], rain_warning: [10, 30], thunderstorm: [5, 20], wind_warning: [3, 12], fog: [3, 10],
  cold: [0, 4], heat: [0, 4], earthquake: [5, 30], civil_alert: [2, 10],
  heavy_rain_obs: [8, 25], rain_obs: [2, 10], youbike_empty: [5, 12], youbike_full: [3, 10], city_notice: [2, 10],
  white_lie: [3, 15],
};
const WEATHER = new Set(['typhoon', 'rain_warning', 'thunderstorm', 'wind_warning', 'fog', 'cold', 'heat', 'heavy_rain_obs', 'rain_obs']);
const ROAD = new Set(['road_accident', 'road_works_blocking', 'road_works', 'road_emergency', 'congestion', 'traffic_control', 'road_closure', 'road_weather', 'road_disaster', 'road_other', 'city_notice']);
const SOFT = new Set(['rain_obs', 'youbike_empty', 'youbike_full', 'road_works', 'city_notice', 'cold', 'heat']);
const EMO = {
  typhoon: 95, earthquake: 90, road_disaster: 85, metro_stop: 82, tra_alert: 75, road_accident: 72, rain_warning: 70,
  heavy_rain_obs: 66, road_closure: 64, thunderstorm: 60, metro_abnormal: 60, road_emergency: 52, bus_detour: 50,
  traffic_control: 50, road_works_blocking: 45, wind_warning: 45, civil_alert: 45, rain_obs: 42, congestion: 40, fog: 40,
  road_weather: 55, road_other: 35, youbike_empty: 35, youbike_full: 33, city_notice: 35, road_works: 25, heat: 25, cold: 20, white_lie: 20,
};
// How easily the recipient can check it publicly (0-100).
const CHECK = {
  typhoon: 99, earthquake: 99, metro_stop: 95, tra_alert: 90, rain_warning: 90, thunderstorm: 85, metro_abnormal: 85,
  wind_warning: 80, road_closure: 75, heavy_rain_obs: 70, bus_detour: 60, city_notice: 60, rain_obs: 55, road_accident: 50,
  congestion: 45, traffic_control: 45, road_works_blocking: 40, road_works: 35, road_emergency: 40, fog: 60, cold: 70, heat: 70,
  road_weather: 50, road_disaster: 80, road_other: 30, civil_alert: 60, youbike_empty: 15, youbike_full: 15, white_lie: 5,
};
const TONE_EMO = { apologetic: 0, matter: -5, dramatic: 8, unhinged: 12 };

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const r = Math.round;

// Gate 1: does the incident touch the trip? Returns { strength 0..1, why } or { strength: 0, reject }.
function matchRoute(inc, q) {
  const mode = MODES[q.mode];
  if (inc.kind === 'youbike_ok') return { strength: 0, reject: 'station is fine' };

  if (inc.scope && inc.scope.system && inc.scope.system !== 'TRA') {
    if (q.mode !== 'mrt') return { strength: 0, reject: 'not your mode' };
    const onLine = inc.scope.lines.some((l) => q.route.lines.has(l));
    const onStation = inc.scope.stations.some((s) => q.route.stations.includes(s));
    if (onLine || onStation) return { strength: 1, why: onStation ? 'affects a station on your trip' : 'affects a line on your trip' };
    if (!inc.scope.lines.length && !inc.scope.stations.length && q.route.systems.has(inc.scope.system)) return { strength: 0.7, why: 'system-wide alert on your network' };
    return { strength: 0, reject: 'different line' };
  }
  if (inc.kind === 'tra_alert') return q.mode === 'train' ? { strength: 0.6, why: 'TRA network alert' } : { strength: 0, reject: 'not your mode' };
  if (inc.kind === 'bus_detour') {
    if (q.mode !== 'bus') return { strength: 0, reject: 'not your mode' };
    const ends = [q.from, q.to];
    const hit = inc.scope.stops.find((s) => ends.some((e) => s.includes(e) || e.includes(s)));
    return hit ? { strength: 0.6, why: `detour at stop ${hit}` } : { strength: 0, reject: 'no stop near your start or end' };
  }
  if (inc.county) {
    if (inc.kind === 'road_closure' && !['car', 'taxi', 'scooter', 'bus'].includes(q.mode)) return { strength: 0, reject: 'not your mode' };
    if (!q.route.counties.has(inc.place)) return { strength: 0, reject: `only for ${inc.place}` };
    return { strength: 0.85, why: `county-wide for ${inc.place}` };
  }
  if (inc.kind === 'city_notice') {
    const hit = q.route.stations.find((s) => inc.text.includes(s + '站') || inc.text.includes('捷運' + s));
    if (hit) return { strength: 0.6, why: `mentions ${hit}` };
    return q.mode === 'bus' ? { strength: 0.25, why: 'city-wide bus notice' } : { strength: 0, reject: 'not near your route' };
  }
  if (inc.kind.startsWith('youbike')) {
    const origin = q.origin, dest = q.dest;
    const dO = haversine(inc.coord, origin), dD = haversine(inc.coord, dest);
    if (inc.kind === 'youbike_empty' && dO <= 450) return { strength: q.mode === 'youbike' ? 1 : 0.7, why: `${r(dO)} m from your start`, dist: dO };
    if (inc.kind === 'youbike_full' && q.mode === 'youbike' && dD <= 450) return { strength: 0.8, why: `${r(dD)} m from your destination`, dist: dD };
    return { strength: 0, reject: 'not near your start' };
  }
  if (!inc.coord) return { strength: 0, reject: 'no location' };
  if (ROAD.has(inc.kind) && ['mrt', 'train'].includes(q.mode)) return { strength: 0, reject: 'road event, you were on rails' };
  const buffer = WEATHER.has(inc.kind) ? 3000 : mode.buffer;
  // Check every candidate route; an incident counts if any reasonable route passes it.
  let d = Infinity, on = null;
  const pts = inc.verts && inc.verts.length ? [inc.coord, ...inc.verts] : [inc.coord];
  for (const c of q.corridors) {
    if (!pts.some((p) => inBox(p, c.box))) continue; // cheap reject before exact distance
    let dc = distToPrepped(inc.coord, c.line);
    // A long works site may touch the route away from its centre: check its outline when the centre is near.
    if (dc < buffer * 4 && inc.verts && inc.verts.length) for (const v of inc.verts) if (inBox(v, c.box)) dc = Math.min(dc, distToPrepped(v, c.line));
    if (dc < d) { d = dc; on = c; }
  }
  if (!on || d > buffer) return { strength: 0, reject: on ? `${(d / 1000).toFixed(1)} km off your routes` : 'far from your routes', dist: on ? d : 99999 };
  // Alternatives count slightly less than the main route.
  return { strength: (1 - 0.6 * (d / buffer)) * (on.main ? 1 : 0.85), why: `${r(d)} m from ${on.label}`, dist: d, route: on.key };
}

// Gate 2: active during the trip window [now - late - 45 min, now].
function matchTime(inc, q) {
  const now = q.now, from = now - (q.late + 45) * 60e3;
  if (inc.start && inc.start > now + 15 * 60e3) return { ok: false, reject: 'starts later' };
  if (inc.end && inc.end < from) return { ok: false, reject: 'already over' };
  return { ok: true };
}

function supported(kind, strength, mode) {
  const [lo, hi] = DELAY[kind] || [1, 5];
  const f = WEATHER.has(kind) ? MODES[mode].weather : 1;
  const s = 0.5 + 0.5 * strength;
  return [r(lo * f * s), Math.max(1, r(hi * f * s))];
}

function scoreOne(items, q, history) {
  const main = items[0];
  const ranges = items.map((it) => supported(it.inc.kind, it.strength, q.mode));
  // Stacking with diminishing returns: each extra cause adds half of what it could.
  const hi = ranges.reduce((acc, [, h], i) => acc + h * (i ? 0.5 : 1), 0);
  const lo = ranges[0][0];
  const coverage = Math.min(1, hi / Math.max(1, q.late));
  const hard = items.every((it) => !SOFT.has(it.inc.kind) && it.inc.kind !== 'white_lie');
  const tier = main.inc.kind === 'white_lie' ? 'unbacked' : hard ? 'hard' : 'soft';
  const official = tier === 'hard' ? 1 : tier === 'soft' ? 0.6 : 0;
  const strength = items.reduce((a, it) => a + it.strength, 0) / items.length;
  const severity = Math.max(...items.map((it) => it.inc.severity || 0.3));
  const used = history.filter((h) => h.kind === main.inc.kind && q.now - h.at < 30 * 86400e3).length;
  const repeat = Math.min(1.75, 1 + 0.25 * used);
  const stakes = CONTEXTS[q.context].stakes;

  const believability = r(100 * (0.5 * coverage + 0.25 * strength + 0.15 * official + 0.1 * severity));
  const emotional = r(clamp(Math.max(...items.map((it) => EMO[it.inc.kind] || 30)) + (items.length > 1 ? 6 : 0) + TONE_EMO[q.tone]));
  const blowback = r(clamp(stakes * (1 - 0.6 * coverage) * (0.6 + 0.4 * (1 - strength)) * repeat));
  const checkability = r(Math.max(...items.map((it) => CHECK[it.inc.kind] || 30)));
  // Unbacked excuses always rank below anything that cites data.
  const rank = r(0.5 * believability + 0.2 * emotional + 0.3 * (100 - blowback) - (tier === 'unbacked' ? 25 : 0));

  return {
    items, tier, rank, believability, emotional, blowback, checkability,
    delay: { lo, hi: r(hi), late: q.late, coverage, shortfall: Math.max(0, q.late - r(hi)) },
    breakdown: {
      believability: `100 × (0.5 × coverage ${coverage.toFixed(2)} + 0.25 × match ${strength.toFixed(2)} + 0.15 × official ${official} + 0.1 × severity ${severity.toFixed(2)})`,
      emotional: `base ${Math.max(...items.map((it) => EMO[it.inc.kind] || 30))}${items.length > 1 ? ' + 6 stacked' : ''} + tone ${TONE_EMO[q.tone]}`,
      blowback: `stakes ${stakes} × (1 − 0.6 × coverage) × (0.6 + 0.4 × (1 − match)) × repeat ${repeat.toFixed(2)} (used ${used}× in 30 days)`,
      checkability: 'how easily the recipient can look it up',
      rank: `0.5 × believability + 0.2 × emotional + 0.3 × (100 − blowback)${tier === 'unbacked' ? ' − 25 unbacked' : ''}`,
    },
  };
}

const WHITE_LIES = [
  { id: 'wl-keys', en: 'I had to go back home for my keys', zh: '我出門後發現沒帶鑰匙，只好折回去拿' },
  { id: 'wl-exit', en: 'I took the wrong exit and walked the long way round', zh: '我走錯出口，繞了一大圈' },
  { id: 'wl-wallet', en: 'I left my wallet at home and had to turn back', zh: '我忘了帶錢包，只好回頭拿' },
];

// Main entry. `feeds` = results of loadFeed; q = { mode, from, to, route, corridor, late, context, tone, now }.
export function analyse(feeds, q, history = []) {
  const matched = [], rejected = [];
  // Thin each route and give it a search box (3 km covers the widest weather buffer).
  q = { ...q, corridors: q.corridors.map((c) => { const coords = thin(c.coords); return { ...c, coords, line: prepLine(coords), box: bbox(coords, 3000) }; }) };
  const cwaOk = feeds.some((f) => f.name === 'cwa_warn' && f.ok);
  const NCDR_DUP = new Set(['typhoon', 'rain_warning', 'wind_warning', 'fog', 'cold', 'heat']);
  for (const f of feeds) {
    for (const inc of f.incidents) {
      if (cwaOk && f.name === 'ncdr' && NCDR_DUP.has(inc.kind)) continue; // CWA has the real hazard window
      const m = matchRoute(inc, q);
      if (!m.strength) {
        // Near-misses only: close but outside the corridor, or the right network but the wrong line/county.
        const near = (m.dist !== undefined && m.dist < 2500) || /different line|only for/.test(m.reject || '');
        if (near) rejected.push({ inc, reason: m.reject, d: m.dist ?? 0 });
        continue;
      }
      const t = matchTime(inc, q);
      if (!t.ok) { rejected.push({ inc, reason: t.reject, d: m.dist ?? 0 }); continue; }
      matched.push({ inc, strength: m.strength, why: m.why, dist: m.dist, fetchedAt: f.fetchedAt });
    }
  }
  // Best few per kind, nearest first.
  matched.sort((a, b) => b.strength - a.strength);
  const perKind = new Map();
  for (const m of matched) {
    const list = perKind.get(m.inc.kind) || [];
    if (list.length < 3 && !list.some((x) => x.inc.place === m.inc.place)) list.push(m);
    perKind.set(m.inc.kind, list);
  }
  const singles = [...perKind.values()].flat().map((m) => scoreOne([m], q, history));

  // One stacked combo: best non-weather cause + best weather cause, if both exist.
  const bestCause = singles.filter((s) => !WEATHER.has(s.items[0].inc.kind)).sort((a, b) => b.rank - a.rank)[0];
  const bestWeather = singles.filter((s) => WEATHER.has(s.items[0].inc.kind)).sort((a, b) => b.rank - a.rank)[0];
  const combos = bestCause && bestWeather ? [scoreOne([bestCause.items[0], bestWeather.items[0]], q, history)] : [];

  const failed = feeds.filter((f) => !f.ok).length;
  const feedsDown = feeds.length && failed / feeds.length >= 0.5;
  // Unbacked excuses: when most feeds are down, or to top a quiet day up to at least three options.
  const need = feedsDown ? WHITE_LIES.length : Math.max(0, 3 - singles.length - combos.length);
  const lies = need
    ? WHITE_LIES.slice(0, need).map((w) => scoreOne([{ inc: { id: w.id, kind: 'white_lie', title: w.en, text: w.zh, en: w.en, zh: w.zh, severity: 0.3 }, strength: 0.3, why: 'no data needed' }], q, history))
    : [];

  const excuses = [...combos, ...singles, ...lies].sort((a, b) => b.rank - a.rank).slice(0, 8);
  return {
    excuses,
    matched: matched.length,
    // Everything on the route, one per place, strongest first: raw material for the LLM spin.
    pool: matched.filter((m, i, a) => a.findIndex((x) => x.inc.place === m.inc.place) === i).slice(0, 24),
    rejected: rejected.sort((a, b) => a.d - b.d).filter((r, i, a) => a.findIndex((x) => x.inc.place === r.inc.place && x.reason === r.reason) === i).slice(0, 40),
    feedsDown,
    quiet: !excuses.some((e) => e.tier === 'hard'),
  };
}
