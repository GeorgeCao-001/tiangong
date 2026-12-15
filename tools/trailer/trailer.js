/* ============================================================================
 * TIANGONG · 天工 — trailer compositor
 * Deterministic, frame-addressable Canvas 2D film:
 *   window.Trailer.renderFrame(t)  draws the frame at time t (seconds)
 * Captured with Playwright at 1920×1080 · 24 fps (see render_frames.mjs).
 * Modes: ?mode=film (default) · ?mode=poster (renders the poster key frame)
 * ========================================================================== */
(function () {
  'use strict';

  const Q = new URLSearchParams(location.search);
  const MODE = Q.get('mode') || 'film';
  const W = 1920;
  const H = 1080;
  const FPS = 24;
  const DURATION = 54.0;
  const FRAME_COUNT = Math.round(DURATION * FPS);

  /* ------------------------------------------------------------------ palette */
  const C = {
    ink: '#0B0A09', paper: '#EFE9DC', muted: '#9A9282', gold: '#C9A35C', vermilion: '#D24B2A',
  };
  const HEX = {
    ink: [11, 10, 9], paper: [239, 233, 220], muted: [154, 146, 130],
    gold: [201, 163, 92], vermilion: [210, 75, 42], black: [0, 0, 0],
  };
  const hexCache = new Map();
  function rgbOf(hex) {
    if (hexCache.has(hex)) return hexCache.get(hex);
    const h = hex.replace('#', '');
    const v = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    hexCache.set(hex, v);
    return v;
  }
  const rgba = (rgb, a) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
  const inkA = (a) => rgba(HEX.ink, a);
  const paperA = (a) => rgba(HEX.paper, a);
  const goldA = (a) => rgba(HEX.gold, a);
  const hexA = (hex, a) => rgba(rgbOf(hex), a);

  /* -------------------------------------------------------------------- fonts */
  const F = {
    cn: '"Tiangong Serif", serif',
    lat: '"Cormorant", "Tiangong Serif", serif',
    mono: '"Plex Mono", "Tiangong Serif", monospace',
  };

  /* ------------------------------------------------------------------- timing */
  const TL = { CH1: 5.0, CH2: 16.0, CH3: 26.0, CH4: 36.0, FIN: 46.0, SEAL: 51.2, END: 54.0 };

  /* ----------------------------------------------------------------- chapters */
  const CH = [
    {
      key: 'obs', num: '01', cn: '悬星台', en: 'THE HANGING OBSERVATORY',
      tag: '在云海之上，为星辰造一座居所。',
      kicker: 'BLENDER CYCLES  ·  PROCEDURAL ARCHITECTURE  ·  60 SPP',
      accent: '#CDB38A', layout: 'left',
      start: 5.0, end: 16.0,
      zoom0: 1.035, zoom1: 1.135, fx0: 0.500, fy0: 0.515, fx1: 0.535, fy1: 0.490, rot0: 0, rot1: 0,
      ghost: { x: 1462, y: 610, size: 560, alpha: 0.30, rot: -3 },
      scrim: { top: 0.24, bottom: 0.94, left: 0.90, right: 0.20, sideW: 0.62, bottomStart: 0.48 },
      leaks: [
        { x: 0.86, y: 0.16, r: 0.58, color: '#F2B36B', a: 0.15, speed: 0.09, phase: 0.3 },
        { x: 0.10, y: 0.80, r: 0.50, color: '#C9A35C', a: 0.07, speed: 0.06, phase: 1.6 },
      ],
      bloom: 0.15, bloomLift: 0, bloomLiftAt: 0, bloomLiftW: 1,
      textIn: 0.95, textOut: 9.55,
      ttIn: 0, ttOut: 0,
    },
    {
      key: 'crystal', num: '02', cn: '晶生', en: 'CHRYSALIS',
      tag: '数学的褶皱里，长出一枚会发光的种子。',
      kicker: 'GLSL ES 3.0  ·  128 RAYMARCH STEPS  ·  SDF → MESH',
      accent: '#8FE3DA', layout: 'center',
      start: 16.0, end: 26.0,
      zoom0: 1.125, zoom1: 1.035, fx0: 0.500, fy0: 0.500, fx1: 0.505, fy1: 0.490, rot0: -1.4, rot1: 0.5,
      ghost: { x: 1470, y: 600, size: 560, alpha: 0.25, rot: 0 },
      scrim: { top: 0.34, bottom: 0.96, left: 0.40, right: 0.40, sideW: 0.48, bottomStart: 0.50 },
      leaks: [
        { x: 0.14, y: 0.16, r: 0.55, color: '#8FE3DA', a: 0.11, speed: 0.08, phase: 0.8 },
        { x: 0.86, y: 0.72, r: 0.55, color: '#B18CFF', a: 0.10, speed: 0.07, phase: 2.1 },
      ],
      bloom: 0.16, bloomLift: 0.10, bloomLiftAt: 7.2, bloomLiftW: 2.1,
      textIn: 0.95, textOut: 8.15,
      ttIn: 0, ttOut: 0,
    },
    {
      key: 'armillary', num: '03', cn: '浑天', en: 'THE ARMILLARY',
      tag: '黄铜与齿轮，把时间折叠成一只天球。',
      kicker: '7 RINGS  ·  12 ZODIAC MEDALLIONS  ·  PBR BRASS & BLUED STEEL  ·  GLTF 2.0',
      accent: '#E8C27A', layout: 'left',
      start: 26.0, end: 36.0,
      zoom0: 1.035, zoom1: 1.115, fx0: 0.500, fy0: 0.505, fx1: 0.520, fy1: 0.480, rot0: 0, rot1: 0,
      ghost: { x: 352, y: 468, size: 470, alpha: 0.27, rot: 0 },
      scrim: { top: 0.26, bottom: 0.84, left: 0.93, right: 0.34, sideW: 0.60, bottomStart: 0.50 },
      leaks: [
        { x: 0.88, y: 0.12, r: 0.55, color: '#C9A35C', a: 0.13, speed: 0.08, phase: 0.2 },
        { x: 0.50, y: 0.90, r: 0.60, color: '#C2402A', a: 0.06, speed: 0.05, phase: 1.1 },
      ],
      bloom: 0.15, bloomLift: 0.04, bloomLiftAt: 6.0, bloomLiftW: 2.4,
      textIn: 0.92, textOut: 8.25,
      ttIn: 2.80, ttOut: 7.32,
    },
    {
      key: 'terraces', num: '04', cn: '云田', en: 'CLOUD TERRACES',
      tag: '把山脊削成等高线，让云在田埂间漫上来。',
      kicker: 'HEIGHTFIELD  ·  UPLIFT EROSION  ·  VOLUMETRIC DAWN  ·  48 SPP',
      accent: '#A8C9BD', layout: 'right',
      start: 36.0, end: 46.0,
      zoom0: 1.14, zoom1: 1.035, fx0: 0.500, fy0: 0.470, fx1: 0.500, fy1: 0.400, rot0: 0, rot1: 0,
      ghost: { x: 392, y: 610, size: 560, alpha: 0.26, rot: 3 },
      scrim: { top: 0.16, bottom: 0.84, left: 0.22, right: 0.84, sideW: 0.58, bottomStart: 0.50 },
      leaks: [
        { x: 0.16, y: 0.30, r: 0.62, color: '#F4B58C', a: 0.14, speed: 0.09, phase: 0.4 },
        { x: 0.30, y: 0.20, r: 0.40, color: '#FFE2B8', a: 0.10, speed: 0.07, phase: 2.4 },
      ],
      bloom: 0.15, bloomLift: 0.15, bloomLiftAt: 7.0, bloomLiftW: 2.6,
      textIn: 0.95, textOut: 8.05,
      ttIn: 0, ttOut: 0,
    },
  ];

  /* --------------------------------------------------------------- math utils */
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ramp = (t, a, b) => clamp((t - a) / (b - a));
  const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
  const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x), 3);
  const easeInOutSine = (x) => -(Math.cos(Math.PI * clamp(x)) - 1) / 2;
  const gauss = (x, at, w) => Math.exp(-Math.pow((x - at) / w, 2));
  function makeRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* -------------------------------------------------------------- global state */
  let canvas, ctx;
  const ST = {
    manifest: {}, images: {}, thumbs: {}, bloom: {}, turntable: { available: false, frames: [] },
    grain: [], vignette: null, seal: null, charCache: new Map(), fontOK: false,
  };

  /* ==========================================================================
   * OFFSCREEN TEXTURES
   * ========================================================================== */
  function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  function makeGrain(seed, w, h) {
    const c = makeCanvas(w, h);
    const x = c.getContext('2d');
    const id = x.createImageData(w, h);
    const d = id.data;
    const r = makeRng(seed);
    const n = w * h;
    for (let i = 0; i < n; i++) {
      // approximately gaussian luminance noise (sum of 4 uniforms, -2..2)
      const g = (r() + r() + r() + r() - 2.0) * 0.72;
      const v = Math.max(0, Math.min(255, 128 + g * 60));
      const j = i * 4;
      d[j] = v; d[j + 1] = v; d[j + 2] = v; d[j + 3] = 255;
    }
    x.putImageData(id, 0, 0);
    return c;
  }

  function makeVignette() {
    const w = 960, h = 540;
    const c = makeCanvas(w, h);
    const x = c.getContext('2d');
    const g = x.createRadialGradient(w / 2, h * 0.49, h * 0.34, w / 2, h * 0.49, h * 0.92);
    g.addColorStop(0.0, 'rgba(7,6,5,0)');
    g.addColorStop(0.55, 'rgba(7,6,5,0.10)');
    g.addColorStop(0.82, 'rgba(7,6,5,0.34)');
    g.addColorStop(1.0, 'rgba(7,6,5,0.62)');
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
    // top / bottom edge falloff (soft letterbox shadow)
    const gt = x.createLinearGradient(0, 0, 0, h * 0.14);
    gt.addColorStop(0, 'rgba(7,6,5,0.30)'); gt.addColorStop(1, 'rgba(7,6,5,0)');
    x.fillStyle = gt; x.fillRect(0, 0, w, h * 0.14);
    const gb = x.createLinearGradient(0, h * 0.86, 0, h);
    gb.addColorStop(0, 'rgba(7,6,5,0)'); gb.addColorStop(1, 'rgba(7,6,5,0.34)');
    x.fillStyle = gb; x.fillRect(0, h * 0.86, w, h * 0.14);
    return c;
  }

  function makeBloom(img) {
    const c = makeCanvas(128, 86);
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    // two-step downscale for a smoother blur
    const mid = makeCanvas(320, 214);
    const mx = mid.getContext('2d');
    mx.imageSmoothingEnabled = true; mx.imageSmoothingQuality = 'high';
    mx.drawImage(img, 0, 0, 320, 214);
    x.drawImage(mid, 0, 0, 128, 86);
    return c;
  }

  function makeSeal() {
    // 2× canvas for crispness when scaled
    const S = 240;
    const c = makeCanvas(S, S);
    const x = c.getContext('2d');
    // vermilion block with slightly rounded, hand-cut corners
    x.fillStyle = C.vermilion;
    x.beginPath();
    const r = 7, p = 8, w = S - p * 2;
    x.moveTo(p + r, p); x.lineTo(p + w - r, p); x.quadraticCurveTo(p + w, p, p + w, p + r);
    x.lineTo(p + w, p + w - r); x.quadraticCurveTo(p + w, p + w, p + w - r, p + w);
    x.lineTo(p + r, p + w); x.quadraticCurveTo(p, p + w, p, p + w - r);
    x.lineTo(p, p + r); x.quadraticCurveTo(p, p, p + r, p);
    x.closePath(); x.fill();
    // inner carved border
    x.strokeStyle = 'rgba(239,233,220,0.62)';
    x.lineWidth = 4;
    x.strokeRect(p + 14, p + 14, w - 28, w - 28);
    // 天工 stacked
    x.fillStyle = '#F3EDE0';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '600 76px "Tiangong Serif", serif';
    x.fillText('天', S / 2, S / 2 - 40);
    x.fillText('工', S / 2, S / 2 + 46);
    // stamp imperfection: nibble edges and scatter tiny voids
    const rnd = makeRng(9151);
    x.globalCompositeOperation = 'destination-out';
    // edge nicks
    for (let i = 0; i < 46; i++) {
      const edge = Math.floor(rnd() * 4);
      const along = rnd() * S;
      const depth = 3 + rnd() * 9;
      x.beginPath();
      if (edge === 0) x.arc(along, 4 + rnd() * 8, depth * 0.6, 0, Math.PI * 2);
      else if (edge === 1) x.arc(along, S - 4 - rnd() * 8, depth * 0.6, 0, Math.PI * 2);
      else if (edge === 2) x.arc(4 + rnd() * 8, along, depth * 0.6, 0, Math.PI * 2);
      else x.arc(S - 4 - rnd() * 8, along, depth * 0.6, 0, Math.PI * 2);
      x.fill();
    }
    // paper grain voids inside the block
    for (let i = 0; i < 1500; i++) {
      const a = 0.05 + rnd() * 0.3;
      x.globalAlpha = a;
      x.beginPath();
      x.arc(rnd() * S, rnd() * S, 0.4 + rnd() * 1.5, 0, Math.PI * 2);
      x.fill();
    }
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'source-over';
    return c;
  }

  /* ==========================================================================
   * DRAWING PRIMITIVES
   * ========================================================================== */
  function charWidth(ch, font) {
    const key = font + '|' + ch;
    let w = ST.charCache.get(key);
    if (w === undefined) {
      ctx.save(); ctx.font = font; w = ctx.measureText(ch).width; ctx.restore();
      ST.charCache.set(key, w);
    }
    return w;
  }

  /**
   * Draw text with manual tracking (per-glyph). CJK-safe (codepoint iteration).
   * opts: size, weight, family, tracking, align, fill, alpha, baseline, stroke, lineWidth
   */
  function drawTracked(c, str, x, y, tracking, opts) {
    opts = opts || {};
    const size = opts.size || 24;
    const weight = opts.weight || 400;
    const family = opts.family || F.mono;
    tracking = tracking || opts.tracking || 0;
    const font = `${weight} ${size}px ${family}`;
    const chars = Array.from(str);
    const ws = new Array(chars.length);
    let total = 0;
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      let w;
      if (ch === ' ') w = size * 0.30;
      else if (ch === '\u2009') w = size * 0.18;
      else if (ch === '·') w = charWidth(ch, font) * 0.9;
      else w = charWidth(ch, font);
      ws[i] = w + tracking;
      total += ws[i];
    }
    total -= tracking;
    let cx = x;
    if (opts.align === 'center') cx = x - total / 2;
    else if (opts.align === 'right') cx = x - total;
    c.save();
    c.font = font;
    c.textAlign = 'left';
    c.textBaseline = opts.baseline || 'alphabetic';
    c.fillStyle = opts.fill || C.paper;
    c.globalAlpha *= (opts.alpha === undefined ? 1 : opts.alpha);
    if (opts.stroke) {
      c.strokeStyle = opts.stroke;
      c.lineWidth = opts.lineWidth || 1.5;
      c.lineJoin = 'round';
    }
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (ch !== ' ' && ch !== '\u2009') {
        if (opts.stroke) c.strokeText(ch, cx, y); else c.fillText(ch, cx, y);
      }
      cx += ws[i];
    }
    c.restore();
    return total;
  }

  function drawDiamond(c, x, y, r, fill, alpha = 1, stroke = false) {
    c.save();
    c.globalAlpha *= alpha;
    c.beginPath();
    c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath();
    if (stroke) { c.strokeStyle = fill; c.lineWidth = 1; c.stroke(); } else { c.fillStyle = fill; c.fill(); }
    c.restore();
  }

  function drawHairline(c, x1, y1, x2, y2, color, alpha, width = 1.2) {
    c.save();
    c.globalAlpha *= alpha;
    c.strokeStyle = color; c.lineWidth = width;
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
    c.restore();
  }

  // registration marks at the four corners (like a print sheet)
  function drawCornerMarks(c, alpha = 0.5) {
    const m = 42, arm = 22, t = 1.2;
    c.save();
    c.globalAlpha *= alpha;
    c.strokeStyle = C.gold;
    for (const [x, y, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
      c.beginPath();
      c.moveTo(x + sx * arm, y); c.lineTo(x, y); c.lineTo(x, y + sy * arm);
      c.lineWidth = t; c.stroke();
      // small registration dot
      c.beginPath(); c.arc(x + sx * 8, y + sy * 8, 1.3, 0, Math.PI * 2); c.fillStyle = C.gold; c.fill();
    }
    c.restore();
  }

  /** Cover-draw `img` into the whole W×H frame with zoom / focus / rotation / alpha. */
  function drawCover(c, img, zoom, fx, fy, rotDeg, alpha = 1, dx = 0, dy = 0, w = W, h = H) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    let z = zoom;
    if (rotDeg) z *= 1.0 + Math.abs(rotDeg) * Math.PI / 180 * 0.9 + 0.012;
    const s = Math.max(w / iw, h / ih) * z;
    const dw = iw * s, dh = ih * s;
    c.save();
    c.globalAlpha *= alpha;
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.translate(w / 2 + dx, h / 2 + dy);
    if (rotDeg) c.rotate(rotDeg * Math.PI / 180);
    c.drawImage(img, -fx * dw, -fy * dh, dw, dh);
    c.restore();
  }

  /** Cover-draw `img` inside a sub-rectangle (x,y,w,h) with focus/zoom/rotation. */
  function drawRect(c, img, x, y, w, h, zoom = 1, fx = 0.5, fy = 0.5, rotDeg = 0, alpha = 1) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    let z = zoom;
    if (rotDeg) z *= 1.0 + Math.abs(rotDeg) * Math.PI / 180 * 0.9 + 0.012;
    const s = Math.max(w / iw, h / ih) * z;
    const dw = iw * s, dh = ih * s;
    c.save();
    c.globalAlpha *= alpha;
    c.beginPath(); c.rect(x, y, w, h); c.clip();
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.translate(x + w / 2, y + h / 2);
    if (rotDeg) c.rotate(rotDeg * Math.PI / 180);
    c.drawImage(img, -fx * dw, -fy * dh, dw, dh);
    c.restore();
  }

  /* ==========================================================================
   * CHAPTER COMPOSITING
   * ========================================================================== */
  function drawScrims(c, ch, a) {
    const s = ch.scrim;
    const sw = (s.sideW || 0.62) * W;
    c.save();
    c.globalAlpha = a;
    // top
    let g = c.createLinearGradient(0, 0, 0, H * 0.30);
    g.addColorStop(0, inkA(s.top)); g.addColorStop(1, inkA(0));
    c.fillStyle = g; c.fillRect(0, 0, W, H * 0.30);
    // bottom
    const by = H * (s.bottomStart || 0.5);
    g = c.createLinearGradient(0, by, 0, H);
    g.addColorStop(0, inkA(0));
    g.addColorStop(0.45, inkA(s.bottom * 0.45));
    g.addColorStop(0.78, inkA(s.bottom * 0.82));
    g.addColorStop(1, inkA(s.bottom));
    c.fillStyle = g; c.fillRect(0, by, W, H - by);
    // left
    if (s.left > 0.005) {
      g = c.createLinearGradient(0, 0, sw, 0);
      g.addColorStop(0, inkA(s.left)); g.addColorStop(0.42, inkA(s.left * 0.62)); g.addColorStop(1, inkA(0));
      c.fillStyle = g; c.fillRect(0, 0, sw, H);
    }
    // right
    if (s.right > 0.005) {
      g = c.createLinearGradient(W, 0, W - sw, 0);
      g.addColorStop(0, inkA(s.right)); g.addColorStop(0.42, inkA(s.right * 0.62)); g.addColorStop(1, inkA(0));
      c.fillStyle = g; c.fillRect(W - sw, 0, sw, H);
    }
    c.restore();
  }

  function drawLeaks(c, ch, t, local, a) {
    c.save();
    c.globalCompositeOperation = 'screen';
    for (const l of ch.leaks) {
      const ph = t * l.speed + l.phase;
      const x = l.x * W + Math.sin(ph) * 70;
      const y = l.y * H + Math.cos(ph * 0.77) * 46;
      const r = l.r * Math.max(W, H);
      const al = l.a * a * (0.78 + 0.22 * Math.sin(ph * 1.31 + 0.4));
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, hexA(l.color, al));
      g.addColorStop(0.45, hexA(l.color, al * 0.38));
      g.addColorStop(1, hexA(l.color, 0));
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
    }
    c.restore();
  }

  function drawGhost(c, ch, local, t) {
    const dur = ch.end - ch.start;
    const ga = Math.min(smooth((local - 0.55) / 1.7), 1 - smooth((local - (ch.textOut - 0.15)) / 1.0));
    if (ga <= 0.002) return;
    const g = ch.ghost;
    const drift = 16 * smooth(local / dur);
    c.save();
    c.translate(g.x, g.y - drift);
    if (g.rot) c.rotate(g.rot * Math.PI / 180);
    c.font = `300 ${g.size}px ${F.lat}`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.fillStyle = goldA(0.055 * ga * (g.alpha / 0.28));
    c.fillText(ch.num, 0, 0);
    c.strokeStyle = goldA(g.alpha * ga * 1.08);
    c.lineWidth = 1.9;
    c.strokeText(ch.num, 0, 0);
    c.restore();
  }

  function drawChrome(c, ch, local, t, a) {
    const dur = ch.end - ch.start;
    const ca = Math.min(smooth((local - 0.15) / 0.8), 1 - smooth((local - (dur - 0.75)) / 0.65));
    if (ca <= 0.002) return;
    c.save();
    c.globalAlpha = ca * a;
    drawCornerMarks(c, 0.55);
    // top-left
    drawDiamond(c, 82, 63, 4.2, ch.accent || C.gold, 0.95);
    drawTracked(c, `CHAPTER ${ch.num}`, 98, 68, 4.2, { size: 15, weight: 500, family: F.mono, fill: C.gold, alpha: 0.95 });
    drawTracked(c, 'TIANGONG  ·  天工', W - 72, 68, 4.2, { size: 15, weight: 500, family: F.mono, fill: C.paper, alpha: 0.84, align: 'right' });
    drawTracked(c, '造物图志  ·  ATLAS OF PROCEDURAL WORLDS', W - 72, 92, 3.2, { size: 11.5, weight: 400, family: F.mono, fill: C.paper, alpha: 0.46, align: 'right' });
    // bottom
    drawTracked(c, ch.kicker, 72, 1022, 3.2, { size: 11.5, weight: 400, family: F.mono, fill: C.paper, alpha: 0.52 });
    drawTracked(c, `${ch.num} / 04`, W - 72, 1022, 3.2, { size: 13, weight: 500, family: F.mono, fill: C.gold, alpha: 0.92, align: 'right' });
    c.restore();
  }

  function drawTurntable(c, ch, local, t, a) {
    if (!ch.ttOut) return;
    const aIn = smooth((local - ch.ttIn) / 0.8);
    const aOut = 1 - smooth((local - ch.ttOut) / 0.65);
    const ta = Math.min(aIn, aOut);
    if (ta <= 0.002) return;
    const size = 420, x = 1392, y = 186;
    const slide = (1 - easeOutCubic(ramp(local, ch.ttIn, ch.ttIn + 1.0))) * 34;
    c.save();
    c.globalAlpha = ta * a;
    c.translate(slide, 0);
    // matte behind plate
    c.fillStyle = 'rgba(8,7,6,0.55)';
    c.fillRect(x - 14, y - 14, size + 28, size + 28);
    // plate
    if (ST.turntable.available && ST.turntable.frames.length) {
      const frames = ST.turntable.frames;
      const n = frames.length;
      const fi = ((Math.floor((t - ch.start - ch.ttIn) * 24) % n) + n) % n;
      drawRect(c, frames[fi], x, y, size, size, 1.04, 0.5, 0.5, 0, 1);
    } else {
      // placeholder until the turntable clip lands
      drawRect(c, ST.images.armillary, x, y, size, size, 2.1, 0.57, 0.43, 0, 1);
    }
    // inner vignette
    const vg = c.createRadialGradient(x + size / 2, y + size / 2, size * 0.30, x + size / 2, y + size / 2, size * 0.78);
    vg.addColorStop(0, inkA(0)); vg.addColorStop(1, inkA(0.55));
    c.fillStyle = vg; c.fillRect(x, y, size, size);
    // frame hairlines
    c.strokeStyle = goldA(0.72); c.lineWidth = 1.2;
    c.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
    c.strokeStyle = paperA(0.16); c.lineWidth = 1;
    c.strokeRect(x + 7.5, y + 7.5, size - 15, size - 15);
    // outer corner ticks
    c.strokeStyle = goldA(0.55); c.lineWidth = 1;
    for (const [cx, cy, sx, sy] of [[x - 10, y - 10, 1, 1], [x + size + 10, y - 10, -1, 1], [x - 10, y + size + 10, 1, -1], [x + size + 10, y + size + 10, -1, -1]]) {
      c.beginPath(); c.moveTo(cx + sx * 12, cy); c.lineTo(cx, cy); c.lineTo(cx, cy + sy * 12); c.stroke();
    }
    // captions
    drawTracked(c, 'TURNTABLE  ·  360°', x, y + size + 34, 3.6, { size: 14, weight: 500, family: F.mono, fill: C.gold, alpha: 0.94 });
    const ttInfo = ST.turntable.available ? `${ST.turntable.frames.length} FRAMES  ·  24 FPS` : 'REALTIME GLTF  ·  PBR';
    drawTracked(c, ttInfo, x + size, y + size + 34, 2.8, { size: 11.5, weight: 400, family: F.mono, fill: C.paper, alpha: 0.55, align: 'right' });
    drawTracked(c, '浑天仪  ·  可旋转的 PBR 实件', x, y + size + 61, 2.6, { size: 15.5, weight: 400, family: F.cn, fill: C.paper, alpha: 0.80 });
    c.restore();
  }

  function drawChapterText(c, ch, local, t, a) {
    const textA = Math.min(smooth((local - ch.textIn) / 0.85), 1 - smooth((local - ch.textOut) / 0.72));
    // ghost numeral first (behind text)
    drawGhost(c, ch, local, t);
    // turntable plate (chapter 3)
    drawTurntable(c, ch, local, t, a);
    if (textA > 0.002) {
      const A = (start, d = 0.95) => {
        const e = easeOutCubic(ramp(local, start, start + d));
        return { e, a: e * textA };
      };
      const hair = easeOutCubic(ramp(local, ch.textIn, ch.textIn + 0.85));
      const T = A(ch.textIn + 0.12, 1.0);
      const E = A(ch.textIn + 0.52, 0.95);
      const G = A(ch.textIn + 0.92, 0.95);
      const K = A(ch.textIn + 1.18, 0.9);
      c.save();
      c.globalAlpha = a;

      const hairY = 744;
      if (ch.layout === 'center') {
        const cx = W / 2;
        // hairline
        const hw = 220 * hair;
        drawHairline(c, cx - hw, hairY, cx + hw, hairY, C.gold, 0.85 * textA, 1.25);
        drawDiamond(c, cx - hw - 15, hairY, 3.6, C.gold, hair * textA, false);
        drawDiamond(c, cx + hw + 15, hairY, 3.6, C.gold, hair * textA, false);
        // title
        drawTracked(c, ch.cn, cx, 884 + (1 - T.e) * 36, 34, { size: 132, weight: 600, family: F.cn, fill: C.paper, alpha: T.a, align: 'center' });
        // english
        drawTracked(c, ch.en, cx, 928 + (1 - E.e) * 18, 12, { size: 30, weight: 500, family: F.lat, fill: C.gold, alpha: E.a * 0.96, align: 'center' });
        // tagline
        drawTracked(c, ch.tag, cx, 982 + (1 - G.e) * 16, 3.6, { size: 29, weight: 400, family: F.cn, fill: C.paper, alpha: G.a * 0.92, align: 'center' });
      } else {
        const dir = ch.layout === 'left' ? 1 : -1;
        const ax = ch.layout === 'left' ? 120 : W - 120;
        const al = ch.layout === 'left' ? 'left' : 'right';
        // hairline
        const hw = 430 * hair;
        drawHairline(c, ax, hairY, ax + dir * hw, hairY, C.gold, 0.85 * textA, 1.25);
        drawDiamond(c, ax + dir * (hw + 15), hairY, 3.6, C.gold, hair * textA, false);
        // title
        drawTracked(c, ch.cn, ax, 872 + (1 - T.e) * 36, 15, { size: 118, weight: 600, family: F.cn, fill: C.paper, alpha: T.a, align: al });
        // english
        drawTracked(c, ch.en, ax + dir * 2, 916 + (1 - E.e) * 18, 11, { size: 30, weight: 500, family: F.lat, fill: C.gold, alpha: E.a * 0.96, align: al });
        // tagline
        drawTracked(c, ch.tag, ax + dir * 2, 972 + (1 - G.e) * 16, 3.2, { size: 28.5, weight: 400, family: F.cn, fill: C.paper, alpha: G.a * 0.92, align: al });
      }
      c.restore();
    }
    drawChrome(c, ch, local, t, a);
  }

  function renderChapter(ch, t) {
    const aIn = smooth((t - (ch.start - 0.35)) / 0.9);
    const aOut = 1 - smooth((t - (ch.end - 0.35)) / 0.9);
    const a = Math.min(aIn, aOut);
    if (a <= 0.001) return;
    const local = t - ch.start;
    const u = clamp(local / (ch.end - ch.start));
    const e = easeInOutSine(u);
    const zoom = lerp(ch.zoom0, ch.zoom1, e);
    const fx = lerp(ch.fx0, ch.fx1, e), fy = lerp(ch.fy0, ch.fy1, e);
    const rot = lerp(ch.rot0 || 0, ch.rot1 || 0, e);
    const img = ST.images[ch.key], bl = ST.bloom[ch.key];

    // 1. image
    c_save();
    ctx.globalAlpha = a;
    drawCover(ctx, img, zoom, fx, fy, rot, 1);
    // 2. bloom (screen)
    const lift = ch.bloomLift ? ch.bloomLift * gauss(local, ch.bloomLiftAt, ch.bloomLiftW) : 0;
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = a;
    drawCover(ctx, bl, zoom * 1.012, fx, fy, rot, ch.bloom + lift, -3, 2);
    ctx.restore();

    // 3. scrims + leaks
    drawScrims(ctx, ch, a);
    drawLeaks(ctx, ch, t, local, a);

    // 4. animated accent glint at the top of the title block for chapter 4 (sun bloom)
    // 5. text + chrome
    drawChapterText(ctx, ch, local, t, a);
  }
  function c_save() { ctx.save(); }

  /* ==========================================================================
   * COLD OPEN · 00:00 – 00:05
   * ========================================================================== */
  function renderColdOpen(t) {
    const fo = 1 - smooth((t - 4.42) / 0.62);
    if (fo <= 0.002) return;
    ctx.save();
    // hairline that draws from centre
    const lp = easeOutCubic(ramp(t, 0.85, 2.55)) * (1 - smooth((t - 4.30) / 0.50));
    const half = 250 * lp;
    if (half > 0.5) {
      ctx.globalAlpha = fo;
      const g = ctx.createLinearGradient(960 - half, 0, 960 + half, 0);
      g.addColorStop(0, goldA(0.0)); g.addColorStop(0.10, goldA(0.72)); g.addColorStop(0.5, goldA(0.96));
      g.addColorStop(0.90, goldA(0.72)); g.addColorStop(1, goldA(0.0));
      ctx.strokeStyle = g; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(960 - half, 568); ctx.lineTo(960 + half, 568); ctx.stroke();
      ctx.globalAlpha = 1;
      drawDiamond(ctx, 960 - half, 568, 3.4, C.gold, 0.9 * fo * lp);
      drawDiamond(ctx, 960 + half, 568, 3.4, C.gold, 0.9 * fo * lp);
      // centre tick marks above/below the line
      drawHairline(ctx, 960, 552, 960, 560, C.gold, 0.55 * fo, 1);
      drawHairline(ctx, 960, 576, 960, 584, C.gold, 0.55 * fo, 1);
    }
    // overline
    const tp = easeOutCubic(ramp(t, 1.65, 2.6));
    if (tp > 0.001) {
      drawTracked(ctx, '序  ·  PROLOGUE', 960, 356, 7, { size: 13, weight: 500, family: F.mono, fill: C.gold, alpha: 0.86 * tp * fo, align: 'center' });
    }
    // 天工
    const ta = easeOutCubic(ramp(t, 2.0, 3.15));
    if (ta > 0.001) {
      drawTracked(ctx, '天工', 960, 520 + (1 - ta) * 22, 46, { size: 128, weight: 600, family: F.cn, fill: C.paper, alpha: ta * fo, align: 'center' });
    }
    // TIANGONG
    const tb = easeOutCubic(ramp(t, 2.8, 3.75));
    if (tb > 0.001) {
      drawTracked(ctx, 'TIANGONG', 960, 632 + (1 - tb) * 14, 17, { size: 23, weight: 500, family: F.mono, fill: C.gold, alpha: tb * fo, align: 'center' });
    }
    // footer
    const tf = easeOutCubic(ramp(t, 3.5, 4.45));
    if (tf > 0.001) {
      drawTracked(ctx, 'A PROCEDURAL EXHIBITION IN FOUR WORLDS  ·  MMXXVI', 960, 984, 4.6, { size: 13.5, weight: 400, family: F.mono, fill: C.paper, alpha: 0.50 * tf * fo, align: 'center' });
    }
    ctx.restore();
  }

  /* ==========================================================================
   * FINALE · 00:46 – 00:54
   * ========================================================================== */
  function drawAstrolabe(t, alpha) {
    if (alpha <= 0.002) return;
    ctx.save();
    ctx.translate(960, 548);
    ctx.lineWidth = 1;
    const rot = t * 0.022;
    // concentric rings
    ctx.strokeStyle = goldA(0.12 * alpha);
    for (const r of [486, 398, 314, 242]) {
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
    }
    // outer ticks
    ctx.save();
    ctx.rotate(rot);
    ctx.strokeStyle = goldA(0.16 * alpha);
    for (let i = 0; i < 96; i++) {
      const ang = i * (Math.PI * 2 / 96);
      const r2 = i % 8 === 0 ? 504 : 495;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * 486, Math.sin(ang) * 486);
      ctx.lineTo(Math.cos(ang) * r2, Math.sin(ang) * r2);
      ctx.stroke();
    }
    ctx.restore();
    // zodiac spokes
    ctx.save();
    ctx.rotate(-rot * 1.35);
    ctx.strokeStyle = goldA(0.10 * alpha);
    for (let i = 0; i < 12; i++) {
      const ang = i * Math.PI / 6;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * 314, Math.sin(ang) * 314);
      ctx.lineTo(Math.cos(ang) * 398, Math.sin(ang) * 398);
      ctx.stroke();
    }
    // off-centre ecliptic + small node circles
    ctx.beginPath(); ctx.arc(74, 0, 330, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(-74, 0, 330, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  function renderFinale(t, opts = {}) {
    const poster = !!opts.poster;
    const fin = poster ? 1 : smooth((t - 45.82) / 0.72);
    if (fin <= 0.001) return;
    const out = poster ? 1 : 1 - smooth((t - 52.75) / 0.95);
    // ink wash over the outgoing image
    ctx.save(); ctx.globalAlpha = fin; ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, H); ctx.restore();
    if (out <= 0.001) return;

    ctx.save();
    ctx.globalAlpha = out;

    // astrolabe backdrop
    drawAstrolabe(t, smooth((t - 46.0) / 1.5) * 0.9);

    const cred = ST.manifest.credits || {};
    const tri = cred.total_triangles_fmt || '1,000,000+';

    // top label
    const tl = easeOutCubic(ramp(t, 46.2, 47.0));
    if (tl > 0.001) {
      drawTracked(ctx, '终章  ·  EPILOGUE', 960, 102 + (1 - tl) * 10, 7, { size: 13.5, weight: 500, family: F.mono, fill: C.gold, alpha: 0.88 * tl, align: 'center' });
    }

    // contact strip — four chapter plates
    const pw = 286, ph = 190, gap = 26, totalW = pw * 4 + gap * 3;
    const x0 = (W - totalW) / 2, py = 140;
    CH.forEach((ch, i) => {
      const e = easeOutCubic(ramp(t, 46.28 + i * 0.13, 46.28 + i * 0.13 + 0.9));
      if (e <= 0.001) return;
      const dy = (1 - e) * 26;
      const px = x0 + i * (pw + gap);
      ctx.save();
      ctx.globalAlpha = e;
      drawRect(ctx, ST.thumbs[ch.key], px, py + dy, pw, ph, 1.0, 0.5, 0.5, 0, 1);
      // warm scrim at the bottom of the plate for label legibility
      const pg = ctx.createLinearGradient(0, py + dy + ph * 0.55, 0, py + dy + ph);
      pg.addColorStop(0, inkA(0)); pg.addColorStop(1, inkA(0.42));
      ctx.fillStyle = pg; ctx.fillRect(px, py + dy + ph * 0.55, pw, ph * 0.45);
      ctx.strokeStyle = paperA(0.22); ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + dy + 0.5, pw - 1, ph - 1);
      // accent tick
      drawDiamond(ctx, px + 4, py + dy - 12, 3, ch.accent, 0.9);
      drawTracked(ctx, ch.num, px, py + dy + ph + 28, 1.5, { size: 19, weight: 600, family: F.cn, fill: C.gold, alpha: 0.95 });
      drawTracked(ctx, ch.cn, px + 38, py + dy + ph + 28, 3.2, { size: 21, weight: 500, family: F.cn, fill: C.paper, alpha: 0.94 });
      drawTracked(ctx, ch.en, px, py + dy + ph + 47, 2.4, { size: 10.5, weight: 400, family: F.mono, fill: C.paper, alpha: 0.52 });
      ctx.restore();
    });

    // main title
    const T = easeOutCubic(ramp(t, 46.88, 47.85));
    if (T > 0.001) {
      drawTracked(ctx, '天工 · 造物图志', 960, 606 + (1 - T) * 36, 20, { size: 126, weight: 600, family: F.cn, fill: C.paper, alpha: T, align: 'center' });
    }
    // english display line
    const E = easeOutCubic(ramp(t, 47.48, 48.35));
    if (E > 0.001) {
      drawTracked(ctx, 'TIANGONG — ATLAS OF PROCEDURAL WORLDS', 960, 662 + (1 - E) * 18, 11.5, { size: 32, weight: 500, family: F.lat, fill: C.gold, alpha: E * 0.96, align: 'center' });
    }
    // tagline
    const G = easeOutCubic(ramp(t, 48.22, 49.1));
    if (G > 0.001) {
      drawTracked(ctx, '以代码为刻刀，以光为颜料。', 960, 734 + (1 - G) * 16, 9, { size: 34, weight: 400, family: F.cn, fill: C.paper, alpha: G * 0.93, align: 'center' });
    }
    // hairline + credits
    const hr = easeOutCubic(ramp(t, 49.0, 49.85));
    if (hr > 0.001) {
      const hw = 500 * hr;
      drawHairline(ctx, 960 - hw, 790, 960 + hw, 790, C.gold, 0.6, 1.1);
      drawDiamond(ctx, 960, 790, 3.4, C.gold, 0.75 * hr);
    }
    const Cr = easeOutCubic(ramp(t, 49.15, 50.05));
    if (Cr > 0.001) {
      const credits = `4 WORLDS  ·  ${tri} TRIANGLES  ·  BLENDER CYCLES  ·  GLSL RAYMARCH  ·  WEBGL  ·  THREE.JS`;
      drawTracked(ctx, credits, 960, 830, 2.8, { size: 14.5, weight: 400, family: F.mono, fill: C.paper, alpha: 0.64 * Cr, align: 'center' });
    }
    const Co = easeOutCubic(ramp(t, 49.72, 50.55));
    if (Co > 0.001) {
      drawTracked(ctx, 'EVERY WORLD, FRAME AND NOTE GENERATED PROCEDURALLY  ·  MMXXVI', 960, 862, 2.8, { size: 11.5, weight: 400, family: F.mono, fill: C.paper, alpha: 0.44 * Co, align: 'center' });
    }
    // seal (lands at 51.2 with the gong / stamp thump)
    const s0 = TL.SEAL - 0.34;
    const sp = ramp(t, s0, s0 + 0.34);
    if (sp > 0.001) {
      const sa = smooth(sp * 1.5);
      const sc = lerp(1.55, 1.0, easeOutCubic(sp));
      ctx.save();
      ctx.globalAlpha = sa;
      ctx.translate(1342, 730);
      ctx.rotate(-3.2 * Math.PI / 180);
      ctx.scale(sc, sc);
      if (ST.seal) ctx.drawImage(ST.seal, -45, -45, 90, 90);
      ctx.restore();
    }
    // chrome
    const chA = smooth((t - 46.3) / 0.9);
    if (chA > 0.001) {
      ctx.save();
      ctx.globalAlpha = chA;
      drawCornerMarks(ctx, 0.5);
      drawTracked(ctx, 'A PROCEDURAL EXHIBITION IN FOUR WORLDS', 72, 1018, 3.4, { size: 11.5, weight: 400, family: F.mono, fill: C.paper, alpha: 0.50 });
      drawTracked(ctx, 'MMXXVI  ·  54 SEC  ·  24 FPS', W - 72, 1018, 3.4, { size: 11.5, weight: 400, family: F.mono, fill: C.paper, alpha: 0.50, align: 'right' });
      ctx.restore();
    }
    ctx.restore();
  }

  /* ==========================================================================
   * FINISH — grain, vignette, fades
   * ========================================================================== */
  function drawFinish(t, idx) {
    if (!ST.grain.length) return;
    // animated film grain (overlay)
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = 0.24;
    ctx.imageSmoothingEnabled = true;
    const g = ST.grain[idx % ST.grain.length];
    ctx.drawImage(g, 0, 0, W, H);
    ctx.restore();
    // vignette
    if (ST.vignette) ctx.drawImage(ST.vignette, 0, 0, W, H);
    // fade in from black at the head
    const fi = 1 - smooth(t / 0.9);
    if (fi > 0.001) { ctx.fillStyle = `rgba(0,0,0,${0.6 * fi})`; ctx.fillRect(0, 0, W, H); }
    // safety fade to black at the tail
    if (t > 53.70) {
      const fo = smooth((t - 53.70) / 0.22);
      ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H);
    }
  }

  /* ==========================================================================
   * FRAME ENTRY POINTS
   * ========================================================================== */
  function renderFrame(t) {
    t = clamp(t, 0, DURATION);
    const idx = Math.round(t * FPS);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, H);
    // chapters (outgoing drawn first, incoming over it)
    for (const ch of CH) renderChapter(ch, t);
    // cold-open overlay (can sit above the incoming chapter 01 plate during the hand-off)
    if (t <= 5.45) renderColdOpen(t);
    // finale
    if (t >= 45.78) renderFinale(t);
    // finishing
    drawFinish(t, idx);
    ctx.restore();
    return true;
  }

  function renderPoster() {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, H);
    renderFinale(52.0, { poster: true });
    // finish without head/tail fades
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = 0.24;
    ctx.drawImage(ST.grain[3], 0, 0, W, H);
    ctx.restore();
    if (ST.vignette) ctx.drawImage(ST.vignette, 0, 0, W, H);
    ctx.restore();
    return true;
  }

  /* ==========================================================================
   * ASSET LOADING / BOOT
   * ========================================================================== */
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('failed to load ' + src));
      im.src = src;
    });
  }

  async function loadFonts() {
    const probes = [
      ['400 24px "Tiangong Serif"', '天工造物图志悬星台晶生浑天云田以代码为刻刀，以光为颜料。'],
      ['600 24px "Tiangong Serif"', '天工悬星台晶生浑天云田造物图志'],
      ['400 24px "Cormorant"', 'TIANGONG ATLAS OF PROCEDURAL WORLDS'],
      ['500 24px "Cormorant"', 'TIANGONG ATLAS OF PROCEDURAL WORLDS'],
      ['300 24px "Cormorant"', '0123456789'],
      ['300 24px "Plex Mono"', '0123456789 TIANGONG'],
      ['400 24px "Plex Mono"', '0123456789 TIANGONG · 360°'],
      ['500 24px "Plex Mono"', '0123456789 TIANGONG · 360°'],
    ];
    await Promise.all(probes.map(([f, txt]) => document.fonts.load(f, txt)));
    await document.fonts.ready;
    const checks = [
      ['600 100px "Tiangong Serif"', '天工'],
      ['400 30px "Tiangong Serif"', '悬'],
      ['500 30px "Cormorant"', 'T'],
      ['400 15px "Plex Mono"', 'A'],
    ];
    ST.fontOK = checks.every(([f, txt]) => document.fonts.check(f, txt));
    if (!ST.fontOK) console.warn('[trailer] some fonts report not loaded');
  }

  async function boot() {
    canvas = document.getElementById('stage');
    canvas.width = W; canvas.height = H;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx = canvas.getContext('2d', { alpha: false });
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';

    const ts = Date.now();
    const mres = await fetch('assets/manifest.json?ts=' + ts, { cache: 'no-store' });
    ST.manifest = await mres.json();
    const v = encodeURIComponent(ST.manifest.generated || String(ts));

    await loadFonts();

    const keys = ['obs', 'crystal', 'armillary', 'terraces'];
    await Promise.all(keys.map(async (k) => {
      const hero = await loadImage(`assets/hero-${k}.jpg?v=${v}`);
      ST.images[k] = hero;
      ST.bloom[k] = makeBloom(hero);
      ST.thumbs[k] = await loadImage(`assets/thumb-${k}.jpg?v=${v}`);
    }));

    if (ST.manifest.turntable && ST.manifest.turntable.available) {
      const n = ST.manifest.turntable.frames;
      const frames = await Promise.all(Array.from({ length: n }, (_, i) =>
        loadImage('assets/turntable/f_' + String(i + 1).padStart(4, '0') + '.jpg?v=' + v)));
      ST.turntable = { available: true, frames };
    }

    ST.grain = Array.from({ length: 10 }, (_, i) => makeGrain(7001 + i * 131, 960, 540));
    ST.vignette = makeVignette();
    ST.seal = makeSeal();

    if (MODE === 'poster') renderPoster();
    else renderFrame(0.6);
    return true;
  }

  const ready = boot().catch((err) => {
    console.error('[trailer] boot failed', err);
    throw err;
  });

  window.Trailer = {
    W, H, FPS, DURATION, FRAME_COUNT, MODE, ST,
    ready,
    renderFrame,
    renderPoster,
  };
})();
