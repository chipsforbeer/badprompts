// Feed loading + parsing into one incident shape:
// { id, feed, agency, kind, title, text, place, coord, verts, scope, county, start, end,
//   severity (0..1), url, urlLabel, extra }
// Times are epoch ms. Parsers never read personal fields (Todaywork contractor names/phones).
import { twd97ToWgs84, wktPoint } from './geo.js';

const API = './api/feed/';
const DIRECT = {
  youbike: 'https://tcgbusfs.blob.core.windows.net/dotapp/youbike/v2/youbike_immediate.json',
  tpe_news: 'https://tcgbusfs.blob.core.windows.net/dotapp/news.json',
};

export const FEED_INFO = {
  todaywork: { label: 'Taipei active road works', agency: '臺北市政府工務局', dataset: 'https://data.gov.tw/dataset/145614' },
  freeway: { label: 'Freeway live events', agency: '交通部高速公路局', dataset: 'https://1968.freeway.gov.tw/' },
  ncdr: { label: 'Civil alerts (CAP)', agency: '國家災害防救科技中心', dataset: 'https://alerts.ncdr.nat.gov.tw/' },
  cwa_warn: { label: 'Weather warnings', agency: '交通部中央氣象署', dataset: 'https://www.cwa.gov.tw/V8/C/P/Warning/FIFOWS.html' },
  cwa_rain: { label: 'Rainfall stations', agency: '交通部中央氣象署', dataset: 'https://opendata.cwa.gov.tw/dataset/observation/O-A0002-001' },
  tdx_city_tpe: { label: 'Taipei road events', agency: '臺北市政府交通局 via TDX', dataset: 'https://tdx.transportdata.tw/' },
  tdx_city_ntpc: { label: 'New Taipei road works', agency: '新北市政府 via TDX', dataset: 'https://tdx.transportdata.tw/' },
  tdx_metro_TRTC: { label: 'Taipei Metro alerts', agency: '臺北大眾捷運 via TDX', dataset: 'https://tdx.transportdata.tw/alertInfo' },
  tdx_metro_NTMC: { label: 'Circular line alerts', agency: '新北大眾捷運 via TDX', dataset: 'https://tdx.transportdata.tw/alertInfo' },
  tdx_metro_NTDLRT: { label: 'Danhai LRT alerts', agency: '新北大眾捷運 via TDX', dataset: 'https://tdx.transportdata.tw/alertInfo' },
  tdx_metro_TYMC: { label: 'Airport MRT alerts', agency: '桃園大眾捷運 via TDX', dataset: 'https://tdx.transportdata.tw/alertInfo' },
  tdx_bus_tpe: { label: 'Taipei bus alerts', agency: '臺北市公共運輸處 via TDX', dataset: 'https://tdx.transportdata.tw/alertInfo' },
  tdx_bus_ntpc: { label: 'New Taipei bus alerts', agency: '新北市政府交通局 via TDX', dataset: 'https://tdx.transportdata.tw/alertInfo' },
  tdx_tra: { label: 'TRA alerts', agency: '國營臺灣鐵路 via TDX', dataset: 'https://tdx.transportdata.tw/alertInfo' },
  youbike: { label: 'YouBike 2.0 live', agency: '臺北市政府交通局', dataset: 'https://data.gov.tw/dataset/137993' },
  tpe_news: { label: 'Taipei traffic notices', agency: '臺北市政府交通局', dataset: 'https://data.gov.tw/dataset/128476' },
};

