'use client';
// The map: OpenStreetMap data from OpenFreeMap, drawn by MapLibre in CampusCruise's own colours.
import type { LngLatBoundsLike, Map as MapLibre, Marker, StyleSpecification } from 'maplibre-gl';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { decode, type Point } from '@/lib/geo';

export type Line = { path: string | null; from: Point; to: Point; faint?: boolean };
export type Pin = Point & { kind: 'start' | 'end' | 'pickup'; title: string };
export type Tag = Point & { text: string; open: () => void };
type Library = typeof import('maplibre-gl');

const CENTER: [number, number] = [90.43, 23.785];
const drop = (color: string, inside: string) => `<svg viewBox="0 0 32 42"><path d="M16 1a15 15 0 0 0-15 15c0 10 15 25 15 25s15-15 15-25A15 15 0 0 0 16 1Z" fill="${color}" stroke="#fff" stroke-width="2"/>${inside}</svg>`;
const PINS = {
  start: { size: [22, 22], anchor: 'center', html: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="#15284b" stroke="#fff" stroke-width="4"/></svg>' },
  end: { size: [30, 40], anchor: 'bottom', html: drop('#c92d20', '<circle cx="16" cy="16" r="5.500" fill="#fff"/>') },
  pickup: { size: [30, 40], anchor: 'bottom', html: drop('#f26a1b', '<circle cx="16" cy="12" r="4" fill="#fff"/><path d="M8.500 24c.5-5 3-7 7.500-7s7 2 7.500 7Z" fill="#fff"/>') },
} as const;

// Plain OpenStreetMap pictures, for when the vector map service is down.
const BACKUP: StyleSpecification = {
  version: 8,
  sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' } },
  layers: [{ id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-saturation': -0.3 } }],
};

/** Gives the plain grey map the app's colours, and keeps to English names: the map can't join Bangla letters correctly. */
function dress(map: MapLibre) {
  for (const layer of map.getStyle().layers) {
    const { id, type } = layer, paint = (key: string, value: unknown) => map.setPaintProperty(id, key as never, value as never);
    if (type === 'background') paint('background-color', '#eef4f5');
    if (type === 'fill' && id === 'water') paint('fill-color', '#a9d3e1');
    if (type === 'fill' && /park|wood/.test(id)) paint('fill-color', '#d3e6d6');
    if (type === 'fill' && id === 'landuse_residential') paint('fill-color', '#e6eef1');
    if (type === 'fill' && id === 'building') { paint('fill-color', '#dde7ec'); paint('fill-outline-color', '#cfdce3'); }
    if (type === 'line' && /waterway/.test(id)) paint('line-color', '#a9d3e1');
    if (type === 'line' && /casing/.test(id)) paint('line-color', '#bccdd6');
    if (type === 'line' && /motorway.*inner/.test(id)) paint('line-color', '#ffd997');
    if (type === 'line' && /major_subtle|highway_minor|path/.test(id)) paint('line-color', '#ffffff');
    if (type === 'symbol') {
      if (layer.layout?.['text-field'] && !/shield/.test(id)) map.setLayoutProperty(id, 'text-field', ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name:latin'], '']);
      if (!/shield/.test(id)) { paint('text-color', /water/.test(id) ? '#3c7f97' : '#40547a'); paint('text-halo-color', '#ffffff'); }
      if (/label_other/.test(id)) map.setLayoutProperty(id, 'text-transform', 'none');
    }
  }
}

type Props = {
  lines?: Line[]; pins?: Pin[]; tags?: Tag[]; bike?: Point | null; bikeTitle?: string;
  label: string; className?: string;
  /** Picking a spot: where to start, and where to report the middle of the map. */
  pick?: { at?: Point | null; moved: (p: Point) => void };
};

export function MapView({ lines = [], pins = [], tags = [], bike, bikeTitle = 'The bike', label, className = 'h-68', pick }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState<{ map: MapLibre; lib: Library } | null>(null);
  const [broken, setBroken] = useState(false);
  const moved = useEffectEvent((p: Point) => pick?.moved(p));
  const open = useEffectEvent((i: number) => tags[i]?.open());
  const picking = Boolean(pick), startAt = useRef(pick?.at);

  useEffect(() => {
    let map: MapLibre | undefined, gone = false;
    void import('maplibre-gl').then((lib) => {
      if (gone || !box.current) return;
      lib.setWorkerUrl('/map/maplibre-gl-worker.mjs');
      map = new lib.Map({
        container: box.current, style: 'https://tiles.openfreemap.org/styles/positron', center: CENTER, zoom: 11.5, maxZoom: 18,
        attributionControl: { compact: false }, cooperativeGestures: !picking, dragRotate: false, pitchWithRotate: false,
      });
      const m = map, show = () => { if (!gone) setReady({ map: m, lib }); };
      m.touchZoomRotate.disableRotation();
      m.addControl(new lib.NavigationControl({ showCompass: false }), 'bottom-left');
      let styled = false;
      m.once('style.load', () => { styled = true; dress(m); show(); });
      m.on('error', (e) => {
        if (styled) return;
        styled = true;
        console.warn('Map style:', e.error?.message);
        m.setStyle(BACKUP); m.once('style.load', show);
      });
      if (picking) {
        const at = startAt.current;
        if (at) m.jumpTo({ center: [at.lng, at.lat], zoom: 15.5 });
        m.on('moveend', () => moved(m.getCenter()));
        moved(m.getCenter());
      }
    }).catch((e) => { console.error(e); if (!gone) setBroken(true); });
    return () => { gone = true; map?.remove(); setReady(null); };
  }, [picking]);

  // Everything drawn on top changes only when its content does, not on every render.
  const drawing = JSON.stringify([lines, pins, tags.map(({ open: _, ...t }) => t)]);
  useEffect(() => {
    if (!ready) return;
    const { map, lib } = ready, [roads, spots, labels] = JSON.parse(drawing) as [Line[], Pin[], Omit<Tag, 'open'>[]];
    const bounds = new lib.LngLatBounds(), markers: Marker[] = [];
    const features = roads.map((r) => {
      const points = (r.path ? decode(r.path) : [r.from, r.to]).map((p): [number, number] => { bounds.extend([p.lng, p.lat]); return [p.lng, p.lat]; });
      return { type: 'Feature' as const, properties: { kind: r.faint ? 'faint' : r.path ? 'road' : 'guess' }, geometry: { type: 'LineString' as const, coordinates: points } };
    });
    map.addSource('roads', { type: 'geojson', data: { type: 'FeatureCollection', features } });
    const layout = { 'line-cap': 'round', 'line-join': 'round' } as const;
    map.addLayer({ id: 'roads-faint', type: 'line', source: 'roads', layout, filter: ['==', ['get', 'kind'], 'faint'], paint: { 'line-color': '#35667d', 'line-width': 3.5, 'line-opacity': 0.6 } });
    map.addLayer({ id: 'roads-edge', type: 'line', source: 'roads', layout, filter: ['!=', ['get', 'kind'], 'faint'], paint: { 'line-color': '#fff', 'line-width': 9 } });
    map.addLayer({ id: 'roads-main', type: 'line', source: 'roads', layout, filter: ['==', ['get', 'kind'], 'road'], paint: { 'line-color': '#15284b', 'line-width': 5 } });
    map.addLayer({ id: 'roads-guess', type: 'line', source: 'roads', layout, filter: ['==', ['get', 'kind'], 'guess'], paint: { 'line-color': '#15284b', 'line-width': 5, 'line-dasharray': [0.1, 2] } });
    for (const p of spots) {
      const { size, anchor, html } = PINS[p.kind], el = document.createElement('div');
      Object.assign(el, { className: 'pin', innerHTML: html, title: p.title });
      Object.assign(el.style, { width: `${size[0]}px`, height: `${size[1]}px` });
      markers.push(new lib.Marker({ element: el, anchor }).setLngLat([p.lng, p.lat]).addTo(map));
      bounds.extend([p.lng, p.lat]);
    }
    labels.forEach((t, i) => {
      const el = Object.assign(document.createElement('button'), { type: 'button', className: 'faretag', textContent: t.text });
      el.addEventListener('click', () => open(i));
      markers.push(new lib.Marker({ element: el, anchor: 'bottom', offset: [0, -6] }).setLngLat([t.lng, t.lat]).addTo(map));
      bounds.extend([t.lng, t.lat]);
    });
    if (!bounds.isEmpty() && !startAt.current) map.fitBounds(bounds as LngLatBoundsLike, { padding: { top: 56, bottom: 36, left: 36, right: 36 }, maxZoom: 15.5, duration: 600 });
    return () => {
      for (const m of markers) m.remove();
      if (!map.style) return; // the whole map was taken down first
      for (const id of ['roads-faint', 'roads-edge', 'roads-main', 'roads-guess']) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource('roads')) map.removeSource('roads');
    };
  }, [ready, drawing]);

  // The bike glides to each new place instead of jumping, and faces the way it is going.
  const rider = useRef<{ marker: Marker; at: Point; frame: number } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new map needs a new bike
  useEffect(() => () => { if (rider.current) { cancelAnimationFrame(rider.current.frame); rider.current.marker.remove(); rider.current = null; } }, [ready]);
  const lat = bike?.lat, lng = bike?.lng;
  useEffect(() => {
    if (!ready || lat === undefined || lng === undefined) return;
    const { map, lib } = ready, now = rider.current;
    if (!now) {
      const el = Object.assign(document.createElement('div'), { title: bikeTitle, className: 'z-10 grid size-14 place-items-center rounded-full bg-white shadow-[0_0_0_3px_var(--color-navy)]', innerHTML: '<img src="/scooter.svg" alt="" class="h-9 w-10 object-contain transition-transform" />' });
      rider.current = { marker: new lib.Marker({ element: el }).setLngLat([lng, lat]).addTo(map), at: { lat, lng }, frame: 0 };
    } else {
      cancelAnimationFrame(now.frame);
      const from = now.at, began = performance.now(), face = now.marker.getElement().querySelector('img');
      if (face && Math.abs(lng - from.lng) > 1e-5) face.style.transform = lng < from.lng ? 'scaleX(-1)' : '';
      const step = (t: number) => {
        const k = Math.min(1, (t - began) / 1500);
        now.at = { lat: from.lat + (lat - from.lat) * k, lng: from.lng + (lng - from.lng) * k };
        now.marker.setLngLat([now.at.lng, now.at.lat]);
        if (k < 1) now.frame = requestAnimationFrame(step);
      };
      now.frame = requestAnimationFrame(step);
    }
    if (!map.getBounds().contains([lng, lat])) map.easeTo({ center: [lng, lat] });
  }, [ready, lat, lng, bikeTitle]);

  return (
    <div className={`relative isolate overflow-hidden rounded-card bg-[#dbe7ea] ${className}`}>
      <section ref={box} aria-label={label} className="size-full" />
      {broken && <p className="absolute inset-0 grid place-items-center p-4 text-center text-soft">The map didn’t load. Check your internet.</p>}
      {picking && <img src="/pin.svg" alt="" className="pointer-events-none absolute top-1/2 left-1/2 z-10 h-12 w-9 -translate-x-1/2 -translate-y-full" />}
    </div>
  );
}
