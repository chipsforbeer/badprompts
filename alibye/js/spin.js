import { snapUrl } from './cctv.js';
// LLM layer: real facts in, outlandish excuses out. Every highlighted phrase links back to its open-data record.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tpe = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Asia/Taipei', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const day = (ms) => (ms ? new Date(ms).toLocaleString('en-GB', { timeZone: 'Asia/Taipei', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

// Pick up to 16 facts: the best evidence first, one per place, then the closest near-misses for colour.
export function buildFacts(res, q, routes) {
  const facts = [], refs = [], seen = new Set();
  const add = (inc, status, extra) => {
    const k = `${inc.kind}|${inc.place}`;
    if (seen.has(k) || inc.kind === 'white_lie' || facts.length >= 16) return;
    seen.add(k);
    facts.push({
      kind: inc.kind, source: inc.agency, what: inc.title, where: inc.place,
      detail: String(inc.text || '').replace(/\s+/g, ' ').slice(0, 200),
      distance_m: Number.isFinite(extra.d) ? Math.round(extra.d) : null,
      active: inc.start || inc.end ? `${day(inc.start) || '?'} → ${day(inc.end) || 'ongoing'}` : '',
      status, note: extra.note || '',
    });
    refs.push(inc);
  };
  for (const e of res.excuses) for (const it of e.items) add(it.inc, 'on_route', { d: it.dist, note: it.why });
  // Leave room for a few near-misses: they are often the funniest (tomorrow's wind advisory, the next road over).
  for (const m of res.pool || []) if (facts.length < 11) add(m.inc, 'on_route', { d: m.dist, note: m.why });
  for (const r of res.rejected) if (facts.length < 16) add(r.inc, 'near_miss', { d: r.d, note: r.reason });
  const r0 = routes[0] || {};
  const trip = {
    from: q.from, to: q.to, mode: q.mode, late_min: q.late, late_for: q.context,
    route: [r0.km && `${r0.km} km`, r0.min && `${r0.min} min`, r0.via?.length && `via ${r0.via.join(', ')}`].filter(Boolean).join(', '),
    local_time: tpe(Math.floor(q.now / 600e3) * 600e3), // 10 min steps so reruns hit the cache
  };
  return { trip, facts, refs };
}

