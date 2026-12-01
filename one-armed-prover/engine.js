// ONE-ARMED PROVER — slot engine.
// Pure math, no DOM. Shared by the game (app.js) and the RTP tool (tools/rtp.js).
//
// It works like a real video slot:
//   * 5 reels x 3 rows, each reel a fixed weighted strip of symbols
//   * 20 fixed paylines, wins pay left to right, 3+ in a row
//   * WILD (`sorry`) substitutes for any tactic, SCATTER (`QED`) pays anywhere
//   * 3+ QED trigger free spins ("SERIES A") with a multiplier
//   * a linked "mystery" progressive jackpot, odds scale with your bet
// Satirical twist: every line win that used `sorry` gets audited by the kernel
// and may be voided ("declaration uses 'sorry'").

export const WILD = 'sorry';
export const SCAT = 'QED';
export const SYMS = ['rfl', 'simp', 'ring', 'norm_num', 'omega', 'linarith', 'induction', 'exact?', 'aesop', WILD, SCAT];

export const TOK_PER_USD = 40000; // reference pricing ($25 per 1M tokens) the bet ladders are defined at
export const START_USD = 200;

// 20 classic paylines (row index per reel; 0 = top, 1 = middle, 2 = bottom)
export const LINES = [
  [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2],
  [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [1, 0, 1, 2, 1],
  [1, 2, 1, 0, 1], [0, 1, 0, 1, 0], [2, 1, 2, 1, 2], [0, 1, 1, 1, 0], [2, 1, 1, 1, 2],
  [1, 1, 0, 1, 1], [1, 1, 2, 1, 1], [0, 0, 2, 0, 0], [2, 2, 0, 2, 2], [0, 2, 0, 2, 0],
];

// Linked progressive across the whole floor. Odds are "1 in N" for a max-bet spin on
// a machine with boost 1; they scale with bet / maxBet and the machine's boost.
// Prize money is real (Clay, Beal, the Collatz bounty, Erdős's own cash prizes).
export const JACKPOTS = [
  { id: 'grand', tier: 'GRAND', name: 'P vs NP', usd: 1_000_000, odds: 1e12, pays: false, src: 'Clay Millennium Prize' },
  { id: 'major', tier: 'MAJOR', name: 'Riemann Hypothesis', usd: 1_000_000, odds: 1e11, pays: false, src: 'Clay Millennium Prize (same $1M)' },
  { id: 'minor', tier: 'MINOR', name: 'Beal conjecture', usd: 1_000_000, odds: 1e9, pays: true, src: 'offered by a Texas banker' },
  { id: 'mini', tier: 'MINI', name: 'Collatz conjecture', usd: 800_000, odds: 1e8, pays: true, src: '¥120M bounty (2021)' },
  { id: 'micro', tier: 'MICRO', name: 'an Erdős problem', usd: 0, odds: 2e4, pays: true, src: "Erdős's own cash prizes, $25–$10,000" },
  { id: 'nano', tier: 'NANO', name: '2 + 2 = 4', usd: 0, tokens: 1, odds: 30, pays: true, src: 'a breakthrough' },
];
// Erdős offered small prizes far more often than big ones
export const ERDOS_PRIZES = [[25, 30], [50, 25], [100, 20], [250, 10], [500, 7], [1000, 5], [3000, 1.5], [5000, 1], [10000, 0.5]];
export const ERDOS_MEAN = ERDOS_PRIZES.reduce((s, [v, w]) => s + v * w, 0) / ERDOS_PRIZES.reduce((s, [, w]) => s + w, 0);

// ---------- machines ----------
// weights: copies of each symbol per reel (index = reel). pays: multiples of the LINE bet for 3/4/5.
// scatterPays: multiples of the TOTAL bet for 0..5 QED. freeSpins: [spins, multiplier] for 3/4/5 QED.
// Pays were tuned with tools/rtp.js to hit the target RTP.
const W = (a, b, c, d, e) => [a, b, c, d, e];
export const MACHINES = [
  {
    id: 'nat', name: 'NATURAL NUMBERS', room: 'penny slots', vol: 'LOW', target: 0.96,
    bets: [200, 500, 1000, 2000, 5000], audit: 0.10, jp: { all: 0.05 },
    weights: {
      rfl: W(8, 8, 8, 8, 8), simp: W(8, 8, 8, 8, 8), ring: W(7, 7, 7, 7, 7), norm_num: W(7, 7, 7, 7, 7),
      omega: W(4, 4, 4, 4, 4), linarith: W(4, 4, 4, 4, 4), induction: W(3, 3, 3, 3, 3),
      'exact?': W(2, 2, 2, 2, 2), aesop: W(2, 2, 2, 2, 2), sorry: W(0, 3, 3, 3, 0), QED: W(1, 1, 1, 1, 1),
    },
    pays: {
      rfl: [12, 30, 120], simp: [12, 30, 120], ring: [15, 50, 150], norm_num: [10, 50, 150], omega: [25, 100, 300], linarith: [25, 100, 300], induction: [40, 150, 500], 'exact?': [50, 250, 1200], aesop: [100, 500, 2500], sorry: [120, 500, 5000],
    },
    scatterPays: [0, 0, 1, 2, 10, 50], freeSpins: { 3: [10, 2], 4: [15, 3], 5: [20, 5] },
    goals: ['⊢ 2 + 2 = 4', '⊢ ∀ n : ℕ, n + 0 = n', '⊢ ∀ n : ℕ, 0 + n = n', '⊢ ∀ a b : ℕ, a + b = b + a', '⊢ (3 : ℕ) < 5', '⊢ ∀ n : ℕ, n * 1 = n', '⊢ ∀ n : ℕ, n ≤ n + 1', '⊢ Even 1000'],
  },
  {
    id: 'real', name: 'REAL ANALYSIS', room: 'main floor', vol: 'MEDIUM', target: 0.95,
    bets: [1000, 2000, 5000, 10000, 20000], audit: 0.15, jp: { all: 0.2 },
    weights: {
      rfl: W(8, 8, 8, 8, 8), simp: W(8, 8, 8, 8, 8), ring: W(7, 7, 7, 7, 7), norm_num: W(7, 7, 7, 7, 7),
      omega: W(4, 4, 4, 4, 4), linarith: W(4, 4, 4, 4, 4), induction: W(3, 3, 3, 3, 3),
      'exact?': W(2, 2, 2, 2, 2), aesop: W(2, 2, 2, 2, 2), sorry: W(0, 2, 2, 2, 0), QED: W(1, 1, 1, 1, 1),
    },
    pays: {
      rfl: [15, 40, 120], simp: [15, 40, 120], ring: [20, 50, 200], norm_num: [20, 50, 200], omega: [40, 120, 400], linarith: [40, 120, 400], induction: [40, 150, 750], 'exact?': [80, 400, 2000], aesop: [100, 500, 3000], sorry: [200, 800, 8000],
    },
    scatterPays: [0, 0, 1, 2, 10, 50], freeSpins: { 3: [10, 2], 4: [15, 3], 5: [20, 5] },
    goals: ['⊢ ∀ x : ℝ, 0 ≤ x ^ 2', '⊢ ∀ x : ℝ, 0 ≤ |x|', '⊢ Continuous (fun x : ℝ => x)', '⊢ (0 : ℝ) < 1', '⊢ ∀ x y : ℝ, |x + y| ≤ |x| + |y|', '⊢ Real.exp 0 = 1', '⊢ Irrational (Real.sqrt 2)'],
  },
  {
    id: 'erdos', name: 'ERDŐS ROW', room: 'bonus slots', vol: 'HIGH', target: 0.94,
    bets: [2000, 5000, 10000, 25000, 50000], audit: 0.2, jp: { all: 0.3, micro: 5 },
    weights: {
      rfl: W(9, 9, 9, 9, 9), simp: W(9, 9, 9, 9, 9), ring: W(8, 8, 8, 8, 8), norm_num: W(8, 8, 8, 8, 8),
      omega: W(4, 4, 4, 4, 4), linarith: W(4, 4, 4, 4, 4), induction: W(3, 3, 3, 3, 3),
      'exact?': W(2, 2, 2, 2, 2), aesop: W(1, 1, 1, 1, 1), sorry: W(0, 2, 2, 2, 0), QED: W(2, 2, 2, 2, 2),
    },
    pays: {
      rfl: [6, 25, 100], simp: [8, 25, 100], ring: [10, 30, 100], norm_num: [10, 30, 120], omega: [25, 100, 300], linarith: [25, 100, 300], induction: [30, 150, 600], 'exact?': [60, 250, 1500], aesop: [120, 600, 3000], sorry: [150, 750, 7500],
    },
    scatterPays: [0, 0, 1, 3, 15, 100], freeSpins: { 3: [10, 3], 4: [15, 5], 5: [25, 10] },
    goals: ['⊢ Set.Infinite {p | Nat.Prime p}', '⊢ ∀ n, ∃ p, p.Prime ∧ n < p', '⊢ ∃ x y z : ℕ, 4 * x * y * z = n * (x*y + y*z + z*x)', '⊢ Erdos.problem_unsolved_42 n', '⊢ ∀ A : Finset ℕ, Sidon A → A.card ≤ ?', '⊢ ∀ n ≥ 2, ∃ p, n < p ∧ p < 2 * n'],
  },
  {
    id: 'mill', name: 'MILLENNIUM DELUXE', room: 'high-limit room', vol: 'BRUTAL', target: 0.92,
    bets: [10000, 25000, 50000, 100000, 250000], audit: 0.3, jp: { all: 1 },
    weights: {
      rfl: W(10, 10, 10, 10, 10), simp: W(10, 10, 10, 10, 10), ring: W(9, 9, 9, 9, 9), norm_num: W(9, 9, 9, 9, 9),
      omega: W(4, 4, 4, 4, 4), linarith: W(4, 4, 4, 4, 4), induction: W(3, 3, 3, 3, 3),
      'exact?': W(1, 1, 1, 1, 1), aesop: W(1, 1, 1, 1, 1), sorry: W(0, 1, 2, 1, 0), QED: W(1, 1, 1, 1, 1),
    },
    pays: {
      rfl: [15, 40, 150], simp: [15, 40, 150], ring: [12, 50, 150], norm_num: [15, 50, 150], omega: [40, 120, 750], linarith: [40, 150, 750], induction: [75, 250, 1500], 'exact?': [150, 1000, 8000], aesop: [250, 2000, 15000], sorry: [400, 2500, 25000],
    },
    scatterPays: [0, 0, 2, 5, 25, 250], freeSpins: { 3: [10, 3], 4: [20, 5], 5: [30, 10] },
    goals: ['⊢ P = NP', '⊢ P ≠ NP', '⊢ ∀ s, riemannZeta s = 0 → s.re = 1/2 ∨ Trivial s', '⊢ ∀ n, Collatz.reaches_one n', '⊢ NavierStokes.SmoothSolution u₀', '⊢ YangMills.MassGap', '⊢ ∀ A B C x y z, A^x + B^y = C^z → 2 < x → … → 1 < gcd A B'],
  },
];

// ---------- strips ----------
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (s) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);

