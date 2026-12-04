/**
 * Paper Terrain — Unified 3D Horizontal Museum Row Home Screen (loaded ONLY on `/` when no ?place= is selected).
 * All curated places sit side-by-side in one continuous physical 3D row on the matte G3 Dove Grey studio floor,
 * each with its closed sculpted paper-stack skirt and physical 3D archival museum placard card below it.
 * Navigate along the row with Left/Right arrow keys, subtle < / > edge carets, or wheel/trackpad,
 * and click any tile (or press Enter) for a zero-skip SPA dive straight into that location.
 */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const clamp01 = x => clamp(x, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => { const d = e1 - e0; const t = clamp01(Math.abs(d) < 1e-9 ? (x >= e0 ? 1 : 0) : (x - e0) / d); return t * t * (3 - 2 * t); };

function buildSkirtGeo(geo, GRID, yBot, EDGE_H, THREE) {
  const p = geo.attributes.position, verts = [], uvs = [];
  const addSide = indices => {
    const n = indices.length - 1;
    for (let k = 0; k < n; k++) {
      const a = indices[k], b = indices[k + 1];
      const ax = p.getX(a), ay = p.getY(a), az = p.getZ(a);
      const bx = p.getX(b), by = p.getY(b), bz = p.getZ(b);
      const u0 = k / n, u1 = (k + 1) / n;
      const va = Math.max(0.1, (ay - yBot) / EDGE_H), vb = Math.max(0.1, (by - yBot) / EDGE_H);
      verts.push(ax, ay, az, ax, yBot, az, bx, by, bz,  bx, by, bz, ax, yBot, az, bx, yBot, bz);
      uvs.push(u0, va, u0, 0, u1, vb,  u1, vb, u0, 0, u1, 0);
    }
  };
  const south = [], north = [], east = [], west = [];
  for (let i = 0; i < GRID; i++) { south.push((GRID - 1) * GRID + i); north.push(GRID - 1 - i); }
  for (let j = 0; j < GRID; j++) { east.push((GRID - 1 - j) * GRID + (GRID - 1)); west.push(j * GRID); }
  addSide(south); addSide(east); addSide(north); addSide(west);
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  sg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  sg.computeVertexNormals();
  return sg;
}

export async function mountHomeGallery({ THREE, renderer, placesList, isLocalServer, viewportEl, canvas, floorTex, paperEdgeTex, paperAudio, onEnterPlace }) {
  const SLAB_SIZE = 10.8, EDGE_H = 0.26, Y_TABLE = -EDGE_H - 0.004;
  const STRIDE_X = 13.8; // Tight architectural spacing so adjacent 3D tiles sit naturally beside the center tile
  const ac = new AbortController();
  const { signal } = ac;

  const scene = new THREE.Scene();
  const G3_BG = 0xB8B5AF;
  scene.background = new THREE.Color(G3_BG);
  scene.fog = new THREE.Fog(G3_BG, 115, 290);

  const disposables = [];
  const track = obj => { disposables.push(obj); return obj; };

  // Continuous matte G3 Dove Grey studio floor with recessed square elevator wells cut cleanly under each tile!
  const WELL_SIZE = SLAB_SIZE + 0.02;
  const WELL_HALF = WELL_SIZE * 0.5;
  const WELL_DEPTH = 2.05;
  const floorCx = (placesList.length - 1) * STRIDE_X * 0.5;
  const floorW = Math.max(400, placesList.length * STRIDE_X + 260);
  const floorH = 240;

  const floorShape = new THREE.Shape();
  const fx0 = floorCx - floorW * 0.5, fx1 = floorCx + floorW * 0.5;
  const fy0 = -floorH * 0.5, fy1 = floorH * 0.5;
  floorShape.moveTo(fx0, fy0);
  floorShape.lineTo(fx1, fy0);
  floorShape.lineTo(fx1, fy1);
  floorShape.lineTo(fx0, fy1);
  floorShape.closePath();

  // Cut a square aperture in the floor at each tile's footprint (clockwise hole in XY before -PI/2 X-rotation)
  for (let i = 0; i < placesList.length; i++) {
    const cx = i * STRIDE_X;
    const hole = new THREE.Path();
    hole.moveTo(cx - WELL_HALF, -WELL_HALF);
    hole.lineTo(cx - WELL_HALF,  WELL_HALF);
    hole.lineTo(cx + WELL_HALF,  WELL_HALF);
    hole.lineTo(cx + WELL_HALF, -WELL_HALF);
    hole.closePath();
    floorShape.holes.push(hole);
  }
  const floorGeo = track(new THREE.ShapeGeometry(floorShape, 1));
  // Normalize UVs smoothly across the floor so floorTex maps with zero distortion
  {
    const uvAttr = floorGeo.attributes.uv;
    const posAttr = floorGeo.attributes.position;
    for (let k = 0; k < posAttr.count; k++) {
      uvAttr.setXY(k, (posAttr.getX(k) - fx0) / floorW, (posAttr.getY(k) - fy0) / floorH);
    }
    uvAttr.needsUpdate = true;
  }
  const floorMat = track(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.92, metalness: 0.0 }));
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, Y_TABLE, 0);
  floor.receiveShadow = true;
  scene.add(floor);

  // Build softly lit architectural recessed elevator wells beneath each square floor opening
  const wellWallGeoX = track(new THREE.PlaneGeometry(WELL_SIZE, WELL_DEPTH));
  const wellBottomGeo = track(new THREE.PlaneGeometry(WELL_SIZE, WELL_SIZE));
  const wellRimThick = 0.055;
  const wellRimGeoH = track(new THREE.PlaneGeometry(WELL_SIZE + wellRimThick * 2, wellRimThick));
  const wellRimGeoV = track(new THREE.PlaneGeometry(wellRimThick, WELL_SIZE));
  const createElevatorWell = (gx, gz) => {
    const wg = new THREE.Group();
    wg.position.set(gx, Y_TABLE, gz);
    const wallMat = track(new THREE.MeshStandardMaterial({
      color: 0x8F8A82, emissive: 0xFFF2DC, emissiveIntensity: 0.16,
      roughness: 0.92, metalness: 0.0, transparent: true, opacity: 1.0,
    }));
    const botMat = track(new THREE.MeshStandardMaterial({
      color: 0xDCD5C8, emissive: 0xFFF3DE, emissiveIntensity: 0.42,
      roughness: 0.85, metalness: 0.0, transparent: true, opacity: 1.0,
    }));
    const rimMat = track(new THREE.MeshBasicMaterial({
      color: 0xFFF9EE, transparent: true, opacity: 0.40, depthWrite: false,
    }));
    const yMid = -WELL_DEPTH * 0.5;
    const wN = new THREE.Mesh(wellWallGeoX, wallMat); wN.position.set(0, yMid, -WELL_HALF); wg.add(wN);
    const wS = new THREE.Mesh(wellWallGeoX, wallMat); wS.position.set(0, yMid,  WELL_HALF); wS.rotation.y = Math.PI; wg.add(wS);
    const wW = new THREE.Mesh(wellWallGeoX, wallMat); wW.position.set(-WELL_HALF, yMid, 0); wW.rotation.y = Math.PI * 0.5; wg.add(wW);
    const wE = new THREE.Mesh(wellWallGeoX, wallMat); wE.position.set( WELL_HALF, yMid, 0); wE.rotation.y = -Math.PI * 0.5; wg.add(wE);
    const bot = new THREE.Mesh(wellBottomGeo, botMat); bot.rotation.x = -Math.PI / 2; bot.position.set(0, -WELL_DEPTH, 0); wg.add(bot);
    // Subtle warm lip around the recessed aperture
    const rN = new THREE.Mesh(wellRimGeoH, rimMat); rN.rotation.x = -Math.PI / 2; rN.position.set(0, 0.004, -WELL_HALF); wg.add(rN);
    const rS = new THREE.Mesh(wellRimGeoH, rimMat); rS.rotation.x = -Math.PI / 2; rS.position.set(0, 0.004,  WELL_HALF); wg.add(rS);
    const rW = new THREE.Mesh(wellRimGeoV, rimMat); rW.rotation.x = -Math.PI / 2; rW.position.set(-WELL_HALF, 0.004, 0); wg.add(rW);
    const rE = new THREE.Mesh(wellRimGeoV, rimMat); rE.rotation.x = -Math.PI / 2; rE.position.set( WELL_HALF, 0.004, 0); wg.add(rE);
    scene.add(wg);
    return { group: wg, wallMat, botMat, rimMat };
  };

  // Hushed museum lighting — exact same normalized sun vector as explorer.html (-13.5, 7.6, 5.2)
  const BASE_SUN = 1.72, BASE_FILL = 0.60, BASE_AMB = 0.24;
  const sunTarget = new THREE.Object3D();
  scene.add(sunTarget);
  const sun = new THREE.DirectionalLight(0xFFF6E6, BASE_SUN);
  sun.position.set(-27.0, 15.2, 10.4);
  sun.target = sunTarget;
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -28; sun.shadow.camera.right = 28; sun.shadow.camera.top = 20; sun.shadow.camera.bottom = -20;
  sun.shadow.bias = 0.0; sun.shadow.normalBias = 0.02; scene.add(sun);
  const fill = new THREE.HemisphereLight(0xFAF4EA, 0x8A7F70, BASE_FILL); scene.add(fill);
  const amb = new THREE.AmbientLight(0xFFF8EE, BASE_AMB); scene.add(amb);

  // Soft warm museum overhead spotlight + loose floor halo on the hovered/focused tile
  const spotTarget = new THREE.Object3D();
  scene.add(spotTarget);
  const hoverSpot = new THREE.SpotLight(0xFFF9EE, 0.0, 48, 0.50, 0.88, 1.15);
  hoverSpot.position.set(0, 14.5, 1.5);
  hoverSpot.target = spotTarget;
  scene.add(hoverSpot);

  const haloCanvas = document.createElement('canvas'); haloCanvas.width = 512; haloCanvas.height = 512;
  const hctx = haloCanvas.getContext('2d');
  const hGrad = hctx.createRadialGradient(256, 256, 48, 256, 256, 256);
  hGrad.addColorStop(0.0, 'rgba(255, 251, 242, 0.32)');
  hGrad.addColorStop(0.46, 'rgba(255, 249, 238, 0.14)');
  hGrad.addColorStop(0.76, 'rgba(255, 248, 236, 0.03)');
  hGrad.addColorStop(1.0, 'rgba(255, 248, 236, 0.0)');
  hctx.fillStyle = hGrad; hctx.fillRect(0, 0, 512, 512);
  const haloTex = track(new THREE.CanvasTexture(haloCanvas)); haloTex.colorSpace = THREE.SRGBColorSpace;
  const haloMat = track(new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }));
  const haloMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(SLAB_SIZE * 2.0, SLAB_SIZE * 2.0)), haloMat);
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.set(0, Y_TABLE + 0.008, 0);
  haloMesh.renderOrder = 2; haloMesh.visible = true;
  scene.add(haloMesh);

  // Projected white keyline selection rectangle flat on the floor (always active on the centered tile!)
  const keylineGroup = new THREE.Group();
  const kSize = SLAB_SIZE + 0.92, kThick = 0.08;
  const keyMat = track(new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.88, depthWrite: false }));
  const keyGlowMat = track(new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.22, depthWrite: false }));
  const addBar = (w, d, x, z, mat) => {
    const m = new THREE.Mesh(track(new THREE.PlaneGeometry(w, d)), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0, z); m.renderOrder = 3;
    keylineGroup.add(m);
  };
  for (const [th, mat] of [[kThick, keyMat], [kThick * 3.0, keyGlowMat]]) {
    const h = kSize * 0.5;
    addBar(kSize + th, th, 0, -h, mat);
    addBar(kSize + th, th, 0,  h, mat);
    addBar(th, kSize - th, -h, 0, mat);
    addBar(th, kSize - th,  h, 0, mat);
  }
  keylineGroup.position.set(0, Y_TABLE + 0.014, 0);
  keylineGroup.visible = true;
  scene.add(keylineGroup);

  // Physical 3D Archival Museum Placard Card resting flush on the floor directly below each tile
  function createMuseumCard(title) {
    const label = String(title || '').toUpperCase();
    const g = new THREE.Group();
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    const fSz = 34, padX = 42, padY = 26, tracking = 4.2;

    const measureTracked = str => {
      ctx.font = `500 ${fSz}px GSM, monospace`;
      let w = 0;
      for (let i = 0; i < str.length; i++) w += ctx.measureText(str[i]).width + (i < str.length - 1 ? tracking : 0);
      return w;
    };
    const drawTracked = (str, startX, midY) => {
      ctx.font = `500 ${fSz}px GSM, monospace`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      let x = startX;
      for (let i = 0; i < str.length; i++) {
        ctx.fillText(str[i], x, midY);
        x += ctx.measureText(str[i]).width + tracking;
      }
    };

    const fullTextW = measureTracked(label);
    const cw = Math.max(360, Math.min(1024, Math.ceil(fullTextW + padX * 2)));
    const ch = Math.ceil(padY * 2 + fSz * 1.25);

    // 1. Blank archival paper placard texture (physically in place on the floor from frame 0)
    c.width = cw; c.height = ch;
    ctx.fillStyle = '#F5F2EC';
    ctx.fillRect(0, 0, cw, ch);
    ctx.fillStyle = 'rgba(120, 112, 100, 0.035)';
    for (let y = 0; y < ch; y += 4) ctx.fillRect(0, y, cw, 1);
    const paperTx = track(new THREE.CanvasTexture(c)); paperTx.colorSpace = THREE.SRGBColorSpace; paperTx.anisotropy = 16;

    // 2. Separate transparent ink lettering overlay so typography gently reveals itself on the blank card!
    const tc = document.createElement('canvas'); tc.width = cw; tc.height = ch;
    const tctx = tc.getContext('2d');
    tctx.font = `500 ${fSz}px GSM, monospace`;
    tctx.textAlign = 'left'; tctx.textBaseline = 'middle';
    tctx.fillStyle = '#242220';
    let txX = (cw - fullTextW) * 0.5;
    for (let i = 0; i < label.length; i++) {
      tctx.fillText(label[i], txX, ch * 0.5 + 1);
      txX += tctx.measureText(label[i]).width + tracking;
    }
    const inkTx = track(new THREE.CanvasTexture(tc)); inkTx.colorSpace = THREE.SRGBColorSpace; inkTx.anisotropy = 16;

    const pxToW = 0.0080;
    const cardW = cw * pxToW, cardD = ch * pxToW, cardH = 0.11;

    const topMat = track(new THREE.MeshStandardMaterial({ map: paperTx, roughness: 0.90, metalness: 0.0, transparent: true, opacity: 1.0 }));
    const edgeMat = track(new THREE.MeshStandardMaterial({ map: paperEdgeTex, roughness: 0.88, metalness: 0.0, transparent: true, opacity: 1.0 }));
    const cardGeo = track(new THREE.BoxGeometry(cardW, cardH, cardD));
    const cardMesh = new THREE.Mesh(cardGeo, [edgeMat, edgeMat, topMat, edgeMat, edgeMat, edgeMat]);
    cardMesh.position.set(0, Y_TABLE + cardH * 0.5, 0);
    cardMesh.castShadow = true; cardMesh.receiveShadow = true;
    g.add(cardMesh);

    const textMat = track(new THREE.MeshBasicMaterial({ map: inkTx, transparent: true, opacity: 0.0, depthWrite: false }));
    const textMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(cardW, cardD)), textMat);
    textMesh.rotation.x = -Math.PI / 2;
    textMesh.position.set(0, Y_TABLE + cardH + 0.003, 0);
    textMesh.renderOrder = 4;
    g.add(textMesh);
    return { group: g, mesh: cardMesh, topMat, edgeMat, textMat };
  }

  async function loadTilePreview(p, idx) {
    const gx = idx * STRIDE_X, gz = 0;
    const pq = `?place=${encodeURIComponent(p.id)}`;
    const storyUrl = isLocalServer ? `./story.json${pq}` : `./places/${p.id}/story.json`;
    const assetUrl = rel => isLocalServer ? `./assets/${rel}${pq}` : `./places/${p.id}/assets/${rel}`;

    const [story, meta] = await Promise.all([
      fetch(storyUrl).then(r => r.json()),
      fetch(assetUrl('meta.json')).then(r => r.json()).catch(() => ({})),
    ]);
    const oldestFile = (story.historicalMaps || [])[0]?.file || 'layers/historical/usgs_modern_topo.webp';
    const mapImg = await new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = rej; im.src = assetUrl(oldestFile); });
    const mapTex = track(new THREE.Texture(mapImg));
    mapTex.colorSpace = THREE.SRGBColorSpace; mapTex.anisotropy = 8; mapTex.needsUpdate = true;

    const GRID = 56;
    const HALF_KM = story.halfKm || 5.0;
    let MAX_ELEV = 0.45;
    const PIN_PX = meta.pinPx || 384, PIN_PY = meta.pinPy || 384, M_PER_PX = meta.mPerPx || 28.2;
    const slabGeo = track(new THREE.PlaneGeometry(SLAB_SIZE, SLAB_SIZE, GRID - 1, GRID - 1));
    slabGeo.rotateX(-Math.PI / 2);

    try {
      const tc = document.createElement('canvas'); tc.width = 768; tc.height = 768;
      const tctx = tc.getContext('2d', { colorSpace: 'srgb', willReadFrequently: true });
      tctx.imageSmoothingEnabled = false;
      const tiles = await Promise.all([0,1,2].flatMap(dy => [0,1,2].map(dx =>
        fetch(assetUrl(`terrarium_${dx}_${dy}.png`)).then(r => r.blob()).then(b => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })).then(im => ({ dx, dy, im })).catch(() => ({ dx, dy, im: null }))
      )));
      for (const { dx, dy, im } of tiles) if (im) tctx.drawImage(im, dx * 256, dy * 256, 256, 256);
      const ptr = tctx.getImageData(0, 0, 768, 768).data;
      const g = (x, y) => { const o = (y * 768 + x) * 4; return Math.max(0, (ptr[o]*256 + ptr[o+1] + ptr[o+2]/256) - 32768); };
      const halfPx = (HALF_KM * 1000) / M_PER_PX;
      const vals = new Float32Array(GRID * GRID);
      let dMin = 1e9, dMax = -1e9;
      for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
        const cx = clamp(Math.round(PIN_PX + ((i/(GRID-1))*2 - 1)*halfPx), 0, 767);
        const cy = clamp(Math.round(PIN_PY + ((j/(GRID-1))*2 - 1)*halfPx), 0, 767);
        const m = g(cx, cy);
        vals[j * GRID + i] = m; if (m < dMin) dMin = m; if (m > dMax) dMax = m;
      }
      const span = Math.max(1.0, dMax - dMin);
      const hCap = SLAB_SIZE * 0.135;
      MAX_ELEV = hCap * Math.tanh(((span / (HALF_KM * 2000)) * SLAB_SIZE * 5.0) / hCap);
      const pos = slabGeo.attributes.position;
      for (let k = 0; k < vals.length; k++) pos.setY(k, Math.pow(clamp01((vals[k] - dMin) / span), 0.90) * MAX_ELEV);
      slabGeo.computeVertexNormals();
    } catch {}

    const well = createElevatorWell(gx, gz);
    const tileGroup = new THREE.Group();
    tileGroup.position.set(gx, 0, gz);

    // Separate slabGroup so the sculpted terrain rises cleanly out of its recessed floor well like a mini elevator!
    const dropY = Math.min(WELL_DEPTH - 0.12, MAX_ELEV + EDGE_H + 0.18);
    const slabGroup = new THREE.Group();
    slabGroup.position.set(0, -dropY, 0);
    tileGroup.add(slabGroup);

    const topMat = track(new THREE.MeshStandardMaterial({ map: mapTex, roughness: 0.88, transparent: true, opacity: 1.0 }));
    const topMesh = new THREE.Mesh(slabGeo, topMat);
    topMesh.castShadow = true; topMesh.receiveShadow = true;
    topMesh.userData.tileIdx = idx;
    slabGroup.add(topMesh);

    const skirtGeo = track(buildSkirtGeo(slabGeo, GRID, Y_TABLE, EDGE_H, THREE));
    const sideMat = track(new THREE.MeshStandardMaterial({ map: paperEdgeTex, roughness: 0.88, transparent: true, opacity: 1.0 }));
    const sideMesh = new THREE.Mesh(skirtGeo, sideMat);
    sideMesh.castShadow = true; sideMesh.receiveShadow = true;
    sideMesh.userData.tileIdx = idx;
    slabGroup.add(sideMesh);

    const sign = createMuseumCard(story.title || p.title || p.id);
    sign.group.position.set(0, 0, SLAB_SIZE * 0.5 + 1.05);
    sign.mesh.userData.tileIdx = idx;
    tileGroup.add(sign.group);

    scene.add(tileGroup);
    return {
      idx, id: p.id, title: story.title || p.title,
      lat: story.lat ?? meta.lat ?? 42.4604, lon: story.lon ?? meta.lon ?? -71.3489,
      gx, gz, group: tileGroup, slabGroup, dropY, well,
      hitMeshes: [topMesh, sideMesh, sign.mesh], topMat, sideMat, sign,
    };
  }

  const tiles = await Promise.all(placesList.map((p, idx) => loadTilePreview(p, idx)));
  if (paperAudio?.playHomeNote) paperAudio.playHomeNote();

  // Subtle Left / Right Gallery Row Carets + Counter
  const navOverlay = document.createElement('div');
  navOverlay.id = 'homeRowNav';
  navOverlay.innerHTML = `
    <style>
      .row-caret { position: absolute; top: 50%; transform: translateY(-50%); z-index: 28; width: 38px; height: 38px; border-radius: 50%; background: rgba(16,15,14,0.52); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); border: 1px solid rgba(255,255,255,0.14); color: #F5F2EC; display: flex; align-items: center; justify-content: center; cursor: pointer; transition: opacity 0.18s, background 0.16s, transform 0.16s; padding: 0; }
      .row-caret:hover { background: rgba(16,15,14,0.82); color: #FFF; transform: translateY(-50%) scale(1.06); }
      .row-caret.left { left: 20px; }
      .row-caret.right { right: 20px; }
      .row-caret.off { opacity: 0.18; pointer-events: none; }
      .row-counter { position: absolute; bottom: 22px; left: 50%; transform: translateX(-50%); z-index: 28; font-family: 'GSM', monospace; font-size: 11px; letter-spacing: 0.18em; color: rgba(24,22,20,0.52); pointer-events: none; transition: opacity 0.18s; }
    </style>
    <button id="rowPrev" class="row-caret left" title="Previous location (←)">
      <svg class="ico" viewBox="0 0 24 24"><path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z"/></svg>
    </button>
    <button id="rowNext" class="row-caret right" title="Next location (→)">
      <svg class="ico" viewBox="0 0 24 24"><path d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/></svg>
    </button>
    <div id="rowCounter" class="row-counter">01 / ${String(tiles.length).padStart(2, '0')}</div>
  `;
  viewportEl.appendChild(navOverlay);

  // Close-up near-aerial camera (~68 deg) showing center sculpted tile + crisp physical card + both neighbors right beside it!
  const getBaseDist = () => {
    const aspect = Math.max(0.75, viewportEl.clientWidth / Math.max(1, viewportEl.clientHeight));
    return 29.5 * Math.max(1.0, 1.38 / aspect);
  };
  let rowIdx = 0; // Land cleanly on the first tile on the far left!
  const startX = (tiles[rowIdx]?.gx || 0);
  const BASE_ELEV = 68.0;
  const INTRO_DUR = 5.8;
  const RISE_DUR = 2.4;
  const camera = new THREE.PerspectiveCamera(33.5, viewportEl.clientWidth / viewportEl.clientHeight, 0.2, 340);

  // Expansive lower-angle diagonal establishing shot further down the stack so you feel the full procession of places
  const introStart = {
    lx: startX + STRIDE_X * 2.45,
    ly: 0.18,
    lz: -1.4,
    dist: Math.max(46.0, getBaseDist() * 1.62),
    elev: 20.5,
    azim: -56.0,
  };
  const cam = { ...introStart };
  const tgt = { lx: startX, ly: 0.08, lz: 0.45, dist: getBaseDist(), elev: BASE_ELEV, azim: 0.0 };

  let entering = false, enterT = 0, enterTile = null, keyVis = 0.0, userStepped = false;
  const keyPos = { x: startX, z: 0 };
  keylineGroup.position.set(startX, Y_TABLE + 0.014, 0);
  haloMesh.position.set(startX, Y_TABLE + 0.008, 0);
  hoverSpot.position.set(startX - 1.5, 14.5, 1.5);
  spotTarget.position.set(startX, 0, 0);
  keyMat.opacity = 0; keyGlowMat.opacity = 0; haloMat.opacity = 0; hoverSpot.intensity = 0;
  navOverlay.style.opacity = '0'; navOverlay.style.transition = 'opacity 0.5s ease';

  const syncNavUI = () => {
    const pBtn = document.getElementById('rowPrev');
    const nBtn = document.getElementById('rowNext');
    const cnt = document.getElementById('rowCounter');
    if (pBtn) pBtn.classList.toggle('off', rowIdx <= 0);
    if (nBtn) nBtn.classList.toggle('off', rowIdx >= tiles.length - 1);
    if (cnt) cnt.textContent = `${String(rowIdx + 1).padStart(2, '0')} / ${String(tiles.length).padStart(2, '0')}`;
  };

  function updateCameraTarget() {
    if (entering) return;
    const baseDist = getBaseDist();
    tgt.lx = tiles[rowIdx]?.gx || 0;
    tgt.lz = 0.45;
    tgt.dist = baseDist;
    tgt.elev = BASE_ELEV;
  }

  function stepRow(delta) {
    if (entering || !tiles.length) return;
    const next = clamp(rowIdx + delta, 0, tiles.length - 1);
    if (next === rowIdx) return;
    userStepped = true;
    rowIdx = next;
    syncNavUI();
    updateCameraTarget();
    if (paperAudio?.playHoverGlow) paperAudio.playHoverGlow(delta);
  }

  function enterPlace(idx) {
    if (entering || idx < 0 || !tiles[idx]) return;
    entering = true; enterT = 0; enterTile = tiles[idx];
    navOverlay.style.opacity = '0'; navOverlay.style.pointerEvents = 'none';
    tgt.lx = enterTile.gx; tgt.lz = enterTile.gz; tgt.ly = 0.05;
    tgt.dist = 16.453; tgt.elev = 48.0; tgt.azim = 0.0;
    if (paperAudio) {
      if (paperAudio.playPlaceCue) paperAudio.playPlaceCue(enterTile.lat, enterTile.lon, true);
      else paperAudio.playCaptionTyping(enterTile.title, idx);
    }
    if (onEnterPlace) {
      const getHandoffCam = () => {
        const s = 12.8 / SLAB_SIZE;
        return {
          lx: (cam.lx - enterTile.gx) * s,
          lz: (cam.lz - enterTile.gz) * s,
          ly: cam.ly,
          dist: cam.dist * s,
          elev: cam.elev,
          azim: cam.azim,
        };
      };
      onEnterPlace(enterTile.id, 620, getHandoffCam);
    } else {
      setTimeout(() => {
        const next = new URL(window.location.href);
        next.searchParams.set('place', enterTile.id);
        window.location.href = next.toString();
      }, 620);
    }
  }

  document.getElementById('rowPrev').addEventListener('click', e => { e.stopPropagation(); stepRow(-1); }, { signal });
  document.getElementById('rowNext').addEventListener('click', e => { e.stopPropagation(); stepRow(1); }, { signal });
  syncNavUI();

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const allHitMeshes = tiles.flatMap(t => t.hitMeshes);

  canvas.style.cursor = 'default';
  canvas.addEventListener('mousemove', e => {
    if (entering) return;
    const r = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(allHitMeshes, false);
    canvas.style.cursor = hits.length ? 'pointer' : 'default';
  }, { signal });
  canvas.addEventListener('mouseleave', () => {
    if (!entering) canvas.style.cursor = 'default';
  }, { signal });
  canvas.addEventListener('click', e => {
    if (entering) return;
    const r = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(allHitMeshes, false);
    if (hits.length) enterPlace(hits[0].object.userData.tileIdx);
  }, { signal });

  let wheelLock = 0;
  canvas.addEventListener('wheel', e => {
    if (entering) return;
    e.preventDefault();
    const now = performance.now();
    if (now - wheelLock < 240) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(d) > 12) { wheelLock = now; stepRow(d > 0 ? 1 : -1); }
  }, { passive: false, signal });

  window.addEventListener('keydown', e => {
    if (entering) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); stepRow(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stepRow(-1); }
    else if (e.key === 'Enter' || e.code === 'Space') { e.preventDefault(); enterPlace(rowIdx); }
  }, { signal });

  const syncSize = () => {
    const w = Math.max(1, viewportEl.clientWidth), h = Math.max(1, viewportEl.clientHeight);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    updateCameraTarget();
  };
  const ro = new ResizeObserver(syncSize);
  ro.observe(viewportEl);
  syncSize();

  let rafId = 0, last = performance.now(), introElapsed = 0, enterElapsed = 0;
  // Already drifting smoothly on frame 0 (non-zero initial velocity) and settling weightlessly into place!
  const easeDrift = x => 1 - Math.pow(1 - clamp01(x), 3.1);
  const easePeacefulRise = x => { const u = clamp01(x); return u * u * (3 - 2 * u) * 0.45 + (1 - Math.pow(1 - u, 2.6)) * 0.55; };

  function animate(now) {
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    introElapsed += dt;

    const inIntro = !entering && !userStepped && introElapsed < INTRO_DUR;
    const introU = clamp01(introElapsed / INTRO_DUR);

    // 1. Peaceful, unhurried architectural rise from each softly lit square floor well (gentle wave receding up the diagonal)
    const nTiles = tiles.length;
    for (let i = 0; i < nTiles; i++) {
      const t = tiles[i];
      const tStart = 0.06 + i * 0.28;
      const rawP = (userStepped || entering) ? 1.0 : clamp01((introElapsed - tStart) / RISE_DUR);
      const lift = easePeacefulRise(rawP);
      t.slabGroup.position.y = lerp(-t.dropY, 0, lift);
      // Softly dim the recessed floor well glow as the tile rises flush into place
      const glow = 1.0 - smoothstep(0.62, 1.0, rawP);
      t.well.botMat.emissiveIntensity = 0.46 * glow;
      t.well.wallMat.emissiveIntensity = 0.18 * glow;
      t.well.rimMat.opacity = 0.42 * glow;
      t.well.group.visible = !entering;
      // Blank archival museum placards are already resting on the floor — only the ink lettering gently reveals itself!
      if (!entering) {
        const textP = (userStepped) ? 1.0 : smoothstep(tStart + RISE_DUR * 0.45, tStart + RISE_DUR + 0.75, introElapsed);
        t.sign.textMat.opacity = textP;
        t.sign.group.visible = true;
      }
    }

    // 2. Serene continuous drift from the expansive diagonal view into the final hero framing
    if (inIntro) {
      const uDrift = easeDrift(introU);
      const uElev = easeDrift(clamp01((introU - 0.04) / 0.96));
      cam.lx = lerp(introStart.lx, tgt.lx, uDrift);
      cam.ly = lerp(introStart.ly, tgt.ly, uDrift);
      cam.lz = lerp(introStart.lz, tgt.lz, uDrift);
      cam.dist = lerp(introStart.dist, tgt.dist, uDrift);
      cam.elev = lerp(introStart.elev, tgt.elev, uElev);
      cam.azim = lerp(introStart.azim, tgt.azim, uDrift);
      scene.fog.near = lerp(115, 52, uDrift);
      scene.fog.far = lerp(290, 140, uDrift);
    } else {
      const damp = entering ? 6.2 : 5.4;
      const k = 1 - Math.exp(-damp * dt);
      cam.lx = lerp(cam.lx, tgt.lx, k); cam.lz = lerp(cam.lz, tgt.lz, k); cam.ly = lerp(cam.ly, tgt.ly, k);
      cam.dist = lerp(cam.dist, tgt.dist, k); cam.elev = lerp(cam.elev, tgt.elev, k); cam.azim = lerp(cam.azim, tgt.azim, k);
      scene.fog.near = lerp(scene.fog.near, 52, k);
      scene.fog.far = lerp(scene.fog.far, 140, k);
    }

    // Keep crisp shadow frustum centered on the camera as it glides horizontally down the museum table!
    sun.position.set(cam.lx - 27.0, 15.2, 10.4);
    sunTarget.position.set(cam.lx, 0, 0);

    // Reveal subtle < / > carets & white floor keyline gently as the camera settles on tile 0
    if (!entering) {
      const navVis = (userStepped || introU >= 0.80) ? 1 : 0;
      navOverlay.style.opacity = String(navVis);
    }
    const sel = tiles[rowIdx];
    const targetKeyVis = entering ? 0.0 : (userStepped ? 1.0 : smoothstep(0.68, 0.98, introU));
    keyVis = lerp(keyVis, targetKeyVis, 1 - Math.exp(-9.0 * dt));
    if (sel) {
      const kp = 1 - Math.exp(-10.0 * dt);
      keyPos.x = lerp(keyPos.x, sel.gx, kp);
      keylineGroup.position.set(keyPos.x, Y_TABLE + 0.014, 0);
      haloMesh.position.set(keyPos.x, Y_TABLE + 0.008, 0);
      hoverSpot.position.set(keyPos.x - 1.5, 14.5, 1.5);
      spotTarget.position.set(keyPos.x, 0, 0);
    }

    if (entering) {
      enterElapsed += dt;
      enterT = Math.min(1, enterT + dt / 0.50);
      const fade = 1.0 - smoothstep(0, 1, enterT);
      const signFade = 1.0 - smoothstep(0, 0.11, enterElapsed);
      keyMat.opacity = 0.88 * fade * keyVis;
      keyGlowMat.opacity = 0.22 * fade * keyVis;
      keylineGroup.visible = keyMat.opacity > 0.005;
      haloMat.opacity = 0.45 * fade * keyVis;
      haloMesh.visible = haloMat.opacity > 0.005;
      hoverSpot.intensity = 36 * fade * keyVis;
      sun.intensity = lerp(BASE_SUN, 2.20, 1 - fade);
      fill.intensity = lerp(BASE_FILL, 0.72, 1 - fade);
      amb.intensity = lerp(BASE_AMB, 0.28, 1 - fade);
      for (const t of tiles) {
        t.sign.topMat.opacity = signFade;
        t.sign.edgeMat.opacity = signFade;
        t.sign.textMat.opacity = signFade;
        t.sign.group.visible = signFade > 0.005;
        if (t !== enterTile) {
          t.topMat.opacity = fade;
          t.sideMat.opacity = fade;
        }
      }
    } else {
      const roomDim = 1.0 - 0.20 * keyVis;
      sun.intensity = BASE_SUN * roomDim;
      fill.intensity = BASE_FILL * roomDim;
      amb.intensity = BASE_AMB * roomDim;
      hoverSpot.intensity = 36 * keyVis;
      haloMat.opacity = 0.45 * keyVis;
      haloMesh.visible = keyVis > 0.005;
      keyMat.opacity = 0.88 * keyVis;
      keyGlowMat.opacity = 0.22 * keyVis;
      keylineGroup.visible = keyVis > 0.005;
    }

    const eR = cam.elev * Math.PI / 180, aR = cam.azim * Math.PI / 180, hr = cam.dist * Math.cos(eR);
    camera.position.set(cam.lx + Math.sin(aR)*hr, cam.ly + cam.dist*Math.sin(eR), cam.lz + Math.cos(aR)*hr);
    camera.lookAt(cam.lx, cam.ly, cam.lz);
    renderer.render(scene, camera);
  }
  rafId = requestAnimationFrame(animate);

  return function cleanup() {
    cancelAnimationFrame(rafId);
    ac.abort();
    ro.disconnect();
    navOverlay.remove();
    for (const d of disposables) { try { d.dispose?.(); } catch {} }
    scene.clear();
  };
}
