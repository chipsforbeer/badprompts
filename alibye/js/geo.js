// Geometry helpers. All distances in metres, coordinates as [lon, lat] (WGS84).

const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;

export function haversine(a, b) {
  const dLat = rad(b[1] - a[1]);
  const dLon = rad(b[0] - a[0]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// Local equirectangular projection around Taipei; good to ~0.1% over 50 km.
const LAT0 = rad(25.05);
const xy = (p) => [rad(p[0]) * Math.cos(LAT0) * R, rad(p[1]) * R];

function segDist(p, a, b) {
  const [px, py] = xy(p), [ax, ay] = xy(a), [bx, by] = xy(b);
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Shortest distance from point p to a polyline (array of [lon, lat]).
export function distToLine(p, line) {
  if (line.length === 1) return haversine(p, line[0]);
  let best = Infinity;
  for (let i = 1; i < line.length; i++) best = Math.min(best, segDist(p, line[i - 1], line[i]));
  return best;
}

// "POINT(121.5 25.0)" -> [121.5, 25.0]
export function wktPoint(s) {
  const m = /POINT\s*\(\s*([\d.+-]+)\s+([\d.+-]+)\s*\)/i.exec(s || '');
  return m ? [Number(m[1]), Number(m[2])] : null;
}

// TWD97 TM2 (EPSG:3826, central meridian 121E) -> WGS84 [lon, lat]. GRS80 ~= WGS84 at this scale.
export function twd97ToWgs84(x, y) {
  const a = 6378137, f = 1 / 298.257222101, k0 = 0.9999, lon0 = rad(121), x0 = 250000;
  const e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const mu = y / k0 / (a * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 ** 3) / 256));
  const p1 = mu + (1.5 * e1 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu)
    + ((21 * e1 * e1) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu)
    + ((151 * e1 ** 3) / 96) * Math.sin(6 * mu)
    + ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const C1 = ep2 * Math.cos(p1) ** 2, T1 = Math.tan(p1) ** 2;
  const N1 = a / Math.sqrt(1 - e2 * Math.sin(p1) ** 2);
  const R1 = (a * (1 - e2)) / (1 - e2 * Math.sin(p1) ** 2) ** 1.5;
  const D = (x - x0) / (N1 * k0);
  const lat = p1 - ((N1 * Math.tan(p1)) / R1) * (D * D / 2
    - ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4) / 24
    + ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6) / 720);
  const lon = lon0 + (D - ((1 + 2 * T1 + C1) * D ** 3) / 6
    + ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5) / 120) / Math.cos(p1);
  return [(lon * 180) / Math.PI, (lat * 180) / Math.PI];
}

export const mapLink = (p) => `https://www.google.com/maps/search/?api=1&query=${p[1].toFixed(6)},${p[0].toFixed(6)}`;
