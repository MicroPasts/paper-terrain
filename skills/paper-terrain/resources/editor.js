/**
 * Paper Terrain — Local Director Preview & 3D Flight-Path Visualizer (loaded ONLY when ?edit=1 on local studio.mjs).
 * Read-only Cinema Preview with true letterboxed WYSIWYG aspect framing, 3D Flight-Path Overview
 * (wireframe camera frustum + spline + all landmark pins), timeline scrubber, and 1-click Render MP4.
 */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const clamp01 = x => clamp(x, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => { const d = e1 - e0; const t = clamp01(Math.abs(d) < 1e-9 ? (x >= e0 ? 1 : 0) : (x - e0) / d); return t * t * (3 - 2 * t); };
const easeInOut = t => { const u = clamp01(t); return u < 0.5 ? 4*u*u*u : 1 - Math.pow(-2*u + 2, 3) / 2; };
const easeOutCubic = t => 1 - Math.pow(1 - clamp01(t), 3);
const easeInPow = t => Math.pow(clamp01(t), 2.1);

const PLAY_SVG = '<svg class="ico" viewBox="0 0 24 24" style="margin-left:1px;"><path d="M8 5v14l11-7z"/></svg>';
const PAUSE_SVG = '<svg class="ico" viewBox="0 0 24 24"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>';

const EDITOR_CSS = `
  .studio-dock { position: absolute; bottom: 20px; left: 50%; transform: translateX(-50%); z-index: 30; width: min(94vw, 940px); padding: 10px 14px; display: flex; align-items: center; gap: 10px; }
  .studio-play { width: 30px; height: 30px; flex-shrink: 0; padding: 0; border-radius: 50%; background: #F5F2EC; border-color: #F5F2EC; color: #121212; }
  .studio-play:hover { background: #FFF; color: #000; }
  .studio-play.playing { background: #DA623E; border-color: #DA623E; color: #FFF; }
  .studio-tc { font-family: 'GSM', monospace; font-size: 11px; color: #C5BFB5; min-width: 86px; flex-shrink: 0; }
  .studio-rail-wrap { position: relative; flex: 1; min-width: 0; height: 32px; display: flex; align-items: center; cursor: pointer; }
  .studio-rail-line { position: absolute; left: 0; right: 0; top: 50%; height: 1px; background: rgba(255,255,255,0.22); pointer-events: none; }
  .studio-playhead { position: absolute; top: 4px; bottom: 4px; width: 1.5px; background: #FFF; pointer-events: none; z-index: 6; }
  .studio-playhead::before { content: ''; position: absolute; top: -2px; left: -3.5px; border-left: 4px solid transparent; border-right: 4px solid transparent; border-top: 5px solid #FFF; }

  .era-tick { position: absolute; top: 50%; transform: translate(-50%, -50%); width: 1px; height: 10px; background: rgba(255,255,255,0.34); pointer-events: none; z-index: 2; }
  .ev-marker { position: absolute; top: 50%; transform: translate(-50%, -50%); z-index: 4; width: 18px; height: 26px; display: flex; align-items: center; justify-content: center; background: transparent; border: 0; padding: 0; cursor: pointer; }
  .ev-marker-dot { width: 8px; height: 8px; border-radius: 50%; background: #DA623E; border: 1.5px solid #141312; transition: transform 0.13s, background 0.13s; }
  .ev-marker:hover .ev-marker-dot { transform: scale(1.45); background: #FFF; }

  .studio-tip { position: absolute; bottom: calc(100% + 10px); transform: translateX(-50%); pointer-events: none; opacity: 0; transition: opacity 0.12s; background: rgba(14,14,16,0.88); border: 1px solid rgba(255,255,255,0.12); border-radius: 5px; padding: 5px 10px; font-size: 11.5px; color: #FFF; white-space: nowrap; z-index: 45; }
  .studio-tip.show { opacity: 1; }

  .crop-overlay { position: absolute; inset: 0; pointer-events: none; z-index: 12; overflow: hidden; }
  .crop-frame { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); pointer-events: none; }
  .crop-tag { position: absolute; top: 8px; right: 10px; font-family: 'GSM', monospace; font-size: 10px; color: rgba(255,255,255,0.62); text-shadow: 0 1px 3px rgba(0,0,0,0.65); letter-spacing: 0.04em; }

  .render-btn { background: #DA623E; border-color: #DA623E; color: #FFF; padding: 5px 11px; font-size: 11.5px; border-radius: 5px; flex-shrink: 0; }
  .render-btn:hover { background: #E4714E; border-color: #E4714E; color: #FFF; }
  .render-pop { position: absolute; bottom: calc(100% + 12px); right: 0; width: 256px; padding: 12px 14px; display: none; flex-direction: column; gap: 10px; z-index: 55; box-shadow: 0 14px 36px rgba(0,0,0,0.55); }
  .render-pop.open { display: flex; }
  .sp-hdr { display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; color: #EAE5DC; }
  .sp-hdr-sub { font-family: 'GSM', monospace; font-size: 10.5px; color: #8A857E; }
  .rp-seg { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3px; background: #181818; padding: 2px; border-radius: 5px; border: 1px solid #262626; }
  .rp-seg.two { grid-template-columns: repeat(2, 1fr); }
  .rp-opt { border: 0; border-radius: 4px; padding: 5px 4px; font-family: 'GSM', monospace; font-size: 11px; color: #A8A298; background: transparent; }
  .rp-opt:hover { color: #FFF; background: rgba(255,255,255,0.06); }
  .rp-opt.active { background: #F5F2EC; color: #121212; }
  .rp-bar { width: 100%; height: 3px; background: rgba(255,255,255,0.14); border-radius: 2px; overflow: hidden; }
  .rp-fill { height: 100%; background: #DA623E; width: 0%; transition: width 0.25s; }
  .rp-status { font-family: 'GSM', monospace; font-size: 10.5px; color: #B8B2A8; }
`;

export function mountEditor(ctx) {
  const { THREE, scene, elevAtKm } = ctx;
  const styleEl = document.createElement('style');
  styleEl.textContent = EDITOR_CSS;
  document.head.appendChild(styleEl);

  document.getElementById('horizonDock').classList.add('hidden');
  document.getElementById('viewSeg').style.display = 'none';

  // Top-right: [ Camera | 3D Path ] switcher + [ 1:1 | 16:9 | 4:3 | 9:16 ] aspect bar
  const topRight = document.querySelector('.top-right');
  const viewModeBar = document.createElement('div');
  viewModeBar.className = 'glass seg';
  viewModeBar.innerHTML = `
    <button id="vmCameraBtn" class="seg-btn active" title="Ride inside the film camera">Camera</button>
    <button id="vmPathBtn" class="seg-btn" title="3D overview of the flight spline, camera frustum, and all captions">3D Path</button>
  `;
  topRight.appendChild(viewModeBar);

  const aspectBar = document.createElement('div');
  aspectBar.id = 'studioAspectSeg';
  aspectBar.className = 'glass seg';
  aspectBar.innerHTML = `
    <button class="seg-btn active" data-a="1:1">1:1</button>
    <button class="seg-btn" data-a="16:9">16:9</button>
    <button class="seg-btn" data-a="4:3">4:3</button>
    <button class="seg-btn" data-a="9:16">9:16</button>
  `;
  topRight.appendChild(aspectBar);

  const cropOverlay = document.createElement('div');
  cropOverlay.className = 'crop-overlay';
  cropOverlay.innerHTML = '<div id="cropFrame" class="crop-frame"><span id="cropTag" class="crop-tag">1:1 · 1440p</span></div>';
  document.getElementById('viewport').appendChild(cropOverlay);

  const ASPECT_RATIOS = { '1:1': 1, '16:9': 16 / 9, '4:3': 4 / 3, '9:16': 9 / 16 };
  let renderAspect = '1:1', renderRes = 1440, pathOverview = false;

  function updateStageBadge() {
    const cf = document.getElementById('cropFrame');
    if (pathOverview) { cf.style.display = 'none'; return; }
    cf.style.display = 'block';
    const { w, h } = ctx.getStageRect ? ctx.getStageRect() : { w: 400, h: 400 };
    cf.style.width = `${w}px`;
    cf.style.height = `${h}px`;
    document.getElementById('cropTag').textContent = `${renderAspect} · ${renderRes}p`;
  }
  function updateCropGuide() {
    if (ctx.setForcedAspect) ctx.setForcedAspect(pathOverview ? null : (ASPECT_RATIOS[renderAspect] || 1));
    updateStageBadge();
  }
  window.addEventListener('stage-resize', updateStageBadge);
  updateCropGuide();

  // Bottom Read-Only Director Preview Dock
  const dock = document.createElement('div');
  dock.className = 'glass studio-dock';
  dock.innerHTML = `
    <div id="studioTip" class="studio-tip"></div>
    <div id="renderPop" class="glass render-pop">
      <div class="sp-hdr"><span>Export Video</span><span id="rpDim" class="sp-hdr-sub">1440×1440</span></div>
      <div class="rp-seg" id="rpAspect">
        <button class="rp-opt active" data-a="1:1">1:1</button>
        <button class="rp-opt" data-a="16:9">16:9</button>
        <button class="rp-opt" data-a="4:3">4:3</button>
        <button class="rp-opt" data-a="9:16">9:16</button>
      </div>
      <div class="rp-seg two" id="rpRes">
        <button class="rp-opt" data-r="1080">1080p</button>
        <button class="rp-opt active" data-r="1440">1440p</button>
      </div>
      <div id="rpProgWrap" style="display:none;flex-direction:column;gap:5px;">
        <div class="rp-bar"><div id="rpFill" class="rp-fill"></div></div>
        <div id="rpStatus" class="rp-status">Starting…</div>
      </div>
      <button id="rpGoBtn" class="render-btn" style="width:100%;">Render MP4</button>
      <a id="rpDlLink" href="./api/render/download" style="display:none;text-align:center;padding:6px 10px;border-radius:5px;background:#F5F2EC;color:#121212;font-size:11.5px;text-decoration:none;">Download MP4</a>
    </div>

    <button id="rewindBtn" class="icon-btn" title="Rewind to 0.0s"><svg class="ico" viewBox="0 0 24 24"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"/></svg></button>
    <button id="playBtn" class="studio-play" title="Play / Pause (Space)"></button>
    <span id="timecode" class="studio-tc">0.0s / 75.0s</span>
    <div id="studioRail" class="studio-rail-wrap">
      <div class="studio-rail-line"></div>
      <div id="playhead" class="studio-playhead" style="left:0%;"></div>
    </div>
    <button id="renderBtn" class="render-btn" title="Render MP4 video">Render</button>
  `;
  document.getElementById('viewport').appendChild(dock);

  const renderPop = document.getElementById('renderPop');
  const calcDimLabel = () => {
    const even = n => Math.round(n / 2) * 2;
    const map = { '1:1': [even(renderRes), even(renderRes)], '16:9': [even(renderRes*16/9), even(renderRes)], '4:3': [even(renderRes*4/3), even(renderRes)], '9:16': [even(renderRes), even(renderRes*16/9)] };
    const [w, h] = map[renderAspect];
    document.getElementById('rpDim').textContent = `${w}×${h}`;
  };
  const setAspect = a => {
    renderAspect = a;
    document.querySelectorAll('#rpAspect .rp-opt, #studioAspectSeg .seg-btn').forEach(x => x.classList.toggle('active', x.dataset.a === a));
    updateCropGuide(); calcDimLabel();
  };
  document.querySelectorAll('#rpAspect .rp-opt, #studioAspectSeg .seg-btn').forEach(b => b.onclick = () => setAspect(b.dataset.a));
  document.querySelectorAll('#rpRes .rp-opt').forEach(b => b.onclick = () => {
    renderRes = parseInt(b.dataset.r, 10);
    document.querySelectorAll('#rpRes .rp-opt').forEach(x => x.classList.toggle('active', x === b));
    updateCropGuide(); calcDimLabel();
  });
  document.getElementById('renderBtn').onclick = e => { e.stopPropagation(); renderPop.classList.toggle('open'); };

  let pollTimer = null;
  async function pollRenderStatus() {
    const st = await fetch('./api/render/status').then(r => r.json());
    const progWrap = document.getElementById('rpProgWrap'), fill = document.getElementById('rpFill');
    const stEl = document.getElementById('rpStatus'), goBtn = document.getElementById('rpGoBtn'), dl = document.getElementById('rpDlLink'), mainBtn = document.getElementById('renderBtn');
    progWrap.style.display = 'flex';
    fill.style.width = `${st.pct}%`;
    if (st.running) {
      stEl.textContent = st.stage === 'muxing' ? 'Muxing 48 kHz audio…' : (st.total ? `Rendering ${st.pct}% (${st.frame}/${st.total})` : 'Starting headless Chrome…');
      mainBtn.textContent = `${st.pct}%`; goBtn.disabled = true; dl.style.display = 'none';
    } else {
      clearInterval(pollTimer); pollTimer = null; goBtn.disabled = false; mainBtn.textContent = 'Render';
      if (st.stage === 'done') { stEl.textContent = `Done · ${st.fileName}`; dl.style.display = 'block'; dl.download = st.fileName || 'place_story.mp4'; }
      else if (st.stage === 'error') { stEl.textContent = `Error: ${(st.error || '').slice(0, 80)}`; }
    }
  }
  document.getElementById('rpGoBtn').onclick = async () => {
    const r = await fetch(`./api/render${ctx.pq}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aspect: renderAspect, res: renderRes }) });
    if (r.ok) { document.getElementById('rpDlLink').style.display = 'none'; clearInterval(pollTimer); pollRenderStatus(); pollTimer = setInterval(pollRenderStatus, 750); }
  };

  // --- Continuous C1 Monotone Hermite Flight-Path Sampler (100% identical to viewer.html!) ---
  function evalHermite(pts, key, t, dampHold = 0.25, monotone = true) {
    const n = pts.length;
    if (t <= pts[0].t) return pts[0][key];
    if (t >= pts[n - 1].t) return pts[n - 1][key];
    let i = 0;
    while (i < n - 2 && t >= pts[i + 1].t) i++;
    const p0 = pts[i], p1 = pts[i + 1];
    const dt = Math.max(1e-6, p1.t - p0.t);
    const tangent = idx => {
      if (idx <= 0 || idx >= n - 1) return 0;
      const a = pts[idx - 1], b = pts[idx], c = pts[idx + 1];
      const d1 = (b[key] - a[key]) / Math.max(1e-6, b.t - a.t);
      const d2 = (c[key] - b[key]) / Math.max(1e-6, c.t - b.t);
      if (monotone && d1 * d2 <= 0) return 0;
      const m = 0.5 * (d1 + d2);
      return b.hold ? m * dampHold : m;
    };
    const m0 = tangent(i), m1 = tangent(i + 1);
    const s = clamp01((t - p0.t) / dt), s2 = s * s, s3 = s2 * s;
    return (2*s3 - 3*s2 + 1)*p0[key] + (s3 - 2*s2 + s)*dt*m0 + (-2*s3 + 3*s2)*p1[key] + (s3 - s2)*dt*m1;
  }

  function sampleStoryCam(t) {
    const story = ctx.getStory();
    const fp = story.flightPath;
    if (fp && fp.length >= 2) {
      const pts = fp.map(w => ({ ...w, lxW: (w.lxKm || 0) * ctx.KM_TO_WORLD, lzW: (w.lzKm || 0) * ctx.KM_TO_WORLD, ly: w.ly || 0, fov: w.fov || 32.0, azimDeg: w.azimDeg || 0 }));
      const raw = tt => ({
        elev: Math.min(89.5, evalHermite(pts, 'elevDeg', tt, 0.15, true)),
        azim: evalHermite(pts, 'azimDeg', tt, 0.90, false),
        dist: evalHermite(pts, 'dist', tt, 0.15, true),
        lx:   evalHermite(pts, 'lxW', tt, 0.12, false),
        ly:   evalHermite(pts, 'ly', tt, 0.15, true),
        lz:   evalHermite(pts, 'lzW', tt, 0.12, false),
        fov:  evalHermite(pts, 'fov', tt, 0.25, true),
      });
      const tEnd = pts[pts.length - 1].t;
      const edgeFade = smoothstep(0.0, 1.8, t) * smoothstep(tEnd, tEnd - 1.8, t);
      const span = 0.52 * edgeFade;
      if (span < 0.02) return raw(t);
      const offs = [-1.0, -0.66, -0.33, 0.0, 0.33, 0.66, 1.0];
      const wts  = [0.06,  0.12,  0.19, 0.26, 0.19, 0.12, 0.06];
      const acc = { elev: 0, azim: 0, dist: 0, lx: 0, ly: 0, lz: 0, fov: 0 };
      for (let k = 0; k < offs.length; k++) {
        const s = raw(clamp(t + offs[k] * span, 0, tEnd)), w = wts[k];
        acc.elev += s.elev * w; acc.azim += s.azim * w; acc.dist += s.dist * w;
        acc.lx += s.lx * w; acc.ly += s.ly * w; acc.lz += s.lz * w; acc.fov += s.fov * w;
      }
      return acc;
    }
    const shots = story.camShots || [];
    const sh = shots.find(s => t >= s.t0 && t < s.t1) || shots[shots.length - 1];
    const rawU = clamp01((t - sh.t0) / Math.max(1e-6, sh.t1 - sh.t0));
    const u = sh.ease === 'out' ? easeOutCubic(rawU) : (sh.ease === 'in' ? easeInPow(rawU) : (sh.ease ? easeInOut(rawU) : rawU));
    const uAz = sh.ease === 'out' ? rawU : u;
    const osc = Math.sin(u * Math.PI) * (sh.oscElev || 0);
    return {
      elev: Math.min(89.5, lerp(sh.a.elevDeg, sh.b.elevDeg, u) + osc),
      azim: lerp(sh.a.azimDeg || 0, sh.b.azimDeg || 0, uAz),
      dist: lerp(sh.a.dist, sh.b.dist, u),
      lx: lerp(sh.a.lxKm || 0, sh.b.lxKm || 0, u) * ctx.KM_TO_WORLD,
      ly: lerp(sh.a.ly || 0, sh.b.ly || 0, u),
      lz: lerp(sh.a.lzKm || 0, sh.b.lzKm || 0, u) * ctx.KM_TO_WORLD,
      fov: lerp(sh.a.fov || 31.5, sh.b.fov || 31.5, u),
    };
  }

  function camPoseToPos(c) {
    const eR = c.elev * Math.PI / 180, aR = c.azim * Math.PI / 180, hr = c.dist * Math.cos(eR);
    return new THREE.Vector3(c.lx + Math.sin(aR) * hr, c.ly + c.dist * Math.sin(eR), c.lz + Math.cos(aR) * hr);
  }

  // --- 3D Flight-Path Visualizer Group (visible in '3D Path' overview mode!) ---
  const vizGroup = new THREE.Group();
  vizGroup.visible = false;
  scene.add(vizGroup);

  // Build 3D flight spline + all landmark pins + live wireframe camera frustum
  const story0 = ctx.getStory();
  const dur0 = story0.duration || 75;
  {
    const samples = 240;
    const camPts = [], tgtPts = [];
    for (let i = 0; i <= samples; i++) {
      const c = sampleStoryCam((i / samples) * dur0);
      camPts.push(camPoseToPos(c));
      tgtPts.push(new THREE.Vector3(c.lx, c.ly + 0.08, c.lz));
    }
    // Thick, opaque 3D coral flight tube in the air (replaces 1px WebGL line!)
    const camCurve = new THREE.CatmullRomCurve3(camPts);
    const curveGeo = new THREE.TubeGeometry(camCurve, 280, 0.068, 8, false);
    const curveMat = new THREE.MeshBasicMaterial({ color: 0xFF6B42 });
    vizGroup.add(new THREE.Mesh(curveGeo, curveMat));

    // Crisp cream ground-track tube showing where the camera is looking
    const tgtCurve = new THREE.CatmullRomCurve3(tgtPts);
    const tgtGeo = new THREE.TubeGeometry(tgtCurve, 200, 0.024, 6, false);
    const tgtMat = new THREE.MeshBasicMaterial({ color: 0xF5F2EC, transparent: true, opacity: 0.55 });
    vizGroup.add(new THREE.Mesh(tgtGeo, tgtMat));

    // All caption landmarks laid out on the terrain simultaneously
    const pinMat = new THREE.MeshBasicMaterial({ color: 0xDA623E });
    const stemMat = new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.72 });
    for (const ev of (story0.historicalEvents || [])) {
      const xW = ev.xKm * ctx.KM_TO_WORLD, zW = ev.zKm * ctx.KM_TO_WORLD, yG = elevAtKm ? elevAtKm(ev.xKm, ev.zKm) : 0.1;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.45, 8), stemMat);
      stem.position.set(xW, yG + 0.225, zW);
      vizGroup.add(stem);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 16), pinMat);
      dot.position.set(xW, yG + 0.48, zW);
      vizGroup.add(dot);
    }
  }

  // Live 3D wireframe camera frustum + look-at ray
  const frustumGroup = new THREE.Group();
  vizGroup.add(frustumGroup);
  {
    const s = 0.52, d = 0.95;
    const v = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-s,  s, -d), new THREE.Vector3( s,  s, -d),
      new THREE.Vector3( s, -s, -d), new THREE.Vector3(-s, -s, -d),
    ];
    const edges = [0,1, 0,2, 0,3, 0,4, 1,2, 2,3, 3,4, 4,1];
    const pts = edges.map(idx => v[idx]);
    const fg = new THREE.BufferGeometry().setFromPoints(pts);
    frustumGroup.add(new THREE.LineSegments(fg, new THREE.LineBasicMaterial({ color: 0xFFFFFF })));
    const camDot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 14), new THREE.MeshBasicMaterial({ color: 0xFFFFFF }));
    frustumGroup.add(camDot);
  }
  const rayGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const lookRay = new THREE.Line(rayGeo, new THREE.LineBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.45 }));
  vizGroup.add(lookRay);

  // Overview orbit camera state (when viewing '3D Path')
  const ovCam = { lx: 0, ly: 0.4, lz: 0, dist: 27.5, elev: 42, azim: -32 };

  function setViewMode(isPath) {
    pathOverview = isPath;
    document.getElementById('vmCameraBtn').classList.toggle('active', !isPath);
    document.getElementById('vmPathBtn').classList.toggle('active', isPath);
    aspectBar.style.display = isPath ? 'none' : 'inline-flex';
    vizGroup.visible = isPath;
    updateCropGuide();
    if (isPath) {
      if (ctx.camera) { ctx.camera.fov = 36; ctx.camera.updateProjectionMatrix(); }
      Object.assign(ctx.tgt, ovCam);
    } else {
      syncCameraToTime(curT, true);
    }
  }
  document.getElementById('vmCameraBtn').onclick = () => setViewMode(false);
  document.getElementById('vmPathBtn').onclick = () => setViewMode(true);

  // --- Playback & Timeline Scrubbing ---
  let playing = false, curT = 0;
  const setPlaying = flag => {
    playing = flag;
    const pb = document.getElementById('playBtn');
    pb.innerHTML = playing ? PAUSE_SVG : PLAY_SVG;
    pb.classList.toggle('playing', playing);
  };
  setPlaying(false);

  function renderTimelineMarkers() {
    const rail = document.getElementById('studioRail');
    const tip = document.getElementById('studioTip');
    rail.querySelectorAll('.ev-marker, .era-tick').forEach(n => n.remove());
    const story = ctx.getStory(), dur = Math.max(1, story.duration || 75);
    for (const m of (story.historicalMaps || [])) {
      if (m.t <= 0) continue;
      const tk = document.createElement('div');
      tk.className = 'era-tick';
      tk.style.left = `${(m.t / dur) * 100}%`;
      rail.appendChild(tk);
    }
    for (const ev of (story.historicalEvents || [])) {
      const btn = document.createElement('button');
      btn.className = 'ev-marker';
      btn.style.left = `${(ev.tStart / dur) * 100}%`;
      btn.innerHTML = '<span class="ev-marker-dot"></span>';
      btn.onmouseenter = () => {
        tip.textContent = `${ev.year ? ev.year + ' ' : ''}${ev.caption}`;
        tip.classList.add('show');
        const dockRect = dock.getBoundingClientRect(), rRect = rail.getBoundingClientRect();
        const x = (rRect.left - dockRect.left) + (ev.tStart / dur) * rRect.width;
        const tw = tip.offsetWidth;
        tip.style.left = `${clamp(x, tw * 0.5 + 10, dock.clientWidth - tw * 0.5 - 10)}px`;
      };
      btn.onmouseleave = () => tip.classList.remove('show');
      btn.onmousedown = e => e.stopPropagation();
      btn.onclick = e => { e.stopPropagation(); setPlaying(false); syncCameraToTime(Math.min(ev.tEnd - 0.6, ev.tStart + 0.85), true); };
      rail.appendChild(btn);
    }
  }

  function syncCameraToTime(t, instant = false) {
    const story = ctx.getStory();
    const dur = story.duration || 75;
    curT = clamp(t, 0, dur);
    const c = sampleStoryCam(curT);

    // Update live 3D frustum & look-at ray in Path Overview
    const pCam = camPoseToPos(c);
    const pTgt = new THREE.Vector3(c.lx, c.ly, c.lz);
    frustumGroup.position.copy(pCam);
    frustumGroup.lookAt(pTgt);
    rayGeo.setFromPoints([pCam, pTgt]);

    if (!pathOverview) {
      ctx.tgt.elev = c.elev; ctx.tgt.azim = c.azim; ctx.tgt.dist = c.dist;
      ctx.tgt.lx = c.lx; ctx.tgt.ly = c.ly; ctx.tgt.lz = c.lz;
      if (ctx.camera && Math.abs(ctx.camera.fov - c.fov) > 0.01) {
        ctx.camera.fov = c.fov; ctx.camera.updateProjectionMatrix();
      }
      if (instant) Object.assign(ctx.cam, ctx.tgt);
    }

    const hms = story.historicalMaps || [];
    if (hms.length) {
      let ci = 0; for (let i = 0; i < hms.length; i++) if (curT >= hms[i].t) ci = i;
      const curM = hms[ci], prevM = ci > 0 ? hms[ci - 1] : curM;
      ctx.xfadeUniforms.uMapA.value = ctx.mapTexByFile.get(prevM.file) || ctx.xfadeUniforms.uMapA.value;
      ctx.xfadeUniforms.uMapB.value = ctx.mapTexByFile.get(curM.file) || ctx.xfadeUniforms.uMapB.value;
      if (ctx.xfadeUniforms.uModA) ctx.xfadeUniforms.uModA.value = (prevM.isModern || String(prevM.file || '').includes('modern')) ? 1.0 : 0.0;
      if (ctx.xfadeUniforms.uModB) ctx.xfadeUniforms.uModB.value = (curM.isModern || String(curM.file || '').includes('modern')) ? 1.0 : 0.0;
      ctx.xfadeUniforms.uMix.value = (ci === 0 || !(curM.fadeDur > 0)) ? 1.0 : easeInOut(clamp01((curT - curM.t) / curM.fadeDur));
    }

    const ev = (story.historicalEvents || []).find(e => curT >= e.tStart && curT < e.tEnd);
    if (ev && !pathOverview) {
      const aIn = smoothstep(ev.tStart, ev.tStart + 0.28, curT);
      const aOut = (story.captionHardCutOut === true) ? 1.0 : smoothstep(ev.tEnd, ev.tEnd - 0.55, curT);
      const alpha = aIn * aOut;
      ctx.renderHoloPanel(`${ev.year ? ev.year + ' ' : ''}${ev.caption}`, ev.xKm, ev.zKm, ev.panelYawDeg ?? c.azim, smoothstep(0.10, 0.65, curT - ev.tStart));
      if (ctx.setHoloOpacity) ctx.setHoloOpacity(alpha);
      ctx.setTargetDim(alpha);
    } else {
      ctx.holoGroup.visible = false;
      if (ctx.setHoloOpacity) ctx.setHoloOpacity(1.0);
      ctx.setTargetDim(0);
    }

    document.getElementById('timecode').textContent = `${curT.toFixed(1)}s / ${dur.toFixed(1)}s`;
    document.getElementById('playhead').style.left = `${(curT / Math.max(1, dur)) * 100}%`;
  }

  // Scrub bar dragging
  const railEl = document.getElementById('studioRail');
  let scrubbing = false;
  const scrubAt = e => {
    const r = railEl.getBoundingClientRect();
    const frac = clamp01((e.clientX - r.left) / Math.max(1, r.width));
    syncCameraToTime(frac * (ctx.getStory().duration || 75), true);
  };
  railEl.onmousedown = e => { scrubbing = true; setPlaying(false); scrubAt(e); };
  window.addEventListener('mousemove', e => { if (scrubbing) scrubAt(e); });
  window.addEventListener('mouseup', () => { scrubbing = false; });

  document.getElementById('rewindBtn').onclick = () => { setPlaying(false); syncCameraToTime(0, true); };
  document.getElementById('playBtn').onclick = () => setPlaying(!playing);

  window.addEventListener('keydown', e => {
    if (e.code === 'Space') { e.preventDefault(); setPlaying(!playing); }
    if (e.key === 'Escape') renderPop.classList.remove('open');
  });

  // Allow free orbit/pan/zoom ONLY in '3D Path' overview mode; lock camera in 'Camera' mode
  ctx.setDragHook({
    onDown: () => { renderPop.classList.remove('open'); return !pathOverview; },
    onMove: () => !pathOverview,
    onUp: () => { if (pathOverview) Object.assign(ovCam, ctx.tgt); },
  });
  ctx.setWheelHook(() => !pathOverview);
  ctx.setAnimateHook(dt => {
    if (playing) {
      let nextT = curT + dt; if (nextT >= (ctx.getStory().duration || 75)) nextT = 0;
      syncCameraToTime(nextT, !pathOverview);
      return !pathOverview;
    }
    return false;
  });

  renderTimelineMarkers();
  syncCameraToTime(0, true);
}
