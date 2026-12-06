#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { providerSummary, slugify } from './providers.mjs';
import { fetchTerrain } from './fetch_terrarium.mjs';
import { fetchOpenTopoMap, fetchNlsApiMap, fetchNlsSixInchPersonalMap, fetchNlsInterwarPersonalMap, fetchNls25kPersonalMap } from './fetch_raster_map.mjs';
import { fetchNhleOverlay } from './fetch_nhle.mjs';
import { buildPlacePreview } from './build_previews.mjs';
import { researchPlace } from './research_place.mjs';
import { researchGlobalPlace } from './research_global.mjs';
import { fetchOhmMaps } from './fetch_ohm_maps.mjs';

export async function createPlace({ title, lat, lon, halfKm = 5, placesDir, personal = false }) {
  const numericLat = Number(lat);
  const numericLon = Number(lon);
  const numericHalfKm = Number(halfKm);
  if (!Number.isFinite(numericLat) || numericLat < -85.05112878 || numericLat > 85.05112878) {
    throw new Error('Latitude must be between -85.0511 and 85.0511');
  }
  if (!Number.isFinite(numericLon) || numericLon < -180 || numericLon > 180) {
    throw new Error('Longitude must be between -180 and 180');
  }
  if (![2.5, 5, 7.5].includes(numericHalfKm)) {
    throw new Error('Frame size must be 2.5, 5, or 7.5 km');
  }
  const slug = slugify(title);
  if (!slug) throw new Error('A title containing letters or numbers is required');
  const zone = providerSummary(lat, lon);
  if (!zone) throw new Error('Coordinates are outside supported latitude/longitude ranges');
  if (!personal && zone.id === 'GB-ENG' && !process.env.MAPTILER_KEY) {
    throw new Error('Authenticated UK creation requires MAPTILER_KEY');
  }
  const root = path.resolve(placesDir);
  await fs.mkdir(root, { recursive: true });
  const placeDir = path.join(root, slug);
  try {
    await fs.access(placeDir);
    throw new Error(`Place "${slug}" already exists`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await fs.mkdir(placeDir, { recursive: false });
  const story = {
    title,
    lat: numericLat,
    lon: numericLon,
    halfKm: numericHalfKm,
    duration: 77.7,
    showPlaceSign: false,
    captionStyle: 'holo3d',
    todayLabel: false,
    liveOverlayStart: 71.1,
    fadeOutSec: 1.8,
    timelineYears: personal && zone.id === 'GB-ENG' ? [1900, 1935, 1955, 2026] : [2026],
    historicalMaps: [{ t: 0, file: 'layers/historical/open_topo_modern.webp', fadeDur: 0 }],
    yearKeys: [[0, 2026], [77.7, 2026]],
    historicalEvents: [],
    explorePlaces: [],
    sources: [{ name: 'OpenTopoMap', url: 'https://opentopomap.org/about' }],
    dataRegion: zone.id,
    publicationMode: personal ? 'personal-local' : 'authenticated-api',
    fieldNotes: {
      summary: `A coordinate-created ${zone.name} place. Research and source curation are generated from the selected regional providers.`,
      facts: [
        `Geographic provider zone: ${zone.id}.`,
        `Elevation: ${zone.elevation}; modern mapping: ${zone.modernMap}.`,
        zone.id === 'GB-ENG' ? 'Verified NHLE designation records populate the initial story and dossier.' : 'Regional heritage research still requires manual editorial verification.',
      ],
    },
  };
  if (personal && zone.id === 'GB-ENG') {
    story.historicalMaps.unshift(
      { t: 0, file: 'layers/historical/nls_6inch_1900_personal.webp', fadeDur: 0 },
      { t: 25, file: 'layers/historical/nls_1inch_1935_personal.webp', fadeDur: 1.7 },
      { t: 50, file: 'layers/historical/nls_25k_1955_personal.webp', fadeDur: 1.7 },
    );
    story.historicalMaps[story.historicalMaps.length - 1].t = 71.1;
    story.yearKeys = [[0, 1900], [25, 1935], [50, 1955], [71.1, 2026], [77.7, 2026]];
  } else if (!personal && zone.id === 'GB-ENG') {
    story.historicalMaps.unshift(
      { t: 0, file: 'layers/historical/nls_api_six-inch-1900_1900.webp', fadeDur: 0 },
      { t: 18, file: 'layers/historical/nls_api_popular-1940_1940.webp', fadeDur: 1.7 },
      { t: 36, file: 'layers/historical/nls_api_provisional-1950_1950.webp', fadeDur: 1.7 },
      { t: 54, file: 'layers/historical/nls_api_seventh-series-1955_1955.webp', fadeDur: 1.7 },
    );
    story.historicalMaps[story.historicalMaps.length - 1].t = 71.1;
    story.timelineYears = [1900, 1940, 1950, 1955, 2026];
    story.yearKeys = [[0, 1900], [18, 1940], [36, 1950], [54, 1955], [71.1, 2026], [77.7, 2026]];
  }
  await fs.writeFile(path.join(placeDir, 'story.json'), JSON.stringify(story, null, 2) + '\n');
  await fetchTerrain(placeDir);
  await fetchOpenTopoMap(placeDir);
  if (personal && zone.id === 'GB-ENG') {
    await fetchNlsSixInchPersonalMap(placeDir);
    await fetchNlsInterwarPersonalMap(placeDir);
    await fetchNls25kPersonalMap(placeDir);
    await fetchNhleOverlay(placeDir);
  } else if (!personal && zone.id === 'GB-ENG') {
    await fetchNlsApiMap(placeDir, { preset: 'six-inch-1900' });
    await fetchNlsApiMap(placeDir, { preset: 'popular-1940' });
    await fetchNlsApiMap(placeDir, { preset: 'provisional-1950' });
    await fetchNlsApiMap(placeDir, { preset: 'seventh-series-1955' });
    await fetchNhleOverlay(placeDir);
  }
  if (zone.id === 'GB-ENG') {
    console.log('Researching verified NHLE records…');
    await researchPlace(placeDir);
  } else if (zone.id === 'GLOBAL') {
    console.log('Researching nearby Wikipedia and Wikidata records…');
    await researchGlobalPlace(placeDir);
    try {
      console.log('Rendering OpenHistoricalMap period layers…');
      await fetchOhmMaps(placeDir, { years: [1900, 1950, 2000] });
    } catch (error) {
      console.log(`OHM fallback skipped: ${error.message}`);
    }
  }
  const metaPath = path.join(placeDir, 'assets', 'meta.json');
  const meta = JSON.parse(await fs.readFile(metaPath, 'utf8'));
  Object.assign(meta, {
    dataRegion: zone.id,
    providerZone: zone.name,
    providers: {
      elevation: zone.elevation,
      modernMap: zone.modernMap,
      historicalMaps: zone.historicalMaps,
      heritage: zone.heritage,
    },
    publicationMode: personal ? 'personal-local' : 'authenticated-api',
    mapCredits: {
      historical: personal && zone.id === 'GB-ENG'
        ? 'Reproduced with the permission of the National Library of Scotland. Personal/local demo only.'
        : '',
      modern: 'Map data © OpenStreetMap contributors, SRTM | Map rendering © OpenTopoMap (CC BY-SA).',
    },
  });
  await fs.writeFile(metaPath, JSON.stringify(meta, null, 2) + '\n');
  await fs.writeFile(path.join(placeDir, 'dossier.md'),
    `# Place Dossier — ${title}\n\n` +
    `**Region**: ${zone.name} (${zone.id})  \n` +
    `**Frame**: ${Number(lat).toFixed(6)}, ${Number(lon).toFixed(6)} · halfKm ${halfKm}  \n` +
    `**Providers**: ${zone.elevation}, ${zone.modernMap}, ${zone.heritage}  \n` +
    `**Publication status**: ${personal ? 'Personal/local use' : 'Authenticated NLS/MapTiler workflow'}  \n` +
    `${zone.publishing}\n`);
  const preview = buildPlacePreview(placeDir, slug);
  const placesJsonPath = path.join(path.dirname(path.resolve(placesDir)), 'places.json');
  let registry = { defaultId: slug, places: [] };
  try {
    registry = JSON.parse(await fs.readFile(placesJsonPath, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  registry.defaultId ||= slug;
  registry.places = [...(registry.places || []).filter(place => place.id !== slug), preview]
    .filter(Boolean).sort((a, b) => a.id.localeCompare(b.id));
  await fs.writeFile(placesJsonPath, JSON.stringify(registry, null, 2) + '\n');
  return { slug, placeDir, zone };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const get = key => args.includes(key) ? args[args.indexOf(key) + 1] : undefined;
  const title = get('--title'), lat = Number(get('--lat')), lon = Number(get('--lon'));
  const placesDir = get('--places-dir');
  if (!title || !Number.isFinite(lat) || !Number.isFinite(lon) || !placesDir) {
    console.error('Usage: node create_place.mjs --title <name> --lat <lat> --lon <lon> --places-dir <dir> [--half-km 2.5|5|7.5] [--personal]');
    process.exitCode = 1;
  } else {
    try {
      const result = await createPlace({
        title, lat, lon,
        halfKm: Number(get('--half-km') || 5),
        placesDir,
        personal: args.includes('--personal'),
      });
      console.log(`Created ${result.slug} using provider zone ${result.zone.id}.`);
      console.log(result.placeDir);
    } catch (error) {
      console.error(`Create place failed: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
