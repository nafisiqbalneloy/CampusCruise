// The map: OpenStreetMap drawn with Leaflet. Loaded only by pages that show one.
import * as L from '/vendor/leaflet.js';
import { decode } from '/geo-math.js?v=7';

const PINS = {
  start: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="#15284b" stroke="#fff" stroke-width="4"/></svg>',
  end: '<svg viewBox="0 0 32 42"><path d="M16 1a15 15 0 0 0-15 15c0 10 15 25 15 25s15-15 15-25A15 15 0 0 0 16 1Z" fill="#c92d20" stroke="#fff" stroke-width="2"/><circle cx="16" cy="16" r="5.500" fill="#fff"/></svg>',
  pickup: '<svg viewBox="0 0 32 42"><path d="M16 1a15 15 0 0 0-15 15c0 10 15 25 15 25s15-15 15-25A15 15 0 0 0 16 1Z" fill="#f26a1b" stroke="#fff" stroke-width="2"/><circle cx="16" cy="12" r="4" fill="#fff"/><path d="M8.500 24c.5-5 3-7 7.500-7s7 2 7.500 7Z" fill="#fff"/></svg>',
  bike: '<img src="/scooter.svg" alt="">',
};
const SIZE = { start: [22, 22], end: [30, 40], pickup: [30, 40], bike: [58, 58] };

/** Fills `el` with a map as soon as it is on the page, then calls ready(map helpers). Returns a function that removes it. */
export function fillMap(el, ready, { still = false } = {}) {
  let map;
  const watch = new ResizeObserver(() => {
    if (!el.clientHeight) return;
    if (map) return map.invalidateSize();
    map = L.map(el, { zoomControl: false, scrollWheelZoom: !still, dragging: !(still && L.Browser.mobile), attributionControl: true }).setView([23.785, 90.43], 13);
    map.attributionControl.setPrefix(false);
    L.control.zoom({ position: 'bottomleft' }).addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' }).addTo(map);
    ready(tools(map));
  });
  watch.observe(el);
  return () => { watch.disconnect(); map?.remove(); map = null; };
}

function tools(map) {
  let group = L.featureGroup().addTo(map);
  const marker = (p, kind, title) => {
    const [w, h] = SIZE[kind];
    return L.marker([p.lat, p.lng], { title, alt: title, keyboard: false, zIndexOffset: kind === 'bike' ? 1000 : 0,
      icon: L.divIcon({ className: `pin ${kind}`, html: PINS[kind], iconSize: [w, h], iconAnchor: kind === 'start' || kind === 'bike' ? [w / 2, h / 2] : [w / 2, h - 2] }) });
  };
  return {
    raw: map,
    clear() { group.clearLayers(); },
    road(path, from, to, faint) {
      const line = (path ? decode(path) : [from, to]).map((p) => [p.lat, p.lng]);
      if (faint) return L.polyline(line, { color: '#35667d', weight: 3, opacity: 0.55, interactive: false }).addTo(group);
      L.polyline(line, { color: '#fff', weight: 9, interactive: false }).addTo(group);
      return L.polyline(line, { color: '#15284b', weight: 5, dashArray: path ? null : '2 10', interactive: false }).addTo(group);
    },
    pin: (p, kind, title) => marker(p, kind, title).addTo(group),
    /** A fare tag you can tap. */
    tag(p, text, go) {
      const inner = document.createElement('b'); inner.textContent = text;
      const m = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: 'faretag', html: inner, iconSize: null }), title: text }).addTo(group);
      m.on('click', go); m.on('keypress', (e) => e.originalEvent.key === 'Enter' && go());
      return m;
    },
    fit(pad = 36) { const b = group.getBounds(); if (b.isValid()) map.fitBounds(b, { paddingTopLeft: [pad, pad + 18], paddingBottomRight: [pad, pad], maxZoom: 16, animate: false }); },
  };
}
