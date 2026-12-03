# Paper Terrain

Sculpted 3D architectural museum-plaster terrain paired with unbroken historical-to-modern USGS topographic map crossfades — built with **zero `npm install`, zero `pip install`, and zero API keys**.

| Westport, MA (`1888`) | Red Hook, Brooklyn (`1947`) |
| :---: | :---: |
| ![Westport, MA](./docs/previews/westport.jpg) | ![Red Hook, Brooklyn](./docs/previews/red_hook.jpg) |
| **Carlisle, MA (`1886`)** | **Concord, MA (`1886`)** |
| ![Carlisle, MA](./docs/previews/carlisle.jpg) | ![Concord, MA](./docs/previews/concord.jpg) |

---

## Live 3D Historical Map Explorer

Explore 6 curated locations in a pure, full-bleed static 3D web viewer — scrub historical USGS map editions, click or arrow-key (`←` / `→`) through chronological landmarks, or hit **Play** (`Space`) for a guided tour:

**Live Demo → [alexanderchen.github.io/paper-terrain](https://alexanderchen.github.io/paper-terrain/)**

- **Westport, MA** (`1888 → 1918 → 1943 → 1985 → 2026`)
- **Concord, MA** (`1886 → 1894 → 1918 → 1943 → 1958 → 1970 → 1979 → 2026`)
- **Carlisle, MA** (`1886 → 1918 → 1941 → 1965 → 1987 → 2026`)
- **East Brunswick, NJ** (`1888 → 1901 → 1942 → 1954 → 1995 → 2026`)
- **Chelsea, NYC** (`1947 → 1955 → 1967 → 1982 → 2026`)
- **Red Hook, Brooklyn** (`1947 → 1955 → 1967 → 1982 → 2026`)

---

## Local Explorer & Director Studio

Run the zero-dependency local server to explore all places or open the modular **Director Studio** (`/?edit=1`) with live aspect-ratio crop guides (`1:1`, `16:9`, `4:3`, `9:16`), a shot-dot timeline, 7 camera presets, 2-way auto-save to `story.json`, and 1-click MP4 rendering:

```bash
node skills/paper-terrain/scripts/studio.mjs --places-dir docs/places --default westport-ma --port 4173
```

- **Pure Explorer**: `http://127.0.0.1:4173/`
- **Director Studio**: `http://127.0.0.1:4173/?edit=1`

---

## Agent Skill (`skills/paper-terrain`)

This repository ships a self-contained, zero-dependency Agent Skill in [`skills/paper-terrain/`](./skills/paper-terrain/) for creating new places, fetching hydro-flattened USGS 3DEP LiDAR + historical USGS topographic maps, and rendering `1440p` documentary films with `48 kHz` analog-tape audio.

![Paper Terrain Skill Architecture](./docs/paper_terrain_16x9.png)

### Install the Skill
```bash
cp -R skills/paper-terrain ~/.gemini/config/skills/paper-terrain
```

### Render a Documentary MP4 via CLI
```bash
node skills/paper-terrain/scripts/render.mjs \
  --story docs/places/westport-ma/story.json \
  --assets docs/places/westport-ma/assets \
  --res 1440 --aspect 1:1 \
  --out westport_1440p.mp4
```

Requires only system `node` (v18+), `google-chrome` / `chromium`, `ffmpeg`, `python3` (stdlib), and `curl`.

---

## Data & License

- **Map & Elevation Data**: Public-domain elevation and historical topographic map archives from the [U.S. Geological Survey (USGS)](https://www.usgs.gov/programs/national-geospatial-program/historical-topographic-maps-preserving-past).
- **Code**: Released under the [MIT License](./LICENSE).
- **Author**: Made by [@alexanderchen](https://x.com/alexanderchen).
