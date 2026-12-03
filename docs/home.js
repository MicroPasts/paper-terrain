/**
 * Paper Terrain — 3D Museum Gallery Home Screen (loaded ONLY on `/` when no ?place= is selected).
 * Displays all curated places as lightweight sculpted 3D tiles in a 3x2 gallery grid on the exact same
 * matte G3 Dove Grey museum studio floor, each with a closed sculpted paper-stack skirt (zero shadow gap!),
 * a borderless 3D smoked-glass title sign, hushed museum lighting with a loose warm overhead spotlight halo
 * on hover/arrow selection, a projected white floor keyline, subtle camera parallax, and a zero-flash SPA handoff.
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
  const COLS = Math.min(3, placesList.length);
  const ROWS = Math.ceil(placesList.length / COLS);
  const STRIDE_X = 14.2, STRIDE_Z = 14.2;
  const ac = new AbortController();
  const { signal } = ac;

  const scene = new THREE.Scene();
  const G3_BG = 0xB8B5AF;
  scene.background = new THREE.Color(G3_BG);
  scene.fog = new THREE.Fog(G3_BG, 58, 165);

  const disposables = [];
  const track = obj => { disposables.push(obj); return obj; };

  // Clean matte G3 Dove Grey studio floor (matches single-place explorer 1:1 with crisp contact shadows)
  const floorGeo = track(new THREE.PlaneGeometry(280, 280));
  const floorMat = track(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.92, metalness: 0.0 }));
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.y = Y_TABLE; floor.receiveShadow = true;
  scene.add(floor);

  // Slightly dimmer, hushed museum lighting (zero shadow-gap bias/normalBias matching explorer.html!)
  const BASE_SUN = 1.68, BASE_FILL = 0.58, BASE_AMB = 0.23;
  const sun = new THREE.DirectionalLight(0xFFF6E6, BASE_SUN);
  sun.position.set(-22, 14, 10); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -28; sun.shadow.camera.right = 28; sun.shadow.camera.top = 24; sun.shadow.camera.bottom = -24;
  sun.shadow.bias = 0.0; sun.shadow.normalBias = 0.02; scene.add(sun);
  const fill = new THREE.HemisphereLight(0xFAF4EA, 0x8A7F70, BASE_FILL); scene.add(fill);
  const amb = new THREE.AmbientLight(0xFFF8EE, BASE_AMB); scene.add(amb);

  // Loose warm museum overhead spotlight that follows the hovered/selected tile
  const spotTarget = new THREE.Object3D();
  scene.add(spotTarget);
  const hoverSpot = new THREE.SpotLight(0xFFF9EE, 0.0, 48, 0.52, 0.88, 1.15);
  hoverSpot.position.set(0, 14.5, 1.5);
  hoverSpot.target = spotTarget;
  scene.add(hoverSpot);

  // Soft loose radial light-pool halo on the floor around the hovered tile
  const haloCanvas = document.createElement('canvas'); haloCanvas.width = 512; haloCanvas.height = 512;
  const hctx = haloCanvas.getContext('2d');
  const hGrad = hctx.createRadialGradient(256, 256, 48, 256, 256, 256);
  hGrad.addColorStop(0.0, 'rgba(255, 251, 242, 0.34)');
  hGrad.addColorStop(0.46, 'rgba(255, 249, 238, 0.16)');
  hGrad.addColorStop(0.76, 'rgba(255, 248, 236, 0.04)');
  hGrad.addColorStop(1.0, 'rgba(255, 248, 236, 0.0)');
  hctx.fillStyle = hGrad; hctx.fillRect(0, 0, 512, 512);
  const haloTex = track(new THREE.CanvasTexture(haloCanvas)); haloTex.colorSpace = THREE.SRGBColorSpace;
  const haloMat = track(new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending }));
  const haloMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(SLAB_SIZE * 2.05, SLAB_SIZE * 2.05)), haloMat);
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.set(0, Y_TABLE + 0.008, 0);
  haloMesh.renderOrder = 2;
  haloMesh.visible = false;
  scene.add(haloMesh);

  // Projected white keyline selection rectangle flat on the floor (hidden until hover or arrow key!)
  const keylineGroup = new THREE.Group();
  const kSize = SLAB_SIZE + 0.95, kThick = 0.085;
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
  keylineGroup.visible = false;
  scene.add(keylineGroup);

  // Ethereal translucent smoked-glass floating label (soft rim sheen, diffused drop shadow, staggered typewriter reveal!)
  function createPlaceSign(title) {
    const g = new THREE.Group();
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    const fSz = 44, padX = 34, padY = 19, shPad = 36;
    ctx.font = `500 ${fSz}px GS, sans-serif`;
    const bw = Math.min(1100, Math.ceil(ctx.measureText(title).width + padX * 2));
    const bh = Math.ceil(padY * 2 + fSz * 1.28);
    const cw = bw + shPad * 2, ch = bh + shPad * 2;
    c.width = cw; c.height = ch;

    const tx = track(new THREE.CanvasTexture(c)); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 16;
    let lastChars = -1;

    function drawTyped(nChars) {
      if (nChars === lastChars) return;
      lastChars = nChars;
      ctx.clearRect(0, 0, cw, ch);
      if (nChars <= 0) { tx.needsUpdate = true; return; }

      const r = 10, x0 = shPad, y0 = shPad;
      const tracePill = () => {
        ctx.beginPath();
        ctx.moveTo(x0 + r, y0); ctx.lineTo(x0 + bw - r, y0); ctx.quadraticCurveTo(x0 + bw, y0, x0 + bw, y0 + r);
        ctx.lineTo(x0 + bw, y0 + bh - r); ctx.quadraticCurveTo(x0 + bw, y0 + bh, x0 + bw - r, y0 + bh);
        ctx.lineTo(x0 + r, y0 + bh); ctx.quadraticCurveTo(x0, y0 + bh, x0, y0 + bh - r);
        ctx.lineTo(x0, y0 + r); ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
        ctx.closePath();
      };

      // Soft floating drop shadow + lighter ethereal smoked-glass fill
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 9;
      const grad = ctx.createLinearGradient(x0, y0, x0, y0 + bh);
      grad.addColorStop(0.0, 'rgba(22, 21, 20, 0.36)');
      grad.addColorStop(1.0, 'rgba(14, 14, 16, 0.46)');
      ctx.fillStyle = grad;
      tracePill(); ctx.fill();
      ctx.restore();

      // Whisper-thin frosted glass rim sheen
      ctx.save();
      const rimGrad = ctx.createLinearGradient(x0, y0, x0, y0 + bh);
      rimGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.30)');
      rimGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.08)');
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = 1.6;
      tracePill(); ctx.stroke();
      ctx.restore();

      // Crisp left-aligned typed text inside fixed-width glass plaque (zero horizontal jitter!)
      const sub = title.slice(0, nChars);
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 1;
      ctx.font = `500 ${fSz}px GS, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255,255,255,0.97)';
      ctx.fillText(sub, x0 + padX, ch * 0.5);
      ctx.restore();
      tx.needsUpdate = true;
    }

    drawTyped(0);
    const pxToW = 0.0094;
    const panelMat = track(new THREE.MeshBasicMaterial({ map: tx, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false }));
    const panel = new THREE.Mesh(track(new THREE.PlaneGeometry(cw * pxToW, ch * pxToW)), panelMat);
    panel.rotation.x = -(Math.PI / 2 - 0.30);
    panel.position.set(0, 1.05, 0);
    panel.renderOrder = 5;
    g.add(panel);
    return { group: g, panel, panelMat, title, drawTyped, sfxFired: false };
  }

  async function loadTilePreview(p, idx) {
    const col = idx % COLS, row = Math.floor(idx / COLS);
    const gx = (col - (COLS - 1) * 0.5) * STRIDE_X;
    const gz = (row - (ROWS - 1) * 0.5) * STRIDE_Z;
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

    const GRID = 48;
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

    const tileGroup = new THREE.Group();
    tileGroup.position.set(gx, 0, gz);

    const topMat = track(new THREE.MeshStandardMaterial({ map: mapTex, roughness: 0.88, transparent: true, opacity: 1.0 }));
    const topMesh = new THREE.Mesh(slabGeo, topMat);
    topMesh.castShadow = true; topMesh.receiveShadow = true;
    topMesh.userData.tileIdx = idx;
    tileGroup.add(topMesh);

    // Closed sculpted 18-sheet archival paper-stack skirt (connects raised terrain edges seamlessly down to Y_TABLE!)
    const skirtGeo = track(buildSkirtGeo(slabGeo, GRID, Y_TABLE, EDGE_H, THREE));
    const sideMat = track(new THREE.MeshStandardMaterial({ map: paperEdgeTex, roughness: 0.88, transparent: true, opacity: 1.0 }));
    const sideMesh = new THREE.Mesh(skirtGeo, sideMat);
    sideMesh.castShadow = true; sideMesh.receiveShadow = true;
    sideMesh.userData.tileIdx = idx;
    tileGroup.add(sideMesh);

    const sign = createPlaceSign(story.title || p.title || p.id);
    sign.group.position.set(0, MAX_ELEV * 0.45 + 0.1, 0);
    tileGroup.add(sign.group);

    scene.add(tileGroup);
    return {
      idx, id: p.id, title: story.title || p.title,
      lat: story.lat ?? meta.lat ?? 42.4604, lon: story.lon ?? meta.lon ?? -71.3489,
      gx, gz, group: tileGroup, hitMeshes: [topMesh, sideMesh], topMat, sideMat, sign,
    };
  }

  const tiles = await Promise.all(placesList.map((p, idx) => loadTilePreview(p, idx)));

  // Randomize the staggered intro typing order on every Home visit so the little wooden notes never repeat verbatim!
  const introOrder = tiles.map((_, i) => i);
  for (let i = introOrder.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [introOrder[i], introOrder[j]] = [introOrder[j], introOrder[i]];
  }
  introOrder.forEach((tileIdx, pos) => {
    tiles[tileIdx].introStart = 0.08 + pos * 0.095 + Math.random() * 0.025;
  });

  // Scalable near-aerial camera (~74 deg — just off pure overhead!) so any grid size reads cleanly without 3D orbit friction
  const getBaseDist = () => {
    const aspect = Math.max(0.65, viewportEl.clientWidth / Math.max(1, viewportEl.clientHeight));
    const gridW = COLS * STRIDE_X, gridH = ROWS * STRIDE_Z;
    const fovRad = 33.5 * Math.PI / 180;
    const needH = (gridH * 1.18) / (2 * Math.tan(fovRad * 0.5));
    const needW = (gridW * 1.14) / (2 * Math.tan(fovRad * 0.5) * aspect);
    return Math.max(54.0, needH, needW);
  };
  const BASE_CAM = { lx: 0, ly: 0.1, lz: 0.0, dist: getBaseDist(), elev: 74.0, azim: 0.0 };
  const camera = new THREE.PerspectiveCamera(33.5, viewportEl.clientWidth / viewportEl.clientHeight, 0.2, 280);
  const cam = { ...BASE_CAM };
  const tgt = { ...BASE_CAM };

  let activeIdx = -1, keyMode = false, entering = false, enterT = 0, enterTile = null, keyVis = 0;
  const keyPos = { x: 0, z: 0 };

  function updateCameraTarget() {
    if (entering) return;
    const baseDist = getBaseDist();
    if (activeIdx >= 0 && tiles[activeIdx]) {
      const sel = tiles[activeIdx];
      tgt.lx = sel.gx * 0.12;
      tgt.lz = BASE_CAM.lz + sel.gz * 0.10;
      tgt.dist = baseDist - 1.2;
      tgt.elev = BASE_CAM.elev;
    } else {
      tgt.lx = BASE_CAM.lx;
      tgt.lz = BASE_CAM.lz;
      tgt.dist = baseDist;
      tgt.elev = BASE_CAM.elev;
    }
  }

  function setActive(idx, playTick = false) {
    if (entering || !tiles.length) return;
    if (idx < 0) {
      activeIdx = -1;
      updateCameraTarget();
      return;
    }
    const next = clamp(idx, 0, tiles.length - 1);
    if (next === activeIdx) return;
    const wasHidden = (activeIdx < 0 || keyVis < 0.06);
    activeIdx = next;
    if (wasHidden && tiles[activeIdx]) {
      keyPos.x = tiles[activeIdx].gx;
      keyPos.z = tiles[activeIdx].gz;
      keylineGroup.position.set(keyPos.x, Y_TABLE + 0.014, keyPos.z);
    }
    updateCameraTarget();
    if (playTick && paperAudio && tiles[activeIdx]) {
      const sel = tiles[activeIdx];
      if (paperAudio.playPlaceCue) paperAudio.playPlaceCue(sel.lat, sel.lon, false);
      else paperAudio.playCaptionTyping('·', activeIdx);
    }
  }

  function enterPlace(idx) {
    if (entering || idx < 0 || !tiles[idx]) return;
    entering = true; enterT = 0; enterTile = tiles[idx];
    tgt.lx = enterTile.gx; tgt.lz = enterTile.gz; tgt.ly = 0.05;
    tgt.dist = 16.453; tgt.elev = 48.0; tgt.azim = 0.0;
    if (paperAudio) {
      if (paperAudio.playPlaceCue) paperAudio.playPlaceCue(enterTile.lat, enterTile.lon, true);
      else paperAudio.playCaptionTyping(enterTile.title, idx);
    }
    if (onEnterPlace) {
      onEnterPlace(enterTile.id, 620);
    } else {
      setTimeout(() => {
        const next = new URL(window.location.href);
        next.searchParams.set('place', enterTile.id);
        window.location.href = next.toString();
      }, 620);
    }
  }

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
    if (hits.length) {
      keyMode = false;
      canvas.style.cursor = 'pointer';
      setActive(hits[0].object.userData.tileIdx, false);
    } else {
      canvas.style.cursor = 'default';
      if (!keyMode) setActive(-1, false);
    }
  }, { signal });
  canvas.addEventListener('mouseleave', () => {
    if (!entering && !keyMode) { canvas.style.cursor = 'default'; setActive(-1, false); }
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

  window.addEventListener('keydown', e => {
    if (entering) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); keyMode = true; setActive(activeIdx < 0 ? 0 : (activeIdx + 1) % tiles.length, true); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); keyMode = true; setActive(activeIdx < 0 ? tiles.length - 1 : (activeIdx - 1 + tiles.length) % tiles.length, true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); keyMode = true; setActive(activeIdx < 0 ? 0 : Math.min(tiles.length - 1, activeIdx + COLS), true); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); keyMode = true; setActive(activeIdx < 0 ? 0 : Math.max(0, activeIdx - COLS), true); }
    else if ((e.key === 'Enter' || e.code === 'Space') && activeIdx >= 0) { e.preventDefault(); enterPlace(activeIdx); }
    else if (e.key === 'Escape' && activeIdx >= 0) { keyMode = false; setActive(-1, false); }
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
  function animate(now) {
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    introElapsed += dt;
    const k = 1 - Math.exp(-(entering ? 6.2 : 5.2) * dt);
    cam.lx = lerp(cam.lx, tgt.lx, k); cam.lz = lerp(cam.lz, tgt.lz, k); cam.ly = lerp(cam.ly, tgt.ly, k);
    cam.dist = lerp(cam.dist, tgt.dist, k); cam.elev = lerp(cam.elev, tgt.elev, k); cam.azim = lerp(cam.azim, tgt.azim, k);

    const sel = activeIdx >= 0 ? tiles[activeIdx] : null;
    keyVis = lerp(keyVis, (sel && !entering) ? 1.0 : 0.0, 1 - Math.exp(-9.0 * dt));
    if (sel) {
      const kp = 1 - Math.exp(-12.0 * dt);
      keyPos.x = lerp(keyPos.x, sel.gx, kp);
      keyPos.z = lerp(keyPos.z, sel.gz, kp);
      keylineGroup.position.set(keyPos.x, Y_TABLE + 0.014, keyPos.z);
      haloMesh.position.set(keyPos.x, Y_TABLE + 0.008, keyPos.z);
      hoverSpot.position.set(keyPos.x - 1.5, 14.5, keyPos.z + 1.5);
      spotTarget.position.set(keyPos.x, 0, keyPos.z);
    }

    if (entering) {
      enterElapsed += dt;
      enterT = Math.min(1, enterT + dt / 0.50);
      const fade = 1.0 - smoothstep(0, 1, enterT);
      // Dissolve all floating place labels almost immediately (0.11s) so they NEVER blow up during zoom-in!
      const signFade = 1.0 - smoothstep(0, 0.11, enterElapsed);
      keyMat.opacity = 0.88 * fade * keyVis;
      keyGlowMat.opacity = 0.22 * fade * keyVis;
      keylineGroup.visible = keyMat.opacity > 0.005;
      haloMat.opacity = 0.65 * fade * keyVis;
      haloMesh.visible = haloMat.opacity > 0.005;
      hoverSpot.intensity = 52 * fade * keyVis;
      sun.intensity = lerp(BASE_SUN, 2.20, 1 - fade);
      fill.intensity = lerp(BASE_FILL, 0.72, 1 - fade);
      amb.intensity = lerp(BASE_AMB, 0.28, 1 - fade);
      for (const t of tiles) {
        t.sign.panelMat.opacity = signFade;
        t.sign.group.visible = signFade > 0.005;
        if (t !== enterTile) {
          t.topMat.opacity = fade;
          t.sideMat.opacity = fade;
        }
      }
    } else {
      // Subtle gallery room dim (~26%) + loose overhead spotlight halo on the hovered tile!
      const roomDim = 1.0 - 0.26 * keyVis;
      sun.intensity = BASE_SUN * roomDim;
      fill.intensity = BASE_FILL * roomDim;
      amb.intensity = BASE_AMB * roomDim;
      hoverSpot.intensity = 52 * keyVis;
      haloMat.opacity = 0.65 * keyVis;
      haloMesh.visible = keyVis > 0.005;
      keyMat.opacity = 0.88 * keyVis;
      keyGlowMat.opacity = 0.22 * keyVis;
      keylineGroup.visible = keyVis > 0.005;
      for (const t of tiles) {
        // Randomized staggered intro typewriter across all tiles + subtle single wooden note in each town's key
        const startT = t.introStart ?? (0.08 + t.idx * 0.09);
        const typeProg = clamp01((introElapsed - startT) / 0.28);
        const nChars = Math.round(typeProg * t.sign.title.length);
        if (nChars > 0 && !t.sign.sfxFired) {
          t.sign.sfxFired = true;
          if (paperAudio?.playPlaceCue) paperAudio.playPlaceCue(t.lat, t.lon, false);
        }
        t.sign.drawTyped(nChars);
        const introAlpha = smoothstep(0, 0.14, introElapsed - startT);
        const isSel = (t.idx === activeIdx);
        const targetOp = (isSel ? 1.0 : 0.88) * introAlpha;
        t.sign.panelMat.opacity = lerp(t.sign.panelMat.opacity, targetOp, 1 - Math.exp(-12 * dt));
        t.sign.panel.position.y = lerp(t.sign.panel.position.y, isSel ? 1.38 : 1.05, 1 - Math.exp(-10 * dt));
      }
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
    for (const d of disposables) { try { d.dispose?.(); } catch {} }
    scene.clear();
  };
}
