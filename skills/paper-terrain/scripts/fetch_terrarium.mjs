#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { inflateSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

const TILE_SIZE = 256;
const EARTH_CIRCUMFERENCE = 2 * Math.PI * 6378137;
const BASE_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';

function validTerrainPng(image) {
  if (image.length < 45 ||
      !image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return false;
  const data = [];
  let pos = 8, header = false, end = false;
  while (pos + 12 <= image.length) {
    const length = image.readUInt32BE(pos);
    if (length > image.length - pos - 12) return false;
    const type = image.toString('ascii', pos + 4, pos + 8);
    const chunk = image.subarray(pos + 8, pos + 8 + length);
    let crc = 0xffffffff;
    for (const byte of image.subarray(pos + 4, pos + 8 + length)) {
      crc ^= byte;
      for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    if (((crc ^ 0xffffffff) >>> 0) !== image.readUInt32BE(pos + 8 + length)) return false;
    if (!header) {
      if (type !== 'IHDR' || length !== 13 || chunk.readUInt32BE(0) !== 256 ||
          chunk.readUInt32BE(4) !== 256 || chunk[8] !== 8 || chunk[9] !== 2 ||
          chunk[10] !== 0 || chunk[11] !== 0 || chunk[12] !== 0) return false;
      header = true;
    } else if (type === 'IDAT') {
      data.push(chunk);
    } else if (type === 'IEND') {
      end = length === 0;
      pos += 12;
      break;
    }
    pos += length + 12;
  }
  if (!header || !end || pos !== image.length || !data.length) return false;
  const raw = inflateSync(Buffer.concat(data), { maxOutputLength: 256 * (256 * 3 + 1) });
  if (raw.length !== 256 * (256 * 3 + 1)) return false;
  for (let y = 0; y < 256; y++) if (raw[y * (256 * 3 + 1)] > 4) return false;
  return true;
}

export function terrainLayout(lat, lon, halfKm) {
  if (!Number.isFinite(lat) || Math.abs(lat) > 85.05112878 ||
      !Number.isFinite(lon) || lon <= -180 || lon >= 180 ||
      ![2.5, 5, 7.5].includes(halfKm)) {
    throw new Error('Expected valid Web Mercator lat/lon and halfKm of 2.5, 5, or 7.5');
  }
  const radians = lat * Math.PI / 180;
  for (let zoom = 15; zoom >= 2; zoom--) {
    const n = 2 ** zoom;
    const x = (lon + 180) / 360 * n;
    const y = (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2 * n;
    const xt = Math.floor(x), yt = Math.floor(y);
    if (xt < 1 || yt < 1 || xt + 1 >= n || yt + 1 >= n) continue;
    const pinPx = (x - xt + 1) * TILE_SIZE;
    const pinPy = (y - yt + 1) * TILE_SIZE;
    const mPerPx = EARTH_CIRCUMFERENCE * Math.cos(radians) / (TILE_SIZE * n);
    const halfPx = halfKm * 1000 / mPerPx;
    if (pinPx - halfPx >= 0 && pinPx + halfPx <= 767 &&
        pinPy - halfPx >= 0 && pinPy + halfPx <= 767) {
      return { zoom, xt, yt, pinPx, pinPy, mPerPx };
    }
  }
  throw new Error('No 3×3 tile layout covers this frame');
}

export async function fetchTerrain(placeDir, fetchImpl = fetch) {
  const story = JSON.parse(await fs.readFile(path.join(placeDir, 'story.json'), 'utf8'));
  const { lat, lon, halfKm } = story;
  const layout = terrainLayout(lat, lon, halfKm);
  const assets = path.join(placeDir, 'assets');
  const files = ['meta.json', ...[0, 1, 2].flatMap(y =>
    [0, 1, 2].map(x => `terrarium_${x}_${y}.png`))];

  await fs.mkdir(assets, { recursive: true });
  for (const file of files) {
    try {
      await fs.access(path.join(assets, file));
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    throw new Error(`Refusing to overwrite ${path.join(assets, file)}`);
  }

  const sources = new Set();
  const tiles = [];
  for (let dy = 0; dy < 3; dy++) {
    for (let dx = 0; dx < 3; dx++) {
      const url = `${BASE_URL}/${layout.zoom}/${layout.xt + dx - 1}/${layout.yt + dy - 1}.png`;
      const response = await fetchImpl(url, {
        headers: { 'User-Agent': 'paper-terrain/1.0 (+https://github.com/alexanderchen/paper-terrain)' },
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) throw new Error(`Terrain request failed (${response.status}): ${url}`);
      const image = Buffer.from(await response.arrayBuffer());
      if (!validTerrainPng(image)) {
        throw new Error(`Invalid 256×256 RGB PNG returned by ${url}`);
      }
      const source = response.headers.get('x-amz-meta-x-imagery-sources');
      if (source) for (const item of source.split(',')) sources.add(item.trim());
      tiles.push({ file: `terrarium_${dx}_${dy}.png`, image });
    }
  }
  const meta = {
    slug: path.basename(path.resolve(placeDir)),
    name: story.title,
    lat0: lat,
    lon0: lon,
    ...layout,
    kmPerLat: 111.32,
    kmPerLon: 111.32 * Math.cos(lat * Math.PI / 180),
    halfKm,
    elevationSource: 'Mapzen Terrain Tiles (Terrarium)',
    elevationSources: [...sources].sort(),
  };
  for (const tile of tiles) await fs.writeFile(path.join(assets, tile.file), tile.image, { flag: 'wx' });
  await fs.writeFile(path.join(assets, 'meta.json'), JSON.stringify(meta, null, 2) + '\n', { flag: 'wx' });
  return meta;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (process.argv.length !== 4 || process.argv[2] !== '--place-dir') {
    console.error('Usage: node fetch_terrarium.mjs --place-dir <place-directory>');
    process.exitCode = 1;
  } else {
    try {
      const meta = await fetchTerrain(process.argv[3]);
      console.log(`Fetched 3×3 Terrarium tiles at zoom ${meta.zoom}; ${meta.mPerPx.toFixed(2)} m/pixel.`);
      console.log(`Sources: ${meta.elevationSources.join(', ') || 'not reported by provider'}`);
    } catch (error) {
      console.error(`Terrain fetch failed: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
