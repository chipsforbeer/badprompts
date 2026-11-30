// MRT network from data/stations.json. Nodes are station names (zh), so interchanges with the
// same name (e.g. 台北車站 on R and BL) join automatically.
import { haversine } from './geo.js';

// Airport MRT names carry a trailing 站 ("三重站"); strip it so interchanges join.
const norm = (zh) => (zh.endsWith('站') && !zh.endsWith('車站') ? zh.slice(0, -1) : zh);

export function buildNetwork(data) {
  for (const s of Object.values(data.stations)) s.zh = norm(s.zh);
  const nodes = new Map(); // zh -> { zh, en, coord, ids: [], lines: Set }
  for (const [id, s] of Object.entries(data.stations)) {
    let n = nodes.get(s.zh);
    if (!n) nodes.set(s.zh, (n = { zh: s.zh, en: s.en, coord: [s.lon, s.lat], county: s.county, ids: [], lines: new Set() }));
    n.ids.push(id);
  }
  const idToName = Object.fromEntries(Object.entries(data.stations).map(([id, s]) => [id, s.zh]));
  const adj = new Map([...nodes.keys()].map((k) => [k, []]));

  // StationOfLine lists branches (e.g. Orange line's Luzhou branch) in one sequence, so instead of
  // linking neighbours blindly, link each station to its nearest earlier station on the same line.
  for (const [lineId, ids] of Object.entries(data.lines)) {
    const names = ids.map((id) => idToName[id]).filter(Boolean);
    names.forEach((n) => nodes.get(n).lines.add(lineId));
    for (let i = 1; i < names.length; i++) {
      let best = null, bestD = Infinity;
      for (let j = 0; j < i; j++) {
        const d = haversine(nodes.get(names[i]).coord, nodes.get(names[j]).coord);
        if (d < bestD && names[j] !== names[i]) { bestD = d; best = names[j]; }
      }
      if (best && bestD < (lineId.startsWith('TYMC') ? 15000 : 4500)) { // airport line stations are far apart
        adj.get(names[i]).push({ to: best, line: lineId, m: bestD });
        adj.get(best).push({ to: names[i], line: lineId, m: bestD });
      }
    }
  }
  return { nodes, adj };
}

// Dijkstra on metres, with a 600 m penalty per line change.
export function findPath(net, from, to) {
  if (!net.nodes.has(from) || !net.nodes.has(to)) return null;
  const dist = new Map([[from + '|', 0]]);
  const prev = new Map();
  const queue = [{ k: from + '|', name: from, line: '', d: 0 }];
  let goal = null;
  while (queue.length) {
    queue.sort((a, b) => a.d - b.d);
    const cur = queue.shift();
    if (cur.d > (dist.get(cur.k) ?? Infinity)) continue;
    if (cur.name === to) { goal = cur; break; }
    for (const e of net.adj.get(cur.name)) {
      const d = cur.d + e.m + (cur.line && cur.line !== e.line ? 600 : 0);
      const k = e.to + '|' + e.line;
      if (d < (dist.get(k) ?? Infinity)) {
        dist.set(k, d);
        prev.set(k, cur);
        queue.push({ k, name: e.to, line: e.line, d });
      }
    }
  }
  if (!goal) return null;
  const steps = [];
  for (let c = goal; c; c = prev.get(c.k)) steps.unshift({ name: c.name, line: c.line });
  const lines = new Set(steps.map((s) => s.line).filter(Boolean));
  return {
    stations: steps.map((s) => s.name),
    coords: steps.map((s) => net.nodes.get(s.name).coord),
    lines,
    systems: new Set([...lines].map((l) => l.split(':')[0])),
    counties: new Set(steps.map((s) => net.nodes.get(s.name).county)),
    metres: goal.d,
  };
}