// Build fixed reel strips. Scatters are spaced so a reel never shows two at once.
export function buildStrips(m) {
  return [0, 1, 2, 3, 4].map((r) => {
    const rnd = mulberry32(hash(m.id + r));
    const nScat = m.weights[SCAT][r];
    const others = [];
    for (const s of SYMS) if (s !== SCAT) for (let i = 0; i < m.weights[s][r]; i++) others.push(s);
    for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [others[i], others[j]] = [others[j], others[i]]; }
    const len = others.length + nScat;
    const strip = new Array(len).fill(null);
    for (let k = 0; k < nScat; k++) strip[Math.floor((k * len) / nScat + rnd() * 2)] = SCAT;
    let o = 0;
    for (let i = 0; i < len; i++) if (strip[i] === null) strip[i] = others[o++];
    return strip;
  });
}

// ---------- evaluation ----------
// Returns { sym, count, pay (x line bet), wild (bool: run used sorry) } or null.
export function evalLine(m, syms) {
  if (syms[0] === SCAT) return null;
  let w = 0;
  while (w < 5 && syms[w] === WILD) w++;
  let best = null;
  if (w >= 3) best = { sym: WILD, count: w, pay: m.pays[WILD][w - 3], wild: true };
  const target = syms.find((s) => s !== WILD);
  if (target && target !== SCAT) {
    let n = 0, used = false;
    while (n < 5 && (syms[n] === target || syms[n] === WILD)) { if (syms[n] === WILD) used = true; n++; }
    if (n >= 3) {
      const pay = m.pays[target][n - 3];
      if (!best || pay > best.pay) best = { sym: target, count: n, pay, wild: used };
    }
  }
  return best;
}

