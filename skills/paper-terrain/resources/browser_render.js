/**
 * Paper Terrain — Deterministic Offline In-Browser MP4 Renderer (WebCodecs + OfflineAudioContext + mp4-muxer).
 * Produces frame-exact 30.000 fps H.264 MP4 + 48 kHz stereo AAC audio entirely inside the browser
 * with zero dropped frames, zero MediaRecorder jitter, and zero server dependencies.
 */
import { Muxer, ArrayBufferTarget } from './vendor/mp4-muxer.min.js';
import { renderOfflineAudio } from './audio.js';

export function isBrowserRenderSupported() {
  return typeof window !== 'undefined' && typeof window.VideoEncoder === 'function' && typeof window.VideoFrame === 'function';
}

async function pickH264Config(width, height, fps, bitrate) {
  const codecs = ['avc1.640033', 'avc1.64002a', 'avc1.4d0032', 'avc1.4d002a', 'avc1.42002a'];
  for (const codec of codecs) {
    const cfg = {
      codec, width, height, bitrate, framerate: fps,
      avc: { format: 'avc' },
      hardwareAcceleration: 'prefer-hardware',
    };
    try {
      const sup = await VideoEncoder.isConfigSupported(cfg);
      if (sup?.supported) return sup.config || cfg;
    } catch {}
  }
  // Fallback without hardware preference
  for (const codec of codecs) {
    const cfg = { codec, width, height, bitrate, framerate: fps, avc: { format: 'avc' } };
    try {
      const sup = await VideoEncoder.isConfigSupported(cfg);
      if (sup?.supported) return sup.config || cfg;
    } catch {}
  }
  throw new Error('H.264 VideoEncoder is not supported in this browser.');
}

export async function renderBrowserMp4({
  canvas, plan, lat, lon, width, height, fps = 30,
  beginExport, renderExactFrame, endExport, onProgress, signal,
}) {
  if (!isBrowserRenderSupported()) {
    throw new Error('In-browser MP4 export requires Chrome, Edge, or Safari (WebCodecs).');
  }
  const even = n => Math.max(2, Math.round(n / 2) * 2);
  const W = even(width), H = even(height);
  const dur = Math.max(1.0, Number(plan?.duration || 60));
  const totalFrames = Math.max(1, Math.round(dur * fps));
  const bitrate = Math.min(16_000_000, Math.max(6_000_000, Math.round(W * H * 5.2)));

  onProgress?.({ stage: 'audio', pct: 2, frame: 0, total: totalFrames, text: 'Synthesizing 48 kHz soundtrack…' });

  // 1. Check AAC AudioEncoder support & render 48 kHz stereo audio offline (~0.4s)
  let audioBuffer = null, hasAudio = false;
  if (typeof window.AudioEncoder === 'function' && typeof window.AudioData === 'function') {
    try {
      const aSup = await AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 192000,
      });
      if (aSup?.supported) {
        audioBuffer = await renderOfflineAudio(lat, lon, plan, 48000);
        hasAudio = true;
      }
    } catch {}
  }
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');

  // 2. Configure WebCodecs VideoEncoder + AudioEncoder + mp4-muxer
  const videoCfg = await pickH264Config(W, H, fps, bitrate);
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    fastStart: 'in-memory',
    video: { codec: 'avc', width: W, height: H },
    ...(hasAudio ? { audio: { codec: 'aac', sampleRate: 48000, numberOfChannels: 2 } } : {}),
  });

  let encodeErr = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: e => { encodeErr = e; },
  });
  videoEncoder.configure(videoCfg);

  let audioEncoder = null;
  if (hasAudio && audioBuffer) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: e => { encodeErr = e; },
    });
    audioEncoder.configure({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 });
  }

  // 3. Step every frame deterministically (0 dropped frames!)
  beginExport?.(W, H);
  try {
    const frameDurUs = Math.round(1_000_000 / fps);
    for (let f = 0; f < totalFrames; f++) {
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      if (encodeErr) throw encodeErr;

      // Throttle encoder queue to prevent memory growth
      while (videoEncoder.encodeQueueSize > 8) {
        await new Promise(r => setTimeout(r, 4));
        if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      }

      const t = f / fps;
      renderExactFrame(t);

      const vf = new VideoFrame(canvas, {
        timestamp: Math.round((f * 1_000_000) / fps),
        duration: frameDurUs,
      });
      videoEncoder.encode(vf, { keyFrame: f % (fps * 2) === 0 });
      vf.close();

      if (f % 3 === 0 || f === totalFrames - 1) {
        const pct = Math.min(94, 4 + Math.round(((f + 1) / totalFrames) * 90));
        onProgress?.({ stage: 'rendering', pct, frame: f + 1, total: totalFrames, text: `Rendering ${pct}% (${f + 1}/${totalFrames})` });
        await new Promise(r => setTimeout(r, 0));
      }
    }

    onProgress?.({ stage: 'muxing', pct: 96, frame: totalFrames, total: totalFrames, text: 'Encoding audio & muxing MP4…' });
    await videoEncoder.flush();
    videoEncoder.close();

    // 4. Encode 48 kHz stereo planar float32 audio into AAC chunks
    if (audioEncoder && audioBuffer) {
      const ch0 = audioBuffer.getChannelData(0);
      const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : ch0;
      const chunkFrames = 1024;
      const totalSamples = audioBuffer.length;
      for (let off = 0; off < totalSamples; off += chunkFrames) {
        if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
        const n = Math.min(chunkFrames, totalSamples - off);
        const buf = new Float32Array(n * 2);
        buf.set(ch0.subarray(off, off + n), 0);
        buf.set(ch1.subarray(off, off + n), n);
        const ad = new AudioData({
          format: 'f32-planar',
          sampleRate: 48000,
          numberOfFrames: n,
          numberOfChannels: 2,
          timestamp: Math.round((off * 1_000_000) / 48000),
          data: buf,
        });
        audioEncoder.encode(ad);
        ad.close();
      }
      await audioEncoder.flush();
      audioEncoder.close();
    }

    if (encodeErr) throw encodeErr;
    muxer.finalize();
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    onProgress?.({ stage: 'done', pct: 100, frame: totalFrames, total: totalFrames, text: 'Done' });
    return blob;
  } finally {
    try { if (videoEncoder.state !== 'closed') videoEncoder.close(); } catch {}
    try { if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close(); } catch {}
    endExport?.();
  }
}
