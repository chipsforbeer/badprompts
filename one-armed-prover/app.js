// ONE-ARMED PROVER — the casino. UI, animation, sound, satire.
import {
  MACHINES, JACKPOTS, LINES, SCAT, WILD, START_USD,
  buildStrips, spin, exactRTP, jackpotChance, erdosPrize,
} from './engine.js';

// ---------------------------------------------------------------- constants
// Pick your model. Every model gets the exact same slot machine: same strips, same odds,
// same RTP. Only the price per token, the tokens per attempt and the power bill change.
// price: $ per 1M tokens · verb: tokens per attempt vs the reference · kwh: per 1M tokens (satirical)
const MODELS = [
  { id: 'stanza', name: 'Stanza 5.2', price: 15, verb: 1, kwh: 8, blurb: 'The sensible default. Writes every proof in iambic pentameter.' },
  { id: 'odyssey', name: 'Odyssey 5.2', price: 75, verb: 0.6, kwh: 30, blurb: 'The flagship. Brilliant, expensive, takes ten years to get home.' },
  { id: 'limerick', name: 'Limerick 5', price: 1, verb: 18, kwh: 1.5, blurb: 'Fast and cheap per token. There once was a proof that went on, and on, and on.' },
  { id: 'soil', name: 'Soil 3', price: 0.05, verb: 400, kwh: 0.05, blurb: 'Open weights, freshly dug up. 300× cheaper per token than Stanza, uses 400× the tokens.' },
  { id: 'grass', name: 'Grass 3 Flash', price: 0.4, verb: 40, kwh: 0.3, blurb: 'Touch it. Thinks out loud for 40× longer than it needs to.' },
  { id: 'air', name: 'Air 3 Ultra', price: 40, verb: 1.5, kwh: 20, blurb: 'Premium tier. 100% hype by volume.' },
  { id: 'zeus', name: 'Zeus Ultra Lightning 6.9', price: 25, verb: 1, kwh: 10, blurb: 'Invite-only preview. Too powerful to release, now $25 per million tokens.' },
];
const model = () => MODELS.find((x) => x.id === state.model) || MODELS[0];
const tpu = (md = model()) => 1e6 / md.price; // tokens per USD
const sig2 = (n) => { const p = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1); return Math.round(n / p) * p; };
const betsFor = (m, md = model()) => m.bets.map((b) => sig2(b * md.verb));
const spinCost = (md) => (md.price * md.verb) / 25; // $ per attempt vs the reference model
const L_PER_KWH = 1.8;       // typical data-centre water use per kWh
const COLS = 56;
const ROUNDS = [
  { name: 'SEED', usd: 1000, note: 'Two angels and a podcast host.' },
  { name: 'SERIES B', usd: 5000, note: 'We skipped Series A. Those were free spins.' },
  { name: 'SERIES C', usd: 25000, note: 'Led by a fund that also owns the data centre.' },
  { name: 'STRATEGIC ROUND', usd: 100000, note: 'From a chip company. Paid in chips.' },
];
const TIER = {
  rfl: 's-low', simp: 's-low', ring: 's-low', norm_num: 's-low',
  omega: 's-high', linarith: 's-high', induction: 's-high',
  'exact?': 's-prem', aesop: 's-prem', [WILD]: 's-wild', [SCAT]: 's-scat',
};
const CLAIMS = {
  nat: ['arithmetic', 'the natural numbers', 'counting', 'addition'],
  real: ['real analysis', 'calculus', 'the real line', 'continuity'],
  erdos: ['an Erdős problem', 'prime gaps', 'additive combinatorics', 'Sidon sets'],
  mill: ['P vs NP', 'the Riemann Hypothesis', 'Navier–Stokes', 'the Yang–Mills mass gap'],
};
const LEMMAS = [
  ['True', '¬False', 'a = a', 'id x = x', 'p → p', '1 ≠ 0', '(0 : ℕ) < 1', '[] ++ l = l'],
  ['2 + 2 = 4', 'n + 0 = n', 'Even 2', 'Nat.Prime 2', '(5 : ℕ) ≤ 7', '∅ ⊆ s', 'n.succ ≠ 0', 'Odd 7'],
  ['Nat.Prime 97', 'a + b = b + a', 'Real.sqrt 4 = 2', '(Finset.range n).card = n', '(n+1)! = (n+1) * n!'],
  ['∞ many primes (exact? found it in Mathlib)', '√2 irrational (already in Mathlib)', 'Fermat\'s little theorem (in Mathlib)', 'Σ odd numbers = n² (an exercise)'],
];
const ERRORS = [
  'simp made no progress', 'linarith failed to find a contradiction', 'omega could not prove the goal',
  'unsolved goals', 'type mismatch', 'aesop: failed to prove the goal after exhaustive search.',
  '(deterministic) timeout at whnf, maximum number of heartbeats (200000) has been reached',
  'maximum recursion depth has been reached', 'motive is not type correct', "The rfl tactic failed.",
  'exact? could not close the goal. Try `apply?` to see partial suggestions.', "unknown identifier 'proof'",
  "don't know how to synthesize placeholder", 'failed to synthesize instance', 'decide failed: proposition is not decidable',
];
const AMBIENT = [
  'Sources: next frontier model will prove the Riemann Hypothesis "by Q3"',
  'Analyst: math is "basically solved, it just needs more GPUs"',
  'Startup raises $400M to "scale proof search", has proved 0 theorems',
  'Op-ed: are mathematicians obsolete? Mathematicians: "no"',
  'New math benchmark saturated 3 days after release',
  'Lab claims 10 open problems solved, 9 turn out to be in a 1970s paper',
  'Founder: "the Lean kernel is honestly too strict"',
  'New data centre to be built next to a lake "for the vibes"',
  'Reviewer 2 still reviewing',
  'Report: compute spend on theorem proving doubles every 4 months; theorems do not',
  'Grad student proves lemma by hand, is asked "which model did you use"',
  'Prediction market: P = NP by Friday now trading at 3%',
];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// ---------------------------------------------------------------- helpers
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const big = (n) => n >= 1e12 ? (n / 1e12).toFixed(1) + 'T' : n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(n < 1e5 ? 1 : 0).replace(/\.0$/, '') + 'K' : fmt(n);
const usd = (n, d = 2) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const tokUsd = (t) => t / tpu();
const len = (s) => [...s].length;
const center = (s, w) => { const n = Math.max(0, w - len(s)); return ' '.repeat(n >> 1) + s + ' '.repeat(n - (n >> 1)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// parts: string | [text, cls]  →  { html, len }, truncated to max chars
function seg(parts, max = Infinity) {
  let html = '', n = 0;
  for (const p of parts) {
    let [t, c] = typeof p === 'string' ? [p, null] : p;
    if (n >= max) break;
    if (n + len(t) > max) t = [...t].slice(0, Math.max(0, max - n - 1)).join('') + '…';
    n += len(t);
    html += c ? `<span class="${c}">${esc(t)}</span>` : esc(t);
  }
  return { html, len: n };
}
const B = (ch, cls = 'd') => `<span class="${cls}">${ch}</span>`;
function boxRow(parts, { l = '│', r = '│', bc = 'd', w = COLS } = {}) {
  const s = seg(parts, w - 4);
  return `${B(l, bc)} ${s.html}${' '.repeat(w - 4 - s.len)} ${B(r, bc)}`;
}
function boxLine(l, fill, r, title = '', { bc = 'd', tc = 'c', w = COLS } = {}) {
  if (!title) return B(l + fill.repeat(w - 2) + r, bc);
  const t = ` ${title} `, left = Math.floor((w - 2 - len(t)) / 2), right = w - 2 - len(t) - left;
  return B(l + fill.repeat(left), bc) + `<span class="${tc}">${esc(t)}</span>` + B(fill.repeat(right) + r, bc);
}

// ---------------------------------------------------------------- state
const KEY = 'oap_v1';
const fresh = () => ({
  v: 1, model: 'stanza', wallet: (START_USD * 1e6) / 15, credits: 0, machine: null, betIdx: { nat: 1, real: 1, erdos: 1, mill: 0 },
  sound: true, turbo: false, rounds: 0, raised: 0, over: false, lastReality: 0,
  pools: { grand: 1e6, major: 1e6, minor: 1e6, mini: 8e5 },
  stats: { spins: 0, auto: 0, wagered: 0, won: 0, wUsd: 0, gUsd: 0, kwh: 0, ldw: 0, biggest: 0, biggestOn: '', fs: 0, buys: 0, headlines: 0, started: Date.now(), lossStreak: 0 },
  kernel: { proved: 0, star: 0, voided: 0, scatterOnly: 0, log: [] },
  peer: [], jackpots: [],
});
let state;
try {
  const s = JSON.parse(localStorage.getItem(KEY));
  if (s && (!s.model || s.model === 'mythos')) s.model = 'zeus'; // older saves used the $25/M reference model
  state = s && s.v === 1 ? { ...fresh(), ...s, stats: { ...fresh().stats, ...s.stats }, kernel: { ...fresh().kernel, ...s.kernel } } : fresh();
} catch { state = fresh(); }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ } };

