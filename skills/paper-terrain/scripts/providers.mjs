const zones = [
  {
    id: 'GB-WLS', name: 'Wales',
    contains: ({ lat, lon }) =>
      lat >= 51.3 && lat <= 53.5 && lon >= -5.4 && lon <= -2.55 &&
      !(lat > 53 && lon > -3.0),
    elevation: 'mapzen-terrarium',
    modernMap: 'opentopomap',
    historicalMaps: ['osgb-1900-composite', 'six-inch-1900', 'one-inch-1900', 'provisional-1950', 'seventh-series-1955', 'popular-1940'],
    heritage: 'cadw-manual',
    publishing: 'Historic imagery requires provider-specific review and export permission.',
  },
  {
    id: 'GB-SCT', name: 'Scotland',
    contains: ({ lat, lon }) => {
      if (lat < 54.9 || lat > 60.9 || lon < -8.7 || lon > -0.6) return false;
      if (lat >= 56.0) return true;
      if (lon <= -4.2) return lat >= 54.9;
      if (lon <= -3.0) return lat >= 55.25;
      return lat >= 55.7;
    },
    elevation: 'mapzen-terrarium',
    modernMap: 'opentopomap',
    historicalMaps: ['osgb-1900-composite', 'six-inch-1900', 'one-inch-1900', 'provisional-1950', 'seventh-series-1955', 'popular-1940'],
    heritage: 'historic-environment-scotland-manual',
    publishing: 'NLS and HES API, export, caching, and reuse terms must be checked per layer.',
  },
  {
    id: 'GB-ENG', name: 'England',
    contains: ({ lat, lon }) => lat >= 49.8 && lat <= 55.9 && lon >= -6.5 && lon <= 1.8,
    elevation: 'mapzen-terrarium',
    modernMap: 'opentopomap',
    historicalMaps: ['osgb-1900-composite', 'six-inch-1900', 'one-inch-1900', 'provisional-1950', 'seventh-series-1955', 'popular-1940', 'london-five-foot-1894'],
    heritage: 'historic-england',
    publishing: 'Personal GIS mosaics are local-only; authenticated MapTiler export still requires an account and appropriate licence.',
  },
  {
    id: 'US', name: 'United States',
    contains: ({ lat, lon }) => lat >= 18 && lat <= 72 && lon >= -179 && lon <= -66,
    elevation: 'usgs-3dep-manual',
    modernMap: 'us-topo-manual',
    historicalMaps: ['usgs-htmc-manual'],
    heritage: 'local-research',
    publishing: 'USGS products are public domain; verify current source credits.',
  },
  {
    id: 'GLOBAL', name: 'Global fallback',
    contains: ({ lat, lon }) => Number.isFinite(lat) && Number.isFinite(lon),
    elevation: 'mapzen-terrarium',
    modernMap: 'opentopomap',
    historicalMaps: ['oldmapsonline-discovery', 'openhistoricalmap-conditional', 'david-rumsey-curated'],
    heritage: 'wikipedia-wikidata',
    publishing: 'Wikipedia/Wikidata supplies editorial research; OldMapsOnline identifies candidates, while original collections control image reuse.',
  },
];

export function resolveProviderZone(lat, lon) {
  const point = { lat: Number(lat), lon: Number(lon) };
  const zone = zones.find(candidate => candidate.contains(point));
  return zone ? { ...zone } : null;
}

export function slugify(title) {
  return String(title).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '').slice(0, 80);
}

export function providerSummary(lat, lon) {
  const zone = resolveProviderZone(lat, lon);
  return zone && {
    id: zone.id,
    name: zone.name,
    elevation: zone.elevation,
    modernMap: zone.modernMap,
    historicalMaps: zone.historicalMaps,
    heritage: zone.heritage,
    publishing: zone.publishing,
  };
}
