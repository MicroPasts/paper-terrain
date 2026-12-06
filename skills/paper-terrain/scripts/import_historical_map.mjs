#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

function validateUrl(raw) {
  const url = new URL(raw);
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Map URL must use HTTP or HTTPS');
  return url;
}

export async function importHistoricalMap(placeDir, {
  url,
  year,
  label = 'Historical map',
  source = 'David Rumsey Map Collection',
  credit = 'David Rumsey Map Collection, David Rumsey Map Center, Stanford University Libraries',
  permission = 'review-required',
  discovery = 'Curated discovery',
  replace = false,
}) {
  const storyPath = path.join(placeDir, 'story.json');
  const story = JSON.parse(await fs.readFile(storyPath, 'utf8'));
  const mapYear = Number(year);
  if (!Number.isInteger(mapYear) || mapYear < 1200 || mapYear > new Date().getFullYear()) {
    throw new Error('A valid four-digit map year is required');
  }
  if (!['review-required', 'public-domain', 'cc-by', 'cc-by-nc-sa', 'licensed'].includes(permission)) {
    throw new Error(`Unknown permission mode: ${permission}`);
  }
  const imageUrl = validateUrl(url);
  const slug = String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'historical-map';
  const outputRel = `layers/historical/imported_${slug}_${mapYear}.webp`;
  const output = path.join(placeDir, 'assets', outputRel);
  await fs.mkdir(path.dirname(output), { recursive: true });
  if (!replace) {
    try {
      await fs.access(output);
      throw new Error(`Refusing to overwrite ${output}`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const response = await fetch(imageUrl, {
    headers: { 'User-Agent': 'paper-terrain/1.0 (+https://github.com/alexanderchen/paper-terrain)' },
    signal: AbortSignal.timeout(120000),
  });
  if (!response.ok) throw new Error(`${source} image request failed (${response.status})`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 12) throw new Error(`${source} returned an empty or invalid image`);
  const ext = contentExtension(response.headers.get('content-type'), imageUrl.pathname);
  if (!ext) throw new Error(`${source} did not return a supported JPEG, PNG, TIFF, JP2, or WebP image`);
  const tempDir = await fs.mkdtemp(path.join(placeDir, '.map-import-'));
  try {
    const sourceFile = path.join(tempDir, `source.${ext}`);
    await fs.writeFile(sourceFile, bytes);
    execFileSync('magick', [
      sourceFile,
      '-resize', '2048x2048>',
      '-gravity', 'center',
      '-background', '#D4D1CB',
      '-extent', '2048x2048',
      '-quality', '88',
      output,
    ]);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
  const entry = { t: story.historicalMaps.length ? Math.max(0, 71.1 - story.historicalMaps.length * 18) : 0, file: outputRel, fadeDur: 1.7 };
  story.historicalMaps = [...(story.historicalMaps || []).filter(map => map.file !== outputRel), entry]
    .sort((a, b) => Number(a.file.match(/(\d{4})/)?.[1] || 2026) - Number(b.file.match(/(\d{4})/)?.[1] || 2026));
  story.timelineYears = [...new Set([...(story.timelineYears || []), mapYear])].sort((a, b) => a - b);
  story.sources = [
    ...(story.sources || []).filter(item => item.name !== source),
    { name: source, url: imageUrl.href },
  ];
  story.importedMaps = [
    ...(story.importedMaps || []).filter(map => map.file !== outputRel),
    {
      file: outputRel,
      year: mapYear,
      label,
      source,
      sourceUrl: imageUrl.href,
      credit,
      permission,
      discovery,
      requiresGeoreferencing: true,
      note: permission === 'review-required'
        ? 'Rights and map alignment require editorial review before publication.'
        : 'Verify image alignment and attribution before publication.',
    },
  ];
  await fs.writeFile(storyPath, JSON.stringify(story, null, 2) + '\n');
  const dossierPath = path.join(placeDir, 'dossier.md');
  const dossier = await fs.readFile(dossierPath, 'utf8').catch(() => '');
  await fs.writeFile(dossierPath, `${dossier}\n\n## Imported historical map\n\n- **${mapYear} — ${label}** from [${source}](${imageUrl.href})\n- Credit: ${credit}\n- Rights mode: ${permission}\n- Discovery: ${discovery}\n- Workflow: imported as a 2048×2048 image; requires manual georeferencing/alignment review before use or publication.\n`);
  return { output, outputRel, year: mapYear };
}

function contentExtension(contentType, pathname) {
  if (/image\/jpeg/i.test(contentType || '') || /\\.jpe?g$/i.test(pathname)) return 'jpg';
  if (/image\/png/i.test(contentType || '') || /\\.png$/i.test(pathname)) return 'png';
  if (/image\/webp/i.test(contentType || '') || /\\.webp$/i.test(pathname)) return 'webp';
  if (/image\/tiff/i.test(contentType || '') || /\\.tiff?$/i.test(pathname)) return 'tif';
  if (/image\/jp2|image\/jpeg2000/i.test(contentType || '') || /\\.jp2$/i.test(pathname)) return 'jp2';
  return null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const get = flag => args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined;
  try {
    const placeDir = get('--place-dir'), url = get('--url'), year = Number(get('--year'));
    if (!placeDir || !url || !Number.isFinite(year)) {
      throw new Error('Usage: node import_historical_map.mjs --place-dir <dir> --url <image-or-iiif-url> --year 1900 [--label "..."] [--source "..."] [--credit "..."] [--permission review-required|public-domain|cc-by|cc-by-nc-sa|licensed] [--discovery OldMapsOnline] [--replace]');
    }
    const result = await importHistoricalMap(placeDir, {
      url,
      year,
      label: get('--label') || `Historical map ${year}`,
      source: get('--source') || 'David Rumsey Map Collection',
      credit: get('--credit') || 'David Rumsey Map Collection, David Rumsey Map Center, Stanford University Libraries',
      permission: get('--permission') || 'review-required',
      discovery: get('--discovery') || 'Curated discovery',
      replace: args.includes('--replace'),
    });
    console.log(`Imported ${result.year} map to ${path.relative('.', result.output)}`);
  } catch (error) {
    console.error(`Historical map import failed: ${error.message}`);
    process.exitCode = 1;
  }
}
