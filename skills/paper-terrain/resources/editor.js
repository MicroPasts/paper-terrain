/**
 * Paper Terrain — Local Director Preview, Live Places Choreographer & 3D Flight-Path Visualizer
 * (loaded ONLY when ?edit=1 on local studio.mjs).
 * Features true letterboxed WYSIWYG aspect framing, 3D Flight-Path Overview (thick coral 3D spline +
 * wireframe camera frustum + all landmark pins), Places checklist popover with instant on-the-fly
 * 4-rule runtime flight-path choreography, explicit Save/Revert, and 1-click Render MP4.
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
  .studio-dock { position: absolute; bottom: 20px; left: 50%; transform: translateX(-50%); z-index: 30; width: min(94vw, 960px); padding: 10px 14px; display: flex; align-items: center; gap: 10px; }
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

  .studio-actions { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
  .studio-sep { width: 1px; height: 16px; background: rgba(255,255,255,0.12); margin: 0 2px; }
  button:disabled { opacity: 0.28; cursor: default; pointer-events: none; }
  .save-btn { border: 1px solid rgba(255,255,255,0.12); color: #8A857E; padding: 4px 9px; font-size: 11px; gap: 5px; display: none; }
  .save-btn.dirty { display: inline-flex; background: #F5F2EC; border-color: #F5F2EC; color: #121212; }
  .save-btn.dirty:hover { background: #FFF; color: #000; }
  .revert-btn { color: #D68470; border-color: transparent; padding: 4px 8px; font-size: 11px; display: none; }
  .revert-btn.show { display: inline-flex; }

  /* Compact Places Checklist Popover */
  .place-chk { appearance: none; -webkit-appearance: none; width: 14px; height: 14px; margin: 2px 0 0; border: 1px solid #4A4844; border-radius: 3px; background: transparent; cursor: pointer; position: relative; flex-shrink: 0; }
  .place-chk:checked { background: #DA623E; border-color: #DA623E; }
  .place-chk:checked::after { content: ''; position: absolute; left: 4px; top: 1px; width: 4px; height: 8px; border: solid #FFF; border-width: 0 1.6px 1.6px 0; transform: rotate(42deg); }
  .ev-pop { position: absolute; bottom: calc(100% + 12px); right: 0; width: 360px; max-height: 58vh; display: none; flex-direction: column; z-index: 50; box-shadow: 0 14px 36px rgba(0,0,0,0.55); overflow: hidden; }
  .ev-pop.open { display: flex; }
  .ev-pop-hdr { padding: 10px 14px; border-bottom: 1px solid rgba(255,255,255,0.09); font-size: 11px; color: #9A958E; text-transform: uppercase; letter-spacing: 0.05em; display: flex; justify-content: space-between; align-items: center; }
  .ev-pop-list { overflow-y: auto; padding: 6px 0; }
  .ev-pop-row { padding: 7px 12px; display: grid; grid-template-columns: 18px 54px 1fr; gap: 8px; align-items: start; font-size: 11.5px; }
  .ev-pop-row:hover { background: rgba(255,255,255,0.04); }
  .ev-pop-yr { font-family: 'GSM', monospace; font-size: 10.5px; color: #9A958E; padding-top: 2px; }
  .ev-pop-cap { color: #E2DDD4; line-height: 1.35; outline: none; }
  .ev-pop-cap:focus { color: #FFF; background: rgba(255,255,255,0.07); padding: 1px 4px; border-radius: 2px; }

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

  /* Compact Pacing Popover (Camera Speed + Caption Hold) */
  .pace-pop { position: absolute; bottom: calc(100% + 12px); right: 110px; width: 252px; padding: 12px 14px; display: none; flex-direction: column; gap: 12px; z-index: 52; box-shadow: 0 14px 36px rgba(0,0,0,0.55); }
  .pace-pop.open { display: flex; }
  .pace-row { display: flex; flex-direction: column; gap: 6px; }
  .pace-lbl { display: flex; justify-content: space-between; align-items: baseline; font-size: 11.5px; color: #E2DDD4; }
  .pace-val { font-family: 'GSM', monospace; font-size: 11px; color: #F5F2EC; }
  .pace-rng { width: 100%; accent-color: #DA623E; cursor: pointer; height: 4px; }
  .pace-scale { display: flex; justify-content: space-between; font-family: 'GSM', monospace; font-size: 9.5px; color: #7A756E; }
  .ev-pop-list.dimmed { opacity: 0.36; pointer-events: none; }
`;

/**
 * 4-Rule Runtime Flight-Path Choreographer:
 * Dynamically computes a smooth, zero-cut continuous 3D flightPath + caption windows + map era crossfades
 * for ANY subset of checked places (0..N), cameraSpeed (0.5x..4.0x), and captionHold (1.5s..6.0s) in < 1 ms!
 */
function buildFlightPath(events, story, opts = {}) {
  const halfKm = story.halfKm || 5.4;
  const maps = story.historicalMaps || [];
  const camSpd = clamp(Number(opts.cameraSpeed ?? story.studioSettings?.cameraSpeed ?? 1.0) || 1.0, 0.5, 4.0);
  const capHold = clamp(Number(opts.captionHold ?? story.studioSettings?.captionHold ?? 3.55) || 3.55, 1.5, 6.0);
  const showPlaces = (opts.showPlaces ?? story.studioSettings?.showPlaces) !== false;
  const activeEvents = showPlaces ? events : [];
  const leg = sec => sec / camSpd;
  const rnd = n => Number(n.toFixed(3));
  const rnd1 = n => Number(n.toFixed(1));
  const rnd2 = n => Number(n.toFixed(2));

  const scenicPairs = [
    [[-0.26, -0.20], [ 0.22, -0.14]],
    [[ 0.24, -0.10], [ 0.10,  0.24]],
    [[ 0.18,  0.22], [-0.22,  0.16]],
    [[-0.24,  0.14], [-0.12, -0.22]],
    [[-0.16, -0.22], [ 0.22,  0.10]],
    [[ 0.22,  0.12], [-0.18, -0.14]],
    [[-0.20,  0.18], [ 0.18, -0.18]],
  ];

  // Symmetrical opening descent (azim locked to 0.0!) -> ambient panoramic sweep
  const tOpen1 = rnd2(leg(2.8)), tOpen2 = rnd2(leg(5.3));
  const fp = [
    { t: 0.0,    elevDeg: 89.4, azimDeg: 0.0,  dist: 26.8, lxKm: 0.0, ly: 0.0,  lzKm: 0.0, fov: 33.5, hold: true },
    { t: tOpen1, elevDeg: 52.0, azimDeg: 0.0,  dist: 15.6, lxKm: 0.0, ly: 0.06, lzKm: rnd(-halfKm * 0.06), fov: 32.4, hold: false },
    { t: tOpen2, elevDeg: 48.0, azimDeg: 14.0, dist: 13.8, lxKm: rnd(halfKm * 0.16), ly: 0.07, lzKm: rnd(-halfKm * 0.18), fov: 32.2, hold: false },
  ];

  let t = tOpen2, curAz = 14.0;
  const aerialMids = [];

  if (!activeEvents.length) {
    // Rule 4: Pure serene landscape tour when Places are toggled off or 0 places are checked
    t += leg(4.2); aerialMids.push(rnd2(t));
    fp.push({ t: rnd2(t), elevDeg: 89.4, azimDeg: 0.0, dist: 17.6, lxKm: rnd(-halfKm * 0.20), ly: 0.0, lzKm: rnd(-halfKm * 0.14), fov: 32.8, hold: false });
    t += leg(4.8); aerialMids.push(rnd2(t));
    fp.push({ t: rnd2(t), elevDeg: 46.0, azimDeg: 18.0, dist: 13.2, lxKm: rnd(halfKm * 0.16), ly: 0.08, lzKm: rnd(halfKm * 0.14), fov: 32.2, hold: false });
    t += leg(4.6); aerialMids.push(rnd2(t));
    fp.push({ t: rnd2(t), elevDeg: 89.4, azimDeg: 0.0, dist: 17.6, lxKm: rnd(halfKm * 0.18), ly: 0.0, lzKm: rnd(-halfKm * 0.12), fov: 32.8, hold: false });
    t += leg(4.2); aerialMids.push(rnd2(t));
    fp.push({ t: rnd2(t), elevDeg: 48.0, azimDeg: 22.0, dist: 13.4, lxKm: 0.0, ly: 0.06, lzKm: 0.0, fov: 32.2, hold: false });
    curAz = 22.0;
  } else {
    const baseCycle = ['high_overhead', 'low_swerve', 'mid_orbit', 'low_swerve', 'high_overhead', 'mid_orbit'];
    const nMidMaps = Math.max(0, maps.length - 2);
    // Determine which inter-event legs should anchor an elevated era crossfade (Rule 2)
    const eraLegs = new Set();
    if (nMidMaps > 0 && activeEvents.length > 1) {
      for (let mi = 0; mi < nMidMaps; mi++) {
        const legIdx = Math.max(1, Math.min(activeEvents.length - 1, Math.round(((mi + 0.5) * (activeEvents.length - 1)) / nMidMaps)));
        eraLegs.add(legIdx);
      }
    }

    let lastPhrase = '';
    for (let idx = 0; idx < activeEvents.length; idx++) {
      const ev = activeEvents[idx];
      if (idx === 0) {
        t += leg(3.1); curAz += 10.0;
      } else {
        const prev = activeEvents[idx - 1];
        const distKm = Math.hypot((ev.xKm || 0) - (prev.xKm || 0), (ev.zKm || 0) - (prev.zKm || 0));
        const normDist = distKm / Math.max(0.1, halfKm);
        let phrase = baseCycle[(idx - 1) % baseCycle.length];

        // Rule 1 (Distance-Aware) & Rule 2 (Era-Crossfade Anchoring)
        if (eraLegs.has(idx) && phrase === 'low_swerve') {
          phrase = (lastPhrase === 'high_overhead') ? 'mid_orbit' : 'high_overhead';
        } else if (normDist < 0.20) {
          phrase = eraLegs.has(idx) ? 'high_overhead' : 'short_glide';
        } else if (normDist > 0.50 && phrase === 'high_overhead' && !eraLegs.has(idx)) {
          phrase = 'low_swerve';
        }
        lastPhrase = phrase;

        const [[ax, azK], [bx, bzK]] = scenicPairs[(idx - 1) % scenicPairs.length];
        const dirSign = (idx % 3 !== 0) ? 1.0 : -1.0;

        if (phrase === 'short_glide') {
          t += leg(2.2); curAz += 12.0 * dirSign;
          aerialMids.push(rnd2(t - leg(1.1)));
        } else if (phrase === 'high_overhead') {
          t += leg(2.4); curAz = rnd1(curAz * 0.25); const tA = rnd2(t);
          fp.push({ t: tA, elevDeg: 89.4, azimDeg: curAz, dist: 17.6, lxKm: rnd(ax * halfKm * 0.7), ly: 0.0, lzKm: rnd(azK * halfKm * 0.7), fov: 32.8, hold: false });
          t += leg(3.2); const tB = rnd2(t);
          aerialMids.push(rnd2(0.5 * (tA + tB)));
          fp.push({ t: tB, elevDeg: 89.4, azimDeg: curAz, dist: 17.6, lxKm: rnd(bx * halfKm * 0.7), ly: 0.0, lzKm: rnd(bzK * halfKm * 0.7), fov: 32.8, hold: false });
          t += leg(2.4); curAz += 18.0 * dirSign;
          fp.push({ t: rnd2(t), elevDeg: 48.0, azimDeg: rnd1(curAz), dist: 10.2, lxKm: rnd(0.5 * (bx * halfKm * 0.7 + ev.xKm)), ly: 0.12, lzKm: rnd(0.5 * (bzK * halfKm * 0.7 + ev.zKm)), fov: 31.8, hold: false });
          t += leg(2.3); curAz += 10.0 * dirSign;
        } else if (phrase === 'low_swerve') {
          const mx = rnd(0.5 * (prev.xKm + ev.xKm) + ax * halfKm * 0.45);
          const mz = rnd(0.5 * (prev.zKm + ev.zKm) + azK * halfKm * 0.45);
          t += leg(2.5); curAz += 22.0 * dirSign; const tM = rnd2(t);
          aerialMids.push(tM);
          fp.push({ t: tM, elevDeg: 24.0, azimDeg: rnd1(curAz), dist: 6.4, lxKm: mx, ly: 0.18, lzKm: mz, fov: 31.4, hold: false });
          t += leg(2.8); curAz += 16.0 * dirSign;
        } else {
          t += leg(2.3); curAz += 12.0 * dirSign; const tA = rnd2(t);
          fp.push({ t: tA, elevDeg: 54.0, azimDeg: rnd1(curAz), dist: 14.8, lxKm: rnd(ax * halfKm), ly: 0.06, lzKm: rnd(azK * halfKm), fov: 32.4, hold: false });
          t += leg(3.1); curAz += 28.0 * dirSign; const tB = rnd2(t);
          aerialMids.push(rnd2(0.5 * (tA + tB)));
          fp.push({ t: tB, elevDeg: 50.0, azimDeg: rnd1(curAz), dist: 14.2, lxKm: rnd(bx * halfKm), ly: 0.06, lzKm: rnd(bzK * halfKm), fov: 32.2, hold: false });
          t += leg(2.8); curAz += 10.0 * dirSign;
        }
      }

      // Caption linger time is ALWAYS respected independently of cameraSpeed!
      const arriveT = rnd2(t), departT = rnd2(t + capHold);
      const orbitDelta = (idx % 2 === 0) ? 14.0 : -14.0;
      const endAz = rnd1(curAz + orbitDelta);

      fp.push({ t: arriveT, elevDeg: 26.0, azimDeg: rnd1(curAz), dist: 4.9, lxKm: rnd(ev.xKm), ly: 0.24, lzKm: rnd(ev.zKm), fov: 31.0, hold: true });
      fp.push({ t: departT, elevDeg: 25.5, azimDeg: endAz,       dist: 4.8, lxKm: rnd(ev.xKm), ly: 0.24, lzKm: rnd(ev.zKm), fov: 31.0, hold: true });

      ev.tStart = rnd2(arriveT + 0.08);
      ev.tEnd = rnd2(departT + 0.35);
      ev.panelYawDeg = rnd1((curAz + endAz) * 0.5);
      curAz = endAz; t = departT;
    }
  }

  // Final panoramic cruise as 2026 modern map crossfades in -> symmetrical climb to overhead
  t += leg(2.5); const modernT = rnd2(t - leg(0.5));
  fp.push({ t: rnd2(t), elevDeg: 52.0, azimDeg: rnd1(curAz * 0.4), dist: 14.6, lxKm: rnd(-halfKm * 0.10), ly: 0.06, lzKm: rnd(halfKm * 0.10), fov: 32.2, hold: false });
  t += leg(2.9);
  fp.push({ t: rnd2(t), elevDeg: 58.0, azimDeg: 0.0, dist: 16.4, lxKm: 0.0, ly: 0.05, lzKm: 0.0, fov: 32.6, hold: false });
  t += leg(3.2); const totalDur = rnd2(t);
  fp.push({ t: totalDur, elevDeg: 89.4, azimDeg: 0.0, dist: 28.8, lxKm: 0.0, ly: 0.0, lzKm: 0.0, fov: 33.5, hold: true });

  // Sync map crossfades (gently scaled with speed so fast cuts don't overlap)
  const fadeScale = Math.sqrt(camSpd);
  if (maps.length >= 2) {
    maps[0].t = 0.0; maps[0].fadeDur = 0.0;
    maps[maps.length - 1].t = modernT; maps[maps.length - 1].fadeDur = rnd2(1.9 / fadeScale);
    const midMaps = maps.slice(1, -1);
    midMaps.forEach((m, mi) => {
      const cIdx = aerialMids.length ? Math.max(0, Math.min(aerialMids.length - 1, Math.round(((mi + 0.5) * aerialMids.length) / midMaps.length) - 1)) : 0;
      m.t = aerialMids.length ? rnd2(Math.max(leg(3.6), aerialMids[cIdx] - leg(0.8))) : rnd2(((mi + 1) / (midMaps.length + 1)) * modernT);
      m.fadeDur = rnd2(1.7 / fadeScale);
    });
  }

  // Rescale yearKeys proportionally
  const oldDur = Math.max(1, story.duration || 80);
  const scale = totalDur / oldDur;
  for (const yk of (story.yearKeys || [])) yk[0] = rnd2(yk[0] * scale);
  if (story.yearKeys?.length) story.yearKeys[story.yearKeys.length - 1][0] = totalDur;

  story.studioSettings = { cameraSpeed: camSpd, captionHold: capHold, showPlaces };
  story.duration = totalDur;
  story.liveOverlayStart = modernT;
  story.historicalEvents = activeEvents;
  story.flightPath = fp;
  story.captionHardCutOut = false;
}

export function mountEditor(ctx) {
  const { THREE, scene, elevAtKm } = ctx;
  const styleEl = document.createElement('style');
  styleEl.textContent = EDITOR_CSS;
  document.head.appendChild(styleEl);

  document.getElementById('horizonDock').classList.add('hidden');
  document.getElementById('viewSeg').style.display = 'none';

  // Top-right: [ Camera | 3D Path ] + [ 1:1 | 16:9 | 4:3 | 9:16 ]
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

  // Bottom Studio Dock: Rewind · Play · Timecode · Scrub Bar · Places · Revert/Save · Render
  const dock = document.createElement('div');
  dock.className = 'glass studio-dock';
  dock.innerHTML = `
    <div id="studioTip" class="studio-tip"></div>
    <div id="pacePop" class="glass pace-pop">
      <div class="sp-hdr"><span>Pacing</span><button id="paceResetBtn" class="bare" style="font-size:10.5px;padding:2px 6px;">Reset</button></div>
      <div class="pace-row">
        <div class="pace-lbl"><span>Camera Speed</span><span id="paceSpdVal" class="pace-val">1.0×</span></div>
        <input id="paceSpdRng" class="pace-rng" type="range" min="0.5" max="4.0" step="0.25" value="1.0" />
        <div class="pace-scale"><span>0.5×</span><span>1×</span><span>2×</span><span>3×</span><span>4×</span></div>
      </div>
      <div class="pace-row">
        <div class="pace-lbl"><span>Caption Hold</span><span id="paceHoldVal" class="pace-val">3.6s</span></div>
        <input id="paceHoldRng" class="pace-rng" type="range" min="1.5" max="6.0" step="0.25" value="3.55" />
        <div class="pace-scale"><span>1.5s</span><span>3.6s</span><span>6.0s</span></div>
      </div>
    </div>
    <div id="evPop" class="glass ev-pop">
      <div class="ev-pop-hdr">
        <span id="evPopCount">Places in Video</span>
        <div style="display:flex;align-items:center;gap:8px;">
          <input id="placesMasterSw" type="checkbox" class="sw" checked title="Temporarily hide all places for a pure map tour without losing your selections" />
          <button id="evPopClose" class="icon-btn"><svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg></button>
        </div>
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

    <button id="rewindBtn" class="icon-btn" title="Rewind to 0.0s"><svg class="ico" viewBox="0 0 24 24"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"/></svg></button>
    <button id="playBtn" class="studio-play" title="Play / Pause (Space)"></button>
    <span id="timecode" class="studio-tc">0.0s / 82.0s</span>
    <div id="studioRail" class="studio-rail-wrap">
      <div class="studio-rail-line"></div>
      <div id="playhead" class="studio-playhead" style="left:0%;"></div>
    </div>
    <div class="studio-actions">
      <span class="studio-sep"></span>
      <button id="pacePopBtn" class="bare" title="Camera speed & caption linger duration">Pacing</button>
      <button id="placesPopBtn" class="bare" title="Check/uncheck places or toggle them off temporarily">Places</button>
      <button id="revertBtn" class="revert-btn" title="Discard unsaved changes">Revert</button>
      <button id="saveBtn" class="save-btn" title="Save to story.json (Cmd+S)"><span id="saveText">Save</span></button>
      <button id="renderBtn" class="render-btn" title="Render MP4 video">Render</button>
    </div>
  `;
  document.getElementById('viewport').appendChild(dock);

  const pacePop = document.getElementById('pacePop');
  const evPop = document.getElementById('evPop');
  const renderPop = document.getElementById('renderPop');

  // Explicit Save / Revert state
  let savedSnapshot = JSON.stringify(ctx.getStory());
  const isDirty = () => JSON.stringify(ctx.getStory()) !== savedSnapshot;
  function syncDirtyUI() {
    const dirty = isDirty();
    document.getElementById('saveBtn').classList.toggle('dirty', dirty);
    document.getElementById('revertBtn').classList.toggle('show', dirty);
    document.getElementById('saveText').textContent = 'Save';
  }
  async function saveStoryNow() {
    if (!isDirty()) return;
    document.getElementById('saveText').textContent = 'Saving…';
    const payload = JSON.stringify(ctx.getStory());
    const r = await fetch(`./api/story${ctx.pq}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload });
    if (r.ok) { savedSnapshot = payload; syncDirtyUI(); }
  }
  function doRevert() {
    if (!isDirty()) return;
    ctx.setStory(JSON.parse(savedSnapshot));
    rebuildPathViz(); renderTimelineMarkers(); renderPlacesPopover(); syncPacingUI();
    syncCameraToTime(Math.min(curT, ctx.getStory().duration || 80), true);
    syncDirtyUI();
  }
  document.getElementById('saveBtn').onclick = saveStoryNow;
  document.getElementById('revertBtn').onclick = doRevert;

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
  document.getElementById('renderBtn').onclick = e => { e.stopPropagation(); pacePop.classList.remove('open'); evPop.classList.remove('open'); renderPop.classList.toggle('open'); };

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
    if (isDirty()) await saveStoryNow();
    const r = await fetch(`./api/render${ctx.pq}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aspect: renderAspect, res: renderRes }) });
    if (r.ok) { document.getElementById('rpDlLink').style.display = 'none'; clearInterval(pollTimer); pollRenderStatus(); pollTimer = setInterval(pollRenderStatus, 750); }
  };

  // --- Continuous C-infinity Flight-Path Sampler (100% identical to viewer.html!) ---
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

  // --- Dynamic 3D Flight-Path Visualizer Group (rebuilds live whenever Places change!) ---
  const vizGroup = new THREE.Group();
  vizGroup.visible = false;
  scene.add(vizGroup);
  const pathStaticGroup = new THREE.Group();
  vizGroup.add(pathStaticGroup);

  function rebuildPathViz() {
    while (pathStaticGroup.children.length) {
      const ch = pathStaticGroup.children[0];
      if (ch.geometry) ch.geometry.dispose();
      pathStaticGroup.remove(ch);
    }
    const story = ctx.getStory(), dur = story.duration || 75;
    const samples = 240, camPts = [], tgtPts = [];
    for (let i = 0; i <= samples; i++) {
      const c = sampleStoryCam((i / samples) * dur);
      camPts.push(camPoseToPos(c));
      tgtPts.push(new THREE.Vector3(c.lx, c.ly + 0.08, c.lz));
    }
    const camCurve = new THREE.CatmullRomCurve3(camPts);
    pathStaticGroup.add(new THREE.Mesh(new THREE.TubeGeometry(camCurve, 280, 0.068, 8, false), new THREE.MeshBasicMaterial({ color: 0xFF6B42 })));
    const tgtCurve = new THREE.CatmullRomCurve3(tgtPts);
    pathStaticGroup.add(new THREE.Mesh(new THREE.TubeGeometry(tgtCurve, 200, 0.024, 6, false), new THREE.MeshBasicMaterial({ color: 0xF5F2EC, transparent: true, opacity: 0.55 })));

    const pinMat = new THREE.MeshBasicMaterial({ color: 0xDA623E });
    const stemMat = new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.72 });
    for (const ev of (story.historicalEvents || [])) {
      const xW = ev.xKm * ctx.KM_TO_WORLD, zW = ev.zKm * ctx.KM_TO_WORLD, yG = elevAtKm ? elevAtKm(ev.xKm, ev.zKm) : 0.1;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.45, 8), stemMat);
      stem.position.set(xW, yG + 0.225, zW);
      pathStaticGroup.add(stem);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 16), pinMat);
      dot.position.set(xW, yG + 0.48, zW);
      pathStaticGroup.add(dot);
    }
  }
  rebuildPathViz();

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
    frustumGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(edges.map(idx => v[idx])), new THREE.LineBasicMaterial({ color: 0xFFFFFF })));
    frustumGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 14), new THREE.MeshBasicMaterial({ color: 0xFFFFFF })));
  }
  const rayGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  vizGroup.add(new THREE.Line(rayGeo, new THREE.LineBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.45 })));

  // Overview orbit camera state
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

  // --- Places Checklist & Pacing Controls (dynamically re-choreographs flightPath in <1ms!) ---
  const placeYrNum = p => { const m = String(p.year || '').match(/\d{4}/); return m ? parseInt(m[0], 10) : 1600; };
  const getSavedEventsList = () => {
    const st = ctx.getStory();
    if (st.studioSettings?.showPlaces === false && Array.isArray(st._savedEvents)) return st._savedEvents;
    return st.historicalEvents || [];
  };
  const matchEvent = pl => getSavedEventsList().find(ev =>
    (Math.abs(ev.xKm - pl.xKm) < 0.08 && Math.abs(ev.zKm - pl.zKm) < 0.08 && placeYrNum(ev) === placeYrNum(pl)) ||
    ev.caption.toLowerCase() === pl.caption.toLowerCase()
  );

  function syncPacingUI() {
    const st = ctx.getStory();
    const spd = st.studioSettings?.cameraSpeed ?? 1.0;
    const hold = st.studioSettings?.captionHold ?? 3.55;
    const showP = st.studioSettings?.showPlaces !== false;
    document.getElementById('paceSpdRng').value = String(spd);
    document.getElementById('paceSpdVal').textContent = `${Number(spd).toFixed(spd % 1 === 0 ? 1 : 2)}×`;
    document.getElementById('paceHoldRng').value = String(hold);
    document.getElementById('paceHoldVal').textContent = `${Number(hold).toFixed(1)}s`;
    document.getElementById('pacePopBtn').textContent = (spd !== 1.0 || Math.abs(hold - 3.55) > 0.05) ? `Pacing (${Number(spd).toFixed(1)}×)` : 'Pacing';
    document.getElementById('placesPopBtn').textContent = showP ? 'Places' : 'Places (Off)';
    const sw = document.getElementById('placesMasterSw');
    if (sw) sw.checked = showP;
  }

  function applyChoreography(evs, opts = {}, jumpToEv = null) {
    const story = ctx.getStory();
    const showP = (opts.showPlaces ?? story.studioSettings?.showPlaces) !== false;
    if (!showP) story._savedEvents = evs;
    else delete story._savedEvents;
    buildFlightPath(evs, story, opts);
    rebuildPathViz();
    renderTimelineMarkers();
    renderPlacesPopover();
    syncPacingUI();
    syncDirtyUI();
    if (jumpToEv) {
      setPlaying(false);
      syncCameraToTime(Math.min(jumpToEv.tEnd - 0.6, jumpToEv.tStart + 0.85), true);
    } else {
      syncCameraToTime(Math.min(curT, story.duration || 60), true);
    }
  }

  function togglePlace(pl, checked) {
    let evs = [...getSavedEventsList()];
    const existing = matchEvent(pl);
    if (!checked && existing) {
      evs = evs.filter(x => x !== existing);
    } else if (checked && !existing) {
      evs.push({
        year: pl.year, caption: pl.caption, xKm: pl.xKm, zKm: pl.zKm,
        panelYawDeg: pl.azim ?? 10.0, isAreaWide: false, tStart: 0, tEnd: 2.8, highlightWords: [], accentKind: 0,
      });
      evs.sort((a, b) => placeYrNum(a) - placeYrNum(b));
    }
    applyChoreography(evs, { showPlaces: true });
    const added = checked ? matchEvent(pl) : null;
    if (added) {
      setPlaying(false);
      syncCameraToTime(Math.min(added.tEnd - 0.6, added.tStart + 0.85), true);
    }
  }

  function renderPlacesPopover() {
    const list = document.getElementById('evPopList');
    list.innerHTML = '';
    const st = ctx.getStory();
    const showP = st.studioSettings?.showPlaces !== false;
    const savedList = getSavedEventsList();
    list.classList.toggle('dimmed', !showP);
    document.getElementById('evPopCount').textContent = showP ? `Places in Video (${savedList.length})` : `Places Paused (${savedList.length} saved)`;
    for (const pl of ctx.places) {
      const ev = matchEvent(pl);
      const row = document.createElement('div');
      row.className = 'ev-pop-row';
      row.innerHTML = `<input type="checkbox" class="place-chk" ${ev ? 'checked' : ''} /><span class="ev-pop-yr">${String(pl.year || '').replace(':', '')}</span><span class="ev-pop-cap" contenteditable="true" spellcheck="false">${ev ? ev.caption : pl.caption}</span>`;
      row.querySelector('.place-chk').onchange = e => togglePlace(pl, e.target.checked);
      const capEl = row.querySelector('.ev-pop-cap');
      capEl.onblur = () => {
        const txt = capEl.textContent.trim(); if (!txt) return;
        pl.caption = txt;
        const curEv = matchEvent(pl);
        if (curEv) { curEv.caption = txt; renderTimelineMarkers(); syncDirtyUI(); }
      };
      list.appendChild(row);
    }
  }

  document.getElementById('placesMasterSw').onchange = e => {
    const showPlaces = e.target.checked;
    applyChoreography([...getSavedEventsList()], { showPlaces });
  };
  document.getElementById('paceSpdRng').oninput = e => {
    const cameraSpeed = parseFloat(e.target.value);
    applyChoreography([...getSavedEventsList()], { cameraSpeed });
  };
  document.getElementById('paceHoldRng').oninput = e => {
    const captionHold = parseFloat(e.target.value);
    applyChoreography([...getSavedEventsList()], { captionHold });
  };
  document.getElementById('paceResetBtn').onclick = () => {
    applyChoreography([...getSavedEventsList()], { cameraSpeed: 1.0, captionHold: 3.55 });
  };
  document.getElementById('pacePopBtn').onclick = e => {
    e.stopPropagation(); evPop.classList.remove('open'); renderPop.classList.remove('open'); syncPacingUI(); pacePop.classList.toggle('open');
  };
  pacePop.onclick = e => e.stopPropagation();
  evPop.onclick = e => e.stopPropagation();
  document.getElementById('evPopClose').onclick = () => evPop.classList.remove('open');
  document.getElementById('placesPopBtn').onclick = e => {
    e.stopPropagation(); pacePop.classList.remove('open'); renderPop.classList.remove('open'); renderPlacesPopover(); syncPacingUI(); evPop.classList.toggle('open');
  };
  syncPacingUI();

  // --- Playback & Timeline Scrubbing ---
  let playing = false, curT = 0, lastAudioEvKey = '';
  const setPlaying = flag => {
    playing = flag;
    if (!playing) {
      lastAudioEvKey = '';
      if (ctx.paperAudio) ctx.paperAudio.syncDrone(false, curT, ctx.getStory().duration || 80);
    }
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

    const evIdx = (story.historicalEvents || []).findIndex(e => curT >= e.tStart && curT < e.tEnd);
    const ev = evIdx >= 0 ? story.historicalEvents[evIdx] : null;
    if (ctx.paperAudio && playing) {
      ctx.paperAudio.syncDrone(true, curT, dur);
      if (ev) {
        const key = `${evIdx}|${ev.caption}`;
        if (key !== lastAudioEvKey) {
          lastAudioEvKey = key;
          ctx.paperAudio.playCaptionTyping(ev.caption, evIdx);
        }
      } else {
        lastAudioEvKey = '';
      }
    }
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
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.getAttribute('contenteditable') === 'true') return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveStoryNow(); }
    if (e.code === 'Space') { e.preventDefault(); setPlaying(!playing); }
    if (e.key === 'Escape') { pacePop.classList.remove('open'); renderPop.classList.remove('open'); evPop.classList.remove('open'); }
  });

  ctx.setDragHook({
    onDown: () => { pacePop.classList.remove('open'); renderPop.classList.remove('open'); evPop.classList.remove('open'); return !pathOverview; },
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
  syncDirtyUI();
  syncCameraToTime(0, true);
}
