#!/usr/bin/env node
/**
 * Paper Terrain — Zero-dependency Batch Export (100% identical to browser Export mode).
 * Serves docs/ statically so explorer.html + editor.js + browser_render.js run the exact
 * in-browser WebCodecs H.264 + OfflineAudioContext 48 kHz AAC pipeline in headless Chrome.
 *
 * Usage:
 *   node skills/paper-terrain/scripts/batch_export.mjs --out renders --places lawai-valley-hi,acadia-me,carlisle-ma
 *   node skills/paper-terrain/scripts/batch_export.mjs --out renders --all
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const getArg = (k, def = '') => { const i = args.indexOf(k); return i >= 0 ? (args[i + 1] || def) : def; };
const docsDir = path.resolve(getArg('--docs', 'docs'));
const outDir = path.resolve(getArg('--out', 'renders'));
const aspect = getArg('--aspect', '1:1');
const res = getArg('--res', '1440');
const driveFolder = getArg('--drive-folder', '');
const skipExisting = args.includes('--skip-existing');
const allFlag = args.includes('--all');
const placesArg = getArg('--places', '');

fs.mkdirSync(outDir, { recursive: true });

let slugs = [];
if (allFlag) {
  const pj = JSON.parse(fs.readFileSync(path.join(docsDir, 'places.json'), 'utf8'));
  slugs = (pj.places || []).map(p => p.id);
} else if (placesArg) {
  slugs = placesArg.split(',').map(s => s.trim()).filter(Boolean);
} else {
  console.error('Specify --places slug1,slug2 or --all');
  process.exit(1);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
};

const server = http.createServer((req, resObj) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  let rel = decodeURIComponent(u.pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const fp = path.join(docsDir, rel);
  if (!fp.startsWith(docsDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
    resObj.writeHead(404); resObj.end('Not found'); return;
  }
  resObj.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(resObj);
});

await new Promise(r => server.listen(0, '127.0.0.1', r));
const httpPort = server.address().port;

const chromeBin = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const cdpPort = 9400 + Math.floor(Math.random() * 400);
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-batch-export-'));

const proc = spawn(chromeBin, [
  '--headless=new',
  '--no-sandbox',
  '--disable-gpu-sandbox',
  `--user-data-dir=${profileDir}`,
  '--use-gl=angle',
  '--use-angle=metal',
  '--enable-webgl',
  '--ignore-gpu-blocklist',
  '--window-size=1440,900',
  `--remote-debugging-port=${cdpPort}`,
  'about:blank',
], { stdio: 'ignore' });

let targets = null;
for (let i = 0; i < 40; i++) {
  await new Promise(r => setTimeout(r, 250));
  try {
    targets = await new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${cdpPort}/json/list`, r => {
        let d = ''; r.on('data', c => d += c); r.on('end', () => resolve(JSON.parse(d)));
      }).on('error', reject);
    });
    if (targets?.length) break;
  } catch {}
}
if (!targets?.length) throw new Error('Chrome DevTools failed to start');

const pageTarget = targets.find(t => t.type === 'page') || targets[0];
const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
await new Promise(r => { ws.onopen = r; });

let msgId = 1;
const pending = new Map();
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id);
    pending.delete(m.id);
    if (m.error) reject(new Error(m.error.message || JSON.stringify(m.error)));
    else resolve(m.result);
  }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = msgId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
const evalVal = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  return r?.result?.value;
};

await send('Page.enable');
await send('Runtime.enable');
await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: outDir });

const aspectTag = aspect.replace(':', 'x');
const uploadQueue = [];
const uploadErrors = [];
let activeUploads = 0;
let uploadedCount = 0;
const runNextUpload = () => {
  while (activeUploads < 2 && uploadQueue.length) {
    const job = uploadQueue.shift();
    activeUploads++;
    const up = spawn('gdrive', ['mutate', 'upload', job.file, '--parent', driveFolder], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    up.stdout.on('data', d => out += d);
    up.stderr.on('data', d => err += d);
    up.on('close', code => {
      activeUploads--;
      if (code === 0) { uploadedCount++; console.log(`  [Drive ${uploadedCount}] ${out.trim()}`); }
      else if ((job.retries || 0) < 2) {
        console.warn(`  [Drive RETRY] ${path.basename(job.file)} in 6s...`);
        setTimeout(() => { uploadQueue.push({ file: job.file, retries: (job.retries || 0) + 1 }); runNextUpload(); }, 6000);
      }
      else { console.error(`  [Drive ERR] ${job.file}: ${err.trim()}`); uploadErrors.push(`${job.file}: ${err.trim()}`); }
      runNextUpload();
    });
  }
};

try {
  for (let i = 0; i < slugs.length; i++) {
    const slug = slugs[i];
    const expectedName = `${slug}_${aspectTag}_${res}p.mp4`;
    const outFile = path.join(outDir, expectedName);
    if (skipExisting && fs.existsSync(outFile) && fs.statSync(outFile).size > 50000) {
      console.log(`[${i + 1}/${slugs.length}] ${slug} -> skipped (already exists)`);
      continue;
    }
    if (fs.existsSync(outFile)) fs.unlinkSync(outFile);

    const t0 = Date.now();
    process.stdout.write(`[${i + 1}/${slugs.length}] ${slug} (${aspect} ${res}p)... `);

    await send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/?place=${encodeURIComponent(slug)}&edit=1` });

    // Wait for Export mode UI (#rpGoBtn) to mount cleanly
    let ready = false;
    for (let k = 0; k < 120; k++) {
      await new Promise(r => setTimeout(r, 250));
      if (await evalVal('Boolean(document.getElementById("rpGoBtn"))')) { ready = true; break; }
    }
    if (!ready) throw new Error(`Timed out loading Export UI for ${slug}`);

    // Ensure desired aspect & resolution are selected, and reset pacing to exact 1.0x default
    await evalVal(`
      try { localStorage.removeItem('paperTerrain.pacing'); } catch {}
      document.querySelector('#rpAspect .rp-opt[data-a="${aspect}"]')?.click();
      document.querySelector('#rpRes .rp-opt[data-r="${res}"]')?.click();
    `);
    await new Promise(r => setTimeout(r, 250));

    // Trigger Render MP4
    await evalVal('document.getElementById("rpGoBtn").click();');

    // Wait for Done status + file on disk
    let statusText = '';
    for (let k = 0; k < 1200; k++) {
      await new Promise(r => setTimeout(r, 500));
      statusText = String(await evalVal('document.getElementById("rpStatus")?.textContent || ""') || '');
      if (statusText.startsWith('Error:')) throw new Error(`${slug}: ${statusText}`);
      if (statusText.startsWith('Done') && fs.existsSync(outFile) && fs.statSync(outFile).size > 50000) {
        // Wait briefly for download flush
        await new Promise(r => setTimeout(r, 600));
        break;
      }
    }
    if (!fs.existsSync(outFile)) throw new Error(`Missing output file ${outFile} (status: ${statusText})`);

    const probe = execFileSync('ffprobe', [
      '-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels:format=duration,size',
      '-of', 'compact=p=0:nk=1', outFile
    ], { encoding: 'utf8' }).trim().replace(/\n/g, ' | ');
    const sec = ((Date.now() - t0) / 1000).toFixed(1);
    const mb = (fs.statSync(outFile).size / 1048576).toFixed(1);
    console.log(`OK (${mb} MB in ${sec}s) -> ${probe}`);
    if (driveFolder) {
      uploadQueue.push({ file: outFile });
      runNextUpload();
    }
  }
  if (driveFolder) {
    console.log(`Waiting for remaining Google Drive uploads (active=${activeUploads}, queued=${uploadQueue.length})...`);
    while (activeUploads > 0 || uploadQueue.length > 0) {
      await new Promise(r => setTimeout(r, 500));
    }
    if (uploadErrors.length) throw new Error(`Drive upload errors:\n${uploadErrors.join('\n')}`);
    console.log(`All ${uploadedCount} Google Drive uploads complete!`);
  }
} finally {
  ws.close();
  proc.kill();
  server.close();
  try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
}
