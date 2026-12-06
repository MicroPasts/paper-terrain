---
name: paper-terrain
description: >-
  Turn any town, neighborhood, or city block into a 3D sculpted museum-plaster historical map
  experience — both a static-hostable interactive 3D Explorer (with an optional local Director
  Studio) and a multi-aspect (1:1, 16:9, 4:3, 9:16) 1440p documentary video with 48 kHz analog-tape
  drone audio — with keyless defaults plus optional authenticated NLS MapTiler layers for UK work.
---

# Paper Terrain (`paper-terrain`)

Transform any place into a tactile **3D sculpted terrain + historical map crossfade** experience — a pure static **3D Web Explorer** with a near-aerial **3D Museum Gallery Home Screen**, an optional local **Video Studio** (`/?edit=1`), and a **1440p documentary MP4** — portable across macOS and Linux with zero `npm`/`pip` installs. Core workflows are keyless; authenticated NLS MapTiler export is optional for broader UK historical coverage.

## Requirements & Package
- **System tools**: `node` (v18+), `google-chrome` / `chromium`, `ffmpeg`, `python3` (stdlib), `curl`, plus `imagemagick` when the installed `ffmpeg` lacks WebP encoding.
- **Where places live**: `docs/places/<slug>/story.json` + `docs/places/<slug>/assets/` (`meta.json`, `terrarium_{0..2}_{0..2}.png`, `layers/historical/usgs_*.webp`), registered in `docs/places.json`.
- **`resources/`**:
  - `explorer.html`: Static 3D Explorer (desktop + responsive `100dvh` mobile) with unified Swiss monospace breadcrumb (`PAPER TERRAIN / CITY ⌄`), persistent 3D archival museum Place Card in front of the slab, engraved floor scale bar, `Tilt-Shift` & `High Resolution` settings popover, `?` About popover, borderless floating bottom dock with Play/Pause resume + Rewind + `1×` Pacing popover, and zero-flash SPA navigation.
  - `home.js`: Scalable 3D Museum Gallery on `/` (Row & 4-across overhead Grid with touch scroll/swipe) over an unbroken matte G3 Dove Grey studio floor, physical 3D museum placard cards, sink-and-emerge transitions, persistent in-memory preview cache, and CDN-resilient streaming (`Promise.allSettled` + retries).
  - `flight.js`: Shared C∞ flight choreographer + 6-sample terrain sightline clearance (`findClearView`), weighted front/sides azimuth spectrum with 1–2 hero reverse angles, slow living opening push-in, gentle closing deceleration, and global `1×` pacing store.
  - `editor.js`: Browser **Export** mode (`?edit=1`, desktop only) with letterboxed `1:1 | 16:9 | 4:3 | 9:16` WYSIWYG stage, `[ Camera | 3D Path ]` visualizer, non-destructive `Places` master toggle & checklist, `Save`/`Revert`, and 1-click **Render MP4**.
  - `browser_render.js`: Deterministic offline in-browser WebCodecs H.264 + `OfflineAudioContext` 48 kHz AAC MP4 exporter (`mp4-muxer`) with minimalist floating decade-tick timeline rail (dynamic dashed breaks for large empty gaps, smoothstep caption-synced playhead, clean finale fade-out).
  - `audio.js`: Native Web Audio engine + `renderOfflineAudio()` mirroring `generate_audio.py` 1:1.
  - `viewer.html`, `vendor/` (Three.js r170 + `mp4-muxer`), `fonts/` (Google Sans + Google Sans Mono).
- **`scripts/`**: `studio.mjs` (local Explorer + Export + `/api/render`), `batch_export.mjs` (zero-dep headless batch 1440p MP4 exporter matching browser Export 1:1 + optional `--drive-folder`), `build_previews.mjs` (`512px` WebP + `64×64` DEM preview generator), `fetch_terrarium.mjs` (keyless terrain tiles), `render.mjs`, `generate_audio.py`.
- **`scripts/`**: `studio.mjs` (local Explorer + Export + `/api/render`), `batch_export.mjs` (zero-dep headless batch 1440p MP4 exporter matching browser Export 1:1 + optional `--drive-folder`), `build_previews.mjs` (`512px` WebP + `64×64` DEM preview generator), `fetch_terrarium.mjs` (keyless terrain tiles), `fetch_raster_map.mjs` (OpenTopoMap plus personal or authenticated NLS mosaics), `fetch_nhle.mjs` (keyless Historic England record overlays), `render.mjs`, `generate_audio.py`.

