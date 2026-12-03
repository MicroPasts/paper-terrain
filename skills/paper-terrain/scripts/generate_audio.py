#!/usr/bin/env python3
"""
Paper Terrain Generative Audio Engine (48 kHz Stereo WAV, Python Stdlib):
- Deterministic musical identity seeded from (lat, lon) coordinates:
  * Selects 1 of 12 chromatic major keys (C through B) in the warm baritone drone register
  * Selects 1 of 8 lush diatonic major chord progressions (I, ii, iii, IV, V, vi — often starting on IV or vi)
  * Automatically transposes all foreground wooden/kalimba chimes & caption shimmers into that town's key
- Distant Analog-Tape Open Drone Bed with slow global volume tremolo (~6.25s swell, ±22%),
  per-voice swells, vintage detuning, tanh tape saturation, 820 Hz LPF & stereo ping-pong tape delay
- Warm wooden/kalimba/marimba foreground tonal SFX + subtle per-word shimmer notes on captions
- Full -1.5 dBFS true-peak normalization + explicit ffmpeg stream mapping (-map 0:v:0 -map 1:a:0)
"""
import hashlib, json, math, os, random, struct, subprocess, sys, wave

SR = 48000

KEY_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]

# Open 5-voice diatonic voicings in semitones relative to the major key root:
# Designed to match the lush open add9 / maj9 / min9 analog-tape drone character
CHORD_INTERVALS = {
    "I":   [0, 7, 12, 16, 19],    # I open major (1, 5, 8, 10, 12)
    "I9":  [0, 7, 14, 16, 19],    # I add9 open
    "ii":  [2, 9, 14, 17, 21],    # ii7/9 open minor
    "iii": [4, 11, 16, 19, 23],   # iii7 open minor
    "IV":  [5, 12, 16, 19, 21],   # IV maj9/6 open
    "IV6": [5, 12, 14, 19, 24],   # IV 6/9 open
    "V":   [7, 14, 19, 23, 26],   # V add9 open
    "vi":  [9, 16, 21, 24, 28],   # vi open minor (relative minor)
}

PROGRESSIONS = [
    ("IV -> I -> V -> vi",   ["IV",  "I",   "V",   "vi"]),
    ("IV -> I -> vi -> V",   ["IV",  "I9",  "vi",  "V"]),
    ("I -> IV -> vi -> V",   ["I",   "IV",  "vi",  "V"]),
    ("I -> V -> vi -> IV",   ["I",   "V",   "vi",  "IV6"]),
    ("vi -> IV -> I -> V",   ["vi",  "IV",  "I9",  "V"]),
    ("IV -> V -> I -> vi",   ["IV",  "V",   "I",   "vi"]),
    ("I -> iii -> IV -> I",  ["I",   "iii", "IV6", "I9"]),
    ("IV -> I -> ii -> V",   ["IV",  "I",   "ii",  "V"]),
]

CONTOURS = [
    [0, 1, 2, 3, 4],  # ascending
    [0, 2, 3, 2, 1],  # arch
    [4, 3, 2, 1, 0],  # cascade
    [0, 2, 1, 3, 4],  # skip-rise
    [2, 3, 1, 4, 2],  # pendulum
    [2, 4, 3, 5, 4],  # airy upper sparkle
]

def music_identity_for_coords(lat, lon):
    """Deterministically map (lat, lon) -> (key_name, root_hz, prog_label, voicings_hz, scale_hz, contour, motif_offset, motif_stride)."""
    key_str = f"{float(lat):.4f},{float(lon):.4f}"
    digest = hashlib.sha256(key_str.encode("utf-8")).digest()

    root_semi = digest[0] % 12  # 0=C .. 11=B (identical in Python & browser JS!)
    key_name = KEY_NAMES[root_semi]
    # Anchor root in warm resonant baritone register: Bb2 (116.5 Hz) .. A3 (220.0 Hz)
    midi_root = 48 + root_semi  # C3=48 .. B3=59
    if midi_root >= 58:         # Bb3/B3 -> drop octave to Bb2/B2 so drone stays warm & full
        midi_root -= 12
    root_hz = 440.0 * (2.0 ** ((midi_root - 69) / 12.0))

    prog_label, chord_syms = PROGRESSIONS[digest[1] % len(PROGRESSIONS)]
    voicings = []
    for sym in chord_syms:
        ivs = CHORD_INTERVALS[sym]
        # Keep highest voice gently under ~600 Hz so every key sits cleanly under the 760 Hz tape LPF
        freqs = [root_hz * (2.0 ** (semi / 12.0)) for semi in ivs]
        voicings.append(freqs)

    # Major pentatonic foreground chime frequencies (1-2 octaves above root)
    pent_semis = [12, 14, 16, 19, 21, 24, 26, 28, 31]
    scale_hz = [root_hz * (2.0 ** (s / 12.0)) for s in pent_semis]
    contour = CONTOURS[digest[2] % len(CONTOURS)]
    motif_offset = digest[3] % 4
    motif_stride = 1 + (digest[4] % 2)
    return key_name, root_hz, prog_label, voicings, scale_hz, contour, motif_offset, motif_stride


