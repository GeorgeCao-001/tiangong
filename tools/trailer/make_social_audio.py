#!/usr/bin/env python3
"""
TIANGONG · 天工 — 27 s square/social audio cut.

A montage remix of the 54 s master score (video/tiangong-score.wav): six
musical slices are re-timed to the social picture edit with 0.3–0.4 s
equal-power crossfades, then trimmed to −15.5 LUFS and peak-limited.

    .venv/bin/python tools/trailer/make_social_audio.py
    -> video/tiangong-social-score.wav  (48 kHz stereo 24-bit, 27.0 s)
"""
from __future__ import annotations

import os
import sys
import wave

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
from make_music import SR, write_wav_24, measure_lufs, limit_soft, peak, rms  # noqa: E402

DUR = 27.0
N = int(round(DUR * SR))
SRC = os.path.join(ROOT, 'video', 'tiangong-score.wav')

# (src_start, src_end, dst_start, fade_in, fade_out, gain)
SLICES = [
    (1.10, 4.35, 0.00, 0.35, 0.40, 0.92),    # prologue chimes + heartbeat
    (4.80, 8.65, 2.90, 0.35, 0.35, 1.00),    # ch.01 impact + first motif phrase
    (20.80, 24.70, 6.45, 0.40, 0.35, 1.00),  # ch.02 apex arpeggio + shimmer
    (25.75, 29.65, 10.10, 0.35, 0.35, 1.00), # ch.03 impact + clockwork + ostinato
    (35.75, 39.65, 13.75, 0.35, 0.35, 1.00), # ch.04 impact + resolved theme
    (45.70, 54.00, 17.40, 0.25, 0.00, 1.02), # finale (impact 17.70, seal 22.90, fade ends 25.40)
]


def read_wav24(path):
    with wave.open(path, 'rb') as w:
        assert w.getframerate() == SR and w.getnchannels() == 2 and w.getsampwidth() == 3, 'expected 48k stereo 24-bit'
        raw = np.frombuffer(w.readframes(w.getnframes()), dtype=np.uint8).reshape(-1, 3).astype(np.int32)
    v = raw[:, 0] | (raw[:, 1] << 8) | (raw[:, 2] << 16)
    v = np.where(v >= 0x800000, v - 0x1000000, v)
    return v.astype(np.float64).reshape(-1, 2) / 8388608.0


def fade_env(n, fin, fout):
    env = np.ones(n)
    a = int(fin * SR); b = int(fout * SR)
    if a > 1:
        env[:a] *= np.sin(0.5 * np.pi * np.arange(a) / a) ** 2
    if b > 1:
        env[n - b:] *= np.cos(0.5 * np.pi * np.arange(b) / b) ** 2
    return env


def main():
    src = read_wav24(SRC)
    out = np.zeros((N, 2))
    for (s0, s1, d0, fin, fout, g) in SLICES:
        seg = src[int(round(s0 * SR)):int(round(s1 * SR))].copy()
        seg *= fade_env(len(seg), fin, fout)[:, None] * g
        d = int(round(d0 * SR))
        e = min(N, d + len(seg))
        out[d:e] += seg[:e - d]
    # subtle air bed at the very start / end to glue the splices
    t = np.arange(N) / SR
    out *= np.clip((t - 0.0) / 0.4, 0, 1)[:, None] ** 2  # safety head fade
    # tail fade 25.5–26.5, silence after 26.5
    tail = np.clip((t - 25.45) / 1.0, 0, 1)
    out *= np.cos(0.5 * np.pi * tail)[:, None] ** 2
    out[int(26.5 * SR):] = 0.0

    ceiling = 10 ** (-1.2 / 20.0)
    # loudness trim via ffmpeg ebur128
    tmp = os.path.join(ROOT, 'video', 'tiangong-social-score.tmp.wav')
    target = -15.5
    m = measure_lufs(out, tmp)
    if m is not None:
        out = out * 10 ** ((target - m['integrated']) / 20.0)
        out = limit_soft(out, ceiling=ceiling, drive=1.0)
        m2 = measure_lufs(out, tmp)
        if m2 is not None and abs(target - m2['integrated']) > 0.3:
            out = out * 10 ** ((target - m2['integrated']) / 20.0)
            out = limit_soft(out, ceiling=ceiling, drive=1.0)
        final_m = measure_lufs(out, tmp)
    else:
        out = out / max(peak(out), 1e-9) * 0.87
        final_m = None
    try:
        os.remove(tmp)
    except OSError:
        pass
    outp = os.path.join(ROOT, 'video', 'tiangong-social-score.wav')
    write_wav_24(outp, out)
    print('[social-audio] wrote', outp)
    print('[social-audio] final peak %.2f dBFS, rms %.2f dB, loudness %s' % (
        20 * np.log10(peak(out) + 1e-12), 20 * np.log10(rms(out) + 1e-12), final_m))
    # report slice-level content boundaries for docs
    for (s0, s1, d0, fin, fout, g) in SLICES:
        print(f'  slice src {s0:5.2f}–{s1:5.2f} → dst {d0:5.2f}–{d0 + (s1 - s0):5.2f}')


if __name__ == '__main__':
    main()
