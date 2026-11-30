import { haversine } from './geo.js';
import { buildNetwork, findPath } from './route.js';
import { FEED_INFO, loadFeed } from './feeds.js';
import { MODES, CONTEXTS, analyse, feedsFor } from './score.js';
import { initMap } from './map.js';
import { buildFacts, fetchSpin, renderSpin, renderSpinLoading } from './spin.js';
import { loadCameras, makeExhibits } from './cctv.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ABSURD = { mild: 'Mild', wild: 'Wild', cosmic: 'Cosmic' };
const TONE_FOR = { mild: 'dramatic', wild: 'unhinged', cosmic: 'unhinged' }; // feeds the emotional score that orders the facts
const LANGS = { zh: '中文', en: 'English', both: 'Both' };
const HKEY = 'alibye_history', LKEY = 'alibye_last';

let net, stationData, mapApi = null;
const mapReady = () => mapApi || null;
const history = () => { try { return JSON.parse(localStorage.getItem(HKEY)) || []; } catch { return []; } };
const remember = (kind) => {
  const h = history(); h.push({ kind, at: Date.now() });
  localStorage.setItem(HKEY, JSON.stringify(h.slice(-60)));
};

// ---------- clock + budget ----------
function tick() {
  $('#clock').textContent = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Taipei' }) + ' TPE';
}
setInterval(tick, 1000); tick();
async function refreshBudget() {
  try {
    const r = await fetch('./api/feed/status', { signal: AbortSignal.timeout(6000) });
    const j = await r.json();
    $('#budget').textContent = `TDX ${j.tdx.used}/${j.tdx.cap}`;
  } catch { $('#budget').textContent = 'TDX offline'; }
}

// ---------- form ----------
function chips(el, name, options, value) {
  el.innerHTML = Object.entries(options).map(([k, v]) =>
    `<label class="chip"><input type="radio" name="${name}" value="${k}" ${k === value ? 'checked' : ''}><span>${esc(v)}</span></label>`).join('');
}
const val = (name) => document.querySelector(`input[name=${name}]:checked`)?.value;

function resolveStation(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  const first = t.split(/\s+/)[0];
  if (net.nodes.has(first)) return first;
  const lower = t.toLowerCase();
  for (const n of net.nodes.values()) if (n.en.toLowerCase() === lower || t.includes(n.zh)) return n.zh;
  for (const n of net.nodes.values()) if (n.en.toLowerCase().startsWith(lower)) return n.zh;
  return null;
}

async function init() {
  stationData = await (await fetch('./data/stations.json')).json();
  net = buildNetwork(stationData);
  $('#stations').innerHTML = [...net.nodes.values()].sort((a, b) => a.en.localeCompare(b.en))
    .map((n) => `<option value="${esc(n.zh)} ${esc(n.en)}"></option>`).join('');

  const last = (() => { try { return JSON.parse(localStorage.getItem(LKEY)) || {}; } catch { return {}; } })();
  chips($('#mode'), 'mode', Object.fromEntries(Object.entries(MODES).map(([k, m]) => [k, m.label])), last.mode || 'mrt');
  chips($('#context'), 'context', Object.fromEntries(Object.entries(CONTEXTS).map(([k, c]) => [k, c.label])), last.context || 'work');
  chips($('#tone'), 'absurd', ABSURD, last.absurd || 'wild');
  chips($('#lang'), 'lang', LANGS, last.lang || 'both');
  const label = (zh) => (net.nodes.has(zh) ? `${zh} ${net.nodes.get(zh).en}` : '');
  $('#from').value = label(last.from || '');
  $('#to').value = label(last.to || '');
  if (last.late) { $('#late').value = last.late; $('#late-out').textContent = last.late; }

  $('#late').addEventListener('input', (e) => { $('#late-out').textContent = e.target.value; });
  $('#swap').addEventListener('click', () => { const a = $('#from').value; $('#from').value = $('#to').value; $('#to').value = a; });
  $('#locate').addEventListener('click', locate);
  $('#form').addEventListener('submit', (e) => { e.preventDefault(); run(); });
  $('#spin').addEventListener('fact', (ev) => { if (ev.detail.coord) mapReady()?.focus([ev.detail.coord]); });
  $('#spin').addEventListener('copied', (ev) => { (ev.detail || []).forEach(remember); toast('Copied. Every highlighted bit is real.'); });
  refreshBudget();
  // The map library is ~1 MB: load it after the form is usable.
  (window.requestIdleCallback || setTimeout)(() => initMap($('#map')).then((m) => { mapApi = m; }).catch(() => { $('#map-status').textContent = 'Map unavailable'; }));
}

