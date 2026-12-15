#!/usr/bin/env python3
"""
TIANGONG · 天工 — trailer score (100% original, 100% synthesized).

A 54.0 s ambient / cinematic cue in D Dorian → D major, 80 BPM.
Nothing is sampled: every sound is built from sine partials, FM, filtered
noise, and custom convolution reverbs (synthetic impulse responses).
Requires only numpy + scipy.

Usage:
    .venv/bin/python tools/trailer/make_music.py [--out video/tiangong-score.wav]
                                                 [--peak -1.2] [--lufs -15.5]
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
import wave

import numpy as np
from scipy import signal

# ----------------------------------------------------------------------------
# Global timeline  (seconds) — must match tools/trailer/trailer.js TIMELINE
# ----------------------------------------------------------------------------
SR = 48000
DUR = 54.0
N = int(round(SR * DUR))
BEAT = 0.75            # 80 BPM
BAR = 3.0

T0 = 0.0
T_CH1 = 5.0            # 悬星台  The Hanging Observatory
T_CH2 = 16.0           # 晶生    Chrysalis
T_CH3 = 26.0           # 浑天    The Armillary
T_CH4 = 36.0           # 云田    Cloud Terraces
T_FIN = 46.0           # finale 天工 · 造物图志
T_SEAL = 51.2          # red seal lands
T_END = 54.0

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# ----------------------------------------------------------------------------
# Tiny DSP toolkit
# ----------------------------------------------------------------------------
_PC = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5,
       'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10,
       'Bb': 10, 'B': 11}


def hz(name):
    """'D3', 'F#4', 'Bb2' → Hz."""
    if isinstance(name, (int, float)):
        return float(name)
    pc, octv = name[:-1], int(name[-1])
    midi = 12 * (octv + 1) + _PC[pc]
    return 440.0 * 2.0 ** ((midi - 69) / 12.0)


def lowpass(x, fc, order=2):
    sos = signal.butter(order, min(fc, SR * 0.45), btype='low', fs=SR, output='sos')
    return signal.sosfilt(sos, x, axis=0)


def highpass(x, fc, order=2):
    sos = signal.butter(order, fc, btype='high', fs=SR, output='sos')
    return signal.sosfilt(sos, x, axis=0)


def bandpass(x, lo, hi, order=2):
    sos = signal.butter(order, [lo, min(hi, SR * 0.45)], btype='band', fs=SR, output='sos')
    return signal.sosfilt(sos, x, axis=0)


def smoothstep(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def fade_io(n, fade_in, fade_out):
    env = np.ones(n)
    a = min(int(fade_in * SR), n)
    b = min(int(fade_out * SR), n)
    if a > 0:
        env[:a] *= np.sin(0.5 * np.pi * np.arange(a) / a) ** 2
    if b > 0:
        env[n - b:] *= np.cos(0.5 * np.pi * np.arange(b) / b) ** 2
    return env


def pan_gains(pan):
    th = (np.clip(pan, -1, 1) + 1.0) * 0.25 * np.pi
    return math.cos(th), math.sin(th)


def rms(x):
    return float(np.sqrt(np.mean(np.square(x)) + 1e-20))


def peak(x):
    return float(np.max(np.abs(x)))


class Bus:
    """A stereo audio group with its own gain / reverb send / delay."""

    def __init__(self, name):
        self.name = name
        self.x = np.zeros((N, 2), dtype=np.float64)

    def add(self, t, sig, gain=1.0, pan=0.0):
        start = int(round(t * SR))
        if sig.ndim == 1:
            gl, gr = pan_gains(pan)
            s = np.stack([sig * gl * gain, sig * gr * gain], axis=1)
        else:
            s = sig * gain
            if pan > 0:
                s = s * np.array([1.0 - 0.7 * pan, 1.0])[None, :]
            elif pan < 0:
                s = s * np.array([1.0, 1.0 + 0.7 * pan])[None, :]
        if start < 0:
            s = s[-start:]
            start = 0
        if start >= N:
            return
        end = min(N, start + len(s))
        if end > start:
            self.x[start:end] += s[:end - start]


# ----------------------------------------------------------------------------
# Reverb — synthetic stereo impulse responses + convolution
# ----------------------------------------------------------------------------
def make_ir(rt60=3.4, predelay=0.035, damp_hi=0.55, damp_lo=1.25, seed=11,
            early=True, width=1.0):
    """Synthetic hall IR: three noise bands decaying at different rates, with
    sparse early reflections. Energy-normalised per channel."""
    rng = np.random.default_rng(seed)
    n = int((rt60 * 1.15) * SR)
    t = np.arange(n) / SR
    L = rng.standard_normal(n)
    R = rng.standard_normal(n)
    if width < 1.0:
        mid = (L + R) * 0.5
        L = mid + (L - mid) * width
        R = mid + (R - mid) * width
    out = np.zeros((n, 2))
    for ch, noise in enumerate((L, R)):
        lo = lowpass(noise, 620, 2) * np.exp(-6.91 * t / (rt60 * damp_lo))
        mid = bandpass(noise, 620, 3200, 2) * np.exp(-6.91 * t / rt60)
        hi = highpass(noise, 3200, 2) * lowpass(noise, 9000, 1) * np.exp(-6.91 * t / (rt60 * damp_hi))
        sig = 1.00 * lo + 1.35 * mid + 0.55 * hi
        # attack / diffusion build-up
        sig[:int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR)) ** 2
        out[:, ch] = sig
    if early:
        er_count = 14
        er = np.zeros((int(0.09 * SR), 2))
        for _ in range(er_count):
            t_ms = rng.uniform(7, 85)
            amp = rng.uniform(0.15, 0.55) * math.exp(-t_ms / 90.0)
            idx = int(t_ms * 0.001 * SR)
            side = rng.uniform(-0.8, 0.8)
            er[idx, 0] += amp * (1 - side) * 0.5
            er[idx, 1] += amp * (1 + side) * 0.5
        er = lowpass(er, 5200, 1)
        out[:len(er)] += er
    pre = int(predelay * SR)
    out = np.vstack([np.zeros((pre, 2)), out])
    # smooth final fade
    nf = int(0.25 * SR)
    out[-nf:] *= np.linspace(1, 0, nf)[:, None] ** 2
    # energy-normalise each channel (unit energy → wet ≈ same RMS as dry for dense signals)
    out /= np.sqrt(np.sum(out ** 2, axis=0, keepdims=True))
    return out


def convolve_reverb(send, ir):
    out = np.zeros((N, 2))
    for ch in range(2):
        y = signal.fftconvolve(send[:, ch], ir[:, ch], mode='full')
        out[:, ch] = y[:N]
    return out


def pingpong(x, delay, mix=0.3, fb=0.35, taps=5, lp=3400.0):
    """Ping-pong echo (dotted-eighth style) returned mixed with dry."""
    out = x.copy()
    d = int(delay * SR)
    src_lp = lowpass(x, lp, 1)
    for k in range(1, taps + 1):
        g = mix * (fb ** (k - 1))
        sh = np.zeros_like(x)
        if k * d < len(x):
            sh[k * d:] = src_lp[:len(x) - k * d]
            if k % 2 == 1:
                sh = sh[:, ::-1]
            out += sh * g
    return out


# ----------------------------------------------------------------------------
# Envelopes
# ----------------------------------------------------------------------------
def asr_env(n, hold_s, attack_s, release_s):
    env = np.ones(n)
    na = min(max(int(attack_s * SR), 1), n)
    env[:na] = np.sin(0.5 * np.pi * np.arange(na) / na) ** 2
    rs = min(int(hold_s * SR), n)
    if n - rs > 0:
        env[rs:] *= np.cos(0.5 * np.pi * np.arange(n - rs) / (n - rs)) ** 2
    return env


# ----------------------------------------------------------------------------
# Instruments
# ----------------------------------------------------------------------------
def pad_note(freq, hold, attack, release, gain=1.0, tilt=1.35, cutoff=1800.0,
             detune=7.0, voices=3, lfo_rate=0.11, lfo_depth=0.14, spread=0.65,
             rng=None, vib=0.0, odd_even=1.0):
    """Additive warm string / pad note: a few detuned voices of band-limited
    saw-like partial stacks with slow amplitude LFOs. Returns stereo."""
    if rng is None:
        rng = np.random.default_rng(0)
    n = int(round((hold + release) * SR))
    t = np.arange(n) / SR
    env = asr_env(n, hold, attack, release)
    out = np.zeros((n, 2))
    K = int(max(1, min(22, (cutoff * 4.2) / freq)))
    for v in range(voices):
        cents = detune * (v - (voices - 1) / 2.0) + rng.uniform(-1.2, 1.2)
        f = freq * 2.0 ** (cents / 1200.0)
        phase = rng.uniform(0, 2 * np.pi)
        sig = np.zeros(n)
        for k in range(1, K + 1):
            if k * f > 11000:
                break
            if k % 2 == 0:
                a = (1.0 / (k ** tilt)) * odd_even
            else:
                a = 1.0 / (k ** tilt)
            a *= math.exp(-k * f / cutoff)
            a *= rng.uniform(0.75, 1.25)
            ph = rng.uniform(0, 2 * np.pi)
            # slight vibrato as FM
            arg = 2 * np.pi * k * f * t + ph + phase
            if vib > 0:
                arg = arg + (vib * k) * np.sin(2 * np.pi * (4.6 + 0.3 * v) * t + rng.uniform(0, 6.28))
            sig += a * np.sin(arg)
        sig /= math.sqrt(K)
        if vib > 0:
            # gentle cello-style slow vibrato in amplitude too
            pass
        lr = lfo_rate * rng.uniform(0.7, 1.35)
        lfo = 1.0 - lfo_depth * 0.5 * (1.0 + np.sin(2 * np.pi * lr * t + rng.uniform(0, 2 * np.pi)))
        sig *= lfo
        pos = 0.0 if voices == 1 else spread * (2.0 * v / (voices - 1) - 1.0)
        gl, gr = pan_gains(pos)
        out[:, 0] += sig * gl
        out[:, 1] += sig * gr
    out *= env[:, None]
    # normalise sustained RMS, then apply gain
    mid = out[int(0.3 * len(out)):max(int(0.3 * len(out)) + 1, int(0.8 * len(out)))]
    r = rms(mid)
    out *= (gain / (r + 1e-9)) * 0.06
    return out


def pad_chord(notes, t0, t1, gain=1.0, attack=1.0, release=1.5, tail=0.0,
              tilt=1.35, cutoff=1800.0, voices=3, detune=7.0, spread=0.65,
              seed=0, lfo_rate=0.11, lfo_depth=0.14, sub_octave=0.0, vib=0.0,
              odd_even=1.0, weights=None):
    """Return (stereo_sig, hold, release) for a chord from t0 to t1."""
    rng = np.random.default_rng(seed)
    hold = (t1 - t0)
    total = hold + release + tail
    n = int(round(total * SR))
    out = np.zeros((n, 2))
    for i, name in enumerate(notes):
        f = hz(name)
        w = 1.0 if weights is None else weights[i]
        note = pad_note(f, hold + tail, attack, release, gain=1.0 * w, tilt=tilt,
                        cutoff=cutoff * (1.0 + 0.12 * rng.uniform(-1, 1)),
                        detune=detune, voices=voices, lfo_rate=lfo_rate,
                        lfo_depth=lfo_depth, spread=spread, rng=rng, vib=vib,
                        odd_even=odd_even)
        if len(note) > n:
            note = note[:n]
        else:
            note = np.vstack([note, np.zeros((n - len(note), 2))])
        out += note
    return out * gain


def piano_note(freq, dur=4.2, vel=0.8, bright=1.0, seed=0, body=1.0, lowpass_hz=2700.0):
    """Felt / muted grand piano: inharmonic additive partials with velocity-
    dependent brightness, soft hammer noise and a low-passed 'felt' top."""
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    B = 0.00035 * (freq / 261.6) ** 0.55
    n_part = int(max(4, min(22, (lowpass_hz * 2.2) / freq)))
    for k in range(1, n_part + 1):
        fk = freq * k * math.sqrt(1.0 + B * k * k)
        if fk > 9000:
            break
        amp = (1.0 / k ** 1.35) * math.exp(-k * freq / (1500.0 * bright * (0.5 + 0.8 * vel) + 350.0))
        tau = (2.6 / (1.0 + 0.34 * k)) * (1.35 if freq < 330 else 1.0) * (0.55 + 0.55 * dur / 4.0)
        # two slightly detuned strings for warmth / beating
        d1 = np.sin(2 * np.pi * fk * t + rng.uniform(0, 6.28))
        d2 = np.sin(2 * np.pi * fk * 1.0007 * t + rng.uniform(0, 6.28))
        out += amp * np.exp(-t / tau) * (0.72 * d1 + 0.28 * d2)
    # soundboard / felt thump
    ham = rng.standard_normal(int(0.02 * SR)) * np.exp(-np.arange(int(0.02 * SR)) / (0.004 * SR))
    ham = bandpass(ham, 180, 900, 1)
    out[:len(ham)] += ham * 0.035 * (0.5 + vel) * bright
    # attack
    na = min(int(0.007 * SR), n)
    out[:na] *= np.sin(0.5 * np.pi * np.arange(na) / na) ** 2
    out = lowpass(out, lowpass_hz * (0.75 + 0.45 * bright), 2)
    # body resonance
    if body > 0:
        out += body * 0.12 * lowpass(out, 240, 2)
    # release taper
    nr = min(int(0.35 * SR), n)
    out[-nr:] *= np.cos(0.5 * np.pi * np.arange(nr) / nr) ** 2
    out *= vel / 1.9
    return out


def glass_bell(freq, dur=2.6, vel=0.6, seed=0, kind='glass', attack=0.004, decay=None):
    """FM glass bell / music-box / celesta hybrid with inharmonic shimmer."""
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    if decay is None:
        decay = dur * 0.30
    if kind == 'glass':
        idx = 0.75 * (0.45 + vel) * np.exp(-t / (decay * 0.45))
        car = np.sin(2 * np.pi * freq * t + idx * np.sin(2 * np.pi * freq * 3.01 * t + 0.4))
        sig = car * np.exp(-t / decay)
        sig += 0.22 * np.sin(2 * np.pi * freq * 2.76 * t + 0.9) * np.exp(-t / (decay * 0.55))
        sig += 0.10 * np.sin(2 * np.pi * freq * 5.40 * t + 1.7) * np.exp(-t / (decay * 0.28))
    elif kind == 'box':
        sig = np.sin(2 * np.pi * freq * t) * np.exp(-t / decay)
        sig += 0.32 * np.sin(2 * np.pi * freq * 3.0 * t + 0.3) * np.exp(-t / (decay * 0.35))
        sig += 0.18 * np.sin(2 * np.pi * freq * 5.2 * t + 1.2) * np.exp(-t / (decay * 0.18))
        sig += 0.09 * np.sin(2 * np.pi * freq * 7.9 * t + 2.0) * np.exp(-t / (decay * 0.10))
    else:  # 'celesta'
        sig = np.sin(2 * np.pi * freq * t) * np.exp(-t / decay)
        sig += 0.20 * np.sin(2 * np.pi * freq * 2.0 * t) * np.exp(-t / (decay * 0.5))
        sig += 0.14 * np.sin(2 * np.pi * freq * 4.05 * t + 0.7) * np.exp(-t / (decay * 0.25))
        sig += 0.05 * np.sin(2 * np.pi * freq * 6.3 * t + 1.1) * np.exp(-t / (decay * 0.12))
    na = min(int(attack * SR), n)
    sig[:na] *= np.sin(0.5 * np.pi * np.arange(na) / na) ** 2
    # tiny strike transient
    tr = rng.standard_normal(int(0.006 * SR)) * np.exp(-np.arange(int(0.006 * SR)) / (0.0012 * SR))
    tr = bandpass(tr, min(1800, freq * 1.2), min(9000, freq * 4), 1)
    sig[:len(tr)] += tr * 0.08 * vel
    sig = lowpass(sig, 7200, 1)
    nr = min(int(0.15 * SR), n)
    sig[-nr:] *= np.cos(0.5 * np.pi * np.arange(nr) / nr) ** 2
    return sig * vel * 0.5


def pluck(freq, dur=2.2, vel=0.6, seed=0, bright=1.0, harp=True):
    """Harp / pizzicato-like plucked additive tone."""
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    n_part = int(max(3, min(14, 6000.0 / freq)))
    decay0 = 0.55 * (1.0 if harp else 0.35) * (dur / 2.4)
    for k in range(1, n_part + 1):
        fk = freq * k * (1.0 + 0.0002 * k * k)
        amp = (1.0 / k ** 1.25) * math.exp(-k * freq / (2400.0 * bright + 300.0))
        tau = decay0 / (1.0 + 0.55 * (k - 1))
        out += amp * np.exp(-t / tau) * np.sin(2 * np.pi * fk * t + rng.uniform(0, 6.28))
    na = min(int(0.003 * SR), n)
    out[:na] *= np.sin(0.5 * np.pi * np.arange(na) / na) ** 2
    nr = min(int(0.2 * SR), n)
    out[-nr:] *= np.cos(0.5 * np.pi * np.arange(nr) / nr) ** 2
    return lowpass(out, 5200, 1) * vel * 0.42


def bass_note(freq, hold, attack, release, seed=0, harmonics=0.25):
    """Warm sub bass: sine + gentle 2nd/3rd harmonics, soft clip."""
    n = int((hold + release) * SR)
    t = np.arange(n) / SR
    rng = np.random.default_rng(seed)
    sig = np.sin(2 * np.pi * freq * t + 0.0)
    sig += harmonics * 0.6 * np.sin(2 * np.pi * 2 * freq * t + rng.uniform(0, 6))
    sig += harmonics * 0.25 * np.sin(2 * np.pi * 3 * freq * t + rng.uniform(0, 6))
    sig = np.tanh(sig * 1.1) / 1.1
    env = asr_env(n, hold, attack, release)
    return sig * env


def frame_drum(t_, gain=1.0, f_start=74.0, f_end=44.0, decay=0.33, noise=0.5, seed=0, sub=0.7):
    """Soft taiko / frame-drum 'heartbeat' thump."""
    rng = np.random.default_rng(seed)
    dur = max(0.5, decay * 4.5)
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = f_end + (f_start - f_end) * np.exp(-t / (decay * 0.32))
    phase = 2 * np.pi * np.cumsum(f) / SR
    sig = np.sin(phase) * np.exp(-t / decay)
    sig += sub * 0.35 * np.sin(2 * np.pi * f_end * 0.5 * t) * np.exp(-t / (decay * 1.4))
    body = rng.standard_normal(n) * np.exp(-t / (decay * 0.35))
    body = lowpass(body, 280, 2)
    sig += noise * 0.45 * body
    attack = rng.standard_normal(int(0.012 * SR)) * np.exp(-np.arange(int(0.012 * SR)) / (0.004 * SR))
    attack = bandpass(attack, 300, 2200, 1)
    sig[:len(attack)] += noise * 0.20 * attack
    na = int(0.004 * SR)
    sig[:na] *= np.arange(na) / na
    sig = np.tanh(sig * 1.2) / 1.2
    nr = int(0.1 * SR)
    sig[-nr:] *= np.linspace(1, 0, nr) ** 2
    return sig * gain


def heartbeat(bus_t, gain=1.0, seed=0):
    """lub-dub pair; returns two (offset, sig) tuples."""
    a = frame_drum(0, gain=gain, f_start=72, f_end=46, decay=0.28, noise=0.35, seed=seed)
    b = frame_drum(0, gain=gain * 0.6, f_start=66, f_end=42, decay=0.24, noise=0.28, seed=seed + 1)
    return (0.0, a), (0.24, b)


def deep_impact(gain=1.0, f_start=64.0, f_end=33.0, dur=2.4, decay=0.9, seed=0, noise=0.45):
    """Cinematic sub drop + soft low thump."""
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = f_end + (f_start - f_end) * np.exp(-t / 0.16)
    ph = 2 * np.pi * np.cumsum(f) / SR
    sig = np.sin(ph) * np.exp(-t / decay)
    sig += 0.35 * np.sin(2 * np.pi * f_end * 2 * t + 0.5) * np.exp(-t / (decay * 0.45))
    nz = rng.standard_normal(n) * np.exp(-t / (0.20 + decay * 0.15))
    nz = lowpass(nz, 180, 2)
    sig += noise * 0.55 * nz
    na = int(0.006 * SR)
    sig[:na] *= np.arange(na) / na
    sig = np.tanh(sig * 1.35) / 1.2
    nr = int(0.4 * SR)
    sig[-nr:] *= np.cos(0.5 * np.pi * np.arange(nr) / nr) ** 2
    return sig * gain


def gong(base_hz, dur=10.0, gain=1.0, seed=0, bright=1.0, attack=0.02, shimmer=0.25):
    """Tam-tam / singing-bowl hybrid: dense inharmonic partials, slow beating,
    long decay. Built as stereo."""
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    ratios = [1.0, 1.52, 2.01, 2.71, 3.56, 4.18, 4.63, 5.47, 6.32, 7.24, 8.31, 9.62, 11.1, 13.4]
    for i, r in enumerate(ratios):
        f = base_hz * r * (1.0 + rng.uniform(-0.004, 0.004))
        if f > 9000:
            break
        if i > 0:
            f *= 1.0 + 0.0006 * i * i
        amp = (1.0 / (1 + i) ** 1.15) * (0.6 + 0.4 * math.exp(-i * 0.25))
        if i > 5:
            amp *= bright
        tau = dur * (0.34 / (1 + 0.16 * i))
        # beating pair
        beat = rng.uniform(0.15, 0.9) * (1 + 0.15 * i)
        p1 = rng.uniform(0, 6.28)
        p2 = rng.uniform(0, 6.28)
        s = (0.62 * np.sin(2 * np.pi * (f - beat * 0.5) * t + p1)
             + 0.38 * np.sin(2 * np.pi * (f + beat * 0.5) * t + p2))
        s *= np.exp(-t / tau)
        pan = rng.uniform(-0.55, 0.55) * min(1.0, 0.3 + i / 6.0)
        gl, gr = pan_gains(pan)
        out[:, 0] += amp * s * gl
        out[:, 1] += amp * s * gr
    # strike noise / shimmer
    if shimmer > 0:
        nz = rng.standard_normal(n) * np.exp(-t / (dur * 0.18))
        nz = bandpass(nz, max(200, base_hz * 2), 5200, 2)
        ns = rng.standard_normal(n) * np.exp(-t / (dur * 0.35))
        ns = highpass(ns, 3500, 2)
        out[:, 0] += shimmer * (0.35 * nz + 0.18 * ns)
        out[:, 1] += shimmer * (0.35 * nz + 0.18 * ns)
    na = int(attack * SR)
    out[:na] *= (np.arange(na) / na)[:, None] ** 2
    nr = int(min(1.5, dur * 0.3) * SR)
    out[-nr:] *= np.cos(0.5 * np.pi * np.arange(nr) / nr)[:, None] ** 2
    # normalise peak-ish then gain
    out *= gain / 3.0
    return out


def whoosh(t_peak, pre=0.9, post=1.0, gain=0.5, pan_from=-0.5, pan_to=0.5, seed=0,
           lo=260.0, hi=2600.0, air=0.35):
    """Soft air movement across a transition; stereo pan sweep."""
    rng = np.random.default_rng(seed)
    dur = pre + post
    n = int(dur * SR)
    t = np.arange(n) / SR
    env = np.where(t < pre,
                   (t / pre) ** 2.4,
                   np.exp(-(t - pre) / (post * 0.33)))
    env *= smoothstep(np.minimum(t / (pre * 0.9 + 1e-6), 1.0)) ** 0.25
    src = rng.standard_normal(n)
    main = bandpass(src, lo, hi, 2) * env
    # moving brightness: crossfade a darker and brighter band
    dark = bandpass(rng.standard_normal(n), lo * 0.6, hi * 0.45, 2) * env
    bright = bandpass(rng.standard_normal(n), lo * 1.6, hi * 1.9, 2) * env
    sw = np.clip(t / dur, 0, 1)
    main = dark * (1 - sw) * 0.7 + main * 0.8 + bright * sw * 0.55
    airy = highpass(rng.standard_normal(n), 4200, 2) * env * smoothstep(sw) ** 1.5
    sig = main + air * airy
    pan = pan_from + (pan_to - pan_from) * smoothstep(sw)
    th = (pan + 1) * 0.25 * np.pi
    st = np.stack([sig * np.cos(th), sig * np.sin(th)], axis=1)
    return st * gain


def riser(t_end, dur=1.8, gain=0.4, seed=0, f0=110.0, f1=220.0, noise_gain=0.8, tone_gain=0.5):
    """Tension swell ending at t_end: rising band noise + rising gliss sine."""
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = t / dur
    env = x ** 2.8
    # accelerating tremolo
    rate = 3.0 + 11.0 * x ** 2
    trem = 1.0 - 0.35 * (0.5 + 0.5 * np.sin(2 * np.pi * np.cumsum(rate) / SR))
    nz = rng.standard_normal(n)
    nz = highpass(nz, 700, 2) * 0.6 + bandpass(nz, 1800, 6500, 2) * 0.5
    air = highpass(rng.standard_normal(n), 5000, 2) * x ** 3
    nsig = (nz + 0.4 * air) * env * trem * noise_gain
    f = f0 * (f1 / f0) ** (x ** 1.5)
    ph = 2 * np.pi * np.cumsum(f) / SR
    tsig = (np.sin(ph) + 0.3 * np.sin(2 * ph + 0.4) + 0.15 * np.sin(3 * ph + 0.9)) * env * tone_gain
    sig = (nsig * 0.5 + tsig * 0.5)
    nr = int(0.035 * SR)
    sig[-nr:] *= np.linspace(1, 0, nr) ** 2
    na = int(0.15 * SR)
    sig[:na] *= np.linspace(0, 1, na) ** 2
    return sig * gain, t_end


def tick_sound(kind='tick', gain=1.0, seed=0):
    """Clock escapement click: tick (bright) / tock (darker). Ultra short."""
    rng = np.random.default_rng(seed)
    n = int(0.075 * SR)
    t = np.arange(n) / SR
    if kind == 'tick':
        f1, f2, tau = 3650.0, 5970.0, 0.011
    else:
        f1, f2, tau = 2680.0, 4210.0, 0.014
    click = rng.standard_normal(n) * np.exp(-t / 0.0022)
    click = bandpass(click, 1800, 6500, 2) * 0.55
    ring = (np.sin(2 * np.pi * f1 * t) + 0.45 * np.sin(2 * np.pi * f2 * t + 0.6)) * np.exp(-t / tau)
    wood = np.sin(2 * np.pi * 420.0 * t) * np.exp(-t / 0.012) * 0.35
    sig = click * 0.7 + ring * 0.5 + wood
    na = int(0.0008 * SR)
    sig[:na] *= np.arange(na) / na
    sig = lowpass(sig, 8000, 1)
    nr = int(0.01 * SR)
    sig[-nr:] *= np.linspace(1, 0, nr) ** 2
    return sig * gain


def gear_ratchet(gain=1.0, seed=0, count=6, spacing=0.028):
    rng = np.random.default_rng(seed)
    total = int((count * spacing + 0.08) * SR)
    out = np.zeros(total)
    for i in range(count):
        c = tick_sound('tick', gain=1.0, seed=seed + i) * (0.5 + 0.5 * i / count)
        s = int(i * spacing * SR * rng.uniform(0.85, 1.15))
        e = min(total, s + len(c))
        out[s:e] += c[:e - s] * 0.7
    out = lowpass(out, 4200, 1)
    return out * gain


def air_shimmer(t0, t1, gain=0.25, seed=0, f_lo=4200.0, f_hi=9000.0, peak=0.5):
    """Slowly swelling high air / fairy-dust noise bed."""
    rng = np.random.default_rng(seed)
    dur = t1 - t0
    n = int(dur * SR)
    t = np.arange(n) / SR
    env = smoothstep(t / (dur * peak)) ** 1.6 * smoothstep((dur - t) / (dur * (1 - peak) + 1e-6)) ** 1.4
    nzl = rng.standard_normal(n)
    nzr = rng.standard_normal(n)
    out = np.zeros((n, 2))
    for ch, nz in enumerate((nzl, nzr)):
        y = bandpass(nz, f_lo, f_hi, 2)
        trem = 1.0 - 0.35 * (0.5 + 0.5 * np.sin(2 * np.pi * (0.27 + 0.1 * ch) * t + rng.uniform(0, 6)))
        out[:, ch] = y * env * trem
    return out * gain


def sine_cluster(notes, t0, t1, gain=0.2, seed=0, attack=1.0, release=1.5, detune=3.0, lfo_rate=0.35):
    """Glassy high sine shimmers with slow tremolo and slight detune."""
    rng = np.random.default_rng(seed)
    hold = t1 - t0
    n = int((hold + release) * SR)
    t = np.arange(n) / SR
    env = asr_env(n, hold, attack, release)
    out = np.zeros((n, 2))
    for name in notes:
        f = hz(name)
        for v in range(2):
            ff = f * 2 ** (rng.uniform(-detune, detune) / 1200)
            lfo = 1.0 - 0.3 * (0.5 + 0.5 * np.sin(2 * np.pi * lfo_rate * rng.uniform(0.7, 1.4) * t + rng.uniform(0, 6.28)))
            s = np.sin(2 * np.pi * ff * t + rng.uniform(0, 6.28)) * lfo
            pan = rng.uniform(-0.75, 0.75)
            gl, gr = pan_gains(pan)
            out[:, 0] += s * gl
            out[:, 1] += s * gr
    out *= env[:, None]
    out *= gain / (len(notes) * 1.6)
    return out


# ============================================================================
# COMPOSITION
# ============================================================================
def build():
    buses = {k: Bus(k) for k in ['strings', 'hi_strings', 'piano', 'bells', 'arp', 'bass',
                                 'drums', 'ticks', 'fx', 'gong', 'shimmer', 'noise']}
    rng = np.random.default_rng(42)

    # ---------------------------------------------------------------- helpers
    def add_pad(t0, t1, notes, gain=0.55, attack=1.0, release=1.6, cutoff=1700.0,
                tilt=1.35, seed=0, voices=3, spread=0.7, bus='strings', **kw):
        sig = pad_chord(notes, t0, t1, gain=1.0, attack=attack, release=release,
                        cutoff=cutoff, tilt=tilt, seed=seed, voices=voices,
                        spread=spread, **kw)
        buses[bus].add(t0, sig, gain=gain)

    def add_piano(t, note, vel=0.7, dur=4.0, bright=0.9, pan=0.0, gain=1.0):
        bus = buses['piano']
        bus.add(t, piano_note(hz(note), dur=dur, vel=vel, bright=bright, seed=int(t * 1000) % 9999), gain=gain, pan=pan)

    def add_bell(t, note, vel=0.5, kind='glass', dur=2.6, pan=0.0, gain=1.0, decay=None, bus='bells'):
        buses[bus].add(t, glass_bell(hz(note), dur=dur, vel=vel, kind=kind, seed=int(t * 1000 + 7) % 9999, decay=decay), gain=gain, pan=pan)

    def add_pluck(t, note, vel=0.5, pan=0.0, gain=1.0, dur=2.2, bus='arp'):
        buses[bus].add(t, pluck(hz(note), dur=dur, vel=vel, seed=int(t * 1000 + 3) % 9999), gain=gain, pan=pan)

    def add_drum(t, gain=0.5, f_start=74.0, f_end=44.0, decay=0.33, pan=0.0, noise=0.45, sub=0.7, seed=5):
        buses['drums'].add(t, frame_drum(0, gain=gain, f_start=f_start, f_end=f_end, decay=decay, noise=noise, sub=sub, seed=seed), pan=pan)

    def add_heart(t, gain=0.5, seed=0):
        (d1, s1), (d2, s2) = heartbeat(0, gain=gain, seed=seed)
        buses['drums'].add(t + d1, s1)
        buses['drums'].add(t + d2, s2)

    def add_impact(t, gain=0.8, f_start=64.0, f_end=33.0, decay=0.9, seed=0, noise=0.45, dur=2.4):
        buses['fx'].add(t, deep_impact(gain=gain, f_start=f_start, f_end=f_end, dur=dur, decay=decay, seed=seed, noise=noise))

    def add_whoosh(t_peak, pre=0.9, post=1.0, gain=0.4, pan_from=-0.5, pan_to=0.5, seed=0, **kw):
        buses['fx'].add(t_peak - pre, whoosh(t_peak, pre=pre, post=post, gain=gain, pan_from=pan_from, pan_to=pan_to, seed=seed, **kw))

    def add_riser(t_end, dur=1.8, gain=0.3, seed=0, f0=110.0, f1=220.0, **kw):
        sig, _ = riser(t_end, dur=dur, gain=gain, seed=seed, f0=f0, f1=f1, **kw)
        buses['fx'].add(t_end - dur, sig)

    # ======================================================================
    # 00:00 – 00:05  COLD OPEN — ink, grain, a gold line, 天工
    # ======================================================================
    # Low sub drone (D1 + D2) swelling out of silence
    n_drone = int(51.0 * SR)
    td = np.arange(n_drone) / SR
    drone = (0.62 * np.sin(2 * np.pi * hz('D1') * td)
             + 0.55 * np.sin(2 * np.pi * hz('D2') * td + 0.4)
             + 0.20 * np.sin(2 * np.pi * hz('A2') * td + 1.3)
             + 0.10 * np.sin(2 * np.pi * hz('D3') * td + 2.1))
    # slow breathing
    drone *= 0.82 + 0.18 * np.sin(2 * np.pi * 0.055 * td - 1.2)
    denv = np.zeros(n_drone)
    # swell in over 2.2s, hold, fade out 48→51.5
    a = int(2.2 * SR)
    denv[:a] = np.sin(0.5 * np.pi * np.arange(a) / a) ** 2
    denv[a:] = 1.0
    fo = int(3.5 * SR)
    denv[-fo:] *= np.cos(0.5 * np.pi * np.arange(fo) / fo) ** 2
    # gentle ducking at chapter boundaries is handled by musical arrangement
    buses['bass'].add(0.0, drone * denv, gain=0.42)

    # Airy bed from the very start (very quiet) — "room tone" of the hall
    n_air = int(54.0 * SR)
    air = np.zeros((n_air, 2))
    for ch in range(2):
        nz = rng.standard_normal(n_air)
        air[:, ch] = bandpass(nz, 160, 950, 1) * 0.65 + bandpass(nz, 2600, 6500, 1) * 0.12
    ta = np.arange(n_air) / SR
    air_env = smoothstep(ta / 3.0) * (1.0 - 0.35 * smoothstep((ta - 44.0) / 8.0))
    air_env *= 1.0 - smoothstep((ta - 51.5) / 2.4)
    air_env *= 0.85 + 0.15 * np.sin(2 * np.pi * 0.07 * ta)
    buses['noise'].add(0.0, air * air_env[:, None], gain=0.030)

    # Heartbeat / sub pulse in the dark
    for i, (t, g) in enumerate([(0.70, 0.34), (1.95, 0.38), (3.20, 0.42), (4.28, 0.46)]):
        add_heart(t, gain=g, seed=100 + i * 3)

    # Gold hairline shimmer (title draws 2.2–3.4s)
    buses['fx'].add(1.0, whoosh(2.9, pre=1.6, post=1.8, gain=0.10, pan_from=-0.3, pan_to=0.3, seed=21, lo=900, hi=4200, air=0.5))
    add_bell(2.42, 'D5', vel=0.30, kind='glass', dur=3.6, pan=-0.2, gain=0.8)
    add_bell(2.58, 'A5', vel=0.22, kind='glass', dur=3.4, pan=0.25, gain=0.8)
    add_bell(3.42, 'D4', vel=0.30, kind='box', dur=4.0, pan=0.1, gain=0.9)

    # small pre-riser into chapter 1
    add_whoosh(T_CH1, pre=0.75, post=0.9, gain=0.30, pan_from=-0.35, pan_to=0.25, seed=31, lo=220, hi=1900, air=0.25)
    add_riser(T_CH1, dur=1.1, gain=0.16, seed=32, f0=hz('D4'), f1=hz('D5'))

    # ======================================================================
    # 00:05 – 00:16  CHAPTER 01 · 悬星台 — first light, piano motif
    # ======================================================================
    add_impact(T_CH1, gain=0.85, decay=1.0, seed=201)
    add_heart(T_CH1, gain=0.40, seed=210)

    # warm string pad  Dm(add9) → Bbmaj7 → Fmaj9 → C(add9)
    add_pad(5.0, 8.0, ['D2', 'A2', 'D3', 'F3', 'A3', 'E4'], gain=0.58, attack=1.2, release=1.7, cutoff=1500, tilt=1.32, seed=301, weights=[1.0, 0.9, 0.9, 0.85, 0.8, 0.6])
    add_pad(8.0, 10.8, ['Bb2', 'F3', 'A3', 'D4', 'F4'], gain=0.56, attack=1.0, release=1.6, cutoff=1500, tilt=1.32, seed=302, weights=[1.0, 0.9, 0.8, 0.8, 0.65])
    add_pad(10.8, 13.2, ['F2', 'C3', 'A3', 'C4', 'E4', 'G4'], gain=0.56, attack=1.0, release=1.6, cutoff=1600, tilt=1.32, seed=303, weights=[1.0, 0.9, 0.85, 0.8, 0.75, 0.6])
    add_pad(13.2, 16.0, ['C3', 'G3', 'C4', 'D4', 'E4', 'G4'], gain=0.54, attack=1.0, release=1.8, cutoff=1600, tilt=1.32, seed=304, weights=[1.0, 0.9, 0.85, 0.8, 0.75, 0.6])
    # soft high string halo (violin-ish) over chapters 1 & 2 — enters at 8.0
    add_pad(8.0, 10.8, ['F4', 'A4', 'D5'], gain=0.20, attack=1.6, release=1.8, cutoff=2600, tilt=1.55, seed=311, voices=2, bus='hi_strings', lfo_rate=0.16, vib=0.02)
    add_pad(10.8, 13.2, ['A4', 'C5', 'G5'], gain=0.20, attack=1.4, release=1.8, cutoff=2600, tilt=1.55, seed=312, voices=2, bus='hi_strings', lfo_rate=0.16, vib=0.02)
    add_pad(13.2, 16.0, ['G4', 'C5', 'E5'], gain=0.19, attack=1.4, release=1.8, cutoff=2600, tilt=1.55, seed=313, voices=2, bus='hi_strings', lfo_rate=0.16, vib=0.02)

    # bass roots
    for t0, t1, note, g in [(5.0, 8.0, 'D2', 0.34), (8.0, 10.8, 'Bb1', 0.34), (10.8, 13.2, 'F1', 0.30), (13.2, 16.0, 'C2', 0.32)]:
        buses['bass'].add(t0, bass_note(hz(note), t1 - t0, 0.9, 1.4, seed=int(t0)), gain=g)

    # felt-piano theme  (A4 D5 C5 Bb4 | A4 — F4 E4 D4)
    theme1 = [(5.75, 'A4', 0.62, 3.8), (6.50, 'D5', 0.66, 3.8), (7.25, 'C5', 0.54, 3.2),
              (8.00, 'Bb4', 0.56, 3.4), (8.50, 'A4', 0.58, 3.6), (9.50, 'F4', 0.50, 3.2),
              (10.00, 'E4', 0.46, 3.0), (10.50, 'D4', 0.56, 4.4)]
    for i, (t, n, v, d) in enumerate(theme1):
        add_piano(t, n, vel=v, dur=d, bright=0.85, pan=0.08 * (-1) ** i)
    # left-hand piano (soft)
    for (t, n, v) in [(5.75, 'D3', 0.36), (8.05, 'Bb2', 0.36), (10.82, 'F3', 0.34), (13.25, 'C3', 0.32)]:
        add_piano(t, n, vel=v, dur=5.2, bright=0.75, pan=-0.12)

    # music-box / glass bell answers
    add_bell(6.50, 'D6', vel=0.20, kind='box', dur=3.0, pan=-0.3, gain=0.7)
    add_bell(8.50, 'A5', vel=0.24, kind='glass', dur=3.2, pan=0.3, gain=0.75)
    add_bell(10.50, 'C6', vel=0.20, kind='glass', dur=3.2, pan=-0.25, gain=0.7)
    for i, (t, n, v) in enumerate([(12.30, 'A4', 0.24), (13.05, 'D5', 0.26), (13.80, 'C5', 0.22), (14.55, 'A4', 0.18)]):
        add_bell(t, n, vel=v, kind='box', dur=3.4, pan=0.25 * (-1) ** i, gain=0.85)

    # gentle pulse / heartbeats
    add_heart(8.0, gain=0.34, seed=220)
    add_heart(10.8, gain=0.32, seed=223)
    add_heart(13.2, gain=0.36, seed=226)
    add_heart(14.75, gain=0.30, seed=229)

    # transition into chapter 2
    add_whoosh(T_CH2, pre=1.0, post=1.1, gain=0.36, pan_from=0.4, pan_to=-0.35, seed=41, lo=300, hi=2800, air=0.35)
    add_riser(T_CH2, dur=1.4, gain=0.16, seed=42, f0=hz('A4'), f1=hz('A5'))

    # ======================================================================
    # 00:16 – 00:26  CHAPTER 02 · 晶生 — glass arpeggios, bright apex
    # ======================================================================
    add_impact(T_CH2, gain=0.62, f_start=58, f_end=36, decay=0.8, seed=202, noise=0.4)

    add_pad(16.0, 18.6, ['Bb2', 'F3', 'Bb3', 'C4', 'D4', 'F4', 'A4'], gain=0.56, attack=1.1, release=1.6, cutoff=1900, tilt=1.30, seed=401, weights=[1.0, 0.9, 0.85, 0.8, 0.8, 0.7, 0.55])
    add_pad(18.6, 21.0, ['A2', 'F3', 'C4', 'E4', 'G4', 'A4'], gain=0.54, attack=1.0, release=1.5, cutoff=2000, tilt=1.30, seed=402, weights=[1.0, 0.9, 0.85, 0.8, 0.7, 0.6])
    add_pad(21.0, 23.2, ['C3', 'G3', 'C4', 'D4', 'E4', 'G4'], gain=0.56, attack=0.9, release=1.5, cutoff=2300, tilt=1.26, seed=403, weights=[1.0, 0.9, 0.85, 0.8, 0.8, 0.7])
    add_pad(23.2, 26.0, ['F2', 'C3', 'F3', 'A3', 'C4', 'E4', 'G4', 'A4'], gain=0.58, attack=0.9, release=1.9, cutoff=2300, tilt=1.26, seed=404, weights=[1.0, 0.95, 0.9, 0.85, 0.8, 0.75, 0.65, 0.55])
    # airy upper strings
    add_pad(16.0, 18.6, ['F4', 'A4', 'C5', 'D5'], gain=0.24, attack=1.5, release=1.7, cutoff=3000, tilt=1.55, seed=411, voices=2, bus='hi_strings', lfo_rate=0.17, vib=0.025)
    add_pad(18.6, 21.0, ['A4', 'C5', 'E5', 'G5'], gain=0.24, attack=1.3, release=1.6, cutoff=3000, tilt=1.55, seed=412, voices=2, bus='hi_strings', lfo_rate=0.17, vib=0.025)
    add_pad(21.0, 23.2, ['G4', 'C5', 'E5', 'G5', 'D6'], gain=0.27, attack=1.2, release=1.5, cutoff=3400, tilt=1.50, seed=413, voices=2, bus='hi_strings', lfo_rate=0.19, vib=0.025)
    add_pad(23.2, 26.0, ['A4', 'C5', 'E5', 'G5', 'C6'], gain=0.27, attack=1.1, release=1.9, cutoff=3400, tilt=1.50, seed=414, voices=2, bus='hi_strings', lfo_rate=0.19, vib=0.025)

    for t0, t1, note, g in [(16.0, 18.6, 'Bb1', 0.32), (18.6, 21.0, 'F1', 0.30), (21.0, 23.2, 'C2', 0.32), (23.2, 26.0, 'F1', 0.30)]:
        buses['bass'].add(t0, bass_note(hz(note), t1 - t0, 0.8, 1.4, seed=int(t0)), gain=g)

    # glass arpeggio — sparse → flowing → 16th apex → dissolve
    arp = []
    # 16.0–18.6 sparse (8ths, Bbadd9)
    for t, n, v in [(16.05, 'Bb4', 0.30), (16.80, 'D5', 0.32), (17.55, 'F5', 0.34), (18.30, 'A5', 0.34)]:
        arp.append((t, n, v))
    # 18.6–21.0 flowing (8ths, Fmaj9 → ties into Cadd9 at 21.0)
    seq2 = ['A4', 'C5', 'E5', 'G5', 'A5', 'C6', 'E6']
    for i, n in enumerate(seq2):
        t = 18.60 + i * 0.375
        arp.append((t, n, 0.34 + 0.03 * i))
    # 21.0–23.25 16th-note apex (Cadd9 → Fmaj9)
    seq3 = ['C5', 'D5', 'E5', 'G5', 'C6', 'D6', 'E6', 'G6',
            'G5', 'C6', 'D6', 'E6', 'C6', 'E6', 'D6', 'G6',
            'A5', 'C6', 'E6', 'G6', 'A6', 'G6', 'E6', 'C6']
    for i, n in enumerate(seq3):
        t = 21.0 + i * 0.1875
        acc = 1.0 if i % 4 == 0 else 0.78
        v = (0.38 + 0.16 * math.sin(min(i / 22.0, 1.0) * math.pi)) * acc
        arp.append((t, n, v))
    # 23.4–25.6 dissolve (8ths, Fmaj9)
    for i, (dt, n, v) in enumerate([(0.0, 'F5', 0.38), (0.4, 'A5', 0.36), (0.8, 'C6', 0.34), (1.2, 'E6', 0.31), (1.6, 'G6', 0.28), (2.0, 'F6', 0.24), (2.4, 'C6', 0.20)]):
        arp.append((23.5 + dt, n, v))
    for i, (t, n, v) in enumerate(arp):
        buses['arp'].add(t, glass_bell(hz(n), dur=2.4, vel=v, kind='glass', seed=1000 + i, decay=0.72), pan=0.35 * math.sin(i * 1.7))
    # harp soft notes
    for i, (t, n, v) in enumerate([(16.05, 'Bb3', 0.34), (18.65, 'F3', 0.32), (21.05, 'C4', 0.36), (23.25, 'F3', 0.34)]):
        add_pluck(t, n, vel=v, pan=-0.12, dur=3.2, gain=0.9)
    # piano anchors
    for (t, n, v) in [(16.10, 'Bb3', 0.40), (18.70, 'F4', 0.42), (21.10, 'C4', 0.42), (23.30, 'A4', 0.42)]:
        add_piano(t, n, vel=v, dur=4.2, bright=0.95, pan=-0.05)

    # shimmering apex — high sine cluster + air sparkle 21.0–26.0
    buses['shimmer'].add(0.0, _place(sine_cluster(['C6', 'D6', 'G6', 'C7'], 21.0, 25.6, gain=0.55, seed=77, attack=2.2, release=2.0, lfo_rate=0.4), 21.0, 'start'))
    buses['noise'].add(0.0, _place(air_shimmer(20.6, 26.3, gain=0.34, seed=78, f_lo=4200, f_hi=9500, peak=0.42), 20.6, 'start'))
    # crystal bell glints near apex
    for i, (t, n, v, p) in enumerate([(22.45, 'G6', 0.26, -0.5), (22.70, 'C7', 0.20, 0.45), (22.95, 'E6', 0.22, 0.2), (23.30, 'G6', 0.20, -0.3), (24.15, 'C6', 0.22, 0.5), (24.90, 'A5', 0.20, -0.5)]):
        add_bell(t, n, vel=v, kind='glass', dur=3.0, pan=p, gain=0.8)

    for i, t in enumerate([16.0, 19.0, 21.2, 23.3]):
        add_heart(t, gain=0.32 + 0.03 * i, seed=240 + i * 3)

    # transition into chapter 3
    add_whoosh(T_CH3, pre=1.1, post=1.0, gain=0.40, pan_from=0.35, pan_to=-0.3, seed=51, lo=260, hi=2400, air=0.3)
    add_riser(T_CH3, dur=1.7, gain=0.24, seed=52, f0=hz('A4'), f1=hz('D5'))

    # ======================================================================
    # 00:26 – 00:36  CHAPTER 03 · 浑天 — clockwork, pulse tightens, A7 tension
    # ======================================================================
    add_impact(T_CH3, gain=0.78, f_start=62, f_end=33, decay=0.95, seed=203)

    add_pad(26.0, 28.8, ['D2', 'A2', 'D3', 'F3', 'A3', 'E4'], gain=0.56, attack=0.8, release=1.5, cutoff=1350, tilt=1.30, seed=501, weights=[1.0, 0.95, 0.9, 0.85, 0.8, 0.55])
    add_pad(28.8, 31.4, ['Bb1', 'F2', 'Bb2', 'D3', 'F3', 'Bb3', 'D4'], gain=0.56, attack=0.8, release=1.5, cutoff=1350, tilt=1.30, seed=502, weights=[1.0, 0.95, 0.9, 0.85, 0.8, 0.7, 0.6])
    add_pad(31.4, 33.8, ['G2', 'D3', 'G3', 'Bb3', 'D4', 'F4'], gain=0.56, attack=0.8, release=1.4, cutoff=1450, tilt=1.30, seed=503, weights=[1.0, 0.95, 0.9, 0.85, 0.75, 0.6])
    add_pad(33.8, 36.0, ['A1', 'E2', 'A2', 'E3', 'G3', 'D4'], gain=0.58, attack=0.7, release=1.0, cutoff=1500, tilt=1.28, seed=504, weights=[1.0, 0.95, 0.9, 0.85, 0.75, 0.6])
    # A7sus → A7 tension (C# enters at 34.55)
    add_pad(34.55, 36.0, ['C#4', 'E4', 'A4'], gain=0.34, attack=0.7, release=0.8, cutoff=1900, tilt=1.40, seed=505, voices=3, weights=[0.8, 0.8, 0.7])
    # high string tension riser note
    add_pad(34.3, 36.0, ['A4', 'E5'], gain=0.20, attack=1.0, release=0.6, cutoff=2800, tilt=1.55, seed=506, voices=2, bus='hi_strings', vib=0.02)

    for t0, t1, note, g in [(26.0, 28.8, 'D2', 0.34), (28.8, 31.4, 'Bb1', 0.34), (31.4, 33.8, 'G1', 0.32), (33.8, 36.0, 'A1', 0.34)]:
        buses['bass'].add(t0, bass_note(hz(note), t1 - t0, 0.5, 1.0, seed=int(t0)), gain=g)

    # low pizzicato ostinato in 8ths (0.375 s), driven by clockwork
    def ostinato(t_start, t_end, pattern, gain0=0.42, accent=1.25):
        k = 0
        t = t_start
        while t < t_end - 0.05:
            n = pattern[k % len(pattern)]
            if n is not None:
                vel = 0.5 * (accent if k % 4 == 0 else 0.85) * gain0 * 2.0
                buses['bass'].add(t, pluck(hz(n), dur=0.55, vel=vel, seed=2000 + k, bright=0.55, harp=False), gain=0.75, pan=0.08 * (-1) ** k)
            t += 0.375
            k += 1

    ostinato(26.0, 28.8, ['D2', None, 'D2', 'A2', None, 'D2', 'F2', None])
    ostinato(28.8, 31.4, ['Bb1', None, 'Bb1', 'F2', None, 'Bb1', 'D2', None])
    ostinato(31.4, 33.8, ['G2', None, 'G2', 'D3', None, 'G2', 'Bb2', None])
    ostinato(33.8, 36.0, ['A1', None, 'A1', 'E2', None, 'A1', 'E2', 'G2'], accent=1.35)

    # clock ticking — 8ths, tightening to 16ths in the final 2.2 s
    def ticking(t_start, t_end, interval0, interval1, gain0, gain1, seed=0):
        rngt = np.random.default_rng(seed)
        t = t_start
        k = 0
        while t < t_end - 0.01:
            x = (t - t_start) / max(1e-6, (t_end - t_start))
            g = gain0 + (gain1 - gain0) * (x ** 1.6)
            kind = 'tick' if k % 2 == 0 else 'tock'
            pan = -0.28 if k % 2 == 0 else 0.28
            buses['ticks'].add(t, tick_sound(kind, gain=g * (1.0 if k % 4 == 0 else 0.72), seed=3000 + k), pan=pan)
            iv = interval0 + (interval1 - interval0) * (x ** 2)
            t += iv
            k += 1

    ticking(26.0, 33.8, 0.375, 0.375, 0.36, 0.44, seed=3100)
    ticking(33.8, 36.0, 0.375, 0.1875, 0.44, 0.58, seed=3200)
    # gear ratchets in the gaps
    for i, (t, g) in enumerate([(27.55, 0.26), (30.15, 0.28), (32.55, 0.30), (33.55, 0.34), (34.85, 0.36), (35.35, 0.40), (35.72, 0.42)]):
        buses['ticks'].add(t, gear_ratchet(gain=g, seed=3300 + i, count=6 + (i % 3), spacing=0.026), pan=0.35 * (-1) ** i)

    # dark low piano motif (octave below ch.1) 29.1–34.9
    theme3 = [(29.10, 'A3', 0.52, 3.4), (29.85, 'D4', 0.56, 3.4), (30.60, 'C4', 0.46, 3.0),
              (31.35, 'Bb3', 0.48, 3.2), (31.85, 'A3', 0.50, 3.2), (32.85, 'F3', 0.44, 3.0),
              (33.35, 'E3', 0.42, 3.0), (33.85, 'D3', 0.52, 4.0)]
    for i, (t, n, v, d) in enumerate(theme3):
        add_piano(t, n, vel=v, dur=d, bright=0.72, pan=0.1 * (-1) ** i)

    # heartbeat / taiko: steady then tightening
    for i, t in enumerate([26.0, 27.5, 29.0, 30.5, 32.0, 33.1]):
        add_heart(t, gain=0.40 + 0.012 * i, seed=260 + i * 3)
    for i, (t, g) in enumerate([(33.8, 0.46), (34.3, 0.48), (34.8, 0.50), (35.2, 0.52), (35.6, 0.55), (35.85, 0.58)]):
        add_drum(t, gain=g, f_start=80, f_end=42, decay=0.30, noise=0.55, seed=280 + i)
        add_drum(t + 0.19, gain=g * 0.45, f_start=70, f_end=40, decay=0.22, noise=0.4, seed=290 + i)

    # transition into chapter 4
    add_whoosh(T_CH4, pre=1.1, post=1.3, gain=0.44, pan_from=-0.45, pan_to=0.3, seed=61, lo=240, hi=2600, air=0.4)
    add_riser(T_CH4, dur=2.0, gain=0.30, seed=62, f0=hz('A3'), f1=hz('A4'))

    # ======================================================================
    # 00:36 – 00:46  CHAPTER 04 · 云田 — warm resolved theme, airy lift
    # ======================================================================
    add_impact(T_CH4, gain=0.72, f_start=60, f_end=36, decay=0.95, seed=204, noise=0.35)

    add_pad(36.0, 38.8, ['F2', 'C3', 'F3', 'A3', 'C4', 'E4', 'G4'], gain=0.58, attack=1.0, release=1.7, cutoff=1900, tilt=1.28, seed=601, weights=[1.0, 0.95, 0.9, 0.85, 0.8, 0.75, 0.6])
    add_pad(38.8, 41.4, ['C2', 'G2', 'C3', 'G3', 'C4', 'D4', 'E4', 'G4'], gain=0.58, attack=1.0, release=1.6, cutoff=2000, tilt=1.28, seed=602, weights=[1.0, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.6])
    add_pad(41.4, 43.8, ['D3', 'A3', 'D4', 'F4', 'G4', 'C5'], gain=0.58, attack=0.9, release=1.6, cutoff=2100, tilt=1.28, seed=603, weights=[1.0, 0.95, 0.9, 0.85, 0.8, 0.65])
    add_pad(43.8, 46.0, ['Bb2', 'F3', 'Bb3', 'C4', 'D4', 'F4', 'A4'], gain=0.60, attack=0.9, release=2.0, cutoff=2300, tilt=1.26, seed=604, weights=[1.0, 0.95, 0.9, 0.85, 0.8, 0.75, 0.65])
    # airy high strings — lift at 43.8
    add_pad(36.0, 38.8, ['A4', 'C5', 'E5', 'G5'], gain=0.26, attack=1.5, release=1.8, cutoff=3100, tilt=1.52, seed=611, voices=2, bus='hi_strings', lfo_rate=0.15, vib=0.025)
    add_pad(38.8, 41.4, ['G4', 'C5', 'D5', 'E5'], gain=0.26, attack=1.3, release=1.7, cutoff=3100, tilt=1.52, seed=612, voices=2, bus='hi_strings', lfo_rate=0.15, vib=0.025)
    add_pad(41.4, 43.8, ['A4', 'D5', 'F5', 'G5'], gain=0.27, attack=1.2, release=1.6, cutoff=3200, tilt=1.50, seed=613, voices=2, bus='hi_strings', lfo_rate=0.16, vib=0.025)
    add_pad(43.8, 46.0, ['A4', 'C5', 'F5', 'A5', 'C6'], gain=0.34, attack=1.1, release=1.8, cutoff=3600, tilt=1.48, seed=614, voices=3, bus='hi_strings', lfo_rate=0.18, vib=0.025)

    for t0, t1, note, g in [(36.0, 38.8, 'F1', 0.32), (38.8, 41.4, 'C2', 0.32), (41.4, 43.8, 'D2', 0.32), (43.8, 46.0, 'Bb1', 0.34)]:
        buses['bass'].add(t0, bass_note(hz(note), t1 - t0, 0.7, 1.3, seed=int(t0)), gain=g)

    # warm piano theme — 36.75 → 44.3
    theme4 = [(36.75, 'C5', 0.60, 3.8), (37.50, 'A4', 0.56, 3.6), (38.25, 'G4', 0.52, 3.4),
              (39.00, 'F4', 0.54, 3.6), (39.50, 'A4', 0.56, 3.8), (40.50, 'C5', 0.60, 3.8),
              (41.25, 'D5', 0.62, 4.0), (42.00, 'C5', 0.54, 3.4), (42.75, 'A4', 0.54, 3.6),
              (43.50, 'G4', 0.50, 3.2), (44.25, 'F4', 0.56, 4.6)]
    for i, (t, n, v, d) in enumerate(theme4):
        add_piano(t, n, vel=v, dur=d, bright=0.92, pan=0.07 * (-1) ** i)
    for (t, n, v) in [(36.75, 'F3', 0.34), (38.85, 'C3', 0.32), (41.45, 'D3', 0.34), (43.85, 'Bb2', 0.34)]:
        add_piano(t, n, vel=v, dur=5.2, bright=0.78, pan=-0.1)
    # lift: ascending piano octave figure 44.6–45.7
    for i, (t, n, v) in enumerate([(44.70, 'A4', 0.42), (45.05, 'C5', 0.46), (45.40, 'D5', 0.5), (45.70, 'F5', 0.52)]):
        add_piano(t, n, vel=v, dur=3.2, bright=1.0, pan=0.15)

    # gentle celesta/harp arps (sparkling water light)
    arp4 = [(36.2, 'A4', 0.26), (36.6, 'C5', 0.26), (37.0, 'F5', 0.28), (37.4, 'G5', 0.26),
            (38.0, 'C5', 0.26), (38.4, 'E5', 0.26), (38.8, 'G5', 0.28), (39.2, 'C6', 0.27),
            (39.6, 'G5', 0.26), (40.0, 'E5', 0.26), (40.4, 'D5', 0.26), (40.8, 'G5', 0.27),
            (41.4, 'A4', 0.26), (41.8, 'D5', 0.26), (42.2, 'F5', 0.28), (42.6, 'G5', 0.27),
            (43.0, 'A5', 0.28), (43.4, 'F5', 0.26), (43.8, 'D5', 0.26), (44.2, 'F5', 0.28),
            (44.6, 'A5', 0.30), (45.0, 'C6', 0.30), (45.4, 'F6', 0.28), (45.78, 'A5', 0.26)]
    for i, (t, n, v) in enumerate(arp4):
        buses['arp'].add(t, glass_bell(hz(n), dur=2.2, vel=v, kind='celesta', seed=4000 + i, decay=0.6), pan=0.4 * math.sin(i * 2.1))
    # bells
    for i, (t, n, v, p) in enumerate([(37.0, 'C6', 0.20, -0.3), (39.1, 'E6', 0.20, 0.3), (41.3, 'D6', 0.22, -0.25), (43.3, 'C6', 0.22, 0.3), (44.9, 'F6', 0.20, -0.35), (45.6, 'A6', 0.18, 0.35)]):
        add_bell(t, n, vel=v, kind='glass', dur=3.0, pan=p, gain=0.75)

    # air sparkle / gold light leaks sonified
    buses['noise'].add(0.0, _place(air_shimmer(36.4, 46.4, gain=0.22, seed=79, f_lo=3800, f_hi=9000, peak=0.72), 36.4, 'start'))

    for i, t in enumerate([36.0, 38.8, 41.4, 43.8, 45.2]):
        add_heart(t, gain=0.36 + 0.015 * i, seed=270 + i * 3)
    for i, (t, g) in enumerate([(45.05, 0.42), (45.45, 0.46), (45.78, 0.52)]):
        add_drum(t, gain=g, f_start=78, f_end=40, decay=0.34, noise=0.5, seed=295 + i)
    # transition into finale
    add_whoosh(T_FIN, pre=1.3, post=1.6, gain=0.50, pan_from=-0.35, pan_to=0.35, seed=71, lo=200, hi=2400, air=0.45)
    add_riser(T_FIN, dur=2.2, gain=0.34, seed=72, f0=hz('A3'), f1=hz('A5'))

    # ======================================================================
    # 00:46 – 00:54  FINALE — D major bloom, main title, seal, fade to ink
    # ======================================================================
    add_impact(T_FIN, gain=1.0, f_start=66, f_end=31, dur=3.2, decay=1.35, seed=205, noise=0.5)
    add_heart(T_FIN, gain=0.48, seed=299)

    # D(add9) major — warm, open, sustained; fades under the seal
    add_pad(46.0, 52.2, ['D2', 'A2', 'D3', 'F#3', 'A3', 'D4', 'E4', 'F#4', 'A4'], gain=0.78, attack=0.7, release=3.2, cutoff=2100, tilt=1.26, seed=701, weights=[1.0, 0.95, 0.95, 0.9, 0.88, 0.85, 0.75, 0.72, 0.62])
    add_pad(46.0, 52.0, ['A4', 'D5', 'F#5', 'A5', 'E5'], gain=0.44, attack=1.2, release=3.0, cutoff=3500, tilt=1.48, seed=702, voices=3, bus='hi_strings', lfo_rate=0.14, vib=0.025)
    # bass D1/D2 with slow release
    buses['bass'].add(T_FIN, bass_note(hz('D2'), 5.2, 0.35, 2.6, seed=710, harmonics=0.3), gain=0.46)
    buses['bass'].add(T_FIN, bass_note(hz('D1'), 5.0, 0.6, 2.6, seed=711, harmonics=0.1), gain=0.28)

    # gongs: big tam-tam at 46, bowl at 50.7 (title/seal)
    buses['gong'].add(46.0, gong(hz('D2'), dur=10.5, gain=0.98, seed=801, bright=0.9, shimmer=0.3))
    buses['gong'].add(46.05, gong(hz('D3'), dur=8.5, gain=0.55, seed=802, bright=1.0, shimmer=0.22))
    buses['gong'].add(50.65, gong(hz('D3'), dur=6.5, gain=0.42, seed=803, bright=0.85, shimmer=0.18))
    buses['gong'].add(50.70, gong(hz('A3'), dur=5.5, gain=0.28, seed=804, bright=0.8, shimmer=0.12))

    # final piano: rolled D major chord + closing major-key echo of the motif
    for i, (dt, n, v) in enumerate([(0.30, 'D3', 0.48), (0.36, 'A3', 0.44), (0.42, 'D4', 0.46), (0.48, 'F#4', 0.46), (0.54, 'A4', 0.48), (0.60, 'D5', 0.50)]):
        add_piano(46.0 + dt, n, vel=v, dur=5.5, bright=0.95, pan=-0.18 + 0.07 * i)
    mel = [(47.65, 'F#4', 0.48, 4.5), (48.40, 'A4', 0.50, 4.5), (49.15, 'D5', 0.56, 5.0),
           (50.20, 'E5', 0.46, 4.5), (50.95, 'D5', 0.54, 5.5)]
    for i, (t, n, v, d) in enumerate(mel):
        add_piano(t, n, vel=v, dur=d, bright=0.95, pan=0.08 * (-1) ** i)
    add_piano(47.65, 'D3', vel=0.34, dur=6.0, bright=0.78, pan=-0.1)
    add_piano(49.15, 'A3', vel=0.34, dur=6.0, bright=0.78, pan=-0.1)
    add_piano(50.95, 'D3', vel=0.36, dur=6.0, bright=0.78, pan=-0.1)

    # bells for the main title
    for i, (t, n, v, p) in enumerate([(46.65, 'D5', 0.26, -0.3), (47.40, 'A5', 0.24, 0.3), (48.20, 'F#5', 0.26, -0.2), (49.20, 'D6', 0.22, 0.25), (50.10, 'A5', 0.20, -0.3)]):
        add_bell(t, n, vel=v, kind='glass', dur=3.8, pan=p, gain=0.8)
    # soft harp cascade under the strip of chapter plates (46.3–48.2)
    for i, (t, n, v) in enumerate([(46.30, 'D4', 0.34), (46.55, 'F#4', 0.32), (46.80, 'A4', 0.32), (47.05, 'D5', 0.34), (47.30, 'F#5', 0.30), (47.55, 'A5', 0.28)]):
        add_pluck(t, n, vel=v, pan=-0.35 + 0.14 * i, dur=3.0, gain=0.85)
    # air sparkle
    buses['noise'].add(0.0, _place(air_shimmer(46.2, 52.4, gain=0.24, seed=80, f_lo=4000, f_hi=9500, peak=0.35), 46.2, 'start'))

    # the seal lands at 51.2 — soft paper / wood thump
    seal_thump = frame_drum(0, gain=0.55, f_start=120, f_end=62, decay=0.16, noise=0.9, sub=0.3, seed=901)
    buses['drums'].add(T_SEAL, seal_thump)
    rngs = np.random.default_rng(902)
    paper = rngs.standard_normal(int(0.10 * SR)) * np.exp(-np.arange(int(0.10 * SR)) / (0.022 * SR))
    paper = bandpass(paper, 700, 3600, 2)
    paper[:200] *= np.linspace(0, 1, 200)
    buses['fx'].add(T_SEAL, paper * 0.16, pan=0.15)
    buses['fx'].add(T_SEAL + 0.01, whoosh(T_SEAL + 0.01, pre=0.25, post=0.8, gain=0.14, pan_from=0.2, pan_to=-0.1, seed=903, lo=500, hi=3000, air=0.3))

    # tiny final high chime as the frame fades
    add_bell(52.55, 'D6', vel=0.16, kind='glass', dur=3.0, pan=0.2, gain=0.7)

    return buses


def _place(sig, t, mode='start'):
    """Place a stereo/mono buffer into a zero array at absolute start time."""
    out = np.zeros((N, 2)) if sig.ndim == 2 else np.zeros(N)
    s = int(round(t * SR))
    e = min(N, s + len(sig))
    if e > s:
        out[s:e] = sig[:e - s]
    return out


# ----------------------------------------------------------------------------
# Mixdown
# ----------------------------------------------------------------------------
def mixdown(buses, verbose=True):
    # per-bus processing & gain
    hall = make_ir(rt60=3.6, predelay=0.045, seed=11)
    room = make_ir(rt60=0.85, predelay=0.008, seed=23, early=True, damp_hi=0.7, width=0.85)
    plate = make_ir(rt60=2.2, predelay=0.02, seed=37, damp_hi=0.65, width=1.0)

    # delayed copies for arp / bells
    buses['arp'].x = pingpong(buses['arp'].x, 0.5625, mix=0.34, fb=0.38, taps=5, lp=3600)
    buses['bells'].x = pingpong(buses['bells'].x, 0.75, mix=0.20, fb=0.32, taps=4, lp=3200)

    gains = {
        'strings': 1.22, 'hi_strings': 1.15, 'piano': 1.15, 'bells': 1.50, 'arp': 1.04,
        'bass': 0.35, 'drums': 1.05, 'ticks': 1.90, 'fx': 0.80, 'gong': 1.80,
        'shimmer': 1.20, 'noise': 0.62,
    }
    sends_hall = {
        'strings': 0.42, 'hi_strings': 0.55, 'piano': 0.42, 'bells': 0.62, 'arp': 0.55,
        'bass': 0.05, 'drums': 0.16, 'ticks': 0.16, 'fx': 0.30, 'gong': 0.50,
        'shimmer': 0.65, 'noise': 0.20,
    }
    sends_room = {
        'strings': 0.0, 'hi_strings': 0.0, 'piano': 0.10, 'bells': 0.08, 'arp': 0.05,
        'bass': 0.0, 'drums': 0.22, 'ticks': 0.26, 'fx': 0.10, 'gong': 0.05,
        'shimmer': 0.0, 'noise': 0.0,
    }
    sends_plate = {
        'strings': 0.0, 'hi_strings': 0.12, 'piano': 0.18, 'bells': 0.2, 'arp': 0.25,
        'bass': 0.0, 'drums': 0.0, 'ticks': 0.0, 'fx': 0.0, 'gong': 0.0,
        'shimmer': 0.25, 'noise': 0.0,
    }

    dry = np.zeros((N, 2))
    s_hall = np.zeros((N, 2))
    s_room = np.zeros((N, 2))
    s_plate = np.zeros((N, 2))
    stats = {}
    for name, bus in buses.items():
        x = bus.x * gains[name]
        dry += x
        s_hall += bus.x * gains[name] * sends_hall[name]
        s_room += bus.x * gains[name] * sends_room[name]
        s_plate += bus.x * gains[name] * sends_plate[name]
        stats[name] = {'peak': round(peak(x), 4), 'rms_db': round(20 * math.log10(rms(x) + 1e-12), 1)}

    w_hall = convolve_reverb(s_hall, hall) * 1.15
    w_room = convolve_reverb(s_room, room) * 1.00
    w_plate = convolve_reverb(s_plate, plate) * 0.85
    wet = w_hall + w_room + w_plate

    mix = dry + wet
    stats['_wet'] = {'peak': round(peak(wet), 4), 'rms_db': round(20 * math.log10(rms(wet) + 1e-12), 1)}
    stats['_dry'] = {'peak': round(peak(dry), 4), 'rms_db': round(20 * math.log10(rms(dry) + 1e-12), 1)}

    # gentle high-pass below 24 Hz (keep sub D1 at 36.7 intact)
    mix = highpass(mix, 24.0, 2)

    # ------------------------------------------------------------------ glue
    # Smooth RMS-ish compressor: detect a smoothed envelope, apply gentle ratio,
    # then normalise and soft-limit.
    env = _follow_envelope(mix, attack=0.02, release=0.35)
    threshold = np.percentile(env, 68)
    ratio = 1.45
    over = np.maximum(env - threshold, 0.0)
    gain_red = 1.0 / (1.0 + over * (ratio - 1.0) / (threshold + 1e-9))
    gain_red = np.clip(gain_red, 0.45, 1.0)
    # smooth gain reduction (avoid zipper / pumping)
    gsm = signal.sosfilt(signal.butter(1, 6.0, btype='low', fs=SR, output='sos'), gain_red)
    mix = mix * gsm[:, None]

    # gentle master tone shaping: slight low-mid warmth, air roll-off
    mix = _shelf(mix)

    # final fade at the very end (tail to silence)
    mix *= _master_fade(DUR, 0.0, 1.4)[:, None]

    # normalise peak and report
    pk = peak(mix)
    stats['_pre_normalize'] = {'peak': round(pk, 4), 'rms_db': round(20 * math.log10(rms(mix) + 1e-12), 1)}
    mix = mix / pk * 0.89       # about -1.0 dBFS peak before loudness trim
    return mix, stats


def _follow_envelope(x, attack=0.02, release=0.35):
    """Stereo-linked smoothed peak/RMS envelope (vectorised-ish with lfilter)."""
    mono = np.max(np.abs(x), axis=1)
    # fast peak-ish smoothing via one-pole filters with different time constants
    # two-stage: instant-ish attack, slow release approximated by max of both
    a_att = signal.sosfilt(signal.butter(1, 1.0 / (2 * np.pi * attack), btype='low', fs=SR, output='sos'), mono)
    a_rel = signal.sosfilt(signal.butter(1, 1.0 / (2 * np.pi * release), btype='low', fs=SR, output='sos'), mono)
    env = np.maximum(a_att, a_rel) * 1.25 + 1e-9
    return env


def _shelf(mix):
    """Very gentle tonal finish: add a touch of air, tame 150–250 Hz slightly."""
    low = lowpass(mix, 150, 2)
    high = highpass(mix, 5500, 2)
    out = mix - 0.10 * low + 0.12 * high
    return out


def _master_fade(dur, fade_in, fade_out):
    n = int(round(dur * SR))
    env = np.ones(n)
    a = int(fade_in * SR)
    b = int(fade_out * SR)
    if a > 0:
        env[:a] *= np.linspace(0, 1, a) ** 2
    if b > 0:
        env[-b:] *= np.cos(0.5 * np.pi * np.arange(b) / b) ** 2
    return env


def write_wav_24(path, x, sr=SR):
    x = np.asarray(x, dtype=np.float64)
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    x = np.clip(x, -1.0, 1.0)
    i = np.round(x * 8388607.0).astype(np.int32)
    b = np.zeros((i.shape[0], i.shape[1], 3), dtype=np.uint8)
    b[..., 0] = i & 0xFF
    b[..., 1] = (i >> 8) & 0xFF
    b[..., 2] = (i >> 16) & 0xFF
    with wave.open(path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(3)
        w.setframerate(sr)
        w.writeframes(b.tobytes())


def limit_soft(mix, ceiling=0.89, drive=1.0):
    """Soft-knee look-ahead-free limiter using tanh above knee; transparent."""
    x = mix * drive
    knee = ceiling * 0.78
    mag = np.abs(x)
    over = np.maximum(mag - knee, 0.0)
    span = ceiling - knee
    limited = np.where(mag > knee, knee + span * np.tanh(over / span), mag)
    limited = np.where(mag > 1e-12, limited * x / mag, 0.0)
    return limited


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=os.path.join(ROOT, 'video', 'tiangong-score.wav'))
    ap.add_argument('--lufs', type=float, default=-15.5, help='target integrated loudness (approx)')
    ap.add_argument('--peak', type=float, default=-1.2, help='target true-peak ceiling in dBFS')
    ap.add_argument('--gain', type=float, default=None, help='optional fixed master gain in dB (skips LUFS auto)')
    ap.add_argument('--stats', default=os.path.join(ROOT, 'tools', 'trailer', 'audio_stats.json'))
    args = ap.parse_args()

    print('[score] building buses …', flush=True)
    buses = build()
    print('[score] mixing & reverb …', flush=True)
    mix, stats = mixdown(buses)

    # loudness: use ffmpeg ebur128 to measure and trim gain to target, keeping peak < ceiling
    ceiling = 10 ** (args.peak / 20.0)
    out = mix.copy()
    if args.gain is not None:
        out = out * 10 ** (args.gain / 20.0)
        out = limit_soft(out, ceiling=ceiling, drive=1.0)
    else:
        tmp = args.out + '.tmp.wav'
        meas = measure_lufs(out, tmp)
        if meas is not None:
            delta = args.lufs - meas['integrated']
            out = out * 10 ** (delta / 20.0)
            out = limit_soft(out, ceiling=ceiling, drive=1.0)
            m2 = measure_lufs(out, tmp)
            if m2 is not None:
                # one more gentle trim if limiter changed loudness
                d2 = args.lufs - m2['integrated']
                if abs(d2) > 0.3:
                    out = out * 10 ** (min(d2, 1.5) / 20.0)
                    out = limit_soft(out, ceiling=ceiling, drive=1.0)
            stats['_lufs'] = m2
        else:
            out = out * (ceiling / 0.99) / max(peak(out), 1e-9) * 0.5
        try:
            os.remove(tmp)
        except OSError:
            pass

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    write_wav_24(args.out, out)
    stats['_final'] = {'peak_dbfs': round(20 * math.log10(peak(out) + 1e-12), 2),
                       'rms_db': round(20 * math.log10(rms(out) + 1e-12), 2),
                       'duration_s': DUR, 'sample_rate': SR}
    with open(args.stats, 'w') as f:
        json.dump(stats, f, indent=2, ensure_ascii=False)
    print('[score] final:', json.dumps(stats['_final']), flush=True)
    print('[score] lufs :', stats.get('_lufs'), flush=True)
    print('[score] wrote', args.out, flush=True)


def measure_lufs(x, tmp_wav):
    """Measure integrated loudness / true peak with ffmpeg ebur128."""
    import re
    import subprocess
    ff = os.path.join(ROOT, '.tools', 'ffmpeg-full', 'ffmpeg')
    if not os.path.exists(ff):
        ff = 'ffmpeg'
    write_wav_24(tmp_wav, x)
    try:
        p = subprocess.run([ff, '-hide_banner', '-nostats', '-i', tmp_wav, '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                           capture_output=True, text=True, timeout=120)
        txt = p.stderr
        m = re.search(r'Integrated loudness:\s*\n\s*I:\s*(-?[\d.]+)\s*LUFS\s*\n\s*Threshold:\s*(-?[\d.]+)\s*LUFS', txt)
        tp = re.search(r'True peak:\s*\n\s*Peak:\s*(-?[\d.]+)\s*dBFS', txt)
        if not m:
            return None
        res = {'integrated': float(m.group(1)), 'threshold': float(m.group(2))}
        if tp:
            res['true_peak'] = float(tp.group(1))
        return res
    except Exception as e:  # pragma: no cover
        print('[score] luft measurement failed:', e, file=sys.stderr)
        return None


if __name__ == '__main__':
    main()