export async function fetchSpin(trip, facts, absurd) {
  const r = await fetch('./api/spin', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ trip, facts, absurd }), signal: AbortSignal.timeout(40000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

// Wrap each cited phrase in a <mark>; everything else is the made-up part.
function highlight(text, bits, lang) {
  let html = esc(text);
  const done = new Set();
  for (const b of bits) {
    const p = esc(b[lang]);
    if (!p || done.has(p) || !html.includes(p)) continue;
    done.add(p);
    html = html.replace(p, `<mark class="fact" data-id="${esc(b.id)}" tabindex="0">${p}</mark>`);
  }
  return html;
}

export function spinPlain(e, lang) {
  return lang === 'en' ? e.en : lang === 'zh' ? e.zh : `${e.zh}\n\n${e.en}`;
}

const hhmm = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit' });
const LETTER = 'ABCDEFGH';

function exhibit(x, i) {
  if (!x) return '';
  const c = x.cam;
  const where = x.kind === 'route' ? 'on your route' : `${x.dist} m from ${esc(x.fact.place || x.fact.title)}`;
  if (x.kind === 'live') {
    return `<p class="exhibit-link"><span class="rec">●</span> Live camera ${where}: <a href="${esc(c.live)}" target="_blank" rel="noopener">${esc(c.label)} ↗</a> <span class="by">${esc(c.agency)}</span></p>`;
  }
  return `<figure class="exhibit" data-cam="${esc(c.id)}">
    <div class="exhibit-img"><img src="${esc(snapUrl(c))}" alt="Live traffic camera still: ${esc(c.label)}" width="352" height="240" decoding="async"><span class="rec">● LIVE ${hhmm()}</span></div>
    <figcaption><b>Exhibit ${LETTER[i]}</b> · ${esc(c.label)} · ${where}<br><span class="by">${esc(c.agency)} CCTV</span> · <a href="${esc(c.live)}" target="_blank" rel="noopener">Live view ↗</a></figcaption>
  </figure>`;
}

export function renderSpin(el, out, refs, lang, exhibits = []) {
  let n = 0;
  const letters = exhibits.map((x) => (x && x.kind !== 'live' ? n++ : -1));
  const show = lang === 'both' ? ['zh', 'en'] : [lang];
  el.innerHTML = `<div class="panel spin-panel">
    <h2 class="panel-title">04 · The spin <span class="spin-meta">${esc(out.model)}${out.cached ? ' · cached' : ''} · ${(out.ms / 1000).toFixed(1)} s</span></h2>
    <p class="spin-key"><mark class="fact">Highlighted</mark> = real open data, tap for the source. Everything else is pure fiction.</p>
    ${out.excuses.map((e, i) => `<article class="spin" data-i="${i}">
      <header><span class="rank">#${i + 1}</span><b>${esc(e.title)}</b><span class="absurd" title="Absurdity ${e.absurdity}/10">${'▮'.repeat(Math.min(10, e.absurdity))}${'▯'.repeat(Math.max(0, 10 - e.absurdity))}</span></header>
      ${show.map((l) => `<p class="spin-text" lang="${l === 'zh' ? 'zh-TW' : 'en'}">${highlight(e[l], e.real_bits, l)}</p>`).join('')}
      ${exhibit(exhibits[i], letters[i])}
      <div class="spin-src"></div>
      ${e.unverified_numbers.length ? `<p class="spin-warn">Contains a number not in the data (${esc(e.unverified_numbers.join(', '))}). Treat it as fiction.</p>` : ''}
      <div class="actions"><button class="btn primary" data-act="copy">Copy</button>
        <a class="btn line" href="https://line.me/R/share?text=${encodeURIComponent(spinPlain(e, lang))}" target="_blank" rel="noopener">LINE</a>
        ${navigator.canShare ? '<button class="btn" data-act="share" hidden>Share + photo</button>' : ''}
        <span class="cites">${e.cites.length} real fact${e.cites.length > 1 ? 's' : ''} cited</span></div>
    </article>`).join('')}
  </div>`;
  el.querySelectorAll('.spin').forEach((card) => {
    const e = out.excuses[Number(card.dataset.i)];
    const src = card.querySelector('.spin-src');
    const open = (id) => {
      const inc = refs[Number(String(id).slice(1)) - 1];
      if (!inc) return;
      src.innerHTML = `<div class="ev"><span class="src">${esc(inc.agency)}</span><p class="t">${esc(inc.title)} · ${esc(inc.place || '')}</p>
        <p class="d">${esc(String(inc.text || '').slice(0, 200))}</p>
        <div class="links"><a href="${esc(inc.url)}" target="_blank" rel="noopener">${esc(inc.urlLabel || 'Dataset')} ↗</a></div></div>`;
      card.dispatchEvent(new CustomEvent('fact', { bubbles: true, detail: inc }));
    };
    card.querySelectorAll('mark.fact').forEach((m) => {
      m.onclick = () => open(m.dataset.id);
      m.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(m.dataset.id); } };
    });
    const fig = card.querySelector('figure.exhibit');
    if (fig) {
      const img = fig.querySelector('img'), x = exhibits[Number(card.dataset.i)];
      img.onerror = () => { fig.outerHTML = exhibit({ ...x, kind: 'live' }, 0); };
      img.onload = () => { const b = card.querySelector('[data-act=share]'); if (b) b.hidden = false; };
      fig.querySelector('.exhibit-img').onclick = () => card.dispatchEvent(new CustomEvent('fact', { bubbles: true, detail: { coord: x.cam.coord } }));
      const sh = card.querySelector('[data-act=share]');
      if (sh) sh.onclick = async () => {
        try {
          const blob = await (await fetch(img.src)).blob();
          const file = new File([blob], 'exhibit.jpg', { type: 'image/jpeg' });
          const data = { text: spinPlain(e, lang), files: [file] };
          await navigator.share(navigator.canShare(data) ? data : { text: data.text });
        } catch {}
      };
    }
    card.querySelector('[data-act=copy]').onclick = async () => {
      await navigator.clipboard.writeText(spinPlain(e, lang));
      card.dispatchEvent(new CustomEvent('copied', { bubbles: true, detail: [...new Set(e.cites.map((id) => refs[Number(id.slice(1)) - 1]?.kind).filter(Boolean))] }));
    };
  });
}

export function renderSpinLoading(el) {
  el.innerHTML = `<div class="panel spin-panel"><h2 class="panel-title">04 · The spin <span class="spin-meta">connecting the dots…</span></h2>
    <div class="spin-skel"><i></i><i></i><i></i></div></div>`;
}
