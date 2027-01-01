'use client';
// Choosing a place: the usual ones, a search of the whole map, your own location, or a pin on the map.
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { api, send } from '@/lib/api';
import { metres, type Point } from '@/lib/geo';
import { PLACES, type Place } from '@/lib/places';
import { Icon } from './icon';
import { type Line, MapView } from './map';
import { Button, Sheet } from './ui';

export const whereAmI = (wait: number) => new Promise<Point | null>((done) => {
  if (!navigator.geolocation) return done(null);
  navigator.geolocation.getCurrentPosition((p) => done({ lat: p.coords.latitude, lng: p.coords.longitude }), () => done(null), { timeout: wait, enableHighAccuracy: true });
});

/** The name of a spot. Still works when the map service is down. */
async function nameOf(p: Point): Promise<Place> {
  const near = PLACES.reduce((a, b) => (metres(p, b) < metres(p, a) ? b : a)), at = { lat: p.lat, lng: p.lng };
  if (metres(p, near) < 120) return { ...near, ...at };
  try {
    const { place } = await send(api.places.at.$get({ query: { lat: String(p.lat), lng: String(p.lng) } }));
    if (place?.name) return { name: place.name.slice(0, 90), area: place.area, ...at };
  } catch { /* named after the nearest place below */ }
  return { name: `Near ${near.name}`, area: '', ...at };
}

type PickerProps = { title: string; choose: (p: Place) => void; close: () => void; start?: Point | null; road?: Line };
export function PlacePicker({ title, choose, close, start, road }: PickerProps) {
  const [onMap, setOnMap] = useState(Boolean(road)), [text, setText] = useState(''), [found, setFound] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState(false), [middle, setMiddle] = useState<Point | null>(null);
  const pick = (p: Place) => { choose(p); close(); };
  const wait = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await work(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const q = text.trim(), low = q.toLowerCase(), canSearch = q.length > 1 && !found;
  const search = () => wait(async () => { if (canSearch) setFound((await send(api.places.$get({ query: { q } }))).places); });
  const usual = PLACES.filter((p) => !low || `${p.name} ${p.area}`.toLowerCase().includes(low));
  const list = [...usual, ...(found ?? []).filter((p) => !usual.some((u) => u.name === p.name))];

  return (
    <Sheet title={title} close={close} tall>
      {onMap ? <>
        <MapView label="Move the map to your spot" className="min-h-48 flex-1" lines={road ? [road] : []} pick={{ at: start, moved: setMiddle }} />
        <p className="text-soft">Move the map until the pin is on your spot.</p>
        <div className="grid grid-cols-2 gap-3 *:px-2 *:text-[1.0625rem]">
          <Button look="plain" onClick={() => setOnMap(false)}>Back to list</Button>
          <Button disabled={busy || !middle} onClick={() => wait(async () => { if (middle) pick(await nameOf(middle)); })}>Use this spot</Button>
        </div>
      </> : <>
        <input className="control" type="search" aria-label="Search for a place" placeholder="Area, road or building" autoComplete="off" maxLength={80} value={text}
          onChange={(e) => { setText(e.target.value); setFound(null); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void search(); } }} />
        <div className="grid grid-cols-2 gap-3 *:px-2 *:text-[1.0625rem]">
          <Button look="plain" icon="here" disabled={busy} onClick={() => wait(async () => {
            const p = await whereAmI(10_000);
            if (!p) throw new Error('We can’t see your location. Allow it for this site, or choose on the map.');
            pick(await nameOf(p));
          })}>My location</Button>
          <Button look="plain" icon="map" onClick={() => setOnMap(true)}>Use the map</Button>
        </div>
        {canSearch && <Button look="plain" block disabled={busy} onClick={search}>Search the map for “{q}”</Button>}
        {found && !list.length && <p className="text-soft" role="status">Nothing found. Try a nearby road, or choose the spot on the map.</p>}
        <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {list.map((p) => (
            <li key={`${p.name}${p.lat}`}>
              <button type="button" onClick={() => pick(p)} className="flex w-full items-center gap-3.5 border-b border-line px-1 py-2.5 text-left hover:bg-mist">
                <Icon name="pin" /><span><b className="block text-lg/tight">{p.name}</b><small className="block text-base text-soft">{p.area}</small></span>
              </button>
            </li>
          ))}
        </ul>
      </>}
    </Sheet>
  );
}

/** Looks like a field, opens the picker. `bare` is the borderless kind inside the From/To card. */
export function PlaceField({ label, value, change, hint, bare }: { label: string; value: Place | null; change: (p: Place) => void; hint: string; bare?: boolean }) {
  const id = useId(), [open, setOpen] = useState(false);
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={bare ? 'mt-2 mb-0! text-[0.9375rem] text-soft' : ''}>{label}</label>
      <button id={id} type="button" aria-label={`${label}: ${value?.name ?? hint}`} onClick={() => setOpen(true)}
        className={`block w-full truncate text-left ${bare ? `min-h-9 pb-1 text-xl ${value ? 'font-semibold' : ''}` : 'control'} ${value ? '' : 'text-hint!'}`}>{value?.name ?? hint}</button>
      {open && <PlacePicker title={label} start={value} choose={change} close={() => setOpen(false)} />}
    </div>
  );
}