export const rowsOf = (strips, stops) => [0, 1, 2].map((row) => stops.map((s, r) => strips[r][(s + row) % strips[r].length]));

// One spin. bet = total tokens for the spin (20 lines). opts: { free, mult, rng, tpu }
export function spin(m, strips, bet, opts = {}) {
  const rng = opts.rng || Math.random;
  const mult = opts.mult || 1;
  const lineBet = bet / LINES.length;
  const stops = strips.map((s) => Math.floor(rng() * s.length));
  const grid = rowsOf(strips, stops); // grid[row][reel]
  const wins = [];
  LINES.forEach((line, i) => {
    const syms = line.map((row, r) => grid[row][r]);
    const e = evalLine(m, syms);
    if (!e) return;
    const voided = e.wild && rng() < m.audit;
    wins.push({ line: i, ...e, tokens: voided ? 0 : Math.round(e.pay * lineBet * mult), voided });
  });
  const scatterCells = [];
  grid.forEach((row, y) => row.forEach((s, x) => { if (s === SCAT) scatterCells.push([y, x]); }));
  const nScat = scatterCells.length;
  const scatterWin = Math.round((m.scatterPays[nScat] || 0) * bet * mult);
  const fs = !opts.free && nScat >= 3 ? m.freeSpins[nScat] : null;
  const jackpot = opts.free ? null : rollJackpot(m, bet, rng, opts.tpu);
  const lineWin = wins.reduce((s, w) => s + w.tokens, 0);
  return { stops, grid, wins, nScat, scatterCells, scatterWin, fs, jackpot, win: lineWin + scatterWin };
}

