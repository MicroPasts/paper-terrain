#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SERVICE = 'https://services-eu1.arcgis.com/ZOdPfBS3aqqDYPUQ/arcgis/rest/services/National_Heritage_List_for_England_NHLE_v02_VIEW/FeatureServer';
const PROJECT = 'https://utility.arcgisonline.com/ArcGIS/rest/services/Geometry/GeometryServer/project';
const KINDS = [
  [0, 'Listed building'],
  [6, 'Scheduled monument'],
  [7, 'Park or garden'],
  [8, 'Battlefield'],
];

async function requestJson(url, label) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'paper-terrain/1.0 (+https://github.com/alexanderchen/paper-terrain)' },
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error(`${label} request failed (${response.status})`);
  const body = await response.json();
  if (body.error) throw new Error(`${label} request failed: ${body.error.message}`);
  return body;
}

export function featureRecord(attributes, kind, center, halfKm) {
  const easting = Number(attributes.Easting);
  const northing = Number(attributes.Northing);
  if (!Number.isFinite(easting) || !Number.isFinite(northing)) return null;
  const xKm = (easting - center.easting) / 1000;
  const zKm = (center.northing - northing) / 1000;
  if (Math.abs(xKm) > halfKm || Math.abs(zKm) > halfKm) return null;
  const rawDate = attributes.ListDate ?? attributes.SchedDate ?? attributes.RegisterDate ?? attributes.InscrDate;
  return {
    id: Number(attributes.ListEntry),
    name: String(attributes.Name || 'Unnamed heritage asset'),
    kind,
    grade: attributes.Grade || null,
    year: Number.isFinite(rawDate) ? new Date(rawDate).getUTCFullYear() : null,
    url: attributes.hyperlink || null,
    xKm: Number(xKm.toFixed(3)),
    zKm: Number(zKm.toFixed(3)),
  };
}

export async function fetchNhleOverlay(placeDir, { replace = false } = {}) {
  const story = JSON.parse(await fs.readFile(path.join(placeDir, 'story.json'), 'utf8'));
  const { lat, lon, halfKm } = story;
  if (![2.5, 5, 7.5].includes(halfKm)) throw new Error('Expected a canonical halfKm frame');
  const output = path.join(placeDir, 'assets', 'heritage.json');
  if (!replace) {
    try {
      await fs.access(output);
      throw new Error(`Refusing to overwrite ${output}`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  const projectUrl = new URL(PROJECT);
  projectUrl.search = new URLSearchParams({
    f: 'json',
    inSR: '4326',
    outSR: '27700',
    geometries: JSON.stringify({ geometryType: 'esriGeometryPoint', geometries: [{ x: lon, y: lat }] }),
  });
  const projected = (await requestJson(projectUrl, 'British National Grid projection')).geometries?.[0];
  if (!projected) throw new Error('British National Grid projection returned no point');
  const center = { easting: projected.x, northing: projected.y };
  const latDelta = halfKm / 111.32;
  const lonDelta = halfKm / (111.32 * Math.cos(lat * Math.PI / 180));
  const bounds = `${lon - lonDelta},${lat - latDelta},${lon + lonDelta},${lat + latDelta}`;
  const records = [];
  for (const [layer, kind] of KINDS) {
    const query = new URL(`${SERVICE}/${layer}/query`);
    query.search = new URLSearchParams({
      f: 'json',
      where: '1=1',
      geometry: bounds,
      geometryType: 'esriGeometryEnvelope',
      inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects',
      outFields: '*',
      returnGeometry: 'false',
      resultRecordCount: '2000',
    });
    const body = await requestJson(query, `NHLE ${kind}`);
    for (const feature of body.features || []) {
      const record = featureRecord(feature.attributes, kind, center, halfKm);
      if (record && record.id) records.push(record);
    }
  }
  records.sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
  const deduped = [...new Map(records.map(record => [record.id, record])).values()];
  const worldHeritageFeatures = [];
  const whQuery = new URL(`${SERVICE}/10/query`);
  whQuery.search = new URLSearchParams({
    f: 'geojson',
    where: '1=1',
    geometry: bounds,
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: 'ListEntry,Name,InscrDate,Notes,hyperlink',
    returnGeometry: 'true',
    outSR: '27700',
  });
  const worldHeritage = await requestJson(whQuery, 'NHLE World Heritage polygon');
  for (const feature of worldHeritage.features || []) {
    worldHeritageFeatures.push({
      type: 'Feature',
      properties: {
        id: Number(feature.properties.ListEntry),
        name: String(feature.properties.Name || 'World Heritage Site'),
        kind: feature.properties.Notes || 'World Heritage Site',
        year: feature.properties.InscrDate ? new Date(feature.properties.InscrDate).getUTCFullYear() : null,
        url: feature.properties.hyperlink || null,
      },
      geometry: feature.geometry,
    });
  }
  const scheduledQuery = new URL(`${SERVICE}/6/query`);
  scheduledQuery.search = new URLSearchParams({
    f: 'geojson',
    where: '1=1',
    geometry: bounds,
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: 'ListEntry,Name,SchedDate,hyperlink',
    returnGeometry: 'true',
    outSR: '27700',
  });
  const scheduledMonuments = await requestJson(scheduledQuery, 'NHLE Scheduled Monument polygons');
  const scheduledFeatures = (scheduledMonuments.features || []).map(feature => ({
    type: 'Feature',
    properties: {
      id: Number(feature.properties.ListEntry),
      name: String(feature.properties.Name || 'Scheduled monument'),
      kind: 'Scheduled monument',
      year: feature.properties.SchedDate ? new Date(feature.properties.SchedDate).getUTCFullYear() : null,
      url: feature.properties.hyperlink || null,
    },
    geometry: feature.geometry,
  }));
  const payload = {
    source: 'Historic England National Heritage List for England Open Data',
    sourceUrl: 'https://historicengland.org.uk/listing/the-list/data-downloads/',
    licence: 'Open Government Licence v3.0',
    center: [lat, lon],
    halfKm,
    worldHeritageEasting: projected.x,
    worldHeritageNorthing: projected.y,
    records: deduped,
    worldHeritage: {
      type: 'FeatureCollection',
      features: worldHeritageFeatures,
    },
    scheduledMonuments: {
      type: 'FeatureCollection',
      features: scheduledFeatures,
    },
  };
  await fs.writeFile(output, JSON.stringify(payload), { flag: replace ? 'w' : 'wx' });
  return payload;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const placeIndex = process.argv.indexOf('--place-dir');
  const placeDir = placeIndex >= 0 ? process.argv[placeIndex + 1] : undefined;
  const replace = process.argv.includes('--replace');
  if (!placeDir) {
    console.error('Usage: node fetch_nhle.mjs --place-dir <place-directory> [--replace]');
    process.exitCode = 1;
  } else {
    try {
      const result = await fetchNhleOverlay(placeDir, { replace });
      console.log(`Wrote ${result.records.length} NHLE records, ${result.worldHeritage.features.length} WHS features, and ${result.scheduledMonuments.features.length} scheduled polygons for ${storyTitle(placeDir)}.`);
    } catch (error) {
      console.error(`NHLE fetch failed: ${error.message}`);
      process.exitCode = 1;
    }
  }
}

function storyTitle(placeDir) {
  return path.basename(path.resolve(placeDir));
}
