import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { fetchTerrain, terrainLayout } from './fetch_terrarium.mjs';

function chunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  let crc = 0xffffffff;
  for (const byte of Buffer.concat([name, data])) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([length, name, data, checksum]);
}

test('chooses a tile mosaic covering each canonical frame', () => {
  for (const [lat, lon] of [[51.428, -1.854], [56.67, -5.0], [42.46, -71.35]]) {
    for (const halfKm of [2.5, 5, 7.5]) {
      const { pinPx, pinPy, mPerPx } = terrainLayout(lat, lon, halfKm);
      const halfPx = halfKm * 1000 / mPerPx;
      assert.ok(pinPx - halfPx >= 0 && pinPx + halfPx <= 767);
      assert.ok(pinPy - halfPx >= 0 && pinPy + halfPx <= 767);
    }
  }
  assert.throws(() => terrainLayout(91, 0, 5));
  assert.throws(() => terrainLayout(51, 0, 4));
});

test('downloads tiles with metadata and refuses to replace existing data', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'paper-terrain-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(path.join(dir, 'story.json'), JSON.stringify({
    title: 'Avebury', lat: 51.428, lon: -1.854, halfKm: 5,
  }));
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(256, 0);
  ihdr.writeUInt32BE(256, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const image = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.alloc(256 * (256 * 3 + 1)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  const urls = [];
  const mockFetch = async url => {
    urls.push(url);
    return new Response(image, { headers: { 'x-amz-meta-x-imagery-sources': 'uk_lidar/example.tif' } });
  };
  const meta = await fetchTerrain(dir, mockFetch);
  assert.equal(urls.length, 9);
  assert.match(urls[0], new RegExp(`/${meta.zoom}/${meta.xt - 1}/${meta.yt - 1}\\.png$`));
  assert.deepEqual(meta.elevationSources, ['uk_lidar/example.tif']);
  assert.deepEqual(await fs.readFile(path.join(dir, 'assets', 'terrarium_2_2.png')), image);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir, 'assets', 'meta.json'))), meta);
  await assert.rejects(fetchTerrain(dir, mockFetch), /Refusing to overwrite/);
  assert.equal(urls.length, 9);
});

test('does not publish tiles if a download fails', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'paper-terrain-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(path.join(dir, 'story.json'), JSON.stringify({ lat: 51.428, lon: -1.854, halfKm: 5 }));
  await assert.rejects(fetchTerrain(dir, async () => new Response('missing', { status: 404 })), /404/);
  await assert.rejects(fetchTerrain(dir, async () => new Response('not a PNG')), /Invalid 256×256 RGB PNG/);
  assert.deepEqual(await fs.readdir(path.join(dir, 'assets')), []);
});
