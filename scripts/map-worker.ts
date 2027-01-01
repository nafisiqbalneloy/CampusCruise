// The map draws in a background worker, which has to be a plain file on our own address. This copies it from the library.
import { copyFileSync, mkdirSync } from 'node:fs';

mkdirSync('public/map', { recursive: true });
for (const file of ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']) copyFileSync(`node_modules/maplibre-gl/dist/${file}`, `public/map/${file}`);
