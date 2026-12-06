#!/usr/bin/env node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const TILE_SIZE = 256;
const EARTH_CIRCUMFERENCE = 2 * Math.PI * 6378137;
export const NLS_API_PRESETS = {
  'six-inch-1900': {
    layer: 'uk-osgb10k1888',
    year: 1900,
    label: 'NLS OS Six-Inch 1888–1913',
    extension: 'jpg',
    maxZoom: 17,
  },
  'one-inch-1900': {
    layer: 'uk-osgb63k1885',
    year: 1900,
    label: 'NLS OS One-Inch 1885–1903',
    extension: 'jpg',
    maxZoom: 15,
  },
  'provisional-1950': {
    layer: 'uk-osgb25k1937',
    year: 1950,
    label: 'NLS OS 1:25,000 1937–1961',
    extension: 'jpg',
    maxZoom: 16,
  },
  'seventh-series-1955': {
    layer: 'uk-osgb63k1955',
    year: 1955,
    label: 'NLS OS Seventh Series 1955–1961',
    extension: 'jpg',
    maxZoom: 15,
  },
  'popular-1940': {
    layer: 'uk-osgb1919',
    year: 1940,
    label: 'NLS OS 1:63,360 1920s–1940s',
    extension: 'jpg',
    maxZoom: 14,
  },
  'osgb-1900-composite': {
    layer: 'uk-osgb1888',
    year: 1900,
    label: 'NLS OS Great Britain 1900s multi-scale',
    extension: 'jpg',
    maxZoom: 17,
  },
  'london-five-foot-1894': {
    layer: 'uk-oslondon1k1893',
    year: 1894,
    label: 'NLS London Five-foot 1893–1896',
    extension: 'jpg',
    maxZoom: 19,
  },
  'ireland-bartholomew-1940': {
    layer: 'uk-baire250k1940',
    year: 1940,
    label: 'NLS Bartholomew Ireland 1940',
    extension: 'jpg',
    maxZoom: 14,
  },
};

export function mapTileLayout(lat, lon, halfKm, zoom) {
  const n = 2 ** zoom;
  const worldX = (lon + 180) / 360 * n;
  const worldY = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n;
  const mPerPx = EARTH_CIRCUMFERENCE * Math.cos(lat * Math.PI / 180) / (TILE_SIZE * n);
  const sidePx = Math.ceil(halfKm * 2000 / mPerPx);
  const left = Math.floor(worldX * TILE_SIZE - sidePx / 2);
  const top = Math.floor(worldY * TILE_SIZE - sidePx / 2);
  const right = left + sidePx;
  const bottom = top + sidePx;
  return {
    firstX: Math.floor(left / TILE_SIZE),
    firstY: Math.floor(top / TILE_SIZE),
    lastX: Math.floor((right - 1) / TILE_SIZE),
    lastY: Math.floor((bottom - 1) / TILE_SIZE),
    cropX: left - Math.floor(left / TILE_SIZE) * TILE_SIZE,
    cropY: top - Math.floor(top / TILE_SIZE) * TILE_SIZE,
    sidePx,
  };
}

export async function fetchTiledMap(placeDir, {
  template,
  outputName,
  zoom = 14,
  outputSize = 2048,
  label,
  personalUse = false,
  replace = false,
}) {
  const story = JSON.parse(await fs.readFile(path.join(placeDir, 'story.json'), 'utf8'));
  const output = path.join(placeDir, 'assets', outputName);
  if (!replace) {
    await fs.access(output).then(
      () => { throw new Error(`Refusing to overwrite ${output}`); },
      error => { if (error.code !== 'ENOENT') throw error; },
    );
  }
  const layout = mapTileLayout(story.lat, story.lon, story.halfKm, zoom);
  if ((layout.lastX - layout.firstX + 1) * (layout.lastY - layout.firstY + 1) > 400) {
    throw new Error('Map request would download more than 400 tiles');
  }
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'paper-terrain-map-'));
  try {
    await fs.mkdir(path.dirname(output), { recursive: true });
    const columns = layout.lastX - layout.firstX + 1;
    const files = [];
    for (let y = layout.firstY; y <= layout.lastY; y++) {
      for (let x = layout.firstX; x <= layout.lastX; x++) {
        const url = template
          .replace('{z}', String(zoom))
          .replace('{x}', String(x))
          .replace('{y}', String(y));
        const response = await fetch(url, {
          headers: { 'User-Agent': 'paper-terrain/1.0 (+https://github.com/alexanderchen/paper-terrain)' },
          signal: AbortSignal.timeout(30000),
        });
        if (!response.ok) {
          const safeUrl = url.replace(/([?&]key=)[^&]+/i, '$1[REDACTED]');
          throw new Error(`${label} request failed (${response.status}): ${safeUrl}`);
        }
        const file = path.join(temp, `${y}-${x}.png`);
        await fs.writeFile(file, Buffer.from(await response.arrayBuffer()));
        files.push(file);
      }
    }
    const rows = [];
    for (let y = 0; y <= layout.lastY - layout.firstY; y++) {
      const row = path.join(temp, `row-${y}.png`);
      execFileSync('magick', [files[y * columns], ...files.slice(y * columns + 1, (y + 1) * columns),
        '+append', row]);
      rows.push(row);
    }
    const mosaic = path.join(temp, 'mosaic.png');
    execFileSync('magick', [...rows, '-append', mosaic]);
    execFileSync('magick', [
      mosaic, '-crop', `${layout.sidePx}x${layout.sidePx}+${layout.cropX}+${layout.cropY}`,
      '+repage', '-resize', `${outputSize}x${outputSize}!`, '-quality', '82', output,
    ]);
    return { output, zoom, tileCount: files.length, personalUse };
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}

