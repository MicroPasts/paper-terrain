#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const USER_AGENT = 'paper-terrain/1.0 (+https://github.com/alexanderchen/paper-terrain)';
const WIKIPEDIA = 'https://en.wikipedia.org/w/api.php';
const WIKIDATA = 'https://www.wikidata.org/w/api.php';
const DATE_PROPERTIES = ['P571', 'P1619', 'P580', 'P577', 'P571'];

async function jsonRequest(url, label) {
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`${label} request failed (${response.status})`);
  const body = await response.json();
  if (body.error) throw new Error(`${label} request failed: ${body.error.info || body.error.code}`);
  return body;
}

function wikidataYear(entity) {
  for (const property of DATE_PROPERTIES) {
    for (const claim of entity?.claims?.[property] || []) {
      const time = claim.mainsnak?.datavalue?.value?.time;
      const match = typeof time === 'string' ? time.match(/^[+-](\d{4})/) : null;
      if (match) return Number(match[1]);
    }
  }
  return null;
}

function localOffsets(lat, lon, targetLat, targetLon) {
  const kmPerLat = 111.32;
  const kmPerLon = 111.32 * Math.cos(lat * Math.PI / 180);
  return {
    xKm: Number(((targetLon - lon) * kmPerLon).toFixed(3)),
    zKm: Number(((lat - targetLat) * kmPerLat).toFixed(3)),
  };
}

function captionFor(title, kindYear) {
  const words = title
    .replace(/\([^)]*\)/g, '')
    .replace(/[,:;].*$/, '')
    .trim().split(/\s+/).slice(0, 4).join(' ')
    .replace(/\s+(and|of|the)$/i, '');
  const verbs = ['anchors', 'marks', 'preserves', 'frames', 'reveals'];
  const verb = verbs[Math.abs([...title].reduce((sum, char) => sum + char.charCodeAt(0), 0)) % verbs.length];
  return `${words} ${verb} the local history.`.replace(/\s+/g, ' ').trim();
}

function sentenceCaption(record) {
  const description = String(record.description || '').replace(/\.$/, '').trim().toLowerCase();
  const subject = `${record.title} ${description}`.toLowerCase();
  let name = record.title.replace(/\([^)]*\)/g, '').trim().split(/\s+/).slice(0, 4).join(' ')
    .replace(/\s+(and|of|the)$/i, '');
  if (/^Headquarters of /i.test(record.title)) {
    name = record.title.replace(/^Headquarters of /i, '').replace(/\s+League$/i, ' League').split(/\s+/).slice(0, 3).join(' ');
    name = `${name} headquarters`;
  }
  name = name.replace(/^the /, match => match[0].toUpperCase() + match.slice(1));
  const semantic = [
    [/records? office|archive|tabularium/, `${name} kept the city's official records.`],
    [/triumphal arch|arch of|archway/, `${name} celebrates imperial triumph.`],
    [/temple/, `${name} preserves ancient religious space.`],
    [/basilica/, `${name} served Roman civic life.`],
    [/church|cathedral/, `${name} anchors historic local worship.`],
    [/synagogue/, `${name} preserves Jewish community history.`],
    [/mosque/, `${name} anchors historic Islamic worship.`],
    [/museum/, `${name} preserves the region's collections.`],
    [/palace|royal/, `${name} shaped the city's elite quarter.`],
    [/prison|jail/, `${name} reveals the city's punitive past.`],
    [/pool|fountain|water/, `${name} marks a historic water space.`],
    [/bridge/, `${name} connects historic river districts.`],
    [/railway|station/, `${name} transformed regional passenger travel.`],
    [/square|plaza|market/, `${name} concentrates public city life.`],
    [/theat|amphitheat/, `${name} staged public spectacle and gathering.`],
    [/university|school|college/, `${name} shaped local education.`],
    [/park|garden/, `${name} frames the historic landscape.`],
    [/geographic society|geographical society/, `${name} advanced geographic knowledge.`],
    [/institut|institute|academy|learned society/, `${name} preserves scholarly and civic exchange.`],
    [/ministry|ministry of/, `${name} anchors public administration.`],
    [/hotel/, `${name} shaped historic travel and commerce.`],
    [/tower|skyscraper/, `${name} reshapes the city skyline.`],
    [/headquarters|head office/, `${name} anchors its institution.`],
    [/parliament|representatives|government building/, `${name} anchors national politics.`],
    [/capital|metropolitan/, `${name} concentrates metropolitan life.`],
    [/forum|civic|government|senate/, `${name} anchors ancient civic life.`],
  ];
  const match = semantic.find(([pattern]) => pattern.test(subject));
  return match ? match[1].replace(/\s+/g, ' ') : captionFor(record.title);
}

