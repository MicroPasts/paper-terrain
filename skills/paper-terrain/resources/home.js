/**
 * Paper Terrain — 3D Museum Gallery Home Screen (loaded ONLY on `/` when no ?place= is selected).
 * Displays all curated places as lightweight sculpted 3D tiles in a 3x2 gallery grid on the exact same
 * G3 Dove Grey frosted studio floor, each with a borderless 3D smoked-glass title sign, hushed museum
 * lighting, a projected white floor keyline on mouse hover or Arrow-key navigation, subtle organic
 * camera parallax toward the hovered tile, and a zero-flash SPA zoom-in handoff into the chosen location.
 */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const clamp01 = x => clamp(x, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => { const d = e1 - e0; const t = clamp01(Math.abs(d) < 1e-9 ? (x >= e0 ? 1 : 0) : (x - e0) / d); return t * t * (3 - 2 * t); };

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

  const floorGeo = track(new THREE.PlaneGeometry(280, 280));
  const floorMat = track(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.24, metalness: 0.04, transparent: true, opacity: 0.66, depthWrite: false }));
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.renderOrder = 1;
  floor.rotation.x = -Math.PI / 2; floor.position.y = Y_TABLE; floor.receiveShadow = true;
  scene.add(floor);

  // Slightly dimmer, hushed museum lighting
  const sun = new THREE.DirectionalLight(0xFFF6E6, 1.62);
  sun.position.set(-22, 16, 12); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -32; sun.shadow.camera.right = 32; sun.shadow.camera.top = 32; sun.shadow.camera.bottom = -32;
  sun.shadow.bias = -0.0005; scene.add(sun);
  const fill = new THREE.HemisphereLight(0xFAF4EA, 0x8A7F70, 0.56); scene.add(fill);
  const amb = new THREE.AmbientLight(0xFFF8EE, 0.22); scene.add(amb);

  // Soft warm hover spotlight that fades in and glides over the hovered/selected tile
  const hoverLight = new THREE.PointLight(0xFFFBF2, 0.0, 22, 1.4);
  hoverLight.position.set(0, 5.2, 0);
  scene.add(hoverLight);

  // Projected white keyline selection rectangle flat on the frosted floor (hidden until hover or arrow key!)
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

  function createPlaceSign(title) {
    const g = new THREE.Group();
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    const fSz = 42, padX = 34, padY = 20;
    ctx.font = `500 ${fSz}px GS, sans-serif`;
    const cw = Math.min(1024, Math.ceil(ctx.measureText(title).width + padX * 2));
    const ch = Math.ceil(padY * 2 + fSz * 1.32);
    c.width = cw; c.height = ch;
    const grad = ctx.createLinearGradient(0, 0, 0, ch);
    grad.addColorStop(0.0, 'rgba(14, 14, 16, 0.46)');
    grad.addColorStop(1.0, 'rgba(16, 15, 14, 0.52)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, cw, ch);
    ctx.font = `500 ${fSz}px GS, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fillText(title, padX, ch * 0.5);
    const tx = track(new THREE.CanvasTexture(c)); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 16;
    const pxToW = 0.0082;
    const panelMat = track(new THREE.MeshBasicMaterial({ map: tx, transparent: true, opacity: 0.66, side: THREE.DoubleSide, depthWrite: false }));
    const panel = new THREE.Mesh(track(new THREE.PlaneGeometry(cw * pxToW, ch * pxToW)), panelMat);
    const stemH = 1.45;
    panel.position.set(0, stemH + (ch * pxToW) * 0.5, 0);
    g.add(panel);
    const stemMat = track(new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.48 }));
    const stem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.014, stemH, 8)), stemMat);
    stem.position.set(0, stemH * 0.5, 0);
    g.add(stem);
    const dotMat = track(new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.66 }));
    const dot = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 14, 14)), dotMat);
    dot.position.set(0, 0.04, 0);
    g.add(dot);
    return { group: g, panelMat, stemMat, dotMat };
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
    const MAX_ELEV = story.maxElevScale ?? 0.68;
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
      const span = Math.max(story.minSpanM ?? 8.0, dMax - dMin);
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

    const boxGeo = track(new THREE.BoxGeometry(SLAB_SIZE, EDGE_H, SLAB_SIZE));
    const sideMat = track(new THREE.MeshStandardMaterial({ map: paperEdgeTex, roughness: 0.88, transparent: true, opacity: 1.0 }));
    const sideMesh = new THREE.Mesh(boxGeo, sideMat);
    sideMesh.position.y = -EDGE_H * 0.5 - 0.015; sideMesh.castShadow = true; sideMesh.receiveShadow = true;
    sideMesh.userData.tileIdx = idx;
    tileGroup.add(sideMesh);

    const reflMat = track(new THREE.MeshBasicMaterial({ map: paperEdgeTex, color: 0xFFFFFF, transparent: true, opacity: 0.55, side: THREE.BackSide, depthWrite: false }));
    const reflEdge = new THREE.Mesh(boxGeo, reflMat);
    reflEdge.scale.set(1, -1, 1); reflEdge.position.y = Y_TABLE - EDGE_H * 0.5 - 0.015; reflEdge.renderOrder = 0;
    tileGroup.add(reflEdge);

    const sign = createPlaceSign(story.title || p.title || p.id);
    sign.group.position.set(0, MAX_ELEV * 0.45 + 0.1, 0);
    tileGroup.add(sign.group);

    scene.add(tileGroup);
    return { idx, id: p.id, title: story.title || p.title, gx, gz, group: tileGroup, hitMeshes: [topMesh, sideMesh], topMat, sideMat, reflMat, sign };
  }

  const tiles = await Promise.all(placesList.map((p, idx) => loadTilePreview(p, idx)));

  // Slightly higher architectural museum perspective matching the sketch, with subtle parallax toward hovered tile
  const BASE_CAM = { lx: 0, ly: 0.2, lz: 1.0, dist: 46.5, elev: 43.0, azim: 0.0 };
  const camera = new THREE.PerspectiveCamera(33.5, viewportEl.clientWidth / viewportEl.clientHeight, 0.2, 240);
  const cam = { ...BASE_CAM };
  const tgt = { ...BASE_CAM };

  // Start with NO highlight box until mouse hover or arrow-key press!
  let activeIdx = -1, keyMode = false, entering = false, enterT = 0, enterTile = null, keyVis = 0;
  const keyPos = { x: 0, z: 0 };

  function updateCameraTarget() {
    if (entering) return;
    if (activeIdx >= 0 && tiles[activeIdx]) {
      const sel = tiles[activeIdx];
      // Subtle organic pan toward the hovered/selected tile (~20% toward its grid position)
      tgt.lx = sel.gx * 0.20;
      tgt.lz = BASE_CAM.lz + sel.gz * 0.18;
      tgt.dist = BASE_CAM.dist - 1.3;
      tgt.elev = BASE_CAM.elev;
    } else {
      tgt.lx = BASE_CAM.lx;
      tgt.lz = BASE_CAM.lz;
      tgt.dist = BASE_CAM.dist;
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
    if (playTick && paperAudio) paperAudio.playCaptionTyping('·', activeIdx);
  }

  function enterPlace(idx) {
    if (entering || idx < 0 || !tiles[idx]) return;
    entering = true; enterT = 0; enterTile = tiles[idx];
    // Match the exact screen size of the 12.8-unit single-place tile at dist=19.5 (10.8/12.8 * 19.5 = 16.453)!
    tgt.lx = enterTile.gx; tgt.lz = enterTile.gz; tgt.ly = 0.05;
    tgt.dist = 16.453; tgt.elev = 48.0; tgt.azim = 0.0;
    if (paperAudio) paperAudio.playCaptionTyping(enterTile.title, idx);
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
  };
  const ro = new ResizeObserver(syncSize);
  ro.observe(viewportEl);
  syncSize();

  let rafId = 0, last = performance.now();
  function animate(now) {
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const k = 1 - Math.exp(-(entering ? 6.2 : 5.2) * dt);
    cam.lx = lerp(cam.lx, tgt.lx, k); cam.lz = lerp(cam.lz, tgt.lz, k); cam.ly = lerp(cam.ly, tgt.ly, k);
    cam.dist = lerp(cam.dist, tgt.dist, k); cam.elev = lerp(cam.elev, tgt.elev, k); cam.azim = lerp(cam.azim, tgt.azim, k);

    const sel = activeIdx >= 0 ? tiles[activeIdx] : null;
    keyVis = lerp(keyVis, (sel && !entering) ? 1.0 : 0.0, 1 - Math.exp(-12.0 * dt));
    if (sel) {
      const kp = 1 - Math.exp(-14.0 * dt);
      keyPos.x = lerp(keyPos.x, sel.gx, kp);
      keyPos.z = lerp(keyPos.z, sel.gz, kp);
      keylineGroup.position.set(keyPos.x, Y_TABLE + 0.014, keyPos.z);
      hoverLight.position.set(keyPos.x, 5.2, keyPos.z);
    }

    if (entering) {
      enterT = Math.min(1, enterT + dt / 0.50);
      const fade = 1.0 - smoothstep(0, 1, enterT);
      keyMat.opacity = 0.88 * fade * keyVis;
      keyGlowMat.opacity = 0.22 * fade * keyVis;
      keylineGroup.visible = keyMat.opacity > 0.005;
      hoverLight.intensity = 1.35 * fade * keyVis;
      sun.intensity = lerp(1.62, 2.20, 1 - fade);
      fill.intensity = lerp(0.56, 0.72, 1 - fade);
      for (const t of tiles) {
        t.sign.panelMat.opacity = 0.85 * fade;
        t.sign.stemMat.opacity = 0.65 * fade;
        t.sign.dotMat.opacity = 0.75 * fade;
        if (t !== enterTile) {
          t.topMat.opacity = fade;
          t.sideMat.opacity = fade;
          t.reflMat.opacity = 0.55 * fade;
        }
      }
    } else {
      keyMat.opacity = 0.88 * keyVis;
      keyGlowMat.opacity = 0.22 * keyVis;
      keylineGroup.visible = keyVis > 0.005;
      hoverLight.intensity = 1.35 * keyVis;
      for (const t of tiles) {
        const isSel = (t.idx === activeIdx);
        t.sign.panelMat.opacity = lerp(t.sign.panelMat.opacity, isSel ? 0.94 : 0.64, 1 - Math.exp(-10 * dt));
        t.sign.stemMat.opacity = lerp(t.sign.stemMat.opacity, isSel ? 0.88 : 0.46, 1 - Math.exp(-10 * dt));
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
