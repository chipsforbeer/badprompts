import { haversine, mapLink } from './geo.js';
import { buildNetwork, findPath } from './route.js';
import { FEED_INFO, loadFeed } from './feeds.js';
import { MODES, CONTEXTS, analyse, feedsFor } from './score.js';
import { message, headline } from './messages.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TONES = { apologetic: 'Apologetic', matter: 'Matter-of-fact', dramatic: 'Dramatic', unhinged: 'Unhinged' };
const LANGS = { zh: '中文', en: 'English', both: 'Both' };
const TIER = { hard: 'HARD EVIDENCE', soft: 'SOFT EVIDENCE', unbacked: 'UNBACKED' };
const HKEY = 'alibye_history', LKEY = 'alibye_last';

let net, stationData;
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
  chips($('#tone'), 'tone', TONES, last.tone || 'apologetic');
  chips($('#lang'), 'lang', LANGS, last.lang || 'both');
  const label = (zh) => (net.nodes.has(zh) ? `${zh} ${net.nodes.get(zh).en}` : '');
  $('#from').value = label(last.from || '');
  $('#to').value = label(last.to || '');
  if (last.late) { $('#late').value = last.late; $('#late-out').textContent = last.late; }

  $('#late').addEventListener('input', (e) => { $('#late-out').textContent = e.target.value; });
  $('#swap').addEventListener('click', () => { const a = $('#from').value; $('#from').value = $('#to').value; $('#to').value = a; });
  $('#locate').addEventListener('click', locate);
  $('#form').addEventListener('submit', (e) => { e.preventDefault(); run(); });
  refreshBudget();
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
  const q = { from, to, mode: val('mode'), context: val('context'), tone: val('tone'), lang: val('lang'), late: Number($('#late').value), now: Date.now() };
  localStorage.setItem(LKEY, JSON.stringify({ ...q, now: undefined }));

  $('#run').disabled = true; $('#run').textContent = 'Analysing…';
  $('#summary').innerHTML = $('#excuses').innerHTML = $('#audit').innerHTML = '';
  $('#log').innerHTML = ''; t0 = performance.now();
  if (innerWidth < 900) $('#results').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

  const route = findPath(net, from, to);
  if (!route) { log('route: no path found between these stations', 'err'); return done(); }
  q.route = route; q.corridor = route.coords;
  log(`route: <b>${esc(from)} → ${esc(to)}</b> · ${route.stations.length} stops · ${(route.metres / 1000).toFixed(1)} km · ${[...route.counties].join(', ')}`);
  log(`mode: <b>${MODES[q.mode].label}</b> · corridor buffer ${MODES[q.mode].buffer} m · weather factor ×${MODES[q.mode].weather}`);
  const names = feedsFor(q.mode, route);
  log(`dispatching ${names.length} feed requests in parallel…`);
  $('#feeds').innerHTML = names.map((n) => `<span class="feed" id="f-${n}"><span class="led"></span>${esc(FEED_INFO[n].label)}</span>`).join('');

  const feeds = await Promise.all(names.map(async (n) => {
    const f = await loadFeed(n, stationData.stations);
    const led = document.querySelector(`#f-${n} .led`);
    if (f.ok) {
      const stale = f.state === 'stale';
      led.className = 'led ' + (stale ? 'stale' : 'ok');
      log(`${stale ? '⚠' : '✓'} ${esc(FEED_INFO[n].label)} · ${f.incidents.length} records · data ${ago(f.fetchedAt)} · ${f.ms} ms`, stale ? 'warn' : 'ok');
    } else {
      led.className = 'led err';
      log(`✗ ${esc(FEED_INFO[n].label)} · ${esc(f.error)}`, 'err');
    }
    return f;
  }));

  const total = feeds.reduce((a, f) => a + f.incidents.length, 0);
  log(`gate 1 · route corridor · gate 2 · time window · gate 3 · delay budget (${q.late} min)…`);
  const res = analyse(feeds, q, history());
  log(`<b>${total.toLocaleString()}</b> records scanned · <b>${res.matched}</b> passed both gates · ${res.rejected.length} near-misses logged`);
  log(`ranked <b>${res.excuses.length}</b> excuses${res.quiet ? ' · quiet day: no hard evidence' : ''}${res.feedsDown ? ' · most feeds down' : ''}`, res.quiet ? 'warn' : 'ok');

  renderSummary(res, total);
  renderExcuses(res.excuses, q);
  renderAudit(res.rejected);
  done();
}
function done() { $('#run').disabled = false; $('#run').textContent = 'Run alibi analysis'; refreshBudget(); }