function locate() {
  if (!navigator.geolocation) return toast('Location not available');
  $('#locate').textContent = '◎ Locating…';
  navigator.geolocation.getCurrentPosition((pos) => {
    const here = [pos.coords.longitude, pos.coords.latitude];
    let best = null, bestD = Infinity;
    for (const n of net.nodes.values()) { const d = haversine(here, n.coord); if (d < bestD) { bestD = d; best = n; } }
    $('#from').value = `${best.zh} ${best.en}`;
    $('#locate').textContent = `◎ Nearest: ${best.en} (${Math.round(bestD)} m). Your position stays on this device.`;
  }, () => { $('#locate').textContent = '◎ Use nearest station to me'; toast('Location permission denied'); }, { timeout: 10000 });
}

// ---------- pipeline log ----------
let t0 = 0;
function log(html, cls = '') {
  const el = $('#log');
  const t = ((performance.now() - t0) / 1000).toFixed(3).padStart(6, '0');
  el.insertAdjacentHTML('beforeend', `\n<span class="${cls}">[${t}] ${html}</span>`);
  el.scrollTop = el.scrollHeight;
}
const ago = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : `${m} min ago`; };

// ---------- run ----------
async function run() {
  const from = resolveStation($('#from').value), to = resolveStation($('#to').value);
  if (!from || !to) return toast('Pick both stations from the list');
  if (from === to) return toast('From and To are the same station');
  const q = { from, to, mode: val('mode'), context: val('context'), absurd: val('absurd'), tone: TONE_FOR[val('absurd')], lang: val('lang'), late: Number($('#late').value), now: Date.now() };
  localStorage.setItem(LKEY, JSON.stringify({ ...q, now: undefined }));

  $('#run').disabled = true; $('#run').textContent = 'Analysing…';
  $('#summary').innerHTML = $('#spin').innerHTML = $('#audit').innerHTML = '';
  $('#log').innerHTML = ''; t0 = performance.now();
  if (innerWidth < 900) $('#results').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

  const route = findPath(net, from, to);
  if (!route) { log('route: no path found between these stations', 'err'); return done(); }
  q.route = route; q.origin = route.coords[0]; q.dest = route.coords.at(-1);
  log(`stations: <b>${esc(from)} → ${esc(to)}</b> · ${[...route.counties].join(', ')}`);
  $('#scan').hidden = false;
  const names = feedsFor(q.mode, route);
  const feedsP = Promise.all(names.map((n) => loadFeed(n, stationData.stations).then((f) => { reportFeed(n, f); return f; })));
  $('#feeds').innerHTML = names.map((n) => `<span class="feed" id="f-${n}"><span class="led"></span>${esc(FEED_INFO[n].label)}</span>`).join('');

  // Route: rails use the MRT graph; road modes ask the routing server for real roads plus alternatives.
  let routes;
  if (['mrt', 'train'].includes(q.mode)) {
    routes = [{ coords: route.coords, km: +(route.metres / 1000).toFixed(1) }];
    q.corridors = [{ key: 'A', label: 'your route', coords: route.coords, main: true }];
    log(`route: MRT graph · ${route.stations.length} stops · ${routes[0].km} km · lines ${[...route.lines].map((l) => l.split(':')[1]).join(', ')}`);
  } else {
    log(`routing: requesting ${MODES[q.mode].label.toLowerCase()} routes with alternatives…`);
    const rr = await fetchRoutes(q.origin, q.dest, q.mode);
    if (rr) {
      routes = rr.routes;
      q.corridors = routes.map((r, i) => ({ key: 'ABC'[i], label: `route ${'ABC'[i]}${r.via?.length ? ` (via ${r.via.join(', ')})` : ''}`, coords: r.coords, main: i === 0 }));
      log(`route: <b>${rr.provider}</b> ${rr.approx ? '(car route, approximate for scooter) ' : ''}· ${routes.length} option${routes.length > 1 ? 's' : ''} · ${routes.map((r, i) => `${'ABC'[i]} ${r.km} km/${r.min} min`).join(' · ')}`, 'ok');
      q.routeAttribution = rr.attribution;
    } else {
      routes = [{ coords: route.coords, km: +(route.metres / 1000).toFixed(1) }];
      q.corridors = [{ key: 'A', label: 'the MRT corridor (approximate)', coords: route.coords, main: true }];
      log('routing servers unavailable · falling back to the MRT corridor (approximate)', 'warn');
    }
  }
  $('#map-status').textContent = `Route locked · ${routes[0].km} km${routes.length > 1 ? ` · +${routes.length - 1} alt` : ''}`;
  const drawn = mapReady()?.showRoutes(routes, 0, { from, to }).catch(() => {});
  log(`mode: <b>${MODES[q.mode].label}</b> · corridor buffer ${MODES[q.mode].buffer} m · weather factor ×${MODES[q.mode].weather}`);
  log(`${names.length} feed requests in flight…`);
  const feeds = await feedsP;

  const total = feeds.reduce((a, f) => a + f.incidents.length, 0);
  log(`gate 1 · route corridor · gate 2 · time window · gate 3 · delay budget (${q.late} min)…`);
  const res = analyse(feeds, q, history());
  log(`<b>${total.toLocaleString()}</b> records scanned · <b>${res.matched}</b> passed both gates · ${res.rejected.length} near-misses logged`);
  log(`ranked <b>${res.excuses.length}</b> excuses${res.quiet ? ' · quiet day: no hard evidence' : ''}${res.feedsDown ? ' · most feeds down' : ''}`, res.quiet ? 'warn' : 'ok');

  // Animations pause in background tabs; never let the route drawing hold up the results.
  await Promise.race([drawn, new Promise((r) => setTimeout(r, 2500))]);
  $('#scan').hidden = true;
  const pts = [
    ...res.rejected.map((r) => ({ coord: r.inc.coord, tier: 'miss', title: `${r.inc.title} · ${r.reason}` })),
    ...res.excuses.flatMap((e) => e.items.map((it) => ({ coord: it.inc.coord, tier: e.tier === 'hard' ? 'hard' : 'soft', title: it.inc.title }))),
  ];
  mapReady()?.showIncidents(pts);
  $('#map-status').textContent += ` · ${pts.filter((p) => p.coord && p.tier !== 'miss').length} plotted`;
  renderSummary(res, total);
  renderAudit(res.rejected);
  await spin(res, q, routes);
  done();
}

