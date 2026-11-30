// Traffic cameras near the facts an excuse cites. Freeway + Highway cameras give a live still ("Exhibit A");
// Taipei and New Taipei city cameras only stream video, so they get a link to the official live player.
import { haversine, thin, prepLine, distToPrepped } from './geo.js';

const SOURCES = {
  cctv_fwy: { agency: '交通部高速公路局', snap: true },
  cctv_hwy: { agency: '交通部公路局', snap: true },
  cctv_tpe: { agency: '臺北市交通管制工程處', snap: false },
  cctv_ntpc: { agency: '新北市政府交通局', snap: false },
};
const DIR = { N: '北向', S: '南向', E: '東向', W: '西向', 0: '', 1: '', 2: '' };
const FACT_SNAP_M = 400, FACT_LIVE_M = 250, ROUTE_M = 80;

let index = null;
export async function loadCameras() {
  if (index) return index;
  const lists = await Promise.all(Object.keys(SOURCES).map(async (name) => {
    try {
      const r = await fetch('./api/feed/' + name, { signal: AbortSignal.timeout(12000) });
      if (!r.ok) return [];
      const j = await r.json();
      return (j.CCTVs || []).map((c) => toCam(name, c)).filter(Boolean);
    } catch { return []; }
  }));
  index = lists.flat();
  return index;
}

function toCam(src, c) {
  if (!Number.isFinite(c.PositionLon) || !c.VideoStreamURL) return null;
  const dir = DIR[c.RoadDirection] ?? '';
  let label, snap = null;
  if (src === 'cctv_fwy') {
    label = `${c.RoadName || '國道'}${dir ? ' ' + dir : ''}${c.LocationMile ? ' ' + c.LocationMile : ''}`;
    snap = c.VideoStreamURL;
  } else if (src === 'cctv_hwy') {
    label = c.SurveillanceDescription || `${c.RoadName || ''} ${dir}`.trim();
    snap = c.VideoImageURL || c.VideoStreamURL + '/snapshot';
  } else {
    label = c.SurveillanceDescription || `${c.RoadName || ''}${dir}`;
  }
  return { id: c.CCTVID, src, agency: SOURCES[src].agency, coord: [c.PositionLon, c.PositionLat], label: String(label).slice(0, 60), snap, live: c.VideoStreamURL };
}

// Direction mentioned in a fact (國道三號南向 …), so a southbound jam gets a southbound camera.
const dirOf = (t) => (String(t).match(/[北南東西]向/) || [])[0] || '';

function nearest(cams, p, maxM, wantSnap, dir = '') {
  let best = null, bd = maxM, bScore = Infinity;
  for (const c of cams) {
    if (wantSnap && !c.snap) continue;
    if (Math.abs(c.coord[1] - p[1]) > 0.01 || Math.abs(c.coord[0] - p[0]) > 0.011) continue; // ~1 km pre-filter
    const d = haversine(c.coord, p);
    if (d > maxM) continue;
    const score = d + (dir && c.label.includes('向') && !c.label.includes(dir) ? 300 : 0); // prefer same direction
    if (score < bScore) { bScore = score; bd = d; best = c; }
  }
  return best ? { cam: best, dist: Math.round(bd) } : null;
}

// One exhibit per excuse: a camera at a cited fact if possible, else a camera right on the route.
export function makeExhibits(excuses, refs, cams, routeCoords) {
  const line = routeCoords?.length > 1 ? prepLine(thin(routeCoords)) : null;
  const onRoute = line ? cams.filter((c) => c.snap && distToPrepped(c.coord, line) <= ROUTE_M) : [];
  const used = new Set();
  return excuses.map((e) => {
    const facts = e.cites.map((id) => refs[Number(id.slice(1)) - 1]).filter((x) => x?.coord);
    for (const wantSnap of [true, false]) {
      for (const f of facts) {
        const hit = nearest(cams, f.coord, wantSnap ? FACT_SNAP_M : FACT_LIVE_M, wantSnap, dirOf(`${f.place} ${f.title}`));
        if (hit && !used.has(hit.cam.id)) { used.add(hit.cam.id); return { ...hit, fact: f, kind: wantSnap ? 'snap' : 'live' }; }
      }
    }
    // Fallback: the on-route camera closest to whatever the excuse is about.
    const anchor = facts[0]?.coord || routeCoords?.[Math.floor((routeCoords.length - 1) / 2)];
    if (!anchor) return null;
    const pick = onRoute.filter((c) => !used.has(c.id)).map((c) => ({ cam: c, dist: Math.round(haversine(c.coord, anchor)) })).sort((a, b) => a.dist - b.dist)[0];
    if (!pick) return null;
    used.add(pick.cam.id);
    return { ...pick, fact: null, kind: 'route' };
  });
}

export const snapUrl = (cam) => './api/cctv?u=' + encodeURIComponent(cam.snap);