def main():
    cues_path = sys.argv[1] if len(sys.argv) > 1 else "renders/_qa_frames/v9_timeline/sfx_cues.json"
    vid_in    = sys.argv[2] if len(sys.argv) > 2 else "renders/2026-11-30/concord_v9_timeline.mp4"
    wav_path  = os.path.join(os.path.dirname(cues_path), "audio_v9.wav")

    cues = json.load(open(cues_path))
    dur = float(cues.get("duration", 40.5))
    lat = float(cues.get("lat", 42.4604))
    lon = float(cues.get("lon", -71.3489))
    key_name, root_hz, prog_label, voicings, scale_hz, contour, motif_offset, motif_stride = music_identity_for_coords(lat, lon)
    print(f"Music seed ({lat:.4f}, {lon:.4f}) -> Key of {key_name} major ({root_hz:.1f} Hz) | {prog_label}")

    N = int(round(dur * SR))
    dl, dr = [0.0] * N, [0.0] * N
    sl, sr = [0.0] * N, [0.0] * N
    two_pi = 2.0 * math.pi

    # 1. Distant Analog-Tape Open Drone Bed with spacious ~2.8s breathing room between chords
    drone_start, drone_end = 0.05, max(6.0, dur - 1.6)
    n_seg = max(4, int(round((drone_end - drone_start) / 17.5)))
    seg_len = (drone_end - drone_start) / float(n_seg)
    chords = []
    for si in range(n_seg):
        # Leave ~2.8s of open breathing space between chords so each long release decays into quiet air
        gap_in  = 1.65 if si > 0 else 0.0
        gap_out = 1.15 if si < n_seg - 1 else 0.0
        t0 = drone_start + si * seg_len + gap_in
        t1 = drone_start + (si + 1) * seg_len - gap_out
        if t1 - t0 < 3.4:
            t0 = drone_start + si * seg_len
            t1 = drone_start + (si + 1) * seg_len
        # Resolve gently to the tonic I chord on the final segment for a warm homecoming
        freqs = voicings[si % len(voicings)] if si < n_seg - 1 else [root_hz * (2.0 ** (s / 12.0)) for s in CHORD_INTERVALS["I9"]]
        chords.append((max(drone_start, t0), min(drone_end, t1), freqs))

    detune_cents = [-3.8, 2.6, -1.9, 3.6, -3.0]
    for t0, t1, freqs in chords:
        i0, i1 = max(0, int(round(t0 * SR))), min(N, int(round(t1 * SR)))
        for fi, base_f in enumerate(freqs):
            pan = (fi - (len(freqs) - 1) * 0.5) * 0.22
            gl, gr = math.sqrt(0.5 * (1.0 - pan)), math.sqrt(0.5 * (1.0 + pan))
            voice_amp = 0.0155 if fi < 2 else 0.0108
            # Higher voices gently release earlier than the lower bass notes (natural orchestral/tape decay!)
            v_end = max(i0 + int(2.2 * SR), i1 - int(fi * 0.42 * SR))
            rel_s = max(2.2, 3.8 - fi * 0.28)
            phase = fi * 1.13
            drift_rate, flutter_rate = 0.09 + fi * 0.025, 1.05 + fi * 0.14
            trem_rate = 0.08 + fi * 0.022
            base_detune = 2.0 ** (detune_cents[fi % len(detune_cents)] / 1200.0)
            for idx in range(i0, v_end):
                t_rel, t_rem = (idx - i0) / SR, (v_end - idx) / SR
                env = min(1.0, t_rel / 2.0) * min(1.0, t_rem / rel_s)
                env = env * env * (3.0 - 2.0 * env)
                voice_trem = 0.86 + 0.14 * math.sin(two_pi * trem_rate * t_rel + fi * 1.4)
                mod = base_detune * (1.0 + 0.0028 * math.sin(two_pi * drift_rate * t_rel + fi) + 0.0005 * math.sin(two_pi * flutter_rate * t_rel))
                phase += two_pi * (base_f * mod) / SR
                v = (0.86 * math.sin(phase) + 0.14 * math.sin(2.0 * phase)) * env * voice_amp * voice_trem
                dl[idx] += v * gl
                dr[idx] += v * gr

    alpha = 1.0 - math.exp(-two_pi * 760.0 / SR)
    lpl, lpr = 0.0, 0.0
    for i in range(N):
        xl, xr = math.tanh(dl[i] * 2.2) * 0.52, math.tanh(dr[i] * 2.2) * 0.52
        lpl += alpha * (xl - lpl)
        lpr += alpha * (xr - lpr)
        dl[i], dr[i] = lpl, lpr

    dL_samp, dR_samp = int(0.41 * SR), int(0.59 * SR)
    tap_l, tap_r = [0.0] * N, [0.0] * N
    fb_alpha = 1.0 - math.exp(-two_pi * 620.0 / SR)
    fl, fr = 0.0, 0.0
    for i in range(N):
        in_l = dl[i] + (tap_r[i - dL_samp] * 0.48 if i >= dL_samp else 0.0)
        in_r = dr[i] + (tap_l[i - dR_samp] * 0.48 if i >= dR_samp else 0.0)
        fl += fb_alpha * (in_l - fl)
        fr += fb_alpha * (in_r - fr)
        tap_l[i], tap_r[i] = fl, fr
        # Very slow ~11.8s breathing swell (~8 dB organic ramp up & fall down)
        breath = 0.68 + 0.30 * math.sin(two_pi * 0.085 * (i / SR))
        dl[i] = (dl[i] * 0.54 + tap_l[i] * 0.46) * breath
        dr[i] = (dr[i] * 0.54 + tap_r[i] * 0.46) * breath

    # 2. Foreground Wooden/Kalimba Tonal Notes (transposed into this town's key!)
    def add_tonal_note(t0, freq, amp=0.095, dur_s=0.22, pan=0.0, ring=4.2):
        i0, m = int(round(t0 * SR)), int(round(dur_s * SR))
        gl, gr = amp * math.sqrt(0.5 * (1.0 - pan)), amp * math.sqrt(0.5 * (1.0 + pan))
        att = max(1, int(0.003 * SR))
        w = two_pi * freq / SR
        for k in range(m):
            idx = i0 + k
            if idx < 0 or idx >= N: continue
            u = k / max(1, m - 1)
            env = min(1.0, k / att) * math.exp(-ring * u)
            v = (0.76 * math.sin(w * k) + 0.16 * math.sin(2.0 * w * k) * math.exp(-3.4 * u) + 0.06 * math.sin(3.0 * w * k) * math.exp(-7.5 * u)) * env
            sl[idx] += v * gl
            sr[idx] += v * gr

    def add_word_notes(text, t0, ev_idx=0, step=0.062):
        base_deg = (motif_offset + ev_idx * motif_stride) % 4
        for i, _ in enumerate(text.split()):
            step_deg = 3 + ((base_deg + contour[i % len(contour)]) % (len(scale_hz) - 3))
            freq = scale_hz[min(len(scale_hz) - 1, step_deg)]
            add_tonal_note(t0 + i * step, freq, amp=0.048, dur_s=0.080, pan=((i % 3) - 1) * 0.12, ring=5.6)

    # Layer onsets (mellow & restrained; cleanly skipped if disabled via < 0)
    t_riv = float(cues.get("riverStart", 0.30))
    t_pnd = float(cues.get("pondStart",  1.15))
    if t_riv >= 0:
        add_tonal_note(t_riv, scale_hz[0], amp=0.075, dur_s=0.28, pan=-0.12, ring=3.8)
    if t_pnd >= 0:
        add_tonal_note(t_pnd, scale_hz[2], amp=0.070, dur_s=0.25, pan= 0.12, ring=3.8)
    t_maj = float(cues.get("majorRoadStart", -1))
    t_min = float(cues.get("minorRoadStart", -1))
    if t_maj >= 0:
        add_tonal_note(t_maj, scale_hz[3], amp=0.080, dur_s=0.18, pan=0.0, ring=4.8)
    if t_min >= 0:
        add_tonal_note(t_min, scale_hz[5], amp=0.072, dur_s=0.16, pan=0.0, ring=5.0)

    # Timeless water & hill labels
    w_freqs = [scale_hz[2], scale_hz[3], scale_hz[4], scale_hz[5]]
    last_sign_t = -10.0
    all_sign_cues = (
        [(float(wc["t"]), "water") for wc in cues.get("waterCues", [])]
        + [(float(pc["t"]), "hill" if pc.get("isHill", False) else "place") for pc in cues.get("placeCues", [])]
    )
    all_sign_cues.sort(key=lambda x: x[0])
    p_freqs = [scale_hz[3], scale_hz[4], scale_hz[5], scale_hz[6], scale_hz[7], scale_hz[8]]
    for idx, (st, kind) in enumerate(all_sign_cues):
        if st - last_sign_t < 0.16:
            continue
        last_sign_t = st
        if kind == "water":
            add_tonal_note(st, w_freqs[idx % len(w_freqs)], amp=0.058, dur_s=0.22, pan=(idx % 3 - 1) * 0.14, ring=4.2)
        elif kind == "hill":
            add_tonal_note(st, scale_hz[2 + (idx % 3)], amp=0.048, dur_s=0.16, pan=((idx % 3) - 1) * 0.18, ring=5.0)
        else:
            pan = (((idx * 37) % 100) / 100.0 - 0.5) * 0.35
            add_tonal_note(st, p_freqs[idx % len(p_freqs)], amp=0.056, dur_s=0.14, pan=pan, ring=5.2)

    # Placard intro chime (skip cleanly if disabled via titleT < 0)
    t_title = float(cues.get("titleT", 4.05))
    if t_title >= 0.0:
        add_tonal_note(t_title,        scale_hz[2], amp=0.068, dur_s=0.28, pan=-0.10, ring=3.6)
        add_tonal_note(t_title + 0.07, scale_hz[3], amp=0.072, dur_s=0.32, pan= 0.10, ring=3.4)

    # Historical Events: warm onset note + deterministic (lat, lon) melodic contour typing notes
    for idx, ev in enumerate(cues.get("eventCues", [])):
        t0 = float(ev["tStart"])
        base_deg = (motif_offset + idx * motif_stride) % 4
        onset_freq = scale_hz[min(len(scale_hz) - 1, 2 + base_deg)]
        add_tonal_note(t0, onset_freq, amp=0.155, dur_s=0.24, pan=0.0, ring=3.8)
        add_word_notes(str(ev.get("caption", "")), t0 + 0.085, ev_idx=idx, step=0.062)

    # Warm, quiet ethereal stereo feedback halo on foreground SFX (0.31s / 0.43s, 28% 1100 Hz LPF feedback @ 9.5% wet)
    sdL, sdR = int(0.31 * SR), int(0.43 * SR)
    sfx_tap_l, sfx_tap_r = [0.0] * N, [0.0] * N
    sfx_fb_a = 1.0 - math.exp(-two_pi * 1100.0 / SR)
    sfl, sfr = 0.0, 0.0
    outL, outR = [0.0] * N, [0.0] * N
    mx = 1e-9
    for i in range(N):
        in_sl = sl[i] + (sfx_tap_r[i - sdL] * 0.28 if i >= sdL else 0.0)
        in_sr = sr[i] + (sfx_tap_l[i - sdR] * 0.28 if i >= sdR else 0.0)
        sfl += sfx_fb_a * (in_sl - sfl)
        sfr += sfx_fb_a * (in_sr - sfr)
        sfx_tap_l[i], sfx_tap_r[i] = sfl, sfr
        raw_el = sl[i] + (sfx_tap_l[i - sdL] * 0.095 if i >= sdL else 0.0)
        raw_er = sr[i] + (sfx_tap_r[i - sdR] * 0.095 if i >= sdR else 0.0)
        el = math.tanh(raw_el * 2.8) * 0.36
        er = math.tanh(raw_er * 2.8) * 0.36
        ol = dl[i] * 0.85 + el
        or_ = dr[i] * 0.85 + er
        outL[i], outR[i] = ol, or_
        if abs(ol) > mx: mx = abs(ol)
        if abs(or_) > mx: mx = abs(or_)

    # Warm master soft-limiter + -1.0 dBFS loudness normalization (~-18 to -19 dB mean, ~-20.5 dB drone, ~-13.5 dB chimes)
    drive = 2.15 / mx
    buf = bytearray(N * 4)
    for i in range(N):
        il = int(max(-32767, min(32767, round(math.tanh(outL[i] * drive) * 0.89 * 32767.0))))
        ir = int(max(-32767, min(32767, round(math.tanh(outR[i] * drive) * 0.89 * 32767.0))))
        struct.pack_into("<hh", buf, i * 4, il, ir)

    with wave.open(wav_path, "wb") as wf:
        wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(SR)
        wf.writeframes(buf)
    print(f"Wrote {key_name} major analog-tape audio -> {wav_path}")

    vid_tmp = vid_in.replace(".mp4", "_mux.mp4")
    subprocess.run([
        "ffmpeg", "-y", "-i", vid_in, "-i", wav_path,
        "-map", "0:v:0", "-map", "1:a:0",
        "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", "-shortest", vid_tmp
    ], check=True)
    os.replace(vid_tmp, vid_in)
    print(f"Muxed {key_name} major audio -> {vid_in}")


if __name__ == "__main__":
    main()
