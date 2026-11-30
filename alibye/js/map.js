// Animated route map (MapLibre GL + OpenFreeMap dark tiles, no key).
// API: initMap(el) -> { showRoutes(routes, mainIdx, ends), showIncidents(points), focus(coords), reset() }
// routes: [{ coords: [[lon,lat]...], label }]; points: [{ coord, tier: 'hard'|'soft'|'miss', title }]

const STYLE = 'https://tiles.openfreemap.org/styles/dark';
const TAIPEI = { center: [121.53, 25.05], zoom: 10.4 };
const COLORS = { hard: '#39d98a', soft: '#f5b041', miss: '#5b6b7c', route: '#39d98a', alt: '#60a5fa' };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

let loading;
function loadLib() {
  if (window.maplibregl) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: './vendor/maplibre-gl.css' });
    const js = Object.assign(document.createElement('script'), { src: './vendor/maplibre-gl.js', onload: resolve, onerror: reject });
    document.head.append(css, js);
  });
  return loading;
}

const line = (coords) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: {} });
const fc = (features) => ({ type: 'FeatureCollection', features });

export async function initMap(el) {
  await loadLib();
  const map = new maplibregl.Map({
    container: el, style: STYLE, ...TAIPEI, attributionControl: { compact: true },
    cooperativeGestures: matchMedia('(pointer: coarse)').matches, // one-finger scroll stays page scroll on phones
    dragRotate: false, pitchWithRotate: false,
  });
  map.touchZoomRotate.disableRotation();
  await new Promise((r) => map.on('load', r));

  map.addSource('alts', { type: 'geojson', data: fc([]) });
  map.addSource('route', { type: 'geojson', data: fc([]), lineMetrics: true });
  map.addSource('pts', { type: 'geojson', data: fc([]) });
  map.addSource('focus', { type: 'geojson', data: fc([]) });
  map.addSource('cams', { type: 'geojson', data: fc([]) });
  map.addLayer({ id: 'alts', type: 'line', source: 'alts', paint: { 'line-color': COLORS.alt, 'line-width': 3, 'line-opacity': 0.55, 'line-dasharray': [2, 1.5] }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
  map.addLayer({ id: 'route-glow', type: 'line', source: 'route', paint: { 'line-color': COLORS.route, 'line-width': 14, 'line-blur': 10, 'line-opacity': 0.45 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
  map.addLayer({ id: 'route', type: 'line', source: 'route', paint: { 'line-color': '#c8ffe4', 'line-width': 3.5 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
  map.addLayer({ id: 'pts-miss', type: 'circle', source: 'pts', filter: ['==', ['get', 'tier'], 'miss'], paint: { 'circle-radius': 3, 'circle-color': COLORS.miss, 'circle-opacity': ['get', 'o'] } });
  map.addLayer({ id: 'pts', type: 'circle', source: 'pts', filter: ['!=', ['get', 'tier'], 'miss'], paint: {
    'circle-radius': ['*', ['get', 'r'], 6], 'circle-color': ['match', ['get', 'tier'], 'hard', COLORS.hard, COLORS.soft],
    'circle-stroke-color': '#0a0e13', 'circle-stroke-width': 1.5, 'circle-opacity': ['get', 'o'],
  } });
  map.addLayer({ id: 'cams', type: 'circle', source: 'cams', paint: { 'circle-radius': 7, 'circle-color': '#0a0e13', 'circle-stroke-color': '#c084fc', 'circle-stroke-width': 2.5 } });
  map.addLayer({ id: 'cams-dot', type: 'circle', source: 'cams', paint: { 'circle-radius': 2.5, 'circle-color': '#c084fc' } });
  map.on('click', 'cams', (e) => { const f = e.features[0]; popup.setLngLat(f.geometry.coordinates).setText('📷 ' + f.properties.title).addTo(map); });
  map.addLayer({ id: 'focus', type: 'circle', source: 'focus', paint: { 'circle-radius': 16, 'circle-color': 'transparent', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } });

  const popup = new maplibregl.Popup({ closeButton: false, offset: 10, className: 'map-pop' });
  map.on('click', 'pts', (e) => { const f = e.features[0]; popup.setLngLat(f.geometry.coordinates).setText(f.properties.title).addTo(map); });
  map.on('mouseenter', 'pts', () => { map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'pts', () => { map.getCanvas().style.cursor = ''; });

  let markers = [], anim = 0, pulse = 0;
  const clearMarkers = () => { markers.forEach((m) => m.remove()); markers = []; };
  const endMarker = (coord, text, cls) => {
    const el = document.createElement('div');
    el.className = `map-end ${cls}`;
    el.innerHTML = `<span class="dot"></span><span class="lbl"></span>`;
    el.querySelector('.lbl').textContent = text;
    markers.push(new maplibregl.Marker({ element: el, anchor: 'left', offset: [-7, 0] }).setLngLat(coord).addTo(map));
  };

  function bounds(coordsList) {
    const b = new maplibregl.LngLatBounds();
    coordsList.flat().forEach((c) => b.extend(c));
    return b;
  }

  // Grow the main route from origin to destination.
  function drawRoute(coords) {
    cancelAnimationFrame(anim);
    if (reduced || coords.length < 2) { map.getSource('route').setData(fc([line(coords)])); return Promise.resolve(); }
    const seg = [0];
    for (let i = 1; i < coords.length; i++) seg.push(seg[i - 1] + Math.hypot(coords[i][0] - coords[i - 1][0], coords[i][1] - coords[i - 1][1]));
    const total = seg.at(-1) || 1, dur = 1400, t0 = performance.now();
    return new Promise((resolve) => {
      const step = (now) => {
        const p = Math.min(1, (now - t0) / dur), e = 1 - (1 - p) ** 3, target = e * total;
        let i = seg.findIndex((s) => s >= target);
        if (i < 1) i = 1;
        const k = (target - seg[i - 1]) / ((seg[i] - seg[i - 1]) || 1);
        const head = [coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * k, coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * k];
        map.getSource('route').setData(fc([line([...coords.slice(0, i), head])]));
        if (p < 1) anim = requestAnimationFrame(step); else resolve();
      };
      anim = requestAnimationFrame(step);
    });
  }

  return {
    map,
    async showRoutes(routes, mainIdx, ends) {
      clearMarkers();
      map.getSource('pts').setData(fc([]));
      map.getSource('focus').setData(fc([]));
      map.getSource('cams').setData(fc([]));
      map.getSource('route').setData(fc([]));
      const main = routes[mainIdx];
      map.getSource('alts').setData(fc(routes.filter((_, i) => i !== mainIdx).map((r) => line(r.coords))));
      map.fitBounds(bounds(routes.map((r) => r.coords)), { padding: { top: 48, bottom: 48, left: 40, right: 90 }, duration: reduced ? 0 : 1100, maxZoom: 15 });
      if (!reduced) await new Promise((r) => map.once('moveend', r));
      endMarker(main.coords[0], ends.from, 'from');
      await drawRoute(main.coords);
      endMarker(main.coords.at(-1), ends.to, 'to');
    },
    // Pop incidents in, nearest-first feel via small stagger.
    showIncidents(points) {
      const feats = points.filter((p) => p.coord).map((p, i) => ({
        type: 'Feature', geometry: { type: 'Point', coordinates: p.coord },
        properties: { tier: p.tier, title: p.title, r: reduced ? 1 : 0, o: reduced ? 1 : 0, i },
      }));
      const data = fc(feats);
      map.getSource('pts').setData(data);
      if (reduced) return;
      const t0 = performance.now();
      const step = (now) => {
        let live = false;
        for (const f of feats) {
          const p = Math.max(0, Math.min(1, (now - t0 - f.properties.i * 25) / 350));
          f.properties.r = p < 1 ? 1 + 0.6 * Math.sin(p * Math.PI) : 1;
          f.properties.o = f.properties.tier === 'miss' ? p * 0.7 : p;
          if (p < 1) live = true;
        }
        map.getSource('pts').setData(data);
        if (live) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    showCameras(points) {
      map.getSource('cams').setData(fc(points.map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: p.coord }, properties: { title: p.title } }))));
    },
    focus(coords) {
      cancelAnimationFrame(pulse);
      const feats = coords.filter(Boolean).map((c) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: {} }));
      map.getSource('focus').setData(fc(feats));
      if (!feats.length) return;
      if (feats.length === 1) map.easeTo({ center: coords[0], zoom: Math.max(map.getZoom(), 14), duration: reduced ? 0 : 800 });
      if (reduced) return;
      const t0 = performance.now();
      const step = (now) => {
        const p = Math.max(0, ((now - t0) % 1400) / 1400); // rAF time can be slightly before t0
        map.setPaintProperty('focus', 'circle-radius', 10 + 18 * p);
        map.setPaintProperty('focus', 'circle-stroke-opacity', 1 - p);
        pulse = requestAnimationFrame(step);
      };
      pulse = requestAnimationFrame(step);
    },
    reset() { clearMarkers(); cancelAnimationFrame(anim); cancelAnimationFrame(pulse); },
  };
}
