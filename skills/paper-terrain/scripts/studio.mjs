#!/usr/bin/env node
/**
 * Minimalist 2-Way Live Explorer & Shot Timeline Server for Place Story (zero external dependencies).
 *
 * Single-place mode:
 *   node scripts/studio.mjs --story <place>/story.json --assets <place>/assets [--host 127.0.0.1] [--port 4173]
 *
 * Multi-place collection mode (auto-discovers subfolders with story.json + assets/meta.json):
 *   node scripts/studio.mjs --places-dir <places_dir> [--default <slug>] [--host 127.0.0.1] [--port 4173]
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { providerSummary } from './providers.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const out = { host: '127.0.0.1', port: 4173 };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--story') out.story = path.resolve(argv[++i]);
    else if (k === '--assets') out.assets = path.resolve(argv[++i]);
    else if (k === '--places-dir') out.placesDir = path.resolve(argv[++i]);
    else if (k === '--default') out.defaultPlace = argv[++i];
    else if (k === '--host') out.host = argv[++i];
    else if (k === '--port') out.port = parseInt(argv[++i], 10);
  }
  if (!out.placesDir && (!out.story || !out.assets)) {
    console.error('Usage: node studio.mjs (--places-dir <dir> | --story <story.json> --assets <assets_dir>) [--host 127.0.0.1] [--port 4173]');
    process.exit(1);
  }
  return out;
}

const args = parseArgs(process.argv);

function listPlaces() {
  if (!args.placesDir) {
    let title = 'Place Story';
    try { title = JSON.parse(fs.readFileSync(args.story, 'utf8')).title || title; } catch {}
    return [{ id: 'default', title, story: args.story, assets: args.assets }];
  }
  const entries = fs.readdirSync(args.placesDir, { withFileTypes: true });
  const places = [];
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith('.') || e.name.startsWith('_')) continue;
    const storyPath = path.join(args.placesDir, e.name, 'story.json');
    const assetsDir = path.join(args.placesDir, e.name, 'assets');
    if (!fs.existsSync(storyPath) || !fs.existsSync(path.join(assetsDir, 'meta.json'))) continue;
    let title = e.name, hidden = false;
    try {
      const st = JSON.parse(fs.readFileSync(storyPath, 'utf8'));
      title = st.title || title;
      hidden = Boolean(st.hidden);
    } catch {}
    if (hidden) continue;
    places.push({ id: e.name, title, story: storyPath, assets: assetsDir });
  }
  places.sort((a, b) => a.title.localeCompare(b.title));
  return places;
}

function resolvePlace(slug) {
  const places = listPlaces();
  if (!places.length) return null;
  if (slug) {
    const found = places.find(p => p.id === slug);
    if (found) return found;
  }
  if (args.defaultPlace) {
    const def = places.find(p => p.id === args.defaultPlace);
    if (def) return def;
  }
  return places[0];
}

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};

const renderState = { running: false, pct: 0, frame: 0, total: 0, stage: 'idle', outPath: null, fileName: null, error: null };

const server = http.createServer((req, res) => {
  const requestHost = req.headers.host || `${args.host}:${args.port}`;
  const u = new URL(req.url, `http://${requestHost}`);
  const placeSlug = u.searchParams.get('place');
  const active = resolvePlace(placeSlug);

  if (req.method === 'GET' && u.pathname === '/api/places') {
    let previewMeta = new Map();
    if (args.placesDir) {
      const pj = path.join(path.dirname(args.placesDir), 'places.json');
      try {
        const parsed = JSON.parse(fs.readFileSync(pj, 'utf8'));
        for (const item of (parsed.places || [])) previewMeta.set(item.id, item);
      } catch {}
    }
    const places = listPlaces().map(p => {
      const pm = previewMeta.get(p.id) || {};
      const hasPreview = fs.existsSync(path.join(p.assets, 'preview_map.webp')) && fs.existsSync(path.join(p.assets, 'preview_dem.png'));
      return {
        id: p.id, title: p.title,
        halfKm: pm.halfKm, lat: pm.lat, lon: pm.lon, maxElev: pm.maxElev,
        hasPreview,
      };
    });
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ places, defaultId: active?.id || null }));
    return;
  }

  if (req.method === 'GET' && u.pathname === '/api/providers') {
    const lat = Number(u.searchParams.get('lat'));
    const lon = Number(u.searchParams.get('lon'));
    const provider = Number.isFinite(lat) && Number.isFinite(lon) ? providerSummary(lat, lon) : null;
    res.writeHead(provider ? 200 : 400, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(provider ? {
      ...provider,
      nlsApiAvailable: Boolean(process.env.MAPTILER_KEY),
    } : { error: 'Valid lat and lon are required' }));
    return;
  }

  if (req.method === 'GET' && u.pathname === '/api/geocode') {
    const query = String(u.searchParams.get('q') || '').trim();
    if (query.length < 2 || query.length > 200) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Search query must contain 2–200 characters' }));
      return;
    }
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.search = new URLSearchParams({
      q: query,
      format: 'jsonv2',
      limit: '5',
      addressdetails: '1',
    });
    fetch(url, {
      headers: {
        'User-Agent': 'paper-terrain/1.0 (+https://github.com/alexanderchen/paper-terrain)',
        'Accept-Language': String(req.headers['accept-language'] || 'en').slice(0, 100),
      },
      signal: AbortSignal.timeout(15000),
    }).then(async response => {
      if (!response.ok) throw new Error(`Nominatim request failed (${response.status})`);
      const results = await response.json();
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'private, max-age=300',
        'X-Attribution': 'OpenStreetMap contributors',
      });
      res.end(JSON.stringify(results.map(item => ({
        displayName: item.display_name,
        type: item.type,
        lat: Number(item.lat),
        lon: Number(item.lon),
        boundingBox: (item.boundingbox || []).map(Number),
      }))));
    }).catch(error => {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    });
    return;
  }

  if (req.method === 'GET' && u.pathname === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: true, createPlace: Boolean(args.placesDir), mapTilerKey: Boolean(process.env.MAPTILER_KEY) }));
    return;
  }

  if (req.method === 'POST' && u.pathname === '/api/places') {
    if (!args.placesDir) {
      res.writeHead(409, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Place creation requires --places-dir mode' }));
      return;
    }
    let body = '';
    req.on('data', chunk => { body += chunk; if (body.length > 100000) req.destroy(); });
    req.on('end', () => {
      let payload;
      try { payload = JSON.parse(body); } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
        return;
      }
      const validationError = !String(payload.title || '').trim()
        ? 'Place name is required'
        : !Number.isFinite(Number(payload.lat)) || Number(payload.lat) < -85.05112878 || Number(payload.lat) > 85.05112878
          ? 'Latitude must be between -85.0511 and 85.0511'
          : !Number.isFinite(Number(payload.lon)) || Number(payload.lon) < -180 || Number(payload.lon) > 180
            ? 'Longitude must be between -180 and 180'
            : ![2.5, 5, 7.5].includes(Number(payload.halfKm))
              ? 'Frame size must be 2.5, 5, or 7.5 km'
              : null;
      if (validationError) {
        res.writeHead(422, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: validationError }));
        return;
      }
      if (!payload.personal) {
        const provider = providerSummary(Number(payload.lat), Number(payload.lon));
        if (provider?.id === 'GB-ENG' && !process.env.MAPTILER_KEY) {
          res.writeHead(422, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Authenticated UK creation requires MAPTILER_KEY in the Studio environment' }));
          return;
        }
      }
      const argv = [
        path.join(SKILL_DIR, 'scripts', 'create_place.mjs'),
        '--title', String(payload.title || ''),
        '--lat', String(payload.lat),
        '--lon', String(payload.lon),
        '--half-km', String(payload.halfKm || 5),
        '--places-dir', args.placesDir,
      ];
      if (payload.personal) argv.push('--personal');
      const child = spawn(process.execPath, argv, { env: process.env });
      let output = '';
      child.stdout.on('data', chunk => { output += chunk; });
      child.stderr.on('data', chunk => { output += chunk; });
      child.on('exit', code => {
        const createdSlug = output.match(/^Created ([a-z0-9-]+)/m)?.[1];
        res.writeHead(code === 0 ? 201 : 422, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(code === 0
          ? { ok: true, message: output.trim(), slug: createdSlug }
          : { error: output.trim() || `Creator exited with code ${code}` }));
      });
    });
    return;
  }

  if (req.method === 'GET' && u.pathname === '/api/render/status') {
    const { outPath, ...pub } = renderState;
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(pub));
    return;
  }

  if (req.method === 'GET' && u.pathname === '/api/render/download') {
    if (!renderState.outPath || !fs.existsSync(renderState.outPath)) {
      res.writeHead(404); res.end('No rendered file available'); return;
    }
    res.writeHead(200, {
      'Content-Type': 'video/mp4',
      'Content-Disposition': `attachment; filename="${renderState.fileName || 'place_story.mp4'}"`,
      'Content-Length': fs.statSync(renderState.outPath).size,
    });
    fs.createReadStream(renderState.outPath).pipe(res);
    return;
  }

  if (req.method === 'POST' && u.pathname === '/api/render') {
    if (!active) { res.writeHead(404); res.end('No place'); return; }
    if (renderState.running) {
      res.writeHead(409, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Render already in progress' }));
      return;
    }
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      let opts = {};
      try { opts = JSON.parse(body || '{}'); } catch {}
      const aspect = ['1:1', '16:9', '4:3', '9:16'].includes(opts.aspect) ? opts.aspect : '1:1';
      const resPx = [720, 1080, 1440].includes(Number(opts.res)) ? Number(opts.res) : 1440;
      const now = new Date();
      const dateFolder = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const outDir = path.join(process.cwd(), 'renders', dateFolder);
      fs.mkdirSync(outDir, { recursive: true });
      const fileName = `${active.id}_${aspect.replace(':', 'x')}_${resPx}p.mp4`;
      const outPath = path.join(outDir, fileName);

      Object.assign(renderState, { running: true, pct: 0, frame: 0, total: 0, stage: 'starting', outPath, fileName, error: null });
      const child = spawn(process.execPath, [
        path.join(SKILL_DIR, 'scripts', 'render.mjs'),
        '--story', active.story,
        '--assets', active.assets,
        '--res', String(resPx),
        '--aspect', aspect,
        '--out', outPath,
      ], { stdio: ['ignore', 'pipe', 'pipe'] });

      let errTail = '';
      child.stdout.on('data', d => {
        const s = d.toString('utf8');
        const m = s.match(/Frame\s+(\d+)\/(\d+)/);
        if (m) {
          renderState.frame = parseInt(m[1], 10);
          renderState.total = parseInt(m[2], 10);
          renderState.pct = Math.min(95, Math.round((renderState.frame / Math.max(1, renderState.total)) * 95));
          renderState.stage = 'rendering';
        }
        if (s.includes('Wrote data-story')) { renderState.pct = 97; renderState.stage = 'muxing'; }
      });
      child.stderr.on('data', d => { errTail = (errTail + d.toString('utf8')).slice(-800); });
      child.on('close', code => {
        renderState.running = false;
        if (code === 0 && fs.existsSync(outPath)) {
          renderState.pct = 100; renderState.stage = 'done';
        } else {
          renderState.stage = 'error'; renderState.error = errTail || `Exited with code ${code}`;
        }
      });

      res.writeHead(202, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, fileName }));
    });
    return;
  }

  // 2-Way Live Save endpoint: immediately persists edited story.json to disk
  if (req.method === 'POST' && u.pathname === '/api/story') {
    if (!active) { res.writeHead(404); res.end('No place'); return; }
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        fs.writeFileSync(active.story, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, id: active.id, savedAt: Date.now() }));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: e.message }));
      }
    });
    return;
  }

  let filePath = null;
  if (u.pathname === '/' || u.pathname === '/explore') filePath = path.join(SKILL_DIR, 'resources', 'explorer.html');
  else if (u.pathname === '/studio') { res.writeHead(302, { Location: '/?edit=1' + (placeSlug ? `&place=${encodeURIComponent(placeSlug)}` : '') }); res.end(); return; }
  else if (u.pathname === '/editor.js') filePath = path.join(SKILL_DIR, 'resources', 'editor.js');
  else if (u.pathname === '/audio.js') filePath = path.join(SKILL_DIR, 'resources', 'audio.js');
  else if (u.pathname === '/home.js') filePath = path.join(SKILL_DIR, 'resources', 'home.js');
  else if (u.pathname === '/flight.js') filePath = path.join(SKILL_DIR, 'resources', 'flight.js');
  else if (u.pathname === '/browser_render.js') filePath = path.join(SKILL_DIR, 'resources', 'browser_render.js');
  else if (u.pathname === '/viewer') filePath = path.join(SKILL_DIR, 'resources', 'viewer.html');
  else if (u.pathname === '/story.json' && active) filePath = active.story;
  else if (u.pathname === '/dossier.md' && active) filePath = path.join(path.dirname(active.story), 'dossier.md');
  else if (u.pathname.startsWith('/vendor/') || u.pathname.startsWith('/fonts/')) filePath = path.join(SKILL_DIR, 'resources', u.pathname);
  else if (u.pathname.startsWith('/assets/') && active) filePath = path.join(active.assets, u.pathname.slice('/assets/'.length));

  if (!filePath || !fs.existsSync(filePath)) {
    res.writeHead(404); res.end('Not found'); return;
  }
  res.writeHead(200, {
    'Content-Type': mime[path.extname(filePath)] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(args.port, args.host, () => {
  const displayHost = args.host === '0.0.0.0' ? 'localhost' : args.host;
  console.log(`Place Story Explorer -> http://${displayHost}:${args.port}`);
  console.log(`Place Story Studio   -> http://${displayHost}:${args.port}/?edit=1`);
  if (args.host === '0.0.0.0') console.log('Listening on all IPv4 interfaces (0.0.0.0).');
  if (args.placesDir) {
    console.log(`Collection mode -> ${args.placesDir} (${listPlaces().map(p => p.id).join(', ')})`);
  } else {
    console.log(`Single-place mode -> ${args.story}`);
  }
});
