---
name: paper-terrain
description: >-
  Turn any town, neighborhood, or city block into a 3D sculpted museum-plaster historical map
  experience — both a static-hostable interactive 3D Explorer (with an optional local Director
  Studio) and a multi-aspect (1:1, 16:9, 4:3, 9:16) 1440p documentary video with 48 kHz analog-tape
  drone audio — using zero API keys, zero npm/pip installs, and 100% open USGS terrain + maps.
---

# Paper Terrain (`paper-terrain`)

Transform any place into a tactile **3D sculpted terrain + historical map crossfade** experience — a pure static **3D Web Explorer**, an optional local **Director Studio** (`/?edit=1`), and a **1440p documentary MP4** — portable across macOS and Linux with **zero `npm`/`pip` installs and zero API keys**.

## Requirements & Package
- **System tools**: `node` (v18+), `google-chrome` / `chromium`, `ffmpeg`, `python3` (stdlib), `curl`.
- **`resources/`**: `explorer.html` (static 3D Explorer with unified `[ PAPER TERRAIN | Place ]` breadcrumb, floor scale bar, `Tilt-Shift` toggle, `?` About popover), `home.js` (3D Museum Gallery Home Screen on `/` with hover spotlight halo & zero-flash SPA handoff), `editor.js` (local Director Preview + live `Places` choreographer + `3D Path` visualizer, loaded only on `?edit=1`), `audio.js` (native Web Audio engine mirroring `generate_audio.py` 1:1), `viewer.html` (1440p HDR tilt-shift MP4 renderer + `--thumb` hero mode), `vendor/` (Three.js r170), `fonts/` (Google Sans).
- **`scripts/`**: `studio.mjs` (local Explorer + Studio + `/api/render` into `renders/YYYY-MM-DD/`), `render.mjs` (headless Chrome + `ffmpeg` multi-aspect renderer), `generate_audio.py` (`48 kHz` deterministic `(lat, lon)` analog-tape drone + wooden tonal SFX).

## Core Visual, Scale & Editorial Rules
1. **3-Tier Canonical Scale Standard**: Always snap tiles to one of three architectural model scales (`halfKm` = `2.5 | 5.0 | 7.5`):
   - **Tier 1 — `5 × 5 km` (`halfKm: 2.5`)**: Dense urban harbors & neighborhoods (e.g., Red Hook, Chelsea).
   - **Tier 2 — `10 × 10 km` (`halfKm: 5.0`, Default)**: Towns & classic city cores (e.g., Westport, Concord, Carlisle, East Brunswick, San Francisco, Boston, Paris, Honolulu).
   - **Tier 3 — `15 × 15 km` (`halfKm: 7.5`)**: Epic geological landscapes & National Parks (e.g., Grand Canyon, Yosemite, Mt. St. Helens, Crater Lake, Acadia).
2. **Pure Terrain + Authentic Maps + Studio Look**:
   - Sculpt `200×200` terrain from **hydro-flattened USGS 3DEP Bare-Earth LiDAR** (`colorSpaceConversion: 'none'`).
   - Crossfade `2048×2048` `EPSG:3857` historical USGS topographic maps (`Map_Scale <= 65000` to capture pre-war 1:31,680 sheets) into **untouched raw modern USGS *US Topo*** (graded non-destructively at runtime in GLSL for archival paper contrast & chroma). Always display real years (e.g. `2026`), never `"Today"`.
   - **Matte G3 Dove Grey Studio**: Seamless `#D4D1CB → #B8B5AF` matte tabletop, closed sculpted `0.26` 18-sheet archival paper-stack skirt (`shadow.bias = 0`, `normalBias = 0.02`), and a discrete grey engraved scale bar flat on the floor beside the lower-right edge.
   - **Canonical Hero Thumbnail Pose (`--thumb`)**: Symmetrical `elev: 56°`, `azim: 0°`, `dist: 24.2`, `fov: 32.5`, zero UI/captions.
3. **Editorial Voice & Place Curation**:
   - **50-Year Horizon**: Drop events older than `earliest_map_year - 50` (keep date ranges whose end year is within 50 years).
   - **Spatial Coverage**: Center the tile on the named neighborhood/town and anchor the core story there, but spread pins across **all four quadrants** of the sculpted map so the tour explores the full geography rather than clustering in one small corner.
   - **Dry, Place-Anchored, Action-First Captions**: Curate **12–25 Explorer dots** (`explorePlaces`) and **6–8 video milestones** (`historicalEvents`), each a concise 4–8 word present-tense sentence (`[Subject] [verb] [specific place].`) pinned accurately to a real spot on the map—never floating town-wide trivia.
   - **Tone & Selection**: Favor local institutions, craft, conservation, and adaptive reuse; describe infrastructure neutrally (never editorializing/negative); avoid recent big-box retailers or megacorp HQs (historical industrial factories like 1898 Nabisco are great); include natural disasters only when they notably reshaped the physical landscape (e.g., 1938 Hurricane).
4. **Continuous Zero-Cut Flight Path & Captions**:
   - **Flight Curve (`flightPath`)**: Monotone C¹ Hermite spline smoothed with a 7-tap C∞ Gaussian gimbal filter — symmetrical overhead-to-3D opening descent (`azim = 0°`), unpredictable 3-phrase organic flight (`high_overhead` `89.4°`, `low_swerve` `24°`, `mid_orbit` `52°`), era crossfades during elevated sweeps, and symmetrical finale pullback.
   - **3D Captions (`holo3d`)**: Borderless smoked glass (`rgba(14,14,16,0.52)`), hairline stem (`r=0.0022`), small white dot (`r=0.010`), `~3.8s` total window with smooth `0.55s` fade-out & spotlight lift as the camera pulls away.
5. **Deterministic `(lat, lon)` Generative Audio**:
   - SHA-256 hash of `(lat, lon)` deterministically maps every place to 1 of 12 chromatic major keys and 1 of 8 diatonic progressions (`I, ii, iii, IV, V, vi`) in both `generate_audio.py` and browser `audio.js`. Explore plays chimes/typing only; Studio & MP4 renders play the full analog-tape drone + chimes.

## Workflow
1. **Research**: Author one concise verified `dossier.md` + `story.json`.
2. **Fetch Open Data**: Export 3×3 hydro-flattened USGS 3DEP LiDAR DEM (`elevation.nationalmap.gov`) + `meta.json` + `EPSG:3857` historical USGS (`historical1.arcgis.com`) & modern *US Topo* (`basemap.nationalmap.gov`).
3. **Explore & Direct (`localhost:4173`)**:
   ```bash
   node <skillDir>/scripts/studio.mjs --places-dir docs/places --port 4173
   ```
   - `/` — Pure Explorer (city selector + scale badge, Mute, `Tilt-Shift`, `[ Top | 3D ]`, horizontal Map + Event Dot rail, Play/Pause auto-tour).
   - `/?edit=1` — Local Director Studio (true letterboxed `1:1 | 16:9 | 4:3 | 9:16` WYSIWYG stage, `[ Camera | 3D Path ]` visualizer, live `Places` checklist choreographer, `Save`/`Revert`, 1-click **Render MP4**).
4. **CLI Render / Hero Still**:
   ```bash
   node <skillDir>/scripts/render.mjs --story <place>/story.json --assets <place>/assets \
     --res 1440 --aspect 1:1 --out renders/YYYY-MM-DD/<place>_1440p.mp4
   # Canonical hero thumbnail: add --qa-only --qa-frames 0 --thumb --qa-dir /tmp/thumb
   ```