## Core Visual, Scale, Elevation & Research Principles
1. **3-Tier Canonical Scale Standard**: Always snap tiles to one of three architectural model scales (`halfKm` = `2.5 | 5.0 | 7.5`):
   - **Tier 1 — `5 × 5 km` (`halfKm: 2.5`)**: Dense urban harbors & neighborhoods (e.g., Red Hook, Chelsea).
   - **Tier 2 — `10 × 10 km` (`halfKm: 5.0`, Default)**: Towns & classic city cores (e.g., Westport, Concord, Carlisle, East Brunswick, San Francisco, Boston, Paris, Honolulu).
   - **Tier 3 — `15 × 15 km` (`halfKm: 7.5`)**: Epic geological landscapes & National Parks (e.g., Grand Canyon, Yosemite, Mt. St. Helens, Crater Lake, Acadia).
2. **Pure Physical Elevation (Zero Per-City Fudging)**:
   - Sculpt `200×200` terrain from **hydro-flattened USGS 3DEP Bare-Earth LiDAR** (`colorSpaceConversion: 'none'`).
   - All renderers (`explorer.html`, `home.js`, `viewer.html`) compute height from a single pure **`5.0×` physical vertical-exaggeration formula** with a smooth `tanh` soft cap (`H_CAP = SLAB_SIZE * 0.135`) for future alpine/canyon terrains. **Never** add custom `maxElevScale` overrides in `story.json`.
3. **Authentic Maps + Matte G3 Dove Grey Studio**:
   - Crossfade `2048×2048` `EPSG:3857` historical USGS topographic maps (`Map_Scale <= 65000` so pre-war `1:31,680` New England sheets are captured) into **untouched raw modern USGS *US Topo*** (graded non-destructively at runtime in GLSL). Always display real years (e.g. `2026`), never `"Today"`.
   - **Matte G3 Dove Grey Studio**: Seamless `#D4D1CB → #B8B5AF` matte tabletop, closed sculpted `0.26` 18-sheet archival paper-stack skirt (`shadow.bias = 0`, `normalBias = 0.02`, zero glass reflections), and a discrete grey engraved scale bar flat on the floor beside the lower-right edge.
   - **Canonical Hero Thumbnail Pose (`--thumb`)**: Symmetrical `elev: 56°`, `azim: 0°`, `dist: 24.2`, `fov: 32.5`, zero UI/captions.
   - **Topographic Reveal**: The `LIDAR` control smoothly crossfades the active historical/modern map to a DEM-derived grayscale hillshade. A 768×768 native-mosaic texture provides finer local-relief shading than the 200×200 sculpted mesh without increasing render geometry. Actual elevation detail remains capped by the underlying tile zoom/source resolution (approximately 24 m/pixel at Stonehenge in the current Terrarium dataset).
4. **Research, Editorial Voice & Place Curation**:
   - **50-Year Horizon**: Drop events older than `earliest_map_year - 50` (keep date ranges whose end year is within 50 years, e.g., `1819–1882`).
   - **Spatial Coverage & Accurate Pinning**: Center the tile on the named town/neighborhood and anchor the core story there, but spread pins across **all four quadrants** within `[-halfKm * 0.88, +halfKm * 0.88]` (keeping pins off the outer clipped edge). Every pin's `(xKm, zKm)` must correspond to a real, verified geographic coordinate on the map—never floating town-wide trivia.
   - **Dry, Place-Anchored, Action-First Captions**: Curate **10–25 Explorer dots** (`explorePlaces`) and **6–8 video milestones** (`historicalEvents`), each a concise 4–8 word present-tense sentence (`[Subject] [verb] [specific place].`) with no separate title vs. subtitle.
   - **Fact-Verify Before Writing `story.json`**: Run 1–2 batched `search_web` queries (6–8 landmarks per query) confirming exact **opening/completion years**—never rely on memory for local parks, preserves, bridges, or rural towns. Never nudge a date to fill an empty decade on the timeline; if a milestone's exact year cannot be verified, drop it (**10–12 verified dots beat 16 padded ones**).
   - **Tone & Selection**: Favor local institutions, craft, conservation, and adaptive reuse; describe infrastructure neutrally (never editorializing/negative); avoid recent big-box retailers or megacorp HQs (historical industrial factories like 1898 Nabisco are great); include natural disasters only when they notably reshaped the physical landscape (e.g., 1938 Hurricane).
