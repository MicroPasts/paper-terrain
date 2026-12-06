#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const gradeRank = { 'I': 4, 'II*': 3, 'II': 1 };
const kindRank = {
  'Scheduled monument': 5,
  'Park or garden': 4,
  'Battlefield': 4,
  'Listed building': 1,
};

function captionFor(record) {
  const clean = record.name
    .replace(/\s+/g, ' ')
    .replace(/[,:;].*$/, '')
    .replace(/\b(approximately|immediately|situated|forming part of).*/i, '')
    .trim();
  const name = clean.split(/\s+/).slice(0, 4).join(' ');
  if (record.kind === 'Scheduled monument') return `${name} marks the protected landscape.`;
  if (record.kind === 'Park or garden') return `${name} shapes the historic landscape.`;
  if (record.kind === 'Battlefield') return `${name} preserves the conflict landscape.`;
  return `${name} carries listed status.`;
}

function selectDistributed(records, halfKm, count = 15) {
  const limit = halfKm * 0.88;
  const candidates = records
    .filter(record => Math.abs(record.xKm) <= limit && Math.abs(record.zKm) <= limit && record.year)
    .sort((a, b) =>
      (kindRank[b.kind] || 0) + (gradeRank[b.grade] || 0) - (kindRank[a.kind] || 0) - (gradeRank[a.grade] || 0)
      || a.name.localeCompare(b.name));
  const selected = [];
  const minDistance = Math.max(0.08, halfKm * 0.11);
  for (const record of candidates) {
    if (selected.length >= count) break;
    if (selected.some(other => Math.hypot(record.xKm - other.xKm, record.zKm - other.zKm) < minDistance)) continue;
    selected.push(record);
  }
  for (const record of candidates) {
    if (selected.length >= count) break;
    if (!selected.includes(record)) selected.push(record);
  }
  return selected;
}

export async function researchPlace(placeDir) {
  const storyPath = path.join(placeDir, 'story.json');
  const story = JSON.parse(await fs.readFile(storyPath, 'utf8'));
  const heritagePath = path.join(placeDir, 'assets', 'heritage.json');
  let heritage;
  try {
    heritage = JSON.parse(await fs.readFile(heritagePath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('Research requires assets/heritage.json from a supported regional provider');
    throw error;
  }
  const selected = selectDistributed(heritage.records, story.halfKm, 15);
  if (selected.length < 6) throw new Error(`Only ${selected.length} dated heritage records found; add a wider or richer frame`);
  const earliestMapYear = Math.min(...story.historicalMaps.map(map => Number(map.file.match(/(\d{4})/)?.[1] || 2026)));
  const modernYear = new Date().getFullYear();
  const hasHistoricalMap = story.historicalMaps.some(map => Number(map.file.match(/(\d{4})/)?.[1] || 2026) < modernYear);
  const available = selected.filter(record =>
    (hasHistoricalMap ? record.year >= earliestMapYear - 50 : true) &&
    record.year <= modernYear
  );
  const mapLabels = new Map(
    story.historicalMaps.map(map => [Number(map.file.match(/(\d{4})/)?.[1] || 2026), Number(map.file.match(/(\d{4})/)?.[1] || 2026)])
  );
  const eraForYear = year => {
    const labels = [...mapLabels.keys()].sort((a, b) => a - b);
    return String(labels.find(label => label >= year) || labels[labels.length - 1] || 2026);
  };
  story.explorePlaces = available.slice(0, 15).map(record => ({
    year: `${record.year}:`,
    caption: captionFor(record),
    xKm: record.xKm,
    zKm: record.zKm,
    era: eraForYear(record.year),
  }));
  const eventCandidates = available
    .sort((a, b) =>
      (kindRank[b.kind] || 0) + (gradeRank[b.grade] || 0) - (kindRank[a.kind] || 0) - (gradeRank[a.grade] || 0)
      || a.year - b.year)
    .slice(0, 8);
  story.historicalEvents = eventCandidates
    .sort((a, b) => a.year - b.year)
    .map((record, index) => ({
      year: `${record.year}:`,
      caption: captionFor(record),
      xKm: record.xKm,
      zKm: record.zKm,
      panelYawDeg: [-32, -14, 28, 42, -24, 16, 34, -10][index],
      isAreaWide: record.kind === 'Park or garden' || record.kind === 'Battlefield',
      tStart: 5.0 + index * 8.2,
      tEnd: 8.8 + index * 8.2,
      highlightWords: [],
      accentKind: 0,
    }));
  const years = [...new Set([
    ...story.historicalMaps.map(map => Number(map.file.match(/(\d{4})/)?.[1] || 2026)),
    ...story.explorePlaces.map(place => Number(place.year.replace(':', ''))),
    modernYear,
  ])].sort((a, b) => a - b);
  story.timelineYears = years;
  story.research = {
    provider: heritage.source,
    licence: heritage.licence,
    sourceUrl: heritage.sourceUrl,
    generatedAt: new Date().toISOString(),
    method: 'Verified regional heritage records; captions describe designation status, not construction dates.',
    selectedRecords: selected.length,
  };
  await fs.writeFile(storyPath, JSON.stringify(story, null, 2) + '\n');
  const dossierPath = path.join(placeDir, 'dossier.md');
  const existing = await fs.readFile(dossierPath, 'utf8').catch(() => '');
  const lines = [
    '\n## Verified regional heritage records',
    '',
    ...selected.map(record =>
      `- **${record.year} — ${record.name}** (${record.kind}${record.grade ? `, Grade ${record.grade}` : ''}; [NHLE ${record.id}](${record.url}))`
    ),
    '',
    'Years in this generated story are NHLE designation years. They do not claim the construction or origin date unless a record itself states that.',
  ];
  await fs.writeFile(dossierPath, `${existing}${lines.join('\n')}\n`);
  return story;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const placeDirIndex = process.argv.indexOf('--place-dir');
  const placeDir = placeDirIndex >= 0 ? process.argv[placeDirIndex + 1] : undefined;
  if (!placeDir) {
    console.error('Usage: node research_place.mjs --place-dir <place-directory>');
    process.exitCode = 1;
  } else {
    try {
      const story = await researchPlace(placeDir);
      console.log(`Researched ${story.title}: ${story.explorePlaces.length} explorer places and ${story.historicalEvents.length} milestones.`);
    } catch (error) {
      console.error(`Research failed: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