// ---------- LLM spin ----------
async function spin(res, q, routes) {
  const { trip, facts, refs } = buildFacts(res, q, routes);
  if (!facts.length) { log('llm: no facts to spin', 'warn'); return; }
  log(`llm: sending <b>${facts.length}</b> real facts to the spin engine (your route and stations only)…`);
  renderSpinLoading($('#spin'));
  try {
    const camsP = loadCameras();
    const out = await fetchSpin(trip, facts, q.absurd);
    const cited = new Set(out.excuses.flatMap((e) => e.cites)).size;
    log(`llm: <b>${esc(out.model)}</b> · ${out.excuses.length} outlandish excuses · ${cited}/${facts.length} facts cited · ${(out.ms / 1000).toFixed(1)} s${out.cached ? ' (cached)' : ''}`, 'ok');
    const cams = await camsP;
    const ex = makeExhibits(out.excuses, refs, cams, routes[0]?.coords);
    const snaps = ex.filter((x) => x && x.kind !== 'live');
    log(`cctv: ${cams.length.toLocaleString()} cameras indexed · ${snaps.length} live still${snaps.length === 1 ? '' : 's'} · ${ex.filter((x) => x?.kind === 'live').length} live links`, snaps.length ? 'ok' : '');
    renderSpin($('#spin'), out, refs, q.lang, ex);
    mapReady()?.showCameras(ex.filter(Boolean).map((x) => ({ coord: x.cam.coord, title: `${x.cam.label} · ${x.cam.agency}` })));
  } catch (e) {
    log(`llm: ${esc(e.message)}`, 'err');
    $('#spin').innerHTML = `<div class="panel spin-panel spin-retry"><p>The spin engine didn't answer (${esc(e.message)}). The facts are still on the map.</p><button class="btn" type="button">Try again</button></div>`;
    $('#spin button').onclick = () => spin(res, q, routes);
  }
}
function reportFeed(n, f) {
  const led = document.querySelector(`#f-${n} .led`);
  if (f.ok) {
    const stale = f.state === 'stale';
    if (led) led.className = 'led ' + (stale ? 'stale' : 'ok');
    log(`${stale ? '⚠' : '✓'} ${esc(FEED_INFO[n].label)} · ${f.incidents.length} records · data ${ago(f.fetchedAt)} · ${f.ms} ms`, stale ? 'warn' : 'ok');
  } else {
    if (led) led.className = 'led err';
    log(`✗ ${esc(FEED_INFO[n].label)} · ${esc(f.error)}`, 'err');
  }
}

