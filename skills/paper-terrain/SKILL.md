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
- **`resources/`**: `explorer.html` (pure static 3D Explorer), `editor.js` (modular Studio timeline, loaded only on `?edit=1`), `viewer.html` (lean HDR tilt-shift MP4 renderer), `vendor/` (Three.js r170), `fonts/` (Google Sans).
- **`scripts/`**: `studio.mjs` (local Explorer + Studio + `/api/render`), `render.mjs` (headless Chrome + `ffmpeg` multi-aspect renderer), `generate_audio.py` (`48 kHz` analog-tape drone + wooden tonal SFX).

## Core Visual & Editorial Rules
1. **Pure Terrain + Authentic Maps**: Sculpt `200×200` terrain (`maxElevScale: 0.68`) from **hydro-flattened USGS 3DEP Bare-Earth LiDAR** (or AWS Terrarium with `colorSpaceConversion: 'none'` outside the US). Crossfade seamless `2048×2048` **`EPSG:3857`** historical USGS topographic sheets straight into untouched official modern **USGS *US Topo*** (convert to `WebP q=88` for static hosting). Always display real publication/current years (e.g. `2026`), never `"Today"`.
2. **HDR Tilt-Shift & Living Finale**: Linear HDR → 16-tap optical tilt-shift bokeh (`uMaxBlurPx: 7.5`) → ACES filmic tone mapping + subtle grain. Add soft drifting cloud shadows (`liveOverlayStart`) on the modern sheet before the overhead pullback and `1.8s` fade to black.
3. **Borderless 3D Smoked-Glass Captions (`holo3d`) & Editorial Standard**:
   - **Counts**: Curate **15–22 verified Explorer dots** (`explorePlaces`) and **6–8 standout video milestones** (`historicalEvents`) per place.
   - **Voice & Length**: Always standalone (never depend on a separate title), crisp factual sentence — target **4–8 words** (up to **10–12 words** when a specific detail is genuinely compelling), e.g. `1940: Concord Bookshop opens.`
   - **Visual**: Borderless translucent dark glass (`rgba(14,14,16,0.52)`, no outline) with an ultra-thin hairline stem (`r=0.0022`) and pinpoint dot. Hold lit right into hard cuts (`captionHardCutOut: true`).
   - **Research**: Keep `story.json` as the single source of truth paired with one concise, fact-checked `dossier.md` (covering only the verified landmarks used on the map — no separate `script.md`).
4. **Camera & Audio**: Symmetrical overhead-to-3D Intro/Outro bookends; constant-velocity (`ease: false`) mid-film shots across 7 presets (`Low Skim`, `River Glide`, `Aerial Pan`, `Wide Sweep`, `Close-Up`, `Orbit`, `Crane Up`); balanced screen time per map era; evenly spaced decade ticks (`timelineYears`). Analog-tape drone starts immediately at `0.05s`.

## Workflow
1. **Research**: Author a concise verified `dossier.md` and `story.json` (`historicalMaps`, `historicalEvents`, `explorePlaces`, `camShots`).
2. **Fetch Open Data**: Frame the square cleanly inside a single USGS 7.5-min quad whenever possible (avoiding quad-boundary seams!). Export 3×3 hydro-flattened USGS 3DEP LiDAR DEM tiles (`elevation.nationalmap.gov`) + `meta.json` + seamless `EPSG:3857` historical USGS (`historical1.arcgis.com`) & modern *US Topo* (`basemap.nationalmap.gov`).
3. **Explore & Direct (`localhost:4173`)**:
   ```bash
   node <skillDir>/scripts/studio.mjs --places-dir docs/places --port 4173
   ```
   - `/` — Pure full-bleed Explorer (city dropdown, `[ Top | 3D ]`, horizontal Map + Event Dot rail, Play/Pause auto-tour, `←/→` keys).
   - `/?edit=1` — Local Director Studio (`STUDIO` badge, live `1:1 / 16:9 / 4:3 / 9:16` crop guide, shot-dot rail + floating inspector, `Events` checklist, 2-way auto-save, 1-click **Render MP4**).
4. **CLI Render / QA**:
   ```bash
   node <skillDir>/scripts/render.mjs --story <place>/story.json --assets <place>/assets \
     --res 1440 --aspect 1:1 --out <output.mp4>   # add --qa-only --qa-frames 0,760 for 4s QA
   ```