const STRIPS = Object.fromEntries(MACHINES.map((m) => [m.id, buildStrips(m)]));
const RTP = Object.fromEntries(MACHINES.map((m) => [m.id, exactRTP(m, STRIPS[m.id])]));
let cur = null; // { m, strips }
const bet = () => betsFor(cur.m)[state.betIdx[cur.m.id]];
// money in and out, tracked in tokens AND dollars (a token costs different amounts per model)
function spend(tok) { state.stats.wagered += tok; state.stats.wUsd += tokUsd(tok); state.stats.kwh += (tok / 1e6) * model().kwh; }
function earn(tok) { state.credits += tok; state.stats.won += tok; state.stats.gUsd += tokUsd(tok); }

// ---------------------------------------------------------------- sound
let ac;
function audio() {
  if (!state.sound) return null;
  try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
function beep(freq, dur, type = 'square', vol = 0.04, when = 0, slide = 0) {
  const a = audio(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + when;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
let lastTick = 0;
const sfx = {
  tick() { const n = performance.now(); if (n - lastTick < 45) return; lastTick = n; beep(1500 + Math.random() * 200, 0.018, 'square', 0.012); },
  stop: () => beep(150, 0.09, 'triangle', 0.09),
  coin: () => { beep(988, 0.05, 'square', 0.04); beep(1319, 0.16, 'square', 0.04, 0.05); },
  win(n = 4) { [523, 659, 784, 1047, 1319, 1568].slice(0, n).forEach((f, i) => beep(f, 0.12, 'square', 0.035, i * 0.07)); },
  sad: () => beep(330, 0.3, 'sawtooth', 0.025, 0, 110),
  near: () => { beep(880, 0.06, 'square', 0.03); beep(880, 0.06, 'square', 0.03, 0.12); },
  siren() { for (let i = 0; i < 6; i++) beep(600, 0.25, 'sawtooth', 0.03, i * 0.25, 1200); },
};

// ---------------------------------------------------------------- ticker
const ticker = { items: AMBIENT.slice().sort(() => Math.random() - 0.5), last: 0 };
function renderTicker(restart) {
  const el = $('ticker');
  el.textContent = ticker.items.slice(0, 14).join('    ◆    ');
  el.style.setProperty('--dur', Math.max(40, el.textContent.length * 0.16) + 's');
  if (restart) { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }
}
function headline(text) {
  ticker.items.unshift('🚨 ' + text);
  ticker.items = ticker.items.slice(0, 20);
  state.stats.headlines++;
  const now = Date.now();
  renderTicker(now - ticker.last > 8000);
  if (now - ticker.last > 8000) ticker.last = now;
}

// ---------------------------------------------------------------- floor
const FONT = {
  A: '01110 10001 10001 11111 10001 10001 10001', D: '11110 10001 10001 10001 10001 10001 11110',
  E: '11111 10000 10000 11110 10000 10000 11111', M: '10001 11011 10101 10101 10001 10001 10001',
  N: '10001 11001 10101 10011 10001 10001 10001', O: '01110 10001 10001 10001 10001 10001 01110',
  P: '11110 10001 10001 11110 10000 10000 10000', R: '11110 10001 10001 11110 10100 10010 10001',
  V: '10001 10001 10001 10001 10001 01010 00100', '-': '00000 00000 00000 11111 00000 00000 00000',
};
function bigText(word, width) {
  const rows = Array.from({ length: 7 }, () => '');
  for (const ch of word) FONT[ch].split(' ').forEach((r, y) => { rows[y] += r.replace(/1/g, '█').replace(/0/g, ' ') + ' '; });
  return rows.map((r) => center(r.trimEnd(), width)).join('\n');
}
$('banner').textContent = bigText('ONE-ARMED', 53) + '\n\n' + bigText('PROVER', 53);

function boardHTML(m) {
  const w = COLS;
  const out = [boxLine('╔', '═', '╗', m ? `LINKED PROGRESSIVE · YOUR ODDS AT ${big(bet())} TOK` : 'LINKED PROGRESSIVE · ALL MACHINES', { bc: 'a', tc: 'a b', w })];
  for (const j of JACKPOTS) {
    const amt = j.id === 'micro' ? '$25–$10K' : j.id === 'nano' ? '1 tok' : usd(state.pools[j.id]);
    const odds = m ? '1 in ' + big(1 / jackpotChance(m, j, bet(), tpu())) : '';
    const left = `${j.tier.padEnd(6)} ${j.name} `;
    const right = ` ${amt}${odds ? '  ' + odds.padStart(9) : ''}`;
    const dots = '.'.repeat(Math.max(1, w - 4 - len(left) - len(right)));
    const cls = j.pays ? 'a aglow' : 'a';
    out.push(boxRow([[j.tier.padEnd(6), 'a b'], ' ', [j.name, 'c'], ' ', [dots, 'dd'], [` ${amt}`, cls], ...(odds ? [['  ' + odds.padStart(9), 'd']] : [])], { l: '║', r: '║', bc: 'a', w }));
  }
  out.push(`${B('║', 'a')} <span class="d" data-egg="poincare" style="cursor:pointer">${esc(center('POINCARÉ · CLAIMED 2003 · PRIZE DECLINED', w - 4))}</span> ${B('║', 'a')}`);
  out.push(boxLine('╚', '═', '╝', '', { bc: 'a', w }));
  return out.join('\n');
}

const mini = Object.fromEntries(MACHINES.map((m) => [m.id, [0, 1, 2].map(() => pick(STRIPS[m.id][0]))]));
let bulbPhase = 0;
function cabinetHTML(m) {
  const W = 22, hi = m.id === 'mill';
  const L = (parts) => { const s = seg(parts, W); return ` ${B('|', 'd')}${s.html}${' '.repeat(W - s.len)}${B('|', 'd')}`; };
  const bulbs = Array.from({ length: 7 }, (_, i) => ((i + bulbPhase) % 2 ? '*' : '·')).join('  ');
  const cells = mini[m.id].map((s) => [s.slice(0, 6).padEnd(6), TIER[s]]);
  const bs = betsFor(m), minB = bs[0], maxB = bs[bs.length - 1];
  const lines = [
    ` ${B('.' + '-'.repeat(W) + '.', 'd')}`,
    L([[center(bulbs, W), hi ? 'a' : 'c']]),
    L([[center(m.name, W), 'c b glow']]),
    L([[center(hi ? '★ ' + m.room + ' ★' : m.room, W), hi ? 'a' : 'd']]),
    L([['='.repeat(W), 'd']]),
    L([['[', 'd'], cells[0], ['|', 'd'], cells[1], ['|', 'd'], cells[2], [']', 'd']]),
    L([['='.repeat(W), 'd']]),
    L([[`  VOL ${m.vol}`.padEnd(13), 'd'], [`RTP ${(RTP[m.id].total * 100).toFixed(1)}%`, 'a']]),
    L([[`  BET ${big(minB)}–${big(maxB)} tok`, 'd']]),
    L(['']),
    ` ${B('|', 'd')}${`<span class="c">${center('[  PLAY  ]', W)}</span>`}${B('|o', 'd')}`,
    ` ${B('|' + '_'.repeat(W) + '|/', 'd')}`,
    `  ${B('|' + ' '.repeat(W - 2) + '|', 'd')}`,
    `  ${B('|_' + '_'.repeat(W - 4) + '_|', 'd')}`,
  ];
  return lines.join('\n');
}
function renderModel() {
  const sel = $('f-model'), md = model();
  if (!sel.options.length) {
    sel.innerHTML = MODELS.map((x) => `<option value="${x.id}">${esc(x.name)} · $${x.price}/M tok</option>`).join('');
    sel.onchange = () => {
      const from = model();
      state.model = sel.value;
      state.wallet = Math.round((state.wallet * tpu()) / tpu(from)); // same dollars, different tokens
      sfx.coin(); save(); renderFloor();
      headline(`ProverCo switches to ${model().name}. "This one will definitely prove it"`);
    };
  }
  sel.value = md.id;
  $('f-blurb').innerHTML = `${esc(md.blurb)}<br><b>${fmt(tpu(md))}</b> tok per $ · <b>${md.verb}×</b> tokens per attempt · a spin costs <b>${spinCost(md).toFixed(2)}×</b> the reference price · <b>same odds as every other model</b>`;
}
function renderFloor() {
  $('board').innerHTML = boardHTML(null);
  const host = $('cabs');
  if (!host.children.length) {
    for (const m of MACHINES) {
      const b = document.createElement('button');
      b.className = 'cab'; b.dataset.id = m.id; b.setAttribute('aria-label', `Play ${m.name}, ${m.vol} volatility`);
      b.innerHTML = '<pre></pre>';
      b.onclick = () => enterMachine(m.id, b);
      host.appendChild(b);
    }
  }
  for (const b of host.children) b.firstChild.innerHTML = cabinetHTML(MACHINES.find((m) => m.id === b.dataset.id));
  $('f-wallet').textContent = `${fmt(state.wallet)} tok (${usd(tokUsd(state.wallet))})`;
  renderModel();
  $('f-sound').textContent = `[ SOUND: ${state.sound ? 'ON' : 'OFF'} ]`;
}

// pools tick up: your bets feed them, and so do "other agents worldwide"
setInterval(() => {
  for (const k of ['grand', 'major', 'minor', 'mini']) state.pools[k] += Math.random() * (k === 'grand' ? 3.5 : 1.5);
  if ($('floor').classList.contains('on')) {
    bulbPhase++;
    for (const m of MACHINES) if (Math.random() < 0.6) mini[m.id][Math.floor(Math.random() * 3)] = pick(STRIPS[m.id][Math.floor(Math.random() * 5)]);
    renderFloor();
  } else if (cur) $('m-board').innerHTML = boardHTML(cur.m);
}, reduced ? 3000 : 900);

// ---------------------------------------------------------------- machine view
let view = { pos: [0, 0, 0, 0, 0], moving: [false, false, false, false, false], hl: new Map(), status: [['PLACE YOUR BET', 'd']], term: [] };

function renderReels() {
  const strips = cur.strips, w = 10;
  const out = [B('┌' + Array(5).fill('─'.repeat(w)).join('┬') + '┐')];
  for (let row = -1; row <= 3; row++) {
    let line = B('│');
    for (let r = 0; r < 5; r++) {
      const s = strips[r], sym = s[(((view.pos[r] + row) % s.length) + s.length) % s.length];
      const edge = row < 0 || row > 2;
      let cls = edge ? 'dd' : TIER[sym] + (view.moving[r] ? ' moving' : '');
      const h = !edge && view.hl.get(`${row},${r}`);
      if (h) cls = h;
      line += `<span class="${cls}">${esc(center(sym, w))}</span>` + B('│');
    }
    out.push(line);
  }
  $('reels').innerHTML = out.join('\n');
}
function renderStatus() {
  $('status').innerHTML = [
    B('├' + Array(5).fill('─'.repeat(10)).join('┴') + '┤'),
    boxRow(view.status),
    B('└' + '─'.repeat(COLS - 2) + '┘'),
  ].join('\n');
}
function termPush(parts) { view.term.push(parts); if (view.term.length > 4) view.term.shift(); renderTerm(); }
function renderTerm() {
  const rows = view.term.slice();
  while (rows.length < 4) rows.unshift(['']);
  $('term').innerHTML = [boxLine('┌', '─', '┐', 'lean --run spin.lean', { tc: 'd' }), ...rows.map((p) => boxRow(p)), B('└' + '─'.repeat(COLS - 2) + '┘')].join('\n');
}
function renderLeds(win = null) {
  $('l-credit').textContent = fmt(state.credits);
  $('l-bet').textContent = fs ? 'FREE' : fmt(bet());
  if (win !== null) $('l-win').textContent = fmt(win);
  $('c-betbox').innerHTML = `BET<br>${big(bet())} tok`;
  $('m-wallet').textContent = `${fmt(state.wallet)} tok (${usd(tokUsd(state.wallet))})`;
  $('m-model').textContent = `${model().name} · $${model().price}/M tok`;
}
function renderControls() {
  const locked = busy || !!fs || !!agent;
  $('c-minus').disabled = locked || state.betIdx[cur.m.id] === 0;
  $('c-plus').disabled = locked || state.betIdx[cur.m.id] === betsFor(cur.m).length - 1;
  $('c-cashier').disabled = locked;
  $('c-buy').disabled = locked;
  $('c-buy').innerHTML = `BUY BENCHMARK<small>${RTP[cur.m.id].buyPrice}× bet</small>`;
  $('c-pay').disabled = false;
  $('c-turbo').classList.toggle('on', state.turbo);
  $('c-auto').classList.toggle('on', !!agent);
  $('c-auto').textContent = agent ? `AGENT ${agent.left === Infinity ? '∞' : agent.left} · STOP` : 'AGENTIC MODE';
  const sp = $('c-spin');
  sp.textContent = fs ? `FREE SPIN ${fs.total - fs.left + 1}/${fs.total}` : busy ? '. . .' : 'SPIN';
  sp.classList.toggle('stop', !!agent);
  sp.disabled = (busy && !agent) || !!fs;
  if (agent) { sp.textContent = 'STOP AGENT'; sp.disabled = false; }
  $('m-back').disabled = busy || !!fs || !!agent;
}
function renderKernel() {
  const k = state.kernel;
  $('k-proved').textContent = fmt(k.proved); $('k-star').textContent = fmt(k.star); $('k-void').textContent = fmt(k.voided);
  $('klog').innerHTML = k.log.length ? k.log.map((e) => `<div class="${e[0]}" title="${esc(e[1])}">${esc(e[1])}</div>`).join('') : '<div class="d">nothing yet. the kernel is waiting.</div>';
}
function kernelLog(cls, text) { state.kernel.log.unshift([cls, text]); state.kernel.log = state.kernel.log.slice(0, 60); }
function session() {
  const s = state.stats, burned = s.wagered, kwh = s.kwh;
  return {
    burned, kwh, water: kwh * L_PER_KWH, net: s.gUsd - s.wUsd, rtp: s.wUsd ? s.gUsd / s.wUsd : 0,
    valuation: 1e7 + s.wUsd * 2.5e5 * (1 + s.headlines / 25),
    minutes: Math.max(1, Math.round((Date.now() - s.started) / 60000)),
  };
}
function renderMeters() {
  const x = session(), s = state.stats;
  const rows = [
    ['spins', `${fmt(s.spins)} (${fmt(s.auto)} agentic)`],
    ['tokens burned', big(x.burned)],
    ['energy', `${x.kwh.toFixed(1)} kWh`],
    ['cooling water', `${x.water.toFixed(1)} L`],
    ['net', `${x.net >= 0 ? '+' : '-'}${usd(Math.abs(x.net))}`],
    ['realized RTP', s.wUsd ? (x.rtp * 100).toFixed(1) + '%' : '—'],
    ['losses disguised as wins', fmt(s.ldw)],
    ['funding raised', usd(state.raised, 0)],
    ['valuation', usd(x.valuation, 0)],
  ];
  $('meters').innerHTML = rows.map(([a, b]) => `<span>${a}</span><span>${esc(b)}</span>`).join('');
  $('s-agent').textContent = agent ? `AGENT RUNNING` : fs ? `SERIES A` : '';
}
function renderMachine() {
  $('m-board').innerHTML = boardHTML(cur.m);
  renderReels(); renderStatus(); renderTerm(); renderLeds(); renderControls(); renderKernel(); renderMeters();
}

// ---------------------------------------------------------------- navigation
function show(id) { for (const v of document.querySelectorAll('.view')) v.classList.toggle('on', v.id === id); window.scrollTo(0, 0); }
async function enterMachine(id, el) {
  const m = MACHINES.find((x) => x.id === id);
  sfx.coin();
  if (el && !reduced) { el.classList.add('zoom'); await sleep(430); el.classList.remove('zoom'); }
  cur = { m, strips: STRIPS[id] };
  state.machine = id;
  view = { pos: [0, 1, 2, 3, 4].map((r) => Math.floor(Math.random() * cur.strips[r].length)), moving: Array(5).fill(false), hl: new Map(), status: [['PLACE YOUR BET', 'd']], term: [] };
  termPush([['-- ', 'd'], [m.name, 'c'], [` · ${m.room} · RTP ${(RTP[id].total * 100).toFixed(1)}% (exact)`, 'd']]);
  termPush([['-- 20 lines · sorry is WILD · 3+ QED = SERIES A', 'd']]);
  show('machine');
  renderMachine();
  save();
  if (state.credits < betsFor(m)[0]) cashier(true);
}
function leaveMachine() {
  if (busy || fs || agent) return;
  if (state.credits > 0) { state.wallet += state.credits; state.credits = 0; sfx.coin(); }
  state.machine = null; cur = null; save();
  show('floor'); renderFloor();
}

// ---------------------------------------------------------------- modal
let modalResolve = null, modalAct = null;
function modal(html, onAct) {
  $('mbox').innerHTML = html;
  $('modal').classList.add('on');
  modalAct = onAct || null;
  const f = $('mbox').querySelector('[data-act]'); if (f) f.focus({ preventScroll: true });
  return new Promise((res) => { modalResolve = res; });
}
function closeModal(act) {
  $('modal').classList.remove('on');
  const r = modalResolve; modalResolve = null; modalAct = null;
  if (r) r(act);
}
$('mbox').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act;
  if (modalAct && modalAct(act, b) === true) return; // handler kept it open
  closeModal(act);
});
document.addEventListener('keydown', (e) => {
  if ($('modal').classList.contains('on')) { if (e.key === 'Escape') closeModal('close'); return; }
  if (!cur || !$('machine').classList.contains('on')) return;
  if ((e.key === ' ' || e.key === 'Enter') && (e.target === document.body || e.target.id === 'c-spin')) { e.preventDefault(); spinClick(); }
});

// ---------------------------------------------------------------- cashier
function cashier(firstTime = false) {
  const m = cur.m;
  const draw = () => `
    <h2 class="a">CASHIER</h2>
    ${firstTime ? '<p>Move tokens from your wallet into this machine. Credits only exist inside the machine, like a real slot.</p>' : ''}
    <div class="meters">
      <span>wallet</span><span class="a">${fmt(state.wallet)} tok · ${usd(tokUsd(state.wallet))}</span>
      <span>machine credit</span><span class="c">${fmt(state.credits)} tok</span>
      <span>current bet</span><span>${fmt(bet())} tok / spin</span>
    </div>
    <p class="d">Deposit:</p>
    <div class="opts">
      ${[10, 25, 50].map((p) => `<button class="btn amber" data-act="dep:${p}" ${state.wallet < 1 ? 'disabled' : ''}>${p}%</button>`).join('')}
      ${[20, 100].map((n) => `<button class="btn amber" data-act="spins:${n}" ${state.wallet < bet() ? 'disabled' : ''}>${n} spins</button>`).join('')}
      <button class="btn amber" data-act="dep:100" ${state.wallet < 1 ? 'disabled' : ''}>ALL IN</button>
    </div>
    <div class="row">
      <button class="btn" data-act="out" ${state.credits < 1 ? 'disabled' : ''}>CASH OUT ALL</button>
      <button class="btn" data-act="close">DONE</button>
    </div>
    ${state.wallet + state.credits < betsFor(m)[0] ? `<p class="r">You can't cover the minimum bet here (${fmt(betsFor(m)[0])} tok).</p>` : ''}`;
  return modal(draw(), (act) => {
    const [k, v] = act.split(':');
    let amt = 0;
    if (k === 'dep') amt = v === '100' ? state.wallet : Math.floor((state.wallet * Number(v)) / 100);
    if (k === 'spins') amt = Math.min(state.wallet, bet() * Number(v));
    if (amt > 0) { state.wallet -= amt; state.credits += amt; sfx.coin(); }
    if (k === 'out') { state.wallet += state.credits; state.credits = 0; sfx.coin(); }
    if (k === 'dep' || k === 'spins' || k === 'out') { firstTime = false; $('mbox').innerHTML = draw(); renderLeds(); save(); return true; }
    return false;
  }).then(() => { renderLeds(); renderControls(); });
}

// ---------------------------------------------------------------- paytable
function paytable() {
  const m = cur.m, lb = bet() / LINES.length, ex = RTP[m.id];
  const syms = Object.keys(m.pays).reverse();
  const rows = syms.map((s) => `<tr><td><span class="${TIER[s]}">${esc(s)}</span>${s === WILD ? ' <span class="d">wild</span>' : ''}</td>${m.pays[s].map((p) => `<td>${big(p * lb)}</td>`).join('')}</tr>`).join('');
  const sc = [3, 4, 5].map((k) => `<tr><td><span class="s-scat">QED</span> ×${k}</td><td colspan="3">${big(m.scatterPays[k] * bet())} + ${m.freeSpins[k][0]} free spins at ×${m.freeSpins[k][1]}</td></tr>`).join('');
  const jp = JACKPOTS.map((j) => `<tr><td>${j.tier} · ${esc(j.name)}</td><td colspan="3">1 in ${big(1 / jackpotChance(m, j, bet(), tpu()))}${j.pays ? '' : ' <span class="r">(payout pending peer review)</span>'}</td></tr>`).join('');
  modal(`
    <h2>PAYTABLE · ${esc(m.name)}</h2>
    <p class="d">Wins pay left to right on 20 fixed lines, in tokens at your bet of ${fmt(bet())} (${fmt(lb)} per line). <span class="s-wild">sorry</span> substitutes for any tactic, but the kernel audits every line that used it and voids ${Math.round(m.audit * 100)}% of them. <span class="s-scat">QED</span> pays anywhere.</p>
    <table class="pt"><tr><td class="d">tactic</td><td class="d">×3</td><td class="d">×4</td><td class="d">×5</td></tr>${rows}${sc}</table>
    <p class="d" style="margin-top:12px">LINKED PROGRESSIVE (mystery trigger, odds scale with bet):</p>
    <table class="pt">${jp}</table>
    <p class="d" style="margin-top:12px">MATH, computed from the actual reel strips (${cur.strips.map((s) => s.length).join('/')} stops):<br>
      RTP ${(ex.total * 100).toFixed(2)}% = lines ${(ex.line * 100).toFixed(1)}% + QED ${(ex.scat * 100).toFixed(1)}% + free spins ${(ex.fs * 100).toFixed(1)}% + jackpots ${(ex.jp * 100).toFixed(2)}%.
      The other ${(100 - ex.total * 100).toFixed(1)}% is returned as heat. SERIES A triggers 1 in ${Math.round(1 / ex.trigger)} spins. BUY BENCHMARK costs ${ex.buyPrice}× your bet.</p>
    <p class="d">Since 2021, UK online slots may not offer autoplay, turbo spins, or celebrate wins smaller than the stake. This machine has all three. They're called AGENTIC MODE, --no-verify and PROGRESS!</p>
    <div class="row"><button class="btn" data-act="close">CLOSE</button></div>`);
}

// ---------------------------------------------------------------- spinning
let busy = false, fs = null, agent = null, cycleTimer = null;

function stopCycle() { clearInterval(cycleTimer); cycleTimer = null; }
function cellsOf(res) {
  const all = new Map(), lines = [];
  for (const w of res.wins) {
    const cells = LINES[w.line].slice(0, w.count).map((row, r) => `${row},${r}`);
    const cls = w.voided ? 'hlr' : 'hl';
    lines.push({ w, cells, cls });
    for (const c of cells) if (!all.has(c) || cls === 'hl') all.set(c, cls);
  }
  if (res.nScat >= 3 || (res.scatterWin > 0)) for (const [y, x] of res.scatterCells) all.set(`${y},${x}`, 'hla');
  return { all, lines };
}

async function animate(res) {
  const t0 = performance.now(), turbo = state.turbo;
  if (reduced) { view.pos = res.stops.slice(); renderReels(); sfx.stop(); await sleep(turbo ? 60 : 200); return; }
  const speed = turbo ? 45 : 24, base = turbo ? 200 : 800, step = turbo ? 60 : 260;
  const stopAt = []; let extra = 0, scat = 0, teased = false;
  for (let r = 0; r < 5; r++) {
    if (!turbo && scat >= 2 && r >= 2) { extra += 850; teased = true; }
    stopAt.push(base + r * step + extra);
    scat += [0, 1, 2].filter((y) => res.grid[y][r] === SCAT).length;
  }
  view.moving = Array(5).fill(true);
  let lastIdx = view.pos.slice(), stopped = Array(5).fill(false), shownTease = false;
  await new Promise((done) => {
    const frame = () => {
      const t = performance.now() - t0;
      for (let r = 0; r < 5; r++) {
        if (stopped[r]) continue;
        if (t >= stopAt[r]) { view.pos[r] = res.stops[r]; view.moving[r] = false; stopped[r] = true; sfx.stop(); continue; }
        view.pos[r] = res.stops[r] + Math.ceil(((stopAt[r] - t) * speed) / 1000);
        if (view.pos[r] !== lastIdx[r]) { lastIdx[r] = view.pos[r]; sfx.tick(); }
      }
      if (teased && !shownTease && stopped[1] && t > stopAt[1]) {
        const seen = [0, 1, 2, 3, 4].filter((r) => stopped[r]).reduce((s, r) => s + [0, 1, 2].filter((y) => res.grid[y][r] === SCAT).length, 0);
        if (seen >= 2) { shownTease = true; view.status = [['SO CLOSE… ', 'a blink'], ['QED · QED · ', 'a'], ['?', 'a blink']]; renderStatus(); sfx.near(); }
      }
      renderReels();
      if (stopped.every(Boolean)) done(); else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

function spinClick() {
  if (agent) { agent = null; view.status = [['AGENT STOPPED. ', 'r'], ['it had a lot more ideas.', 'd']]; renderStatus(); renderControls(); renderMeters(); return; }
  if (busy || fs) return;
  doSpin();
}

async function doSpin() {
  const m = cur.m, b = bet(), free = !!fs;
  if (!free && state.credits < b) { await insufficient(); return; }
  busy = true; stopCycle(); view.hl = new Map();
  if (!free) {
    state.credits -= b; spend(b); state.stats.spins++;
    if (agent) state.stats.auto++;
    for (const k of ['grand', 'major', 'minor', 'mini']) state.pools[k] += tokUsd(b) * 0.0025;
  }
  renderLeds(0); renderControls();
  const goal = pick(m.goals);
  termPush([['> ', 'd'], [goal, 'c']]);
  view.status = free ? [[`SERIES A · FREE SPIN ${fs.total - fs.left + 1}/${fs.total} · ×${fs.mult}`, 'a b'], [' (VC money)', 'd']] : [['SPINNING… ', 'c'], [`burning ${fmt(b)} tokens`, 'd']];
  renderStatus();

  const res = spin(m, cur.strips, b, free ? { free: true, mult: fs.mult } : { tpu: tpu() });
  await animate(res);
  termPush([['> ', 'd'], ...res.grid[1].flatMap((s, i) => [[s, TIER[s]], ...(i < 4 ? [[' · ', 'd']] : [])])]);

  // --- settle
  let win = res.win;
  const paid = res.wins.filter((w) => !w.voided), voided = res.wins.filter((w) => w.voided);
  const clean = paid.some((w) => !w.wild), star = !clean && paid.length > 0;
  earn(win);
  if (fs) fs.won += win;

  for (const v of voided) {
    state.kernel.voided++;
    kernelLog('r', `✗ line ${v.line + 1} voided: declaration uses 'sorry'`);
  }
  if (voided.length) termPush([['error: ', 'r'], ["declaration uses 'sorry'", 'r'], [` · ${voided.length} line${voided.length > 1 ? 's' : ''} voided`, 'd']]);

  const x = win / b;
  if (paid.length) {
    const lemma = pick(LEMMAS[x < 1 ? 0 : x < 10 ? 1 : x < 50 ? 2 : 3]);
    if (clean) { state.kernel.proved++; kernelLog('c', `✓ ${lemma}`); } else { state.kernel.star++; kernelLog('r', `✓* ${lemma}  (uses sorry)`); }
    termPush([[star ? 'goals accomplished* ' : 'no goals ✓ ', star ? 'r' : 'c b'], [`proved: ${lemma}`, 'd']]);
  } else if (res.scatterWin) {
    state.kernel.scatterOnly++;
    kernelLog('d', `· QED ×${res.nScat} on screen. nothing was actually proved`);
    termPush([[`QED ×${res.nScat}`, 'a'], [' (decorative. nothing was proved)', 'd']]);
  } else if (!voided.length) {
    const near = res.nScat === 2 || (res.grid[1][0] === res.grid[1][1] && ['exact?', 'aesop', 'induction'].includes(res.grid[1][0]));
    termPush(near ? [['unsolved goals: 1 ', 'a'], ['SO CLOSE!', 'a blink']] : [['error: ', 'r'], [pick(ERRORS), 'd']]);
    if (near) sfx.near();
  }

  // --- presentation
  if (win > 0) state.stats.lossStreak = 0; else state.stats.lossStreak++;
  if (win > state.stats.biggest) { state.stats.biggest = win; state.stats.biggestOn = m.name; }
  const { all, lines } = cellsOf(res);
  view.hl = all; renderReels();
  if (lines.length + (res.scatterWin ? 1 : 0) > 1) {
    let i = 0;
    cycleTimer = setInterval(() => {
      const L = lines[i % lines.length]; i++;
      view.hl = new Map(L.cells.map((c) => [c, L.cls])); renderReels();
      view.status = L.w.voided ? [[`LINE ${L.w.line + 1} · ${L.w.sym} ×${L.w.count} · VOIDED BY KERNEL`, 'r']] : [[`LINE ${L.w.line + 1} · `, 'd'], [`${L.w.sym} ×${L.w.count}`, TIER[L.w.sym]], [` · ${fmt(L.w.tokens)} tok`, 'c']];
      renderStatus();
    }, 1100);
  }
  if (win > 0 && win < b && !free) {
    state.stats.ldw++;
    view.status = [['PROGRESS! ', 'c b glow blink'], [`+${fmt(win)} tok `, 'c'], [`(you bet ${fmt(b)})`, 'd']];
    sfx.win(3);
    if (Math.random() < 0.12) headline(`${model().name} makes "significant progress" on ${pick(CLAIMS[m.id])}`);
  } else if (win > 0) {
    const label = x >= 50 ? 'MEGA PROOF!!! ' : x >= 15 ? 'BIG WIN!! ' : 'WIN ';
    view.status = [[label, x >= 15 ? 'c b glow blink' : 'c b'], [`${fmt(win)} tok`, 'c'], [x >= 2 ? `  (${x.toFixed(1)}× bet)` : '', 'd']];
    sfx.win(x >= 15 ? 6 : 4);
    if (x >= 15) { $('cabinet').classList.remove('flash'); void $('cabinet').offsetWidth; $('cabinet').classList.add('flash'); if (navigator.vibrate) navigator.vibrate([40, 40, 80]); }
    if (x >= 10) headline(`${model().name} ${pick(['CRACKS', 'SOLVES', 'DEMOLISHES', 'MAKES HISTORY ON'])} ${pick(CLAIMS[m.id]).toUpperCase()}: "${pick(['This changes everything', 'We are so back', 'Mathematicians in shambles', 'AGI is here', 'Proof coming soon'])}"`);
  } else if (voided.length) {
    view.status = [['KERNEL SAYS NO. ', 'r b'], ["declaration uses 'sorry'", 'r']];
    $('cabinet').classList.remove('shake'); void $('cabinet').offsetWidth; $('cabinet').classList.add('shake');
    sfx.sad();
    if (Math.random() < 0.4) headline(`Correction: ${model().name}'s proof of ${pick(CLAIMS[m.id])} "used sorry". Lab calls it "a formatting issue"`);
  } else {
    view.status = free ? [[`SERIES A · ${fs.left - 1} spins left · VC money so far ${fmt(fs.won)}`, 'a']] : [['no goals closed. ', 'd'], ['spin again?', 'c']];
    if (!free && state.stats.lossStreak > 0 && state.stats.lossStreak % 25 === 0) headline(`${model().name} is "thinking harder" about ${pick(CLAIMS[m.id])} (${state.stats.lossStreak} attempts and counting)`);
  }
  renderStatus(); countUp(win);

  // --- features
  if (res.fs) {
    const [n, mult] = res.fs;
    fs = { left: n, total: n, mult, won: 0 };
    state.stats.fs++;
    sfx.siren();
    view.status = [['QED ×' + res.nScat + '! SERIES A CLOSED · ', 'a b blink'], [`${n} free spins at ×${mult}`, 'a']];
    renderStatus();
    termPush([['-- VCs have agreed to fund ', 'a'], [`${n} more attempts`, 'a b']]);
    headline(`VCs close Series A for a prover that has proved ${state.kernel.proved} theorems (${state.kernel.star} with sorry)`);
    await sleep(state.turbo ? 700 : 1800);
  } else if (fs) {
    fs.left--;
  }
  if (res.jackpot) await jackpot(res.jackpot, b);
  if (!free && Math.random() < 1 / 40000) await poincare();

  busy = false;
  save(); renderLeds(); renderControls(); renderKernel(); renderMeters();
  await next(b, win);
}

function countUp(win) {
  if (!win) { $('l-win').textContent = '0'; return; }
  if (reduced || state.turbo) { $('l-win').textContent = fmt(win); return; }
  const t0 = performance.now(), dur = Math.min(1400, 300 + Math.log10(win + 1) * 160);
  const f = () => { const p = Math.min(1, (performance.now() - t0) / dur); $('l-win').textContent = fmt(win * p); if (p < 1) requestAnimationFrame(f); };
  requestAnimationFrame(f);
}

async function next(b, win) {
  // free spins play themselves out
  if (fs) {
    if (fs.left > 0) { await sleep(state.turbo ? 250 : 750); return doSpin(); }
    const done = fs; fs = null;
    renderControls(); renderLeds();
    termPush([['-- SERIES A spent. VC money returned: ', 'a'], [`${fmt(done.won)} tok`, 'a b']]);
    if (!agent) await modal(`<h2 class="a">SERIES A COMPLETE</h2><p>${done.total} free spins at ×${done.mult} returned <span class="a">${fmt(done.won)} tokens</span> (${(done.won / b).toFixed(1)}× your bet).</p><p class="d">The VCs expect 100×. They'll be in touch.</p><div class="row"><button class="btn amber" data-act="ok">BACK TO SPINNING</button></div>`);
    else await sleep(900);
  }
  // reality check, like regulated casinos
  if (state.stats.spins - state.lastReality >= 100) {
    state.lastReality = state.stats.spins;
    const x = session();
    const act = await modal(`<h2 class="a">REALITY CHECK</h2>
      <p>You've been spinning for ${x.minutes} min (${fmt(state.stats.spins)} spins${agent ? ', the agent did most of them' : ''}).</p>
      <div class="meters"><span>tokens burned</span><span>${big(x.burned)}</span><span>energy</span><span>${x.kwh.toFixed(1)} kWh ≈ ${fmt(x.kwh / 0.1)} kettles boiled</span><span>cooling water</span><span>${x.water.toFixed(1)} L ≈ ${(x.water / 150).toFixed(2)} bathtubs</span><span>net</span><span>${x.net >= 0 ? '+' : '-'}${usd(Math.abs(x.net))}</span><span>theorems proved</span><span>${state.kernel.proved} (+${state.kernel.star} with sorry)</span></div>
      <div class="row"><button class="btn" data-act="go">KEEP SPINNING</button><button class="btn amber" data-act="out">CASH OUT</button></div>`);
    if (act === 'out') { agent = null; renderControls(); leaveMachine(); return; }
  }
  // agentic mode
  if (agent) {
    agent.left--;
    const m = cur.m;
    let why = null;
    if (agent.left <= 0) why = 'spin budget used up';
    else if (agent.stopWin && win >= agent.stopWin * b) why = `hit a ${(win / b).toFixed(0)}× win`;
    else if (agent.loss && state.credits <= agent.start * (1 - agent.loss)) why = 'loss limit reached';
    else if (state.credits < b) why = 'out of credit';
    if (why) {
      agent = null;
      termPush([['-- agent stopped: ', 'd'], [why, 'a']]);
      renderControls(); renderMeters();
      if (state.credits < b && state.wallet + state.credits < betsFor(m)[0]) await broke();
      return;
    }
    renderControls();
    await sleep(state.turbo ? 90 : 320);
    if (agent) return doSpin();
    return;
  }
  if (state.credits < betsFor(cur.m)[0] && state.wallet + state.credits < betsFor(cur.m)[0]) await broke();
}

async function insufficient() {
  const m = cur.m;
  if (state.wallet + state.credits < betsFor(m)[0]) return broke();
  if (state.wallet > 0) { termPush([['insufficient credit. ', 'r'], ['visit the cashier.', 'd']]); return cashier(); }
  termPush([['insufficient credit for this bet. ', 'r'], ['lower your bet.', 'd']]);
}

// ---------------------------------------------------------------- jackpots
async function jackpot(id, b) {
  const j = JACKPOTS.find((x) => x.id === id);
  if (id === 'nano') {
    earn(1);
    state.kernel.proved++; kernelLog('c', '✓ 2 + 2 = 4  (NANO JACKPOT)');
    termPush([['NANO JACKPOT ', 'a b'], ['2 + 2 = 4 · +1 tok', 'a']]);
    headline(`BREAKTHROUGH: ${model().name} proves 2 + 2 = 4. "A new era for mathematics"`);
    return;
  }
  sfx.siren();
  if (id === 'micro') {
    const prize = erdosPrize(), tok = Math.round(prize * tpu());
    const lit = Math.random() < 0.5;
    earn(tok);
    state.jackpots.push({ tier: j.tier, name: j.name, usd: prize, at: Date.now() });
    kernelLog('a', `✓ Erdős problem · $${prize}${lit ? ' (found in a 1987 paper)' : ''}`);
    headline(lit ? `${model().name} "solves" an Erdős problem. It was already solved in 1987. Prize paid anyway` : `${model().name} solves an Erdős problem worth $${prize}. Erdős unavailable for comment`);
    agentPause();
    await modal(`<h2 class="a">MICRO JACKPOT · ERDŐS PRIZE</h2><p>You won Erdős's cash prize: <span class="a">${usd(prize, 0)}</span> = ${fmt(tok)} tokens.</p>${lit ? '<p class="d">Small print: a literature search shows it was solved in a 1987 paper. The prize was paid anyway, because literature review is hard.</p>' : '<p class="d">Erdős offered real cash prizes for his problems, from $25 to $10,000. Most were small.</p>'}<div class="row"><button class="btn amber" data-act="ok">COLLECT</button></div>`);
    return;
  }
  agentPause();
  const pool = state.pools[id];
  if (!j.pays) {
    state.peer.push({ name: j.name, usd: pool, at: Date.now() });
    headline(`${model().name} CLAIMS ${j.name.toUpperCase()}. Payout of ${usd(pool, 0)} "pending peer review"`);
    kernelLog('a', `? ${j.name} · submitted for peer review`);
    const p = modal(`<h2 class="a">${j.tier} JACKPOT · ${esc(j.name.toUpperCase())}</h2>
      <p>The machine lights up. The siren goes off. You won <span class="a">${usd(pool)}</span>.</p>
      <p>PAYOUT STATUS: <span class="a">pending peer review</span></p>
      <div class="bar"><i id="pr"></i></div>
      <p class="d" id="prmsg">submitting to referees…</p>
      <div class="row"><button class="btn" data-act="ok">WAIT FOR REVIEW (forever)</button></div>`);
    requestAnimationFrame(() => { const el = $('pr'); if (el) el.style.width = '99%'; });
    setTimeout(() => { const el = $('prmsg'); if (el) el.textContent = 'Reviewer 2 has requested major revisions. Estimated payout: never.'; }, 3200);
    return p;
  }
  const tok = Math.round(pool * tpu());
  earn(tok); state.pools[id] = j.usd;
  state.jackpots.push({ tier: j.tier, name: j.name, usd: pool, at: Date.now() });
  state.kernel.star++; kernelLog('a', `✓* ${j.name} (pending formal verification)`);
  headline(`${model().name} WINS THE ${j.name.toUpperCase()} PRIZE. Mathematicians: "we'll need a few years to check"`);
  return modal(`<h2 class="a">${j.tier} JACKPOT · ${esc(j.name.toUpperCase())}</h2><p>You hit the ${esc(j.name)} prize: <span class="a">${usd(pool)}</span> = ${fmt(tok)} tokens. (${esc(j.src)}.)</p><p class="d">The kernel has not checked the proof. Nobody has. The money cleared anyway.</p><div class="row"><button class="btn amber" data-act="ok">COLLECT</button></div>`);
}
function agentPause() { if (agent) { agent = null; termPush([['-- agent paused: jackpot', 'a']]); renderControls(); } }
function poincare() {
  agentPause();
  sfx.siren();
  headline(`${model().name} proves the Poincaré conjecture. Perelman did it in 2003 and turned down the $1M`);
  return modal(`<h2 class="a">POINCARÉ CONJECTURE!</h2><p>Your machine proved the Poincaré conjecture, the only Millennium Prize problem ever solved.</p><p>Unfortunately Grigori Perelman proved it in 2003, and he turned down the $1,000,000 too.</p><p class="d">Payout: $0. The winner has declined the prize and gone mushroom picking.</p><div class="row"><button class="btn" data-act="ok">RESPECT</button></div>`);
}

// ---------------------------------------------------------------- buy feature + agentic
async function buyBench() {
  const m = cur.m, price = RTP[m.id].buyPrice * bet();
  const [n, mult] = m.freeSpins[3];
  const act = await modal(`<h2 class="a">BUY BENCHMARK</h2><p>Skip the grind and buy your way into SERIES A: <span class="a">${n} free spins at ×${mult}</span>.</p>
    <div class="meters"><span>price</span><span class="a">${fmt(price)} tok (${RTP[m.id].buyPrice}× bet)</span><span>your credit</span><span>${fmt(state.credits)} tok</span></div>
    <p class="d">Real slots call this a "bonus buy". Here it's priced at the same ${(m.target * 100).toFixed(0)}% return as the rest of the machine, so it's exactly as bad a deal, just faster. Like buying a benchmark score.</p>
    <div class="row"><button class="btn amber" data-act="buy" ${state.credits < price ? 'disabled' : ''}>BUY IT</button><button class="btn" data-act="close">NO</button></div>`);
  if (act !== 'buy' || state.credits < price) return;
  state.credits -= price; spend(price); state.stats.buys++;
  fs = { left: n, total: n, mult, won: 0 };
  headline(`${model().name} posts record benchmark score. Methodology: "we paid for it"`);
  termPush([['-- benchmark purchased. ', 'a'], [`${n} free spins at ×${mult}`, 'a b']]);
  renderLeds(); renderControls(); save();
  await sleep(400);
  doSpin();
}
async function agentic() {
  if (agent) { agent = null; renderControls(); renderMeters(); return; }
  let cfg = { n: 50, win: 0, loss: 0 };
  const draw = () => `<h2>AGENTIC MODE</h2>
    <p>Hand the lever to the agent. It will keep spinning without asking you, which is the whole point of agents.</p>
    <p class="d">Number of spins</p>
    <div class="opts">${[10, 25, 50, 100, 500, Infinity].map((n) => `<button class="btn ${cfg.n === n ? 'on' : ''}" data-act="n:${n}">${n === Infinity ? '∞' : n}</button>`).join('')}</div>
    <p class="d">Stop if a single win is at least</p>
    <div class="opts">${[0, 10, 50, 100].map((v) => `<button class="btn ${cfg.win === v ? 'on' : ''}" data-act="w:${v}">${v ? v + '× bet' : 'never'}</button>`).join('')}</div>
    <p class="d">Stop if credit drops by</p>
    <div class="opts">${[0, 0.25, 0.5].map((v) => `<button class="btn ${cfg.loss === v ? 'on' : ''}" data-act="l:${v}">${v ? v * 100 + '%' : 'never'}</button>`).join('')}</div>
    <p class="d">Autoplay was banned on UK online slots in 2021. We rebranded it.</p>
    <div class="row"><button class="btn on" data-act="go">START AGENT</button><button class="btn" data-act="close">CANCEL</button></div>`;
  const act = await modal(draw(), (a) => {
    const [k, v] = a.split(':');
    if (k === 'n') cfg.n = Number(v); else if (k === 'w') cfg.win = Number(v); else if (k === 'l') cfg.loss = Number(v); else return false;
    $('mbox').innerHTML = draw(); return true;
  });
  if (act !== 'go') return;
  if (state.credits < bet()) { await insufficient(); if (state.credits < bet()) return; }
  agent = { left: cfg.n, stopWin: cfg.win, loss: cfg.loss, start: state.credits };
  termPush([['-- agent started: ', 'd'], [`${cfg.n === Infinity ? '∞' : cfg.n} spins, no questions asked`, 'c']]);
  renderControls(); renderMeters();
  doSpin();
}

// ---------------------------------------------------------------- broke → raise → receipt
async function broke() {
  const m = cur ? cur.m : null;
  const total = state.wallet + state.credits;
  const canElsewhere = total >= Math.min(...MACHINES.map((x) => betsFor(x)[0]));
  const round = ROUNDS[state.rounds];
  const x = session();
  if (round) {
    const post = x.valuation;
    const act = await modal(`<h2 class="r">OUT OF COMPUTE</h2>
      <p>${m ? `You can't cover the ${fmt(betsFor(m)[0])} token minimum on ${esc(m.name)}.` : 'Your wallet is empty.'} Good news: burning money is a growth metric.</p>
      <pre>${esc(pitch(round, post))}</pre>
      <div class="row"><button class="btn amber" data-act="raise">PITCH THE VCs</button>${canElsewhere && m ? '<button class="btn" data-act="floor">TRY A CHEAPER MACHINE</button>' : ''}<button class="btn red" data-act="receipt">GIVE UP · RECEIPT</button></div>`);
    if (act === 'raise') {
      state.rounds++; state.raised += round.usd;
      state.wallet += Math.round(round.usd * tpu());
      headline(`ProverCo raises ${usd(round.usd, 0)} ${round.name} at a ${usd(post, 0)} valuation after burning ${big(x.burned)} tokens`);
      sfx.siren(); save();
      await modal(`<h2 class="a">${round.name} CLOSED</h2><p><span class="a">${usd(round.usd, 0)}</span> (${fmt(round.usd * tpu())} tokens) wired to your wallet at a ${usd(post, 0)} post-money valuation.</p><p class="d">${esc(round.note)}</p><div class="row"><button class="btn amber" data-act="ok">BACK TO THE MACHINES</button></div>`);
      if (cur) { renderLeds(); renderMeters(); if (state.credits < bet()) cashier(); } else renderFloor();
    } else if (act === 'floor') leaveMachine();
    else if (act === 'receipt') receipt(true);
    return;
  }
  if (canElsewhere && m) {
    const act = await modal(`<h2 class="r">OUT OF COMPUTE</h2><p>The VCs have stopped returning your calls. You still have ${fmt(total)} tokens, enough for a cheaper machine.</p><div class="row"><button class="btn" data-act="floor">TO THE FLOOR</button><button class="btn red" data-act="receipt">RECEIPT</button></div>`);
    if (act === 'floor') leaveMachine(); else if (act === 'receipt') receipt(true);
    return;
  }
  receipt(true);
}
function pitch(round, post) {
  const k = state.kernel, x = session();
  const L = (a, b = '') => '│ ' + (a.padEnd(10) + b).slice(0, 44).padEnd(44) + ' │';
  return [
    '┌─ PITCH DECK v' + (state.rounds + 1) + ' ' + '─'.repeat(30 - String(state.rounds + 1).length) + '┐',
    L('ProverCo: the casino of mathematics'),
    L(''),
    L('PROBLEM', 'math is unsolved'),
    L('SOLUTION', 'more compute'),
    L('TRACTION', `${k.proved + k.star} theorems*`),
    L('', `*${k.star} use sorry, ${k.voided} voided`),
    L('BURN', `${big(x.burned)} tok · ${x.kwh.toFixed(0)} kWh`),
    L('MOAT', 'vibes'),
    L('ASK', `${usd(round.usd, 0)} ${round.name}`),
    L('VALUATION', `${usd(post, 0)} post`),
    '└' + '─'.repeat(46) + '┘',
  ].join('\n');
}
function receiptText() {
  const s = state.stats, k = state.kernel, x = session();
  const W = 44, L = (a, b) => (a + ' '.repeat(Math.max(1, W - len(a) - len(String(b)))) + b);
  const rule = '-'.repeat(W);
  const lines = [
    center('ONE-ARMED PROVER', W), center('COMPUTE RECEIPT', W), rule,
    L('date', new Date().toISOString().slice(0, 16).replace('T', ' ')),
    L('model', model().name),
    L('session', `${x.minutes} min`),
    L('spins', `${fmt(s.spins)} (${fmt(s.auto)} agentic)`),
    L('tokens burned', fmt(x.burned)),
    L('tokens won back', fmt(s.won)),
    L('spent', usd(s.wUsd)),
    L('net', `${x.net >= 0 ? '+' : '-'}${usd(Math.abs(x.net))}`),
    L('realized RTP', s.wUsd ? (x.rtp * 100).toFixed(1) + '%' : '-'),
    L('energy', `${x.kwh.toFixed(1)} kWh`),
    L('', `≈ ${fmt(x.kwh / 0.1)} kettles boiled`),
    L('cooling water', `${x.water.toFixed(1)} L`),
    L('', `≈ ${(x.water / 150).toFixed(2)} bathtubs`),
    L('funding raised', usd(state.raised, 0)),
    L('valuation', usd(x.valuation, 0)),
    L('headlines generated', fmt(s.headlines)),
    L('free spin rounds', fmt(s.fs) + (s.buys ? ` (${s.buys} bought)` : '')),
    L('losses disguised as wins', fmt(s.ldw)),
    L('biggest win', s.biggest ? `${fmt(s.biggest)} tok` : '-'),
    rule,
    center('KERNEL VERDICT', W),
    L('theorems proved', fmt(k.proved)),
    L('proved* (used sorry)', fmt(k.star)),
    L('voided by kernel', fmt(k.voided)),
    L('"QED" with no proof', fmt(k.scatterOnly)),
    ...state.jackpots.map((j) => L(`${j.tier}: ${j.name}`, usd(j.usd, 0))),
    ...state.peer.map((p) => L(`${p.name}`, 'pending review')),
    rule,
    center('Meanwhile, a grad student proved it', W),
    center('on a napkin.', W),
    '',
    center('THANK YOU FOR PLAYING', W),
  ];
  return lines.join('\n');
}
async function receipt(gameOver = false) {
  if (gameOver) { state.over = true; agent = null; save(); }
  const txt = receiptText();
  const act = await modal(`<h2 class="${gameOver ? 'r' : ''}">${gameOver ? 'GAME OVER · ' : ''}COMPUTE RECEIPT</h2><pre>${esc(txt)}</pre>
    <div class="row"><button class="btn" data-act="copy">COPY</button>${gameOver ? '<button class="btn amber" data-act="new">NEW GAME</button>' : '<button class="btn" data-act="close">CLOSE</button>'}</div>`,
  (a, b) => {
    if (a === 'copy') {
      navigator.clipboard?.writeText(txt + '\n\nhttps://badprompts.pages.dev/one-armed-prover/').then(() => { b.textContent = 'COPIED'; }, () => { b.textContent = 'COPY FAILED'; });
      return true;
    }
    return false;
  });
  if (act === 'new' || (gameOver && act === 'close')) newGame();
}
function newGame() {
  const keep = { sound: state.sound, turbo: state.turbo };
  state = { ...fresh(), ...keep };
  fs = null; agent = null; busy = false; stopCycle();
  save(); cur = null; show('floor'); renderFloor();
  headline(`New prover startup launches with ${usd(START_USD, 0)} of API credit and a dream`);
}

// ---------------------------------------------------------------- wiring
$('m-back').onclick = leaveMachine;
$('c-spin').onclick = spinClick;
$('c-cashier').onclick = () => cashier();
$('c-pay').onclick = paytable;
$('c-buy').onclick = buyBench;
$('c-auto').onclick = agentic;
$('c-turbo').onclick = () => { state.turbo = !state.turbo; renderControls(); save(); };
$('c-minus').onclick = () => { state.betIdx[cur.m.id] = Math.max(0, state.betIdx[cur.m.id] - 1); sfx.tick(); renderLeds(); renderControls(); $('m-board').innerHTML = boardHTML(cur.m); save(); };
$('c-plus').onclick = () => { state.betIdx[cur.m.id] = Math.min(betsFor(cur.m).length - 1, state.betIdx[cur.m.id] + 1); sfx.tick(); renderLeds(); renderControls(); $('m-board').innerHTML = boardHTML(cur.m); save(); };
$('f-receipt').onclick = () => receipt(false);
$('f-sound').onclick = () => { state.sound = !state.sound; save(); renderFloor(); };
$('f-reset').onclick = async () => {
  const act = await modal(`<h2 class="r">NEW GAME?</h2><p>Wipe your wallet, stats and kernel log and start again with ${usd(START_USD, 0)} of credit.</p><div class="row"><button class="btn red" data-act="yes">WIPE IT</button><button class="btn" data-act="close">CANCEL</button></div>`);
  if (act === 'yes') newGame();
};
document.addEventListener('click', (e) => { if (e.target.closest('[data-egg="poincare"]') && !$('modal').classList.contains('on')) poincare(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

// boot
renderTicker(false);
renderFloor();
if (state.machine && MACHINES.some((m) => m.id === state.machine)) {
  // credits stayed in the machine: return them to the wallet on reload
  state.wallet += state.credits; state.credits = 0; state.machine = null; save(); renderFloor();
}
if (state.over) receipt(true);

// test hooks: open with #debug to poke at features from the console
if (location.hash === '#debug') {
  window.oap = {
    get state() { return state; }, jackpot: (id) => jackpot(id, bet()), poincare, broke, receipt,
    fs: (n = 3) => { const [k, mult] = cur.m.freeSpins[n]; fs = { left: k, total: k, mult, won: 0 }; renderControls(); doSpin(); },
    drain: () => { state.wallet = 0; state.credits = 5000; renderLeds(); },
    reality: () => { state.lastReality = state.stats.spins - 100; },
  };
}