const T = (s) => (s ? Date.parse(s) : null);
const json = (text) => JSON.parse(text.replace(/^﻿/, ''));
const short = (s, n = 28) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// "115/11/30" (ROC) -> end of that Taipei day
function rocDayEnd(s) {
  const m = /^(\d{2,3})\/(\d{1,2})\/(\d{1,2})/.exec(s || '');
  if (!m) return null;
  return Date.parse(`${Number(m[1]) + 1911}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}T23:59:59+08:00`);
}
// "2026/12/1 下午 11:00:00" -> epoch
function zhDate(s) {
  const m = /(\d{4})\/(\d{1,2})\/(\d{1,2})\s*(上午|下午)?\s*(\d{1,2}):(\d{2}):(\d{2})/.exec(s || '');
  if (!m) return null;
  let h = Number(m[5]) % 12;
  if (m[4] === '下午') h += 12;
  if (!m[4]) h = Number(m[5]);
  const p = (x) => String(x).padStart(2, '0');
  return Date.parse(`${m[1]}-${p(m[2])}-${p(m[3])}T${p(h)}:${m[6]}:${m[7]}+08:00`);
}
// "2026-12-01 02:00:00" local Taipei
const localTime = (s) => (s ? Date.parse(s.replace(' ', 'T') + '+08:00') : null);

function flattenTwd(positions, max = 60) {
  const out = [];
  const walk = (a) => {
    if (typeof a[0] === 'number') out.push(a);
    else a.forEach(walk);
  };
  try { walk(positions || []); } catch (_) { return []; }
  const step = Math.max(1, Math.ceil(out.length / max));
  return out.filter((_, i) => i % step === 0).map(([x, y]) => twd97ToWgs84(x, y));
}

function wktVerts(s, max = 60) {
  const nums = String(s || '').match(/-?\d+\.\d+\s+-?\d+\.\d+/g) || [];
  const step = Math.max(1, Math.ceil(nums.length / max));
  return nums.filter((_, i) => i % step === 0).map((p) => p.split(/\s+/).map(Number));
}

const ROAD_KIND = { 1: 'road_accident', 2: 'road_works', 3: 'congestion', 4: 'traffic_control', 5: 'road_weather', 6: 'road_disaster', 7: 'traffic_control' };