5. **Continuous Zero-Cut Flight Path & Captions**:
   - **Flight Curve (`flightPath`)**: Monotone C¹ Hermite spline smoothed with a 7-tap C∞ Gaussian gimbal filter — symmetrical overhead-to-3D opening descent (`azim = 0°`), unpredictable 3-phrase organic flight (`high_overhead` `89.4°`, `low_swerve` `24°`, `mid_orbit` `52°`), era crossfades during elevated sweeps, and symmetrical finale pullback.
   - **3D Captions (`holo3d`)**: Borderless smoked glass (`rgba(14,14,16,0.52)`), hairline stem (`r=0.0022`), small white dot (`r=0.010`), `~3.8s` default window (`3.55s` linger, adjustable via Studio `Pacing`) with smooth `0.55s` fade-out & spotlight lift.
6. **Deterministic `(lat, lon)` Generative Audio**:
   - `SHA-256(lat, lon)` deterministically selects 1 of 12 chromatic major keys, 1 of 8 diatonic progressions (`I, ii, iii, IV, V, vi`), and 1 of 6 diatonic pentatonic melodic contours for caption typing chimes.
   - **Drone Bed (Studio & MP4 only)**: 5-voice detuned analog-tape drone with `~2.8s` breathing gaps between chords, staggered upper-voice releases, slow `~11.8s` (`~8 dB`) breathing swell, and low-passed tape feedback.
   - **Foreground Chimes (Explore, Studio & MP4)**: Warm wooden/kalimba chimes with a subtle `0.31s / 0.43s` (`28%` `1100 Hz` LPF feedback @ `9.5%` wet) ethereal room tail. Explore plays chimes/clicks only (no drone).

## Workflow
1. **Research**: Verify real `(lat, lon)` coordinates and historical USGS map years; author `docs/places/<slug>/story.json` following the editorial & 50-year horizon rules above.
   - Studio coordinate creation runs `research_place.mjs` automatically where a regional heritage provider is supported. England uses verified NHLE designation records to populate 10–25 `explorePlaces`, 6–8 `historicalEvents`, and a source section in `dossier.md`. Generated years are explicitly designation years, not invented construction dates. Rerun interrupted work with `node <skillDir>/scripts/research_place.mjs --place-dir docs/places/<slug>`.
   - Global fallback places run `research_global.mjs`, using Wikipedia geosearch coordinates plus explicit Wikidata date claims. These records populate the story and dossier, but require editorial review because Wikipedia/Wikidata are secondary/community-curated sources.
2. **Fetch Open Data & Build Home Previews**: Export 3×3 hydro-flattened USGS 3DEP LiDAR DEM (`elevation.nationalmap.gov`) + `meta.json` + `EPSG:3857` historical USGS (`historical1.arcgis.com`, `Map_Scale <= 65000`) & modern *US Topo* (`basemap.nationalmap.gov`), then run `node <skillDir>/scripts/build_previews.mjs --places-dir docs/places --places-json docs/places.json` to generate `512px` `preview_map.webp` + `64×64` `preview_dem.png` and register `<slug>` in `docs/places.json`.
3. **Explore & Direct (`localhost:4173`)**:
   ```bash
   node <skillDir>/scripts/studio.mjs --places-dir docs/places --host 127.0.0.1 --port 4173
   ```
   - `/` — 3D Museum Gallery Home Screen (clicking any tile or card transitions seamlessly to `/?place=<slug>`).
   - `/?place=<slug>&edit=1` — Local Video Studio (`Pacing`, `Places` toggle & checklist, `3D Path` visualizer, `Save`/`Revert`, 1-click **Render MP4**).
   - `/` in local `--places-dir` mode — regional **New Place** panel with coordinate-based provider detection. It creates terrain, modern mapping, previews, registry metadata, and—where supported—personal NLS/NHLE layers.
   - The New Place panel supports OpenStreetMap Nominatim search. Search is debounced server-side, returns five candidates with coordinates, and requires no API key. Selecting a result fills the title and coordinates while preserving manual coordinate editing.