export async function researchGlobalPlace(placeDir) {
  const storyPath = path.join(placeDir, 'story.json');
  const story = JSON.parse(await fs.readFile(storyPath, 'utf8'));
  const search = new URL(WIKIPEDIA);
  search.search = new URLSearchParams({
    action: 'query',
    generator: 'geosearch',
    ggscoord: `${story.lat}|${story.lon}`,
    ggsradius: String(Math.ceil(story.halfKm * 1000)),
    ggslimit: '50',
    ggsnamespace: '0',
    prop: 'coordinates|pageprops',
    colimit: 'max',
    format: 'json',
    formatversion: '2',
  });
  const pagesBody = await jsonRequest(search, 'Wikipedia geosearch');
  const pages = (pagesBody.query?.pages || [])
    .filter(page => page.coordinates?.[0] && page.pageprops?.wikibase_item);
  const ids = pages.map(page => page.pageprops.wikibase_item);
  if (ids.length < 6) throw new Error(`Only ${ids.length} coordinate-backed Wikipedia/Wikidata pages were found`);
  const entitiesUrl = new URL(WIKIDATA);
  entitiesUrl.search = new URLSearchParams({
    action: 'wbgetentities',
    ids: ids.join('|'),
    props: 'claims|sitelinks|descriptions',
    languages: 'en',
    sitefilter: 'enwiki',
    format: 'json',
  });
  const entities = (await jsonRequest(entitiesUrl, 'Wikidata entities')).entities || {};
  const summariesUrl = new URL(WIKIPEDIA);
  summariesUrl.search = new URLSearchParams({
    action: 'query',
    pageids: pages.map(page => page.pageid).join('|'),
    prop: 'extracts',
    exintro: '1',
    explaintext: '1',
    exsentences: '2',
    format: 'json',
    formatversion: '2',
  });
  const summaries = new Map((await jsonRequest(summariesUrl, 'Wikipedia summaries')).query?.pages?.map(
    page => [page.pageid, page.extract || '']
  ) || []);
  const records = pages.map(page => {
    const entity = entities[page.pageprops.wikibase_item];
    const coordinate = page.coordinates[0];
    return {
      ...localOffsets(story.lat, story.lon, coordinate.lat, coordinate.lon),
      title: page.title,
      year: wikidataYear(entity),
      pageid: page.pageid,
      wikibaseId: page.pageprops.wikibase_item,
      url: `https://en.wikipedia.org/?curid=${page.pageid}`,
      wikidataUrl: `https://www.wikidata.org/wiki/${page.pageprops.wikibase_item}`,
      extract: summaries.get(page.pageid) || '',
      description: entity?.descriptions?.en?.value || '',
    };
  }).filter(record =>
    !/^(?:\d{4}\s)|\b(revolution|protests?|siege|cup|war|incident|parade|campaign)\b/i.test(record.title) &&
    Math.abs(record.xKm) <= story.halfKm * 0.88 &&
    Math.abs(record.zKm) <= story.halfKm * 0.88
  );
  const distributed = [];
  for (const record of records.sort((a, b) => Number(Boolean(b.year)) - Number(Boolean(a.year)) || a.pageid - b.pageid)) {
    if (distributed.length >= 15) break;
    const minDistance = Math.min(0.35, story.halfKm * 0.004);
    if (distributed.some(other => Math.hypot(record.xKm - other.xKm, record.zKm - other.zKm) < minDistance)) continue;
    distributed.push(record);
  }
  if (distributed.length < 10) throw new Error(`Only ${distributed.length} spatially distinct Wikipedia pages were found; widen the frame or provide a curated source list`);
  story.explorePlaces = distributed.map(record => ({
    year: record.year ? `${record.year}:` : '',
    caption: sentenceCaption(record),
    xKm: record.xKm,
    zKm: record.zKm,
    era: String(story.historicalMaps.at(-1)?.file.match(/(\d{4})/)?.[1] || 2026),
  }));
  const dated = distributed.filter(record => record.year).sort((a, b) => a.year - b.year);
  story.historicalEvents = dated.slice(0, 8).map((record, index) => ({
    year: `${record.year}:`,
    caption: sentenceCaption(record),
    xKm: record.xKm,
    zKm: record.zKm,
    panelYawDeg: [-30, -12, 24, 38, -20, 12, 30, -8][index],
    isAreaWide: false,
    tStart: 5 + index * 8.2,
    tEnd: 8.8 + index * 8.2,
    highlightWords: [],
    accentKind: 0,
  }));
  story.timelineYears = [...new Set([...(story.timelineYears || []), ...dated.map(record => record.year), 2026])].sort((a, b) => a - b);
  story.sources = [
    ...(story.sources || []).filter(source => source.name !== 'Wikipedia / Wikidata'),
    { name: 'Wikipedia / Wikidata', url: `https://en.wikipedia.org/?curid=${pages[0].pageid}` },
  ];
  story.research = {
    provider: 'Wikipedia geosearch and Wikidata structured dates',
    licence: 'Wikipedia CC BY-SA; Wikidata CC0',
    sourceUrl: 'https://en.wikipedia.org/wiki/Wikipedia:Reusing_Wikipedia_content',
    generatedAt: new Date().toISOString(),
    method: 'Coordinate-backed nearby articles; only explicit Wikidata date claims become milestones.',
    selectedRecords: distributed.length,
    datedRecords: dated.length,
    historicalMaps: 'No stable OHM raster export verified; modern basemap retained.',
  };
  await fs.writeFile(storyPath, JSON.stringify(story, null, 2) + '\n');
  const dossierPath = path.join(placeDir, 'dossier.md');
  const existing = await fs.readFile(dossierPath, 'utf8').catch(() => '');
  const lines = [
    '\n## Global research records',
    '',
    ...distributed.map(record =>
      `- **${record.year || 'Date not stated'} — ${record.title}** ([Wikipedia](${record.url}) · [Wikidata](${record.wikidataUrl}))`
    ),
    '',
    'Coordinates come from Wikipedia page coordinates. Milestone years come only from explicit Wikidata date claims and require editorial review before publication.',
    '',
    'Historical maps: OpenHistoricalMap is CC0/explicitly licensed, but no stable public raster export endpoint was verified for this static mosaic workflow. The place remains modern-map-only until a suitable licensed tile or image source is supplied.',
  ];
  await fs.writeFile(dossierPath, `${existing}${lines.join('\n')}\n`);
  return story;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const index = process.argv.indexOf('--place-dir');
  const placeDir = index >= 0 ? process.argv[index + 1] : undefined;
  if (!placeDir) {
    console.error('Usage: node research_global.mjs --place-dir <place-directory>');
    process.exitCode = 1;
  } else {
    try {
      const story = await researchGlobalPlace(placeDir);
      console.log(`Researched ${story.title}: ${story.explorePlaces.length} places and ${story.historicalEvents.length} dated milestones.`);
    } catch (error) {
      console.error(`Global research failed: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
