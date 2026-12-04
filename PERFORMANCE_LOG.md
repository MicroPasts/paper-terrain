# Paper Terrain — Performance Telemetry & Optimization Log

Real hardware-accelerated benchmarks measured in Chrome (**ANGLE Metal · Apple M1 Pro · 1440×900 Retina 2× DPR**) against the live **23-place** collection in `docs/places/`.

![Paper Terrain Performance Over Time](./screenshots/performance_history.svg)

---

## Historical Benchmark Ledger

| Date | Commit | Milestone | Time to First Frame | Home Payload | HTTP Requests | Home Intro FPS (Worst Spike) | Place Live Flight FPS | Est. Home VRAM |
| :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2026-12-03 | `980cd06` | **Museum Row Launch** — 3D horizontal row (`2048px` maps + 9 DEMs/place, `Promise.all` blocking, 16-tap 2× DPR DoF) | `2,380 ms` | `49.09 MB` | `250` | `55.1 fps` (`183.2 ms`) | `60.4 fps` (`16.8 ms`) | `~490 MB` |
| 2026-12-03 | `8be0de0` | **Recessed Lit Elevator Wells** — Added `ShapeGeometry` floor cutouts + 23 illuminated shaft assemblies | `2,705 ms` | `47.45 MB` | `250` | `47.7 fps` (`199.9 ms`) | `60.6 fps` (`16.8 ms`) | `~490 MB` |
| 2026-12-04 | `b0fe7a8` | **Row + 4-Across 3D Grid (Raw)** — Added dual floor meshes, well seal caps, & 4-across overhead grid (no culling) | `2,210 ms` | `48.88 MB` | `250` | `60.2 fps` (`16.8 ms`) | `60.1 fps` (`16.8 ms`) | `~490 MB` |
| 2026-12-04 | `256e700` | **Scalable v2 (100+ Places)** — Pre-baked `512px` WebP + `64×64` DEM previews, progressive streaming, `window.__paperHomeCache`, viewport culling, unbroken solid floor, 12-tap `1.35×` DPR DoF | **`417 ms`** | **`3.10 MB`** | **`54`** | **`60.6 fps` (`16.8 ms`)** | **`60.2 fps` (`16.8 ms`)** | **`~30 MB`** |

---

## Feature Impact Breakdown

### What Slowed Things Down
1. **Uncompressed `2048×2048` Maps + 9× DEM Tiles on Home (`980cd06`–`b0fe7a8`)**:
   - Loading full Place-detail assets for Home thumbnails cost **49 MB / 250 requests** and **~490 MB of GPU VRAM** across 23 places—blocking Frame 1 for **2.2–2.7 seconds** and causing **183–200 ms** upload hitches. At 100 places this would exceed **2.1 GB VRAM**.
2. **Recessed `ShapeGeometry` Floor Cutouts & 23 Illuminated Shafts (`8be0de0`)**:
   - Cutting 23 holes in the floor and adding 23 multi-mesh lit shafts (9 meshes + 4 materials per tile) added **+325 ms** to boot time and dropped Home intro FPS from **55.1 → 47.7 fps** (`199.9 ms` worst-frame hitch).
3. **Full-Retina 16-Tap Tilt-Shift DoF on Place Sub-Pages**:
   - At `2×` Retina (`2880×1800 × 16` taps = **83M texture fetches/frame**), Apple M1 Pro held 60 fps, but older/integrated GPUs hit fill-rate bottlenecks.

### What Won It Back (`256e700`)
1. **Pre-baked `512×512` `preview_map.webp` + `64×64` `preview_dem.png` (`scripts/build_previews.mjs`)**:
   - Cut Home transfer **15.8×** (`49.1 MB → 3.1 MB`), HTTP requests **4.6×** (`250 → 54`), and GPU VRAM **16×** (`~490 MB → ~30 MB`, scaling to 100 places in ~132 MB).
2. **Progressive Streaming + Persistent In-Memory Cache (`window.__paperHomeCache`) + Viewport Culling**:
   - Cut Time-to-First-Frame **6.5×** (`2,705 ms → 417 ms`), eliminated upload stutters (**`199.9 ms → 16.8 ms`** worst frame), made returning Home from any Place **<50 ms** (0 extra requests), and capped active draw calls to the 4–12 tiles actually on screen.
3. **Unbroken Solid Grey Floor Emergence**:
   - Replacing recessed holes with a single solid matte Dove Grey plane removed **200+ shaft meshes** while making sculpted mountain peaks emerge organically straight through the studio floor.
4. **12-Tap / `1.35×` DPR Live Tilt-Shift DoF**:
   - Kept Tilt-Shift **ON by default** in Explore while reducing per-frame bokeh shader work by **~3×** (offline MP4 renders in `viewer.html` retain full 16-tap resolution).