const PARSERS = {
  todaywork(text) {
    const out = [];
    for (const f of json(text).features || []) {
      const p = f.properties || {};
      const x = Number(p.X), y = Number(p.Y);
      if (!x || !y) continue;
      if (/測試/.test(`${p.Addr}${p.NPurp}${p.App_Name}`)) continue; // the feed contains test entries
      const blocking = p.IsBlock === '是';
      const kind = p.AppMode === '4' ? 'road_emergency' : blocking ? 'road_works_blocking' : 'road_works';
      out.push({
        id: 'tw-' + p.Ac_no + '-' + p.sno,
        kind,
        title: p.NPurp || '道路施工',
        text: `${p.C_Name || ''}區 ${p.Addr || ''}`.trim(),
        place: short(String(p.Addr || '').split(/[（(:：；;]/)[0].replace(/^(.{2,}?)\1/, '$1'), 22),
        coord: twd97ToWgs84(x, y),
        verts: flattenTwd(p.Positions),
        start: null,
        end: rocDayEnd(p.Ce_Da),
        severity: blocking ? 0.6 : 0.3,
        extra: { hours: p.Co_Ti || '', agencyName: p.App_Name || '' },
      });
    }
    return out;
  },

  freeway(text) {
    const out = [];
    const tag = (b, t) => { const m = new RegExp(`<${t}>([^<]*)</${t}>`).exec(b); return m ? m[1].trim() : ''; };
    for (const b of text.match(/<LiveEvent>[\s\S]*?<\/LiveEvent>/g) || []) {
      const type = Number(tag(b, 'EventType'));
      const lanes = tag(b, 'BlockedLanes');
      let kind = ROAD_KIND[type] || 'road_other';
      if (kind === 'road_works' && lanes) kind = 'road_works_blocking';
      const road = tag(b, 'Road'), dir = tag(b, 'Direction');
      out.push({
        id: 'fw-' + tag(b, 'EventID'),
        kind,
        title: tag(b, 'EventTitle'),
        text: tag(b, 'Description'),
        place: `${road}${dir}${tag(b, 'SectionStart') ? ` ${tag(b, 'SectionStart')}–${tag(b, 'SectionEnd')}` : ''}`,
        coord: wktPoint(tag(b, 'Positions')),
        start: T(tag(b, 'EffectiveTime')),
        end: T(tag(b, 'ExpireTime')),
        severity: Math.min(1, 0.4 + 0.2 * (Number(tag(b, 'Severity')) || 0) + (lanes ? 0.2 : 0)),
        extra: { lanes },
      });
    }
    return out;
  },

  ncdr(text) {
    const KIND = [
      [/颱風/, 'typhoon'], [/降雨|大雨|豪雨/, 'rain_warning'], [/雷雨/, 'thunderstorm'], [/強風/, 'wind_warning'],
      [/濃霧/, 'fog'], [/低溫/, 'cold'], [/高溫/, 'heat'], [/地震/, 'earthquake'], [/道路封閉/, 'road_closure'],
      [/淹水|土石流|河川|水庫/, 'civil_alert'],
    ];
    const seen = new Map();
    for (const e of json(text).entry || []) {
      if (e.msgType === 'Cancel') continue;
      const summary = (e.summary && e.summary['#text']) || '';
      if (!/臺北|台北|新北|北北基|北部/.test(summary + e.title)) continue;
      const cat = (e.category && e.category['@term']) || e.title;
      const kind = (KIND.find(([re]) => re.test(cat + e.title)) || [null, 'civil_alert'])[1];
      const updated = T(e.updated);
      const prev = seen.get(cat);
      if (prev && prev.updated >= updated) continue;
      seen.set(cat, {
        id: 'ncdr-' + e.id,
        kind,
        title: e.title,
        text: summary,
        place: /臺北|台北/.test(summary) ? '臺北市' : '新北市',
        county: true,
        start: zhDate(e.effective) || updated,
        end: zhDate(e.expires),
        severity: kind === 'typhoon' ? 1 : 0.6,
        url: e.link && e.link['@href'],
        urlLabel: 'CAP alert file',
        agencyOverride: e.author && e.author.name,
        updated,
      });
    }
    return [...seen.values()];
  },

  cwa_warn(text) {
    const PAGE = { 陸上強風: 'W25', 豪雨: 'W26', 大雨: 'W26', 大豪雨: 'W26', 超大豪雨: 'W26', 濃霧: 'W27', 低溫: 'W28', 高溫: 'W29' };
    const KIND = { 颱風: 'typhoon', 陸上強風: 'wind_warning', 濃霧: 'fog', 低溫: 'cold', 高溫: 'heat' };
    const out = [];
    for (const loc of json(text).records.location || []) {
      for (const h of loc.hazardConditions.hazards || []) {
        const ph = h.info.phenomena;
        out.push({
          id: `cwa-${loc.locationName}-${ph}-${h.validTime.startTime}`,
          kind: KIND[ph] || (/雨/.test(ph) ? 'rain_warning' : 'civil_alert'),
          title: `${ph}${h.info.significance}`,
          text: `${loc.locationName} ${ph}${h.info.significance}`,
          place: loc.locationName,
          county: true,
          start: localTime(h.validTime.startTime),
          end: localTime(h.validTime.endTime),
          severity: /颱風|豪雨/.test(ph) ? 0.9 : 0.6,
          url: ph === '颱風' ? 'https://www.cwa.gov.tw/V8/C/P/Typhoon/TY_NEWS.html' : `https://www.cwa.gov.tw/V8/C/P/Warning/${PAGE[ph] || 'FIFOWS'}.html`,
          urlLabel: 'CWA warning page',
          extra: { phenomena: ph },
        });
      }
    }
    return out;
  },

  cwa_rain(text) {
    const out = [];
    const num = (x) => { const v = Number(x && x.Precipitation); return v >= 0 ? v : 0; };
    for (const s of json(text).records.Station || []) {
      const g = s.GeoInfo || {};
      if (!/臺北市|新北市/.test(g.CountyName || '')) continue;
      const w = (g.Coordinates || []).find((c) => c.CoordinateName === 'WGS84');
      if (!w) continue;
      const r = s.RainfallElement || {};
      const h1 = num(r.Past1hr), m10 = num(r.Past10Min);
      if (h1 < 0.5 && m10 < 0.5) continue;
      out.push({
        id: 'rain-' + s.StationId,
        kind: h1 >= 10 ? 'heavy_rain_obs' : 'rain_obs',
        title: `${s.StationName} 雨量站`,
        text: `${g.TownName || ''} ${s.StationName}: ${h1} mm past hour, ${m10} mm past 10 min`,
        place: `${g.TownName || ''}${s.StationName}`,
        coord: [Number(w.StationLongitude), Number(w.StationLatitude)],
        start: T(s.ObsTime && s.ObsTime.DateTime) - 3600e3,
        end: T(s.ObsTime && s.ObsTime.DateTime) + 1800e3,
        severity: Math.min(1, h1 / 30),
        extra: { mm1h: h1, mm10: m10 },
      });
    }
    return out;
  },

  tdx_city(text, name) {
    const out = [];
    const seen = new Set();
    for (const e of json(text).LiveEvents || []) {
      if (seen.has(e.EventID)) continue; // TDX repeats events
      seen.add(e.EventID);
      let kind = ROAD_KIND[e.EventType] || 'road_other';
      if (kind === 'road_works' && /阻斷|封閉/.test(JSON.stringify(e.Impact || ''))) kind = 'road_works_blocking';
      const loc = e.Location || {};
      const place = (loc.Address && `${loc.Address.Town || ''}${loc.Address.Road || ''}`) || loc.Other || e.EventTitle;
      out.push({
        id: name + '-' + e.EventID,
        kind,
        title: e.EventTitle,
        text: e.Description || e.EventTitle,
        place: short(String(place).replace(/^動態控制壅塞_/, ''), 26),
        // Police-radio (警廣) notices carry a placeholder point at Taipei Main Station, whatever the text says.
        coord: /警廣/.test(e.Source || '') ? null : wktPoint(e.Positions),
        verts: e.Geometry ? wktVerts(e.Geometry) : null,
        start: T(e.EffectiveTime),
        end: T(e.ExpireTime),
        severity: kind === 'road_accident' ? 0.8 : kind === 'congestion' ? 0.5 : 0.4,
      });
    }
    return out;
  },

  tdx_metro(text, name, stations) {
    const sys = name.replace('tdx_metro_', '');
    const out = [];
    for (const a of json(text).Alerts || []) {
      if (a.Status === 1) continue; // "正常營運" is an alert too
      const sc = a.Scope || {};
      const lines = [...(sc.Lines || []), ...(sc.LineSections || [])].map((l) => `${sys}:${l.LineID}`);
      const st = (sc.Stations || []).map((s) => stations[`${sys}:${s.StationID}`]?.zh).filter(Boolean);
      out.push({
        id: `${name}-${a.AlertID}`,
        kind: a.Status === 0 ? 'metro_stop' : 'metro_abnormal',
        title: a.Title,
        text: a.Description || a.Title,
        place: st[0] || lines[0] || sys,
        scope: { system: sys, lines, stations: st },
        start: T(a.StartTime) || T(a.PublishTime),
        end: T(a.EndTime),
        severity: a.Status === 0 ? 1 : 0.6,
        url: a.AlertURL || 'https://tdx.transportdata.tw/alertInfo',
        urlLabel: a.AlertURL ? 'Operator notice' : 'TDX live alerts',
        extra: { lineNames: lines.map((l) => l.split(':')[1]) },
      });
    }
    return out;
  },

  tdx_bus(text, name) {
    const out = [];
    const list = Array.isArray(json(text)) ? json(text) : json(text).Alerts || [];
    for (const a of list) {
      if (a.Status === 1) continue;
      const stops = [...new Set(((a.Scope || {}).Stops || []).map((s) => s.StopName && s.StopName.Zh_tw).filter(Boolean))];
      const routes = [...new Set(((a.Scope || {}).Routes || []).map((r) => r.RouteName && r.RouteName.Zh_tw).filter(Boolean))];
      out.push({
        id: `${name}-${a.AlertID}`,
        kind: 'bus_detour',
        title: a.Title,
        text: a.Description || a.Title,
        place: routes.length ? `${routes.slice(0, 3).join('/')}路` : short(a.Title, 20),
        scope: { stops, routes },
        start: T(a.StartTime) || T(a.PublishTime),
        end: T(a.EndTime),
        severity: 0.5,
        url: a.AlertURL || FEED_INFO[name].dataset,
        urlLabel: a.AlertURL ? 'Operator notice' : 'TDX live alerts',
      });
    }
    return out;
  },

  tdx_tra(text) {
    return (json(text).Alerts || []).filter((a) => a.Status !== 1).map((a, i) => ({
      id: 'tra-' + (a.AlertID || i),
      kind: 'tra_alert',
      title: a.Title,
      text: a.Description || a.Title,
      place: '台鐵',
      scope: { system: 'TRA' },
      start: T(a.StartTime) || T(a.PublishTime) || T(a.UpdateTime),
      end: T(a.EndTime),
      severity: a.Status === 0 ? 1 : 0.6,
      url: a.AlertURL || 'https://tdx.transportdata.tw/alertInfo',
      urlLabel: 'TRA notice',
    }));
  },

  youbike(text) {
    return json(text).filter((s) => s.act === '1').map((s) => ({
      id: 'yb-' + s.sno,
      kind: s.available_rent_bikes === 0 ? 'youbike_empty' : s.available_return_bikes === 0 ? 'youbike_full' : 'youbike_ok',
      title: s.sna.replace(/^YouBike2\.0_/, ''),
      text: `${s.sna.replace(/^YouBike2\.0_/, '')}: ${s.available_rent_bikes} bikes, ${s.available_return_bikes} free docks`,
      place: s.sna.replace(/^YouBike2\.0_/, ''),
      coord: [s.longitude, s.latitude],
      start: T(s.mday.replace(' ', 'T') + '+08:00') - 600e3,
      end: T(s.mday.replace(' ', 'T') + '+08:00') + 1800e3,
      severity: 0.3,
      extra: { bikes: s.available_rent_bikes, docks: s.available_return_bikes, area: s.sarea },
    }));
  },

  tpe_news(text) {
    return (json(text).News || []).map((n, i) => ({
      id: 'news-' + i + '-' + n.starttime,
      kind: 'city_notice',
      title: n.chtmessage,
      text: n.content || n.chtmessage,
      place: short(n.chtmessage, 24),
      start: localTime(String(n.starttime).replace('T', ' ')),
      end: localTime(String(n.endtime).replace('T', ' ')),
      severity: 0.4,
      url: n.url,
      urlLabel: 'Taipei DOT notice',
    }));
  },
};

function parserFor(name) {
  if (name.startsWith('tdx_city_')) return PARSERS.tdx_city;
  if (name.startsWith('tdx_metro_')) return PARSERS.tdx_metro;
  if (name.startsWith('tdx_bus_')) return PARSERS.tdx_bus;
  return PARSERS[name];
}

// Parse a raw body (also used by tests with fixtures).
export function parseFeed(name, text, stations = {}) {
  const info = FEED_INFO[name];
  return parserFor(name)(text, name, stations).map((inc) => ({
    ...inc,
    feed: name,
    agency: inc.agencyOverride || info.agency,
    url: inc.url || info.dataset,
    urlLabel: inc.urlLabel || 'Dataset',
  }));
}

// Fetch + parse one feed. Never throws: failures come back as { ok: false }.
export async function loadFeed(name, stations) {
  const t0 = performance.now();
  try {
    const res = await fetch(DIRECT[name] || API + name, { signal: AbortSignal.timeout(12000) });
    if (!res.ok) throw new Error((await res.text()).slice(0, 120) || `HTTP ${res.status}`);
    const text = await res.text();
    const incidents = parseFeed(name, text, stations);
    const fetchedAt = Date.parse(res.headers.get('x-alibye-fetched-at') || '') || Date.now();
    return { name, ok: true, state: res.headers.get('x-alibye-state') || 'live', fetchedAt, ms: Math.round(performance.now() - t0), incidents };
  } catch (e) {
    return { name, ok: false, error: String(e.message || e), ms: Math.round(performance.now() - t0), incidents: [] };
  }
}
