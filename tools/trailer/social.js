/* ============================================================================
 * TIANGONG · 天工 — square social cut (1080×1080, 27.0 s, 24 fps)
 * Deterministic frame renderer: window.Trailer.renderFrame(t)
 * Audio: video/tiangong-social-score.wav (montage remix of the master score).
 * ========================================================================== */
(function () {
  'use strict';
  const W = 1080, H = 1080, FPS = 24, DURATION = 27.0, FRAME_COUNT = 648;
  const C = { ink: '#0B0A09', paper: '#EFE9DC', muted: '#9A9282', gold: '#C9A35C', vermilion: '#D24B2A' };
  const HEX = { ink: [11, 10, 9], paper: [239, 233, 220], muted: [154, 146, 130], gold: [201, 163, 92], vermilion: [210, 75, 42] };
  const hexCache = new Map();
  function rgbOf(hex) { if (hexCache.has(hex)) return hexCache.get(hex); const h = hex.replace('#', ''); const v = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; hexCache.set(hex, v); return v; }
  const rgba = (rgb, a) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
  const inkA = (a) => rgba(HEX.ink, a), paperA = (a) => rgba(HEX.paper, a), goldA = (a) => rgba(HEX.gold, a), hexA = (h, a) => rgba(rgbOf(h), a);
  const F = { cn: '"Tiangong Serif", serif', lat: '"Cormorant", "Tiangong Serif", serif', mono: '"Plex Mono", "Tiangong Serif", monospace' };
  const S = { CH1: 2.9, CH2: 6.55, CH3: 10.30, CH4: 14.00, FIN: 17.70, SEAL: 22.90, FADE0: 24.45, FADE1: 25.40, BLACK: 26.3, END: 27.0 };

  const CH = [
    { key: 'obs', num: '01', cn: '悬星台', en: 'THE HANGING OBSERVATORY', tag: '在云海之上，为星辰造一座居所。', accent: '#CDB38A', layout: 'left', start: S.CH1, end: S.CH2,
      kicker: 'BLENDER CYCLES  ·  PROCEDURAL ARCHITECTURE',
      zoom0: 1.035, zoom1: 1.12, fx0: 0.50, fy0: 0.52, fx1: 0.56, fy1: 0.48, rot0: 0, rot1: 0,
      ghost: { x: 880, y: 340, size: 420, alpha: 0.30, rot: -3 }, scrim: { top: 0.26, bottom: 0.95, left: 0.90, right: 0.14, sideW: 0.72, bottomStart: 0.46 },
      leaks: [{ x: 0.86, y: 0.16, r: 0.62, color: '#F2B36B', a: 0.15, speed: 0.16, phase: 0.3 }, { x: 0.10, y: 0.80, r: 0.55, color: '#C9A35C', a: 0.07, speed: 0.10, phase: 1.6 }],
      bloom: 0.15, ttIn: 0, ttOut: 0 },
    { key: 'crystal', num: '02', cn: '晶生', en: 'CHRYSALIS', tag: '数学的褶皱里，长出一枚会发光的种子。', accent: '#8FE3DA', layout: 'center', start: S.CH2, end: S.CH3,
      kicker: 'GLSL ES 3.0  ·  128 RAYMARCH STEPS  ·  SDF → MESH',
      zoom0: 1.14, zoom1: 1.035, fx0: 0.50, fy0: 0.50, fx1: 0.505, fy1: 0.49, rot0: -1.4, rot1: 0.5,
      ghost: { x: 892, y: 340, size: 420, alpha: 0.25, rot: 0 }, scrim: { top: 0.36, bottom: 0.96, left: 0.42, right: 0.42, sideW: 0.42, bottomStart: 0.48 },
      leaks: [{ x: 0.14, y: 0.16, r: 0.62, color: '#8FE3DA', a: 0.12, speed: 0.15, phase: 0.8 }, { x: 0.86, y: 0.72, r: 0.62, color: '#B18CFF', a: 0.10, speed: 0.12, phase: 2.1 }],
      bloom: 0.17, ttIn: 0, ttOut: 0 },
    { key: 'armillary', num: '03', cn: '浑天', en: 'THE ARMILLARY', tag: '黄铜与齿轮，把时间折叠成一只天球。', accent: '#E8C27A', layout: 'left', start: S.CH3, end: S.CH4,
      kicker: '7 RINGS  ·  12 ZODIAC MEDALLIONS  ·  PBR BRASS',
      zoom0: 1.035, zoom1: 1.11, fx0: 0.50, fy0: 0.50, fx1: 0.52, fy1: 0.47, rot0: 0, rot1: 0,
      ghost: { x: 228, y: 384, size: 350, alpha: 0.28, rot: 0 }, scrim: { top: 0.26, bottom: 0.88, left: 0.92, right: 0.38, sideW: 0.68, bottomStart: 0.48 },
      leaks: [{ x: 0.88, y: 0.12, r: 0.6, color: '#C9A35C', a: 0.13, speed: 0.14, phase: 0.2 }, { x: 0.50, y: 0.90, r: 0.6, color: '#C2402A', a: 0.06, speed: 0.09, phase: 1.1 }],
      bloom: 0.16, ttIn: 0.85, ttOut: 2.78 },
    { key: 'terraces', num: '04', cn: '云田', en: 'CLOUD TERRACES', tag: '把山脊削成等高线，让云在田埂间漫上来。', accent: '#A8C9BD', layout: 'right', start: S.CH4, end: S.FIN,
      kicker: 'HEIGHTFIELD  ·  UPLIFT EROSION  ·  VOLUMETRIC DAWN',
      zoom0: 1.14, zoom1: 1.04, fx0: 0.50, fy0: 0.44, fx1: 0.50, fy1: 0.385, rot0: 0, rot1: 0,
      ghost: { x: 228, y: 468, size: 420, alpha: 0.27, rot: 3 }, scrim: { top: 0.18, bottom: 0.88, left: 0.20, right: 0.90, sideW: 0.72, bottomStart: 0.48 },
      leaks: [{ x: 0.16, y: 0.28, r: 0.66, color: '#F4B58C', a: 0.14, speed: 0.15, phase: 0.4 }, { x: 0.08, y: 0.10, r: 0.42, color: '#FFE2B8', a: 0.10, speed: 0.12, phase: 2.4 }],
      bloom: 0.16, ttIn: 0, ttOut: 0 },
  ];

  /* ------------------------------------------------------------------ utils */
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ramp = (t, a, b) => clamp((t - a) / (b - a));
  const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
  const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x), 3);
  const easeInOutSine = (x) => -(Math.cos(Math.PI * clamp(x)) - 1) / 2;
  function makeRng(seed) { let s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  let canvas, ctx;
  const ST = { manifest: {}, images: {}, thumbs: {}, bloom: {}, turntable: { available: false, frames: [] }, grain: [], vignette: null, seal: null, charCache: new Map(), fontOK: false };
  function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function makeGrain(seed, w, h) {
    const c = makeCanvas(w, h), x = c.getContext('2d'), id = x.createImageData(w, h), d = id.data, r = makeRng(seed);
    for (let i = 0, n = w * h; i < n; i++) { const g = (r() + r() + r() + r() - 2.0) * 0.72; const v = Math.max(0, Math.min(255, 128 + g * 60)); const j = i * 4; d[j] = v; d[j + 1] = v; d[j + 2] = v; d[j + 3] = 255; }
    x.putImageData(id, 0, 0); return c;
  }
  function makeVignette() {
    const w = 540, h = 540, c = makeCanvas(w, h), x = c.getContext('2d');
    const g = x.createRadialGradient(w / 2, h * 0.48, h * 0.30, w / 2, h * 0.48, h * 0.80);
    g.addColorStop(0.0, 'rgba(7,6,5,0)'); g.addColorStop(0.55, 'rgba(7,6,5,0.10)'); g.addColorStop(0.82, 'rgba(7,6,5,0.36)'); g.addColorStop(1.0, 'rgba(7,6,5,0.64)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    const gt = x.createLinearGradient(0, 0, 0, h * 0.12); gt.addColorStop(0, 'rgba(7,6,5,0.28)'); gt.addColorStop(1, 'rgba(7,6,5,0)'); x.fillStyle = gt; x.fillRect(0, 0, w, h * 0.12);
    const gb = x.createLinearGradient(0, h * 0.88, 0, h); gb.addColorStop(0, 'rgba(7,6,5,0)'); gb.addColorStop(1, 'rgba(7,6,5,0.34)'); x.fillStyle = gb; x.fillRect(0, h * 0.88, w, h * 0.12);
    return c;
  }
  function makeBloom(img) {
    const c = makeCanvas(128, 128), x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    const mid = makeCanvas(300, 300), mx = mid.getContext('2d'); mx.imageSmoothingEnabled = true; mx.imageSmoothingQuality = 'high';
    mx.drawImage(img, 0, 0, 300, 300); x.drawImage(mid, 0, 0, 128, 128); return c;
  }
  function makeSeal() {
    const Sz = 220, c = makeCanvas(Sz, Sz), x = c.getContext('2d');
    x.fillStyle = C.vermilion; const r = 6, p = 7, w = Sz - p * 2;
    x.beginPath(); x.moveTo(p + r, p); x.lineTo(p + w - r, p); x.quadraticCurveTo(p + w, p, p + w, p + r); x.lineTo(p + w, p + w - r); x.quadraticCurveTo(p + w, p + w, p + w - r, p + w); x.lineTo(p + r, p + w); x.quadraticCurveTo(p, p + w, p, p + w - r); x.lineTo(p, p + r); x.quadraticCurveTo(p, p, p + r, p); x.closePath(); x.fill();
    x.strokeStyle = 'rgba(239,233,220,0.62)'; x.lineWidth = 4; x.strokeRect(p + 13, p + 13, w - 26, w - 26);
    x.fillStyle = '#F3EDE0'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '600 70px "Tiangong Serif", serif';
    x.fillText('天', Sz / 2, Sz / 2 - 37); x.fillText('工', Sz / 2, Sz / 2 + 42);
    const rnd = makeRng(9151); x.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 40; i++) { const e = Math.floor(rnd() * 4), a = rnd() * Sz, d = 2 + rnd() * 8; x.beginPath(); if (e === 0) x.arc(a, 4 + rnd() * 7, d * 0.6, 0, 6.29); else if (e === 1) x.arc(a, Sz - 4 - rnd() * 7, d * 0.6, 0, 6.29); else if (e === 2) x.arc(4 + rnd() * 7, a, d * 0.6, 0, 6.29); else x.arc(Sz - 4 - rnd() * 7, a, d * 0.6, 0, 6.29); x.fill(); }
    for (let i = 0; i < 1100; i++) { x.globalAlpha = 0.05 + rnd() * 0.28; x.beginPath(); x.arc(rnd() * Sz, rnd() * Sz, 0.4 + rnd() * 1.4, 0, 6.29); x.fill(); }
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; return c;
  }

  /* --------------------------------------------------------------- drawing */
  function charWidth(ch, font) { const key = font + '|' + ch; let w = ST.charCache.get(key); if (w === undefined) { ctx.save(); ctx.font = font; w = ctx.measureText(ch).width; ctx.restore(); ST.charCache.set(key, w); } return w; }
  function drawTracked(c, str, x, y, tracking, opts) {
    opts = opts || {};
    const size = opts.size || 24, weight = opts.weight || 400, family = opts.family || F.mono;
    tracking = tracking || 0;
    const font = `${weight} ${size}px ${family}`, chars = Array.from(str), ws = new Array(chars.length); let total = 0;
    for (let i = 0; i < chars.length; i++) { const ch = chars[i]; let w; if (ch === ' ') w = size * 0.30; else if (ch === '\u2009') w = size * 0.18; else if (ch === '·') w = charWidth(ch, font) * 0.9; else w = charWidth(ch, font); ws[i] = w + tracking; total += ws[i]; }
    total -= tracking; let cx = x; if (opts.align === 'center') cx = x - total / 2; else if (opts.align === 'right') cx = x - total;
    c.save(); c.font = font; c.textAlign = 'left'; c.textBaseline = opts.baseline || 'alphabetic'; c.fillStyle = opts.fill || C.paper; c.globalAlpha *= (opts.alpha === undefined ? 1 : opts.alpha);
    for (let i = 0; i < chars.length; i++) { const ch = chars[i]; if (ch !== ' ' && ch !== '\u2009') c.fillText(ch, cx, y); cx += ws[i]; }
    c.restore(); return total;
  }
  function drawDiamond(c, x, y, r, fill, alpha = 1) { c.save(); c.globalAlpha *= alpha; c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath(); c.fillStyle = fill; c.fill(); c.restore(); }
  function drawHairline(c, x1, y1, x2, y2, color, alpha, width = 1.1) { c.save(); c.globalAlpha *= alpha; c.strokeStyle = color; c.lineWidth = width; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.restore(); }
  function drawCornerMarks(c, alpha = 0.5) {
    const m = 30, arm = 16; c.save(); c.globalAlpha *= alpha; c.strokeStyle = C.gold; c.lineWidth = 1.1;
    for (const [x, y, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) { c.beginPath(); c.moveTo(x + sx * arm, y); c.lineTo(x, y); c.lineTo(x, y + sy * arm); c.stroke(); c.beginPath(); c.arc(x + sx * 7, y + sy * 7, 1.1, 0, 6.29); c.fillStyle = C.gold; c.fill(); }
    c.restore();
  }
  function drawCover(c, img, zoom, fx, fy, rotDeg, alpha = 1) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height; let z = zoom; if (rotDeg) z *= 1.0 + Math.abs(rotDeg) * Math.PI / 180 * 0.9 + 0.02;
    const s = Math.max(W / iw, H / ih) * z, dw = iw * s, dh = ih * s;
    c.save(); c.globalAlpha *= alpha; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.translate(W / 2, H / 2); if (rotDeg) c.rotate(rotDeg * Math.PI / 180); c.drawImage(img, -fx * dw, -fy * dh, dw, dh); c.restore();
  }
  function drawRect(c, img, x, y, w, h, zoom = 1, fx = 0.5, fy = 0.5, rotDeg = 0, alpha = 1) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height; let z = zoom; if (rotDeg) z *= 1.0 + Math.abs(rotDeg) * Math.PI / 180 * 0.9 + 0.02;
    const s = Math.max(w / iw, h / ih) * z, dw = iw * s, dh = ih * s;
    c.save(); c.globalAlpha *= alpha; c.beginPath(); c.rect(x, y, w, h); c.clip(); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.translate(x + w / 2, y + h / 2); if (rotDeg) c.rotate(rotDeg * Math.PI / 180); c.drawImage(img, -fx * dw, -fy * dh, dw, dh); c.restore();
  }
  function drawScrims(c, ch, a) {
    const s = ch.scrim, sw = s.sideW * W; c.save(); c.globalAlpha = a;
    let g = c.createLinearGradient(0, 0, 0, H * 0.3); g.addColorStop(0, inkA(s.top)); g.addColorStop(1, inkA(0)); c.fillStyle = g; c.fillRect(0, 0, W, H * 0.3);
    const by = H * s.bottomStart; g = c.createLinearGradient(0, by, 0, H); g.addColorStop(0, inkA(0)); g.addColorStop(0.45, inkA(s.bottom * 0.45)); g.addColorStop(0.78, inkA(s.bottom * 0.82)); g.addColorStop(1, inkA(s.bottom)); c.fillStyle = g; c.fillRect(0, by, W, H - by);
    if (s.left > 0.005) { g = c.createLinearGradient(0, 0, sw, 0); g.addColorStop(0, inkA(s.left)); g.addColorStop(0.42, inkA(s.left * 0.62)); g.addColorStop(1, inkA(0)); c.fillStyle = g; c.fillRect(0, 0, sw, H); }
    if (s.right > 0.005) { g = c.createLinearGradient(W, 0, W - sw, 0); g.addColorStop(0, inkA(s.right)); g.addColorStop(0.42, inkA(s.right * 0.62)); g.addColorStop(1, inkA(0)); c.fillStyle = g; c.fillRect(W - sw, 0, sw, H); }
    c.restore();
  }
  function drawLeaks(c, ch, t, a) {
    c.save(); c.globalCompositeOperation = 'screen';
    for (const l of ch.leaks) {
      const ph = t * l.speed + l.phase, x = l.x * W + Math.sin(ph) * 44, y = l.y * H + Math.cos(ph * 0.77) * 30, r = l.r * W, al = l.a * a * (0.78 + 0.22 * Math.sin(ph * 1.31 + 0.4));
      const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, hexA(l.color, al)); g.addColorStop(0.45, hexA(l.color, al * 0.38)); g.addColorStop(1, hexA(l.color, 0)); c.fillStyle = g; c.fillRect(0, 0, W, H);
    }
    c.restore();
  }
  function drawGhost(c, ch, local) {
    const dur = ch.end - ch.start, textOut = dur - 0.62;
    const ga = Math.min(smooth((local - 0.22) / 1.0), 1 - smooth((local - (textOut - 0.05)) / 0.7)); if (ga <= 0.002) return;
    const g = ch.ghost, drift = 12 * smooth(local / dur);
    c.save(); c.translate(g.x, g.y - drift); if (g.rot) c.rotate(g.rot * Math.PI / 180); c.font = `300 ${g.size}px ${F.lat}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    c.fillStyle = goldA(0.055 * ga * (g.alpha / 0.28)); c.fillText(ch.num, 0, 0); c.strokeStyle = goldA(g.alpha * ga * 1.08); c.lineWidth = 1.5; c.strokeText(ch.num, 0, 0); c.restore();
  }
  function drawChrome(c, ch, local, a) {
    const dur = ch.end - ch.start, ca = Math.min(smooth((local - 0.08) / 0.55), 1 - smooth((local - (dur - 0.5)) / 0.45)); if (ca <= 0.002) return;
    c.save(); c.globalAlpha = ca * a; drawCornerMarks(c, 0.55);
    drawDiamond(c, 66, 58, 3.8, ch.accent || C.gold, 0.95);
    drawTracked(c, `CHAPTER ${ch.num}`, 80, 63, 3.6, { size: 13, weight: 500, family: F.mono, fill: C.gold, alpha: 0.95 });
    drawTracked(c, 'TIANGONG  ·  天工', W - 64, 63, 3.4, { size: 13, weight: 500, family: F.mono, fill: C.paper, alpha: 0.84, align: 'right' });
    drawTracked(c, ch.kicker, 64, 1024, 2.6, { size: 10.5, weight: 400, family: F.mono, fill: C.paper, alpha: 0.52 });
    drawTracked(c, `${ch.num} / 04`, W - 64, 1024, 2.6, { size: 12, weight: 500, family: F.mono, fill: C.gold, alpha: 0.92, align: 'right' });
    c.restore();
  }
  function drawTurntable(c, ch, local, t, a) {
    if (!ch.ttOut) return;
    const aIn = smooth((local - ch.ttIn) / 0.65), aOut = 1 - smooth((local - ch.ttOut) / 0.5), ta = Math.min(aIn, aOut); if (ta <= 0.002) return;
    const size = 258, x = 750, y = 160, slide = (1 - easeOutCubic(ramp(local, ch.ttIn, ch.ttIn + 0.8))) * 26;
    c.save(); c.globalAlpha = ta * a; c.translate(slide, 0);
    c.fillStyle = 'rgba(8,7,6,0.55)'; c.fillRect(x - 10, y - 10, size + 20, size + 20);
    if (ST.turntable.available && ST.turntable.frames.length) {
      const frames = ST.turntable.frames, n = frames.length, fi = ((Math.floor((t - ch.start - ch.ttIn) * 24) % n) + n) % n;
      drawRect(c, frames[fi], x, y, size, size, 1.04, 0.5, 0.5, 0, 1);
    } else drawRect(c, ST.images.armillary, x, y, size, size, 2.1, 0.57, 0.43, 0, 1);
    const vg = c.createRadialGradient(x + size / 2, y + size / 2, size * 0.3, x + size / 2, y + size / 2, size * 0.78); vg.addColorStop(0, inkA(0)); vg.addColorStop(1, inkA(0.55)); c.fillStyle = vg; c.fillRect(x, y, size, size);
    c.strokeStyle = goldA(0.72); c.lineWidth = 1.1; c.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
    c.strokeStyle = paperA(0.16); c.lineWidth = 1; c.strokeRect(x + 6.5, y + 6.5, size - 13, size - 13);
    // caption band inside the plate (keeps the frame clean while the title block is up)
    const cg = c.createLinearGradient(0, y + size - 74, 0, y + size); cg.addColorStop(0, inkA(0)); cg.addColorStop(1, inkA(0.86)); c.fillStyle = cg; c.fillRect(x, y + size - 74, size, 74);
    drawTracked(c, 'TURNTABLE  ·  360°', x + 14, y + size - 16, 2.0, { size: 11, weight: 500, family: F.mono, fill: C.gold, alpha: 0.95 });
    drawTracked(c, 'PBR · GLTF', x + size - 14, y + size - 16, 1.8, { size: 10, weight: 400, family: F.mono, fill: C.paper, alpha: 0.72, align: 'right' });
    c.restore();
  }
  function drawChapterText(c, ch, local, t, a) {
    const dur = ch.end - ch.start, textIn = 0.38, textOut = dur - 0.62;
    const textA = Math.min(smooth((local - textIn) / 0.62), 1 - smooth((local - textOut) / 0.45));
    drawGhost(c, ch, local);
    drawTurntable(c, ch, local, t, a);
    if (textA > 0.002) {
      const A = (start, d = 0.62) => { const e = easeOutCubic(ramp(local, start, start + d)); return { e, a: e * textA }; };
      const hair = easeOutCubic(ramp(local, textIn, textIn + 0.65));
      const T = A(textIn + 0.04), E = A(textIn + 0.20), G = A(textIn + 0.36);
      c.save(); c.globalAlpha = a;
      const hairY = ch.layout === 'center' ? 776 : 766;
      if (ch.layout === 'center') {
        const cx = W / 2, hw = 150 * hair;
        drawHairline(c, cx - hw, hairY, cx + hw, hairY, C.gold, 0.85 * textA, 1.15);
        drawDiamond(c, cx - hw - 13, hairY, 3.2, C.gold, hair * textA); drawDiamond(c, cx + hw + 13, hairY, 3.2, C.gold, hair * textA);
        drawTracked(c, ch.cn, cx, 890 + (1 - T.e) * 28, 26, { size: 118, weight: 600, family: F.cn, fill: C.paper, alpha: T.a, align: 'center' });
        drawTracked(c, ch.en, cx, 932 + (1 - E.e) * 14, 8, { size: 24, weight: 500, family: F.lat, fill: C.gold, alpha: E.a * 0.96, align: 'center' });
        drawTracked(c, ch.tag, cx, 984 + (1 - G.e) * 12, 2.2, { size: 25, weight: 400, family: F.cn, fill: C.paper, alpha: G.a * 0.92, align: 'center' });
      } else {
        const dir = ch.layout === 'left' ? 1 : -1, ax = ch.layout === 'left' ? 64 : W - 64, al = ch.layout === 'left' ? 'left' : 'right';
        const hw = 300 * hair;
        drawHairline(c, ax, hairY, ax + dir * hw, hairY, C.gold, 0.85 * textA, 1.15);
        drawDiamond(c, ax + dir * (hw + 13), hairY, 3.2, C.gold, hair * textA);
        drawTracked(c, ch.cn, ax, 884 + (1 - T.e) * 28, 12, { size: 106, weight: 600, family: F.cn, fill: C.paper, alpha: T.a, align: al });
        drawTracked(c, ch.en, ax + dir * 2, 926 + (1 - E.e) * 14, 8, { size: 24, weight: 500, family: F.lat, fill: C.gold, alpha: E.a * 0.96, align: al });
        drawTracked(c, ch.tag, ax + dir * 2, 978 + (1 - G.e) * 12, 2.2, { size: 24, weight: 400, family: F.cn, fill: C.paper, alpha: G.a * 0.92, align: al });
      }
      c.restore();
    }
    drawChrome(c, ch, local, a);
  }
  function renderChapter(ch, t) {
    const aIn = smooth((t - (ch.start - 0.30)) / 0.75), aOut = 1 - smooth((t - (ch.end - 0.28)) / 0.65), a = Math.min(aIn, aOut);
    if (a <= 0.001) return;
    const local = t - ch.start, u = clamp(local / (ch.end - ch.start)), e = easeInOutSine(u);
    const zoom = lerp(ch.zoom0, ch.zoom1, e), fx = lerp(ch.fx0, ch.fx1, e), fy = lerp(ch.fy0, ch.fy1, e), rot = lerp(ch.rot0 || 0, ch.rot1 || 0, e);
    ctx.save(); ctx.globalAlpha = a; drawCover(ctx, ST.images[ch.key], zoom, fx, fy, rot, 1);
    ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = a; drawCover(ctx, ST.bloom[ch.key], zoom * 1.012, fx, fy, rot, ch.bloom, -2, 2); ctx.restore();
    drawScrims(ctx, ch, a); drawLeaks(ctx, ch, t, a); drawChapterText(ctx, ch, local, t, a);
  }

  /* -------------------------------------------------------------- cold open */
  function renderColdOpen(t) {
    const fo = 1 - smooth((t - 2.32) / 0.54); if (fo <= 0.002) return;
    ctx.save();
    const lp = easeOutCubic(ramp(t, 0.30, 1.45)) * (1 - smooth((t - 2.22) / 0.45)), half = 205 * lp;
    if (half > 0.5) {
      ctx.globalAlpha = fo;
      const g = ctx.createLinearGradient(540 - half, 0, 540 + half, 0); g.addColorStop(0, goldA(0)); g.addColorStop(0.10, goldA(0.72)); g.addColorStop(0.5, goldA(0.96)); g.addColorStop(0.90, goldA(0.72)); g.addColorStop(1, goldA(0));
      ctx.strokeStyle = g; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(540 - half, 552); ctx.lineTo(540 + half, 552); ctx.stroke(); ctx.globalAlpha = 1;
      drawDiamond(ctx, 540 - half, 552, 3.1, C.gold, 0.9 * fo * lp); drawDiamond(ctx, 540 + half, 552, 3.1, C.gold, 0.9 * fo * lp);
      drawHairline(ctx, 540, 538, 540, 545, C.gold, 0.55 * fo, 1); drawHairline(ctx, 540, 559, 540, 566, C.gold, 0.55 * fo, 1);
    }
    const tp = easeOutCubic(ramp(t, 0.9, 1.62));
    if (tp > 0.001) drawTracked(ctx, '序  ·  PROLOGUE', 540, 352, 6.5, { size: 12.5, weight: 500, family: F.mono, fill: C.gold, alpha: 0.86 * tp * fo, align: 'center' });
    const ta = easeOutCubic(ramp(t, 1.02, 1.98));
    if (ta > 0.001) drawTracked(ctx, '天工', 540, 506 + (1 - ta) * 18, 40, { size: 116, weight: 600, family: F.cn, fill: C.paper, alpha: ta * fo, align: 'center' });
    const tb = easeOutCubic(ramp(t, 1.6, 2.32));
    if (tb > 0.001) drawTracked(ctx, 'TIANGONG', 540, 612 + (1 - tb) * 12, 15, { size: 21, weight: 500, family: F.mono, fill: C.gold, alpha: tb * fo, align: 'center' });
    const tf = easeOutCubic(ramp(t, 2.0, 2.55));
    if (tf > 0.001) drawTracked(ctx, 'A PROCEDURAL EXHIBITION IN FOUR WORLDS  ·  MMXXVI', 540, 1010, 3.6, { size: 11.5, weight: 400, family: F.mono, fill: C.paper, alpha: 0.50 * tf * fo, align: 'center' });
    ctx.restore();
  }

  /* ---------------------------------------------------------------- finale */
  function drawAstrolabe(t, alpha) {
    if (alpha <= 0.002) return; ctx.save(); ctx.translate(540, 500); ctx.lineWidth = 1; const rot = t * 0.035;
    ctx.strokeStyle = goldA(0.12 * alpha); for (const r of [468, 380, 298, 230]) { ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.2832); ctx.stroke(); }
    ctx.save(); ctx.rotate(rot); ctx.strokeStyle = goldA(0.16 * alpha); for (let i = 0; i < 96; i++) { const ang = i * 6.2832 / 96, r2 = i % 8 === 0 ? 484 : 476; ctx.beginPath(); ctx.moveTo(Math.cos(ang) * 468, Math.sin(ang) * 468); ctx.lineTo(Math.cos(ang) * r2, Math.sin(ang) * r2); ctx.stroke(); } ctx.restore();
    ctx.save(); ctx.rotate(-rot * 1.35); ctx.strokeStyle = goldA(0.10 * alpha); for (let i = 0; i < 12; i++) { const ang = i * Math.PI / 6; ctx.beginPath(); ctx.moveTo(Math.cos(ang) * 298, Math.sin(ang) * 298); ctx.lineTo(Math.cos(ang) * 380, Math.sin(ang) * 380); ctx.stroke(); } ctx.beginPath(); ctx.arc(70, 0, 314, 0, 6.2832); ctx.stroke(); ctx.beginPath(); ctx.arc(-70, 0, 314, 0, 6.2832); ctx.stroke(); ctx.restore(); ctx.restore();
  }
  function renderFinale(t) {
    const fin = smooth((t - (S.FIN - 0.18)) / 0.6); if (fin <= 0.001) return;
    const out = 1 - smooth((t - S.FADE0) / (S.FADE1 - S.FADE0));
    ctx.save(); ctx.globalAlpha = fin; ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, H); ctx.restore();
    if (out <= 0.001) return;
    ctx.save(); ctx.globalAlpha = out;
    drawAstrolabe(t, smooth((t - S.FIN) / 1.2) * 0.9);
    const tri = (ST.manifest.credits && ST.manifest.credits.total_triangles_fmt) || '1,000,000+';
    const L = (abs) => abs - S.FIN;
    const tl = easeOutCubic(ramp(t, S.FIN + 0.22, S.FIN + 0.85));
    if (tl > 0.001) drawTracked(ctx, '终章  ·  EPILOGUE', 540, 172 + (1 - tl) * 8, 6, { size: 12, weight: 500, family: F.mono, fill: C.gold, alpha: 0.88 * tl, align: 'center' });
    // contact strip
    const pw = 218, ph = 145, gap = 14, totalW = pw * 4 + gap * 3, x0 = (W - totalW) / 2, py = 198;
    CH.forEach((ch, i) => {
      const e = easeOutCubic(ramp(t, S.FIN + 0.34 + i * 0.08, S.FIN + 0.34 + i * 0.08 + 0.7)); if (e <= 0.001) return;
      const dy = (1 - e) * 18, px = x0 + i * (pw + gap);
      ctx.save(); ctx.globalAlpha = e;
      drawRect(ctx, ST.thumbs[ch.key], px, py + dy, pw, ph, 1.0, 0.5, 0.5, 0, 1);
      const pg = ctx.createLinearGradient(0, py + dy + ph * 0.55, 0, py + dy + ph); pg.addColorStop(0, inkA(0)); pg.addColorStop(1, inkA(0.42)); ctx.fillStyle = pg; ctx.fillRect(px, py + dy + ph * 0.55, pw, ph * 0.45);
      ctx.strokeStyle = paperA(0.22); ctx.lineWidth = 1; ctx.strokeRect(px + 0.5, py + dy + 0.5, pw - 1, ph - 1);
      drawDiamond(ctx, px + 3, py + dy - 9, 2.5, ch.accent, 0.9);
      drawTracked(ctx, ch.num, px, py + dy + ph + 24, 1.2, { size: 15, weight: 600, family: F.cn, fill: C.gold, alpha: 0.95 });
      drawTracked(ctx, ch.cn, px + 29, py + dy + ph + 24, 2.4, { size: 16.5, weight: 500, family: F.cn, fill: C.paper, alpha: 0.94 });
      drawTracked(ctx, ch.en, px, py + dy + ph + 40, 1.8, { size: 9, weight: 400, family: F.mono, fill: C.paper, alpha: 0.52 });
      ctx.restore();
    });
    const T = easeOutCubic(ramp(t, S.FIN + 0.95, S.FIN + 1.75));
    if (T > 0.001) drawTracked(ctx, '天工 · 造物图志', 540, 548 + (1 - T) * 26, 12, { size: 86, weight: 600, family: F.cn, fill: C.paper, alpha: T, align: 'center' });
    const E = easeOutCubic(ramp(t, S.FIN + 1.40, S.FIN + 2.12));
    if (E > 0.001) drawTracked(ctx, 'TIANGONG — ATLAS OF PROCEDURAL WORLDS', 540, 596 + (1 - E) * 13, 6.4, { size: 25.5, weight: 500, family: F.lat, fill: C.gold, alpha: E * 0.96, align: 'center' });
    const G = easeOutCubic(ramp(t, S.FIN + 2.08, S.FIN + 2.8));
    if (G > 0.001) drawTracked(ctx, '以代码为刻刀，以光为颜料。', 540, 656 + (1 - G) * 12, 6, { size: 27, weight: 400, family: F.cn, fill: C.paper, alpha: G * 0.93, align: 'center' });
    const hr = easeOutCubic(ramp(t, S.FIN + 2.65, S.FIN + 3.3));
    if (hr > 0.001) { const hw = 250 * hr; drawHairline(ctx, 540 - hw, 712, 540 + hw, 712, C.gold, 0.6, 1.05); drawDiamond(ctx, 540, 712, 2.8, C.gold, 0.75 * hr); }
    const Cr = easeOutCubic(ramp(t, S.FIN + 2.75, S.FIN + 3.5));
    if (Cr > 0.001) drawTracked(ctx, `4 WORLDS  ·  ${tri} TRIANGLES  ·  BLENDER CYCLES  ·  GLSL RAYMARCH  ·  WEBGL  ·  THREE.JS`, 540, 748, 2.0, { size: 11.5, weight: 400, family: F.mono, fill: C.paper, alpha: 0.64 * Cr, align: 'center' });
    const Co = easeOutCubic(ramp(t, S.FIN + 3.15, S.FIN + 3.85));
    if (Co > 0.001) drawTracked(ctx, 'EVERY WORLD, FRAME AND NOTE GENERATED PROCEDURALLY  ·  MMXXVI', 540, 774, 2.0, { size: 9.8, weight: 400, family: F.mono, fill: C.paper, alpha: 0.44 * Co, align: 'center' });
    const sp = ramp(t, S.SEAL - 0.34, S.SEAL);
    if (sp > 0.001) { const sa = smooth(sp * 1.5), sc = lerp(1.55, 1.0, easeOutCubic(sp)); ctx.save(); ctx.globalAlpha = sa; ctx.translate(822, 646); ctx.rotate(-3.2 * Math.PI / 180); ctx.scale(sc, sc); if (ST.seal) ctx.drawImage(ST.seal, -33, -33, 66, 66); ctx.restore(); }
    const chA = smooth((t - (S.FIN + 0.3)) / 0.8);
    if (chA > 0.001) { ctx.save(); ctx.globalAlpha = chA; drawCornerMarks(ctx, 0.5); drawTracked(ctx, 'A PROCEDURAL EXHIBITION IN FOUR WORLDS', 64, 1026, 2.8, { size: 10.5, weight: 400, family: F.mono, fill: C.paper, alpha: 0.48 }); drawTracked(ctx, 'MMXXVI  ·  27 SEC  ·  24 FPS', W - 64, 1026, 2.8, { size: 10.5, weight: 400, family: F.mono, fill: C.paper, alpha: 0.48, align: 'right' }); ctx.restore(); }
    ctx.restore();
  }

  function drawFinish(t, idx) {
    if (ST.grain.length) {
      ctx.save(); ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = 0.24; const g = ST.grain[idx % ST.grain.length]; ctx.drawImage(g, 0, 0, W, H); ctx.restore();
    }
    if (ST.vignette) ctx.drawImage(ST.vignette, 0, 0, W, H);
    const fi = 1 - smooth(t / 0.5); if (fi > 0.001) { ctx.fillStyle = `rgba(0,0,0,${0.6 * fi})`; ctx.fillRect(0, 0, W, H); }
    if (t > S.BLACK) { const fo = smooth((t - S.BLACK) / 0.5); ctx.fillStyle = `rgba(0,0,0,${fo})`; ctx.fillRect(0, 0, W, H); }
  }
  function renderFrame(t) {
    t = clamp(t, 0, DURATION); const idx = Math.round(t * FPS);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, H);
    for (const ch of CH) renderChapter(ch, t);
    if (t <= S.CH1 + 0.4) renderColdOpen(t);
    if (t >= S.FIN - 0.25) renderFinale(t);
    drawFinish(t, idx); ctx.restore(); return true;
  }

  /* ------------------------------------------------------------ boot / load */
  function loadImage(src) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('failed to load ' + src)); im.src = src; }); }
  async function loadFonts() {
    const probes = [['400 24px "Tiangong Serif"', '天工造物图志悬星台晶生浑天云田以代码为刻刀，以光为颜料。'], ['600 24px "Tiangong Serif"', '天工悬星台晶生浑天云田造物图志'], ['300 24px "Cormorant"', '0123456789'], ['500 24px "Cormorant"', 'TIANGONG ATLAS'], ['300 24px "Plex Mono"', '0123456789 TIANGONG'], ['400 24px "Plex Mono"', '0123456789 TIANGONG · 360°'], ['500 24px "Plex Mono"', '0123456789 TIANGONG']];
    await Promise.all(probes.map(([f, txt]) => document.fonts.load(f, txt))); await document.fonts.ready;
    ST.fontOK = [['600 80px "Tiangong Serif"', '天工'], ['500 22px "Cormorant"', 'T'], ['400 12px "Plex Mono"', 'A']].every(([f, txt]) => document.fonts.check(f, txt));
  }
  async function boot() {
    canvas = document.getElementById('stage'); canvas.width = W; canvas.height = H; ctx = canvas.getContext('2d', { alpha: false }); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    const ts = Date.now(), mres = await fetch('assets/manifest.json?ts=' + ts, { cache: 'no-store' }); ST.manifest = await mres.json();
    const v = encodeURIComponent(ST.manifest.generated || String(ts));
    await loadFonts();
    await Promise.all(['obs', 'crystal', 'armillary', 'terraces'].map(async (k) => {
      const hero = await loadImage(`assets/hero-${k}.jpg?v=${v}`); ST.images[k] = hero; ST.bloom[k] = makeBloom(hero); ST.thumbs[k] = await loadImage(`assets/thumb-${k}.jpg?v=${v}`);
    }));
    if (ST.manifest.turntable && ST.manifest.turntable.available) {
      const n = ST.manifest.turntable.frames;
      ST.turntable = { available: true, frames: await Promise.all(Array.from({ length: n }, (_, i) => loadImage('assets/turntable/f_' + String(i + 1).padStart(4, '0') + '.jpg?v=' + v))) };
    }
    ST.grain = Array.from({ length: 8 }, (_, i) => makeGrain(9101 + i * 97, 540, 540));
    ST.vignette = makeVignette(); ST.seal = makeSeal(); renderFrame(1.2); return true;
  }
  const ready = boot().catch((err) => { console.error('[social] boot failed', err); throw err; });
  window.Trailer = { W, H, FPS, DURATION, FRAME_COUNT, ST, ready, renderFrame, renderPoster: renderFrame };
})();
