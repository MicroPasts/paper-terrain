#!/usr/bin/env node
/**
 * Paper Terrain — Zero-dependency Home Preview Generator.
 * Builds tiny 512x512 preview_map.webp (~40 KB) + 64x64 grayscale preview_dem.png (~2.5 KB)
 * for every place in --places-dir (or a single --place-dir), and updates places.json with
 * lightweight metadata (title, halfKm, lat, lon, maxElev, hasPreview).
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { execFileSync, spawnSync } from 'child_process';

function commandExists(command, args = ['-version']) {
  const result = spawnSync(command, args, { stdio: 'ignore' });
  return result.status === 0;
}

function resizeWebp(src, dst) {
  if (commandExists('magick')) {
    execFileSync('magick', [src, '-resize', '512x512!', '-quality', '82', dst]);
    return;
  }
  execFileSync('ffmpeg', [
    '-v', 'error', '-y', '-i', src,
    '-vf', 'scale=512:512:flags=lanczos', '-quality', '82', dst,
  ]);
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodeGrayPng(w, h, grayBytes) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 0; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w + 1)] = 0; // filter None
    grayBytes.copy(raw, y * (w + 1) + 1, y * w, (y + 1) * w);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function decodePngRgb(filePath) {
  // Decode 256x256 terrarium PNG cleanly to raw RGB24 via ffmpeg (exact integer bytes, zero gamma shift)
  return execFileSync('ffmpeg', [
    '-v', 'error', '-i', filePath, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1',
  ], { maxBuffer: 4 * 1024 * 1024 });
}

export function buildPlacePreview(pdir, pid) {
  const stPath = path.join(pdir, 'story.json');
  const adir = path.join(pdir, 'assets');
  const metaPath = path.join(adir, 'meta.json');
  if (!fs.existsSync(stPath)) return null;
  const st = JSON.parse(fs.readFileSync(stPath, 'utf8'));
  if (st.hidden) return null;
  const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : {};

  // 1. 512x512 WebP map thumbnail; stories can explicitly select a preview layer.
  const selectedMap = st.previewMap
    || 'layers/historical/usgs_modern_topo.webp';
  const fallbackMap = (st.historicalMaps?.[0]?.file) || selectedMap;
  const preferredMap = st.previewMap && fs.existsSync(path.join(adir, st.previewMap)) ? st.previewMap : fallbackMap;
  const srcMap = path.join(adir, preferredMap);
  const prevMap = path.join(adir, 'preview_map.webp');
  if (fs.existsSync(srcMap)) {
    resizeWebp(srcMap, prevMap);
  }

  // 2. 64x64 8-bit grayscale DEM heightmap + exact physical maxElev (at SLAB_SIZE = 10.8)
  const halfKm = Number(st.halfKm || 5.0);
  const pinPx = Number(meta.pinPx ?? 384);
  const pinPy = Number(meta.pinPy ?? 384);
  const mPerPx = Number(meta.mPerPx ?? 28.2);
  const halfPx = (halfKm * 1000) / mPerPx;

  const mosaic = Buffer.alloc(768 * 768 * 3);
  let hasDem = false;
  for (let dy = 0; dy < 3; dy++) {
    for (let dx = 0; dx < 3; dx++) {
      const tp = path.join(adir, `terrarium_${dx}_${dy}.png`);
      if (!fs.existsSync(tp)) continue;
      const rgb = decodePngRgb(tp);
      hasDem = true;
      for (let y = 0; y < 256; y++) {
        const dstOff = ((dy * 256 + y) * 768 + dx * 256) * 3;
        rgb.copy(mosaic, dstOff, y * 256 * 3, (y + 1) * 256 * 3);
      }
    }
  }

  const GRID = 64, SLAB_SIZE = 10.8;
  let maxElev = 0.45;
  if (hasDem) {
    const vals = new Float32Array(GRID * GRID);
    let dMin = 1e9, dMax = -1e9;
    for (let j = 0; j < GRID; j++) {
      const cy = Math.max(0, Math.min(767, Math.round(pinPy + ((j / (GRID - 1)) * 2 - 1) * halfPx)));
      for (let i = 0; i < GRID; i++) {
        const cx = Math.max(0, Math.min(767, Math.round(pinPx + ((i / (GRID - 1)) * 2 - 1) * halfPx)));
        const o = (cy * 768 + cx) * 3;
        const h = Math.max(0, (mosaic[o] * 256 + mosaic[o + 1] + mosaic[o + 2] / 256) - 32768);
        vals[j * GRID + i] = h;
        if (h < dMin) dMin = h;
        if (h > dMax) dMax = h;
      }
    }
    const span = Math.max(1.0, dMax - dMin);
    const hCap = SLAB_SIZE * 0.135;
    maxElev = Number((hCap * Math.tanh(((span / (halfKm * 2000)) * SLAB_SIZE * 5.0) / hCap)).toFixed(4));
    const gray = Buffer.alloc(GRID * GRID);
    for (let k = 0; k < vals.length; k++) {
      const n = Math.max(0, Math.min(1, (vals[k] - dMin) / span));
      gray[k] = Math.round(Math.pow(n, 0.90) * 255);
    }
    fs.writeFileSync(path.join(adir, 'preview_dem.png'), encodeGrayPng(GRID, GRID, gray));
  }

  return {
    id: pid,
    title: st.title || pid,
    halfKm,
    lat: st.lat ?? meta.lat ?? 42.4604,
    lon: st.lon ?? meta.lon ?? -71.3489,
    maxElev,
    hasPreview: true,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const getArg = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : ''; };
  const placesDir = getArg('--places-dir') || 'docs/places';
  const placesJsonPath = getArg('--places-json') || path.join(path.dirname(placesDir), 'places.json');
  const ids = fs.readdirSync(placesDir).filter(d => fs.existsSync(path.join(placesDir, d, 'story.json'))).sort();
  const list = [];
  let totMap = 0, totDem = 0;
  for (const id of ids) {
    const pdir = path.join(placesDir, id);
    const entry = buildPlacePreview(pdir, id);
    if (entry) {
      list.push(entry);
      const mp = path.join(pdir, 'assets', 'preview_map.webp');
      const dp = path.join(pdir, 'assets', 'preview_dem.png');
      if (fs.existsSync(mp)) totMap += fs.statSync(mp).size;
      if (fs.existsSync(dp)) totDem += fs.statSync(dp).size;
    }
  }
  const existing = fs.existsSync(placesJsonPath) ? JSON.parse(fs.readFileSync(placesJsonPath, 'utf8')) : {};
  const defaultId = existing.defaultId || (list[0]?.id || '');
  fs.writeFileSync(placesJsonPath, JSON.stringify({ defaultId, places: list }, null, 2) + '\n');
  console.log(`Built ${list.length} previews -> preview_map: ${(totMap / 1024).toFixed(1)} KB, preview_dem: ${(totDem / 1024).toFixed(1)} KB, total: ${((totMap + totDem) / 1024).toFixed(1)} KB`);
}
