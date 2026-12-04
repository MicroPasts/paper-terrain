/**
 * Paper Terrain — Unified 3D Museum Home Gallery (loaded ONLY on `/` when no ?place= is selected).
 * Supports two live 3D modes via the Finder-style [ Row | Grid ] switcher:
 *   - Row:  Horizontal museum row with softly lit recessed elevator wells, symmetrical 3s first-load build,
 *           snappy ~0.95s return-from-place build, and physical receding-into-floor exit transitions.
 *   - Grid: Overhead aerial 4-across 3D architectural grid with responsive framing, larger readable placards,
 *           and buttery 3D vertical scrolling.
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

export async function mountHomeGallery({
  THREE, renderer, placesList, isLocalServer, viewportEl, canvas,
  floorTex, paperEdgeTex, paperAudio, onEnterPlace,
  isReturn = false, returnPlaceId = '',
}) {
  const SLAB_SIZE = 10.8, EDGE_H = 0.26, Y_TABLE = -EDGE_H - 0.004;
  const STRIDE_X = 13.8;
  const GRID_STRIDE_X = SLAB_SIZE + 1.85;
  const GRID_STRIDE_Z = SLAB_SIZE + 3.65;
  const VIEW_KEY = 'paperTerrain.homeView';
  let viewMode = 'row';
  try { if (localStorage.getItem(VIEW_KEY) === 'grid') viewMode = 'grid'; } catch {}

  const ac = new AbortController();
  const { signal } = ac;

  const scene = new THREE.Scene();
  const G3_BG = 0xB8B5AF;
  scene.background = new THREE.Color(G3_BG);
  scene.fog = new THREE.Fog(G3_BG, 68, 220);

  const disposables = [];
  const track = obj => { disposables.push(obj); return obj; };

  // 1. Row-mode matte G3 Dove Grey studio floor with physical square elevator cutouts under each tile
  const WELL_SIZE = SLAB_SIZE + 0.02;
  const WELL_HALF = WELL_SIZE * 0.5;
  const WELL_DEPTH = 2.05;
  const floorCx = (placesList.length - 1) * STRIDE_X * 0.5;
  const floorW = Math.max(400, placesList.length * STRIDE_X + 260);
  const floorH = 260;

  const floorShape = new THREE.Shape();
  const fx0 = floorCx - floorW * 0.5, fx1 = floorCx + floorW * 0.5;
  const fy0 = -floorH * 0.5, fy1 = floorH * 0.5;
  floorShape.moveTo(fx0, fy0);
  floorShape.lineTo(fx1, fy0);
  floorShape.lineTo(fx1, fy1);
  floorShape.lineTo(fx0, fy1);
  floorShape.closePath();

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
  const rowFloorGeo = track(new THREE.ShapeGeometry(floorShape, 1));
  {
    const uvAttr = rowFloorGeo.attributes.uv;
    const posAttr = rowFloorGeo.attributes.position;
    for (let k = 0; k < posAttr.count; k++) {
      uvAttr.setXY(k, (posAttr.getX(k) - fx0) / floorW, (posAttr.getY(k) - fy0) / floorH);
    }
    uvAttr.needsUpdate = true;
  }
  const floorMat = track(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.92, metalness: 0.0 }));
  const rowFloor = new THREE.Mesh(rowFloorGeo, floorMat);
  rowFloor.rotation.x = -Math.PI / 2;
  rowFloor.position.set(0, Y_TABLE, 0);
  rowFloor.receiveShadow = true;
  scene.add(rowFloor);

  // 2. Solid continuous floor used seamlessly in Grid mode (and behind sealed wells)
  const gridFloorGeo = track(new THREE.PlaneGeometry(420, 420));
  const gridFloor = new THREE.Mesh(gridFloorGeo, floorMat);
  gridFloor.rotation.x = -Math.PI / 2;
  gridFloor.position.set(0, Y_TABLE, 30);
  gridFloor.receiveShadow = true;
  gridFloor.visible = (viewMode === 'grid');
  rowFloor.visible = (viewMode === 'row');
  scene.add(gridFloor);

  // Softly lit architectural recessed elevator wells + seamless floor seal cap for exit transitions
  const wellWallGeoX = track(new THREE.PlaneGeometry(WELL_SIZE, WELL_DEPTH));
  const wellBottomGeo = track(new THREE.PlaneGeometry(WELL_SIZE, WELL_SIZE));
  const wellRimThick = 0.05;
  const wellRimGeoH = track(new THREE.PlaneGeometry(WELL_SIZE + wellRimThick * 2, wellRimThick));
  const wellRimGeoV = track(new THREE.PlaneGeometry(wellRimThick, WELL_SIZE));
  const createElevatorWell = (gx, gz) => {
    const wg = new THREE.Group();
    wg.position.set(gx, Y_TABLE, gz);
    const wallMat = track(new THREE.MeshStandardMaterial({
      color: 0x8F8A82, emissive: 0xFFF2DC, emissiveIntensity: 0.16,
      roughness: 0.92, metalness: 0.0,
    }));
    const botMat = track(new THREE.MeshStandardMaterial({
      color: 0xDCD5C8, emissive: 0xFFF3DE, emissiveIntensity: 0.42,
      roughness: 0.85, metalness: 0.0,
    }));
    const rimMat = track(new THREE.MeshBasicMaterial({
      color: 0xFFF9EE, transparent: true, opacity: 0.38, depthWrite: false,
    }));
    // Flush Dove Grey seal cap that fades in cleanly after a neighbor recedes into its well on exit!
    const capMat = track(new THREE.MeshStandardMaterial({
      color: 0xC6C3BD, roughness: 0.92, metalness: 0.0, transparent: true, opacity: 0.0,
    }));
    const yMid = -WELL_DEPTH * 0.5;
    const wN = new THREE.Mesh(wellWallGeoX, wallMat); wN.position.set(0, yMid, -WELL_HALF); wg.add(wN);
    const wS = new THREE.Mesh(wellWallGeoX, wallMat); wS.position.set(0, yMid,  WELL_HALF); wS.rotation.y = Math.PI; wg.add(wS);
    const wW = new THREE.Mesh(wellWallGeoX, wallMat); wW.position.set(-WELL_HALF, yMid, 0); wW.rotation.y = Math.PI * 0.5; wg.add(wW);
    const wE = new THREE.Mesh(wellWallGeoX, wallMat); wE.position.set( WELL_HALF, yMid, 0); wE.rotation.y = -Math.PI * 0.5; wg.add(wE);
    const bot = new THREE.Mesh(wellBottomGeo, botMat); bot.rotation.x = -Math.PI / 2; bot.position.set(0, -WELL_DEPTH, 0); wg.add(bot);
    const rN = new THREE.Mesh(wellRimGeoH, rimMat); rN.rotation.x = -Math.PI / 2; rN.position.set(0, 0.004, -WELL_HALF); wg.add(rN);
    const rS = new THREE.Mesh(wellRimGeoH, rimMat); rS.rotation.x = -Math.PI / 2; rS.position.set(0, 0.004,  WELL_HALF); wg.add(rS);
    const rW = new THREE.Mesh(wellRimGeoV, rimMat); rW.rotation.x = -Math.PI / 2; rW.position.set(-WELL_HALF, 0.004, 0); wg.add(rW);
    const rE = new THREE.Mesh(wellRimGeoV, rimMat); rE.rotation.x = -Math.PI / 2; rE.position.set( WELL_HALF, 0.004, 0); wg.add(rE);
    const cap = new THREE.Mesh(wellBottomGeo, capMat); cap.rotation.x = -Math.PI / 2; cap.position.set(0, 0.002, 0); cap.receiveShadow = true; cap.visible = false; wg.add(cap);
    wg.visible = (viewMode === 'row');
    scene.add(wg);
    return { group: wg, wallMat, botMat, rimMat, capMat, cap };
  };

  // Hushed museum lighting — exact same normalized sun vector as explorer.html (-13.5, 7.6, 5.2)
  const BASE_SUN = 1.72, BASE_FILL = 0.60, BASE_AMB = 0.24;
  const sunTarget = new THREE.Object3D();
  scene.add(sunTarget);
  const sun = new THREE.DirectionalLight(0xFFF6E6, BASE_SUN);
  sun.position.set(-27.0, 15.2, 10.4);
  sun.target = sunTarget;
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -32; sun.shadow.camera.right = 32; sun.shadow.camera.top = 24; sun.shadow.camera.bottom = -24;
  sun.shadow.bias = 0.0; sun.shadow.normalBias = 0.02; scene.add(sun);
  const fill = new THREE.HemisphereLight(0xFAF4EA, 0x8A7F70, BASE_FILL); scene.add(fill);
  const amb = new THREE.AmbientLight(0xFFF8EE, BASE_AMB); scene.add(amb);

  // Soft warm museum overhead spotlight + loose floor halo on the focused/hovered tile
  const spotTarget = new THREE.Object3D();
  scene.add(spotTarget);
  const hoverSpot = new THREE.SpotLight(0xFFF9EE, 0.0, 56, 0.50, 0.88, 1.15);
  hoverSpot.position.set(0, 14.5, 1.5);
  hoverSpot.target = spotTarget;
  scene.add(hoverSpot);

  const haloCanvas = document.createElement('canvas'); haloCanvas.width = 512; haloCanvas.height = 512;
  const hctx = haloCanvas.getContext('2d');
  const hGrad = hctx.createRadialGradient(256, 256, 48, 256, 256, 256);
  hGrad.addColorStop(0.0, 'rgba(255, 251, 242, 0.30)');
  hGrad.addColorStop(0.46, 'rgba(255, 249, 238, 0.13)');
  hGrad.addColorStop(0.76, 'rgba(255, 248, 236, 0.03)');
  hGrad.addColorStop(1.0, 'rgba(255, 248, 236, 0.0)');
  hctx.fillStyle = hGrad; hctx.fillRect(0, 0, 512, 512);
  const haloTex = track(new THREE.CanvasTexture(haloCanvas)); haloTex.colorSpace = THREE.SRGBColorSpace;
  const haloMat = track(new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending }));
  const haloMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(SLAB_SIZE * 1.9, SLAB_SIZE * 1.9)), haloMat);
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.set(0, Y_TABLE + 0.008, 0);
  haloMesh.renderOrder = 2; haloMesh.visible = true;
  scene.add(haloMesh);

  // Projected white keyline selection rectangle flat on the floor
  const keylineGroup = new THREE.Group();
  const kSize = SLAB_SIZE + 0.86, kThick = 0.085;
  const keyMat = track(new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.0, depthWrite: false }));
  const keyGlowMat = track(new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.0, depthWrite: false }));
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

    const fullTextW = measureTracked(label);
    const cw = Math.max(360, Math.min(1024, Math.ceil(fullTextW + padX * 2)));
    const ch = Math.ceil(padY * 2 + fSz * 1.25);

    c.width = cw; c.height = ch;
    ctx.fillStyle = '#F5F2EC';
    ctx.fillRect(0, 0, cw, ch);
    ctx.fillStyle = 'rgba(120, 112, 100, 0.035)';
    for (let y = 0; y < ch; y += 4) ctx.fillRect(0, y, cw, 1);
    const paperTx = track(new THREE.CanvasTexture(c)); paperTx.colorSpace = THREE.SRGBColorSpace; paperTx.anisotropy = 16;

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

  // Responsive 4-across (or 3/2 on narrow windows) 3D overhead grid coordinates
  const getGridCols = () => {
    const w = viewportEl.clientWidth || 1280;
    return w < 700 ? 2 : (w < 1040 ? 3 : 4);
  };
  const getGridPos = idx => {
    const cols = getGridCols();
    const col = idx % cols, row = Math.floor(idx / cols);
    return {
      x: (col - (cols - 1) * 0.5) * GRID_STRIDE_X,
      z: row * GRID_STRIDE_Z,
    };
  };

  async function loadTilePreview(p, idx) {
    const rowX = idx * STRIDE_X, rowZ = 0;
    const gp = getGridPos(idx);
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
      const tilesRes = await Promise.all([0,1,2].flatMap(dy => [0,1,2].map(dx =>
        fetch(assetUrl(`terrarium_${dx}_${dy}.png`)).then(r => r.blob()).then(b => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })).then(im => ({ dx, dy, im })).catch(() => ({ dx, dy, im: null }))
      )));
      for (const { dx, dy, im } of tilesRes) if (im) tctx.drawImage(im, dx * 256, dy * 256, 256, 256);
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

    const well = createElevatorWell(rowX, rowZ);
    const tileGroup = new THREE.Group();
    const initX = viewMode === 'grid' ? gp.x : rowX;
    const initZ = viewMode === 'grid' ? gp.z : rowZ;
    tileGroup.position.set(initX, 0, initZ);

    const dropY = Math.min(WELL_DEPTH - 0.12, MAX_ELEV + EDGE_H + 0.18);
    const slabGroup = new THREE.Group();
    const isReturnTarget = isReturn && returnPlaceId && p.id === returnPlaceId;
    slabGroup.position.set(0, isReturnTarget ? 0 : -dropY, 0);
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
    sign.group.position.set(0, 0, viewMode === 'grid' ? SLAB_SIZE * 0.5 + 1.48 : SLAB_SIZE * 0.5 + 1.05);
    sign.group.scale.setScalar(viewMode === 'grid' ? 1.46 : 1.0);
    if (isReturnTarget) sign.textMat.opacity = 1.0;
    sign.mesh.userData.tileIdx = idx;
    tileGroup.add(sign.group);

    scene.add(tileGroup);
    return {
      idx, id: p.id, title: story.title || p.title,
      lat: story.lat ?? meta.lat ?? 42.4604, lon: story.lon ?? meta.lon ?? -71.3489,
      rowX, rowZ, gx: initX, gz: initZ,
      group: tileGroup, slabGroup, dropY, well, isReturnTarget,
      hitMeshes: [topMesh, sideMesh, sign.mesh], topMat, sideMat, sign,
    };
  }

  const tiles = await Promise.all(placesList.map((p, idx) => loadTilePreview(p, idx)));
  if (paperAudio?.playHomeNote && !isReturn) paperAudio.playHomeNote();

  // Subtle Left / Right Row Carets + Counter + Whisper-thin Grid Scroll Indicator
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
      .grid-scroll-track { position: absolute; top: 76px; bottom: 28px; right: 12px; width: 4px; border-radius: 99px; background: rgba(24,22,20,0.08); z-index: 26; pointer-events: none; opacity: 0; transition: opacity 0.2s; }
      .grid-scroll-track.show { opacity: 1; }
      .grid-scroll-thumb { position: absolute; left: 0; right: 0; border-radius: 99px; background: rgba(24,22,20,0.34); min-height: 28px; }
    </style>
    <button id="rowPrev" class="row-caret left" title="Previous location (←)">
      <svg class="ico" viewBox="0 0 24 24"><path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z"/></svg>
    </button>
    <button id="rowNext" class="row-caret right" title="Next location (→)">
      <svg class="ico" viewBox="0 0 24 24"><path d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/></svg>
    </button>
    <div id="rowCounter" class="row-counter">01 / ${String(tiles.length).padStart(2, '0')}</div>
    <div id="gridScrollTrack" class="grid-scroll-track"><div id="gridScrollThumb" class="grid-scroll-thumb"></div></div>
  `;
  viewportEl.appendChild(navOverlay);

  const getBaseDist = () => {
    const aspect = Math.max(0.75, viewportEl.clientWidth / Math.max(1, viewportEl.clientHeight));
    return 29.5 * Math.max(1.0, 1.38 / aspect);
  };

  const camera = new THREE.PerspectiveCamera(33.5, viewportEl.clientWidth / viewportEl.clientHeight, 0.2, 420);

  function getGridMetrics() {
    const cols = getGridCols();
    const numRows = Math.max(1, Math.ceil(tiles.length / cols));
    const aspect = Math.max(0.65, viewportEl.clientWidth / Math.max(1, viewportEl.clientHeight));
    const fovV = camera.fov * Math.PI / 180;
    const fovH = 2 * Math.atan(Math.tan(fovV * 0.5) * aspect);
    const totalW = cols * GRID_STRIDE_X;
    const dist = Math.max(36.0, (totalW * 0.55) / Math.tan(fovH * 0.5));
    const visZ = 2 * dist * Math.tan(fovV * 0.5);
    const topEdge = -SLAB_SIZE * 0.5 - 3.4; // breathing room under top-left breadcrumb
    const botEdge = (numRows - 1) * GRID_STRIDE_Z + SLAB_SIZE * 0.5 + 4.4;
    const spanZ = botEdge - topEdge;
    let minZ, maxZ;
    if (spanZ <= visZ) {
      minZ = maxZ = (topEdge + botEdge) * 0.5;
    } else {
      minZ = topEdge + visZ * 0.5;
      maxZ = botEdge - visZ * 0.5;
    }
    return { cols, numRows, dist, visZ, spanZ, minZ, maxZ };
  }

  let rowIdx = isReturn && returnPlaceId ? Math.max(0, tiles.findIndex(t => t.id === returnPlaceId)) : 0;
  let hoveredIdx = -1;
  const BASE_ELEV = 68.0;
  const INTRO_DUR = isReturn ? 0.92 : (viewMode === 'grid' ? 1.85 : 3.0);
  const RISE_DUR = isReturn ? 0.62 : 1.20;

  let gridScrollTgt = getGridMetrics().minZ;
  if (isReturn && viewMode === 'grid') {
    const gm = getGridMetrics();
    const gp = getGridPos(rowIdx);
    gridScrollTgt = clamp(gp.z, gm.minZ, gm.maxZ);
  }

  // Strictly symmetrical intro camera (azim = 0 always — zero skewed tilt!)
  const startTile = tiles[rowIdx] || tiles[0];
  const gm0 = getGridMetrics();
  const introStart = viewMode === 'grid'
    ? (isReturn
        ? { lx: startTile.gx, ly: 0.05, lz: startTile.gz, dist: 19.0, elev: 52.0, azim: 0.0 }
        : { lx: 0, ly: 0.0, lz: gridScrollTgt - 1.5, dist: gm0.dist * 1.12, elev: 89.4, azim: 0.0 })
    : (isReturn
        ? { lx: startTile.rowX, ly: 0.05, lz: 0.0, dist: 16.5, elev: 48.0, azim: 0.0 }
        : { lx: startTile.rowX + STRIDE_X * 1.35, ly: 0.08, lz: 1.8, dist: getBaseDist() * 1.88, elev: 54.0, azim: 0.0 });

  const cam = { ...introStart };
  const tgt = viewMode === 'grid'
    ? { lx: 0, ly: 0.0, lz: gridScrollTgt, dist: gm0.dist, elev: 89.4, azim: 0.0 }
    : { lx: startTile.rowX, ly: 0.08, lz: 0.45, dist: getBaseDist(), elev: BASE_ELEV, azim: 0.0 };

  let entering = false, enterT = 0, enterTile = null, keyVis = isReturn ? 1.0 : 0.0, userStepped = false;
  const keyPos = { x: startTile.gx, z: startTile.gz };
  keylineGroup.position.set(keyPos.x, Y_TABLE + 0.014, keyPos.z);
  haloMesh.position.set(keyPos.x, Y_TABLE + 0.008, keyPos.z);

  const homeRowBtn = document.getElementById('homeRowBtn');
  const homeGridBtn = document.getElementById('homeGridBtn');

  function syncModeChrome() {
    const isGrid = viewMode === 'grid';
    homeRowBtn?.classList.toggle('active', !isGrid);
    homeGridBtn?.classList.toggle('active', isGrid);
    const pBtn = document.getElementById('rowPrev');
    const nBtn = document.getElementById('rowNext');
    const cnt = document.getElementById('rowCounter');
    if (pBtn) pBtn.style.display = isGrid ? 'none' : 'flex';
    if (nBtn) nBtn.style.display = isGrid ? 'none' : 'flex';
    if (cnt) cnt.style.display = isGrid ? 'none' : 'block';
    if (pBtn) pBtn.classList.toggle('off', rowIdx <= 0);
    if (nBtn) nBtn.classList.toggle('off', rowIdx >= tiles.length - 1);
    if (cnt) cnt.textContent = `${String(rowIdx + 1).padStart(2, '0')} / ${String(tiles.length).padStart(2, '0')}`;
  }

  function updateCameraTarget() {
    if (entering) return;
    if (viewMode === 'grid') {
      const gm = getGridMetrics();
      gridScrollTgt = clamp(gridScrollTgt, gm.minZ, gm.maxZ);
      tgt.lx = 0; tgt.ly = 0.0; tgt.lz = gridScrollTgt;
      tgt.dist = gm.dist; tgt.elev = 89.4; tgt.azim = 0.0;
    } else {
      tgt.lx = tiles[rowIdx]?.rowX || 0;
      tgt.ly = 0.08; tgt.lz = 0.45;
      tgt.dist = getBaseDist(); tgt.elev = BASE_ELEV; tgt.azim = 0.0;
    }
  }

  function setHomeViewMode(nextMode) {
    if (entering || nextMode === viewMode) return;
    userStepped = true;
    viewMode = nextMode;
    try { localStorage.setItem(VIEW_KEY, viewMode); } catch {}
    hoveredIdx = -1;
    const isGrid = viewMode === 'grid';
    gridFloor.visible = isGrid;
    rowFloor.visible = !isGrid;
    for (const t of tiles) t.well.group.visible = !isGrid;
    if (isGrid) {
      const gm = getGridMetrics();
      const gp = getGridPos(rowIdx);
      gridScrollTgt = clamp(gp.z, gm.minZ, gm.maxZ);
    }
    syncModeChrome();
    updateCameraTarget();
    if (paperAudio?.playHoverGlow) paperAudio.playHoverGlow(isGrid ? 1 : -1);
  }
  if (homeRowBtn) homeRowBtn.onclick = () => setHomeViewMode('row');
  if (homeGridBtn) homeGridBtn.onclick = () => setHomeViewMode('grid');
  syncModeChrome();

  function stepRow(delta) {
    if (entering || !tiles.length || viewMode !== 'row') return;
    const next = clamp(rowIdx + delta, 0, tiles.length - 1);
    if (next === rowIdx) return;
    userStepped = true;
    rowIdx = next;
    syncModeChrome();
    updateCameraTarget();
    if (paperAudio?.playHoverGlow) paperAudio.playHoverGlow(delta);
  }

  function enterPlace(idx) {
    if (entering || idx < 0 || !tiles[idx]) return;
    entering = true; enterT = 0; enterTile = tiles[idx]; rowIdx = idx;
    navOverlay.style.opacity = '0'; navOverlay.style.pointerEvents = 'none';
    const ex = enterTile.group.position.x, ez = enterTile.group.position.z;
    tgt.lx = ex; tgt.lz = ez; tgt.ly = 0.05;
    tgt.dist = 16.453; tgt.elev = 48.0; tgt.azim = 0.0;
    if (paperAudio) {
      if (paperAudio.playPlaceCue) paperAudio.playPlaceCue(enterTile.lat, enterTile.lon, true);
      else paperAudio.playCaptionTyping(enterTile.title, idx);
    }
    if (onEnterPlace) {
      const getHandoffCam = () => {
        const s = 12.8 / SLAB_SIZE;
        return {
          lx: (cam.lx - ex) * s,
          lz: (cam.lz - ez) * s,
          ly: cam.ly,
          dist: cam.dist * s,
          elev: cam.elev,
          azim: cam.azim,
        };
      };
      onEnterPlace(enterTile.id, 660, getHandoffCam);
    } else {
      setTimeout(() => {
        const next = new URL(window.location.href);
        next.searchParams.set('place', enterTile.id);
        window.location.href = next.toString();
      }, 660);
    }
  }

  document.getElementById('rowPrev').addEventListener('click', e => { e.stopPropagation(); stepRow(-1); }, { signal });
  document.getElementById('rowNext').addEventListener('click', e => { e.stopPropagation(); stepRow(1); }, { signal });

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
    hoveredIdx = hits.length ? hits[0].object.userData.tileIdx : -1;
  }, { signal });
  canvas.addEventListener('mouseleave', () => {
    if (!entering) { canvas.style.cursor = 'default'; hoveredIdx = -1; }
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
    if (viewMode === 'grid') {
      userStepped = true;
      const gm = getGridMetrics();
      const worldPerPx = gm.visZ / Math.max(1, viewportEl.clientHeight);
      gridScrollTgt = clamp(gridScrollTgt + e.deltaY * worldPerPx * 1.15, gm.minZ, gm.maxZ);
      tgt.lz = gridScrollTgt;
      return;
    }
    const now = performance.now();
    if (now - wheelLock < 240) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(d) > 12) { wheelLock = now; stepRow(d > 0 ? 1 : -1); }
  }, { passive: false, signal });

  window.addEventListener('keydown', e => {
    if (entering) return;
    if (viewMode === 'grid') {
      const gm = getGridMetrics();
      if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); userStepped = true; gridScrollTgt = clamp(gridScrollTgt + GRID_STRIDE_Z, gm.minZ, gm.maxZ); tgt.lz = gridScrollTgt; }
      else if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); userStepped = true; gridScrollTgt = clamp(gridScrollTgt - GRID_STRIDE_Z, gm.minZ, gm.maxZ); tgt.lz = gridScrollTgt; }
      return;
    }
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
  const easeDrift = x => 1 - Math.pow(1 - clamp01(x), 3.0);
  const easeRise = x => 1 - Math.pow(1 - clamp01(x), 3.2);

  function animate(now) {
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    introElapsed += dt;

    const inIntro = !entering && !userStepped && introElapsed < INTRO_DUR;
    const introU = clamp01(introElapsed / INTRO_DUR);
    const isGrid = viewMode === 'grid';
    const kLayout = 1 - Math.exp(-8.5 * dt);

    // 1. Tile layout morphing (Row <-> 4-across Grid) & elevator rise / receding exit
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      const gp = getGridPos(i);
      const tx = isGrid ? gp.x : t.rowX;
      const tz = isGrid ? gp.z : t.rowZ;
      t.group.position.x = lerp(t.group.position.x, tx, kLayout);
      t.group.position.z = lerp(t.group.position.z, tz, kLayout);
      t.gx = t.group.position.x; t.gz = t.group.position.z;

      const targetCardScale = isGrid ? 1.46 : 1.0;
      const targetCardZ = isGrid ? SLAB_SIZE * 0.5 + 1.48 : SLAB_SIZE * 0.5 + 1.05;
      t.sign.group.scale.setScalar(lerp(t.sign.group.scale.x, targetCardScale, kLayout));
      t.sign.group.position.z = lerp(t.sign.group.position.z, targetCardZ, kLayout);

      if (!entering) {
        if (t.isReturnTarget) {
          t.slabGroup.position.y = 0;
          t.well.botMat.emissiveIntensity = 0;
          t.well.wallMat.emissiveIntensity = 0;
          t.well.rimMat.opacity = 0;
          t.sign.textMat.opacity = 1.0;
        } else {
          const tStart = isReturn ? 0.04 : (0.04 + i * 0.12);
          const rawP = userStepped ? 1.0 : clamp01((introElapsed - tStart) / RISE_DUR);
          const lift = easeRise(rawP);
          t.slabGroup.position.y = lerp(-t.dropY, 0, lift);
          const glow = 1.0 - smoothstep(0.55, 1.0, rawP);
          t.well.botMat.emissiveIntensity = 0.42 * glow;
          t.well.wallMat.emissiveIntensity = 0.16 * glow;
          t.well.rimMat.opacity = 0.38 * glow;
          const textP = userStepped ? 1.0 : smoothstep(tStart + RISE_DUR * 0.35, tStart + RISE_DUR + 0.45, introElapsed);
          t.sign.textMat.opacity = textP;
        }
        t.sign.group.visible = true;
      }
    }

    // 2. Symmetrical camera motion (first-load 3.0s drift, snappy 0.92s return, or responsive Row/Grid tracking)
    if (inIntro) {
      const u = easeDrift(introU);
      cam.lx = lerp(introStart.lx, tgt.lx, u);
      cam.ly = lerp(introStart.ly, tgt.ly, u);
      cam.lz = lerp(introStart.lz, tgt.lz, u);
      cam.dist = lerp(introStart.dist, tgt.dist, u);
      cam.elev = lerp(introStart.elev, tgt.elev, u);
      cam.azim = 0.0;
    } else {
      const damp = entering ? 6.4 : (isGrid ? 8.0 : 5.8);
      const k = 1 - Math.exp(-damp * dt);
      cam.lx = lerp(cam.lx, tgt.lx, k); cam.lz = lerp(cam.lz, tgt.lz, k); cam.ly = lerp(cam.ly, tgt.ly, k);
      cam.dist = lerp(cam.dist, tgt.dist, k); cam.elev = lerp(cam.elev, tgt.elev, k); cam.azim = lerp(cam.azim, tgt.azim, k);
    }

    // Keep crisp shadow frustum covering either the focused Row tiles or the full 4-across Grid!
    const shHalf = isGrid ? 42 : 30;
    if (sun.shadow.camera.right !== shHalf) {
      sun.shadow.camera.left = -shHalf; sun.shadow.camera.right = shHalf;
      sun.shadow.camera.top = shHalf; sun.shadow.camera.bottom = -shHalf;
      sun.shadow.camera.updateProjectionMatrix();
    }
    sun.position.set(cam.lx - 27.0, 15.2, cam.lz + 10.4);
    sunTarget.position.set(cam.lx, 0, cam.lz);

    // Update subtle vertical scroll indicator in Grid mode
    const trackEl = document.getElementById('gridScrollTrack');
    const thumbEl = document.getElementById('gridScrollThumb');
    if (trackEl && thumbEl) {
      const gm = getGridMetrics();
      const scrollable = isGrid && !entering && (gm.maxZ - gm.minZ > 0.5);
      trackEl.classList.toggle('show', scrollable);
      if (scrollable) {
        const frac = clamp01((cam.lz - gm.minZ) / Math.max(1e-4, gm.maxZ - gm.minZ));
        const thumbPct = clamp((gm.visZ / Math.max(1, gm.spanZ)) * 100, 14, 75);
        thumbEl.style.height = `${thumbPct}%`;
        thumbEl.style.top = `${frac * (100 - thumbPct)}%`;
      }
    }

    // Keyline + spotlight: locked to centered tile in Row mode, or follows hovered tile cleanly in Grid mode!
    if (!entering) {
      navOverlay.style.opacity = String((userStepped || isReturn || introU >= 0.72) ? 1 : 0);
    }
    const focusIdx = isGrid ? hoveredIdx : rowIdx;
    const sel = focusIdx >= 0 ? tiles[focusIdx] : null;
    const targetKeyVis = entering ? 0.0 : (sel ? (userStepped || isReturn ? 1.0 : smoothstep(0.65, 0.96, introU)) : 0.0);
    keyVis = lerp(keyVis, targetKeyVis, 1 - Math.exp(-10.0 * dt));
    if (sel) {
      const kp = 1 - Math.exp(-12.0 * dt);
      keyPos.x = lerp(keyPos.x, sel.gx, kp);
      keyPos.z = lerp(keyPos.z, sel.gz, kp);
      keylineGroup.position.set(keyPos.x, Y_TABLE + 0.014, keyPos.z);
      haloMesh.position.set(keyPos.x, Y_TABLE + 0.008, keyPos.z);
      hoverSpot.position.set(keyPos.x - 1.5, 14.5, keyPos.z + 1.5);
      spotTarget.position.set(keyPos.x, 0, keyPos.z);
    }

    // 3. Entering a place: neighboring tiles smoothly recede back down into the floor and seal flush!
    if (entering) {
      enterElapsed += dt;
      enterT = Math.min(1, enterT + dt / 0.52);
      const fade = 1.0 - smoothstep(0, 1, enterT);
      const signFade = 1.0 - smoothstep(0, 0.16, enterElapsed);
      const recedeP = easeRise(smoothstep(0.0, 0.78, enterT));
      const sealP = smoothstep(0.45, 0.95, enterT);

      keyMat.opacity = 0.88 * fade * keyVis;
      keyGlowMat.opacity = 0.22 * fade * keyVis;
      keylineGroup.visible = keyMat.opacity > 0.005;
      haloMat.opacity = 0.45 * fade * keyVis;
      haloMesh.visible = haloMat.opacity > 0.005;
      hoverSpot.intensity = 34 * fade * keyVis;
      sun.intensity = lerp(BASE_SUN, 2.20, 1 - fade);
      fill.intensity = lerp(BASE_FILL, 0.72, 1 - fade);
      amb.intensity = lerp(BASE_AMB, 0.28, 1 - fade);

      for (const t of tiles) {
        t.sign.topMat.opacity = signFade;
        t.sign.edgeMat.opacity = signFade;
        t.sign.textMat.opacity = signFade;
        t.sign.group.visible = signFade > 0.005;
        if (t !== enterTile) {
          t.slabGroup.position.y = lerp(0, -t.dropY, recedeP);
          if (!isGrid) {
            t.well.cap.visible = true;
            t.well.capMat.opacity = sealP;
            t.well.botMat.emissiveIntensity = 0;
            t.well.wallMat.emissiveIntensity = 0;
            t.well.rimMat.opacity = 0;
          } else {
            // In solid-floor Grid mode, receding tiles softly sink & fade cleanly below the floor
            t.topMat.opacity = 1.0 - smoothstep(0.35, 0.92, enterT);
            t.sideMat.opacity = t.topMat.opacity;
          }
        }
      }
    } else {
      const roomDim = isGrid ? 1.0 : (1.0 - 0.18 * keyVis);
      sun.intensity = BASE_SUN * roomDim;
      fill.intensity = BASE_FILL * roomDim;
      amb.intensity = BASE_AMB * roomDim;
      hoverSpot.intensity = (isGrid ? 24 : 34) * keyVis;
      haloMat.opacity = (isGrid ? 0.30 : 0.45) * keyVis;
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
    if (homeRowBtn) homeRowBtn.onclick = null;
    if (homeGridBtn) homeGridBtn.onclick = null;
    for (const d of disposables) { try { d.dispose?.(); } catch {} }
    scene.clear();
  };
}
