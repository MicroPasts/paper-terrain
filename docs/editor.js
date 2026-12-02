/**
 * Optional Local Director Studio Module for Place Story (loaded ONLY when ?edit=1 on local studio.mjs).
 * Replaces the Explorer bottom bar directly with a sleek floating Shot-Dot Timeline Rail +
 * compact Shot Settings popover (7 curated presets, Dur/Travel/Heading) + Events checklist popover.
 * Zero top-center mode toggle, zero clunky preset chip rows, instant 2-way auto-save to story.json.
 */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const clamp01 = x => clamp(x, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => { const t = clamp01((x - e0) / Math.max(1e-9, e1 - e0)); return t * t * (3 - 2 * t); };
const easeInOut = t => { const u = clamp01(t); return u < 0.5 ? 4*u*u*u : 1 - Math.pow(-2*u + 2, 3) / 2; };
const easeOutCubic = t => 1 - Math.pow(1 - clamp01(t), 3);
const easeInPow = t => Math.pow(clamp01(t), 2.1);

const PLAY_SVG = '<svg class="ico" viewBox="0 0 24 24" style="margin-left:1px;"><path d="M8 5v14l11-7z"/></svg>';
const PAUSE_SVG = '<svg class="ico" viewBox="0 0 24 24"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>';
const DEL_SVG = '<svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM8 9h8v10H8V9zm7.5-5-1-1h-5l-1 1H5v2h14V4h-3.5z"/></svg>';

const PRESETS = {
  aerial_pan:    { label: 'Aerial Pan',  elevA: 89.4, elevB: 89.4, distA: 11.8, distB: 11.8, lyA: 0.00, lyB: 0.00, fov: 32.0, defaultTravel: 1.4,  yawDrift:  0.0, oscElev: 0.0 },
  wide_sweep:    { label: 'Wide Sweep',  elevA: 52.0, elevB: 52.0, distA: 14.6, distB: 14.6, lyA: 0.05, lyB: 0.05, fov: 32.5, defaultTravel: 1.2,  yawDrift:  4.0, oscElev: 1.0 },
  river_glide:   { label: 'River Glide', elevA: 28.0, elevB: 28.0, distA:  7.4, distB:  7.4, lyA: 0.15, lyB: 0.15, fov: 31.5, defaultTravel: 1.5,  yawDrift:  2.0, oscElev: 0.5 },
  low_skim:      { label: 'Low Skim',    elevA: 20.0, elevB: 20.5, distA:  5.8, distB:  5.8, lyA: 0.14, lyB: 0.14, fov: 31.2, defaultTravel: 1.7,  yawDrift:  1.5, oscElev: 0.0 },
  orbit:         { label: 'Wide Orbit',    elevA: 34.0, elevB: 34.0, distA:  8.2, distB:  8.2, lyA: 0.14, lyB: 0.14, fov: 31.5, defaultTravel: 0.0,  yawDrift: 24.0, oscElev: 0.0 },
  big_drop:      { label: 'Big Drop',      elevA: 52.0, elevB: 26.0, distA: 12.2, distB:  4.9, lyA: 0.08, lyB: 0.24, fov: 31.8, defaultTravel: 0.0,  yawDrift: 16.0, oscElev: 0.0, ease: 'out' },
  glide_in:      { label: 'Glide In',      elevA: 27.0, elevB: 26.5, distA:  5.8, distB:  4.8, lyA: 0.20, lyB: 0.24, fov: 31.2, defaultTravel: 0.9,  yawDrift: 12.0, oscElev: 0.0, ease: 'out' },
  small_drop:    { label: 'Small Drop',    elevA: 34.0, elevB: 25.5, distA:  6.8, distB:  4.7, lyA: 0.18, lyB: 0.24, fov: 31.2, defaultTravel: 0.0,  yawDrift: 14.0, oscElev: 0.0, ease: 'out' },
  caption_orbit: { label: 'Slow Orbit',    elevA: 26.0, elevB: 26.0, distA:  4.6, distB:  4.5, lyA: 0.24, lyB: 0.24, fov: 31.0, defaultTravel: 0.0,  yawDrift: 14.0, oscElev: 0.0 },
  closeup_pan:   { label: 'Close-Up',    elevA: 24.0, elevB: 24.0, distA:  4.3, distB:  4.2, lyA: 0.24, lyB: 0.24, fov: 31.0, defaultTravel: 0.24, yawDrift: -5.0, oscElev: 0.0 },
};

const EDITOR_CSS = `
  .studio-dock { position: absolute; bottom: 20px; left: 50%; transform: translateX(-50%); z-index: 30; width: min(94vw, 980px); padding: 10px 14px; display: flex; align-items: center; gap: 12px; }
  .studio-play { width: 30px; height: 30px; flex-shrink: 0; padding: 0; border-radius: 50%; background: #F5F2EC; border-color: #F5F2EC; color: #121212; }
  .studio-play:hover { background: #FFF; color: #000; }
  .studio-play.playing { background: #DA623E; border-color: #DA623E; color: #FFF; }
  .studio-tc { font-family: 'GSM', monospace; font-size: 11px; color: #C5BFB5; min-width: 88px; flex-shrink: 0; }
  .studio-rail-wrap { position: relative; flex: 1; min-width: 0; height: 32px; display: flex; align-items: center; cursor: pointer; }
  .studio-rail-line { position: absolute; left: 0; right: 0; top: 50%; height: 1px; background: rgba(255,255,255,0.22); pointer-events: none; }
  .studio-playhead { position: absolute; top: 4px; bottom: 4px; width: 1.5px; background: #FFF; pointer-events: none; z-index: 6; }
  .studio-playhead::before { content: ''; position: absolute; top: -2px; left: -3.5px; border-left: 4px solid transparent; border-right: 4px solid transparent; border-top: 5px solid #FFF; }

  .shot-dot-hit { position: absolute; top: 50%; transform: translate(-50%, -50%); z-index: 4; width: 20px; height: 28px; display: flex; align-items: center; justify-content: center; background: transparent; border: 0; padding: 0; cursor: pointer; }
  .shot-dot { width: 8px; height: 8px; border-radius: 50%; background: rgba(245,242,236,0.58); border: 1.5px solid #141312; transition: transform 0.13s, background 0.13s, box-shadow 0.13s; }
  .shot-dot-hit.has-ev .shot-dot { background: #DA623E; }
  .shot-dot-hit.locked .shot-dot { width: 6px; height: 6px; background: rgba(245,242,236,0.34); }
  .shot-dot-hit:hover .shot-dot { transform: scale(1.45); background: #FFF; }
  .shot-dot-hit.selected .shot-dot { transform: scale(1.5); background: #FFF; box-shadow: 0 0 0 3px rgba(218,98,62,0.88); }

  .studio-actions { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
  .studio-sep { width: 1px; height: 16px; background: rgba(255,255,255,0.12); margin: 0 3px; }
  button:disabled { opacity: 0.28; cursor: default; pointer-events: none; }
  .save-btn { border: 1px solid rgba(255,255,255,0.12); color: #8A857E; padding: 4px 9px; font-size: 11px; gap: 5px; }
  .save-btn.dirty { background: #F5F2EC; border-color: #F5F2EC; color: #121212; }
  .save-btn.dirty:hover { background: #FFF; color: #000; }
  .save-dot { width: 6px; height: 6px; border-radius: 50%; background: #63B37E; }
  .save-btn.dirty .save-dot { display: none; }
  .revert-btn { color: #D68470; border-color: transparent; padding: 4px 8px; font-size: 11px; display: none; }
  .revert-btn.show { display: inline-flex; }

  /* Compact Floating Shot Inspector Popover above the selected dot */
  .shot-pop { position: absolute; bottom: calc(100% + 12px); width: 256px; padding: 12px 14px; display: none; flex-direction: column; gap: 10px; z-index: 45; box-shadow: 0 14px 36px rgba(0,0,0,0.52); }
  .shot-pop.open { display: flex; }
  .sp-hdr { display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; color: #EAE5DC; }
  .sp-hdr-sub { font-family: 'GSM', monospace; font-size: 10.5px; color: #8A857E; }
  .sp-row { display: grid; grid-template-columns: 54px 1fr 34px; align-items: center; gap: 8px; font-size: 11px; }
  .sp-lbl { color: #9A958E; }
  .sp-val { font-family: 'GSM', monospace; font-size: 10.5px; color: #D8D2C8; text-align: right; }
  .sp-sel { width: 100%; background: #1B1A19; border: 1px solid rgba(255,255,255,0.14); border-radius: 4px; color: #F5F2EC; font: inherit; font-size: 11.5px; padding: 5px 7px; outline: none; cursor: pointer; }
  .sp-cap { font-size: 11px; color: #C5BFB5; line-height: 1.35; padding-top: 4px; border-top: 1px solid rgba(255,255,255,0.08); }

  input[type="range"] { -webkit-appearance: none; appearance: none; background: transparent; cursor: pointer; height: 18px; width: 100%; }
  input[type="range"]::-webkit-slider-runnable-track { height: 2px; background: rgba(255,255,255,0.20); border-radius: 2px; }
  input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 10px; height: 10px; border-radius: 50%; background: #F5F2EC; margin-top: -4px; border: 0; }

  /* Compact Events Checklist Popover */
  .place-chk { appearance: none; -webkit-appearance: none; width: 14px; height: 14px; margin: 2px 0 0; border: 1px solid #4A4844; border-radius: 3px; background: transparent; cursor: pointer; position: relative; }
  .place-chk:checked { background: #DA623E; border-color: #DA623E; }
  .place-chk:checked::after { content: ''; position: absolute; left: 4px; top: 1px; width: 4px; height: 8px; border: solid #FFF; border-width: 0 1.6px 1.6px 0; transform: rotate(42deg); }
  .ev-pop { position: absolute; bottom: calc(100% + 12px); right: 0; width: 340px; max-height: 55vh; display: none; flex-direction: column; z-index: 50; box-shadow: 0 14px 36px rgba(0,0,0,0.55); overflow: hidden; }
  .ev-pop.open { display: flex; }
  .ev-pop-hdr { padding: 10px 14px; border-bottom: 1px solid rgba(255,255,255,0.09); font-size: 11px; color: #9A958E; text-transform: uppercase; letter-spacing: 0.05em; display: flex; justify-content: space-between; align-items: center; }
  .ev-pop-list { overflow-y: auto; padding: 6px 0; }
  .ev-pop-row { padding: 7px 12px; display: grid; grid-template-columns: 18px 44px 1fr; gap: 8px; align-items: start; font-size: 11.5px; }
  .ev-pop-row:hover { background: rgba(255,255,255,0.04); }
  .ev-pop-yr { font-family: 'GSM', monospace; font-size: 10.5px; color: #9A958E; padding-top: 2px; }
  .ev-pop-cap { color: #E2DDD4; line-height: 1.35; outline: none; }
  .ev-pop-cap:focus { color: #FFF; background: rgba(255,255,255,0.07); padding: 1px 4px; border-radius: 2px; }

  /* Fixed-Aspect Letterboxed Stage Corner Badge (canvas itself is resized to exact WYSIWYG aspect!) */
  .crop-overlay { position: absolute; inset: 0; pointer-events: none; z-index: 12; overflow: hidden; }
  .crop-frame { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); pointer-events: none; }
  .crop-tag { position: absolute; top: 8px; right: 10px; font-family: 'GSM', monospace; font-size: 10px; color: rgba(255,255,255,0.62); text-shadow: 0 1px 3px rgba(0,0,0,0.65); letter-spacing: 0.04em; }

  /* Compact Render Button + Popover */
  .render-btn { background: #DA623E; border-color: #DA623E; color: #FFF; padding: 5px 11px; font-size: 11.5px; border-radius: 5px; }
  .render-btn:hover { background: #E4714E; border-color: #E4714E; color: #FFF; }
  .render-pop { position: absolute; bottom: calc(100% + 12px); right: 0; width: 256px; padding: 12px 14px; display: none; flex-direction: column; gap: 10px; z-index: 55; box-shadow: 0 14px 36px rgba(0,0,0,0.55); }
  .render-pop.open { display: flex; }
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
  const styleEl = document.createElement('style');
  styleEl.textContent = EDITOR_CSS;
  document.head.appendChild(styleEl);

  // Directly replace Explorer chrome with Studio Timeline chrome (entered cleanly via ?edit=1, zero mode toggle!)
  document.getElementById('horizonDock').classList.add('hidden');
  document.getElementById('viewSeg').style.display = 'none';

  // Top-right live Aspect Ratio switcher (1:1 | 16:9 | 4:3 | 9:16) — replaces [Top | 3D] in Video Studio!
  const topRight = document.querySelector('.top-right');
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

  // True Letterboxed Fixed-Aspect WYSIWYG Stage (browser-size-agnostic!)
  const cropOverlay = document.createElement('div');
  cropOverlay.className = 'crop-overlay';
  cropOverlay.innerHTML = '<div id="cropFrame" class="crop-frame"><span id="cropTag" class="crop-tag">1:1 · 1440p</span></div>';
  document.getElementById('viewport').appendChild(cropOverlay);

  const ASPECT_RATIOS = { '1:1': 1, '16:9': 16 / 9, '4:3': 4 / 3, '9:16': 9 / 16 };
  let renderAspect = '1:1', renderRes = 1440;
  function updateStageBadge() {
    const { w, h } = ctx.getStageRect ? ctx.getStageRect() : { w: 400, h: 400 };
    const cf = document.getElementById('cropFrame');
    cf.style.width = `${w}px`;
    cf.style.height = `${h}px`;
    document.getElementById('cropTag').textContent = `${renderAspect} · ${renderRes}p`;
  }
  function updateCropGuide() {
    if (ctx.setForcedAspect) ctx.setForcedAspect(ASPECT_RATIOS[renderAspect] || 1);
    updateStageBadge();
  }
  window.addEventListener('stage-resize', updateStageBadge);
  updateCropGuide();

  const dock = document.createElement('div');
  dock.className = 'glass studio-dock';
  dock.innerHTML = `
    <div id="shotPop" class="glass shot-pop"></div>
    <div id="evPop" class="glass ev-pop">
      <div class="ev-pop-hdr">
        <span>Timeline Events</span>
        <button id="evPopClose" class="icon-btn"><svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg></button>
      </div>
      <div id="evPopList" class="ev-pop-list"></div>
    </div>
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

    <button id="rewindBtn" class="icon-btn" title="Rewind to start (0.0s)"><svg class="ico" viewBox="0 0 24 24"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"/></svg></button>
    <button id="playBtn" class="studio-play" title="Play / Pause (Space)"></button>
    <span id="timecode" class="studio-tc">0.0s / 76.0s</span>
    <div id="studioRail" class="studio-rail-wrap">
      <div class="studio-rail-line"></div>
      <div id="playhead" class="studio-playhead" style="left:0%;"></div>
    </div>
    <div class="studio-actions">
      <span class="studio-sep"></span>
      <button id="addShotBtn" class="icon-btn" title="Add shot"><svg class="ico" viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg></button>
      <button id="eventsPopBtn" class="bare" title="Check/edit events in video">Events</button>
      <button id="undoBtn" class="icon-btn" title="Undo (Cmd+Z)" disabled><svg class="ico" viewBox="0 0 24 24"><path d="M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z"/></svg></button>
      <button id="revertBtn" class="revert-btn" title="Discard unsaved edits and revert to disk">Revert</button>
      <button id="saveBtn" class="save-btn" title="Save to story.json (Cmd+S)" disabled><span class="save-dot"></span><span id="saveText">Saved</span></button>
      <button id="renderBtn" class="render-btn" title="Render MP4 video">Render</button>
    </div>
  `;
  document.getElementById('viewport').appendChild(dock);

  const shotPop = document.getElementById('shotPop');
  const evPop = document.getElementById('evPop');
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
  document.getElementById('renderBtn').onclick = e => {
    e.stopPropagation(); popoverOpen = false; shotPop.classList.remove('open'); evPop.classList.remove('open');
    renderPop.classList.toggle('open');
  };

  let pollTimer = null;
  async function pollRenderStatus() {
    const st = await fetch('./api/render/status').then(r => r.json());
    const progWrap = document.getElementById('rpProgWrap'), fill = document.getElementById('rpFill');
    const stEl = document.getElementById('rpStatus'), goBtn = document.getElementById('rpGoBtn'), dl = document.getElementById('rpDlLink'), mainBtn = document.getElementById('renderBtn');
    progWrap.style.display = 'flex';
    fill.style.width = `${st.pct}%`;
    if (st.running) {
      stEl.textContent = st.stage === 'muxing' ? 'Muxing 48 kHz audio…' : (st.total ? `Rendering ${st.pct}% (${st.frame}/${st.total})` : 'Starting headless Chrome…');
      mainBtn.textContent = `${st.pct}%`;
      goBtn.disabled = true; dl.style.display = 'none';
    } else {
      clearInterval(pollTimer); pollTimer = null; goBtn.disabled = false; mainBtn.textContent = 'Render';
      if (st.stage === 'done') { stEl.textContent = `Done · ${st.fileName}`; dl.style.display = 'block'; dl.download = st.fileName || 'place_story.mp4'; }
      else if (st.stage === 'error') { stEl.textContent = `Error: ${(st.error || '').slice(0, 80)}`; }
    }
  }
  document.getElementById('rpGoBtn').onclick = async () => {
    if (isDirty()) await saveStoryNow();
    const r = await fetch(`./api/render${ctx.pq}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aspect: renderAspect, res: renderRes }) });
    if (r.ok) {
      document.getElementById('rpDlLink').style.display = 'none';
      clearInterval(pollTimer);
      pollRenderStatus();
      pollTimer = setInterval(pollRenderStatus, 750);
    }
  };
  let playing = false, curT = 0, selectedIdx = 0, popoverOpen = false;
  let savedSnapshot = JSON.stringify(ctx.getStory());
  const undoStack = [];

  const setPlaying = flag => {
    playing = flag;
    const btn = document.getElementById('playBtn');
    btn.innerHTML = playing ? PAUSE_SVG : PLAY_SVG;
    btn.classList.toggle('playing', playing);
    if (playing) { popoverOpen = false; shotPop.classList.remove('open'); }
  };
  setPlaying(false);

  const isDirty = () => JSON.stringify(ctx.getStory()) !== savedSnapshot;
  function syncDirtyUI() {
    const dirty = isDirty();
    const undoBtn = document.getElementById('undoBtn');
    const revBtn = document.getElementById('revertBtn');
    const saveBtn = document.getElementById('saveBtn');
    const saveTxt = document.getElementById('saveText');
    undoBtn.disabled = undoStack.length === 0;
    undoBtn.title = undoStack.length ? `Undo (${undoStack.length}) · Cmd+Z` : 'Nothing to undo';
    revBtn.classList.toggle('show', dirty);
    saveBtn.classList.toggle('dirty', dirty);
    saveBtn.disabled = !dirty;
    saveTxt.textContent = dirty ? 'Save' : 'Saved';
  }
  const pushUndo = () => { undoStack.push(JSON.stringify(ctx.getStory())); if (undoStack.length > 40) undoStack.shift(); };
  function scheduleSave() { syncDirtyUI(); }

  async function saveStoryNow() {
    const saveTxt = document.getElementById('saveText');
    saveTxt.textContent = 'Saving…';
    const payload = JSON.stringify(ctx.getStory());
    const r = await fetch(`./api/story${ctx.pq}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload });
    if (r.ok) { savedSnapshot = payload; syncDirtyUI(); }
  }
  function doRevert() {
    if (!isDirty()) return;
    ctx.setStory(JSON.parse(savedSnapshot));
    undoStack.length = 0;
    selectedIdx = Math.min(selectedIdx, ctx.getStory().camShots.length - 1);
    renderRail(); renderEvPop(); syncCameraToTime(curT, true); syncDirtyUI();
  }
  function doUndo() {
    if (!undoStack.length) return;
    ctx.setStory(JSON.parse(undoStack.pop()));
    selectedIdx = Math.min(selectedIdx, ctx.getStory().camShots.length - 1);
    renderRail(); renderEvPop(); syncCameraToTime(curT, true); syncDirtyUI();
  }
  document.getElementById('saveBtn').onclick = saveStoryNow;
  document.getElementById('revertBtn').onclick = doRevert;
  syncDirtyUI();

  const getTravel = sh => Math.hypot((sh.b.lxKm || 0) - (sh.a.lxKm || 0), (sh.b.lzKm || 0) - (sh.a.lzKm || 0));
  const getHeading = sh => {
    const dx = (sh.b.lxKm || 0) - (sh.a.lxKm || 0), dz = (sh.b.lzKm || 0) - (sh.a.lzKm || 0);
    return Math.hypot(dx, dz) < 1e-4 ? Math.round(sh.a.azimDeg || 0) : Math.round((Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360);
  };
  const findEventForShot = sh => (ctx.getStory().historicalEvents || []).find(ev => ev.tStart >= sh.t0 - 0.1 && ev.tEnd <= sh.t1 + 0.15);
  const placeYrNum = p => { const m = String(p.year || '').match(/\d{4}/); return m ? parseInt(m[0], 10) : 1600; };
  const matchEvent = pl => (ctx.getStory().historicalEvents || []).find(ev =>
    (Math.abs(ev.xKm - pl.xKm) < 0.08 && Math.abs(ev.zKm - pl.zKm) < 0.08 && ev.year === pl.year) ||
    ev.caption.toLowerCase() === pl.caption.toLowerCase()
  );

  function inferPreset(sh, idx) {
    const shots = ctx.getStory().camShots;
    if (idx === 0) return 'intro';
    if (idx === shots.length - 1) return 'outro';
    if (sh.preset && PRESETS[sh.preset]) return sh.preset;
    const dAz = Math.abs((sh.b.azimDeg ?? 0) - (sh.a.azimDeg ?? 0));
    if (sh.a.elevDeg > 80) return 'aerial_pan';
    if (sh.a.dist > 13) return 'wide_sweep';
    if (sh.a.dist <= 4.9) return dAz >= 10 && getTravel(sh) < 0.08 ? 'caption_orbit' : 'closeup_pan';
    if (dAz >= 18) return 'orbit';
    if (sh.a.elevDeg <= 21) return 'low_skim';
    return 'river_glide';
  }

  function applyPreset(sh, key, travelKm, headDeg) {
    const p = PRESETS[key]; if (!p) return;
    sh.preset = key; sh.ease = p.ease ?? false; sh.oscElev = p.oscElev ?? 0.0;
    const rad = headDeg * Math.PI / 180;
    const midX = ((sh.a.lxKm || 0) + (sh.b.lxKm || 0)) * 0.5, midZ = ((sh.a.lzKm || 0) + (sh.b.lzKm || 0)) * 0.5;
    const azA = (key === 'aerial_pan') ? 0.0 : (sh.a.azimDeg || 0);
    sh.a = { elevDeg: p.elevA, azimDeg: azA, dist: p.distA, lxKm: Number((midX - Math.sin(rad)*travelKm*0.5).toFixed(2)), ly: p.lyA, lzKm: Number((midZ + Math.cos(rad)*travelKm*0.5).toFixed(2)), fov: p.fov };
    sh.b = { elevDeg: p.elevB, azimDeg: azA + p.yawDrift, dist: p.distB, lxKm: Number((midX + Math.sin(rad)*travelKm*0.5).toFixed(2)), ly: p.lyB, lzKm: Number((midZ - Math.cos(rad)*travelKm*0.5).toFixed(2)), fov: p.fov };
  }

  function recomputeTimings() {
    const story = ctx.getStory();
    let cursor = 0; const oldDur = story.duration || 60;
    for (const sh of story.camShots) {
      const d = Math.max(1.2, Number((sh.t1 - sh.t0).toFixed(2)));
      sh.t0 = Number(cursor.toFixed(2)); sh.t1 = Number((cursor + d).toFixed(2));
      cursor += d;
    }
    const newDur = Number(cursor.toFixed(2)), scale = newDur / Math.max(1, oldDur);
    story.duration = newDur;
    if (story.camShots.length >= 2) story.camShots[story.camShots.length - 1].a = { ...story.camShots[story.camShots.length - 2].b };
    if (Math.abs(scale - 1) > 0.001) {
      for (const m of (story.historicalMaps || [])) m.t = Number((m.t * scale).toFixed(2));
      for (const yk of (story.yearKeys || [])) yk[0] = Number((yk[0] * scale).toFixed(2));
      if (story.liveOverlayStart !== undefined) story.liveOverlayStart = Number((story.liveOverlayStart * scale).toFixed(2));
    }
  }

  function syncCameraToTime(t, instant = false) {
    const story = ctx.getStory();
    curT = clamp(t, 0, story.duration || 60);
    const shIdx = story.camShots.findIndex(s => curT >= s.t0 && curT < s.t1);
    const sh = story.camShots[shIdx >= 0 ? shIdx : story.camShots.length - 1];
    const rawU = clamp01((curT - sh.t0) / Math.max(1e-6, sh.t1 - sh.t0));
    const u = sh.ease === 'out' ? easeOutCubic(rawU) : (sh.ease === 'in' ? easeInPow(rawU) : (sh.ease ? easeInOut(rawU) : rawU));
    const uAz = sh.ease === 'out' ? rawU : u;
    const osc = Math.sin(u * Math.PI) * (sh.oscElev || 0);
    ctx.tgt.elev = Math.min(89.5, lerp(sh.a.elevDeg, sh.b.elevDeg, u) + osc);
    ctx.tgt.azim = lerp(sh.a.azimDeg || 0, sh.b.azimDeg || 0, uAz);
    ctx.tgt.dist = lerp(sh.a.dist, sh.b.dist, u);
    ctx.tgt.lx = lerp(sh.a.lxKm || 0, sh.b.lxKm || 0, u) * ctx.KM_TO_WORLD;
    ctx.tgt.ly = lerp(sh.a.ly || 0, sh.b.ly || 0, u);
    ctx.tgt.lz = lerp(sh.a.lzKm || 0, sh.b.lzKm || 0, u) * ctx.KM_TO_WORLD;
    if (ctx.camera) {
      const fov = lerp(sh.a.fov || 31.5, sh.b.fov || 31.5, u);
      if (Math.abs(ctx.camera.fov - fov) > 0.01) { ctx.camera.fov = fov; ctx.camera.updateProjectionMatrix(); }
    }
    if (instant) Object.assign(ctx.cam, ctx.tgt);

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
    if (ev) {
      ctx.renderHoloPanel(`${ev.year ? ev.year + ' ' : ''}${ev.caption}`, ev.xKm, ev.zKm, ev.panelYawDeg ?? ctx.tgt.azim, smoothstep(0.12, 0.70, curT - ev.tStart));
      ctx.setTargetDim(smoothstep(ev.tStart, ev.tStart + 0.25, curT));
    } else {
      ctx.holoGroup.visible = false; ctx.setTargetDim(0);
    }

    document.getElementById('timecode').textContent = `${curT.toFixed(1)}s / ${(story.duration || 60).toFixed(1)}s`;
    document.getElementById('playhead').style.left = `${(curT / Math.max(1, story.duration)) * 100}%`;
  }

  function renderShotPopover() {
    if (!popoverOpen) { shotPop.classList.remove('open'); return; }
    const story = ctx.getStory(), sh = story.camShots[selectedIdx];
    if (!sh) { shotPop.classList.remove('open'); return; }
    const pKey = inferPreset(sh, selectedIdx), isLocked = (pKey === 'intro' || pKey === 'outro');
    const dur = Number((sh.t1 - sh.t0).toFixed(1)), travel = Number(getTravel(sh).toFixed(2)), head = getHeading(sh), ev = findEventForShot(sh);

    shotPop.innerHTML = `
      <div class="sp-hdr">
        <span>Shot ${selectedIdx + 1} <span class="sp-hdr-sub">${sh.t0.toFixed(1)}–${sh.t1.toFixed(1)}s</span></span>
        ${!isLocked ? `<button id="delBtn" class="icon-btn" title="Delete shot" style="color:#D68470;">${DEL_SVG}</button>` : '<span class="sp-hdr-sub">Bookend</span>'}
      </div>
      ${!isLocked ? `
        <select id="pSel" class="sp-sel">
          ${Object.entries(PRESETS).map(([k, p]) => `<option value="${k}" ${k === pKey ? 'selected' : ''}>${p.label}</option>`).join('')}
        </select>
      ` : ''}
      <div class="sp-row"><span class="sp-lbl">Duration</span><input id="sDur" type="range" min="1.5" max="9.0" step="0.2" value="${dur}" /><span class="sp-val">${dur.toFixed(1)}s</span></div>
      ${!isLocked ? `
        <div class="sp-row"><span class="sp-lbl">Travel</span><input id="sTrv" type="range" min="0.05" max="2.6" step="0.05" value="${travel}" /><span class="sp-val">${travel.toFixed(1)}k</span></div>
        <div class="sp-row"><span class="sp-lbl">Heading</span><input id="sHd" type="range" min="0" max="355" step="5" value="${head}" /><span class="sp-val">${head}°</span></div>
      ` : ''}
      ${ev ? `<div class="sp-cap">${ev.year} ${ev.caption}</div>` : ''}
    `;

    // Position cleanly above the selected dot, clamped inside dock bounds
    const rail = document.getElementById('studioRail');
    const midPct = ((sh.t0 + sh.t1) * 0.5) / Math.max(1, story.duration);
    const railRect = rail.getBoundingClientRect(), dockRect = dock.getBoundingClientRect();
    const dotX = (railRect.left - dockRect.left) + midPct * railRect.width;
    const popW = 256;
    const clampedX = Math.max(8, Math.min(dockRect.width - popW - 8, dotX - popW * 0.5));
    shotPop.style.left = `${clampedX}px`;
    shotPop.classList.add('open');

    document.getElementById('sDur').onmousedown = pushUndo;
    document.getElementById('sDur').oninput = e => { sh.t1 = sh.t0 + parseFloat(e.target.value); if (ev) ev.tEnd = sh.t1; recomputeTimings(); renderRail(); syncCameraToTime(curT, true); scheduleSave(); };
    if (!isLocked) {
      document.getElementById('pSel').onchange = e => { pushUndo(); applyPreset(sh, e.target.value, PRESETS[e.target.value].defaultTravel, head); renderRail(); syncCameraToTime(sh.t0 + 0.1, false); scheduleSave(); };
      document.getElementById('sTrv').onmousedown = pushUndo;
      document.getElementById('sTrv').oninput = e => { applyPreset(sh, pKey, parseFloat(e.target.value), head); renderRail(); syncCameraToTime(curT, true); scheduleSave(); };
      document.getElementById('sHd').onmousedown = pushUndo;
      document.getElementById('sHd').oninput = e => { applyPreset(sh, pKey, travel, parseFloat(e.target.value)); renderRail(); syncCameraToTime(curT, true); scheduleSave(); };
      document.getElementById('delBtn').onclick = () => {
        pushUndo();
        if (ev) story.historicalEvents = story.historicalEvents.filter(x => x !== ev);
        story.camShots.splice(selectedIdx, 1); selectedIdx = Math.max(0, selectedIdx - 1);
        recomputeTimings(); renderRail(); renderEvPop(); syncCameraToTime(story.camShots[selectedIdx].t0 + 0.1, false); scheduleSave();
      };
    }
  }

  function renderRail() {
    const story = ctx.getStory(), rail = document.getElementById('studioRail');
    rail.querySelectorAll('.shot-dot-hit').forEach(n => n.remove());
    const total = Math.max(1, story.duration || 60);
    story.camShots.forEach((sh, idx) => {
      const pKey = inferPreset(sh, idx), ev = findEventForShot(sh), isLocked = (pKey === 'intro' || pKey === 'outro');
      const pct = (((sh.t0 + sh.t1) * 0.5) / total) * 100;
      const btn = document.createElement('button');
      btn.className = `shot-dot-hit ${idx === selectedIdx ? 'selected' : ''} ${ev ? 'has-ev' : ''} ${isLocked ? 'locked' : ''}`;
      btn.style.left = `${pct}%`;
      btn.title = ev ? `${ev.year} ${ev.caption}` : `Shot ${idx + 1} (${isLocked ? pKey : PRESETS[pKey].label})`;
      btn.innerHTML = '<span class="shot-dot"></span>';
      btn.onclick = e => {
        e.stopPropagation();
        evPop.classList.remove('open');
        const already = (selectedIdx === idx && popoverOpen);
        selectedIdx = idx; popoverOpen = !already;
        setPlaying(false);
        renderRail();
        syncCameraToTime(sh.t0 + Math.min(0.35, (sh.t1 - sh.t0) * 0.25), false);
      };
      rail.appendChild(btn);
    });
    renderShotPopover();
  }

  // Click anywhere on the rail line to scrub directly
  document.getElementById('studioRail').onclick = e => {
    if (e.target.closest('.shot-dot-hit')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = clamp01((e.clientX - rect.left) / Math.max(1, rect.width));
    setPlaying(false); popoverOpen = false; shotPop.classList.remove('open');
    syncCameraToTime(frac * (ctx.getStory().duration || 60), false);
  };

  function togglePlaceInTimeline(pl, checked) {
    const story = ctx.getStory(); pushUndo();
    const existing = matchEvent(pl);
    if (!checked && existing) {
      const sIdx = story.camShots.findIndex(sh => existing.tStart >= sh.t0 - 0.1 && existing.tEnd <= sh.t1 + 0.15);
      story.historicalEvents = story.historicalEvents.filter(x => x !== existing);
      if (sIdx > 0 && sIdx < story.camShots.length - 1) story.camShots.splice(sIdx, 1);
      recomputeTimings();
    } else if (checked && !existing) {
      const yr = placeYrNum(pl);
      let insertAt = Math.min(2, story.camShots.length - 1);
      for (let i = 1; i < story.camShots.length - 1; i++) {
        const ev = findEventForShot(story.camShots[i]);
        if (ev && placeYrNum(ev) <= yr) insertAt = i + 1;
      }
      insertAt = Math.max(1, Math.min(story.camShots.length - 1, insertAt));
      const az = pl.azim ?? 14, el = pl.elev ?? 26;
      story.camShots.splice(insertAt, 0, {
        t0: 0, t1: 3.8, oscElev: 0.0, ease: false, preset: 'caption_orbit',
        a: { elevDeg: el, azimDeg: az - 7, dist: 4.6, lxKm: Number(pl.xKm.toFixed(2)), ly: 0.24, lzKm: Number(pl.zKm.toFixed(2)), fov: 31.0 },
        b: { elevDeg: el, azimDeg: az + 7, dist: 4.5, lxKm: Number(pl.xKm.toFixed(2)), ly: 0.24, lzKm: Number(pl.zKm.toFixed(2)), fov: 31.0 },
      });
      recomputeTimings();
      const placed = story.camShots[insertAt];
      story.historicalEvents.push({ year: pl.year, caption: pl.caption, xKm: pl.xKm, zKm: pl.zKm, panelYawDeg: az, isAreaWide: false, tStart: Number((placed.t0 + 0.25).toFixed(2)), tEnd: placed.t1, highlightWords: [], accentKind: 0 });
      story.historicalEvents.sort((a, b) => a.tStart - b.tStart);
      selectedIdx = insertAt;
    }
    renderRail(); renderEvPop();
    syncCameraToTime(story.camShots[Math.min(selectedIdx, story.camShots.length - 1)].t0 + 0.25, false);
    scheduleSave();
  }

  function renderEvPop() {
    const list = document.getElementById('evPopList');
    list.innerHTML = '';
    for (const pl of ctx.places) {
      const ev = matchEvent(pl);
      const row = document.createElement('div');
      row.className = 'ev-pop-row';
      row.innerHTML = `<input type="checkbox" class="place-chk" ${ev ? 'checked' : ''} /><span class="ev-pop-yr">${String(pl.year || '').replace(':', '')}</span><span class="ev-pop-cap" contenteditable="true" spellcheck="false">${ev ? ev.caption : pl.caption}</span>`;
      row.querySelector('.place-chk').onchange = e => togglePlaceInTimeline(pl, e.target.checked);
      const capEl = row.querySelector('.ev-pop-cap');
      capEl.onblur = () => {
        const txt = capEl.textContent.trim(); if (!txt) return;
        pl.caption = txt;
        const curEv = matchEvent(pl);
        if (curEv) { pushUndo(); curEv.caption = txt; renderRail(); scheduleSave(); }
      };
      list.appendChild(row);
    }
  }

  document.getElementById('evPopClose').onclick = () => evPop.classList.remove('open');
  document.getElementById('eventsPopBtn').onclick = e => { e.stopPropagation(); popoverOpen = false; shotPop.classList.remove('open'); renderEvPop(); evPop.classList.toggle('open'); };
  document.getElementById('rewindBtn').onclick = () => {
    setPlaying(false);
    selectedIdx = 0;
    popoverOpen = false; shotPop.classList.remove('open');
    renderRail();
    syncCameraToTime(0, true);
  };
  document.getElementById('playBtn').onclick = () => setPlaying(!playing);
  document.getElementById('addShotBtn').onclick = () => {
    const story = ctx.getStory(); pushUndo();
    const insertAt = Math.max(1, Math.min(story.camShots.length - 1, selectedIdx + 1)), ref = story.camShots[insertAt - 1];
    story.camShots.splice(insertAt, 0, { t0: ref.t1, t1: ref.t1 + 3.2, oscElev: 0.0, ease: false, preset: 'low_skim', a: { elevDeg: 19.5, azimDeg: 0, dist: 5.7, lxKm: 0, ly: 0.14, lzKm: 0.5, fov: 31.2 }, b: { elevDeg: 20.0, azimDeg: 1.5, dist: 5.7, lxKm: 0, ly: 0.14, lzKm: -1.1, fov: 31.2 } });
    selectedIdx = insertAt; popoverOpen = true;
    recomputeTimings(); renderRail(); syncCameraToTime(story.camShots[selectedIdx].t0 + 0.1, false); scheduleSave();
  };
  document.getElementById('undoBtn').onclick = doUndo;

  window.addEventListener('keydown', e => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || document.activeElement?.getAttribute('contenteditable') === 'true') return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (isDirty()) saveStoryNow(); }
    if (e.code === 'Space') { e.preventDefault(); setPlaying(!playing); }
    if (e.key === 'Escape') { popoverOpen = false; shotPop.classList.remove('open'); evPop.classList.remove('open'); renderPop.classList.remove('open'); }
  });

  // Shot-editing drag/wheel hooks directly on the 3D canvas
  let shotDrag = null;
  ctx.setDragHook({
    onDown: e => {
      popoverOpen = false; shotPop.classList.remove('open'); evPop.classList.remove('open'); renderPop.classList.remove('open');
      const sh = ctx.getStory().camShots[selectedIdx], pKey = inferPreset(sh, selectedIdx);
      if (pKey === 'intro' || pKey === 'outro') return true;
      setPlaying(false); pushUndo();
      shotDrag = { x: e.clientX, y: e.clientY, orbit: e.shiftKey || e.button === 2, a0: { ...sh.a }, b0: { ...sh.b } };
      return true;
    },
    onMove: e => {
      if (!shotDrag) return false;
      const sh = ctx.getStory().camShots[selectedIdx], dx = e.clientX - shotDrag.x, dy = e.clientY - shotDrag.y;
      if (shotDrag.orbit) {
        const dAz = -dx * 0.35, dEl = dy * 0.22;
        sh.a.azimDeg = Number((shotDrag.a0.azimDeg + dAz).toFixed(1)); sh.b.azimDeg = Number((shotDrag.b0.azimDeg + dAz).toFixed(1));
        sh.a.elevDeg = Number(clamp(shotDrag.a0.elevDeg + dEl, 14, 89.4).toFixed(1)); sh.b.elevDeg = Number(clamp(shotDrag.b0.elevDeg + dEl, 14, 89.4).toFixed(1));
      } else {
        const az = (shotDrag.a0.azimDeg || 0) * Math.PI / 180, sc = (shotDrag.a0.dist || 6) * 0.0011;
        const rx = -dx * sc, rz = -dy * sc;
        const dX = rx * Math.cos(az) + rz * Math.sin(az), dZ = -rx * Math.sin(az) + rz * Math.cos(az);
        sh.a.lxKm = Number((shotDrag.a0.lxKm + dX).toFixed(2)); sh.a.lzKm = Number((shotDrag.a0.lzKm + dZ).toFixed(2));
        sh.b.lxKm = Number((shotDrag.b0.lxKm + dX).toFixed(2)); sh.b.lzKm = Number((shotDrag.b0.lzKm + dZ).toFixed(2));
      }
      syncCameraToTime(curT, true); return true;
    },
    onUp: () => { if (shotDrag) { scheduleSave(); shotDrag = null; } },
  });
  ctx.setWheelHook(factor => {
    const sh = ctx.getStory().camShots[selectedIdx], pKey = inferPreset(sh, selectedIdx);
    if (pKey === 'intro' || pKey === 'outro') return true;
    sh.a.dist = Number(clamp(sh.a.dist * factor, 3.2, 26.0).toFixed(2));
    sh.b.dist = Number(clamp(sh.b.dist * factor, 3.2, 26.0).toFixed(2));
    syncCameraToTime(curT, true); scheduleSave(); return true;
  });
  ctx.setAnimateHook(dt => {
    if (playing) {
      let nextT = curT + dt; if (nextT >= ctx.getStory().duration) nextT = 0;
      syncCameraToTime(nextT, true); return true;
    }
    return false;
  });

  // Start cleanly at 0.0s
  renderRail();
  syncCameraToTime(0, true);
}