async function fetchRoutes(from, to, mode) {
  try {
    const p = (c) => `${c[0].toFixed(5)},${c[1].toFixed(5)}`;
    const r = await fetch(`./api/route?from=${p(from)}&to=${p(to)}&mode=${mode}`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

function done() { $('#run').disabled = false; $('#run').textContent = 'Spin my alibi'; refreshBudget(); }

// ---------- render ----------
function renderSummary(res, total) {
  const n = (t) => res.excuses.filter((e) => e.tier === t).length;
  $('#summary').innerHTML = `<div class="summary">
    <div class="stat"><b>${total.toLocaleString()}</b><span>Records scanned</span></div>
    <div class="stat"><b>${res.matched}</b><span>On your route</span></div>
    <div class="stat"><b style="color:var(--hard)">${n('hard')}</b><span>Hard alibis</span></div>
    <div class="stat"><b style="color:var(--soft)">${n('soft')}</b><span>Soft alibis</span></div>
    ${res.feedsDown ? '<p class="banner down">Most data feeds are down. Showing what survived plus clearly labelled unbacked excuses.</p>'
      : res.quiet ? '<p class="banner quiet">Quiet day: nothing major on your route. The spin engine will have to work with small real things.</p>' : ''}
  </div>`;
}

function renderAudit(rejected) {
  if (!rejected.length) return;
  $('#audit').innerHTML = `<details class="audit"><summary>Audit log · ${rejected.length} near-misses</summary><ul>${rejected.map((r) =>
    `<li><span><b>${esc(r.inc.title)}</b> · ${esc(r.inc.place || '')}</span><em>${esc(r.reason)}</em></li>`).join('')}</ul></details>`;
}

let toastTimer;
function toast(text) {
  document.querySelector('.toast')?.remove();
  const el = Object.assign(document.createElement('div'), { className: 'toast', textContent: text });
  document.body.append(el);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.remove(), 2200);
}

init();
