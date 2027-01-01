'use client';
// The same map from ready-made OpenStreetMap pictures, for devices that can't draw the smooth one.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { decode, type Point } from '@/lib/geo';
import { BIKE, CENTER, type Line, type MapProps, type Pin, PINS, type Tag } from './map-parts';

const at = (p: Point): [number, number] => [p.lat, p.lng];

export default function PlainMap({ lines = [], pins = [], tags = [], bike, bikeTitle = 'The bike', label, className = 'h-68', pick }: MapProps) {
  const box = useRef<HTMLDivElement>(null), [map, setMap] = useState<L.Map | null>(null);
  const moved = useEffectEvent((p: Point) => pick?.moved(p)), open = useEffectEvent((i: number) => tags[i]?.open());
  const picking = Boolean(pick), startAt = useRef(pick?.at);

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { zoomControl: false, scrollWheelZoom: picking, dragging: picking || !L.Browser.mobile }).setView([CENTER[1], CENTER[0]], 12);
    m.attributionControl.setPrefix(false);
    L.control.zoom({ position: 'bottomleft' }).addTo(m);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, className: 'saturate-70', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' }).addTo(m);
    if (picking) {
      if (startAt.current) m.setView(at(startAt.current), 16);
      m.on('moveend', () => moved(m.getCenter()));
      moved(m.getCenter());
    }
    const sized = new ResizeObserver(() => m.invalidateSize());
    sized.observe(box.current);
    setMap(m);
    return () => { sized.disconnect(); m.remove(); setMap(null); };
  }, [picking]);

  const drawing = JSON.stringify([lines, pins, tags.map(({ open: _, ...t }) => t)]);
  useEffect(() => {
    if (!map) return;
    const [roads, spots, labels] = JSON.parse(drawing) as [Line[], Pin[], Omit<Tag, 'open'>[]], group = L.featureGroup().addTo(map);
    for (const r of roads) {
      const road = (r.path ? decode(r.path) : [r.from, r.to]).map(at), line = (o: L.PolylineOptions) => L.polyline(road, { interactive: false, ...o }).addTo(group);
      if (r.faint) line({ color: '#35667d', weight: 3.5, opacity: 0.6 });
      else { line({ color: '#fff', weight: 9 }); line({ color: '#15284b', weight: 5, dashArray: r.path ? undefined : '2 10' }); }
    }
    for (const p of spots) {
      const { size: [w, h], anchor, html } = PINS[p.kind];
      L.marker(at(p), { title: p.title, keyboard: false, icon: L.divIcon({ className: 'pin', html, iconSize: [w, h], iconAnchor: [w / 2, anchor === 'center' ? h / 2 : h] }) }).addTo(group);
    }
    labels.forEach((t, i) => {
      const b = Object.assign(document.createElement('b'), { className: 'faretag absolute -translate-x-1/2 -translate-y-[130%]', textContent: t.text });
      L.marker(at(t), { title: t.text, icon: L.divIcon({ className: '', html: b, iconSize: [0, 0] }) }).on('click', () => open(i)).addTo(group);
    });
    const all = group.getBounds();
    if (all.isValid() && !startAt.current) map.fitBounds(all, { paddingTopLeft: [36, 56], paddingBottomRight: [36, 36], maxZoom: 16 });
    return () => { group.remove(); };
  }, [map, drawing]);

  const lat = bike?.lat, lng = bike?.lng;
  useEffect(() => {
    if (!map || lat === undefined || lng === undefined) return;
    const m = L.marker([lat, lng], { title: bikeTitle, keyboard: false, zIndexOffset: 1000, icon: L.divIcon({ className: '', html: `<div class="${BIKE.look}">${BIKE.html}</div>`, iconSize: [56, 56] }) }).addTo(map);
    if (!map.getBounds().contains([lat, lng])) map.panTo([lat, lng]);
    return () => { m.remove(); };
  }, [map, lat, lng, bikeTitle]);

  return (
    <div className={`relative isolate overflow-hidden rounded-card bg-[#dbe7ea] ${className}`}>
      <section ref={box} aria-label={label} className="size-full" />
      {picking && <img src="/pin.svg" alt="" className="pointer-events-none absolute top-1/2 left-1/2 z-1000 h-12 w-9 -translate-x-1/2 -translate-y-full" />}
    </div>
  );
}