export const jpBoost = (m, id) => (m.jp[id] ?? 1) * m.jp.all;
// bet is in tokens; tpu = tokens per USD for the model you're paying for. Odds scale with the
// DOLLARS you wager (like a real progressive), so the RTP is the same whichever model you pick.
export function jackpotChance(m, j, bet, tpu = TOK_PER_USD) {
  if (j.id === 'nano') return 1 / j.odds; // breakthroughs happen at any bet
  const scale = (bet / tpu) / (m.bets[m.bets.length - 1] / TOK_PER_USD);
  return (scale * jpBoost(m, j.id)) / j.odds;
}
export function rollJackpot(m, bet, rng = Math.random, tpu = TOK_PER_USD) {
  for (const j of JACKPOTS) if (rng() < jackpotChance(m, j, bet, tpu)) return j.id;
  return null;
}
export function erdosPrize(rng = Math.random) {
  const tot = ERDOS_PRIZES.reduce((s, [, w]) => s + w, 0);
  let x = rng() * tot;
  for (const [v, w] of ERDOS_PRIZES) { if ((x -= w) < 0) return v; }
  return 25;
}

// ---------- exact RTP ----------
// Linearity of expectation: each payline sees each reel's symbol frequencies independently,
// so expected line pay can be computed exactly by enumerating 11^5 symbol combinations.
export function exactRTP(m, strips = buildStrips(m)) {
  const probs = strips.map((s) => SYMS.map((sym) => s.filter((x) => x === sym).length / s.length));
  let line = 0;
  const syms = new Array(5);
  const n = SYMS.length;
  for (let a = 0; a < n; a++) { const pa = probs[0][a]; if (!pa) continue; syms[0] = SYMS[a];
    for (let b = 0; b < n; b++) { const pb = pa * probs[1][b]; if (!pb) continue; syms[1] = SYMS[b];
      for (let c = 0; c < n; c++) { const pc = pb * probs[2][c]; if (!pc) continue; syms[2] = SYMS[c];
        for (let d = 0; d < n; d++) { const pd = pc * probs[3][d]; if (!pd) continue; syms[3] = SYMS[d];
          for (let e = 0; e < n; e++) { const pe = pd * probs[4][e]; if (!pe) continue; syms[4] = SYMS[e];
            const r = evalLine(m, syms);
            if (r) line += pe * r.pay * (r.wild ? 1 - m.audit : 1);
          } } } } }
  // line is in line-bet units per line == fraction of total bet across 20 lines
  // scatter: P(visible on reel r) = 3 * count / len (scatters are spaced apart)
  const pv = strips.map((s) => (3 * s.filter((x) => x === SCAT).length) / s.length);
  let dist = [1];
  for (const p of pv) { const nd = new Array(dist.length + 1).fill(0); dist.forEach((q, k) => { nd[k] += q * (1 - p); nd[k + 1] += q * p; }); dist = nd; }
  const scat = dist.reduce((s, q, k) => s + q * (m.scatterPays[k] || 0), 0);
  const base = line + scat;
  let fs = 0, trig = 0;
  for (const k of [3, 4, 5]) { const [spins, mult] = m.freeSpins[k]; fs += dist[k] * spins * mult * base; trig += dist[k]; }
  let jp = 0;
  const maxBet = m.bets[m.bets.length - 1];
  for (const j of JACKPOTS) {
    if (!j.pays) continue;
    const tokens = j.id === 'nano' ? 0 : (j.id === 'micro' ? ERDOS_MEAN : j.usd) * TOK_PER_USD;
    jp += (jpBoost(m, j.id) / j.odds) * tokens / maxBet; // per unit bet, independent of bet size
  }
  const buyPrice = Math.round((m.freeSpins[3][0] * m.freeSpins[3][1] * base) / m.target);
  return { line, scat, fs, jp, total: base + fs + jp, trigger: trig, buyPrice, scatterDist: dist };
}
