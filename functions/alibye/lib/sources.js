// Upstream feed registry and fetchers. Keys come from Pages secrets:
// TDX_CLIENT_ID, TDX_CLIENT_SECRET, CWA_AUTH_KEY.
import { getValue, setValue } from './cache.js';

export const TDX_DAILY_CAP = 130; // free plan is ~150 calls/day; keep headroom
const TIMEOUT = 9000;
const TDX = 'https://tdx.transportdata.tw/api/basic';
const CWA = 'https://opendata.cwa.gov.tw/api/v1/rest/datastore/';

function cctv(base, extra) {
  const box = 'PositionLon ge 121.28 and PositionLon le 121.95 and PositionLat ge 24.85 and PositionLat le 25.30';
  return `${base}?$format=JSON&$select=${encodeURIComponent('CCTVID,VideoStreamURL,PositionLon,PositionLat,' + extra)}&$filter=${encodeURIComponent(box)}`;
}

// ttl = seconds a snapshot is considered fresh.
export const FEEDS = {
  todaywork: { ttl: 600, kind: 'open', url: 'https://tpnco.blob.core.windows.net/blobfs/Todaywork.json' },
  freeway: { ttl: 120, kind: 'open', url: 'https://tisvcloud.freeway.gov.tw/history/motc20/LiveEvents.xml' },
  ncdr: { ttl: 180, kind: 'open', url: 'https://alerts.ncdr.nat.gov.tw/JSONAtomFeed.ashx' },
  cwa_warn: { ttl: 600, kind: 'cwa', path: 'W-C0033-001?format=JSON&locationName=' + encodeURIComponent('臺北市,新北市') },
  cwa_rain: { ttl: 600, kind: 'cwa', path: 'O-A0002-001?format=JSON&GeoInfo=Coordinates,CountyName,TownName&RainfallElement=Past10Min,Past1hr,Past3hr' },
  // Taipei city works duplicate `todaywork`; keep only congestion / control / accidents.
  tdx_city_tpe: { ttl: 1200, kind: 'tdx', path: '/v1/Traffic/RoadEvent/LiveEvent/City/Taipei?$format=JSON&$filter=' + encodeURIComponent('EventType ne 2') },
  tdx_city_ntpc: { ttl: 1800, kind: 'tdx', path: '/v1/Traffic/RoadEvent/LiveEvent/City/NewTaipei?$format=JSON' },
  tdx_metro_TRTC: { ttl: 900, kind: 'tdx', path: '/v2/Rail/Metro/Alert/TRTC?$format=JSON' },
  tdx_metro_NTMC: { ttl: 900, kind: 'tdx', path: '/v2/Rail/Metro/Alert/NTMC?$format=JSON' },
  tdx_metro_NTDLRT: { ttl: 1800, kind: 'tdx', path: '/v2/Rail/Metro/Alert/NTDLRT?$format=JSON' },
  tdx_metro_TYMC: { ttl: 1800, kind: 'tdx', path: '/v2/Rail/Metro/Alert/TYMC?$format=JSON' },
  tdx_bus_tpe: { ttl: 1800, kind: 'tdx', path: '/v2/Bus/Alert/City/Taipei?$format=JSON' },
  tdx_bus_ntpc: { ttl: 1800, kind: 'tdx', path: '/v2/Bus/Alert/City/NewTaipei?$format=JSON' },
  tdx_tra: { ttl: 1200, kind: 'tdx', path: '/v3/Rail/TRA/Alert?$format=JSON' },
  // Traffic cameras, metro area only, slimmed: one TDX call per source per day.
  cctv_fwy: { ttl: 86400, keep: 7 * 86400, kind: 'tdx', path: cctv('/v2/Road/Traffic/CCTV/Freeway', 'RoadName,RoadDirection,LocationMile') },
  cctv_hwy: { ttl: 86400, keep: 7 * 86400, kind: 'tdx', path: cctv('/v2/Road/Traffic/CCTV/Highway', 'RoadName,RoadDirection,VideoImageURL,SurveillanceDescription') },
  cctv_tpe: { ttl: 86400, keep: 7 * 86400, kind: 'tdx', path: cctv('/v2/Road/Traffic/CCTV/City/Taipei', 'RoadName,RoadDirection') },
  cctv_ntpc: { ttl: 86400, keep: 7 * 86400, kind: 'tdx', path: cctv('/v2/Road/Traffic/CCTV/City/NewTaipei', 'SurveillanceDescription') },
};

async function get(url, headers = {}) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(`upstream ${res.status}`);
  return await res.text();
}

function today() {
  return new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10); // Taipei date
}

export async function tdxBudget(env) {
  const v = await getValue(env, 'tdx-budget-' + today());
  return { used: v ? v.n : 0, cap: TDX_DAILY_CAP };
}

async function spendTdx(env) {
  const key = 'tdx-budget-' + today();
  const v = (await getValue(env, key)) || { n: 0 };
  if (v.n >= TDX_DAILY_CAP) throw new Error('TDX daily budget reached');
  await setValue(env, key, { n: v.n + 1 }, 2 * 86400);
}

async function tdxToken(env) {
  const t = await getValue(env, 'tdx-token');
  if (t && t.exp > Date.now() + 600e3) return t.token;
  if (!env.TDX_CLIENT_ID || !env.TDX_CLIENT_SECRET) throw new Error('TDX key not configured');
  const res = await fetch('https://tdx.transportdata.tw/auth/realms/TDXConnect/protocol/openid-connect/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: env.TDX_CLIENT_ID, client_secret: env.TDX_CLIENT_SECRET }),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!res.ok) throw new Error(`TDX auth ${res.status}`);
  const j = await res.json();
  const exp = Date.now() + (j.expires_in - 3600) * 1000; // refresh an hour early
  await setValue(env, 'tdx-token', { token: j.access_token, exp }, j.expires_in);
  return j.access_token;
}

export async function fetchFeed(env, name) {
  const f = FEEDS[name];
  if (f.kind === 'open') return get(f.url);
  if (f.kind === 'cwa') {
    if (!env.CWA_AUTH_KEY) throw new Error('CWA key not configured');
    return get(CWA + f.path, { Authorization: env.CWA_AUTH_KEY });
  }
  await spendTdx(env);
  const token = await tdxToken(env);
  return get(TDX + f.path, { Authorization: 'Bearer ' + token, 'Accept-Encoding': 'gzip' });
}
