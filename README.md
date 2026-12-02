# Paper Terrain — 3D Historical Map Explorer & Documentary Engine

Sculpted 3D museum-plaster terrain paired with unbroken historical-to-modern USGS topographic map crossfades — built with **zero `npm install`, zero `pip install`, and zero API keys**.

![Paper Terrain Architecture](./docs/paper_terrain_16x9.png)

## Live Static Explorer (GitHub Pages)
The `/docs` folder is a 100% static, full-bleed 3D Explorer hosting 6 curated places (live at https://alexanderchen.github.io/paper-terrain/):
- **Westport, MA** (`1888 → 1918 → 1943 → 1985 → 2026`)
- **Concord, MA** (`1886 → 1894 → 1918 → 1943 → 1958 → 1970 → 1979 → 2026`)
- **Carlisle, MA** (`1886 → 1918 → 1941 → 1965 → 1987 → 2026`)
- **East Brunswick, NJ** (`1888 → 1901 → 1942 → 1954 → 1995 → 2026`)
- **Chelsea, NYC** (`1947 → 1955 → 1967 → 1982 → 2026`)
- **Red Hook, Brooklyn** (`1947 → 1955 → 1967 → 1982 → 2026`)

## Install the Agent Skill (`skills/paper-terrain`)
```bash
cp -R skills/paper-terrain ~/.gemini/config/skills/paper-terrain
```

## Local Explorer & Director Studio
```bash
node skills/paper-terrain/scripts/studio.mjs --places-dir docs/places --default westport-ma --port 4173
```
- **Pure Explorer**: `http://127.0.0.1:4173/`
- **Director Studio** (live crop-frame guide, shot-dot timeline, 1-click multi-aspect MP4 export): `http://127.0.0.1:4173/?edit=1`