// ---------- render ----------
function renderSummary(res, total) {
  const n = (t) => res.excuses.filter((e) => e.tier === t).length;
  $('#summary').innerHTML = `<div class="summary">
    <div class="stat"><b>${total.toLocaleString()}</b><span>Records scanned</span></div>
    <div class="stat"><b>${res.matched}</b><span>On your route</span></div>
    <div class="stat"><b style="color:var(--hard)">${n('hard')}</b><span>Hard alibis</span></div>
    <div class="stat"><b style="color:var(--soft)">${n('soft')}</b><span>Soft alibis</span></div>
    ${res.feedsDown ? '<p class="banner down">Most data feeds are down. Showing what survived plus clearly labelled unbacked excuses.</p>'
      : res.quiet ? '<p class="banner quiet">Quiet day: nothing major is happening on your route. These excuses lean on small real signals.</p>' : ''}
  </div>`;
}

const meter = (label, v, c, why) => `<details class="meter"><summary><span>${label}</span><span class="bar"><i style="width:${v}%;--c:${c}"></i></span><span class="val">${v}</span></summary><p>${esc(why)}</p></details>`;
const fmt = (ms) => {
  if (!ms) return '—';
  const far = Math.abs(ms - Date.now()) > 180 * 86400e3;
  return new Date(ms).toLocaleString('en-GB', { timeZone: 'Asia/Taipei', month: 'short', day: 'numeric', ...(far ? { year: 'numeric' } : { hour: '2-digit', minute: '2-digit' }) });
};

function renderExcuses(list, q) {
  $('#excuses').innerHTML = list.map((e, i) => {
    const d = e.delay;
    const max = Math.max(d.late, d.hi) * 1.15;
    const msg = message(e, q.tone, q.lang, q.late);
    return `<article class="excuse ${e.tier}" data-i="${i}">
      <header><span class="rank">#${i + 1}</span><span class="tier">${TIER[e.tier]}</span><span class="score-total">rank <b>${e.rank}</b></span></header>
      <h3>${esc(headline(e))}</h3>
      <div class="meters">
        ${meter('Believability', e.believability, 'var(--hard)', e.breakdown.believability)}
        ${meter('Emotional', e.emotional, '#60a5fa', e.breakdown.emotional)}
        ${meter('Blowback risk', e.blowback, 'var(--bad)', e.breakdown.blowback)}
        ${meter('Checkability', e.checkability, 'var(--soft)', e.breakdown.checkability)}
      </div>
      <div class="budget-box">
        <div class="budget-label"><span>Delay budget: supports ${d.lo}–${d.hi} min</span>${d.shortfall ? `<span class="short">Shortfall ${d.shortfall} min</span>` : '<span class="covered">Covers your delay</span>'}</div>
        <div class="track"><span class="band" style="left:${(d.lo / max) * 100}%;width:${Math.max(1, ((d.hi - d.lo) / max) * 100)}%"></span><span class="late" style="left:${(d.late / max) * 100}%" data-label="you: ${d.late} min"></span></div>
      </div>
      <textarea class="msg" rows="4" aria-label="Message to send">${esc(msg)}</textarea>
      <div class="actions">
        <button class="btn primary" data-act="copy">Copy</button>
        <a class="btn line" data-act="line" href="https://line.me/R/share?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">LINE</a>
        ${navigator.share ? '<button class="btn" data-act="share">Share…</button>' : ''}
      </div>
      <details class="evidence"><summary>Evidence (${e.items.length})</summary>${e.items.map(evidence).join('')}</details>
    </article>`;
  }).join('') || '<p class="banner quiet">No excuses generated.</p>';

  document.querySelectorAll('.excuse').forEach((card) => {
    const e = list[Number(card.dataset.i)];
    const text = () => card.querySelector('.msg').value;
    card.querySelector('[data-act=copy]').onclick = async () => { await navigator.clipboard.writeText(text()); remember(e.items[0].inc.kind); toast('Copied. Good luck.'); };
    card.querySelector('[data-act=line]').onclick = () => remember(e.items[0].inc.kind);
    const sh = card.querySelector('[data-act=share]');
    if (sh) sh.onclick = async () => { try { await navigator.share({ text: text() }); remember(e.items[0].inc.kind); } catch {} };
  });
}

function evidence(it) {
  const x = it.inc;
  if (x.kind === 'white_lie') return `<div class="ev"><span class="src">No evidence</span><p class="t">${esc(x.en)}</p><p class="d">A personal excuse. It makes no claim about roads, transit or weather, so there is nothing to look up.</p></div>`;
  return `<div class="ev">
    <span class="src">${esc(x.agency)}</span>
    <p class="t">${esc(x.title)}</p>
    <p class="d">${esc(String(x.text).slice(0, 220))}${String(x.text).length > 220 ? '…' : ''}</p>
    <dl><dt>Match</dt><dd>${esc(it.why)}</dd><dt>Active</dt><dd>${fmt(x.start)} → ${x.end ? fmt(x.end) : 'ongoing'}</dd><dt>Fetched</dt><dd>${fmt(it.fetchedAt)}</dd></dl>
    <div class="links"><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.urlLabel)} ↗</a>${x.coord ? `<a href="${mapLink(x.coord)}" target="_blank" rel="noopener">Map ↗</a>` : ''}</div>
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
