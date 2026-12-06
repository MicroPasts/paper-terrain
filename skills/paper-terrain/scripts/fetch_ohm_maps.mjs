#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const STYLE = 'https://www.openhistoricalmap.org/map-styles/main/main.json';
const VECTOR = 'https://vtiles.openhistoricalmap.org/maps/ohm';
const MAPLIBRE_JS = 'https://cdn.jsdelivr.net/npm/maplibre-gl@5.6.0/dist/maplibre-gl.js';
const MAPLIBRE_CSS = 'https://cdn.jsdelivr.net/npm/maplibre-gl@5.6.0/dist/maplibre-gl.css';
const DATES_JS = 'https://cdn.jsdelivr.net/npm/@openhistoricalmap/maplibre-gl-dates@2.0.0/index.js';

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ].filter(Boolean);
  for (const candidate of candidates) {
    const result = spawnSync(candidate, ['--version'], { stdio: 'ignore' });
    if (result.status === 0) return candidate;
  }
  throw new Error('OHM rendering requires Chrome. Set CHROME_BIN or install Google Chrome.');
}

function lonLatToTile(lon, lat, zoom) {
  const n = 2 ** zoom;
  return {
    x: Math.floor((lon + 180) / 360 * n),
    y: Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n),
  };
}

function boundsFor(story) {
  const latDelta = story.halfKm / 111.32;
  const lonDelta = story.halfKm / (111.32 * Math.cos(story.lat * Math.PI / 180));
  return {
    west: story.lon - lonDelta, east: story.lon + lonDelta,
    south: story.lat - latDelta, north: story.lat + latDelta,
  };
}

async function verifyCoverage(lat, lon) {
  const zoom = 13;
  const tile = lonLatToTile(lon, lat, zoom);
  const response = await fetch(`${VECTOR}/${zoom}/${tile.x}/${tile.y}.pbf`, {
    headers: { 'User-Agent': 'paper-terrain/1.0 (+https://github.com/alexanderchen/paper-terrain)' },
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`OHM vector coverage check failed (${response.status})`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 100) throw new Error('OHM returned an empty vector tile at this location');
  return { zoom, size: bytes.length };
}

function pageHtml(bounds, year) {
  return `<!doctype html><html><head><meta charset="utf-8">
<link href="${MAPLIBRE_CSS}" rel="stylesheet">
<style>html,body,#map{margin:0;width:100%;height:100%;overflow:hidden;background:#d8d4cd}.maplibregl-ctrl{display:none!important}</style>
</head><body><div id="map"></div>
<script src="${MAPLIBRE_JS}"></script><script src="${DATES_JS}"></script>
<script>
const map = new maplibregl.Map({container:'map',style:${JSON.stringify(STYLE)},bounds:${JSON.stringify([[bounds.west,bounds.south],[bounds.east,bounds.north]])},fitBoundsOptions:{padding:0,duration:0},attributionControl:false,preserveDrawingBuffer:true,interactive:false,pixelRatio:1});
map.on('load',()=>{map.filterByDate(${JSON.stringify(`${year}-01-01`)});setTimeout(()=>{document.title='READY'},5000)});
</script></body></html>`;
}

export async function fetchOhmMaps(placeDir, { years, replace = false } = {}) {
  const storyPath = path.join(placeDir, 'story.json');
  const story = JSON.parse(await fs.readFile(storyPath, 'utf8'));
  const coverage = await verifyCoverage(story.lat, story.lon);
  const historicalYears = (years?.length ? years : [1900, 1950, 2000]).sort((a, b) => a - b);
  const bounds = boundsFor(story);
  const chrome = findChrome();
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'paper-terrain-ohm-'));
  try {
    for (const year of historicalYears) {
      const rel = `layers/historical/ohm_${year}.webp`;
      const output = path.join(placeDir, 'assets', rel);
      await fs.mkdir(path.dirname(output), { recursive: true });
      if (!replace) {
        try {
          await fs.access(output);
          throw new Error(`Refusing to overwrite ${output}`);
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
      const html = path.join(temp, `${year}.html`);
      const png = path.join(temp, `${year}.png`);
      await fs.writeFile(html, pageHtml(bounds, year));
      const result = spawnSync(chrome, [
        '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-sandbox',
        '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-webgl',
        '--run-all-compositor-stages-before-draw', '--virtual-time-budget=15000',
        '--window-size=2048,2048', `--screenshot=${png}`, pathToFileURL(html).href,
      ], { encoding: 'utf8', timeout: 120000 });
      if (result.status !== 0) throw new Error(`OHM render failed for ${year}: ${(result.stderr || result.stdout).slice(-500)}`);
      execFileSync('magick', [png, '-quality', '86', output]);
      story.historicalMaps.push({ t: 0, file: rel, fadeDur: 1.7 });
      story.timelineYears = [...new Set([...(story.timelineYears || []), year])].sort((a, b) => a - b);
    }
    story.historicalMaps = story.historicalMaps
      .filter((map, index, maps) => maps.findIndex(other => other.file === map.file) === index)
      .sort((a, b) => Number(a.file.match(/(\d{4})/)?.[1] || 2026) - Number(b.file.match(/(\d{4})/)?.[1] || 2026));
    story.historicalMaps.forEach((map, index) => {
      if (index === 0) map.t = 0;
      else map.t = 15 + (index - 1) * (52 / Math.max(1, story.historicalMaps.length - 2));
      if (map.file.includes('modern')) map.t = 71.1;
    });
    story.yearKeys = [...story.historicalMaps.map((map, index) => [
      map.t, Number(map.file.match(/(\d{4})/)?.[1] || 2026),
    ]), [77.7, 2026]];
    story.sources = [
      ...(story.sources || []).filter(source => source.name !== 'OpenHistoricalMap'),
      { name: 'OpenHistoricalMap', url: 'https://www.openhistoricalmap.org/' },
    ];
    story.ohm = {
      style: STYLE,
      dateMode: 'mid-year snapshots',
      years: historicalYears,
      attribution: 'Map data courtesy of OpenHistoricalMap; public domain unless individual features state otherwise.',
      coverageProbe: coverage,
      generatedAt: new Date().toISOString(),
    };
    await fs.writeFile(storyPath, JSON.stringify(story, null, 2) + '\n');
    const metaPath = path.join(placeDir, 'assets', 'meta.json');
    const meta = JSON.parse(await fs.readFile(metaPath, 'utf8').catch(() => '{}'));
    meta.mapCredits = {
      ...(meta.mapCredits || {}),
      modern: meta.mapCredits?.modern || 'Map data © OpenStreetMap contributors, SRTM | Map rendering © OpenTopoMap (CC BY-SA).',
      ohm: 'Historical map data: OpenHistoricalMap (public domain unless otherwise noted on individual features).',
    };
    await fs.writeFile(metaPath, JSON.stringify(meta, null, 2) + '\n');
    return { years: historicalYears, coverage };
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const get = flag => args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined;
  const years = args.includes('--years') ? get('--years').split(',').map(Number).filter(Number.isFinite) : undefined;
  const placeDir = get('--place-dir');
  if (!placeDir) {
    console.error('Usage: node fetch_ohm_maps.mjs --place-dir <place-directory> [--years 1900,1950,2000] [--replace]');
    process.exitCode = 1;
  } else {
    try {
      const result = await fetchOhmMaps(placeDir, { years, replace: args.includes('--replace') });
      console.log(`Rendered OHM periods ${result.years.join(', ')} using vector coverage (${result.coverage.size} byte center tile).`);
    } catch (error) {
      console.error(`OHM render failed: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