4. **CLI Batch Export (exact browser Export look)**:
   ```bash
   node <skillDir>/scripts/batch_export.mjs --out renders/YYYY-MM-DD --aspect 1:1 --res 1440 --places <slug>
   # Or render all registered places: --all [--skip-existing] [--drive-folder <FOLDER_ID>]
   ```

### UK terrain preparation (experimental)

For a place whose `story.json` already contains numeric `lat`, `lon`, and a canonical `halfKm`, fetch a 3×3 set of [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) and compatible `meta.json`:

```bash
node <skillDir>/scripts/fetch_terrarium.mjs --place-dir docs/places/<slug>
```

The script selects the highest zoom whose 3×3 mosaic covers the frame, records source filenames reported by the provider, and refuses to overwrite existing DEM tiles or metadata. The renderer samples this mosaic at its native pixel resolution; it is not a 1 m LiDAR export. Mapzen combines sources, including Environment Agency 2 m DTM and coarser datasets, depending on coverage. Inspect `elevationSources` and the [source documentation](https://github.com/tilezen/joerd/blob/master/docs/data-sources.md); do not claim a particular source or resolution without verification. Follow [Mapzen's attribution requirements](https://github.com/tilezen/joerd/blob/master/docs/attribution.md), including Environment Agency and EU-DEM credits where applicable.

This only prepares elevation: it does not fetch maps, author a story, create previews, or register a place. A public UK place still needs properly georeferenced, redistributable historical and modern maps and visible attribution. NLS directs public websites to its [keyed Historic Maps API](https://maps.nls.uk/projects/api/); its [keyless GIS layers](https://maps.nls.uk/guides/georeferencing/) are intended for local use. MapTiler's [standard terms](https://www.maptiler.com/terms/cloud/) restrict export and redistribution, so do not download its API tiles for static hosting without a suitable agreement. NLS [individual map images](https://maps.nls.uk/copyright.html) have separate, image-specific reuse terms; they require independent georeferencing.

For a personal, local-only demo, `fetch_raster_map.mjs` can stitch three keyless NLS historical mosaics:

```bash
node <skillDir>/scripts/fetch_raster_map.mjs --place-dir docs/places/<slug> --nls-1900-personal
node <skillDir>/scripts/fetch_raster_map.mjs --place-dir docs/places/<slug> --nls-1935-personal
node <skillDir>/scripts/fetch_raster_map.mjs --place-dir docs/places/<slug> --nls-1955-personal
```

These write the six-inch 1900, one-inch 1920s–40s, and 1:25,000 1945–65 layers. The 1900 and 1955 presets use zoom 15 and a 3072×3072 output; the interwar one-inch layer is limited by NLS to zoom 14. `--replace` explicitly permits replacing an existing mosaic. Every NLS command prints a non-publication warning. Do not deploy the resulting mosaics; obtain the appropriate NLS licence first. OpenTopoMap remains the default modern basemap; its data and cartography require visible OpenStreetMap/OpenTopoMap attribution and CC BY-SA treatment.

For broader UK coverage, set a MapTiler/NLS key in the Studio process and request an authenticated preset:

```bash
export MAPTILER_KEY="..."
node <skillDir>/scripts/fetch_raster_map.mjs --place-dir docs/places/<slug> --nls-api six-inch-1900
```

Available presets are `osgb-1900-composite`, `six-inch-1900`, `uk-osgb10k1888`, `provisional-1950`, `seventh-series-1955`, `popular-1940`, `london-five-foot-1894`, and `ireland-bartholomew-1940`. `--zoom N` and `--year N` override the preset defaults. The key is read from `MAPTILER_KEY`, is never written to story/assets, and is redacted from errors. The resulting mosaics are still subject to NLS/MapTiler account, export, attribution, caching, and licence terms; an API key alone is not permission to redistribute static map images.

For global historical maps, OpenHistoricalMap is a CC0/open-licensed candidate, but a stable public raster endpoint has not been verified for the zero-dependency tile-mosaic workflow. Global places therefore remain modern-map-only until an explicit stable tile source or licensed historical image is supplied; do not silently present present-day OpenTopoMap as historical mapping.

OHM-derived period maps are available as an optional renderer:

```bash
node <skillDir>/scripts/fetch_ohm_maps.mjs \
  --place-dir docs/places/<slug> \
  --years 1900,1950,2000
```

This verifies the production OHM vector tile endpoint, renders OHM's official date-filtered MapLibre style in headless Chrome, and produces three 2048×2048 WebP layers plus attribution and generation metadata. It runs automatically for `GLOBAL` places only as a best-effort fallback after research; a failed coverage/render check leaves the original historical layers untouched. OHM coverage varies dramatically, so inspect each generated year before publication. Current OSM/OSM coastline-derived elements and individual feature licence tags must retain applicable attribution.

David Rumsey maps may be imported through their downloadable/IIIF image URL:

```bash
node <skillDir>/scripts/import_historical_map.mjs \
  --place-dir docs/places/<slug> \
  --url '<download-or-iiif-image-url>' \
  --year 1900 \
  --label 'Cairo and environs' \
  --permission review-required
```

This is deliberately a curated provider, not an automatic scraper. The import records source URL, credit, rights mode, and manual georeferencing status in `story.json` and `dossier.md`. Rumsey requests credit to “David Rumsey Map Collection, David Rumsey Map Center, Stanford University Libraries”; its downloaded images are also subject to the site's CC BY-NC-SA terms and original-map copyright. Post-1929 maps need a separate copyright check. The resulting layer must not be published until alignment and rights are reviewed.

OldMapsOnline can be used as a discovery index for global maps. Search the location and date, then follow each result to the original collection, verify that map's image rights and IIIF/download availability, and import only its licensed image URL with `--discovery "OldMapsOnline"`. OldMapsOnline is not necessarily the rights holder for indexed maps and does not expose a stable bulk raster/JSON endpoint for unattended mosaicing. Preserve the original repository, rights statement, image URL, and credit. A search result does not imply publication permission.

### NHLE point overlay

For England, fetch all listed-building points, scheduled monuments, parks/gardens, and battlefields intersecting the exact place frame:

```bash
node <skillDir>/scripts/fetch_nhle.mjs --place-dir docs/places/<slug>
```

This creates `assets/heritage.json`. In addition to point records, the file includes intersecting World Heritage Site and Scheduled Monument polygons as GeoJSON (EPSG:27700). The Explorer provides three independent controls:

- `WHS`: cyan World Heritage boundaries.
- `NHLE`: clickable heritage point records.
- `SCHED`: orange Scheduled Monument boundaries.
- `DISC`: searchable NHLE discovery mode with kind filters, map highlighting, and nearest-record navigation.

All overlays are outside the story timeline. Clicking an NHLE point opens its name, designation, year, NHLE number, and Historic England link. Existing places without `heritage.json` are unchanged. The data remains attributed to Historic England and is licensed under the Open Government Licence v3.0.

Places may also define a `hiddenLandscapeTour` array. The `HIDDEN` transport button starts an automatic six-stop camera tour of less-visible landscape features without altering the chronological story or its editorial milestones. Each stop uses `caption`, `xKm`, `zKm`, `era`, and an optional `elev`.

Places may define `proceduralTrails`, each with a `name`, `color`, and ordered `points` in local kilometre coordinates. The `TRAILS` control renders terrain-conforming Catmull-Rom paths and animated travel pulses, suitable for linking cultural routes, watercourses, ridgeways, processional avenues, canals, and historic transport corridors.