export function fetchOpenTopoMap(placeDir) {
  return fetchTiledMap(placeDir, {
    template: 'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
    outputName: 'layers/historical/open_topo_modern.webp',
    label: 'OpenTopoMap',
  });
}

export function fetchNlsApiMap(placeDir, {
  preset = 'six-inch-1900',
  key = process.env.MAPTILER_KEY,
  year,
  zoom,
  outputSize = 3072,
  replace = false,
} = {}) {
  const config = NLS_API_PRESETS[preset];
  if (!config) throw new Error(`Unknown NLS API preset: ${preset}. Choose ${Object.keys(NLS_API_PRESETS).join(', ')}`);
  if (!key) throw new Error('MAPTILER_KEY is required for --nls-api');
  const mapYear = year ?? config.year;
  const mapZoom = Math.min(zoom ?? 15, config.maxZoom);
  const outputName = `layers/historical/nls_api_${preset}_${mapYear}.webp`;
  return fetchTiledMap(placeDir, {
    template: `https://api.maptiler.com/tiles/${config.layer}/{z}/{x}/{y}.${config.extension}?key=${encodeURIComponent(key)}`,
    outputName,
    zoom: mapZoom,
    outputSize,
    label: config.label,
    replace,
  });
}

export function fetchNlsSixInchPersonalMap(placeDir, replace = false) {
  return fetchTiledMap(placeDir, {
    template: 'https://mapseries-tilesets.s3.amazonaws.com/os/6inchsecond/{z}/{x}/{y}.png',
    outputName: 'layers/historical/nls_6inch_1900_personal.webp',
    zoom: 15,
    outputSize: 3072,
    label: 'NLS six-inch',
    personalUse: true,
    replace,
  });
}

export function fetchNlsInterwarPersonalMap(placeDir, replace = false) {
  return fetchTiledMap(placeDir, {
    template: 'https://mapseries-tilesets.s3.amazonaws.com/api/nls/{z}/{x}/{y}.jpg',
    outputName: 'layers/historical/nls_1inch_1935_personal.webp',
    zoom: 14,
    outputSize: 3072,
    label: 'NLS interwar one-inch',
    personalUse: true,
    replace,
  });
}

export function fetchNls25kPersonalMap(placeDir, replace = false) {
  return fetchTiledMap(placeDir, {
    template: 'https://mapseries-tilesets.s3.amazonaws.com/os/25000_outline/{z}/{x}/{y}.png',
    outputName: 'layers/historical/nls_25k_1955_personal.webp',
    zoom: 15,
    outputSize: 3072,
    label: 'NLS 1:25,000 outline',
    personalUse: true,
    replace,
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.includes('--list-nls-presets')) {
    for (const [id, preset] of Object.entries(NLS_API_PRESETS)) {
      console.log(`${id}\t${preset.label}\t${preset.layer}\tmax z${preset.maxZoom}`);
    }
    process.exit(0);
  }
  const getArg = flag => args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined;
  const placeDir = getArg('--place-dir');
  const apiPreset = getArg('--nls-api');
  const preset = args.includes('--nls-1900-personal') || args.includes('--nls-personal')
    ? '1900'
    : args.includes('--nls-1935-personal')
      ? '1935'
      : args.includes('--nls-1955-personal')
        ? '1955'
        : 'modern';
  const allowed = args.every((arg, index) =>
    arg === '--place-dir' || arg === '--replace' || arg === '--nls-api' ||
    arg === '--zoom' || arg === '--year' ||
    index === args.indexOf('--place-dir') + 1 || index === args.indexOf('--nls-api') + 1 ||
    index === args.indexOf('--zoom') + 1 || index === args.indexOf('--year') + 1 ||
    ['--nls-personal', '--nls-1900-personal', '--nls-1935-personal', '--nls-1955-personal'].includes(arg));
  if (!placeDir || !allowed || (apiPreset && args.some(a => ['--nls-personal', '--nls-1900-personal', '--nls-1935-personal', '--nls-1955-personal'].includes(a)))) {
    console.error('Usage: node fetch_raster_map.mjs --place-dir <place-directory> [--nls-api <preset> [--zoom n] [--year n] | --nls-1900-personal | --nls-1935-personal | --nls-1955-personal] [--replace]\n       node fetch_raster_map.mjs --list-nls-presets');
    process.exitCode = 1;
  } else {
    try {
      const replace = args.includes('--replace');
      const fetcher = apiPreset
        ? () => fetchNlsApiMap(placeDir, {
          preset: apiPreset,
          zoom: Number(getArg('--zoom')) || undefined,
          year: Number(getArg('--year')) || undefined,
          replace,
        })
        : preset === '1900'
        ? () => fetchNlsSixInchPersonalMap(placeDir, replace)
        : preset === '1935'
          ? () => fetchNlsInterwarPersonalMap(placeDir, replace)
          : preset === '1955'
            ? () => fetchNls25kPersonalMap(placeDir, replace)
            : () => fetchOpenTopoMap(placeDir);
      const result = await fetcher();
      console.log(`Fetched ${result.tileCount} ${apiPreset ? `NLS API ${apiPreset}` : preset === 'modern' ? 'OpenTopoMap' : `NLS ${preset}`} tiles and wrote ${path.relative('.', result.output)}.`);
      if (result.personalUse) console.log('Personal/local demo only. Do not publish this mosaic without an appropriate NLS licence.');
    } catch (error) {
      console.error(`Map fetch failed: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
